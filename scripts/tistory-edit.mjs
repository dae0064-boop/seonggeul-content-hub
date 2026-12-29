#!/usr/bin/env node
/**
 * 티스토리 발행된 글 고치기 (2026-12-02 사용자 "보강 허용" — 티스토리만, routines/tistory-daily.md ✏️).
 * PC 의 자동화용 크롬(9222)에 붙어 글 수정 화면(/manage/newpost/<번호>)을 연다.
 *
 *   node scripts/tistory-edit.mjs --unlink [--only 296] [--dry-run]
 *       공개 글의 "▶ 함께 보면 좋은 글"에서 비공개 글로 가는 링크를 뺀다(남은 링크가 없으면 그 묶음째 뺀다).
 *   node scripts/tistory-edit.mjs --id 296 --html <파일> [--dry-run]
 *       본문을 그 파일 HTML 로 통째로 바꾼다(보강용). 제목·주소·발행일은 그대로.
 *
 * 저장 순서(2026-12-02 실제 화면 확인): 본문 바꿈 → 다시 읽어 확인 → '완료' → 공개(open20)·원래 발행일 버튼이 골라져 있는지 확인 → '공개 발행'.
 * 하나라도 맞지 않으면 저장하지 않고 창을 닫는다(바뀌지 않음). 결과는 content/tistory-prune/edit-log.tsv.
 * 브라우저는 닫지 않고 새로 연 탭만 닫는다.
 */
import { quietPage } from './lib/quiet-page.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const has = (k) => argv.includes(k);
const BLOG = opt('--blog', 'seongdaeeyo');
const SITE = opt('--site', 'https://seongdaeeyo.com');
const CDP = opt('--cdp', 'http://localhost:9222');
const DRY = has('--dry-run');
const LOG = 'content/tistory-prune/edit-log.tsv';
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

const browser = await chromium.connectOverCDP(CDP);
const ctx = browser.contexts()[0];

async function listPosts() {
  const p = await quietPage(ctx);
  try {
    await p.goto(`https://${BLOG}.tistory.com/manage/posts`, { waitUntil: 'networkidle', timeout: 60000 });
    if (/auth\/login|accounts\.kakao/.test(p.url())) throw new Error('티스토리 로그인이 풀렸습니다');
    return await p.evaluate(async () => {
      const all = [];
      for (let pg = 1; pg < 100; pg++) {
        const j = await (await fetch(`/manage/posts.json?category=-3&page=${pg}&searchKeyword=&searchType=title&visibility=all`)).json();
        all.push(...j.items); if (!j.items.length || all.length >= j.totalCount) break;
      }
      return all.map((i) => ({ id: String(i.id), v: i.visibility, slogan: i.slogan, title: i.title }));
    });
  } finally { await p.close().catch(() => {}); }
}

// 비공개 글로 가는 링크를 뺀 HTML (바꿀 게 없으면 null)
function unlink(html, privSlogans, privIds) {
  let changed = 0;
  const isPriv = (href) => {
    const h = dec(href);
    const m1 = h.match(/\/entry\/([^?#"]+)/); const m2 = h.match(/\.com\/(\d+)(?:[?#]|$)/);
    return (m1 && privSlogans.has(dec(m1[1]))) || (m2 && privIds.has(m2[1]));
  };
  // ▶ 함께 보면 좋은 글 묶음(<p>…</p>) 안에서만 고친다
  let out = html.replace(/<p[^>]*>(?:(?!<\/p>)[\s\S])*?▶ 함께 보면 좋은 글[\s\S]*?<\/p>/g, (block) => {
    let b = block.replace(/(<br\s*\/?>\s*)?<a\b[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g, (m, br, href) => (isPriv(href) ? (changed++, '') : m));
    if (!/<a\b/.test(b)) return '\u0000DROP\u0000';
    return b;
  });
  // 링크가 다 빠진 묶음은 바로 앞 빈 줄(&nbsp;)과 함께 뺀다
  out = out.replace(/(<p[^>]*>&nbsp;<\/p>\s*)?\u0000DROP\u0000/g, '');
  // 다른 곳(링크 카드 figure 등)에 남은 비공개 링크도 센다 — 있으면 고치지 않고 알린다
  const left = [...out.matchAll(/href="([^"]+)"/g)].filter((m) => isPriv(m[1])).length;
  return changed ? { html: out, changed, left } : (left ? { html: null, changed: 0, left } : null);
}

async function save(id, newHtml, note) {
  const p = await quietPage(ctx);
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  try {
    await p.goto(`https://${BLOG}.tistory.com/manage/newpost/${id}?type=post&returnURL=ENTRY`, { waitUntil: 'networkidle', timeout: 60000 });
    await p.waitForFunction(() => window.tinymce?.activeEditor?.getContent()?.length > 100, null, { timeout: 30000 });
    const before = await p.evaluate(() => window.tinymce.activeEditor.getContent());
    const html = typeof newHtml === 'function' ? newHtml(before) : newHtml;
    if (!html) return { id, ok: false, why: '바꿀 것 없음', before: before.length };
    if (DRY) return { id, ok: true, why: 'dry-run ' + note, before: before.length, after: html.length };
    await p.evaluate((h) => { const ed = window.tinymce.activeEditor; ed.setContent(h); ed.save?.(); ed.fire?.('change'); }, html);
    const got = await p.evaluate(() => window.tinymce.activeEditor.getContent());
    if (Math.abs(got.length - html.length) > Math.max(200, html.length * 0.05)) throw new Error(`본문이 맞게 들어가지 않음 (${got.length} vs ${html.length})`);
    await p.locator('#publish-layer-btn').click();
    await p.waitForSelector('#publish-btn', { timeout: 15000 });
    const st = await p.evaluate(() => ({
      open: document.querySelector('#open20')?.checked,
      date: [...document.querySelectorAll('button.btn_date')].map((b) => `${b.className.includes('on') ? '*' : ''}${b.textContent.trim()}`),
    }));
    const onDate = st.date.find((d) => d.startsWith('*')) || '';
    if (!st.open) throw new Error('공개가 골라져 있지 않음 — 저장 안 함');
    if (!/^\*20\d\d-\d\d-\d\d/.test(onDate)) throw new Error(`원래 발행일이 골라져 있지 않음 (${st.date.join(' / ')}) — 저장 안 함`);
    await p.locator('#publish-btn').click();
    await p.waitForURL((u) => !/newpost/.test(String(u)), { timeout: 30000 }).catch(() => {});
    return { id, ok: true, why: note, before: before.length, after: got.length, date: onDate.slice(1) };
  } catch (e) {
    return { id, ok: false, why: String(e.message || e).slice(0, 160) };
  } finally { await p.close().catch(() => {}); }
}

const posts = await listPosts();
const priv = posts.filter((x) => x.v === 'PRIVATE');
const privSlogans = new Set(priv.map((x) => x.slogan)), privIds = new Set(priv.map((x) => x.id));
const results = [];

if (has('--unlink')) {
  const only = opt('--only') ? new Set(opt('--only').split(',')) : null;
  const pub = posts.filter((x) => x.v === 'PUBLIC' && (!only || only.has(x.id)));
  for (const x of pub) {
    const res = await fetch(`${SITE}/entry/${encodeURIComponent(x.slogan)}`).catch(() => null);
    const page = res && res.ok ? await res.text() : '';
    const hasPriv = [...page.matchAll(/href="([^"]+)"/g)].some((m) => { const h = dec(m[1]); const a = h.match(/\/entry\/([^?#"]+)/); const b = h.match(/\.com\/(\d+)(?:[?#]|$)/); return (a && privSlogans.has(dec(a[1]))) || (b && privIds.has(b[1])); });
    if (!hasPriv) continue;
    const r = await save(x.id, (before) => { const u = unlink(before, privSlogans, privIds); if (u?.left) console.log(`  ⚠ ${x.id} 묶음 밖 비공개 링크 ${u.left}개 남음`); return u?.html || null; }, 'unlink');
    results.push({ ...r, title: x.title });
    console.log(`${r.ok ? '✅' : '❌'} ${x.id} ${x.title.slice(0, 30)} — ${r.why}`);
  }
} else if (opt('--dump')) {
  // 본문 내려받기 (보강 전 확인용) — --dump 296,251 --out <폴더>
  const out = opt('--out', 'dumps/tistory-edit'); fs.mkdirSync(out, { recursive: true });
  for (const id of opt('--dump').split(',')) {
    const p = await quietPage(ctx);
    try {
      await p.goto(`https://${BLOG}.tistory.com/manage/newpost/${id}?type=post&returnURL=ENTRY`, { waitUntil: 'networkidle', timeout: 60000 });
      await p.waitForFunction(() => window.tinymce?.activeEditor?.getContent()?.length > 100, null, { timeout: 30000 });
      fs.writeFileSync(`${out}/${id}.html`, await p.evaluate(() => window.tinymce.activeEditor.getContent()));
      console.log('내려받음', id);
    } finally { await p.close().catch(() => {}); }
  }
} else if (opt('--id') && opt('--html')) {
  const x = posts.find((q) => q.id === opt('--id'));
  if (!x) throw new Error('그 번호의 글이 없습니다');
  const r = await save(x.id, fs.readFileSync(opt('--html'), 'utf8'), 'replace ' + opt('--html'));
  results.push({ ...r, title: x.title });
  console.log(`${r.ok ? '✅' : '❌'} ${x.id} ${x.title} — ${r.why}`);
} else {
  console.log('사용법은 파일 맨 위 설명을 보세요');
}

if (!DRY && results.length) {
  const head = fs.existsSync(LOG) ? '' : 'at\tid\ttitle\tok\twhy\tbefore\tafter\n';
  fs.appendFileSync(LOG, head + results.map((r) => [new Date().toISOString(), r.id, r.title, r.ok, r.why, r.before ?? '', r.after ?? ''].join('\t')).join('\n') + '\n');
}
process.exit(results.some((r) => !r.ok && r.why !== '바꿀 것 없음') ? 1 : 0);
