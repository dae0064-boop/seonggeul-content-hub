#!/usr/bin/env node
/**
 * 구글 검색 노출(서치 콘솔 '실적')을 날짜별·검색어별로 읽는다 — 읽기만 한다.
 * 2026-12-29: 티스토리 구글 노출이 11/8 42회 → 11/9 0회로 끊겼는데 색인 수만 보고 있어서 7주 동안 몰랐다. 매일 노출도 같이 본다.
 *   node scripts/lib/sc-exposure.mjs --selftest
 *   node scripts/lib/sc-exposure.mjs --out <폴더>     (자동화용 크롬 9222 로 지금 한 번 읽기)
 */
import { quietPage } from './quiet-page.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (s) => { const n = Number(String(s ?? '').replace(/[,%\s]/g, '')); return Number.isFinite(n) ? n : null; };

/** 표 줄 [이름, 클릭, 노출, CTR, 순위] → { key, clicks, impressions, position } */
export const toRow = (c) => ({ key: c[0], clicks: num(c[1]) ?? 0, impressions: num(c[2]) ?? 0, position: num(c[4]) });

/** 날짜 줄들 → 최근 7일·그 앞 7일 합과 급감 여부. 표에 없는 날은 노출 0 으로 본다 */
export function summarize(rows) {
  const days = new Map();
  for (const r of rows) {
    const m = /(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(r.key);
    if (m) days.set(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5, r);
  }
  if (!days.size) return null;
  const last = Math.max(...days.keys());
  const sum = (from, k) => { let s = 0; for (let i = 0; i < 7; i++) s += days.get(from - i)?.[k] ?? 0; return s; };
  const week = sum(last, 'impressions'), prev = sum(last - 7, 'impressions');
  return { lastDay: new Date(last * 864e5).toISOString().slice(0, 10), week, prev, weekClicks: sum(last, 'clicks'), drop: prev >= 20 && week < prev / 2 };
}

async function table(page, prop, breakdown) {
  await page.goto(`https://search.google.com/search-console/performance/search-analytics?resource_id=${encodeURIComponent(prop)}&hl=ko&num_of_days=28&metrics=CLICKS%2CIMPRESSIONS%2CCTR%2CPOSITION&breakdown=${breakdown}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  if (/accounts\.google\.com/.test(page.url())) throw new Error('구글 로그인 화면');
  await page.getByText('페이지당 행 수').filter({ visible: true }).first().waitFor({ timeout: 20000 });
  await sleep(2000);
  // 처음엔 10줄만 보인다 — 표의 줄 수만 늘린다
  await page.locator('[role=listbox],[role=combobox]').filter({ hasText: /^\s*(5\s*)?10/ }).filter({ visible: true }).last().click({ timeout: 5000 });
  await sleep(600);
  await page.locator('[role=option]').filter({ hasText: /^500$/ }).filter({ visible: true }).last().click({ timeout: 5000 });
  await sleep(3500);
  const rows = await page.evaluate(() => [...document.querySelectorAll('table tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.innerText.trim().replace(/\s+/g, ' '))).filter((r) => r.length >= 5));
  return rows.map(toRow);
}

export async function readExposure(page, props, log = console.log) {
  const out = [];
  for (const property of props) {
    try {
      const dates = await table(page, property, 'date');
      const s = summarize(dates);
      let queries = [];
      try { queries = (await table(page, property, 'query')).sort((a, b) => b.impressions - a.impressions).slice(0, 20); } catch { /* 노출이 없으면 표가 없다 */ }
      out.push({ property, ...s, dates, queries });
      log(`  구글 노출 ${property}: ${s ? `최근 7일 ${s.week}회(그 앞 7일 ${s.prev}회) · 클릭 ${s.weekClicks} · ${s.lastDay} 까지` : '날짜 표 없음'}${s?.drop ? ' ⚠ 노출이 반 아래로 줄었어요' : ''}`);
    } catch (e) {
      out.push({ property, error: e.message.split('\n')[0] });
      log(`  구글 노출 ${property}: 읽지 못함 — ${e.message.split('\n')[0]}`);
    }
  }
  return out;
}

function selftest() {
  const day = (d, i) => toRow([`2026. 11. ${d}.`, '0', String(i), '0%', '9.1']);
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
  const cut = [2, 3, 4, 5, 6, 7, 8].map((d) => day(d, 50)).concat([9, 10, 11, 12, 13, 14, 15].map((d) => day(d, 1)));
  let s = summarize(cut); eq([s.lastDay, s.week, s.prev, s.drop], ['2026-11-15', 7, 350, true], '급감');
  s = summarize(cut.filter((r) => !/11\. 1[0-4]\./.test(r.key))); eq([s.week, s.prev, s.drop], [2, 350, true], '빠진 날은 0');
  s = summarize([day(1, 3), day(8, 1)]); eq([s.week, s.prev, s.drop], [1, 3, false], '원래 적으면 알리지 않음');
  eq(summarize([]), null, '빈 표');
  eq(toRow(['가', '1,234', '5,678', '2.3%', '—']), { key: '가', clicks: 1234, impressions: 5678, position: null }, '쉼표·빈 순위');
  console.log('✅ selftest 통과');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--selftest')) selftest();
  else {
    const i = process.argv.indexOf('--out'); const out = i >= 0 ? process.argv[i + 1] : 'dumps/sc-exposure';
    const { chromium } = await import('playwright');
    const page = await quietPage((await chromium.connectOverCDP('http://localhost:9222', { timeout: 15000 })).contexts()[0]);
    try { const r = await readExposure(page, ['https://seongdaeeyo.com/', 'https://seongdaeeyo.tistory.com/']); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'exposure.json'), JSON.stringify(r, null, 1)); }
    finally { await page.close().catch(() => {}); }
    process.exit(0);
  }
}
