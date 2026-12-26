#!/usr/bin/env node
/**
 * 스레드 일상 글 묶음 검사 (규칙 정본: content/threads/daily.md — 2026-11-02 사용자 "아침 러닝·응원, 저녁 마무리")
 *
 *   node scripts/threads/daily-set.mjs content/threads/daily/2026-11-03.md
 *
 * errors 가 하나라도 있으면 종료 코드 1 — 올리지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isMain } from './config.mjs';
import { guard, similarity } from './guard.mjs';
import { parseSet } from './blog-set.mjs';

export const DAILY_SLOTS_OLD = ['07:00', '19:00'];
// 2026-11-03 사용자 "블로그 유입 글 3, 일상 글 4, 보험 심의글 3 — 하루 10편": 11/4 묶음부터 07:00 러닝·응원 · 12:30 점심 · 18:30 퇴근길 · 23:00 하루 마무리
export const DAILY_SLOTS = ['07:00', '12:30', '18:30', '23:00'];
// 2026-11-04 사용자 "긍정 일상글 2개 더 — 아침 출근길 '모두 힘내자', 퇴근 뒤 '모두 수고했다, 푹 쉬자'": 11/5 묶음부터 08:30 출근길 응원 · 19:30 퇴근 수고 추가 (하루 6편). 11/4 는 19:30 만 더함
export const DAILY_SLOTS6 = ['07:00', '08:30', '12:30', '18:30', '19:30', '23:00'];
// 2026-11-05 사용자 "6편으로 줄이고 주제 태그" (스레드 노출 0 — 새 계정이 하루 12편): 11/6 묶음부터 일상 4편 07:00 · 08:30 · 12:30 · 19:30 (18:30 퇴근길·23:00 마무리 뺌)
export const DAILY_SLOTS4 = ['07:00', '08:30', '12:30', '19:30'];
// 2026-12-03 사용자 "21:30으로 옮겨줘" (12:30 조회 중앙값 26 — 가장 낮음): 12/4 묶음부터
export const DAILY_SLOTS5 = ['07:00', '08:30', '19:30', '21:30'];
export const dailySlots = (date) => (date === '2026-12-03' ? ['19:30'] : /* 2026-12-03 저녁부터 다시 시작 */ date >= '2026-12-04' ? DAILY_SLOTS5 : date >= '2026-11-06' ? DAILY_SLOTS4 : date >= '2026-11-05' ? DAILY_SLOTS6 : date === '2026-11-04' ? ['07:00', '12:30', '18:30', '19:30', '23:00'] : date >= '2026-11-04' ? DAILY_SLOTS : DAILY_SLOTS_OLD);
const MIN_CHARS = 30; // 2026-11-04 사용자 "이런식으로, 너무 짧게는 쓰지 말고" (daily.md ✍) — 그 전 같은 날 15자
const MAX_CHARS = 250;
const MAX_LINE = 26;
const MAX_EMOJI = 2; // 2026-11-02 사용자 "너무 쓰지 말고 1~2개만"
// 일상 글에 보험·광고 이야기를 넣지 않는다 (daily.md "지키는 것")
const OFF_TOPIC = /보험|실손|실비|보장|청구|상담|가입|설계사|블로그|링크|구매|할인|광고|협찬/;

// 2026-11-04 사용자 "너무 AI 같지 않냐?" — 매끈한 정리 말 (daily.md 🤖)
const TOPIC_FROM = '2026-11-06';
const AI_WORDS = /의외로|어느새|그제야|은근 힐링|소소한|하루 피로|하는 시간|사실상|왜 이제|이게 행복/;

// 12/10~12/21 글이 거의 다 이 장면들이었다 (daily.md 💬)
const STOCK_SCENE = /알람|이불|소파|배달|장보기|장 보|마트|카트|귤|라면|넷플릭스|충전기|와이퍼|히터|우산|주차장|날씨|빗소리|영하|[월화수목금토일]요일|불금|늦잠|메뉴/;

/** 스레드 주제 태그 (2026-11-05 사용자) — 묶음에 '태그:' 가 있으면 그것, 없으면 주제·시각으로. 넓은 말(사람들이 찾는 말)로 */
export function dailyTopicTag(it) {
  if (it['태그']) return it['태그'];
  if (/러닝|달리기|운동/.test(it['주제'] || '') || /러닝|달리기|뛰/.test(it.body || '')) return '러닝';
  if (['08:30', '12:30'].includes(it['시각'])) return '직장인';
  return '일상';
}

export function checkDaily(file) {
  const errors = [];
  const notes = [];
  const items = parseSet(fs.readFileSync(file, 'utf8'));
  const slots = dailySlots(path.basename(file).slice(0, 10));
  if (slots !== DAILY_SLOTS_OLD && items.length !== slots.length) errors.push(`${items.length}편 — 하루 ${slots.length}편(${slots.join('·')})입니다.`);
  if (!items.length) errors.push('글이 없습니다 (## 1 … 형식).');
  const times = new Set();
  // 지난 묶음 글과 너무 비슷하면 막는다 (같은 농담 반복 금지)
  const dir = path.dirname(file);
  const others = fs.readdirSync(dir).filter((x) => /^\d{4}-\d{2}-\d{2}\.md$/.test(x) && x !== path.basename(file))
    .flatMap((x) => parseSet(fs.readFileSync(path.join(dir, x), 'utf8')).map((it) => ({ f: x, body: it.body })));

  for (const it of items) {
    const tag = `[${it.no}]`;
    const err = (s) => errors.push(`${tag} ${s}`);
    const body = it.body || '';
    if (!slots.includes(it['시각'])) err(`시각 ${it['시각'] || '(없음)'} — ${slots.join('·')} 중 하나로.`);
    if (times.has(it['시각'])) err(`같은 시각(${it['시각']})에 두 편입니다.`);
    times.add(it['시각']);
    if (body.length < MIN_CHARS || body.length > MAX_CHARS) err(`${body.length}자 — ${MIN_CHARS}~${MAX_CHARS}자로.`);
    for (const line of body.split('\n')) if ([...line].length > MAX_LINE) err(`한 줄 ${[...line].length}자 (최대 ${MAX_LINE}): "${line}"`);
    const paras = body.split(/\n\s*\n/);
    for (const para of paras) {
      const n = para.split('\n').filter(Boolean).length;
      if (n > 4) err(`문단이 ${n}줄입니다 (최대 4).`);
    }
    const ai = path.basename(file).slice(0, 10) >= '2026-11-05' && body.match(AI_WORDS); // 이미 올린 11/4 앞 글은 그대로
    if (ai) err(`"${ai[0]}" — AI 티 나는 말입니다 (daily.md 🤖). 다른 말로.`);
    const emoji = (body.match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?)*/gu) || []).length; // 🏃‍♂️ 같은 이어 붙인 그림은 하나로
    if (emoji > MAX_EMOJI) err(`이모지 ${emoji}개 (최대 ${MAX_EMOJI}).`);
    if (/https?:\/\/|#[^\s#]+/.test(body)) err('링크·해시태그는 쓰지 않습니다.');
    const off = body.match(OFF_TOPIC);
    if (off) err(`일상 글에 "${off[0]}" — 보험·광고·블로그 이야기는 넣지 않습니다.`);
    for (const o of others) {
      const sim = similarity(body, o.body);
      if (sim >= 0.5) err(`${o.f} 의 글과 ${Math.round(sim * 100)}% 비슷합니다 — 다른 말로.`);
    }
    const g = guard(body, { kind: 'daily' });
    for (const e of g.errors) err(`안전장치: ${e}`);
  }
  // 하루 4편이 같은 모양이면 찍어 낸 글로 보인다 (daily.md 🤖) — 11/5 묶음부터
  if (slots !== DAILY_SLOTS_OLD && items.length && path.basename(file).slice(0, 10) >= '2026-11-05') {
    const bodies = items.map((it) => (it.body || '').trim());
    for (const [i, b] of bodies.entries()) if (b.split('\n').filter((l) => l.trim()).length < 2) errors.push(`[${i + 1}] 한 줄짜리 — 2~5줄로 (daily.md ✍, 사용자 "너무 짧게는 쓰지 말고").`);
    const three = bodies.filter((b) => b.split(/\n\s*\n/).length >= 3).length;
    if (three > 1) errors.push(`3문단 글이 ${three}편 — 하루 1편까지 (daily.md 🤖).`);
    const emo = /\p{Extended_Pictographic}/u;
    const withEmoji = bodies.filter((b) => emo.test(b)).length;
    if (withEmoji > 2) errors.push(`이모지 쓴 글이 ${withEmoji}편 — 하루 1~2편만 (daily.md 🤖).`);
  }
  // 🔀 2026-11-04 사용자 "매번 같은 주제로 쓰지 말고 다른 주제로도" — 11/6 묶음부터 글마다 '주제:' (daily.md 🔀)
  const day = path.basename(file).slice(0, 10);
  if (day >= TOPIC_FROM) {
    const back = (d, n) => new Date(Date.parse(d) - n * 86400000).toISOString().slice(0, 10);
    const recent = fs.readdirSync(dir).filter((x) => /^\d{4}-\d{2}-\d{2}\.md$/.test(x) && x.slice(0, 10) < day && x.slice(0, 10) >= back(day, 7))
      .flatMap((x) => parseSet(fs.readFileSync(path.join(dir, x), 'utf8')).map((it) => ({ f: x.slice(0, 10), t: (it['주제'] || '').trim() })));
    const seen = new Set();
    let runs = recent.filter((r) => /러닝|달리기/.test(r.t) && r.f >= back(day, 6)).length;
    for (const it of items) {
      const t = (it['주제'] || '').trim();
      if (!t) { errors.push(`[${it.no}] '주제:' 줄이 없습니다 — 시각 아래에 한 낱말로 (daily.md 🔀).`); continue; }
      if (seen.has(t)) errors.push(`[${it.no}] 주제 "${t}" 가 오늘 두 번입니다.`);
      seen.add(t);
      const hit = !/러닝|달리기/.test(t) && recent.find((r) => r.t === t); // 러닝은 아래 주 2편 규칙으로만
      if (hit) errors.push(`[${it.no}] 주제 "${t}" — ${hit.f} 에 썼습니다. 7일 안에는 다른 주제로 (daily.md 🔀).`);
      if (/러닝|달리기/.test(t) && ++runs > 2) errors.push(`[${it.no}] 러닝 글이 7일 안에 ${runs}편 — 주 2편까지 (daily.md 🔀).`);
    }
  }
  // 2026-12-02 사용자 "말투가 너무 AI 같아" — 응원 공식 금지, 같은 끝맺음 2편까지, 질문 2편 이상 (daily.md 🔥)
  if (day >= '2026-12-03') {
    const ends = {};
    for (const it of items) {
      const b = (it.body || '').trim();
      const m = b.match(/다들\s*(힘내|수고|고생)|오늘도\s*다들|힘내자|수고했다/);
      if (m) errors.push(`[${it.no}] "${m[0]}" — 응원 공식 문구는 쓰지 않습니다 (daily.md 🔥).`);
      const e = /[ㅋㅎ]+$/.test(b) ? 'ㅋㅋ' : /(\.\.|…)$/.test(b) ? '..' : /\?$/.test(b) ? '?' : '';
      if (e) ends[e] = (ends[e] || 0) + 1;
      if (!it['태그']) errors.push(`[${it.no}] '태그:' 줄이 없습니다 (직장인·일상·겨울처럼 넓은 말).`);
    }
    for (const [e, n] of Object.entries(ends)) if (n > 2) errors.push(`"${e}" 로 끝나는 글이 ${n}편 — 2편까지.`);
    if (day < '2026-12-10' && items.length >= 4 && items.filter((it) => /\?/.test(it.body || '')).length < 2) errors.push('질문이 든 글이 2편보다 적습니다.');
  }
  // 2026-12-09 사용자 "너무 AI 같아 — 스레드는 내가 경험한 것처럼 써도 돼" — 경험담 3편 이상, 고르기·목록 틀 합쳐 1편, '다들 ~?' 끝 1편 (daily.md 🙋)
  if (day >= '2026-12-10') {
    const bodies = items.map((it) => (it.body || '').trim());
    const mine = bodies.filter((b) => /(^|[\s(])(나|내가|내|나도|나는|난|우리|와이프)(?=[\s는도랑의를한만]|$)/m.test(b)).length;
    if (day < '2026-12-22' && items.length >= 4 && mine < 3) errors.push(`경험담(나·내·우리·와이프가 든 글)이 ${mine}편 — 3편 이상 (daily.md 🙋).`);
    const frame = bodies.filter((b) => /\bvs\b|[가-힣]+\s?파\s*$|어느\s*쪽|^\s*1\.\s/m.test(b)).length;
    if (frame > 1) errors.push(`고르기(vs·~파·어느 쪽)·목록(1. 2. 3.) 틀이 ${frame}편 — 둘 합쳐 하루 1편 (daily.md 🙋).`);
    const dadeul = bodies.filter((b) => /다들[^\n]*\?\s*$/.test(b)).length;
    if (dadeul > 1) errors.push(`'다들 ~?' 로 끝나는 글이 ${dadeul}편 — 하루 1편 (daily.md 🙋).`);
    for (const [i, b] of bodies.entries()) {
      const m = b.match(/([가-힣]+)면\s[^\n]*\n[^\n]*안\s?\1면|([가-힣]+)도 아깝고/);
      if (m) errors.push(`[${items[i].no}] 대구 "${m[0].replace(/\n/g, ' / ')}" — 한쪽 이야기만 (daily.md 🙋).`);
    }
  }
  // 2026-12-21 사용자 "너무 형식적이고 인간미가 없다, 공감할 내용이 아니다" — 속마음 먼저, 생활 장면 글은 하루 1편 (daily.md 💬)
  if (day >= '2026-12-22') {
    const moods = new Set();
    for (const it of items) {
      const m = (it['마음'] || '').trim();
      if (!m) errors.push(`[${it.no}] '마음:' 줄이 없습니다 — 서운함·걱정·부러움처럼 한 낱말 (daily.md 💬).`);
      else if (moods.has(m)) errors.push(`[${it.no}] 마음 "${m}" 이 오늘 두 번입니다 (daily.md 💬).`);
      moods.add(m);
    }
    const stock = items.filter((it) => STOCK_SCENE.test(`${it['주제'] || ''}\n${it.body || ''}`));
    if (stock.length > 1) errors.push(`생활 장면 글이 ${stock.length}편(${stock.map((it) => `[${it.no}]`).join('')}) — 하루 1편까지 (daily.md 💬).`);
  }
  // 2026-12-26 사용자 "사람들이 글 쓰는 방식을 보고 비슷하게, 너무 AI 같아 정감이 안 간다" — 읽는 사람에게 말을 거는 글이 하루 2편 이상 (daily.md 🗣)
  if (day >= '2026-12-27' && items.length >= 4) {
    const talk = items.filter((it) => /\?|알려\s?줘|말해\s?줘|해\s?봐/.test(it.body || '')).length;
    if (talk < 2) errors.push(`말 거는 글(물어보기·알려줘)이 ${talk}편 — 하루 2편 이상 (daily.md 🗣).`);
  }
  return { errors, notes, items };
}

const file = process.argv[2];
if (file && isMain(import.meta.url)) {
  const { errors, notes, items } = checkDaily(file);
  console.log(`스레드 일상 묶음: ${path.basename(file)} — ${items.length}편`);
  for (const n of notes) console.log(`  참고 ${n}`);
  for (const e of errors) console.log(`  ✗ ${e}`);
  console.log(errors.length ? `불통과 (${errors.length})` : '통과');
  process.exit(errors.length ? 1 : 0);
}
