#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
/**
 * 연예 이슈 블로그(skwon_) 원고 검사기 (2026-12-01). 규칙 정본은 content/ent/README.md, 기준 값은 scripts/ent/rules.mjs.
 * 성글벙글(lint-post.mjs)·철거(chulgeo/lint.mjs)와 따로 돈다.
 *
 *   node scripts/ent/lint.mjs content/ent/posts/<원고>.md [...]
 *   node scripts/ent/lint.mjs content/ent/posts/2026-12-02-*.md     하루치 (같은 날 섞기도 본다)
 */
import fs from 'node:fs';
import path from 'node:path';
import { parsePost } from '../lib/parse-post.mjs';
import { checkCard } from '../lib/overlay.mjs';
import { stillHostOk } from '../lib/broadcast-still.mjs';
import { soloOk } from '../lib/official-photo.mjs';
import { PER_DAY, SLOTS, TITLE_TYPES, TOPICS, CATEGORIES, IMAGES, CARDS, PHOTOS, STILLS_MAX, PHOTOS_FROM, STILL_ALL_FROM, NO_OVERLAY_FROM,CHARS, HEADS, MOODS, THEMES, LONG_FROM, CHARS2, HEADS2, MAIN_MIN2, SUB_MIN2, QA2 } from './rules.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const POSTS = path.join(ROOT, 'content', 'ent', 'posts');
const PLANS = path.join(ROOT, 'content', 'ent', 'image-plans');

// 과장·단정·자극 (README 3, memory/CLAUDE.md BRAND NO LIST — 조회수만 노린 자극적 제목 금지)
const BANNED = [
  [/무조건/, '무조건'], [/100\s*%/, '100%'], [/최고의|역대 최고(?!\s*(시청률|기록|관객))/, '최고'], [/단언컨대/, '단언컨대'],
];
const HOOK_BANNED = /충격|경악|발칵|난리|폭로|소름|헉|대박|논란 ?폭발|실화냐/;
// 사생활 추측·비방 (README 3 ③)
// 비방·조롱 말 (2026-12-02 사용자 "좋은 방향, 신고당하지 않게" → "글감은 다뤄도 자극적이지 않게") — 12/3 원고부터. 글감(논란·사건 등)은 막지 않는다
const NEGATIVE = /발연기|비호감|망했|폭망|실패작|먹튀|악플러|꼴불견|어이없|한심|역대급 ?민폐|퇴출하라|자격 ?없/;
const NICE_FROM = '2026-12-03';
const GOSSIP = /열애설|불화설|이혼설|결별설|사생활|찌라시|루머에 따르면|카더라|성형 ?의혹|얼굴이 변했|살이 쪘|역겹|못생|한물간/;
// 저작권 (README 5) — 원고에 이런 사진을 쓰겠다고 적지 않는다
const PHOTO_BANNED = /방송 ?캡처|기사 ?사진|인스타(그램)? ?사진|SNS ?사진|화면 ?캡처|사진 출처(?!\s*\d+\])/;

const noSpace = (s) => String(s || '').replace(/\s/g, '');
const count = (hay, needle) => (needle ? hay.split(needle).length - 1 : 0);

function load(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const post = parsePost(raw);
  const meta = {};
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
  if (fm) for (const l of fm[1].split(/\r?\n/)) { const m = /^([A-Za-z_]+):\s*(.*)$/.exec(l.trim()); if (m) meta[m[1]] = m[2].trim(); }
  return { raw, post, meta, slug: path.basename(file, '.md') };
}
const bodyText = (post) => post.blocks.filter((b) => b.type !== 'image').flatMap((b) => b.lines.map((l) => l.t)).join('');
function shingles(s, n = 10) {
  const t = noSpace(s); const out = new Set();
  for (let i = 0; i + n <= t.length; i++) out.add(t.slice(i, i + n));
  return out;
}

export function lintOne(file, others = []) {
  const errors = [], warns = [];
  const { raw, post, meta, slug } = load(file);
  const date = /^(\d{4}-\d{2}-\d{2})-/.exec(slug)?.[1];
  if (!date) errors.push('파일 이름은 <날짜>-<영문 슬러그>.md');

  // 프런트매터
  const tt = meta.title_type || '';
  const person = meta.person || '';
  if (!post.title) errors.push('title 없음');
  if (!post.mainKeyword) errors.push('main_keyword 없음');
  if (post.subKeywords.length < 2 || post.subKeywords.length > 4) errors.push(`sub_keywords 2~4개 (지금 ${post.subKeywords.length})`);
  if (!TITLE_TYPES.includes(tt)) errors.push(`title_type: ${TITLE_TYPES.join('|')}`);
  if (!person) errors.push('person: 글의 중심 인물(실명) 또는 프로그램 이름');
  if (!meta.angle) errors.push('angle: A(모두가 쓰는 관점) → B(이 글이 잡는 옆 질문) 한 줄');
  const facts = (meta.facts || '').split('|').map((s) => s.trim()).filter(Boolean);
  if (facts.length < 2) errors.push('facts: 확인한 출처 2개 이상을 " | " 로 (방송명·회차·방송일 / 공식 발표 / 언론사 2곳)');
  if (!TOPICS.includes(meta.topic)) errors.push(`topic: ${TOPICS.join('·')} 중 하나 (네이버 주제)`);
  if (!CATEGORIES[post.category]) errors.push(`category: ${Object.keys(CATEGORIES).join(' · ')} 중 하나 (블로그 카테고리)`);
  else if (TOPICS.includes(meta.topic) && !CATEGORIES[post.category].includes(meta.topic)) errors.push(`category ${post.category} 에는 topic ${CATEGORIES[post.category].join('·')} 중 하나`);
  const t = post.title || '';
  if (t.length < 20 || t.length > 32) errors.push(`제목 20~32자 (지금 ${t.length})`);
  if (slug.slice(0, 10) >= NICE_FROM && NEGATIVE.test(t)) errors.push(`제목에 비방·조롱 말 (${t.match(NEGATIVE)[0]}) — 담담하게 (README 3 ⑥)`);
  if (HOOK_BANNED.test(t)) errors.push(`제목에 자극적인 말 금지 (${t.match(HOOK_BANNED)[0]}) — 궁금증은 내용으로 만든다`);
  if (tt === '이름숨김') {
    if (person && t.includes(person)) errors.push('이름숨김형 제목에는 인물 이름을 넣지 않는다');
  } else if (post.mainKeyword && !noSpace(t).includes(noSpace(post.mainKeyword))) errors.push('제목 안에 메인 키워드를 그대로');
  if (tt === '비교' && !/(vs|VS|차이|아니면|어느|대결|같은|다른)/.test(t)) errors.push('비교형 제목에 견주는 말(vs·차이·같은·다른 등)');
  if (tt === '나이반전' && !/\d+\s*(세|살)|\d0대/.test(t)) errors.push('나이반전형 제목에 나이(○○세·○○대)');
  if (tt === '궁금증' && !/[?？]|(이유|왜|뭐|무엇|어떻게)/.test(t)) errors.push('궁금증형 제목은 질문·이유로');
  const pa = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(post.publishAt);
  if (!pa) errors.push('publish_at: YYYY-MM-DD HH:MM');
  else {
    if (pa[1] !== date) errors.push(`publish_at 날짜(${pa[1]})가 파일 날짜(${date})와 다름`);
    if (!SLOTS.includes(pa[2])) errors.push(`publish_at 시각은 ${SLOTS.join('·')} 중 하나`);
  }
  if (post.tags.length < 10 || post.tags.length > 15) errors.push(`태그 10~15개 (지금 ${post.tags.length})`);
  if (/brandconnect|coupang|source_url|related|slot|greet|lead_keyword/.test(Object.keys(meta).join(' '))) errors.push('다른 블로그 전용 항목(brandconnect·coupang·source_url·related·slot·greet·lead_keyword)은 쓰지 않는다');

  const blocks = post.blocks;
  const texts = blocks.filter((b) => b.type !== 'image').flatMap((b) => b.lines.map((l) => l.t));
  const all = texts.join('\n');

  // 첫 덩어리 = 무슨 일인지 1~2줄 (발행 때 인용구가 된다) — 인사 없이 바로 본론 (강의: 결론은 숨기고 궁금증부터)
  const b0 = blocks[0];
  if (!(b0?.type === 'p' && b0.lines.length <= 2)) errors.push('맨 앞은 무슨 일인지 1~2줄 (발행 때 인용구가 된다)');
  else {
    if (b0.lines.some((l) => l.s || l.segs)) errors.push('첫 줄에는 색 강조를 넣지 않는다');
    if (/^안녕하세요/.test(b0.lines[0].t)) errors.push('인사로 시작하지 않는다 — 바로 본론');
    // 이름숨김형: 첫 두 줄 안에 이름을 밝힌다 (README 4 — 낚시로 보이지 않게)
    if (tt === '이름숨김' && person && !noSpace(b0.lines.map((l) => l.t).join('')).includes(noSpace(person))) errors.push(`이름숨김형은 첫 1~2줄 안에 이름(${person})을 밝힌다`);
  }
  if (person && !noSpace(all).includes(noSpace(person))) errors.push(`본문에 person(${person})이 없음`);

  // 금지어
  for (const line of texts) {
    for (const [re, name] of BANNED) if (re.test(line)) errors.push(`과장·단정 표현 — ${name}: "${line}"`);
    if (slug.slice(0, 10) >= NICE_FROM && NEGATIVE.test(line)) errors.push(`비방·조롱으로 읽힐 말 (${line.match(NEGATIVE)[0]}) — 사실만 담담하게 (README 3 ⑥): "${line}"`);
    if (GOSSIP.test(line)) errors.push(`사생활 추측·비방으로 읽힐 수 있는 말 (${line.match(GOSSIP)[0]}): "${line}"`);
    if (PHOTO_BANNED.test(line)) errors.push(`뉴스·방송·SNS 사진은 쓰지 않는다 (README 5): "${line}"`);
  }

  // 출처 줄 · 마무리 질문
  const tailTexts = blocks.slice(-4).filter((b) => b.type === 'p').flatMap((b) => b.lines.map((l) => l.t));
  if (!tailTexts.some((l) => /^(방송|참고)\s*[:：]/.test(l))) errors.push('끝에 출처 줄: "방송: ○○ ○회 (YYYY-MM-DD 방송)" 또는 "참고: ○○ 공식 발표"');
  if (!tailTexts.some((l) => /[?？]\s*$/.test(l))) errors.push('끝부분에 한 단어로 답할 수 있는 질문 1줄 (댓글 유도)');

  // 분량
  const long = slug.slice(0, 10) >= LONG_FROM;   // 2026-12-07 사용자 "1000자 정도 → 더 노출이 잘되도록"
  const CH = long ? CHARS2 : CHARS, HD = long ? HEADS2 : HEADS;
  const chars = noSpace(texts.join('')).length;
  if (chars < CH[0] || chars > CH[1]) errors.push(`본문 공백 제외 ${CH[0]}~${CH[1]}자 (지금 ${chars})`);
  if (long) {
    const qs = texts.filter((l) => /^Q\.\s/.test(l)).length, as = texts.filter((l) => /^A\.\s/.test(l)).length;
    if (!blocks.some((b) => b.type === 'quote' && /Q&A/.test(b.lines[0].t))) errors.push('소제목 하나는 "○○ Q&A" (검색 질문 모음)');
    if (qs < QA2[0] || qs > QA2[1] || as < qs) errors.push(`Q&A 질문 ${QA2.join('~')}개 — "Q. 질문" 줄 다음 "A. 답" (지금 Q ${qs} · A ${as})`);
  }

  // 키워드
  const kw = (s) => noSpace(s).replace(/·/g, '');
  const flat = kw(all);
  const mk = count(flat, kw(post.mainKeyword));
  const MM = long ? MAIN_MIN2 : 4, SM = long ? SUB_MIN2 : 2;
  if (mk < MM) errors.push(`메인 키워드 "${post.mainKeyword}" 본문 ${MM}회 이상 (지금 ${mk})`);
  for (const s of post.subKeywords) { const c = count(flat, kw(s)); if (c < SM) errors.push(`서브 키워드 "${s}" ${SM}회 이상 (지금 ${c})`); }

  // 줄·덩어리
  let prev = null;
  for (const b of blocks) {
    if (b.type === 'p') {
      for (const l of b.lines) if (l.t.length > 30) errors.push(`한 줄 30자 이하 (${l.t.length}자): "${l.t}"`);
      if (b.lines.length > 4) errors.push(`덩어리 4줄 이하: "${b.lines[0].t}…"`);
      if ((prev?.type === 'quote' || (prev?.type === 'image' && prev.afterQuote)) && b.lines.length > 3) errors.push(`소제목 바로 아래 덩어리 3줄 이하: "${b.lines[0].t}…"`);
    }
    if (b.type === 'image') b.afterQuote = prev?.type === 'quote';
    prev = b;
  }

  // 소제목·그림
  const quotes = blocks.filter((b) => b.type === 'quote');
  if (quotes.length < HD[0] || quotes.length > HD[1]) errors.push(`소제목 ${HD[0]}~${HD[1]}개 (지금 ${quotes.length})`);
  for (const q of quotes) if (/^\d|단계/.test(q.lines[0].t)) errors.push(`소제목에 번호를 붙이지 않는다: "${q.lines[0].t}"`);
  const imgs = blocks.filter((b) => b.type === 'image');
  const want = Array.from({ length: IMAGES }, (_, i) => i + 1);
  if (JSON.stringify(imgs.map((b) => b.n)) !== JSON.stringify(want)) errors.push(`그림 자리 [이미지 1]~[이미지 ${IMAGES}] 순서대로 (지금 ${imgs.map((b) => b.n).join(',')})`);
  blocks.forEach((b, i) => { if (b.type === 'image' && b.n >= 2 && blocks[i - 1]?.type !== 'quote') errors.push(`[이미지 ${b.n}] 은 소제목 바로 다음 줄`); });
  const i1 = blocks.findIndex((b) => b.type === 'image' && b.n === 1);
  if (i1 >= 0 && blocks.slice(0, i1).some((b) => b.type === 'quote')) errors.push('[이미지 1] 은 첫 소제목 앞');

  // 강조 — 쓰면 적게 (연예 글은 정보 글보다 덜 칠한다)
  const { red, blue, yellow } = post.marks;
  if (red > 2 || yellow > 3 || blue > 6) errors.push(`강조는 빨강 0~2 · 노랑 0~3 · 파랑 0~6 (지금 ${red}·${yellow}·${blue})`);
  for (const w of post.warnings) errors.push(w);

  // 그림 계획서
  const planFile = path.join(PLANS, `${slug}.json`);
  let thumb = '';
  if (!fs.existsSync(planFile)) errors.push(`그림 계획서 없음: content/ent/image-plans/${slug}.json`);
  else {
    const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    if (plan.slug !== slug) errors.push(`계획서 slug 가 ${slug} 가 아님`);
    if (plan.brand !== '연예') errors.push('계획서 brand: "연예" — node scripts/ent/plan.mjs 로 채운다');
    if (!MOODS[plan.mood]) errors.push(`계획서 mood: ${Object.keys(MOODS).join('·')} 중 하나`);
    const pi = plan.images || [];
    if (pi.length !== IMAGES) errors.push(`계획서 그림 ${IMAGES}장 (지금 ${pi.length})`);
    const cards = pi.filter((im) => im.kind === 'card');
    if (cards.length < CARDS[0] || cards.length > CARDS[1]) errors.push(`정보 카드 ${CARDS.join('~')}장 (지금 ${cards.length})`);
    for (const im of pi) {
      const spot = imgs.find((b) => b.n === im.n);
      if (spot && spot.lines[0].t !== im.title) errors.push(`[이미지 ${im.n}] 설명과 계획서 title 이 다름 — plan.mjs 를 다시 돌린다`);
      if (im.kind === 'card') { const bad = checkCard(im.card); if (bad.length) errors.push(`${im.n}번 카드: ${bad.join(' / ')}`); continue; }
      if (im.kind === 'photo') {
        const ph = im.photo || {}, st = ph.still;
        const person = [].concat(ph.person || []).filter(Boolean);
        if (slug.slice(0, 10) >= STILL_ALL_FROM && !st) errors.push(`${im.n}번 사진: photo.still(방송사 공식 유튜브 표지·공식 홈페이지) 필수 — 인물 사진(person)은 거의 못 찾아 단색 바탕·AI 그림이 된다 (2026-12-03 사용자 "메인 사진을 실제 사진으로")`);
        if (!st && !person.length) errors.push(`${im.n}번 사진: photo.still(방송사 공식 장면) 또는 photo.person(그 사람 이름들, 혼자 나온 자유 이용 사진)을 적는다`);
        if (st) {
          if (st.youtube && !/^[\w-]{11}$/.test(String(st.youtube))) errors.push(`${im.n}번 still.youtube 는 방송사 공식 채널 영상 ID 11자리`);
          // 2026-12-03 — must 에 인물만 적었더니 KBS·다른 채널 영상이 'MBC 라디오스타' 출처로 붙었다 → must 에 프로그램 이름(일부)이 꼭 있어야 한다
          if (slug.slice(0, 10) >= '2026-12-03' && st.youtube_search && st.program && !(st.youtube_search.must || []).some((m) => { const a = noSpace(m), b = noSpace(st.program); return a && (b.includes(a) || a.includes(b)); })) errors.push(`${im.n}번 still.youtube_search.must 에 프로그램 이름(${st.program}, 줄임말도 됨)을 넣는다 — 다른 방송 영상이 이 프로그램 출처로 붙지 않게`);
          if (st.youtube_search && (!st.youtube_search.query || !(st.youtube_search.must || []).length)) errors.push(`${im.n}번 still.youtube_search 에 query 와 must 를 적는다`);
          if (!st.youtube && !st.youtube_search && !stillHostOk(st.page)) errors.push(`${im.n}번 still.page 는 방송사·OTT 공식 사이트만 (broadcast-still.mjs STILL_HOSTS): ${st.page || '없음'}`);
          if (!st.owner || !st.program) errors.push(`${im.n}번 still 에 owner(방송사)·program(프로그램)을 적는다 — 출처 줄에 들어간다`);
        }
        for (const f of [].concat(ph.file || [])) if (!soloOk(String(f).replace(/^File:/, ''), person)) errors.push(`${im.n}번 photo.file "${f}" — 그 사람 혼자 나온 사진이 아님`);
        if (ph.page) errors.push(`${im.n}번 photo.page 는 쓰지 않는다 (언론사·기사 사진 금지)`);
        if (!new RegExp(`^\\[이미지 ${im.n}\\][^\\n]*\\r?\\n\\[사진 출처 ${im.n}\\]\\s*$`, 'm').test(raw)) errors.push(`${im.n}번 사진: 원고 [이미지 ${im.n}] 바로 다음 줄에 "[사진 출처 ${im.n}]" (발행 때 출처 글자로 바뀜)`);
      }
      const p = im.prompt || '';
      if (!/No people, faces/.test(p)) errors.push(`${im.n}번 그림에 사람 금지 문장이 없음 — plan.mjs`);
      if (!/Do not draw any written words/.test(p)) errors.push(`${im.n}번 그림에 글자 금지 문장이 없음 — plan.mjs`);
      if (/\b(woman|man|girl|boy|actor|actress|singer|idol|person|people|face|celebrity)\b/i.test(im.scene || '')) errors.push(`${im.n}번 장면(scene)에 사람을 적지 않는다 (실존 인물 얼굴 금지 — README 5): ${im.scene}`);
    }
    const photos = pi.filter((im) => im.kind === 'photo');
    const photoRule = slug.slice(0, 10) >= PHOTOS_FROM;
    if (photoRule && (photos.length < PHOTOS[0] || photos.length > PHOTOS[1])) errors.push(`실제 사진(kind: photo) ${PHOTOS.join('~')}장 — 대표사진 포함 (지금 ${photos.length}, 2026-12-02 사용자 "AI 사진 말고 드라마·연예 사진으로")`);
    if (photos.filter((im) => im.photo?.still).length > STILLS_MAX) errors.push(`방송사 장면 사진은 ${STILLS_MAX}장까지`);
    for (const m of raw.matchAll(/^\[사진 출처 (\d+)\]/gm)) if (!photos.some((im) => im.n === Number(m[1]))) errors.push(`[사진 출처 ${m[1]}] 줄이 있는데 계획서 ${m[1]}번이 kind: photo 가 아님`);
    const first = pi.find((im) => im.n === 1);
    const noOverlay = slug.slice(0, 10) >= NO_OVERLAY_FROM;
    if (photoRule && first?.kind !== 'photo') errors.push(noOverlay ? '1번(대표사진)은 실제 사진(kind: photo)' : '1번(대표사진)은 실제 사진(kind: photo) + overlay thumb');
    if (noOverlay) {
      // 2026-12-09 사용자 "양쪽으로 짤려, 글자가 사진을 가린다" — 글씨를 얹으면 정사각형으로 잘린다
      for (const im of pi) if (im.overlay) errors.push(`${im.n}번 overlay(사진 위 글씨)는 쓰지 않는다 — 사진은 원본 비율 그대로 (2026-12-09 사용자)`);
      if (first?.kind === 'card') errors.push('1번은 실제 사진');
    } else if (first?.kind === 'card' || first?.overlay?.kind !== 'thumb') errors.push('1번은 사진 + overlay thumb (대표사진 글씨)');
    else {
      const tl = String(first.overlay.title || '').split('\n');
      thumb = tl.join(' ');
      if (tl.length !== 2 || tl.some((x) => x.length > 10)) errors.push('대표사진 글씨는 두 줄, 한 줄 10자 안쪽');
      if (noSpace(t).includes(noSpace(thumb)) || noSpace(t).startsWith(noSpace(tl[0]))) errors.push('대표사진 글씨는 제목과 다른 2차 후킹 (제목 반복 금지 — 강의 52:58)');
      if (tt === '이름숨김' && person && thumb.includes(person)) errors.push('이름숨김형은 대표사진 글씨에도 이름을 넣지 않는다');
      if (first.overlay.look && !THEMES.includes(first.overlay.theme)) errors.push(`대표사진 look 을 쓰면 theme: ${THEMES.join('·')} 중 하나`);
    }
  }

  // 다른 연예 글과 겹침
  if (post.mainKeyword) for (const o of others) {
    if (o.slug === slug) continue;
    if (noSpace(o.post.mainKeyword) === noSpace(post.mainKeyword)) errors.push(`메인 키워드가 ${o.slug} 와 같음`);
  }
  const pub = path.join(ROOT, 'content', 'ent', 'published.tsv');
  if (post.mainKeyword && fs.existsSync(pub)) for (const row of fs.readFileSync(pub, 'utf8').split(/\r?\n/)) {
    const [, s2, k2] = row.split('\t');
    if (k2 && s2 !== slug && noSpace(k2) === noSpace(post.mainKeyword)) errors.push(`메인 키워드가 발행한 글 ${s2} 와 같음`);
  }
  const mine = shingles(bodyText(post));
  let worst = { r: 0, slug: '' };
  for (const o of others) {
    if (o.slug === slug) continue;
    const theirs = o.sh || (o.sh = shingles(bodyText(o.post)));
    let hit = 0; for (const s of mine) if (theirs.has(s)) hit++;
    const r = mine.size ? hit / mine.size : 0;
    if (r > worst.r) worst = { r, slug: o.slug };
  }
  if (worst.r > 0.2) errors.push(`본문이 ${worst.slug} 와 ${(worst.r * 100).toFixed(0)}% 겹침 (20% 이하 — 유사문서)`);

  return { file, slug, date, post, tt, person, mood: null, errors, warns, stats: { chars, mk, red, blue, yellow, quotes: quotes.length, overlap: Math.round(worst.r * 100) } };
}

/** 같은 날 원고 섞기 */
function lintDay(results) {
  const errors = [];
  const byDate = {};
  for (const r of results) (byDate[r.date] ||= []).push(r);
  for (const [d, rs] of Object.entries(byDate)) {
    const all = fs.readdirSync(POSTS).filter((f) => f.startsWith(d) && f.endsWith('.md'));
    if (all.length > PER_DAY) errors.push(`${d}: 하루 ${PER_DAY}편까지 (지금 ${all.length})`);
    if (rs.length < all.length) continue; // 하루치를 다 넘겼을 때만 섞기를 본다
    const times = rs.map((r) => r.post.publishAt.slice(11));
    if (new Set(times).size !== times.length) errors.push(`${d}: 예약 시각이 겹침 (${times.join(', ')})`);
    const cap = (key, n, name) => { const c = {}; for (const r of rs) if (r[key]) c[r[key]] = (c[r[key]] || 0) + 1; for (const [k, v] of Object.entries(c)) if (v > n) errors.push(`${d}: 같은 ${name}(${k}) ${v}편 — ${n}편까지`); };
    cap('tt', 2, '제목 유형');
    cap('person', 1, '인물·프로그램');
  }
  return errors;
}

const files = process.argv.slice(2).filter((f) => f.endsWith('.md'));
if (!files.length) { console.error('사용법: node scripts/ent/lint.mjs content/ent/posts/<원고>.md [...]'); process.exit(1); }
const others = fs.existsSync(POSTS) ? fs.readdirSync(POSTS).filter((f) => f.endsWith('.md')).map((f) => load(path.join(POSTS, f))) : [];
let bad = 0;
const results = [];
for (const f of files) {
  const r = lintOne(f, others);
  results.push(r);
  const s = r.stats;
  console.log(`${r.errors.length ? '❌' : '✅'} ${f}`);
  console.log(`   ${s.chars}자 · 메인 ${s.mk}회 · 소제목 ${s.quotes} · 빨강 ${s.red} 노랑 ${s.yellow} 파랑 ${s.blue} · 다른 글과 겹침 ${s.overlap}%`);
  for (const e of r.errors) console.log(`   ✗ ${e}`);
  for (const w of r.warns) console.log(`   ⚠ ${w}`);
  if (r.errors.length) bad++;
}
const dayErr = lintDay(results.filter((r) => r.date));
for (const e of dayErr) console.log(`❌ ${e}`);
if (bad || dayErr.length) process.exit(1);
