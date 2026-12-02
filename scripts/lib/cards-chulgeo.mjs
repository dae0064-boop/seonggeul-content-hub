/**
 * 철거 블로그(다와이철거) 정보 카드 — '현장 작업지시서' (2026-12-02 사용자 "철거 블로그 카드도 다른 걸로").
 * 성글벙글(진초록 + 캐릭터)·연예(어두운 방송 노트)와 겹치지 않게: 밝은 콘크리트 모눈 종이 + 노랑·검정 공사 띠 + 작업지시서 칸.
 *
 *   chulgeoCardHtml(S, c) — c.type: steps | check | compare (그 밖의 type 은 overlay.mjs 기본 카드)
 *     steps   : STEP 01·02 … 검정 번호 칸이 붙은 작업 순서
 *     check   : 확인란(네모 칸 + 주황 체크)이 붙은 점검표
 *     compare : 두 장의 작업 칸(왼쪽 검정 머리 · 오른쪽 주황 머리). heads 가 없으면 items 첫 줄이 머리줄
 */
import fs from 'node:fs';

const font = (rel, fam, fmt) => {
  try { return `@font-face{font-family:"${fam}";src:url(data:font/${fmt};base64,${fs.readFileSync(new URL(rel, import.meta.url)).toString('base64')}) format("${fmt === 'otf' ? 'opentype' : 'truetype'}")}`; }
  catch { return ''; }
};
let faces;
const fontFaces = () => (faces ??= [
  // 블랙한산스는 받침 ㅊ 이 ㅎ 처럼 보여(몇→몋) 큰 글씨도 고딕 A1 ExtraBold
  font('./fonts/GothicA1-ExtraBold.ttf', 'HAN', 'ttf'),
  font('./fonts/Poppins-SemiBold.ttf', 'POP', 'ttf'),
  font('../threads/fonts/Pretendard-Bold.otf', 'PTD', 'otf'),
  font('../threads/fonts/Pretendard-SemiBold.otf', 'PTS', 'otf'),
].join(''));

export const SITE = {
  paper: '#EFEDE8', grid: 'rgba(60,60,60,.06)', sheet: '#FFFFFF', ink: '#1E1E1E', ink2: '#3A3A3A', mu: '#7A766E',
  yel: '#FFC400', yel2: '#FFE27A', org: '#F26A1B', line: '#D9D5CC',
};
const P = SITE;
export const CHULGEO_TYPES = ['steps', 'check', 'compare'];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const DOC = { steps: '작업 순서', check: '현장 점검표', compare: '작업 비교' };

function base(S, c, inner, extraCss = '') {
  const k = S / 1024;
  const brand = esc(c.brand || '다와이철거');
  return `<!doctype html><meta charset="utf-8"><style>${fontFaces()}
    *{margin:0;box-sizing:border-box}
    body{width:${S}px;height:${S}px;position:relative;overflow:hidden;font-family:"PTD",sans-serif;color:${P.ink};
      background:${P.paper};background-image:linear-gradient(${P.grid} ${2 * k}px,transparent ${2 * k}px),linear-gradient(90deg,${P.grid} ${2 * k}px,transparent ${2 * k}px);background-size:${48 * k}px ${48 * k}px}
    .hz{position:absolute;left:0;right:0;background:repeating-linear-gradient(-45deg,${P.yel} 0 ${34 * k}px,${P.ink} ${34 * k}px ${68 * k}px)}
    .hz.t{top:0;height:${46 * k}px}.hz.b{bottom:0;height:${22 * k}px}
    .hd{position:absolute;left:${60 * k}px;right:${60 * k}px;top:${84 * k}px;display:flex;align-items:center;justify-content:space-between;white-space:nowrap}
    .doc{display:flex;align-items:stretch;border:${3 * k}px solid ${P.ink};font-size:${26 * k}px}
    .doc b{background:${P.ink};color:${P.yel};padding:${8 * k}px ${16 * k}px;font-weight:normal;font-family:"PTD"}
    .doc span{padding:${8 * k}px ${16 * k}px;font-family:"POP";letter-spacing:.08em;color:${P.ink2}}
    .br{font-family:"HAN";font-size:${30 * k}px;color:${P.ink}}.br i{font-style:normal;color:${P.org}}
    .h{position:absolute;left:${60 * k}px;right:${60 * k}px;top:${168 * k}px;font-family:"HAN";font-size:${86 * k}px;line-height:1.15;white-space:nowrap;overflow:hidden;letter-spacing:-.02em}
    .h span{background:linear-gradient(transparent 58%,${P.yel} 58%,${P.yel} 92%,transparent 92%);padding:0 ${6 * k}px}
    .body{position:absolute;left:${60 * k}px;right:${60 * k}px;top:${310 * k}px;bottom:${120 * k}px;display:flex;flex-direction:column;justify-content:center}
    .ft{position:absolute;left:${60 * k}px;right:${60 * k}px;bottom:${48 * k}px;display:flex;justify-content:space-between;font-family:"PTS";font-size:${24 * k}px;color:${P.mu};white-space:nowrap}
    .fit{white-space:nowrap;overflow:hidden}
    ${extraCss}
  </style><body>
    <div class="hz t"></div><div class="hz b"></div>
    <div class="hd"><div class="doc"><b>${esc(DOC[c.type] || '작업지시서')}</b><span>WORK ORDER</span></div><div class="br"><i>■</i> ${brand}</div></div>
    <div class="h fit"><span>${esc(c.title)}</span></div>
    <div class="body">${inner}</div>
    <div class="ft"><span>▶ 자세한 내용은 본문에서</span><span>현장 메모 · ${brand}</span></div>
  </body>`;
}

function stepsHtml(S, c) {
  const k = S / 1024; const n = c.items.length;
  const h = (n <= 3 ? 130 : n === 4 ? 108 : 90) * k; const fz = (n <= 3 ? 46 : n === 4 ? 42 : 36) * k;
  const inner = `<div class="ls">${c.items.map((t, i) => `<div class="rw"><span class="no"><small>STEP</small>${String(i + 1).padStart(2, '0')}</span><span class="tx fit">${esc(t)}</span></div>`).join('')}</div>`;
  return base(S, c, inner, `
    .ls{display:flex;flex-direction:column;gap:${18 * k}px}
    .rw{height:${h}px;display:flex;align-items:stretch;background:${P.sheet};border:${3 * k}px solid ${P.ink};box-shadow:${8 * k}px ${8 * k}px 0 rgba(30,30,30,.12)}
    .no{flex:none;width:${150 * k}px;background:${P.ink};color:${P.yel};font-family:"POP";font-size:${44 * k}px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1}
    .no small{font-size:${18 * k}px;letter-spacing:.16em;color:#BDB8AE;margin-bottom:${6 * k}px}
    .rw:last-child .no{background:${P.org};color:#fff}.rw:last-child .no small{color:#FFE0CC}
    .tx{flex:1;min-width:0;display:flex;align-items:center;padding:0 ${32 * k}px;font-size:${fz}px}`);
}

function checkHtml(S, c) {
  const k = S / 1024; const n = c.items.length;
  const h = (n <= 3 ? 116 : n === 4 ? 98 : 82) * k; const fz = (n <= 3 ? 44 : n === 4 ? 40 : 35) * k;
  const inner = `<div class="sh"><div class="th"><span>점검 항목</span><span>확인</span></div>
    ${c.items.map((t, i) => `<div class="rw"><span class="nn">${i + 1}</span><span class="tx fit">${esc(t)}</span><span class="bx">✓</span></div>`).join('')}</div>`;
  return base(S, c, inner, `
    .sh{background:${P.sheet};border:${3 * k}px solid ${P.ink};box-shadow:${8 * k}px ${8 * k}px 0 rgba(30,30,30,.12)}
    .th{display:flex;justify-content:space-between;background:${P.yel};border-bottom:${3 * k}px solid ${P.ink};padding:${12 * k}px ${30 * k}px;font-size:${26 * k}px}
    .rw{height:${h}px;display:flex;align-items:center;gap:${24 * k}px;padding:0 ${30 * k}px;border-bottom:${2 * k}px dashed ${P.line}}
    .rw:last-child{border-bottom:0}
    .nn{flex:none;font-family:"POP";font-size:${30 * k}px;color:${P.mu};width:${36 * k}px}
    .tx{flex:1;min-width:0;font-size:${fz}px}
    .bx{flex:none;width:${62 * k}px;height:${62 * k}px;border:${4 * k}px solid ${P.ink};color:${P.org};font-family:"HAN";font-size:${50 * k}px;line-height:${54 * k}px;text-align:center}`);
}

function compareHtml(S, c) {
  const k = S / 1024;
  let rows = c.items.map((r) => [String(r[0]), String(r[1])]);
  let heads = Array.isArray(c.heads) && c.heads.length === 2 ? c.heads : null;
  if (!heads && rows.length >= 3) { heads = rows[0]; rows = rows.slice(1); }
  heads ||= ['A 작업', 'B 작업'];
  const n = rows.length; const h = (n <= 2 ? 128 : n === 3 ? 104 : 86) * k; const fz = (n <= 2 ? 42 : 37) * k;
  const col = (cls, head, list) => `<div class="cl ${cls}"><div class="ch fit">${esc(head)}</div>${list.map((t) => `<div class="cc fit">${esc(t)}</div>`).join('')}</div>`;
  const inner = `<div class="g">${col('a', heads[0], rows.map((r) => r[0]))}${col('b', heads[1], rows.map((r) => r[1]))}</div>`;
  return base(S, c, inner, `
    .g{display:grid;grid-template-columns:1fr 1fr;gap:${26 * k}px}
    .cl{background:${P.sheet};border:${3 * k}px solid ${P.ink};box-shadow:${8 * k}px ${8 * k}px 0 rgba(30,30,30,.12);min-width:0}
    .ch{font-family:"HAN";font-size:${44 * k}px;text-align:center;padding:${18 * k}px ${12 * k}px;border-bottom:${3 * k}px solid ${P.ink}}
    .a .ch{background:${P.ink};color:${P.yel}}.b .ch{background:${P.org};color:#fff}
    .cc{height:${h}px;line-height:${h}px;text-align:center;font-size:${fz}px;padding:0 ${14 * k}px;border-bottom:${2 * k}px dashed ${P.line}}
    .cc:last-child{border-bottom:0}`);
}

export function chulgeoCardHtml(S, c) {
  if (c.type === 'steps') return stepsHtml(S, c);
  if (c.type === 'check') return checkHtml(S, c);
  if (c.type === 'compare') return compareHtml(S, c);
  throw new Error(`철거 카드는 ${CHULGEO_TYPES.join('/')} 만 그린다 (지금 ${c.type})`);
}

/** 칸을 넘는 글자는 넘지 않을 때까지 줄인다 — setContent 뒤 page.evaluate(FIT_SCRIPT) */
export const FIT_SCRIPT = () => {
  for (const el of document.querySelectorAll('.fit')) {
    let fs = parseFloat(getComputedStyle(el).fontSize); let guard = 50;
    while (el.scrollWidth > el.clientWidth + 1 && fs > 12 && guard--) { fs *= 0.95; el.style.fontSize = fs + 'px'; }
  }
};
