#!/usr/bin/env node
/**
 * 티스토리 글 비공개 돌리기 (2026-12-02 사용자 — 애드센스 우선, 약한 글 정리 A 묶음 "비공개 진행해").
 * PC 의 자동화용 크롬(9222, 카카오 로그인)에 붙어 관리 화면 '변경 → 비공개' 가 보내는 요청
 * (PUT /manage/posts/visibility.json  ids=<번호>&visibility=PRIVATE — 2026-12-02 실제 화면에서 확인)을 그대로 쓴다.
 * 삭제는 하지 않는다. 되돌릴 때는 --public.
 *
 *   node scripts/tistory-visibility.mjs --list content/tistory-prune/2026-12-02-list.md --dry-run   제목 ↔ 글 번호 맞추기만
 *   node scripts/tistory-visibility.mjs --list content/tistory-prune/2026-12-02-list.md --apply     A 묶음을 비공개로
 *   node scripts/tistory-visibility.mjs --ids 7,12 --public --apply                                   되돌리기
 *
 * 결과는 content/tistory-prune/<목록 이름>-done.tsv (글 번호·제목·바꾸기 전·바꾼 뒤). 브라우저는 닫지 않고 새 탭만 닫는다.
 */
import { quietPage } from './lib/quiet-page.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const has = (k) => argv.includes(k);
const BLOG = opt('--blog', 'seongdaeeyo');
const CDP = opt('--cdp', 'http://localhost:9222');
const LIST = opt('--list');
const TO = has('--public') ? 'PUBLIC' : 'PRIVATE';
const APPLY = has('--apply');
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

// 목록 파일의 'A.' 표에서 제목만 꺼낸다
const SECTION = opt('--section', 'A'); // 2026-12-02 사용자 "C도 비공개" — 묶음을 고른다
function aTitles(file) {
  const md = fs.readFileSync(file, 'utf8');
  const sec = md.split(/^## /m).find((s) => s.startsWith(SECTION + '.'));
  if (!sec) throw new Error(`목록에 "## ${SECTION}." 묶음이 없습니다`);
  return sec.split('\n').filter((l) => /^\| 20\d\d-/.test(l)).map((l) => norm(l.split('|')[2]));
}

const browser = await chromium.connectOverCDP(CDP);
const page = await quietPage(browser.contexts()[0]);
try {
  await page.goto(`https://${BLOG}.tistory.com/manage/posts`, { waitUntil: 'networkidle', timeout: 60000 });
  if (/auth\/login|accounts\.kakao/.test(page.url())) throw new Error(`티스토리 로그인이 풀렸습니다 — ${page.url()}`);

  // 글 전체 목록 (관리 화면과 같은 요청)
  const all = await page.evaluate(async () => {
    const out = [];
    for (let pg = 1; pg < 100; pg++) {
      const j = await (await fetch(`/manage/posts.json?category=-3&page=${pg}&searchKeyword=&searchType=title&visibility=all`)).json();
      out.push(...j.items.map((i) => ({ id: i.id, title: i.title, visibility: i.visibility })));
      if (!j.items.length || out.length >= j.totalCount) break;
    }
    return out;
  });
  console.log(`티스토리 글 ${all.length}편 읽음`);

  let targets = [];
  if (opt('--ids')) {
    const ids = opt('--ids').split(',');
    targets = all.filter((p) => ids.includes(String(p.id)));
  } else {
    const want = aTitles(LIST);
    const byTitle = new Map();
    for (const p of all) { const k = norm(p.title); byTitle.set(k, [...(byTitle.get(k) || []), p]); }
    const missing = [], dup = [];
    for (const t of want) {
      const hit = byTitle.get(t) || [];
      if (hit.length === 1) targets.push(hit[0]);
      else if (hit.length && hit.every((h) => !/RESERVED/.test(h.visibility))) { targets.push(...hit); dup.push(t); } // 같은 제목으로 두 번 올라간 지난 글 — 모두 같은 묶음
      else (hit.length ? dup : missing).push(t);
    }
    console.log(`${SECTION} 묶음 ${want.length}편 → 맞춘 글 ${targets.length}편 · 못 찾음 ${missing.length} · 같은 제목 여러 편 ${dup.length}`);
    for (const t of missing) console.log('  못 찾음:', t);
    for (const t of dup) console.log('  같은 제목 여러 편(모두 포함):', t);
  }
  const todo = targets.filter((p) => p.visibility !== TO);
  console.log(`바꿀 글 ${todo.length}편 (이미 ${TO} ${targets.length - todo.length}편)`);
  if (!APPLY) { for (const p of todo.slice(0, 200)) console.log(`  ${p.id}\t${p.visibility}\t${p.title}`); process.exitCode = 0; }
  else {
    const rows = [];
    for (const p of todo) {
      const r = await page.evaluate(async ({ id, to }) => {
        const res = await fetch('/manage/posts/visibility.json', { method: 'PUT', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: `ids=${id}&visibility=${to}` });
        return res.status;
      }, { id: p.id, to: TO });
      rows.push([p.id, p.title, p.visibility, r]);
      await page.waitForTimeout(400);
    }
    // 다시 읽어 확인
    const after = await page.evaluate(async () => {
      const m = {};
      for (let pg = 1; pg < 100; pg++) {
        const j = await (await fetch(`/manage/posts.json?category=-3&page=${pg}&searchKeyword=&searchType=title&visibility=all`)).json();
        for (const i of j.items) m[i.id] = i.visibility;
        if (!j.items.length || Object.keys(m).length >= j.totalCount) break;
      }
      return m;
    });
    const ok = rows.filter((r) => after[r[0]] === TO).length;
    const out = (LIST ? LIST.replace(/\.md$/, '') + (SECTION === 'A' ? '' : '-' + SECTION) : 'content/tistory-prune/ids') + '-done.tsv';
    fs.writeFileSync(out, 'id\ttitle\tbefore\thttp\tafter\n' + rows.map((r) => [...r, after[r[0]] || '?'].join('\t')).join('\n') + '\n');
    console.log(`${TO} 확인 ${ok}/${rows.length}편 — 기록 ${out}`);
    for (const r of rows.filter((r) => after[r[0]] !== TO)) console.log('  안 바뀜:', r[0], r[1], 'http', r[3]);
  }
} finally {
  await page.close().catch(() => {});
}
process.exit(process.exitCode || 0);
