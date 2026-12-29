#!/usr/bin/env node
// 자동화용 크롬 창을 모두 최소화한다 (2026-12-29 — 로그인한 뒤 사람이 창을 닫으면 크롬이 꺼져 예약이 실패하고 로그인도 풀렸다. 닫을 필요가 없게 대신 내려 준다).
//   사용: node scripts/cdp-minimize.mjs <9222|9223|9224>
import { chromium } from 'playwright';
const port = process.argv[2];
if (!['9222', '9223', '9224'].includes(port) && process.env.CDP_TEST !== '1') { console.log('포트는 9222·9223·9224 만'); process.exit(1); }
try {
  const b = await chromium.connectOverCDP(`http://localhost:${port}`, { timeout: 15000 });
  const seen = new Set();
  for (const p of b.contexts().flatMap((c) => c.pages())) {
    const s = await p.context().newCDPSession(p);
    const { windowId } = await s.send('Browser.getWindowForTarget');
    if (!seen.has(windowId)) { seen.add(windowId); await s.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } }); }
  }
  console.log(`창 ${seen.size}개 최소화`);
  process.exit(0);
} catch (e) { console.log(`최소화 못 함: ${String(e.message).split('\n')[0]}`); process.exit(1); }
