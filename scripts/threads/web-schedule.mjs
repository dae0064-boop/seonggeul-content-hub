#!/usr/bin/env node
/**
 * 스레드 웹 예약 — 일상 묶음(content/threads/daily/<날짜>.md)의 글을 스레드 자체 '예약'으로 걸어 둔다.
 * (2026-11-14 사용자 "스레드도 20일까지 예약 진행해줘" — PC 가 그 시각에 깨어 있지 않아도 스레드 서버가 올린다)
 *
 *   node scripts/threads/web-schedule.mjs --daily 2026-11-15[,2026-11-16…] [--dry] [--out dumps/threads-sched/<시각>]
 *        [--marks <Drive ClaudeWorkspace\threads-scheduled>] [--cdp http://localhost:9222]
 *
 * 한 편마다: 새 탭 → '새로운 스레드' → 글 넣기 → 글이 원고와 같은지 다시 읽기 → (주제 칸) → 더 보기 → '예약...'
 *   → 달력에서 날짜 칸('2026년 11월 15일') → 시·분 칸 → 다시 읽어 확인 → '완료' → 창에 그 날짜·시각이 보이는지 확인
 *   → 그때만 마지막 버튼(예약)을 누른다 → 예약 표시(marks/<날짜>.tsv)에 한 줄. daily-post.mjs 는 이 표에 있는 글을 올리지 않는다.
 * 지키는 것: 날짜·시각 확인이 하나라도 안 되면 마지막 버튼을 누르지 않고 '취소 → 삭제'로 버린다(지금 바로 게시가 되면 되돌릴 수 없다).
 *   --check 는 크롬 없이 새로 걸 글이 있는지만 본다: 코드 0 = 있음, 3 = 없음 (threads-blog.ps1 이 크롬을 켜기 전에 부른다, 2026-12-17)
 *   --dry 는 '완료'까지 하고 화면을 찍은 뒤 버린다. 시각이 지금부터 30분 안쪽인 글은 걸지 않는다.
 */
import { quietPage } from '../lib/quiet-page.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const DRY = argv.includes('--dry');
const CDP = opt('--cdp', 'http://localhost:9222');
const stamp = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16).replace(/[T:]/g, (c) => (c === 'T' ? '_' : ''));
const OUT = opt('--out', `dumps/threads-sched/${stamp}`);
const MARKS = opt('--marks', '');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const dates = (opt('--daily', '') || '').split(',').map((s) => s.trim()).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
// (2026-12-02 사용자 "블로그글도 같이") 블로그 유입 묶음 — 본문 + '스레드에 추가' 2/2 에 네이버 글 주소. 주소는 이미 공개된 글에서만 찾는다(예약 때 열려 있어야 한다)
const blogDates = (opt('--blog', '') || '').split(',').map((s) => s.trim()).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
// (2026-11-26) 보험 심의글(--insurance) 예약은 곰스·심의를 안 쓰게 되어 지웠다.
const insSpec = [];
// 📴 content/threads/STOP-FROM 첫 줄 날짜부터는 걸지 않는다 (2026-12-26 사용자 "1월 25일부터는 중지")
const stopFile = path.join(ROOT, 'content', 'threads', 'STOP-FROM');
const stopFrom = fs.existsSync(stopFile) ? (fs.readFileSync(stopFile, 'utf8').match(/\d{4}-\d{2}-\d{2}/) || [''])[0] : '';
if (stopFrom) {
  const cut = [...dates, ...blogDates].filter((d) => d >= stopFrom);
  for (const a of [dates, blogDates]) a.splice(0, a.length, ...a.filter((d) => d < stopFrom));
  if (cut.length) console.log(`${stopFrom} 부터 멈춤 (STOP-FROM) — ${[...new Set(cut)].join(', ')} 은 걸지 않음`);
  if (cut.length && !dates.length && !blogDates.length) process.exit(argv.includes('--check') ? 3 : 0);
}
if ((!dates.length && !insSpec.length && !blogDates.length) || argv.includes('--help')) { console.log(fs.readFileSync(new URL(import.meta.url)).toString().split('*/')[0]); process.exit(dates.length || insSpec.length || blogDates.length ? 0 : 1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (s) => console.log(s);
if (!argv.includes('--check')) fs.mkdirSync(OUT, { recursive: true });
const norm = (s) => String(s || '').replace(/\s+/g, '');

/** 일상 묶음 읽기: '## N' 아래 '시각: HH:MM', '주제: …', 빈 줄 뒤 본문 */
function readDaily(d) {
  const f = path.join(ROOT, 'content', 'threads', 'daily', `${d}.md`);
  if (!fs.existsSync(f)) return [];
  const parts = fs.readFileSync(f, 'utf8').replace(/\r/g, '').split(/^## \d+\s*$/m).slice(1);
  return parts.map((p) => {
    const lines = p.split('\n');
    const meta = {}; let i = 0;
    for (; i < lines.length; i++) { const m = lines[i].match(/^(시각|주제|태그|마음):\s*(.*)$/); if (m) meta[m[1]] = m[2].trim(); else if (lines[i].trim() && Object.keys(meta).length) break; }
    const body = lines.slice(i).join('\n').trim();
    return { date: d, time: meta['시각'], topic: meta['태그'] || meta['주제'] || '', text: body }; // 2026-12-02 '태그:' 가 있으면 그것(넓은 말)
  }).filter((x) => /^\d{2}:\d{2}$/.test(x.time || '') && x.text);
}

/** 블로그 유입 묶음: '## N' 아래 '갈래·원고·시각·태그', 빈 줄 뒤 본문. 2/2 = 그 원고의 네이버 주소 */
let postList = null;
async function readBlog(d) {
  const f = path.join(ROOT, 'content', 'threads', 'blog', `${d}.md`);
  if (!fs.existsSync(f)) return [];
  const { fetchPostList, readMyBlogId, normTitle } = await import('../lib/naver-related.mjs');
  const blogId = readMyBlogId(path.join(ROOT, 'content', 'research', 'my-blog.txt'));
  const list = await (postList ??= fetchPostList(blogId, { pages: 10 })); // 날짜마다 다시 읽지 않는다 (2026-12-26 — 28일 치 확인이 2분 넘음)
  const parts = fs.readFileSync(f, 'utf8').replace(/\r/g, '').split(/^## \d+\s*$/m).slice(1);
  const out = [];
  for (const p of parts) {
    const [head, ...rest] = p.trim().split(/\n\s*\n/);
    const meta = {}; for (const l of head.split('\n')) { const m = l.match(/^([^:：]+)[:：]\s*(.*)$/); if (m) meta[m[1].trim()] = m[2].trim(); }
    const slug = meta['원고'] || '';
    const pf = ['posts', path.join('threads', 'blog', 'src')].map((x) => path.join(ROOT, 'content', x, `${slug}.md`)).find((x) => fs.existsSync(x));
    const title = meta['제목'] || (pf ? ((fs.readFileSync(pf, 'utf8').match(/^title:\s*(.+)$/m) || [])[1] || '').trim() : '');
    const hit = title && list.find((x) => normTitle(x.title) === normTitle(title));
    out.push({ date: d, time: meta['시각'], topic: meta['태그'] || '', text: rest.join('\n\n').trim(), reply: hit ? `https://blog.naver.com/${blogId}/${hit.logNo}` : '', noLink: !hit, slug, title });
  }
  return out.filter((x) => /^\d{2}:\d{2}$/.test(x.time || '') && x.text);
}

const marksFile = (d) => (MARKS ? path.join(MARKS, `${d}.tsv`) : '');
function marked(it) {
  const f = marksFile(it.date); if (!f || !fs.existsSync(f)) return false;
  const first = norm(it.text.split('\n')[0]);
  return fs.readFileSync(f, 'utf8').split(/\r?\n/).some((l) => { const [t, fl] = l.split('\t'); return t === it.time && norm(fl) === first; });
}
function mark(it) {
  const f = marksFile(it.date); if (!f) return;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.appendFileSync(f, `${it.time}\t${it.text.split('\n')[0]}\t${new Date().toISOString()}${it.n ? `\t보험 ${it.n}편` : ''}\n`);
}

// 스레드는 예약을 25개까지만 받는다 (2026-12-26 실제 화면 '스레드를 최대 25개까지 예약할 수 있습니다') — 아직 안 나간 예약 수를 표에서 센다
const CAP = 25;
function roomLeft() {
  if (!MARKS || !fs.existsSync(MARKS)) return CAP;
  let n = 0;
  for (const f of fs.readdirSync(MARKS)) {
    const d = (f.match(/^(\d{4}-\d{2}-\d{2})\.tsv$/) || [])[1]; if (!d) continue;
    for (const l of fs.readFileSync(path.join(MARKS, f), 'utf8').split(/\r?\n/)) { const t = l.split('\t')[0]; if (/^\d{2}:\d{2}$/.test(t) && Date.parse(`${d}T${t}:00+09:00`) > Date.now()) n++; }
  }
  return Math.max(0, CAP - n);
}

let shotN = 0;
async function shot(page, name) {
  const base = path.join(OUT, `${String(++shotN).padStart(3, '0')}-${name}`);
  await page.screenshot({ path: `${base}.jpg`, type: 'jpeg', quality: 55 }).catch(() => {});
  const t = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map((d) => d.innerText).join('\n---\n')).catch(() => '');
  fs.writeFileSync(`${base}.txt`, t);
}

async function clickText(scope, re) {
  const c = scope.locator('[role="button"], button, [role="menuitem"], [role="option"], a');
  const n = await c.count().catch(() => 0);
  for (let i = 0; i < n; i++) {
    const el = c.nth(i);
    if (!(await el.isVisible().catch(() => false))) continue;
    const label = ((await el.innerText().catch(() => '')) || '').trim() || ((await el.getAttribute('aria-label').catch(() => '')) || '').trim();
    if (label && label.length <= 30 && re.test(label)) { await el.click({ timeout: 5000 }); await sleep(1500); return label; }
  }
  return null;
}

async function discard(page) {
  // 취소 → '삭제'(버리기). 게시 버튼은 누르지 않는다
  const dlg = page.locator('[role="dialog"]').first();
  await clickText(dlg, /^취소$/).catch(() => {});
  await sleep(1200);
  const d2 = page.locator('[role="dialog"], [role="alertdialog"]').last();
  await clickText(d2, /^(삭제|버리기|저장 안 함|Discard|Delete|Don't save)$/i).catch(() => {});
  await sleep(1000);
}

async function scheduleOne(ctx, it) {
  const tag = `${it.date} ${it.time}`;
  // 묶음의 머리 줄(마음: 등)이 본문에 섞이면 그대로 올라간다 — 2026-12-21 실제로 12/22 글 4편에 섞여 걸렸다
  const head = it.text.match(/^(시각|주제|태그|마음|갈래|원고|제목)\s*[:：]/m);
  if (head) return { ok: false, why: `본문에 '${head[0]}' 줄이 섞였어요` };
  if (tooLate(it)) return { ok: true, skip: true, why: '시각이 30분 안쪽이거나 지나 건너뜀' };
  const page = await quietPage(ctx);
  try {
    await page.setViewportSize({ width: 1280, height: 900 }).catch(() => {});
    await page.goto('https://www.threads.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(5000);
    // 다른 계정으로 로그인돼 있으면 걸지 않는다 (2026-12-03)
    const mine = await page.evaluate(() => [...document.querySelectorAll('a')].filter((x) => /^\/@/.test(x.getAttribute('href') || '') && (x.innerText.trim() === '프로필' || [...x.querySelectorAll('title')].some((t) => t.textContent === '프로필'))).map((x) => x.getAttribute('href')));
    if (!mine.includes(`/@${opt('--account', '___sd.eyo')}`)) return { ok: false, why: `로그인 계정이 달라요 (${mine[0] || '로그인 안 됨'})` };
    if (!(await clickText(page, /^새로운 스레드$/))) return { ok: false, why: "'새로운 스레드' 버튼 못 찾음" };
    await sleep(1500);
    const dlg = page.locator('[role="dialog"]').first();
    const box = dlg.locator('[role="textbox"][contenteditable="true"]').first();
    await box.waitFor({ state: 'visible', timeout: 12000 }).catch(() => {}); // 창이 늦게 뜨는 날이 있다 (2026-12-20 '글 칸 못 찾음')
    if (!(await box.isVisible().catch(() => false))) return { ok: false, why: '글 칸 못 찾음' };
    await box.click();
    const lines = it.text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i]) await page.keyboard.insertText(lines[i]);
      if (i < lines.length - 1) { await page.keyboard.press('Shift+Enter'); await sleep(80); }
    }
    await sleep(800);
    const typed = await box.innerText().catch(() => '');
    if (norm(typed) !== norm(it.text)) { await shot(page, `${it.time.replace(':', '')}-text-mismatch`); await discard(page); return { ok: false, why: '넣은 글이 원고와 달라요' }; }

    // 주제(커뮤니티 또는 주제) — 안 되면 주제 없이 간다
    let topicOk = false;
    if (it.topic) {
      const tf = dlg.locator('input').first();
      if (await tf.isVisible().catch(() => false)) {
        await tf.click().catch(() => {}); await tf.fill(it.topic).catch(() => {}); await sleep(2000);
        // 맨 위 항목을 무조건 고르면 '연말' 이 '연말정산' 으로 붙는다 (2026-12-21) — 첫 줄이 똑같은 것만 고르고, 없으면 주제 없이
        const opts = page.locator('[role="option"], [role="listbox"] [role="button"]');
        const names = (await opts.allInnerTexts().catch(() => [])).map((t) => t.trim().split('\n')[0]);
        const hitI = names.findIndex((t) => norm(t) === norm(it.topic));
        if (hitI >= 0) { await opts.nth(hitI).click().catch(() => {}); await sleep(1000); }
        else if (names.length) { log(`  주제 '${it.topic}' 와 같은 항목 없음: ${names.slice(0, 6).join(' · ')}`); await tf.fill('').catch(() => {}); await sleep(500); await box.click().catch(() => {}); await sleep(500); }
        else { await page.keyboard.press('Enter').catch(() => {}); await sleep(1000); }
        topicOk = norm(await dlg.innerText().catch(() => '')).includes(norm(it.topic));
      }
    }

    // 보험글: '스레드에 추가' → 2/2 글 + 배너 사진
    if (it.reply) {
      if (!(await clickText(dlg, /^스레드에 추가$/))) { await discard(page); return { ok: false, why: "'스레드에 추가' 못 찾음" }; }
      await sleep(1200);
      const boxes = dlg.locator('[role="textbox"][contenteditable="true"]');
      if ((await boxes.count()) < 2) { await shot(page, `${it.time.replace(':', '')}-no-reply-box`); await discard(page); return { ok: false, why: '2/2 글 칸 못 찾음' }; }
      const b2 = boxes.nth(1);
      await b2.click();
      const rl = it.reply.split('\n');
      for (let i = 0; i < rl.length; i++) {
        if (rl[i]) await page.keyboard.insertText(rl[i]);
        if (i < rl.length - 1) { await page.keyboard.press('Shift+Enter'); await sleep(80); }
      }
      await sleep(800);
      if (norm(await b2.innerText().catch(() => '')) !== norm(it.reply)) { await shot(page, `${it.time.replace(':', '')}-reply-mismatch`); await discard(page); return { ok: false, why: '2/2 글이 원고와 달라요' }; }
      if (norm(await boxes.nth(0).innerText().catch(() => '')) !== norm(it.text)) { await discard(page); return { ok: false, why: '1/2 글이 바뀌었어요' }; }
      const fin = dlg.locator('input[type="file"]');
      const nf = it.image ? await fin.count() : -1;
      if (nf === -1) { await sleep(3000); await shot(page, `${it.time.replace(':', '')}-link`); } else {
      if (!nf) { await discard(page); return { ok: false, why: '사진 칸 못 찾음' }; }
      await fin.nth(nf - 1).setInputFiles(it.image);
      await sleep(4000);
      // 사진이 2/2 칸(두 번째 글)에 붙었는지 — 두 번째 글 칸보다 아래에 큰 그림이 있어야 한다
      const placed = await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"]'); const bx = d.querySelectorAll('[role="textbox"][contenteditable="true"]');
        if (bx.length < 2) return 'no-box';
        const y1 = bx[0].getBoundingClientRect().bottom, y2 = bx[1].getBoundingClientRect().top;
        const big = [...d.querySelectorAll('img')].map((im) => im.getBoundingClientRect()).filter((r) => r.height > 60);
        return { below2: big.filter((r) => r.top > y2).length, between: big.filter((r) => r.top > y1 && r.top < y2).length };
      }).catch(() => null);
      await shot(page, `${it.time.replace(':', '')}-image`);
      if (!placed || placed.below2 !== 1 || placed.between !== 0) { await discard(page); return { ok: false, why: `배너가 2/2 에만 붙었는지 확인 안 됨 ${JSON.stringify(placed)}` }; }
      }
    }

    let schedOpen = null;
    for (let k = 0; k < 3 && !schedOpen; k++) { // 메뉴가 안 열리거나 늦는 때가 있다 (2026-12-21) — 세 번까지
      if (!(await clickText(dlg, /^더 보기$/))) { await discard(page); return { ok: false, why: "'더 보기' 못 찾음" }; }
      for (let w = 0; w < 4 && !schedOpen; w++) { schedOpen = await clickText(page, /^예약(\.{3}|…)?$/); if (!schedOpen) await sleep(700); }
    }
    if (!schedOpen) { await shot(page, `${it.time.replace(':', '')}-no-sched`); await discard(page); return { ok: false, why: "'예약...' 메뉴 못 찾음" }; }
    await sleep(1200);
    const [Y, M, D] = it.date.split('-').map(Number);
    const label = `${Y}년 ${M}월 ${D}일`;
    // 달력 — 그 달이 보일 때까지 '다음 달' (최대 2번)
    let cell = null;
    for (let k = 0; k < 3 && !cell; k++) {
      const cells = page.locator('[role="grid"][aria-label="날짜 선택"] [role="gridcell"]');
      // 달력이 다 그려지기 전에 찾으면 그 달을 지나쳐 버린다 (2026-12-24 실제: 12월 → 3월)
      for (let w = 0; w < 12; w++) { const t = await cells.allInnerTexts().catch(() => []); if (t.length >= 28 && t.some((x) => /\d+년 \d+월/.test(x))) break; await sleep(500); }
      const n = await cells.count();
      for (let i = 0; i < n; i++) { const t = (await cells.nth(i).innerText().catch(() => '')) || ''; if (t.startsWith(label + ' ')) { cell = cells.nth(i); break; } }
      if (!cell) { const nx = page.locator('button[aria-label="다음 달"]'); if (await nx.isVisible().catch(() => false)) { await nx.click(); await sleep(800); } }
    }
    if (!cell) { await shot(page, `${it.time.replace(':', '')}-no-date`); await discard(page); return { ok: false, why: `달력에서 ${label} 못 찾음` }; }
    await cell.click(); await sleep(800);
    const tIn = [];
    for (let i = 0; i < await page.locator('input[type="text"]').count(); i++) { const el = page.locator('input[type="text"]').nth(i); if (await el.isVisible().catch(() => false) && !(await el.evaluate((e) => !!e.closest('[role="dialog"]')))) tIn.push(el); }
    if (tIn.length < 2) { await shot(page, `${it.time.replace(':', '')}-no-time`); await discard(page); return { ok: false, why: '시·분 칸 못 찾음' }; }
    const [hh, mm] = it.time.split(':');
    for (const [el, v] of [[tIn[0], hh], [tIn[1], mm]]) { await el.click(); await page.keyboard.press('Control+A'); await page.keyboard.type(v, { delay: 60 }); await sleep(400); }
    await page.keyboard.press('Tab').catch(() => {}); await sleep(500);
    const hv = await tIn[0].inputValue().catch(() => ''); const mv = await tIn[1].inputValue().catch(() => '');
    const selOk = await cell.evaluate((e) => e.getAttribute('aria-selected') === 'true' || /selected|checked/i.test(e.className) || !!e.querySelector('[aria-selected="true"]')).catch(() => false);
    await shot(page, `${it.time.replace(':', '')}-picker`);
    if (hv.padStart(2, '0') !== hh || mv.padStart(2, '0') !== mm) { await page.keyboard.press('Escape'); await discard(page); return { ok: false, why: `시각 칸이 ${hv}:${mv} 로 읽혀요` }; }
    if (!(await clickText(page, /^완료$/))) { await page.keyboard.press('Escape'); await discard(page); return { ok: false, why: "'완료' 못 찾음" }; }
    await sleep(1500);
    await shot(page, `${it.time.replace(':', '')}-after-done`);
    const dtext = (await dlg.innerText().catch(() => '')) || '';
    // 창 위쪽 줄에 예약 날짜·시각이 나온다 — 2026-11-14 실제: '내일 오전 7:00 GMT+9에 게시 예정'
    const h12 = String(((Number(hh) + 11) % 12) + 1);
    const ampm = Number(hh) < 12 ? '오전' : '오후';
    const kstToday = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const kstTomorrow = new Date(Date.now() + 33 * 3600000).toISOString().slice(0, 10);
    const dayWords = [`${M}\\s*월\\s*${D}\\s*일`]; if (it.date === kstTomorrow) dayWords.push('내일'); if (it.date === kstToday) dayWords.push('오늘');
    // 2~6일 뒤는 요일로 나온다 — 실제: '월요일 오후 7:30 GMT+9에 게시 예정' (11/14 에 11/16 글)
    const ahead = Math.round((Date.parse(`${it.date}T00:00:00Z`) - Date.parse(`${kstToday}T00:00:00Z`)) / 86400000);
    if (ahead >= 2 && ahead <= 6) dayWords.push(['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'][new Date(`${it.date}T12:00:00Z`).getUTCDay()]);
    const bar = (dtext.split('\n').find((l) => /게시 예정/.test(l)) || '');
    const seesDate = new RegExp(`(${dayWords.join('|')})`).test(bar);
    const seesTime = new RegExp(`${ampm}\\s*${h12}\\s*:\\s*${mm}`).test(bar);
    if (!seesDate || !seesTime) log(`  예약 줄: '${bar}'`);
    const btns = [];
    const cb = dlg.locator('[role="button"], button');
    for (let i = 0; i < await cb.count(); i++) { const t = ((await cb.nth(i).innerText().catch(() => '')) || '').trim(); if (t) btns.push(t); }
    const finalBtn = btns.find((t) => /^(예약|예약하기|Schedule)$/i.test(t));
    topicOk = !it.topic || norm(dtext).includes(norm(it.topic));
    const info = { seesDate, seesTime, selOk, topicOk, finalBtn: finalBtn || null, buttons: btns.slice(-6) };
    if (DRY) { await discard(page); return { ok: true, dry: true, info }; }
    if (!(seesDate && seesTime && finalBtn)) { await discard(page); return { ok: false, why: `예약 확인 안 됨 ${JSON.stringify(info)}` }; }
    await clickText(dlg, new RegExp(`^${finalBtn}$`));
    await sleep(4000);
    await shot(page, `${it.time.replace(':', '')}-sent`);
    const capped = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((d) => /최대\s*\d+개까지 예약/.test(d.innerText || ''))).catch(() => false);
    if (capped) { await clickText(page.locator('[role="dialog"], [role="alertdialog"]').last(), /^확인$/).catch(() => {}); await discard(page); return { ok: true, skip: true, full: true, why: '예약 25개가 꽉 참 — 글이 나가면 다음 실행이 이어서' }; }
    const still = await page.locator('[role="dialog"]').first().isVisible().catch(() => false);
    if (still) return { ok: false, why: '예약 버튼 뒤에도 창이 남아 있어요 — 화면 확인 필요', info };
    mark(it);
    try { fs.utimesSync(LOCK, new Date(), new Date()); } catch { /* 없음 */ }
    return { ok: true, info };
  } finally {
    await page.close().catch(() => {});
    log(`  (${tag} 탭 닫음)`);
  }
}

const tooLate = (it) => Date.parse(`${it.date}T${it.time}:00+09:00`) - Date.now() < 30 * 60000;

// --check: 새로 걸 글이 있는지만 본다 — 크롬을 켜지 않는다 (2026-12-17 사용자 "작업 안 해도 왜 맨날 켜지지?")
//   모르겠으면(목록 읽기 실패 등) '있음'으로 끝내 예전처럼 돌게 한다 — 예약이 빠지는 것보다 창이 한 번 뜨는 게 낫다
if (argv.includes('--check')) {
  let need = 0;
  try {
    for (const [kind, ds] of [['일상', dates], ['블로그 유입', blogDates]]) for (const d of ds) {
      const items = kind === '일상' ? readDaily(d) : await readBlog(d);
      const todo = items.filter((it) => !marked(it) && !tooLate(it) && !it.noLink);
      if (items.length) log(`${d} ${kind} ${items.length}편 · 새로 걸 글 ${todo.length}편${items.some((it) => it.noLink && !marked(it)) ? ' (네이버 공개 기다리는 글 있음)' : ''}`);
      need += todo.length;
    }
  } catch (e) { log(`확인 실패 — 걸 글이 있는 것으로 본다: ${String(e.message || e).split('\n')[0]}`); process.exit(0); }
  const room = roomLeft();
  if (need && !room) log(`예약 ${CAP}개가 꽉 참 — 글이 나가면 이어서`);
  process.exit(need && room ? 0 : 3);
}

// 두 번 동시에 돌면 같은 글이 두 번 걸린다 — 30분 안의 잠금이 있으면 쉰다 (2026-12-03)
const LOCK = path.join(ROOT, 'dumps', 'threads-web.lock');
fs.mkdirSync(path.dirname(LOCK), { recursive: true });
if (fs.existsSync(LOCK) && Date.now() - fs.statSync(LOCK).mtimeMs > 30 * 60000) fs.unlinkSync(LOCK);
try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); } catch { log('다른 예약 작업이 도는 중 — 쉼'); process.exit(0); }
process.on('exit', () => { try { fs.unlinkSync(LOCK); } catch { /* 이미 없음 */ } });
let browser;
const result = [];
try {
  browser = await chromium.connectOverCDP(CDP);
  const ctx = browser.contexts()[0];
  // 가까운 날짜부터 (한도 25개 — 2026-12-26)
  const jobs = [...dates.map((d) => ['daily', d]), ...blogDates.map((d) => ['blog', d])].sort((a, b) => a[1].localeCompare(b[1]));
  let full = roomLeft() === 0;
  if (full) log(`예약 ${CAP}개가 꽉 참 — 글이 나가면 다음 실행이 이어서`);
  for (const [kind, d] of (result.some((r) => !r.ok) || (DRY && insSpec.length)) ? [] : jobs) {
    if (full) break;
    const only = opt('--only', '');
    const items = (kind === 'blog' ? await readBlog(d) : readDaily(d)).filter((x) => !only || x.time === only);
    log(`${d} ${kind === 'blog' ? '블로그 유입' : '일상'} ${items.length}편`);
    const chk = kind === 'blog' ? (await import('./blog-set.mjs')).checkSet : (await import('./daily-set.mjs')).checkDaily;
    const setFile = path.join(ROOT, 'content', 'threads', kind, `${d}.md`);
    if (!fs.existsSync(setFile)) continue;
    const errs = chk(setFile).errors;
    if (errs.length) { log(`  ✗ 검사 불통과 — 걸지 않음: ${errs[0]}`); result.push({ date: d, ok: false, why: errs[0] }); continue; }
    for (const it of items) {
      if (marked(it)) { log(`  ${it.time} 이미 예약됨`); result.push({ ...it, ok: true, skip: true }); continue; }
      if (it.noLink) { log(`  ${it.time} 아직 네이버에 공개 안 됨 — 다음에`); continue; }
      let r;
      try { r = await scheduleOne(ctx, it); } catch (e) { r = { ok: false, why: String(e.message || e).split('\n')[0] }; }
      log(`  ${r.ok ? '✓' : '✗'} ${it.time} ${it.text.split('\n')[0].slice(0, 20)}${r.dry ? ' (시험)' : ''}${r.why ? ' — ' + r.why : ''}${r.info ? ' ' + JSON.stringify(r.info) : ''}`);
      result.push({ date: it.date, time: it.time, first: it.text.split('\n')[0], ...r });
      if (r.full || (r.ok && !DRY && roomLeft() === 0)) { full = true; log(`  예약 ${CAP}개가 꽉 참 — 나머지는 다음 실행`); break; }
      if (!r.ok && !r.dry) break; // 하나 실패하면 멈춘다 — 화면을 보고 고친다
      if (DRY) break;             // 시험은 한 편만
    }
    if (DRY || result.some((r) => !r.ok)) break;
  }
} catch (e) {
  log(`✗ 오류 — ${String(e.message || e).split('\n')[0]}`);
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(result, null, 1));
  if (browser) await browser.close().catch(() => {}); // CDP 연결만 끊는다
  log(`기록: ${OUT}`);
  if (result.some((r) => !r.ok)) process.exitCode = 2;
}
