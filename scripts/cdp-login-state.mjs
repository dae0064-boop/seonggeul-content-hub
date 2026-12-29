#!/usr/bin/env node
// 자동화용 크롬에 네이버 로그인이 있는지 쿠키로 본다 (2026-12-29 — 로그인 화면 탭이 하나라도 남아 있으면 로그인해도 '안 됨'으로 보던 것).
//   사용: node scripts/cdp-login-state.mjs <포트>   출력: '없음' 또는 로그인 표시(NID_SES 의 짧은 지문 — 값 자체는 출력하지 않는다)
import crypto from 'node:crypto';
import { chromium } from 'playwright';
try {
  const b = await chromium.connectOverCDP(`http://localhost:${process.argv[2]}`, { timeout: 15000 });
  const ck = (await b.contexts()[0].cookies('https://blog.naver.com')).filter((c) => c.name === 'NID_AUT' || c.name === 'NID_SES');
  console.log(ck.length < 2 ? '없음' : crypto.createHash('sha256').update(ck.map((c) => c.value).join('|')).digest('hex').slice(0, 10));
} catch (e) { console.log(`확인 못 함: ${String(e.message).split('\n')[0]}`); }
process.exit(0);
