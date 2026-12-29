#!/usr/bin/env node
/**
 * 연예 블로그(skwon_) 로그인 확인 — 9224 크롬(blog3-chrome)에서 내 블로그 주소와 글쓰기 화면이 열리는지 본다. 글은 쓰지 않는다.
 *   node scripts/ent/login-check.mjs        (크롬이 꺼져 있으면 먼저 ent-day.ps1 처럼 9224 로 띄운다)
 * 종료 코드 0 = 로그인됨, 3 = 로그인 필요, 1 = 크롬에 못 붙음
 */
import { quietPage } from '../lib/quiet-page.mjs';
import { chromium } from 'playwright';
let b;
try { b = await chromium.connectOverCDP('http://localhost:9224', { timeout: 15000 }); }
catch { console.log('❌ 연예 블로그 크롬(9224)에 붙지 못함 — 크롬이 꺼져 있어요'); process.exit(1); }
const page = await quietPage(b.contexts()[0]);
let code = 3;
try {
  await page.goto('https://blog.naver.com/MyBlog.naver', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);
  const m = /blog\.naver\.com\/([A-Za-z0-9_-]+)/.exec(page.url());
  const id = m && !/^(MyBlog|GoBlogWrite|PostList)/.test(m[1]) && !/nid\.naver\.com/.test(page.url()) ? m[1] : '';
  if (!id) console.log('❌ 연예 블로그 로그인 필요 (로그인 화면으로 감)');
  else {
    await page.goto(`https://blog.naver.com/${id}?Redirect=Write&`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(6000);
    const ok = page.frames().some((f) => /PostWriteForm|editor/i.test(f.url()));
    console.log(ok ? `✅ 연예 블로그 (크롬 9224): 아이디 ${id} · 글쓰기 화면 열림` : `❌ 연예 블로그 ${id}: 글쓰기 화면이 안 열림`);
    code = ok ? 0 : 3;
  }
} finally { await page.close().catch(() => {}); await b.close().catch(() => {}); }
process.exit(code);
