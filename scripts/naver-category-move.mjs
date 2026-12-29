#!/usr/bin/env node
/**
 * 발행된 네이버 글을 옮길 표(content/archive/category-plan.tsv)대로 하위 카테고리로 한꺼번에 옮긴다.
 * 2026-11-04 사용자: "올라간 글들 위치를 카테고리에 맞게, 내 블로그를 들어가서 한번에 확인" —
 * 표는 naver-category-scan.mjs 가 블로그에서 직접 읽은 483편을 Claude 가 제목으로 나눈 것.
 *
 * 글을 하나씩 열어 고치지 않는다(수정은 블로그 지수에 좋지 않다 — CLAUDE.md). 블로그 글 목록의 '목록열기'에서
 * 글을 골라 카테고리만 바꾸는 화면을 쓴다. 이 화면은 실제로 본 적이 없어 글자로 찾고, 매 묶음 뒤 블로그를
 * 다시 읽어 정말 옮겨졌는지 확인한다. 확인이 안 되면 바로 멈춘다. '삭제'·'공개' 같은 글자가 든 버튼은 누르지 않는다.
 *
 *   node scripts/naver-category-move.mjs seongdaeeyo --look           읽기만 (목록 화면 모양을 남김)
 *   node scripts/naver-category-move.mjs seongdaeeyo --test           한 편만 옮겨 보고 확인
 *   node scripts/naver-category-move.mjs seongdaeeyo --all            한 편 시험 → 맞으면 나머지 전부
 *   [--out 폴더] [--plan content/archive/category-plan.tsv]
 *   --care   2026-11-09 사용자 "현재 블로그에 있는 글위치들 다 옮겨줘" — 표 대신 블로그에서 바로 읽어,
 *            생활·보장(과 그 하위 칸·예전 하위 칸)에 있는 글을 위 카테고리 3개(보험금·실비 / 병원비·돌봄 / 지원금·제도)로
 *            하위 없이 옮긴다. 칸은 발행 때와 같은 규칙(careTopFor — 제목으로). 이미 새 3칸에 있는 글은 그대로 둔다.
 *   --daily  2026-11-09 사용자 "맛집·카페, 여행·나들이 카테고리를 삭제할거야 — 맛집·카페 글들을 강팀장·일상으로":
 *            위 카테고리 '강팀장·일상'의 하위 칸(맛집·카페·여행·나들이 등)에 있는 글을 전부 '강팀장·일상' 으로 옮긴다.
 *            다른 위 카테고리 이름은 --daily-name <이름>.
 */
import { quietPage } from './lib/quiet-page.mjs';
import { chromium } from 'playwright';
import { careTopFor, CARE_TOPS, SUBCATEGORIES } from './lib/naver-subcategory.mjs';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const id = argv.find((a, i) => !a.startsWith('--') && !['--out', '--cdp', '--plan', '--live', '--daily-name'].includes(argv[i - 1]));
const CARE = argv.includes('--care');
const DAILY = argv.includes('--daily') ? opt('--daily-name', '강팀장·일상') : '';
const MODE = argv.includes('--all') ? 'all' : argv.includes('--test') ? 'test' : 'look';
const OUT = opt('--out', `dumps/category-move/${new Date().toISOString().slice(0, 10)}`);
const CDP = opt('--cdp', 'http://localhost:9222');
const PLAN = opt('--plan', 'content/archive/category-plan.tsv');
if (!id) { console.log('사용법: node scripts/naver-category-move.mjs <블로그 아이디> [--look|--test|--all]'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const LIVE = opt('--live', '');
// 2026-11-04 여섯 번째 실행: 검은 창이 사라져 몇 편 옮겼는지 알 수 없었다 — 줄마다 바로 파일(Drive)에 붙여 쓴다
const log = (s) => { console.log(s); lines.push(s); if (LIVE) { try { fs.mkdirSync(path.dirname(LIVE), { recursive: true }); fs.appendFileSync(LIVE, `${new Date().toTimeString().slice(0, 8)} ${s}\n`); } catch { /* */ } } };
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const BAD = /삭제|공개|발행|수정|스크랩|초기화|비공개|신고/; // 이 글자가 든 것은 절대 누르지 않는다

function readPlan() {
  const rows = fs.readFileSync(PLAN, 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  const head = rows.shift().split('\t');
  return rows.map((l) => Object.fromEntries(l.split('\t').map((v, i) => [head[i], v])));
}
async function getJson(page, url) {
  // 2026-11-04 여덟 번째 실행: 이동 확인 뒤 원래 창이 새로 고쳐지면서 읽기가 끊겼다 — 쪽이 다 뜰 때까지 기다렸다 3번까지 다시
  for (let k = 0; k < 3; k++) {
    try {
      const t = await page.evaluate(async (u) => (await fetch(u, { credentials: 'include' })).text(), url);
      try { return JSON.parse(t); } catch { return null; }
    } catch (e) {
      if (k === 2) throw e;
      await page.waitForLoadState('domcontentloaded').catch(() => {}); await sleep(3000);
    }
  }
  return null;
}
async function readCategories(page) {
  const j = await getJson(page, `https://m.blog.naver.com/api/blogs/${id}/category-list`);
  return (j?.result?.mylogCategoryList || []).map((c) => ({ no: c.categoryNo, name: norm(c.categoryName), parent: c.parentCategoryNo, count: c.postCnt }));
}
const TITLES = new Map(); // logNo → 제목 (--care 가 칸을 고를 때 쓴다)
const decode = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** logNo → 지금 카테고리 번호 (블로그에서 다시 읽음) */
async function readState(page) {
  const m = new Map();
  for (let p = 1; p <= 200; p++) {
    const j = await getJson(page, `https://m.blog.naver.com/api/blogs/${id}/post-list?categoryNo=0&itemCount=30&page=${p}`);
    const items = j?.result?.items || [];
    if (!items.length) break;
    for (const it of items) { m.set(String(it.logNo), Number(it.categoryNo)); TITLES.set(String(it.logNo), norm(decode(it.titleWithInspectMessage || it.title))); }
    await sleep(250);
  }
  return m;
}
async function save(page, name) {
  try {
    const f = page.frames().find((x) => /PostList|PostTitle/i.test(x.url())) || page.mainFrame();
    fs.writeFileSync(path.join(OUT, `${name}.txt`), `${f.url()}\n\n${(await f.evaluate(() => document.body.innerText)).slice(0, 60000)}`);
    fs.writeFileSync(path.join(OUT, `${name}.html`), (await f.content()).slice(0, 400000));
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 60, fullPage: true });
  } catch (e) { log(`  (화면 저장 실패: ${e.message.split('\n')[0]})`); }
}

/** 글 목록 화면을 '목록열기' + '글 관리'(체크칸) 상태로 연다. 목록(#toplistWrapper)이 있는 프레임을 돌려준다.
 *  2026-11-04 두 번째 실행 화면: '목록열기' 는 <a class="btn_openlist"><span class="blind">전체보기</span><span id="toplistSpanBlind">목록열기</span></a>
 *  (안 보이는 글자가 붙어 글자 맞춤으로는 못 찾았다), 열리면 #toplistWrapper 에 목록이 채워진다. 주인에게는 '관리' 상태(userTopListManageOpen)가 있다. */
async function openList(page, catNo, pageNo = 1) {
  await page.goto(`https://blog.naver.com/PostList.naver?blogId=${id}&categoryNo=${catNo}&from=postList`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(2500);
  const frames = () => [page.mainFrame(), ...page.frames()];
  let f = null;
  for (const x of frames()) { if (await x.locator('#toplistWrapper').count().catch(() => 0)) { f = x; break; } }
  if (!f) { log('  ✖ 목록 칸(#toplistWrapper)이 없음'); return null; }
  const W = f.locator('#toplistWrapper');
  if (!(await W.isVisible().catch(() => false))) {
    const open = f.locator('a.btn_openlist:has(#toplistSpanBlind), #toplistSpanBlind').first();
    await open.click().catch(() => {});
    await f.waitForFunction(() => { const w = document.querySelector('#toplistWrapper'); return w && w.offsetParent && w.querySelectorAll('a[href*="logNo"], a[logno]').length > 0; }, null, { timeout: 15000 }).catch(() => {});
    await sleep(1000);
  }
  const html0 = await W.innerHTML().catch(() => '');
  if (pageNo === 1 && !fs.existsSync(path.join(OUT, 'toplist-open.html'))) fs.writeFileSync(path.join(OUT, 'toplist-open.html'), html0.slice(0, 300000));
  // 2026-11-04 세 번째 실행 화면: 줄 수 #listCountToggle → #changeListCount a[data-value="30"],
  // 글관리 열기 #btnSwitchManager → #listManagerWrapper 안에 '설정 변경 · 태그달기 · 이동(a._cfmMovePost) · 삭제',
  // 쪽 번호 a._goPageTop._param(N), 다음 a.next._goPageTop. 체크칸 input._checkPost[name=logNo] value=글 번호.
  if (!/30/.test(await f.locator('#listCountView').innerText().catch(() => ''))) {
    await f.locator('#listCountToggle').click().catch(() => {}); await sleep(600);
    await f.locator('#changeListCount a[data-value="30"]').click().catch(() => {}); await sleep(2500);
  }
  if (!(await f.locator('#listManagerWrapper').isVisible().catch(() => false))) {
    await f.locator('#btnSwitchManager').click().catch(() => {}); await sleep(1200);
    log(`  글관리 열기: ${await f.locator('#listManagerWrapper').isVisible().catch(() => false) ? '열림' : '안 열림'}`);
  }
  if (pageNo > 1) {
    for (let k = 0; k < 6; k++) {
      const pg = f.locator(`#toplistWrapper a._goPageTop._param\\(${pageNo}\\)`);
      if (await pg.count().catch(() => 0)) { await pg.first().click().catch(() => {}); await sleep(2500); break; }
      const nx = f.locator('#toplistWrapper a.next._goPageTop');
      if (!(await nx.count().catch(() => 0))) return null;
      await nx.first().click().catch(() => {}); await sleep(2500);
    }
    const cur = norm(await f.locator('#toplistWrapper strong.page').first().innerText().catch(() => ''));
    if (!cur.startsWith(String(pageNo))) return null;
    if (!(await f.locator('#listManagerWrapper').isVisible().catch(() => false))) { await f.locator('#btnSwitchManager').click().catch(() => {}); await sleep(1000); }
  }
  if (pageNo === 1 && !fs.existsSync(path.join(OUT, 'toplist-manage.html'))) fs.writeFileSync(path.join(OUT, 'toplist-manage.html'), (await W.innerHTML().catch(() => '')).slice(0, 300000));
  return f;
}

/** 목록에 보이는 글 번호들 (체크칸 줄마다) */
async function visibleLogNos(frame) {
  return frame.evaluate(() => {
      const noOf = (cb) => {
        for (const a of ['value', 'data-log-no', 'data-logno', 'data-lognum']) { const v = cb.getAttribute(a) || ''; const m = /(\d{9,})/.exec(v); if (m) return m[1]; }
        let el = cb.parentElement;
        for (let d = 0; el && d < 8; d++, el = el.parentElement) {
          const set = new Set();
          for (const x of el.querySelectorAll('a[href], a[logno]')) { const ln = x.getAttribute('logno'); if (/^\d{9,}$/.test(ln || '')) { set.add(ln); continue; } const m = /logNo=(\d{9,})|\/(\d{9,})(?:[?#]|$)/.exec(x.href || ''); if (m) set.add(m[1] || m[2]); }
          if (set.size === 1) return [...set][0];
          if (set.size > 1) return '';
        }
        return '';
      };
    const out = [];
    for (const cb of (document.querySelector('#toplistWrapper') || document).querySelectorAll('input._checkPost[name=logNo], input[type=checkbox][name=logNo]')) { const no = noOf(cb); if (no) out.push(no); }
    return out;
  });
}

/** 목록에서 logNo 가 맞는 줄의 체크칸을 켠다. 켠 logNo 들을 돌려준다 */
async function checkRows(frame, want) {
  return frame.evaluate((wantList) => {
      const noOf = (cb) => {
        for (const a of ['value', 'data-log-no', 'data-logno', 'data-lognum']) { const v = cb.getAttribute(a) || ''; const m = /(\d{9,})/.exec(v); if (m) return m[1]; }
        let el = cb.parentElement;
        for (let d = 0; el && d < 8; d++, el = el.parentElement) {
          const set = new Set();
          for (const x of el.querySelectorAll('a[href], a[logno]')) { const ln = x.getAttribute('logno'); if (/^\d{9,}$/.test(ln || '')) { set.add(ln); continue; } const m = /logNo=(\d{9,})|\/(\d{9,})(?:[?#]|$)/.exec(x.href || ''); if (m) set.add(m[1] || m[2]); }
          if (set.size === 1) return [...set][0];
          if (set.size > 1) return '';
        }
        return '';
      };
    const want = new Set(wantList);
    const done = [];
    for (const cb of (document.querySelector('#toplistWrapper') || document).querySelectorAll('input._checkPost[name=logNo], input[type=checkbox][name=logNo]')) {
      const no = noOf(cb);
      if (no && want.has(no)) { if (!cb.checked) cb.click(); if (cb.checked) done.push(no); }
    }
    return done;
  }, [...want]);
}

/** '이동'(a._cfmMovePost) → 뜨는 창(새 창 또는 레이어)에서 대상 카테고리 → 확인. 어느 단계든 못 찾으면 false */
async function clickMove(page, frame, target) {
  const mv = frame.locator('#listManagerWrapper a._cfmMovePost');
  if (!(await mv.count().catch(() => 0)) || !(await mv.first().isVisible().catch(() => false))) { log('  ✖ \'이동\' 버튼이 안 보임'); return false; }
  const popP = page.context().waitForEvent('page', { timeout: 8000 }).catch(() => null);
  await mv.first().click(); log('  누름: 이동');
  const pop = await popP;
  if (pop) {
    pop.on('dialog', async (d) => { const m = d.message(); log(`  확인창(새 창): "${m.slice(0, 80)}"`); if (/이동|카테고리/.test(m) && !/삭제/.test(m)) await d.accept().catch(() => {}); else await d.dismiss().catch(() => {}); });
    await pop.waitForLoadState('domcontentloaded').catch(() => {}); await sleep(2000);
    log(`  새 창: ${pop.url().slice(0, 120)}`);
  } else await sleep(1500);
  const where = pop ? [pop.mainFrame(), ...pop.frames()] : [frame, page.mainFrame(), ...page.frames()];
  if (!fs.existsSync(path.join(OUT, 'move-window.html'))) {
    try { fs.writeFileSync(path.join(OUT, 'move-window.html'), (await where[0].content()).slice(0, 300000)); (pop || page).screenshot({ path: path.join(OUT, 'move-window.jpg'), type: 'jpeg', quality: 60, fullPage: true }).catch(() => {}); } catch { /* */ }
  }
  // 2026-11-04 네 번째 실행 화면(PostCategoryMoveForm.naver): 카테고리 드롭다운 #elCategorySelect(a.present_selected) →
  // #categoryNo a.item[data-index=<카테고리 번호>] (하위는 data-name 이 "- 이름"), 고르면 #elCategorySelect 의 data-categoryno 가 바뀜,
  // 확인 a.button_next._checkInput → 원래 창 listTopForm 을 /PostCategoryMove.naver 로 보낸다(새 창 _postMoveCfm).
  if (!pop) { log('  ✖ 이동 창이 새 창으로 안 떴음'); return false; }
  const P = pop.mainFrame();
  const item = P.locator(`#categoryNo a.item[data-index="${target.no}"]`);
  if (!(await item.count().catch(() => 0))) { log(`  ✖ 이동 창에 "${target.name}"(${target.no}) 칸이 없음`); await pop.close().catch(() => {}); return false; }
  const nm = norm(await item.first().getAttribute('data-name').catch(() => '')).replace(/^-\s*/, '');
  if (nm !== target.name) { log(`  ✖ 이동 창의 ${target.no}번 이름이 "${nm}" — 표의 "${target.name}" 와 달라 멈춤`); await pop.close().catch(() => {}); return false; }
  await P.locator('#elCategorySelect').click().catch(() => {}); await sleep(500);
  await item.first().click(); await sleep(500);
  const got = await P.locator('#elCategorySelect').getAttribute('data-categoryno').catch(() => '');
  if (String(got) !== String(target.no)) { log(`  ✖ 골랐는데 선택값이 ${got} (바라는 값 ${target.no}) — 멈춤`); await pop.close().catch(() => {}); return false; }
  log(`  고름: "${target.name}" (${target.no})`);
  // 2026-11-04 일곱 번째 실행: 23편 묶음에서 확인 누르기가 30초를 넘겨 오류로 끝났다 — 페이지 안에서 바로 누르고, 안 되면 한 번 더. 옮겨졌는지는 뒤에서 블로그를 다시 읽어 본다
  const pressed = await P.evaluate(() => { const b = document.querySelector('a.button_next._checkInput'); if (!b) return false; b.click(); return true; }).catch(() => null);
  if (pressed === false) { log('  ✖ 확인 버튼이 없음'); await pop.close().catch(() => {}); return false; }
  log(`  누름: 확인${pressed === null ? ' (창이 바로 닫힘)' : ''}`);
  await sleep(4000);
  await pop.close().catch(() => {});
  return true;
}

/** --care: 블로그에서 읽은 지금 상태로 옮길 표를 만든다. 생활·보장 줄기(생활·보장, 그 하위, 예전 생활보장 하위 이름, 새 3칸의 하위)에 있는 글만 */
const OLD_CARE_SUBS = new Set(CARE_TOPS.flatMap((t) => SUBCATEGORIES[t] || []));
function carePlan(cats, state) {
  const byNo = new Map(cats.map((c) => [c.no, c]));
  const tops = new Set(cats.filter((c) => !c.parent && CARE_TOPS.includes(c.name)).map((c) => c.no));
  const missing = CARE_TOPS.filter((t) => !cats.some((c) => !c.parent && c.name === t));
  if (missing.length) log(`⚠ 블로그에 위 카테고리 "${missing.join('", "')}" 가 안 보여요 — 그 칸으로 갈 글은 건너뜀`);
  const isCare = (no) => {
    const c = byNo.get(no); if (!c) return false;
    if (tops.has(no)) return false; // 이미 새 3칸 위 카테고리 — 그대로
    const p = c.parent ? byNo.get(c.parent) : null;
    return c.name === '생활·보장' || p?.name === '생활·보장' || (p && tops.has(p.no)) || OLD_CARE_SUBS.has(c.name);
  };
  const rows = [];
  for (const [logNo, no] of state) {
    if (!isCare(no)) continue;
    const title = TITLES.get(logNo) || '';
    // 2026-11-09 사용자 "생활보장도 지울거야 — 하위 카테고리 글들을 주제에 맞게": 하위 칸 글은 그 칸이 속한 새 위 칸으로
    // (실비·보험금청구·건강검진·질병정보 → 보험금·실비 / 의료비·건강보험·돌봄·요양 → 병원비·돌봄 / 생활 지원 제도·바뀌는 제도 → 지원금·제도),
    // 생활·보장 바로 아래 글만 제목 규칙(careTopFor)으로
    const subName = byNo.get(no)?.name || '';
    const bySub = CARE_TOPS.find((t) => (SUBCATEGORIES[t] || []).includes(subName));
    rows.push({ logNo, date: '', from: subName, to_parent: bySub || careTopFor({ category: '생활보장', title }), to_sub: '', title });
  }
  const cnt = {}; for (const r of rows) cnt[r.to_parent] = (cnt[r.to_parent] || 0) + 1;
  log(`[생활보장 → 새 3칸] 대상 ${rows.length}편: ${Object.entries(cnt).map(([k, v]) => `${k} ${v}`).join(' · ') || '없음'}`);
  try { fs.writeFileSync(path.join(OUT, 'care-plan.tsv'), ['logNo\tfrom\tto\ttitle', ...rows.map((r) => `${r.logNo}\t${r.from}\t${r.to_parent}\t${r.title}`)].join('\n') + '\n'); } catch { /* */ }
  return rows;
}

/** --daily: 위 카테고리 DAILY 의 하위 칸에 있는 글을 모두 위 카테고리로 */
function dailyPlan(cats, state) {
  const top = cats.find((c) => !c.parent && c.name === DAILY);
  if (!top) { log(`✖ 블로그에 위 카테고리 "${DAILY}" 가 안 보여요 — 카테고리 목록: ${cats.map((c) => c.name).join(', ')}`); return []; }
  const kids = new Map(cats.filter((c) => c.parent === top.no).map((c) => [c.no, c]));
  log(`[하위 칸 → ${DAILY}] 하위 칸: ${[...kids.values()].map((c) => `${c.name}(${c.count ?? '?'})`).join(' · ') || '없음'}`);
  const rows = [];
  for (const [logNo, no] of state) if (kids.has(no)) rows.push({ logNo, date: '', from: kids.get(no).name, to_parent: DAILY, to_sub: '', title: TITLES.get(logNo) || '' });
  log(`옮길 대상 ${rows.length}편`);
  try { fs.writeFileSync(path.join(OUT, 'daily-plan.tsv'), ['logNo\tfrom\tto\ttitle', ...rows.map((r) => `${r.logNo}\t${r.from}\t${r.to_parent}\t${r.title}`)].join('\n') + '\n'); } catch { /* */ }
  return rows;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  let browser;
  try { browser = await chromium.connectOverCDP(CDP); }
  catch (e) { console.error(`자동화용 크롬(${CDP})에 연결하지 못했어요: ${e.message.split('\n')[0]}`); process.exit(1); }
  const ctx = browser.contexts()[0] || await browser.newContext();
  const page = await quietPage(ctx);
  // 확인창: 이동·카테고리 이야기면 '확인', 그 밖은 모두 '취소'
  page.on('dialog', async (d) => {
    const m = d.message();
    log(`  확인창: "${m.slice(0, 80)}"`);
    if (/이동|카테고리|변경/.test(m) && !BAD.test(m.replace(/변경/g, ''))) await d.accept().catch(() => {}); else await d.dismiss().catch(() => {});
  });
  ctx.on('page', (np) => {
    np.on('dialog', async (d) => { const m = d.message(); log(`  확인창(다른 창): "${m.slice(0, 80)}"`); if (/이동|카테고리|변경/.test(m) && !/삭제/.test(m)) await d.accept().catch(() => {}); else await d.dismiss().catch(() => {}); });
    np.waitForLoadState('domcontentloaded').then(async () => { if (/PostCategoryMove\.naver/i.test(np.url())) { log(`  결과 창: ${(await np.evaluate(() => document.body?.innerText || '').catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)}`); } }).catch(() => {});
  });
  let code = 0;
  try {
    await page.goto(`https://m.blog.naver.com/${id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(1500);
    const cats = await readCategories(page);
    const byName = new Map(cats.map((c) => [`${c.parent ? cats.find((p) => p.no === c.parent)?.name + '>' : ''}${c.name}`, c]));
    let state = await readState(page);
    const plan = DAILY ? dailyPlan(cats, state) : CARE ? carePlan(cats, state) : readPlan();
    if (DAILY && !plan.length) { log('옮길 글이 없어요 (하위 칸이 이미 비었거나 위 카테고리를 못 찾음).'); return; }
    log(`[카테고리 옮기기] ${id} — ${MODE}, 블로그 글 ${state.size}편, 표 ${plan.length}줄`);
    const todo = [];
    let missingTarget = 0, gone = 0;
    for (const r of plan) {
      const key = r.to_sub ? `${r.to_parent}>${r.to_sub}` : r.to_parent;
      const t = byName.get(key);
      if (!t) { missingTarget++; continue; }
      if (!state.has(r.logNo)) { gone++; continue; }
      if (state.get(r.logNo) !== t.no) todo.push({ ...r, target: t, from: state.get(r.logNo) });
    }
    log(`옮길 글 ${todo.length}편 (이미 맞음 ${plan.length - todo.length - missingTarget - gone}, 블로그에 없음 ${gone}, 카테고리 이름 못 찾음 ${missingTarget})`);
    const by = {};
    for (const t of todo) { const k = `${cats.find((c) => c.no === t.from)?.name} → ${t.target.name}`; by[k] = (by[k] || 0) + 1; }
    for (const [k, v] of Object.entries(by)) log(`  ${k}: ${v}편`);

    if (MODE === 'look') {
      const f = await openList(page, 0);
      log(f ? `목록열기 화면: 체크칸 ${await f.locator('input[type=checkbox]').count()}개` : '목록열기 화면에서 체크칸을 못 찾음');
      await save(page, 'look-list');
      return;
    }

    let moved = 0;
    const limit = MODE === 'test' ? 1 : Infinity;
    let first = true;
    const pages = Math.ceil(state.size / 30) + 1;
    // 전체보기 목록을 쪽마다 돌며, 그 쪽에 보이는 옮길 글을 대상 카테고리별로 묶어 옮긴다 (옮겨도 전체보기 순서는 그대로)
    for (let pg = 1; pg <= pages && todo.length && moved < limit && !code; ) {
      const frame = await openList(page, 0, pg);
      if (!frame) { if (pg === 1) { log('✖ 목록열기 화면에서 체크칸을 못 찾음 — 멈춤'); await save(page, 'fail-list'); code = 2; } break; }
      const vis = new Set(await visibleLogNos(frame));
      if (pg === 1 && first) { log(`1쪽: 글 체크칸 ${await frame.locator('#toplistWrapper input[name=logNo]').count()}개, 글 번호 읽힘 ${vis.size}개 (${frame.url().slice(0, 120)})`); await save(page, 'list-page1'); }
      const here = todo.filter((t) => vis.has(t.logNo));
      if (!here.length) { pg++; continue; }
      const cnt = {};
      for (const t of here) cnt[t.target.no] = (cnt[t.target.no] || 0) + 1;
      const tno = Number(Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]);
      const target = here.find((t) => t.target.no === tno).target;
      let want = here.filter((t) => t.target.no === tno).map((t) => t.logNo);
      if (first || MODE === 'test') want = want.slice(0, 1);
      const checked = await checkRows(frame, want);
      if (!checked.length) { log(`✖ ${pg}쪽에서 옮길 글 체크칸을 켜지 못함 — 멈춤`); await save(page, 'fail-check'); code = 2; break; }
      log(`${pg}쪽 묶음: ${checked.length}편 → ${target.name}`);
      if (first) await save(page, 'first-checked');
      const ok = await clickMove(page, frame, target);
      if (!ok) { await save(page, 'fail-move'); code = 2; break; }
      state = await readState(page);
      let good = checked.filter((n) => state.get(n) === target.no);
      // 2026-11-04 다섯 번째 실행: 9편 묶음이 2/9 로 읽혀 멈췄다(59편째) — 블로그 목록이 늦게 바뀌는 것으로 보고 기다렸다 다시 읽는다
      for (let r = 1; r <= 3 && good.length !== checked.length; r++) {
        log(`  아직 ${good.length}/${checked.length}편 — ${r * 10}초 기다렸다 다시 읽음`);
        await sleep(r * 10000);
        state = await readState(page);
        good = checked.filter((n) => state.get(n) === target.no);
      }
      log(`  확인: ${good.length}/${checked.length}편 옮겨짐`);
      if (good.length !== checked.length) { log('✖ 블로그에서 다시 읽었더니 옮겨지지 않은 글이 있어 멈춤'); await save(page, 'fail-verify'); code = 2; break; }
      moved += good.length;
      for (const n of good) todo.splice(todo.findIndex((t) => t.logNo === n), 1);
      first = false;
    }
    if (!moved && !code) { log('✖ 목록에서 옮길 글을 하나도 찾지 못함 — list-page1 화면을 보고 고친다'); code = 2; }
    log(`\n끝: ${moved}편 옮김, 남은 글 ${todo.length}편`);
    if (MODE === 'test' && moved === 1) log('시험 한 편이 맞게 옮겨졌어요.');
  } catch (e) { log(`✖ 오류: ${e.message.split('\n')[0]}`); await save(page, 'fail-error'); code = 1; }
  finally {
    fs.writeFileSync(path.join(OUT, 'move-log.txt'), lines.join('\n') + '\n');
    await Promise.race([page.close().catch(() => {}), sleep(3000)]);
    // 사용자의 브라우저 — 끄지 않고 연결만 끊는다
  }
  process.exitCode = code;
}
main().then(() => process.exit(process.exitCode || 0), (e) => { console.error(e); process.exit(1); });
