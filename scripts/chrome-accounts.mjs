#!/usr/bin/env node
/**
 * 자동화용 크롬 3개의 네이버 계정 검사 (2026-12-11 고장 — 성글벙글 12/11 글 10편이 하나도 예약 안 됨).
 *   13:20 성글벙글 크롬(9222)에 연예 계정 skwon_ 이 로그인돼 있었고(12/7 에도 같은 일), 18:47 에는 로그인이 풀려 있었다.
 *   사용자 "3개의 다른 크롬으로 로그인했는데 막히는 이유" → "이런 일이 발생하지 않도록 막아줘".
 *
 * 켜져 있는 크롬만 본다(켜지 않는다, 끄지 않는다, 글을 쓰지 않는다). 포트마다:
 *   login   네이버 로그인 쿠키(NID_AUT·NID_SES)가 있는가
 *   keep    '로그인 상태 유지'로 로그인했는가 — NID_AUT 에 만료일이 있으면 유지, 없으면(세션 쿠키) 크롬을 끄는 순간 풀린다
 *   id      내 블로그 아이디 (blog.naver.com/MyBlog.naver 가 넘겨 주는 주소)
 *   ok      login && keep && id 가 그 크롬의 블로그와 같다
 *
 *   node scripts/chrome-accounts.mjs [--ports 9222,9223,9224] [--json <파일>] [--quiet] [--fix-wrong] [--open-login [--front]]
 *     --fix-wrong   다른 블로그 계정이 들어가 있는 크롬은 바로 네이버 로그아웃 → 로그인 화면 탭을 뒤에 열어 둔다 (그 계정으로 글이 나가지 않게)
 *     --open-login  정상이 아닌 크롬마다 로그인 화면을 연다 — 다른 계정이거나 '로그인 상태 유지' 없이 로그인했으면 먼저 로그아웃.
 *                   로그인 화면의 '로그인 상태 유지' 칸을 미리 체크해 둔다. --front 면 그 창을 앞으로 (사람이 로그인하려고 부른 때만)
 * 종료 코드: 0 = 본 크롬 모두 정상, 3 = 로그인 없음, 4 = 다른 블로그 계정, 5 = '로그인 상태 유지' 안 됨, 2 = 켜진 크롬 없음
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BLOGS = {
  9222: { name: '성글벙글', id: 'seongdaeeyo', profile: 'seonggeul-chrome' },
  9223: { name: '다와이철거', id: 'breakandbuild', profile: 'blog2-chrome' },
  9224: { name: '연예 블로그', id: 'skwon_', profile: 'blog3-chrome' },
};

const argv = process.argv.slice(2);
const opt = (k, d = '') => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const ports = opt('--ports', '9222,9223,9224').split(',').map((s) => Number(s.trim())).filter((p) => BLOGS[p]);
const jsonOut = opt('--json');
const quiet = argv.includes('--quiet');
const fixWrong = argv.includes('--fix-wrong');
const openLogin = argv.includes('--open-login');
const front = argv.includes('--front');
const say = (s) => { if (!quiet) console.log(s); };

async function up(port) {
  try { const r = await fetch(`http://localhost:${port}/json/version`, { signal: AbortSignal.timeout(3000) }); return r.ok; }
  catch { return false; }
}

/** 블로그 아이디: 새 탭 없이 같은 쿠키로 MyBlog.naver 를 불러 넘겨 주는 주소에서 읽는다. 못 읽으면 ''. */
async function blogId(ctx) {
  try {
    const r = await ctx.request.get('https://blog.naver.com/MyBlog.naver', { maxRedirects: 0, timeout: 15000 });
    const loc = r.headers()['location'] || '';
    const body = loc ? '' : await r.text().catch(() => '');
    const src = loc || body;
    const m = /blog\.naver\.com\/(?:PostList\.naver\?blogId=)?([A-Za-z0-9_-]+)/.exec(src) || /blogId=([A-Za-z0-9_-]+)/.exec(src);
    if (m && !/^(MyBlog|GoBlogWrite|PostList|BlogHome)/.test(m[1])) return m[1];
  } catch { /* 못 읽으면 빈 값 — 새 탭은 열지 않는다(창이 앞으로 나올 수 있어서) */ }
  return '';
}

export async function checkPort(port) {
  const want = BLOGS[port];
  const r = { port, blog: want.name, want: want.id, running: false, login: false, keep: false, id: '', ok: false, problem: '' };
  if (!(await up(port))) { r.problem = '꺼져 있음'; return r; }
  r.running = true;
  let browser;
  try { browser = await chromium.connectOverCDP(`http://localhost:${port}`, { timeout: 15000 }); }
  catch (e) { r.problem = `붙지 못함 (${e.message.split('\n')[0]})`; return r; }
  try {
    const ctx = browser.contexts()[0];
    const cookies = await ctx.cookies(['https://www.naver.com', 'https://nid.naver.com', 'https://blog.naver.com']);
    const aut = cookies.find((c) => c.name === 'NID_AUT');
    r.login = !!aut && cookies.some((c) => c.name === 'NID_SES');
    r.keep = !!aut && aut.expires > 0;
    if (r.login) r.id = await blogId(ctx);
    if (!r.login) r.problem = '네이버 로그인 없음';
    else if (r.id && r.id.toLowerCase() !== want.id.toLowerCase()) r.problem = `다른 블로그 계정(${r.id})으로 로그인됨 — ${want.id} 이어야 함`;
    else if (!r.keep) r.problem = "'로그인 상태 유지'를 체크하지 않고 로그인함 — 크롬이 꺼지면 로그인이 풀림";
    r.ok = !r.problem; // 아이디를 못 읽은 것만으로는 막지 않는다 — 글쓰기 때 publish-naver 가 블로그 주소를 다시 본다
  } catch (e) { r.problem = `확인 실패 (${e.message.split('\n')[0]})`; }
  // 사용자의 크롬 — 끄지 않고 연결만 끊는다 (connectOverCDP 의 close 는 연결만 끊는다)
  await browser.close().catch(() => {});
  return r;
}

/** 그 크롬에 로그인 화면 탭을 연다. logout 이면 먼저 네이버 로그아웃. front 가 아니면 창을 앞으로 가져오지 않는다. */
export async function openLoginTab(port, { logout = false, front = false } = {}) {
  const want = BLOGS[port];
  const login = `https://nid.naver.com/nidlogin.login?mode=form&url=${encodeURIComponent(`https://blog.naver.com/${want.id}`)}`;
  const url = logout ? `https://nid.naver.com/nidlogin.logout?returl=${encodeURIComponent(login)}` : login;
  let browser;
  try { browser = await chromium.connectOverCDP(`http://localhost:${port}`, { timeout: 15000 }); }
  catch { return false; }
  try {
    const cdp = await browser.newBrowserCDPSession();
    const { targetId } = await cdp.send('Target.createTarget', { url, background: !front });
    if (front) {
      await cdp.send('Target.activateTarget', { targetId }).catch(() => {});
      try {
        const { windowId } = await cdp.send('Browser.getWindowForTarget', { targetId });
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
      } catch { /* 창 크기 못 바꿔도 탭은 열려 있다 */ }
    }
    // '로그인 상태 유지' 칸 미리 체크 — 이 칸이 비어 있으면 크롬이 꺼질 때 로그인이 풀린다 (12/11 18:47 고장)
    const ctx = browser.contexts()[0];
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const pg = ctx.pages().find((p) => /nid\.naver\.com\/nidlogin\.login/.test(p.url()));
      if (!pg) continue;
      const done = await pg.evaluate(() => {
        const box = document.querySelector('#keep, input[name="nvlong"]');
        if (!box) return false;
        if (!box.checked) { const lb = document.querySelector('label[for="keep"]'); (lb || box).click(); }
        return box.checked;
      }).catch(() => false);
      if (done) break;
    }
    return true;
  } catch { return false; }
  finally { await browser.close().catch(() => {}); }
}

const isMain = !!process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
if (isMain) {
  const rs = [];
  for (const p of ports) {
    const r = await checkPort(p);
    rs.push(r);
    if (r.running) say(`${r.ok ? '✅' : '⚠'} ${r.blog} 크롬(${p}): ${r.ok ? `${r.id || '(아이디 못 읽음)'} · 로그인 상태 유지` : r.problem}`);
    else say(`·  ${r.blog} 크롬(${p}): 꺼져 있음 — 검사 안 함`);
    if (!r.running) continue;
    const wrong = r.login && r.id && r.id.toLowerCase() !== r.want.toLowerCase();
    if ((fixWrong && wrong) || (openLogin && !r.ok)) {
      const logout = wrong || (r.login && !r.keep);
      const okTab = await openLoginTab(p, { logout, front: openLogin && front });
      r.action = okTab ? (logout ? '로그아웃 → 로그인 화면 열어 둠' : '로그인 화면 열어 둠') : '로그인 화면을 열지 못함';
      say(`   → ${r.blog} 크롬(${p}): ${r.action}`);
    }
  }
  const seen = rs.filter((r) => r.running);
  let code = 0;
  if (!seen.length) code = 2;
  else if (seen.some((r) => r.login && r.id && r.id.toLowerCase() !== r.want.toLowerCase())) code = 4;
  else if (seen.some((r) => !r.login)) code = 3;
  else if (seen.some((r) => !r.keep)) code = 5;
  if (jsonOut) { fs.mkdirSync(path.dirname(path.resolve(jsonOut)), { recursive: true }); fs.writeFileSync(jsonOut, JSON.stringify({ at: new Date().toISOString(), code, ports: rs }, null, 2)); }
  process.exit(code);
}
