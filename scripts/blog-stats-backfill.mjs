#!/usr/bin/env node
/**
 * 빠진 날의 네이버 유입·검색어·글별 조회를 나중에 채운다 (읽기만 한다).
 * 2026-12-17 — PC 가 안 켜졌거나 크롬이 꺼진 날(12/7~12/11)은 유입 자료가 영영 빠져 주간 보고가 "못 읽음"이 됐다.
 * 통계 화면이 쓰는 주소에 지난 날짜를 넣으면 그날 값이 그대로 온다 (같은 날 실제로 확인: 12/9·12/10·11/20).
 *
 *   node scripts/blog-stats-backfill.mjs seongdaeeyo [--days 21] [--out dumps/blog-stats-past] [--cdp http://localhost:9222]
 *
 * 남기는 것: <out>/<날짜>.json — { date, refererTotal, refererSearch, rankCv }. 이미 있는 날은 다시 읽지 않는다.
 * 어제까지만 읽는다 (오늘은 덜 끝난 값). scripts/weekly-report.mjs 가 읽는다.
 */
import { quietPage } from './lib/quiet-page.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const id = argv.find((a, i) => !a.startsWith('--') && !['--out', '--cdp', '--days'].includes(argv[i - 1]));
if (!id) { console.log('사용법: node scripts/blog-stats-backfill.mjs <내 블로그 아이디> [--days 21]'); process.exit(1); }
const OUT = opt('--out', 'dumps/blog-stats-past');
const N = +opt('--days', 21);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kst = (n) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10);
const want = Array.from({ length: N }, (_, i) => kst(i + 1)).filter((d) => !fs.existsSync(path.join(OUT, `${d}.json`)));
if (!want.length) { console.log('지난 통계: 빠진 날 없음'); process.exit(0); }

const PARTS = [['user/referer/total', 'refererTotal'], ['user/referer/search', 'refererSearch'], ['rank/cvContentPc', 'rankCv']];
let browser;
try { browser = await chromium.connectOverCDP(opt('--cdp', 'http://localhost:9222'), { timeout: 30000 }); }
catch (e) { console.error(`자동화용 크롬에 연결하지 못했어요: ${e.message.split('\n')[0]}`); process.exit(1); }
const page = await quietPage(browser.contexts()[0] || await browser.newContext());
let ok = 0, code = 0;
try {
  await page.goto(`https://admin.blog.naver.com/${id}/stat/referer`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  let fr;
  for (let i = 0; i < 15 && !fr; i++) { await sleep(1000); fr = page.frames().find((f) => /^https:\/\/blog\.stat\.naver\.com\//.test(f.url())); }
  if (!fr) throw new Error(/nid\.naver\.com/.test(page.url()) ? '네이버 로그인이 풀렸어요' : '통계 화면을 찾지 못했어요');
  await sleep(2000);
  fs.mkdirSync(OUT, { recursive: true });
  for (const d of want) {
    const o = { date: d };
    for (const [p, key] of PARTS) {
      const r = await fr.evaluate(async (u) => { const x = await fetch(u, { credentials: 'include' }); return x.ok ? x.json() : null; },
        `/api/blog/${p}?timeDimension=DATE&startDate=${d}&exclude=`).catch(() => null);
      const rows = r?.result?.statDataList?.find((x) => x.dataId === key)?.data?.rows;
      // 다른 날짜 값이 오면 쓰지 않는다 (주소 규칙이 바뀌어 최근 날짜로 되돌려 주는 경우)
      if (rows?.date?.length && rows.date.every((x) => x === d)) o[key] = rows;
      await sleep(400);
    }
    if (o.refererTotal) { fs.writeFileSync(path.join(OUT, `${d}.json`), JSON.stringify(o)); ok++; }
    else console.log(`  ${d}: 값이 없어 남기지 않음`);
  }
} catch (e) { console.error(`지난 통계 채우기 실패: ${e.message.split('\n')[0]}`); code = 1; }
finally { await page.close().catch(() => {}); }   // 연 탭만 닫는다. 크롬은 그대로 둔다
console.log(`지난 통계: 빠진 ${want.length}일 중 ${ok}일 채움`);
process.exit(code);
