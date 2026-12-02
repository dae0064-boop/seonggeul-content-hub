/**
 * 티스토리 정보 카드 — '정리 노트' (2026-12-02 사용자 "티스토리 카드도 다른 걸로").
 * 네이버 성글벙글(진초록 + 캐릭터)·연예(어두운 방송 노트)·철거(공사 띠 작업지시서)와 겹치지 않게:
 * 줄 공책(펀치 구멍 · 빨간 여백선 · 파란 줄) + 남색·코발트 글씨 + 코랄 형광펜.
 *
 *   tistoryCardHtml(S, c) — checkCard 가 받는 7가지 모두: lead | steps | check | compare | number | quiz | selfcheck
 *   c.sub(제목 아래 한 줄)·c.memo(아래 메모)·c.hl(칠할 줄 번호)·c.ask(질문 한 줄)는 있으면 쓴다.
 */
import fs from 'node:fs';

const font = (rel, fam, fmt) => {
  try { return `@font-face{font-family:"${fam}";src:url(data:font/${fmt};base64,${fs.readFileSync(new URL(rel, import.meta.url)).toString('base64')}) format("${fmt === 'otf' ? 'opentype' : 'truetype'}")}`; }
  catch { return ''; }
};
let faces;
const fontFaces = () => (faces ??= [
  font('./fonts/GothicA1-ExtraBold.ttf', 'HAN', 'ttf'),
  font('./fonts/Poppins-SemiBold.ttf', 'POP', 'ttf'),
  font('../threads/fonts/Pretendard-Bold.otf', 'PTD', 'otf'),
  font('../threads/fonts/Pretendard-SemiBold.otf', 'PTS', 'otf'),
].join(''));

export const NOTE = {
  paper: '#FBFAF6', rule: '#DCE5F3', margin: '#F08C8C', ink: '#1B2A4A', ink2: '#3C4A66', mu: '#7D879A',
  blue: '#2F5BD3', sky: '#E8EEFB', coral: '#F0644A', hl: 'rgba(255,176,150,.55)', hole: '#E9E5DC',
};
const N = NOTE;
export const TISTORY_TYPES = ['lead', 'steps', 'check', 'compare', 'number', 'quiz', 'selfcheck'];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const TAGS = { lead: '오늘의 질문', steps: '순서 정리', check: '확인 정리', compare: '차이 정리', number: '숫자 정리', quiz: 'O·X 정리', selfcheck: '내 상황 점검' };

/** 마지막 낱말에 코발트 밑줄 — 끝 낱말이 한 글자면 두 낱말 */
function headOf(title) {
  const w = String(title || '').split(' ');
  if (w.length < 2) return `<u>${esc(title)}</u>`;
  const cut = w.length > 2 && w.at(-1).length < 2 ? 2 : 1;
  return `${esc(w.slice(0, -cut).join(' '))} <u>${esc(w.slice(-cut).join(' '))}</u>`;
}

function base(S, c, inner, extraCss = '', { title = true } = {}) {
  const k = S / 1024;
  const L = 150 * k; // 여백선 x
  const brand = esc(c.brand && c.brand !== '성글벙글' ? c.brand : '성글벙글');
  const sub = c.sub || (c.ask && c.type !== 'lead' ? `Q. ${c.ask}` : '');
  return `<!doctype html><meta charset="utf-8"><style>${fontFaces()}
    *{margin:0;box-sizing:border-box}
    body{width:${S}px;height:${S}px;position:relative;overflow:hidden;font-family:"PTD",sans-serif;color:${N.ink};
      background:${N.paper};background-image:linear-gradient(transparent ${62 * k}px,${N.rule} ${62 * k}px,${N.rule} ${64 * k}px);background-size:100% ${64 * k}px}
    .mg{position:absolute;top:0;bottom:0;left:${L}px;width:${3 * k}px;background:${N.margin}}
    .holes{position:absolute;left:${44 * k}px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:space-around;padding:${120 * k}px 0}
    .holes i{width:${44 * k}px;height:${44 * k}px;border-radius:50%;background:${N.hole};box-shadow:inset 0 ${4 * k}px ${6 * k}px rgba(0,0,0,.12)}
    .wrap{position:absolute;left:${L + 46 * k}px;right:${64 * k}px;top:${70 * k}px;bottom:${70 * k}px;display:flex;flex-direction:column}
    .top{display:flex;justify-content:space-between;align-items:center;white-space:nowrap;font-size:${26 * k}px}
    .tag{color:${N.blue};border:${3 * k}px solid ${N.blue};border-radius:${30 * k}px;padding:${4 * k}px ${18 * k}px;font-family:"PTS"}
    .bn{color:${N.mu};font-family:"PTS"}
    .h{margin-top:${34 * k}px;font-family:"HAN";font-size:${80 * k}px;line-height:1.2;white-space:nowrap;overflow:hidden;letter-spacing:-.02em}
    .h u{text-decoration:none;color:${N.blue};box-shadow:inset 0 -${16 * k}px 0 ${N.sky}}
    .sub{margin-top:${14 * k}px;font-family:"PTS";font-size:${32 * k}px;color:${N.ink2};white-space:nowrap;overflow:hidden}
    .body{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center}
    .memo{align-self:flex-start;max-width:100%;font-family:"PTS";font-size:${28 * k}px;color:${N.ink2};background:#FFF3B8;padding:${10 * k}px ${20 * k}px;transform:rotate(-1.2deg);box-shadow:0 ${4 * k}px ${8 * k}px rgba(0,0,0,.08);white-space:nowrap;overflow:hidden}
    .ft{margin-top:${20 * k}px;text-align:right;font-family:"PTS";font-size:${24 * k}px;color:${N.mu}}
    .fit{white-space:nowrap;overflow:hidden}
    .hlr{background:linear-gradient(transparent 30%,${N.hl} 30%,${N.hl} 88%,transparent 88%)}
    ${extraCss}
  </style><body>
    <div class="mg"></div><div class="holes"><i></i><i></i><i></i></div>
    <div class="wrap">
      <div class="top"><span class="tag">${esc(TAGS[c.type] || '정리 노트')}</span><span class="bn">${brand} 정리 노트</span></div>
      ${title ? `<div class="h fit">${headOf(c.title)}</div>${sub ? `<div class="sub fit">${esc(sub)}</div>` : ''}` : ''}
      <div class="body">${inner}</div>
      ${c.memo ? `<div class="memo">✎ ${esc(c.memo)}</div>` : ''}
      <div class="ft">${brand} · 오늘의 정리</div>
    </div>
  </body>`;
}

const hlAt = (c, n) => (Number.isInteger(c.hl) ? c.hl : -1);

/** mark(i) = 줄 앞 표시 html. after = 목록 아래 덧붙일 html, css = 덧붙일 css */
function listHtml(S, c, mark, after = '', css = '') {
  const k = S / 1024; const n = c.items.length; const hl = hlAt(c, n);
  const h = (n <= 3 ? 112 : n === 4 ? 96 : 82) * k; const fz = (n <= 3 ? 46 : n === 4 ? 42 : 37) * k;
  const inner = `<div class="ls">${c.items.map((t, i) => `<div class="rw">${mark(i)}<span class="tx fit"><span class="${i === hl ? 'hlr' : ''}">${esc(t)}</span></span></div>`).join('')}</div>${after}`;
  return base(S, c, inner, `${css}
    .ls{display:flex;flex-direction:column}
    .rw{height:${h}px;display:flex;align-items:center;gap:${26 * k}px;border-bottom:${2 * k}px dashed ${N.rule}}
    .rw:last-child{border-bottom:0}
    .mk{flex:none;width:${60 * k}px;height:${60 * k}px;display:flex;align-items:center;justify-content:center;font-family:"POP";font-size:${30 * k}px}
    .mk.num{border-radius:50%;background:${N.blue};color:#fff}
    .mk.box{border:${4 * k}px solid ${N.blue};border-radius:${10 * k}px;color:${N.blue};font-family:"HAN";font-size:${40 * k}px}
    .mk.empty{border:${4 * k}px solid ${N.ink2};border-radius:${10 * k}px}
    .tx{flex:1;min-width:0;font-size:${fz}px}`);
}
const stepsHtml = (S, c) => listHtml(S, c, (i) => `<span class="mk num">${i + 1}</span>`);
const checkHtml = (S, c) => listHtml(S, c, () => '<span class="mk box">✓</span>');

function selfHtml(S, c) {
  const k = S / 1024;
  const res = `<div class="res"><b>하나라도 해당되면</b><span class="fit">${esc(c.result)}</span></div>`;
  return listHtml(S, c, () => '<span class="mk empty"></span>', res, `
    .res{margin-top:${18 * k}px;border:${4 * k}px solid ${N.coral};border-radius:${16 * k}px;padding:${16 * k}px ${26 * k}px;font-size:${32 * k}px;color:${N.ink2};display:flex;flex-direction:column;background:#fff}
    .res b{font-family:"HAN";font-weight:normal;font-size:${40 * k}px;color:${N.coral};margin-bottom:${4 * k}px}`);
}

function compareHtml(S, c) {
  const k = S / 1024;
  let rows = c.items.map((r) => [String(r[0]), String(r[1])]);
  let heads = Array.isArray(c.heads) && c.heads.length === 2 ? c.heads : null;
  if (!heads && rows.length >= 3) { heads = rows[0]; rows = rows.slice(1); }
  heads ||= ['이럴 땐 괜찮아요', '이럴 땐 피해요'];
  const n = rows.length; const h = (n <= 2 ? 118 : n === 3 ? 98 : 84) * k; const fz = (n <= 2 ? 40 : 36) * k;
  const inner = `<table><tr><th class="fit">${esc(heads[0])}</th><th class="b fit">${esc(heads[1])}</th></tr>
    ${rows.map(([a, b]) => `<tr><td class="fit">${esc(a)}</td><td class="fit">${esc(b)}</td></tr>`).join('')}</table>`;
  return base(S, c, inner, `
    table{width:100%;border-collapse:collapse;table-layout:fixed;background:#fff;border:${3 * k}px solid ${N.ink}}
    th{background:${N.ink};color:#fff;font-family:"HAN";font-weight:normal;font-size:${40 * k}px;padding:${18 * k}px ${12 * k}px}
    th.b{background:${N.blue}}
    td{height:${h}px;text-align:center;font-size:${fz}px;padding:0 ${14 * k}px;border-top:${2 * k}px dashed ${N.rule}}
    td+td,th+th{border-left:${3 * k}px solid ${N.ink}}`);
}

function numberHtml(S, c) {
  const k = S / 1024; const n = c.items.length;
  const h = (n === 2 ? 170 : 132) * k;
  const cols = [N.blue, N.coral, N.ink];
  const inner = `<div class="ls">${c.items.map((r, i) => `<div class="rw"><span class="n fit" style="color:${cols[i]}">${esc(r[0])}</span><span class="d"><small class="fit">${esc(r[1])}</small><b class="fit">${esc(r[2])}</b></span></div>`).join('')}</div>`;
  return base(S, c, inner, `
    .ls{display:flex;flex-direction:column}
    .rw{height:${h}px;display:flex;align-items:center;gap:${30 * k}px;border-bottom:${3 * k}px solid ${N.ink}}
    .rw:first-child{border-top:${3 * k}px solid ${N.ink}}
    .n{flex:none;width:${330 * k}px;font-family:"HAN";font-size:${(n === 2 ? 96 : 80) * k}px}
    .d{flex:1;min-width:0;display:flex;flex-direction:column}
    .d small{font-family:"PTS";font-size:${28 * k}px;color:${N.mu}}
    .d b{font-weight:normal;font-family:"PTD";font-size:${40 * k}px;margin-top:${4 * k}px}`);
}

function quizHtml(S, c) {
  const k = S / 1024;
  const inner = `<div class="ls">${c.items.map((t, i) => `<div class="rw"><span class="q">Q${i + 1}</span><span class="tx fit">${esc(t)}</span><span class="ox"><i>O</i><i>X</i></span></div>`).join('')}</div>
    <div class="ans">정답은 <b>${esc(c.where || '아래 본문')}</b>에서 확인해요</div>`;
  return base(S, c, inner, `
    .ls{display:flex;flex-direction:column}
    .rw{height:${120 * k}px;display:flex;align-items:center;gap:${22 * k}px;border-bottom:${2 * k}px dashed ${N.rule}}
    .q{flex:none;font-family:"POP";font-size:${32 * k}px;color:${N.blue};width:${62 * k}px}
    .tx{flex:1;min-width:0;font-size:${38 * k}px}
    .ox{flex:none;display:flex;gap:${12 * k}px}
    .ox i{font-style:normal;width:${70 * k}px;height:${70 * k}px;border-radius:50%;border:${4 * k}px dashed ${N.mu};display:flex;align-items:center;justify-content:center;font-family:"HAN";font-size:${40 * k}px;color:${N.mu}}
    .ans{margin-top:${26 * k}px;font-size:${32 * k}px;color:${N.ink2}}
    .ans b{font-weight:normal;color:${N.coral};box-shadow:inset 0 -${12 * k}px 0 ${N.hl}}`);
}

function leadHtml(S, c) {
  const k = S / 1024;
  const lines = String(c.title || '').split('\n');
  const inner = `<div class="kw fit">${esc(c.keyword)}</div>${lines.map((l) => `<div class="ln fit">${esc(l)}</div>`).join('')}
    <div class="ask fit">Q. ${esc(c.ask)}</div>`;
  return base(S, c, inner, `
    .kw{font-family:"HAN";font-size:${120 * k}px;color:${N.blue};line-height:1.15}
    .kw{box-shadow:inset 0 -${26 * k}px 0 ${N.sky};align-self:flex-start;max-width:100%}
    .ln{font-family:"HAN";font-size:${120 * k}px;line-height:1.15}
    .ask{margin-top:${36 * k}px;font-family:"PTS";font-size:${38 * k}px;color:${N.coral}}`, { title: false });
}

export function tistoryCardHtml(S, c) {
  switch (c.type) {
    case 'lead': return leadHtml(S, c);
    case 'steps': return stepsHtml(S, c);
    case 'check': return checkHtml(S, c);
    case 'selfcheck': return selfHtml(S, c);
    case 'compare': return compareHtml(S, c);
    case 'number': return numberHtml(S, c);
    case 'quiz': return quizHtml(S, c);
    default: throw new Error(`티스토리 카드는 ${TISTORY_TYPES.join('/')} 만 그린다 (지금 ${c.type})`);
  }
}

/** 칸을 넘는 글자는 넘지 않을 때까지 줄인다 — setContent 뒤 page.evaluate(FIT_SCRIPT) */
export const FIT_SCRIPT = () => {
  for (const el of document.querySelectorAll('.fit, .memo')) {
    let fs = parseFloat(getComputedStyle(el).fontSize); let guard = 50;
    while (el.scrollWidth > el.clientWidth + 1 && fs > 12 && guard--) { fs *= 0.95; el.style.fontSize = fs + 'px'; }
  }
};
