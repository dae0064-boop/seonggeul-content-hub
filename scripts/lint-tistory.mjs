#!/usr/bin/env node
/**
 * 티스토리 원고 검사기 — 두 단계를 모두 통과해야 한다.
 *
 *   node scripts/lint-tistory.mjs content/tistory/*.md
 *
 * 1) 서식: 네이버 검사기(lint-post.mjs --tistory)를 그대로 돌린다.
 *    2026-10-02 사용자 지시 — 티스토리도 네이버와 같은 지침으로 쓴다: 의미 단위 줄바꿈·2~4줄 덩어리,
 *    빨강·파랑·노랑 배경 강조, 인용구 소제목, ~해요 체, 같은 여는 인사, 분량·키워드 횟수·Q&A 3쌍.
 *    다른 점은 닫는 인사의 '구독'(이웃추가 대신)과 고정 태그(서이추 등) 없음뿐이다.
 *
 * 2) 네이버와 다른 글인가 (2026-10-02 사용자 지시: 같은 내용·제목이면 유사문서에 걸린다)
 *    content/posts/ 의 네이버 원고 전부와 견준다.
 *    - 메인 키워드: 네이버 글의 메인 키워드와 같거나, 제목에 그 키워드가 그대로 들어 있으면 불통과
 *    - 제목: 글자 2개 조각 유사도(Dice) 0.4 이상이면 불통과
 *    - 본문: 10글자 조각이 15% 이상 겹치면 불통과
 *    고정 인사말·닫는 인사는 두 채널이 같으므로 겹침 계산에서 뺀다.
 *    source_post 는 같은 묶음(클러스터)의 네이버 글을 적는 칸일 뿐, 그 글을 고쳐 쓰라는 뜻이 아니다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parsePost, flatLines } from './lib/parse-post.mjs';
import { DISCLOSURE, MARKER, isDisclosure, isMarker, loadLinks } from './lib/coupang.mjs';

const BOILER = path.join("content", "tistory-boilerplate.txt"); // scripts/tistory-boilerplate.mjs 가 만든다
const bodyLines = (raw) => raw.replace(/^---[\s\S]*?---/, "").split(/\r?\n/).map((l) => l.trim())
  .filter((l) => l.length >= 16 && !FIXED_LINE.test(l) && !/^\[이미지|^\[쿠팡 링크\]|^Q\d|^A\d|^\[.*\]$/.test(l));
const OVERLAP = { err: 0.15, note: 0.08 };   // 네이버 글과 겹치는 본문 10글자 조각 비율
const TITLE_SIM = { err: 0.4, note: 0.25 };  // 네이버 제목과의 글자 2개 조각 유사도(Dice)
// 두 채널에 똑같이 들어가는 고정 문구 — 겹침에서 뺀다
const FIXED_LINE = /^(안녕하세요|매일매일 좋은 날을 나누는 성글벙글입니다😊|좋아요·공감과 (구독|이웃추가) 부탁드려요💙|이상 성글벙글의 .+ 포스팅이었습니다😎)$/;

const files = process.argv.slice(2);
if (!files.length) {
  console.error('사용법: node scripts/lint-tistory.mjs <원고.md> [...]');
  process.exit(1);
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const norm = (s) => s.replace(/[\s.,!?·~'"“”‘’()\[\]:;\-–—*|#>]/g, '');
function shingles(s, n = 10) {
  const set = new Set();
  for (let i = 0; i + n <= s.length; i++) set.add(s.slice(i, i + n));
  return set;
}
function dice(a, b) {
  const A = shingles(norm(a), 2), B = shingles(norm(b), 2);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const x of A) if (B.has(x)) hit++;
  return (2 * hit) / (A.size + B.size);
}
const bodyText = (post) => norm(flatLines(post).filter((l) => l.block !== 'image' && !FIXED_LINE.test(l.t)).map((l) => l.t).join(''));

// 네이버 원고 전부 (한 번만 읽는다)
const POSTS = path.join('content', 'posts');
const NAVER = fs.existsSync(POSTS)
  ? fs.readdirSync(POSTS).filter((f) => f.endsWith('.md')).map((f) => {
    const p = parsePost(fs.readFileSync(path.join(POSTS, f), 'utf8'));
    return { slug: f.replace(/\.md$/, ''), title: p.title, main: p.mainKeyword, grams: shingles(bodyText(p)) };
  })
  : [];
// 발행이 끝나 지운 네이버 글 (scripts/clean-published.mjs 가 남긴 목록) — 메인 키워드·제목만 견준다 (2026-10-05)
const ARCHIVE = path.join('content', 'archive', 'published.tsv');
if (fs.existsSync(ARCHIVE)) {
  for (const line of fs.readFileSync(ARCHIVE, 'utf8').split('\n').slice(1)) {
    const [, channel, slug, main, title] = line.split('\t');
    if (channel === 'naver' && slug && !NAVER.some((n) => n.slug === slug)) NAVER.push({ slug, title: title || '', main: main || '', grams: new Set() });
  }
}

// 1) 서식 — 네이버 검사기
const fmt = spawnSync(process.execPath, [path.join(HERE, 'lint-post.mjs'), '--tistory', ...files], { stdio: 'inherit' });
let failed = fmt.status ? 1 : 0;

// 2) 네이버와 다른 글인가
console.log('\n── 네이버 글과 겹침 ──');
for (const file of files) {
  const raw = fs.readFileSync(file, 'utf8');
  const post = parsePost(raw);
  const source = (/^source_post:\s*(.+)$/m.exec(raw) || [])[1]?.trim();
  const errors = [];
  const notes = [];

  if (source && !NAVER.some((n) => n.slug === source)) errors.push(`source_post 원고가 없습니다: content/posts/${source}.md`);
  if (!source) notes.push('source_post(같은 묶음의 네이버 글)가 없습니다.');

  const mine = shingles(bodyText(post));
  let worst = { body: 0, bodyOf: '', title: 0, titleOf: '' };
  for (const n of NAVER) {
    if (n.main && post.mainKeyword && norm(n.main) === norm(post.mainKeyword)) {
      errors.push(`메인 키워드가 네이버 글과 같습니다 ("${n.main}", ${n.slug}). 다른 키워드를 잡습니다.`);
    } else if (n.main && norm(post.title).includes(norm(n.main))) {
      errors.push(`제목에 네이버 글의 메인 키워드 "${n.main}" 가 그대로 들어 있습니다 (${n.slug}).`);
    }
    const t = dice(post.title, n.title);
    if (t > worst.title) worst = { ...worst, title: t, titleOf: n.slug };
    let hit = 0;
    for (const g of mine) if (n.grams.has(g)) hit++;
    const b = mine.size ? hit / mine.size : 0;
    if (b > worst.body) worst = { ...worst, body: b, bodyOf: n.slug };
  }
  // 3) 쿠팡 파트너스 글 (2026-10-17 사용자 결정 — 티스토리 수익 칸, content/affiliate/README.md)
  {
    const iDis = post.blocks.findIndex(isDisclosure);
    const nMark = post.blocks.filter(isMarker).length;
    const iGreet = post.blocks.findIndex((b) => b.type === 'p' && b.lines[0]?.t.trim() === '안녕하세요');
    if (post.coupang) {
      if (post.category === '생활보장') errors.push('보험(생활보장) 글에는 쿠팡 링크를 넣지 않습니다.');
      if (iDis < 0) errors.push(`대가성 문구 두 줄을 고정 인사말 바로 다음 덩어리로 그대로 씁니다:\n     ${DISCLOSURE.join('\n     ')}`);
      else if (iGreet >= 0 && iDis !== iGreet + 1) errors.push('대가성 문구는 고정 인사말 바로 다음 덩어리에 둡니다.');
      if (nMark !== 1) errors.push(`"${MARKER}" 한 줄짜리 덩어리를 정리 부분에 하나만 둡니다 (지금 ${nMark}개).`);
      if (!loadLinks().has(post.coupang)) notes.push(`coupang: "${post.coupang}" — 발행하는 날 아침 PC 가 이 말로 쿠팡 링크를 만들어 넣어요 (2026-11-01 사용자 — 글마다 상황에 맞게 고른 상품). 못 만들면 쿠팡 부분이 빠진 보통 글로 나갑니다.`);
      const day = path.basename(file).slice(0, 10);
      const others = fs.readdirSync(path.dirname(file)).filter((f) => f.startsWith(day) && f.endsWith('.md') && f !== path.basename(file))
        .filter((f) => /^coupang:\s*\S/m.test(fs.readFileSync(path.join(path.dirname(file), f), 'utf8')));
      // 2026-11-03 원고부터 하루 10편 중 쿠팡 글 6편까지 (2026-11-01 사용자 — 쿠팡 파트너스로 수익화)
      // 2026-11-06 원고부터 하루 5편 중 쿠팡 1편까지 (2026-11-06 사용자 — 애드센스 '가치가 별로 없는 콘텐츠' 거절 뒤 제휴 링크를 줄임)
      const cpMax = day >= '2026-11-06' ? 1 : day >= '2026-11-02' ? 6 : 1; // 11/2 도 10편 날 (2026-11-02 사용자)
      if (others.length >= cpMax) errors.push(`쿠팡 글은 하루 ${cpMax}편까지예요 (같은 날: ${others.join(', ')})`);
    } else if (iDis >= 0 || nMark) {
      errors.push('대가성 문구나 [쿠팡 링크] 가 있는데 프런트매터 coupang: 이 없습니다.');
    }
    if (/link\.coupang\.com|coupang\.com\//.test(raw.replace(/^---[\s\S]*?---/, ''))) errors.push('본문에 쿠팡 주소를 직접 쓰지 않습니다 — [쿠팡 링크] 자리만 두면 발행 때 들어갑니다.');
    if (post.coupang) notes.push(`쿠팡 글: ${post.coupang}${loadLinks().get(post.coupang) ? ' (링크 있음)' : ''}`);
  }

  // 📌 2026-11-30 원고부터 하루 3편 = 구글 틈새 2 · 다음 사전 1 (2026-11-23 사용자 "멈추지 않고 좋은 방향" → "구글에서 검색 자주 되는 걸로" → 이대로 적용)
  {
    const day = path.basename(file).slice(0, 10);
    // 💰 2026-12-07 원고부터 다음사전 2 · 구글틈새 1 (2026-12-02 사용자 — 애드센스 우선, 방문이 거의 다 다음 검색)
    const T_LANES = day >= '2026-12-07' ? { 구글틈새: 1, 다음사전: 2 } : { 구글틈새: 2, 다음사전: 1 };
    if (day >= '2026-11-30') {
      const lane = post.lane;
      if (!T_LANES[lane]) errors.push(`프런트매터 lane: 이 없거나 모르는 값입니다 ("${lane}") — 구글틈새 / 다음사전 (routines/tistory-daily.md 📌)`);
      const sibs = fs.readdirSync(path.dirname(file)).filter((f) => f.startsWith(day) && f.endsWith('.md'));
      if (sibs.length > 3) errors.push(`${day}: 티스토리 원고 ${sibs.length}편 — 하루 3편까지 (📌 2026-11-30)`);
      if (T_LANES[lane]) {
        const same = sibs.filter((f) => new RegExp(`^lane:\\s*${lane}\\s*$`, 'm').test(fs.readFileSync(path.join(path.dirname(file), f), 'utf8'))).length;
        if (same > T_LANES[lane]) errors.push(`${day}: ${lane} 칸 ${same}편 — 하루 ${T_LANES[lane]}편까지`);
      }
    }
  }

  const pct = (x) => `${Math.round(x * 100)}%`;
  if (worst.title >= TITLE_SIM.err) errors.push(`제목이 네이버 글(${worst.titleOf})과 ${pct(worst.title)} 비슷합니다 (${pct(TITLE_SIM.err)} 미만).`);
  else if (worst.title >= TITLE_SIM.note) notes.push(`제목이 네이버 글(${worst.titleOf})과 ${pct(worst.title)} 비슷합니다.`);
  if (worst.body >= OVERLAP.err) errors.push(`본문이 네이버 글(${worst.bodyOf})과 ${pct(worst.body)} 겹칩니다 (${pct(OVERLAP.err)} 미만). 다른 내용으로 씁니다.`);
  else if (worst.body >= OVERLAP.note) notes.push(`본문이 네이버 글(${worst.bodyOf})과 ${pct(worst.body)} 겹칩니다.`);

  // 4) 애드센스 — 글마다 같은 문장 반복 금지 (2026-11-06 사용자: 150편이 같은 틀·같은 문장으로 나가 "가치가 별로 없는 콘텐츠")
  if (raw.match(/^unique_answer:\s*\S/m) === null && path.basename(file).slice(0, 10) >= "2026-11-06") errors.push("unique_answer: 를 적습니다 — 이 글에서만 얻는 답 한 줄 (다른 글과 겹치지 않는 확인된 수치·기준·순서).");
  {
    const bank = fs.existsSync(BOILER) ? new Set(fs.readFileSync(BOILER, "utf8").split("\n").map((x) => x.trim()).filter(Boolean)) : new Set();
    const own = bodyLines(raw);
    const others = new Set();
    for (const f of fs.readdirSync(path.dirname(file))) {
      const p = path.join(path.dirname(file), f);
      if (!f.endsWith(".md") || p === path.resolve(file) || f === path.basename(file)) continue;
      for (const l of bodyLines(fs.readFileSync(p, "utf8"))) others.add(l);
    }
    const repeated = own.filter((l) => bank.has(l) || others.has(l));
    if (repeated.length) errors.push(`다른 글과 같은 문장이 있습니다 (${repeated.length}줄). 이 글에 맞게 바꿉니다: "${repeated[0].slice(0, 40)}…"`);
  }

  if (errors.length) failed = 1;
  console.log(`\n${errors.length ? '❌' : '✅'} ${file}`);
  console.log(`   네이버 대비 제목 ${pct(worst.title)} / 본문 ${pct(worst.body)}${source ? ` · 같은 묶음: ${source}` : ''}`);
  for (const e of errors) console.log(`   ✗ ${e}`);
  for (const n of notes) console.log(`   · ${n}`);
}

process.exit(failed);
