#!/usr/bin/env node
/**
 * 구글 서치 콘솔 'URL 검사' → 색인이 안 된 티스토리 글만 '색인 생성 요청'을 누른다.
 * 2026-10-26 사용자: "90편 색인 생성 요청해줘" (서치 콘솔 '발견됨 - 현재 색인이 생성되지 않음' 90편).
 *
 * 구글은 속성마다 하루 약 10개까지만 받는다 → 하루 --max 개(기본 10)씩, 할당량 문구가 뜨면 바로 멈춘다.
 * 요청한 주소는 --state 파일(두 PC 가 나눠 쓰게 Drive)에 남겨 다시 요청하지 않는다. 이미 '등록되어 있음'인 글도 남겨 건너뛴다.
 * 누르는 단추는 '색인 생성 요청'과 끝난 뒤 창 닫기('확인'·'닫기')뿐이다. 삭제·유효성 검사·설정은 누르지 않는다.
 *
 * 다시 요청할 글은 content/research/sc-retry.tsv (주소<탭>날짜) — 마지막 기록이 그 날짜보다 앞이면 새 글 다음 차례로 한 번 더 요청한다 (2026-12-29).
 *
 *   node scripts/sc-request-index.mjs --state <requested.tsv> --out <폴더> [--max 10]
 */
import { quietPage } from './lib/quiet-page.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const SITE = 'https://seongdaeeyo.com/';
const SC = process.env.SC_TEST_BASE || 'https://search.google.com/search-console';  // 가짜 화면 시험용
const SITEMAP = process.env.SC_TEST_SITEMAP || `${SITE}sitemap.xml`;
const STATE = opt('--state', 'dumps/sc-requested.tsv');
const OUT = opt('--out', `dumps/sc-request/${new Date().toISOString().slice(0, 10)}`);
const RETRY = opt('--retry', 'content/research/sc-retry.tsv');
const MAX = Number(opt('--max', '10'));
const CDP = opt('--cdp', 'http://localhost:9222');
if (argv.includes('--help')) { console.log('사용법: node scripts/sc-request-index.mjs --state <파일> --out <폴더> [--max 10]'); process.exit(0); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 사이트맵에서 글 주소(/숫자 또는 /entry/…)만 골라 오래된 글부터 — 시험: node scripts/sc-request-index.mjs --selftest
export function sitemapPosts(xml) {
  const items = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
  const blocks = items.length ? items : [...xml.matchAll(/<loc>[^<]+<\/loc>/g)].map((m) => m[0]);
  const seen = new Set();
  const out = [];
  blocks.forEach((b, i) => {
    const loc = (b.match(/<loc>([^<]+)<\/loc>/) || [])[1]?.trim();
    if (!loc || seen.has(loc)) return;
    if (!/^https:\/\/seongdaeeyo\.com\/(\d+|entry\/[^/?#]+)$/.test(loc)) return;
    seen.add(loc);
    const num = /\/(\d+)$/.test(loc) ? Number(loc.split('/').pop()) : null;
    const lastmod = (b.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1]?.trim() || '';
    out.push({ loc, num, lastmod, i });
  });
  out.sort((a, b) => {
    if (a.num != null && b.num != null) return a.num - b.num;
    if ((a.num != null) !== (b.num != null)) return a.num != null ? -1 : 1;  // 옛 /숫자 주소 먼저
    if (a.lastmod && b.lastmod && a.lastmod !== b.lastmod) return a.lastmod < b.lastmod ? -1 : 1;
    return a.i - b.i;
  });
  return out.map((x) => x.loc);
}
// 요청 기록(주소<탭>결과<탭>날짜) → 주소별 마지막 기록. 10/26 첫 판의 'indexed' 는 믿지 않는다(아래 설명).
export function readDone(text) {
  const m = new Map();
  for (const l of text.split(/\r?\n/)) { const [u, r, d] = l.split('\t'); if (u && r && r !== 'indexed') m.set(u, { r, date: (d || '').trim() }); }
  return m;
}
export function readRetry(text) {
  const m = new Map();
  for (const l of text.split(/\r?\n/)) { const [u, d] = l.split('\t'); if (/^https:/.test(u) && /^\d{4}-\d\d-\d\d$/.test((d || '').trim())) m.set(u.trim(), d.trim()); }
  return m;
}
// 오늘 볼 글 = 기록이 없는 글 먼저, 그다음 다시 요청할 글(목록 순서). 비공개로 돌려 사이트맵에서 빠진 글은 저절로 빠진다.
export function pickTodo(posts, done, retry) {
  const live = new Set(posts);
  return [...posts.filter((u) => !done.has(u)), ...[...retry].filter(([u, d]) => live.has(u) && done.has(u) && done.get(u).date < d).map(([u]) => u)];
}
// 검사 화면 글자에서 이 주소의 판정 줄을 찾는다.
// 2026-11-04: 서치 콘솔은 /entry/ 주소를 한글로 풀어 보여 주는데(…/entry/본인부담상한액-…) 퍼센트 글자(%EB%B3%B8…)로만 찾아
// 결과가 떠 있는데도 '검사 결과가 안 뜸'으로 4편 연달아 실패 → 10/23 뒤로 색인 요청 0편. 풀어 쓴 주소·퍼센트 주소 둘 다 찾는다.
export function verdictFor(text, u) {
  const keys = new Set([u.replace('https://', '')]);
  try { keys.add(decodeURI(u).replace('https://', '')); } catch {}
  try { keys.add(decodeURIComponent(u).replace('https://', '')); } catch {}
  // 2026-11-07 고장 고침: 검사 결과 아래 '참조 페이지'(사이트맵 칸)에도 같은 주소가 한 번 더 나와, 마지막 자리만 보면 판정 줄을 지나쳤다
  // (11/7 화면: 주소 3번 중 3번째가 판정 뒤). → 주소가 나온 자리마다 뒤에서부터 보고, 판정이 붙은 가장 뒤 자리를 쓴다.
  const at = [];
  for (const key of keys) {
    const re = new RegExp(`${key.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}(?=\\s|$)`, 'g');
    for (const h of text.matchAll(re)) at.push(h.index);
  }
  for (const i of at.sort((a, b) => b - a)) {
    const m = text.slice(i, i + 600).match(/URL이 Google에 등록되어 있(?:지 않음|지만|음)|URL is (?:not )?on Google/);
    if (m) return m[0];
  }
  return '';
}
if (argv.includes('--selftest')) {
  const scr = 'URL 검사\nhttps://seongdaeeyo.com/entry/본인부담상한액-초과금-신청\nURL 검사\n실제 URL 테스트\ninfo\nURL이 Google에 등록되어 있지 않음\n색인 생성 요청';
  const enc = 'https://seongdaeeyo.com/entry/' + encodeURIComponent('본인부담상한액-초과금-신청');
  const v1 = verdictFor(scr, enc), v2 = verdictFor('https://seongdaeeyo.com/12\nURL이 Google에 등록되어 있음', 'https://seongdaeeyo.com/1');
  const flat = 'URL 검사 https://seongdaeeyo.com/entry/본인부담상한액-초과금-신청 실제 URL 테스트 URL이 Google에 등록되어 있지 않음 색인 생성 요청';
  const v3 = verdictFor(flat, 'https://seongdaeeyo.com/entry/본인부담상한액-초과금-신청');
  // 11/7 화면 모양: 결과 뒤 '참조 페이지' 칸에 같은 주소가 한 번 더 나온다
  const tail = flat + ' 페이지 색인 생성 검색 Sitemaps https://seongdaeeyo.com/sitemap.xml 참조 페이지 https://seongdaeeyo.com/entry/본인부담상한액-초과금-신청 ' + 'x'.repeat(700);
  if (verdictFor(tail, enc) !== 'URL이 Google에 등록되어 있지 않음') { console.log('❌ selftest 실패(참조 페이지에 주소 한 번 더)'); process.exit(1); }
  if (v3 !== 'URL이 Google에 등록되어 있지 않음') { console.log(`❌ selftest 실패(한 줄 글자): ${JSON.stringify(v3)}`); process.exit(1); }
  if (v1 !== 'URL이 Google에 등록되어 있지 않음' || v2 !== '') { console.log(`❌ selftest 실패(판정 읽기): ${JSON.stringify([v1, v2])}`); process.exit(1); }
  const xml = `<urlset><url><loc>https://seongdaeeyo.com/entry/%EB%91%98</loc><lastmod>2026-10-20</lastmod></url>
<url><loc>https://seongdaeeyo.com/entry/%ED%95%98%EB%82%98</loc><lastmod>2026-10-05</lastmod></url>
<url><loc>https://seongdaeeyo.com/m/entry/x</loc></url><url><loc>https://seongdaeeyo.com/category</loc></url>
<url><loc>https://seongdaeeyo.com/12</loc></url><url><loc>https://seongdaeeyo.com/3</loc></url></urlset>`;
  const got = sitemapPosts(xml);
  const want = ['https://seongdaeeyo.com/3', 'https://seongdaeeyo.com/12', 'https://seongdaeeyo.com/entry/%ED%95%98%EB%82%98', 'https://seongdaeeyo.com/entry/%EB%91%98'];
  const ok = got.length === 4 && got.slice(0, 2).join() === want.slice(0, 2).join() && got.slice(2).join() === want.slice(2).join();
  // 다시 요청: 새 글 먼저 → 목록 날짜보다 앞선 기록만 → 오늘 다시 한 글·비공개 글은 빠짐
  const dn = readDone('A\trequested\t2026-11-20\r\nB\trequested\t2026-11-20\nB\trequested\t2026-12-30\nC\tindexed\t2026-10-26\nD\trequested\t2026-11-01\n'.replace(/^([A-D])/gm, 'https://x/$1'));
  const rt = readRetry('# 설명\t2026-12-29\nhttps://x/B\t2026-12-29\nhttps://x/A\t2026-12-29\r\nhttps://x/D\t2026-12-29\nhttps://x/E\t날짜아님\n');
  const pick = pickTodo(['https://x/A', 'https://x/B', 'https://x/C', 'https://x/E'], dn, rt).join();
  if (pick !== 'https://x/C,https://x/E,https://x/A') { console.log(`❌ selftest 실패(다시 요청 고르기): ${pick}`); process.exit(1); }
  console.log(ok ? '✅ selftest 통과' : `❌ selftest 실패: ${JSON.stringify(got)}`);
  process.exit(ok ? 0 : 1);
}
const log = (s) => console.log(s);
const today = new Date().toISOString().slice(0, 10);
// 2026-10-26 첫 실행: 서치 콘솔 검사 화면은 열린 뒤 스스로 한 번 더 이동해 'Execution context was destroyed'·'interrupted by another navigation' 으로
// 처음 3편이 모두 실패했다. → 이동 중이면 잠깐 기다렸다 다시 읽고, 다음 글로 가기 전 빈 화면으로 이동을 끊는다.
// 2026-11-06 원인: 서치 콘솔 검사 화면은 document.body.innerText 가 비어 있다(글자가 iframe·shadow DOM 안에 있음).
// 그래서 결과가 화면에 떠 있어도 글자를 못 읽고 '검사 결과가 안 뜸' 4편 연속 실패 (dumps .txt 가 주소만 있었다).
// 모든 프레임의 글자를 shadow DOM 까지 모아 읽는다.
const TEXT_WALK = () => {
  const acc = [];
  const walk = (n) => {
    if (n.nodeType === 3) { acc.push(n.textContent); return; }
    if (n.shadowRoot) walk(n.shadowRoot);
    for (const c of n.childNodes || []) walk(c);
  };
  walk(document.body || document.documentElement);
  return acc.join(' ');
};
const readText = async (page) => {
  for (let i = 0; i < 8; i++) {
    let out = '';
    for (const f of page.frames()) {
      try { out += ' ' + await f.evaluate(TEXT_WALK); } catch { /* 주소가 다른 프레임이 닫혔을 때 등 */ }
    }
    if (out.trim()) return out;
    await sleep(1500);
  }
  return '';
};

// state: 주소<TAB>결과<TAB>날짜 — 결과 = requested | indexed2
// 10/26 첫 판의 'indexed' 는 앞 글 결과를 잘못 읽었을 수 있어(크롤링됨-색인 안 됨 /78~/86 이 '이미 색인'으로 나옴) 믿지 않고 다시 검사한다.
const done = readDone(fs.existsSync(STATE) ? fs.readFileSync(STATE, 'utf8') : '');
const retry = readRetry(fs.existsSync(RETRY) ? fs.readFileSync(RETRY, 'utf8') : '');
const note = (u, r) => { done.set(u, { r, date: today }); fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.appendFileSync(STATE, `${u}\t${r}\t${today}\n`); };

// 2026-10-26 두 번째 실행도 실패(사용자 "계속 오류 뜨는 거 같아, 다시 구성해봐") → 글마다 검사 주소를 새로 여는 방식을 버리고,
// 사람이 하는 그대로 서치 콘솔을 한 번 연 뒤 맨 위 'URL 검사' 칸에 주소를 넣고 Enter 한다 (화면이 새로 열리지 않아 이동 충돌이 없다).
// 진행 기록(sc-request.json·log.txt)은 글 하나마다 다시 써서 도중에 창을 닫아도 어디까지 됐는지 남는다.
const SEARCH = ['input[aria-label*="검사"]', 'input[placeholder*="검사"]', 'input[aria-label*="Inspect"]', 'input[placeholder*="Inspect"]', 'header input[type="text"]', 'input[type="text"]'];
// 2026-11-07 고장 고침: 요청이 끝나면 '색인 생성 요청됨 … 닫기' 창이 뜨는데, 숨은 옛 창의 '닫기'(.first())를 누르려다 그냥 넘어가
// 보이는 창이 화면을 덮은 채 남았다 → 다음 글의 검색칸 클릭이 10초 초과로 4편 연속 실패(15:02~15:05). 보이는 '닫기'·'확인'을 모두 누른다.
async function closeDialogs(page) {
  for (let round = 0; round < 3; round++) {
    let clicked = 0;
    for (const name of ['닫기', '확인', 'Got it', 'Dismiss', 'Close']) {
      const all = page.getByRole('button', { name, exact: true });
      const n = await all.count().catch(() => 0);
      for (let k = n - 1; k >= 0; k--) {
        const b = all.nth(k);
        if (await b.isVisible().catch(() => false)) { await b.click({ timeout: 3000 }).catch(() => {}); clicked++; await sleep(500); }
      }
    }
    if (!clicked) return;
  }
}
// 2026-12-01 고장 고침: 크롬 창이 좁으면(폭 약 930px) 서치 콘솔이 맨 위 'URL 검사' 칸을 돋보기 단추 뒤로 접고,
// 첫 화면에 '개요' 안내 풍선이 덮는다 → 칸을 못 찾아 멈췄다. 못 찾으면 ① 안내 창을 닫고 ② 화면을 넓히고 ③ 돋보기를 눌러 칸을 편다.
// 2026-12-01 고장 고침: 요청 뒤 'Google 색인에서 데이터 가져오는 중 … 취소' 창이 오래 남아 화면을 덮으면
// 다음 글의 검색칸 클릭이 10초 초과로 4편 연달아 실패했다 → 그 창이 사라질 때까지 90초 기다리고, 그래도 남으면 '취소'.
// 2026-12-29 고장 고침: readText 는 숨은 창 글자까지 읽는데, 검사 화면에는 '색인 생성 요청됨' 글자가 처음부터 숨어 있다
// → 단추를 누르자마자 성공으로 적고 다음 글로 넘어가, 구글이 아직 '요청 제출 중' 인 요청이 끊기고 다음 글 클릭도 10초 초과로 실패했다
// (12/29 화면: 한 편에 8초씩 '요청됨', 5번째 글은 '요청 제출 중' 창에 막힘). → 눈에 보이는 글자만 센다.
const BUSY = /데이터 가져오는 중|색인을 생성할 수 있는지 테스트 중|요청 제출 중|Retrieving data|Testing if live URL|Submitting request/;
const SENT = /^\s*(색인 생성 요청됨|Indexing requested)\s*$/;
const TROUBLE = /문제가 발생|색인 생성 요청이 거부됨|went wrong|Indexing request rejected/i;
async function seen(page, re) {
  const all = page.getByText(re);
  let n = 0;
  for (let k = (await all.count().catch(() => 0)) - 1; k >= 0; k--) if (await all.nth(k).isVisible().catch(() => false)) n++;
  return n;
}
async function waitBusy(page) {
  for (let i = 0; i < 45; i++) {
    if (!(await seen(page, BUSY))) return;
    await sleep(2000);
  }
  const cancel = page.getByRole('button', { name: /취소|Cancel/ });
  const n = await cancel.count().catch(() => 0);
  for (let k = n - 1; k >= 0; k--) { const b = cancel.nth(k); if (await b.isVisible().catch(() => false)) await b.click({ timeout: 3000 }).catch(() => {}); }
  await sleep(1500);
}
async function visibleBox(page) {
  for (const sel of SEARCH) {
    const el = page.locator(sel).first();
    if (await el.count() && await el.isVisible().catch(() => false)) return el;
  }
  return null;
}
async function searchBox(page) {
  let el = await visibleBox(page);
  if (el) return el;
  await closeDialogs(page);
  await page.setViewportSize({ width: 1400, height: 900 }).catch(() => {});
  await sleep(1500);
  if ((el = await visibleBox(page))) return el;
  for (const name of [/URL 검사/, /검색/, /Inspect/i, /Search/i]) {
    const b = page.getByRole('button', { name }).first();
    if (await b.isVisible().catch(() => false)) {
      await b.click({ timeout: 3000 }).catch(() => {});
      await sleep(1200);
      if ((el = await visibleBox(page))) return el;
    }
  }
  return null;
}
// 10/26 네 번째 판: 'URL 검사 용량 초과 — 용량은 매일 갱신됩니다' 창이 떴는데(그날 검사 100번 넘게 함) '할당량' 만 찾아 못 알아봤다
const QUOTA = /용량 초과|용량을 초과|할당량|quota/i;
// 검사(요청 아님)도 하루 한도가 있다 → 하루 검사 횟수를 묶어, 이미 색인된 글을 훑느라 한도를 다 쓰지 않게 한다
const MAX_INSPECT = Number(opt('--max-inspect', '30'));
const RESULT = /URL이 Google에 등록되어 있|URL is on Google|URL is not on Google|용량 초과|용량을 초과|할당량|quota/i;

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const logFile = path.join(OUT, 'log.txt');
  const say = (s) => { log(s); fs.appendFileSync(logFile, `${new Date().toTimeString().slice(0, 8)} ${s}\n`); };
  let browser;
  try { browser = await chromium.connectOverCDP(CDP); }
  catch (e) { console.error(`자동화용 크롬(${CDP})에 연결하지 못했어요: ${e.message.split('\n')[0]}`); process.exit(1); }
  const ctx = browser.contexts()[0] || await browser.newContext();
  const page = await quietPage(ctx);
  const report = { at: new Date().toISOString(), requested: [], indexed: [], failed: [], stop: null };
  const save = () => fs.writeFileSync(path.join(OUT, 'sc-request.json'), JSON.stringify(report, null, 1));
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 55 }).catch(() => {});
    fs.writeFileSync(path.join(OUT, `${name}.txt`), `${page.url()}\n\n${await readText(page)}`);
  };
  try {
    // 사이트맵의 글 주소만, 오래된 글부터 — '발견됨' 90편은 대부분 옛 글이다
    // 2026-11-03: 사이트맵 글 주소가 /숫자 에서 /entry/제목 으로 바뀌어 0편으로 읽혔다 → 둘 다 받는다.
    // /entry/ 주소는 번호가 없어 사이트맵의 lastmod(없으면 사이트맵 순서)로 오래된 것부터 줄 세운다.
    const xml = await (await page.request.get(SITEMAP, { timeout: 20000 })).text();
    const posts = sitemapPosts(xml);
    const todo = pickTodo(posts, done, retry);
    const again = todo.filter((u) => done.has(u)).length;
    say(`사이트맵 글 ${posts.length}편 · 남은 확인 ${todo.length}편${again ? ` (다시 요청 ${again}편)` : ''} · 오늘 최대 ${MAX}편 요청`);

    // 서치 콘솔 첫 화면 한 번만 연다
    await page.goto(`${SC}?resource_id=${encodeURIComponent(SITE)}&hl=ko`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
    await sleep(8000);
    if (/accounts\.google\.com/.test(page.url())) { report.stop = 'login'; say('구글 로그인 화면 — 자동화 크롬이 구글에 로그인 안 됨'); await shot('login'); return; }
    if (!(await searchBox(page))) { report.stop = 'no-search-box'; say("맨 위 'URL 검사' 칸을 못 찾음 — 화면 기록을 Claude 가 본다"); await shot('start'); return; }
    await shot('start');

    let streak = 0, inspected = 0;
    if (QUOTA.test(await readText(page))) { report.stop = 'quota'; say('오늘 URL 검사 용량이 이미 끝났어요 — 내일 이어서'); return; }
    for (const u of todo) {
      if (report.requested.length >= MAX) break;
      if (++inspected > MAX_INSPECT) { say(`오늘 검사 ${MAX_INSPECT}번을 다 써서 멈춤 — 내일 이어서`); break; }
      // /entry/ 주소는 퍼센트 글자가 길어 화면 기록 파일 이름이 윈도우 길이 제한을 넘는다 → 앞 몇 글자만
      const last = u.split('/').pop();
      const n = /^\d+$/.test(last) ? last : `e-${decodeURIComponent(last).replace(/[^0-9A-Za-z가-힣]+/g, '').slice(0, 12)}`;
      try {
        // 열려 있는 창(앞 글 결과 창 등)을 닫고 검색칸에 주소 넣기
        await page.keyboard.press('Escape').catch(() => {});
        await waitBusy(page);
        await closeDialogs(page);
        const box = await searchBox(page);
        if (!box) { report.failed.push({ u, why: 'no-search-box' }); say(`/${n} 검색칸을 못 찾음`); await shot(`fail-${n}`); continue; }
        await box.click({ timeout: 10000 });
        await box.fill('');
        await box.fill(u);
        await box.press('Enter');
        // 이 글의 검사 결과가 뜰 때까지 (최대 90초) — 화면에서 이 주소 아래쪽 첫 판정 줄만 읽는다(앞 글 결과를 잘못 읽지 않게)
        let t = '', verdict = '';
        for (let i = 0; i < 45; i++) {
          await sleep(2000); t = await readText(page);
          if (QUOTA.test(t)) break;
          // 주소 뒤가 공백·줄끝인 자리만 (/1 이 /10 에 걸리지 않게), 그중 마지막 자리 아래 600자 안의 첫 판정
          verdict = verdictFor(t, u);
          if (verdict) break;
        }
        if (QUOTA.test(t)) { report.stop = 'quota'; say('오늘 구글 용량(할당량)이 끝났어요 — 내일 이어서'); break; }
        if (!verdict) { report.failed.push({ u, why: 'no-result' }); say(`/${n} 검사 결과가 안 뜸`); await shot(`fail-${n}`); }
        else if (!/않음|not on/.test(verdict)) {
          note(u, 'indexed2'); report.indexed.push(u); say(`/${n} 이미 색인됨 (${verdict})`);
        } else {
          // 10/26 두 번째 판: 첫 글 뒤로는 '색인 생성 요청' 글자가 숨은 창 안에도 남아 첫 번째(숨은 것)를 누르려다 10초 초과 — 보이는 것만 누른다
          const all = page.getByText(/^(색인 생성 요청|REQUEST INDEXING|Request indexing)$/);
          let btn = null;
          for (let k = (await all.count()) - 1; k >= 0; k--) { const c = all.nth(k); if (await c.isVisible().catch(() => false)) { btn = c; break; } }
          if (!btn) { report.failed.push({ u, why: 'no-button' }); say(`/${n} 요청 단추를 못 찾음`); await shot(`fail-${n}`); }
          else {
            const before = await seen(page, SENT);  // 앞 글의 '요청됨' 창이 남아 있으면 그만큼 빼고 본다
            await btn.click({ timeout: 10000 }).catch(async () => { await btn.evaluate((el) => el.click()); });
            // 실제 URL 테스트 1~2분 → 보이는 '색인 생성 요청됨' 이 새로 생기고 진행 창이 사라질 때까지, 또는 할당량·오류 문구 (최대 3분)
            let r = '', sent = false;
            for (let i = 0; i < 90; i++) {
              await sleep(2000);
              r = await readText(page);
              if (QUOTA.test(r)) break;
              if (await seen(page, BUSY)) continue;
              if (await seen(page, SENT) > before) { sent = true; break; }
              if (await seen(page, TROUBLE)) break;
            }
            if (QUOTA.test(r)) { report.stop = 'quota'; say('오늘 구글 용량(할당량)이 끝났어요 — 내일 이어서'); await shot('quota'); break; }
            if (sent) { note(u, 'requested'); report.requested.push(u); say(`/${n} 색인 생성 요청됨`); }
            else { report.failed.push({ u, why: 'no-confirm' }); say(`/${n} 요청 결과를 확인 못 함`); await shot(`fail-${n}`); }
            await closeDialogs(page);
          }
        }
        await sleep(2000);
      } catch (e) {
        report.failed.push({ u, why: e.message.split('\n')[0] }); say(`/${n} 실패: ${e.message.split('\n')[0]}`);
        await shot(`fail-${n}`);
      }
      save();
      streak = report.failed.at(-1)?.u === u ? streak + 1 : 0;
      if (streak >= 4) { report.stop = 'failing'; say('4편 연달아 실패해 멈춤 — 화면 기록을 Claude 가 본다'); break; }
    }
    report.left = pickTodo(posts, done, retry).length;
  } catch (e) {
    report.stop = `error: ${e.message.split('\n')[0]}`;
    say(`멈춤: ${report.stop}`);
  } finally {
    save();
    await Promise.race([page.close().catch(() => {}), sleep(5000)]);
    // 사용자의 브라우저는 닫지 않는다
  }
  say(`✅ 요청 ${report.requested.length}편 · 이미 색인 ${report.indexed.length}편 · 실패 ${report.failed.length}편 · 남은 글 ${report.left ?? '?'}편${report.stop ? ` (멈춤: ${report.stop})` : ''}`);
}
main().then(() => process.exit(0));
