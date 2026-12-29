#!/usr/bin/env node
// 자동화용 크롬이 네이버에 실제로 로그인돼 있는지 뒤쪽 탭으로 확인한다 (2026-12-29 — 창을 띄우기 전에 조용히 본다). 글은 쓰지 않는다.
//   사용: node scripts/cdp-login-check.mjs <포트>   종료 코드: 0 = 로그인됨, 3 = 로그인 필요, 1 = 확인 못 함
import { chromium } from 'playwright';
import { quietPage } from './lib/quiet-page.mjs';
let page;
try {
  const b = await chromium.connectOverCDP(`http://localhost:${process.argv[2]}`, { timeout: 15000 });
  const ctx = b.contexts()[0];
  const ck = (await ctx.cookies('https://blog.naver.com')).filter((c) => c.name === 'NID_AUT' || c.name === 'NID_SES');
  const keep = ck.length ? (ck.every((c) => c.expires > 0) ? '로그인 상태 유지 켜짐' : '⚠ 로그인 상태 유지 꺼짐(크롬이 꺼지면 풀릴 수 있음)') : '쿠키 없음';
  page = await quietPage(ctx);
  await page.goto('https://blog.naver.com/GoBlogWrite.naver', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3000);
  const ok = !/nidlogin|nid\.naver\.com/.test(page.url());
  console.log(`${ok ? '로그인돼 있음' : '로그인 필요'} · ${keep}`);
  await page.close({ runBeforeUnload: false }).catch(() => {});
  process.exit(ok ? 0 : 3);
} catch (e) { console.log(`확인 못 함: ${String(e.message).split('\n')[0]}`); await page?.close().catch(() => {}); process.exit(1); }
