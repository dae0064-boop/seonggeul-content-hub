#!/usr/bin/env node
/**
 * 주간 블로그 성과 집계 — 지난 월~토와 그 앞 월~토를 견주고 조회수·검색·애드센스 세 가지를 판정한다.
 * 2026-12-17 사용자: "매주 토·일에 주간 리포트를 보고, 조회수가 부족하거나 검색이 안 되거나 애드센스 승인이
 * 안 되면 보고받고, 거기에 맞춰 먼저 운영해 주는 것 — 1월부터". 정본 routines/weekly-report.md.
 *
 * 네이버·티스토리에 접속하지 않는다. blog-stats·tistory-stats·rank-track 이 이미 남긴 파일만 읽는다.
 *
 *   node scripts/weekly-report.mjs [--end 2026-12-19] [--src dumps] [--src <Drive ClaudeWorkspace>] [--out dumps/weekly]
 *
 * --end  견줄 주의 토요일 (없으면 가장 최근에 끝난 토요일)
 * --src  blog-stats/·tistory-stats/ 가 들어 있는 폴더. 여러 번 쓸 수 있고, 같은 날짜는 앞에 적은 쪽이 이긴다
 * 결과: <out>/<토요일>/weekly.md (사람이 읽는 것) · weekly.json (Claude 가 읽는 것)
 *
 * 통계는 하루 늦게 읽힌다 — 폴더 날짜 N 에는 N-1 하루치가 들어 있다. 그래서 토요일치는 일요일 폴더에서 나온다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DAY = 86400000;
export const ymd = (d) => d.toISOString().slice(0, 10);
export const addDays = (s, n) => ymd(new Date(Date.parse(`${s}T00:00:00Z`) + n * DAY));
const weekday = (s) => new Date(`${s}T00:00:00Z`).getUTCDay();
const kstToday = () => ymd(new Date(Date.now() + 9 * 3600000));

/** 오늘보다 앞에 있는 가장 가까운 토요일 */
export function lastSaturday(today) {
  let d = addDays(today, -1);
  while (weekday(d) !== 6) d = addDays(d, -1);
  return d;
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const sum = (a) => a.reduce((x, y) => x + y, 0);
const avg = (a) => (a.length ? sum(a) / a.length : null);
const num = (s) => +String(s).replace(/,/g, '');

/** 날짜 이름 폴더를 모은다. 같은 날짜는 먼저 적은 src 가 이기되, 비어 있으면 다음 src 를 쓴다 */
function dayDirs(srcs, sub) {
  const out = new Map();
  for (const s of srcs) {
    const base = path.join(s, sub);
    if (!fs.existsSync(base)) continue;
    for (const d of fs.readdirSync(base)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const list = out.get(d) || [];
      list.push(path.join(base, d));
      out.set(d, list);
    }
  }
  return [...out.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
}

/** 글 종류 — 제목·키워드로 나눈다 (원고는 발행 뒤 지워져 lane 을 다시 읽을 수 없다) */
export function kind(t) {
  if (/질병코드|질병분류기호|상병코드/.test(t)) return '질병코드';
  if (/실비|실손/.test(t)) return '실비';
  return '그 밖';
}

function readNaver(srcs) {
  const views = {}, referer = {}, queries = {}, posts = {}, rank = {}, nurak = {};
  const put = (day, part, r) => {
    if (part === 'refererTotal' && !referer[day]) {
      const o = { all: 0, search: 0, home: 0 };
      r.cv.forEach((c, i) => {
        o.all += c;
        if (/홈판/.test(r.referrerDomain[i])) o.home += c;
        if (String(r.referrerSearchEngine[i]) === '1') o.search += c;
      });
      referer[day] = o;
    } else if (part === 'refererSearch' && !queries[day]) {
      queries[day] = r.searchQuery.map((q, i) => [q, r.cv[i]]).filter(([q]) => q && q !== '기타');
    } else if (part === 'rankCv' && !posts[day]) posts[day] = r.title.map((t, i) => ({ title: t, cv: r.cv[i] }));
  };
  // 나중에 채운 날 (blog-stats-backfill.mjs). 하루가 다 끝난 뒤 읽은 값이라 먼저 쓴다
  for (const s of srcs) {
    const base = path.join(s, 'blog-stats-past');
    if (!fs.existsSync(base)) continue;
    for (const f of fs.readdirSync(base).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x))) {
      const j = readJson(path.join(base, f));
      for (const part of ['refererTotal', 'refererSearch', 'rankCv']) if (j?.[part]) put(f.slice(0, 10), part, j[part]);
    }
  }
  for (const [folder, dirs] of dayDirs(srcs, 'blog-stats')) {
    for (const dir of dirs) {
      const ix = readJson(path.join(dir, 'index.json'));
      for (const a of ix?.apis || []) {
        if (!/timeDimension=DATE&/.test(a.url)) continue;
        const day = /startDate=([\d-]+)/.exec(a.url)?.[1];
        const list = readJson(path.join(dir, a.file))?.body?.result?.statDataList;
        if (!day || !Array.isArray(list)) continue;
        const done = day < folder;   // 폴더 날짜와 같은 날의 값은 읽던 시각까지의 덜 끝난 값이다
        const rows = (id) => list.find((x) => x.dataId === id)?.data?.rows;
        if (/visit\/cv\?/.test(a.url)) {
          const r = rows('cv');           // 최근 15일치가 한 번에 온다 — PC 가 꺼진 날도 여기서 채워진다
          r?.date.forEach((d, i) => { if (d < folder) views[d] = r.total[i]; });
        } else if (done) {
          for (const part of ['refererTotal', 'refererSearch', 'rankCv']) if (rows(part)) put(day, part, rows(part));
        }
      }
      const rk = readJson(path.join(dir, 'rank.json'));
      if (rk?.results?.length && !rank[folder]) rank[folder] = { method: rk.method, results: rk.results };
      const m = /누락 비율\s*([\d.]+)%/.exec(readText(path.join(dir, 'nurak.txt')));
      if (m && nurak[folder] === undefined) nurak[folder] = +m[1];
    }
  }
  return { views, referer, queries, posts, rank, nurak };
}

function readTistory(srcs) {
  const visits = {}, index = {}, adsense = {};
  for (const [folder, dirs] of dayDirs(srcs, 'tistory-stats')) {
    for (const dir of dirs) {
      for (const f of fs.readdirSync(dir).filter((x) => /^api-\d+\.json$/.test(x))) {
        const j = readJson(path.join(dir, f));
        if (/statistics\/dashboard\/trend/.test(j?.url || '') && Array.isArray(j.body?.data)) {
          for (const r of j.body.data) {
            if (!r?.timestamp) continue;
            const d = ymd(new Date(Date.parse(r.timestamp) + 9 * 3600000));
            if (d < folder) visits[d] = { pv: r.pv, uv: r.uv };   // 오늘치는 덜 끝난 값이라 뺀다
          }
        }
        if (/revenue\/status\/adsense/.test(j?.url || '') && j.body?.data) {
          adsense[folder] = { linked: j.body.data.accountCode === 'SUCCESS', posts: j.body.data.requirementInfo?.entryCount ?? null };
        }
      }
      if (!index[folder]) {
        const t = readText(path.join(dir, 'sc-2.txt'));
        const yes = /색인 생성됨\s+([\d,]+)/.exec(t), no = /색인이 생성되지 않은 페이지\s+([\d,]+)/.exec(t);
        if (yes) index[folder] = { yes: num(yes[1]), no: no ? num(no[1]) : null, at: /최종 업데이트:\s*([\d. ]+\d)/.exec(t)?.[1] || null };
      }
    }
  }
  return { visits, index, adsense };
}

/** 애드센스 심사 기록 (사람·Claude 가 한 줄씩 적는다). 날짜<탭>상태<탭>메모 — 상태: 거절|신청|승인 */
export function readAdsenseLog(file) {
  return readText(file).split(/\r?\n/).filter((l) => /^\d{4}-/.test(l)).map((l) => l.split('\t'))
    .map(([date, state, note = '']) => ({ date, state, note })).sort((a, b) => (a.date < b.date ? -1 : 1));
}

function week(end, nv, ts) {
  const days = Array.from({ length: 6 }, (_, i) => addDays(end, i - 5));
  const pick = (o) => days.filter((d) => o[d] !== undefined).map((d) => o[d]);
  const ref = pick(nv.referer), vis = pick(ts.visits);
  const q = {}, p = {}, k = {};
  for (const l of pick(nv.queries)) for (const [w, c] of l) q[w] = (q[w] || 0) + c;
  for (const l of pick(nv.posts)) for (const x of l) {
    p[x.title] = (p[x.title] || 0) + x.cv;
    const g = (k[kind(x.title)] ??= { cv: 0, postDays: 0 }); g.cv += x.cv; g.postDays += 1;
  }
  // 순위: 이번 주에 잰 날마다 1일째 글. 글 하나는 한 번만 세어진다
  const first = days.map((d) => nv.rank[d]).filter(Boolean).flatMap((r) => r.results.filter((x) => x.age === 1 && !x.error));
  const ranks = {};
  for (const r of first) {
    const g = (ranks[kind(r.keyword)] ??= { n: 0, top3: 0, top10: 0 });
    g.n += 1; if (r.rank && r.rank <= 3) g.top3 += 1; if (r.rank && r.rank <= 10) g.top10 += 1;
  }
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  const ixDays = Object.keys(ts.index).filter((d) => d <= addDays(end, 1)).sort();
  return {
    from: days[0], to: end,
    views: avg(pick(nv.views)), viewDays: pick(nv.views).length,
    search: avg(ref.map((r) => r.search)), home: avg(ref.map((r) => r.home)), refDays: ref.length,
    topQueries: top(q, 10), gaps: findGaps(top(q, 9999), ourPosts()).slice(0, 25), topPosts: top(p, 10), kinds: k, ranks,
    nurak: avg(pick(nv.nurak)),
    tistoryViews: avg(vis.map((v) => v.pv)), tistoryDays: vis.length,
    index: ixDays.length ? { day: ixDays.at(-1), ...ts.index[ixDays.at(-1)] } : null,
  };
}

/** 유입 검색어 가운데 제목·메인 키워드에 그 말이 다 들어 있는 우리 글이 없는 것 (2026-12-22 — 다음 글감 후보) */
const GENERIC = /실비보험|실비처리|실비청구|보험청구|실손|실비|보험|청구|비용|가격|금액|질병코드|코드|서류|방법|되나요|병원|치료|수술|검사/g;
const squash = (s) => String(s || '').toLowerCase().replace(/[\s.]+/g, '');
export function findGaps(queries, posts) {
  const texts = posts.map(squash);
  return queries.filter(([q]) => {
    if (q === '기타') return false;
    const words = q.split(/\s+/).map((w) => squash(w).replace(GENERIC, '')).filter((w) => w.length >= 2);
    return words.length > 0 && !texts.some((t) => words.every((w) => t.includes(w)));
  });
}
export function ourPosts(root = '.') {
  const out = [], tsv = path.join(root, 'content/archive/published.tsv'), dir = path.join(root, 'content/posts');
  if (fs.existsSync(tsv)) for (const l of fs.readFileSync(tsv, 'utf8').split(/\r?\n/)) {
    const c = l.split('\t'); if (c[1] === 'naver' && c[6] !== 'deleted') out.push(`${c[3]} ${c[4]}`);
  }
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    out.push([...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/^(?:title|main_keyword): *(.*)$/gm)].map((m) => m[1]).join(' '));
  }
  return out;
}

const pct = (a, b) => (a == null || !b ? null : Math.round(((a - b) / b) * 100));
// 성장 길잡이 (standards/블로그-성장-전략.md 단계 목표). 그 달 말의 하루 조회
const GOALS = [['2027-01-31', 3000], ['2027-04-30', 5000], ['2027-08-31', 10000], ['9999-12-31', 30000]];
export const goalFor = (d) => GOALS.find(([until]) => d <= until)[1];

/** 세 가지 판정. 자료가 모자라면 억지로 판정하지 않고 '자료 부족'으로 둔다 */
export function judge(cur, prev, ads, opt = {}) {
  const out = {};
  const dv = pct(cur.views, prev.views), ds = pct(cur.search, prev.search), dh = pct(cur.home, prev.home);
  const goal = goalFor(cur.to);
  const enoughV = cur.viewDays >= 4 && prev.viewDays >= 4, enoughR = cur.refDays >= 4 && prev.refDays >= 4;
  const enoughT = cur.tistoryDays >= 4 && prev.tistoryDays >= 4;

  const v = out.views = { state: '자료 부족', reasons: [] };
  if (enoughV) {
    v.state = dv <= -20 ? '부족' : dv <= -10 ? '주의' : '유지';
    if (dv >= 10) v.state = '오름';
    v.reasons.push(`하루 평균 ${Math.round(cur.views)}회, 앞 주보다 ${dv > 0 ? '+' : ''}${dv}%`);
    if (enoughR && dv <= -10) {
      const ls = prev.search - cur.search, lh = prev.home - cur.home;
      v.cause = lh > ls ? '홈판' : '검색';
      v.reasons.push(`줄어든 쪽은 주로 ${v.cause} (하루 검색 ${Math.round(-ls)}건 · 홈판 ${Math.round(-lh)}건)`);
    }
  } else v.reasons.push(`조회수 자료가 이번 주 ${cur.viewDays}일 · 앞 주 ${prev.viewDays}일뿐`);
  if (cur.views != null) v.goal = { target: goal, rate: Math.round((cur.views / goal) * 100) };

  const s = out.search = { state: '자료 부족', reasons: [], weakKinds: [] };
  for (const [k, g] of Object.entries(cur.ranks)) {
    if (g.n >= 5 && g.top10 / g.n < 0.3) s.weakKinds.push({ kind: k, ...g });
  }
  if (enoughR) {
    s.state = ds <= -10 ? '부족' : ds >= 10 ? '오름' : '유지';
    s.reasons.push(`검색 유입 하루 ${Math.round(cur.search)}건, 앞 주보다 ${ds > 0 ? '+' : ''}${ds}%`);
  } else s.reasons.push(`유입 자료가 이번 주 ${cur.refDays}일 · 앞 주 ${prev.refDays}일뿐`);
  for (const w of s.weakKinds) s.reasons.push(`'${w.kind}' 새 글은 ${w.n}편 중 10위 안 ${w.top10}편`);
  if (s.weakKinds.length && s.state !== '부족') s.state = '주의';
  if (cur.nurak != null && cur.nurak > 20) { s.state = '부족'; s.reasons.push(`검색 누락 ${Math.round(cur.nurak)}%`); }

  const a = out.adsense = { state: '기록 없음', reasons: [] };
  const last = ads.at(-1);
  if (last) {
    a.state = last.state === '승인' ? '승인' : last.state === '신청' ? '심사 중' : '미승인';
    a.reasons.push(`마지막 기록 ${last.date} ${last.state}${last.note ? ` — ${last.note}` : ''}`);
  }
  if (a.state !== '승인') {
    const n = opt.posts, ix = cur.index;
    const weeks = Math.floor((Date.parse(addDays(cur.to, 1)) - Date.parse('2026-12-07')) / (7 * DAY));
    // 색인 수에는 비공개로 돌린 글·목록·모바일 주소도 섞여 있어, 60% 를 넘어도 '통과'라고 단정하지 않는다
    a.ready = {
      index: ix && n ? { ok: ix.yes / n < 0.6 ? false : null, text: `공개 글 ${n}편 · 구글 색인 ${ix.yes}쪽 (기준 60%, 어림 ${Math.round((ix.yes / n) * 100)}% — 비공개 글·목록도 섞인 숫자라 공개 글만 따로 확인)` } : { ok: null, text: '색인 자료 없음' },
      newRules: { ok: weeks >= 2, text: `새 기준(12/7~)으로 쓴 지 ${weeks}주 (기준 2주)` },
      links: { ok: null, text: '끊긴 "함께 보면 좋은 글" 링크 — 주간 작업이 직접 확인' },
    };
  }
  // 며칠치뿐인 주끼리는 변화율을 적지 않는다 — 하루치와 사흘치를 견주면 엉뚱한 숫자가 나온다
  return { ...out, change: { views: enoughV ? dv : null, search: enoughR ? ds : null, home: enoughR ? dh : null, tistory: enoughT ? pct(cur.tistoryViews, prev.tistoryViews) : null } };
}

const f0 = (x) => (x == null ? '자료 없음' : Math.round(x).toLocaleString('ko-KR'));
const f1 = (x) => (x == null ? '자료 없음' : (Math.round(x * 10) / 10).toLocaleString('ko-KR'));
const chg = (x) => (x == null ? '-' : `${x > 0 ? '+' : ''}${x}%`);
const MARK = { 부족: '🔴', 미승인: '🔴', 주의: '🟡', '심사 중': '🟡', 유지: '🟢', 오름: '🟢', 승인: '🟢' };
const light = (s) => `${MARK[s] || '⚪'} ${s}`;

export function render(cur, prev, j) {
  const L = [];
  L.push(`# 주간 블로그 리포트 ${cur.from} ~ ${cur.to}`, '');
  L.push('| 확인할 것 | 상태 | 이유 |', '|---|---|---|');
  for (const [name, k] of [['조회수', 'views'], ['검색', 'search'], ['애드센스', 'adsense']]) L.push(`| ${name} | ${light(j[k].state)} | ${j[k].reasons.join(' · ')} |`);
  L.push('', `## 숫자 (하루 평균, 월~토)`, '', '| | 앞 주 | 이번 주 | 변화 |', '|---|---|---|---|');
  L.push(`| 네이버 조회 | ${f0(prev.views)} (${prev.viewDays}일) | ${f0(cur.views)} (${cur.viewDays}일) | ${chg(j.change.views)} |`);
  L.push(`| 검색 유입 | ${f0(prev.search)} (${prev.refDays}일) | ${f0(cur.search)} (${cur.refDays}일) | ${chg(j.change.search)} |`);
  L.push(`| 홈판 유입 | ${f0(prev.home)} (${prev.refDays}일) | ${f0(cur.home)} (${cur.refDays}일) | ${chg(j.change.home)} |`);
  L.push(`| 티스토리 조회 | ${f1(prev.tistoryViews)} (${prev.tistoryDays}일) | ${f1(cur.tistoryViews)} (${cur.tistoryDays}일) | ${chg(j.change.tistory)} |`);
  L.push(`| 구글 색인 | ${prev.index ? prev.index.yes : '자료 없음'} | ${cur.index ? cur.index.yes : '자료 없음'} | ${cur.index && prev.index ? cur.index.yes - prev.index.yes : '-'} |`);
  if (j.views.goal) L.push('', `이 시기 목표 하루 ${f0(j.views.goal.target)}회의 ${j.views.goal.rate}% 예요.`);
  L.push('', '## 글 종류별', '', '| 종류 | 글 1편 하루 조회 | 새 글 1~3위 | 10위 안 |', '|---|---|---|---|');
  for (const k of ['질병코드', '실비', '그 밖']) {
    const g = cur.kinds[k], r = cur.ranks[k];
    L.push(`| ${k} | ${g ? f1(g.cv / g.postDays) : '자료 없음'} | ${r ? `${r.top3}/${r.n}` : '-'} | ${r ? `${r.top10}/${r.n}` : '-'} |`);
  }
  L.push('', '## 많이 본 글 (읽힌 날 합)', '', ...cur.topPosts.slice(0, 7).map(([t, c]) => `- ${c}회 ${t}`));
  L.push('', '## 들어온 검색어', '', cur.topQueries.map(([t, c]) => `${t} ${c}`).join(' · ') || '자료 없음');
  L.push('', '## 유입은 되는데 딱 맞는 글이 없는 말', '', (cur.gaps || []).map(([t, c]) => `${t} ${c}`).join(' · ') || '없음');
  if (j.adsense.ready) {
    L.push('', '## 애드센스 재신청 준비', '');
    for (const r of Object.values(j.adsense.ready)) L.push(`- ${r.ok === true ? '✅' : r.ok === false ? '❌' : '⚪'} ${r.text}`);
  }
  return `${L.join('\n')}\n`;
}

export function build({ srcs, end, adsenseFile }) {
  const nv = readNaver(srcs), ts = readTistory(srcs);
  const cur = week(end, nv, ts), prev = week(addDays(end, -7), nv, ts);
  const adsDays = Object.keys(ts.adsense).filter((d) => d <= addDays(end, 1)).sort();
  const posts = adsDays.length ? ts.adsense[adsDays.at(-1)].posts : null;
  const log = readAdsenseLog(adsenseFile).filter((x) => x.date <= addDays(end, 1));
  const verdict = judge(cur, prev, log, { posts });
  return { cur, prev, verdict, md: render(cur, prev, verdict) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const all = (k) => argv.flatMap((a, i) => (a === k && argv[i + 1] ? [argv[i + 1]] : []));
  const end = all('--end')[0] || lastSaturday(kstToday());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || weekday(end) !== 6) { console.error(`--end 는 토요일 날짜여야 해요: ${end}`); process.exit(1); }
  const srcs = all('--src').length ? all('--src') : ['dumps'];
  const r = build({ srcs, end, adsenseFile: all('--adsense')[0] || 'content/research/adsense-status.tsv' });
  const out = path.join(all('--out')[0] || 'dumps/weekly', end);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'weekly.md'), r.md);
  fs.writeFileSync(path.join(out, 'weekly.json'), JSON.stringify({ cur: r.cur, prev: r.prev, verdict: r.verdict }, null, 1));
  console.log(r.md);
  console.log(`저장: ${out}`);
}
