#!/usr/bin/env node
// 자동화용 크롬 하나를 정상 종료한다 (2026-12-03 사용자 "작업한 크롬들은 사용하고 꺼줘").
//   강제로 죽이지 않고 Browser.close 로 닫아 로그인(쿠키)이 프로필에 저장되게 한다.
//   사용: node scripts/cdp-close.mjs <9222|9223|9224>   종료 코드: 0 = 꺼짐, 1 = 못 끔
const port = process.argv[2];
if (!['9222', '9223', '9224'].includes(port)) { console.log('포트는 9222·9223·9224 만'); process.exit(1); }
const url = `http://localhost:${port}/json/version`;
const up = () => fetch(url, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
const v = await up();
if (!v) { console.log('이미 꺼져 있음'); process.exit(0); }
const ws = new WebSocket(v.webSocketDebuggerUrl);
ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
ws.onerror = () => {};
for (let i = 0; i < 20; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  if (!(await up())) { console.log(`${port} 크롬 끔`); process.exit(0); }
}
console.log(`${port} 크롬이 20초 안에 꺼지지 않음`);
process.exit(1);
