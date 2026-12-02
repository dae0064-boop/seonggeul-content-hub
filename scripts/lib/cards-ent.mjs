/**
 * 연예 블로그 정보 카드 — '방송 노트' (2026-12-02 사용자 "연예 블로그 카드그림 다른걸로 — 친근한 설계사·철거·연예가 모두 비슷한 카드뉴스 느낌").
 * 성글벙글(진초록 + 캐릭터)·철거(밝은 채팅 말풍선)와 겹치지 않게: 어두운 화면 + 필름 구멍 띠 + ON AIR 표 + 명조 제목.
 *
 *   entCardHtml(S, c) — c.type: steps | check | compare | number (그 밖의 type 은 overlay.mjs 기본 카드)
 *     steps   : 장면 순서 (S#1, S#2 … 세로 타임라인)
 *     check   : 방송 정보 (▶ 재생 표시가 붙은 띠)
 *     compare : 왼쪽 VS 오른쪽. card.heads 가 없으면 items 첫 줄을 머리줄로 그린다 (["시즌1","시즌2"])
 *     number  : 큰 숫자 칸 2~3개 가로
 *   c.label 이 있으면 위 오른쪽 작은 글씨, 없으면 type 마다 정한 말.
 */
import fs from 'node:fs';

const font = (rel, fam, fmt) => {
  try { return `@font-face{font-family:"${fam}";src:url(data:font/${fmt};base64,${fs.readFileSync(new URL(rel, import.meta.url)).toString('base64')}) format("${fmt === 'otf' ? 'opentype' : 'truetype'}")}`; }
  catch { return ''; }
};
let faces;
const fontFaces = () => (faces ??= [
  font('./fonts/NotoSerifKR-Black.ttf', 'SER', 'ttf'),
  font('./fonts/GothicA1-ExtraBold.ttf', 'HAN', 'ttf'),
  font('./fonts/Poppins-SemiBold.ttf', 'POP', 'ttf'),
  font('../threads/fonts/Pretendard-Bold.otf', 'PTD', 'otf'),
  font('../threads/fonts/Pretendard-SemiBold.otf', 'PTS', 'otf'),
].join(''));

export const ENT = {
  bg: '#0E0D12', bg2: '#1D1A26', panel: '#1A1822', panel2: '#232030', line: '#34303F',
  hole: '#2A2733', red: '#FF3B5C', pink: '#FF7A9C', gold: '#F5C451', gold2: '#FFE29A',
  ink: '#F6F2EA', mu: '#9C96A8', mu2: '#6E687A',
};
const E = ENT;
export const ENT_TYPES = ['steps', 'check', 'compare', 'number'];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const TAGS = { steps: 'EPISODE NOTE', check: 'BROADCAST INFO', compare: 'VERSUS', number: 'BY THE NUMBERS' };
const LABELS = { steps: '장면 순서대로', check: '방송 정보 한 장', compare: '나란히 놓고 보기', number: '숫자로 보는 화제' };

/** 마지막 낱말에 금색 — 끝 낱말이 한 글자면 두 낱말 */
function headOf(title) {
  const w = String(title || '').split(' ');
  if (w.length < 2) return `<b>${esc(title)}</b>`;
  const cut = w.length > 2 && w.at(-1).length < 2 ? 2 : 1;
  return `${esc(w.slice(0, -cut).join(' '))} <b>${esc(w.slice(-cut).join(' '))}</b>`;
}

function strip(k, n = 16) {
  return `<div class="holes">${Array.from({ length: n }, () => '<i></i>').join('')}</div>`;
}

function base(S, c, inner, extraCss = '') {
  const k = S / 1024;
  return `<!doctype html><meta charset="utf-8"><style>${fontFaces()}
    *{margin:0;box-sizing:border-box}
    body{width:${S}px;height:${S}px;position:relative;overflow:hidden;background:${E.bg};font-family:"PTD",sans-serif;color:${E.ink}}
    .c{position:absolute;inset:0;background:radial-gradient(110% 80% at 50% 0%,${E.bg2} 0%,${E.bg} 70%)}
    .c:before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(255,255,255,.018) 0 ${2 * k}px,transparent ${2 * k}px ${5 * k}px)}
    .holes{position:absolute;left:${20 * k}px;right:${20 * k}px;height:${34 * k}px;display:flex;justify-content:space-between;align-items:center}
    .holes i{width:${36 * k}px;height:${22 * k}px;border-radius:${5 * k}px;background:${E.hole}}
    .ht{top:${14 * k}px}.hb{bottom:${14 * k}px}
    .frame{position:absolute;left:${20 * k}px;right:${20 * k}px;top:${58 * k}px;bottom:${58 * k}px;border-top:${2 * k}px solid ${E.line};border-bottom:${2 * k}px solid ${E.line}}
    .bar{position:absolute;left:${64 * k}px;right:${64 * k}px;top:${96 * k}px;display:flex;align-items:center;justify-content:space-between;white-space:nowrap}
    .air{display:flex;align-items:center;gap:${12 * k}px;font-family:"POP";font-size:${24 * k}px;letter-spacing:.14em;color:${E.ink}}
    .air .on{background:${E.red};color:#fff;border-radius:${8 * k}px;padding:${6 * k}px ${14 * k}px;display:flex;align-items:center;gap:${10 * k}px;letter-spacing:.08em}
    .air .on i{width:${14 * k}px;height:${14 * k}px;border-radius:50%;background:#fff}
    .air .tg{color:${E.mu}}
    .lb{font-family:"PTS";font-size:${26 * k}px;color:${E.mu}}
    .h{position:absolute;left:${64 * k}px;right:${64 * k}px;top:${160 * k}px;font-family:"SER",serif;font-size:${92 * k}px;line-height:1.18;letter-spacing:-.02em;white-space:nowrap;color:${E.ink}}
    .h b{font-weight:normal;color:${E.gold}}
    .rule{position:absolute;left:${64 * k}px;top:${290 * k}px;width:${120 * k}px;height:${6 * k}px;background:linear-gradient(90deg,${E.red},${E.gold})}
    .body{position:absolute;left:${64 * k}px;right:${64 * k}px;top:${336 * k}px;bottom:${150 * k}px;display:flex;flex-direction:column;justify-content:center}
    .foot{position:absolute;left:${64 * k}px;right:${64 * k}px;bottom:${92 * k}px;display:flex;justify-content:space-between;font-family:"PTS";font-size:${24 * k}px;color:${E.mu2};white-space:nowrap}
    .foot b{font-weight:normal;color:${E.mu}}
    .fit{white-space:nowrap;overflow:hidden}
    ${extraCss}
  </style><body><div class="c">
    ${strip(k).replace('holes', 'holes ht')}${strip(k).replace('holes', 'holes hb')}<div class="frame"></div>
    <div class="bar"><div class="air"><span class="on"><i></i>ON AIR</span><span class="tg">${esc(TAGS[c.type] || '')}</span></div><div class="lb">${esc(c.label || LABELS[c.type] || '')}</div></div>
    <div class="h fit">${headOf(c.title)}</div><div class="rule"></div>
    <div class="body">${inner}</div>
    <div class="foot"><span>▶ 자세한 이야기는 본문에서</span><b>${esc(c.foot || 'TODAY\'S TV NOTE')}</b></div>
  </div></body>`;
}

function stepsHtml(S, c) {
  const k = S / 1024; const n = c.items.length;
  const gap = (n <= 3 ? 40 : n === 4 ? 26 : 16) * k; const fz = (n <= 3 ? 48 : n === 4 ? 44 : 38) * k;
  const inner = `<div class="tl">${c.items.map((t, i) => `<div class="st"><span class="no">S#${i + 1}</span><span class="tx fit">${esc(t)}</span></div>`).join('')}</div>`;
  return base(S, c, inner, `
    .tl{position:relative;display:flex;flex-direction:column;gap:${gap}px;padding-left:${8 * k}px}
    .tl:before{content:'';position:absolute;left:${62 * k}px;top:${30 * k}px;bottom:${30 * k}px;width:${3 * k}px;background:linear-gradient(${E.gold},${E.red});opacity:.6}
    .st{display:flex;align-items:center;gap:${30 * k}px;position:relative}
    .no{flex:none;width:${110 * k}px;height:${64 * k}px;border-radius:${12 * k}px;background:${E.bg};border:${3 * k}px solid ${E.gold};color:${E.gold};font-family:"POP";font-size:${28 * k}px;display:flex;align-items:center;justify-content:center;z-index:1}
    .st:last-child .no{background:${E.gold};color:${E.bg}}
    .tx{flex:1;min-width:0;font-size:${fz}px;color:${E.ink};border-bottom:${2 * k}px solid ${E.line};padding-bottom:${10 * k}px}`);
}

function checkHtml(S, c) {
  const k = S / 1024; const n = c.items.length;
  const h = (n <= 3 ? 118 : n === 4 ? 100 : 84) * k; const fz = (n <= 3 ? 46 : n === 4 ? 42 : 36) * k;
  const inner = `<div class="ls">${c.items.map((t, i) => `<div class="rw${i === 0 ? ' hi' : ''}"><span class="pl"></span><span class="tx fit">${esc(t)}</span></div>`).join('')}</div>`;
  return base(S, c, inner, `
    .ls{display:flex;flex-direction:column;gap:${18 * k}px}
    .rw{height:${h}px;display:flex;align-items:center;gap:${28 * k}px;background:${E.panel};border-left:${8 * k}px solid ${E.line};border-radius:0 ${16 * k}px ${16 * k}px 0;padding:0 ${34 * k}px}
    .rw.hi{background:${E.panel2};border-left-color:${E.red}}
    .pl{flex:none;width:0;height:0;border-top:${15 * k}px solid transparent;border-bottom:${15 * k}px solid transparent;border-left:${24 * k}px solid ${E.gold}}
    .tx{flex:1;min-width:0;font-size:${fz}px}`);
}

function compareHtml(S, c) {
  const k = S / 1024;
  let rows = c.items.map((r) => [String(r[0]), String(r[1])]);
  let heads = Array.isArray(c.heads) && c.heads.length === 2 ? c.heads : null;
  if (!heads && rows.length >= 3) { heads = rows[0]; rows = rows.slice(1); }
  const n = rows.length; const h = (n <= 2 ? 130 : n === 3 ? 108 : 90) * k; const fz = (n <= 2 ? 44 : 38) * k;
  const inner = `${heads ? `<div class="hd"><span class="l fit">${esc(heads[0])}</span><span class="vs">VS</span><span class="r fit">${esc(heads[1])}</span></div>` : '<div class="hd"><span class="l"></span><span class="vs">VS</span><span class="r"></span></div>'}
    <div class="ls">${rows.map(([a, b]) => `<div class="rw"><span class="l fit">${esc(a)}</span><span class="mid"></span><span class="r fit">${esc(b)}</span></div>`).join('')}</div>`;
  return base(S, c, inner, `
    .hd{display:flex;align-items:center;gap:${20 * k}px;margin-bottom:${26 * k}px}
    .hd .l,.hd .r{flex:1;min-width:0;text-align:center;font-family:"SER",serif;font-size:${50 * k}px;padding:${12 * k}px 0;border-radius:${14 * k}px}
    .hd .l{color:${E.pink};background:rgba(255,59,92,.12)}.hd .r{color:${E.gold};background:rgba(245,196,81,.12)}
    .vs{flex:none;width:${96 * k}px;height:${96 * k}px;border-radius:50%;background:linear-gradient(135deg,${E.red},${E.gold});color:#fff;font-family:"POP";font-size:${34 * k}px;display:flex;align-items:center;justify-content:center}
    .ls{display:flex;flex-direction:column;gap:${16 * k}px}
    .rw{height:${h}px;display:flex;align-items:center;gap:${20 * k}px}
    .rw .l,.rw .r{flex:1;min-width:0;height:100%;display:flex;align-items:center;justify-content:center;background:${E.panel};border-radius:${14 * k}px;font-size:${fz}px;padding:0 ${16 * k}px}
    .rw .l{border-bottom:${4 * k}px solid ${E.red}}.rw .r{border-bottom:${4 * k}px solid ${E.gold}}
    .mid{flex:none;width:${96 * k}px;height:${3 * k}px;background:${E.line}}`);
}

function numberHtml(S, c) {
  const k = S / 1024; const n = c.items.length;
  const cols = [E.gold, E.pink, '#8FD3FF'];
  const inner = `<div class="g">${c.items.map((r, i) => `<div class="t" style="border-top-color:${cols[i]}">
      <div class="n fit" style="color:${cols[i]}">${esc(r[0])}</div><div class="s fit">${esc(r[1])}</div><div class="b fit">${esc(r[2])}</div></div>`).join('')}</div>`;
  return base(S, c, inner, `
    .g{display:grid;grid-template-columns:repeat(${n},1fr);gap:${22 * k}px}
    .t{background:${E.panel};border-top:${8 * k}px solid;border-radius:${8 * k}px ${8 * k}px ${18 * k}px ${18 * k}px;padding:${44 * k}px ${22 * k}px ${40 * k}px;text-align:center;min-width:0}
    .n{font-family:"HAN";font-size:${(n === 2 ? 108 : 78) * k}px;line-height:${(n === 2 ? 120 : 90) * k}px;height:${(n === 2 ? 120 : 90) * k}px;display:flex;align-items:center;justify-content:center}
    .s{font-family:"PTS";font-size:${28 * k}px;color:${E.mu};margin-top:${22 * k}px}
    .b{font-size:${(n === 2 ? 40 : 34) * k}px;margin-top:${10 * k}px}`);
}

export function entCardHtml(S, c) {
  if (c.type === 'steps') return stepsHtml(S, c);
  if (c.type === 'check') return checkHtml(S, c);
  if (c.type === 'compare') return compareHtml(S, c);
  if (c.type === 'number') return numberHtml(S, c);
  throw new Error(`연예 카드는 ${ENT_TYPES.join('/')} 만 그린다 (지금 ${c.type})`);
}

/** 칸을 넘는 글자는 넘지 않을 때까지 줄인다 — setContent 뒤 page.evaluate(FIT_SCRIPT) */
export const FIT_SCRIPT = () => {
  for (const el of document.querySelectorAll('.fit')) {
    let fs = parseFloat(getComputedStyle(el).fontSize); let guard = 50;
    while (el.scrollWidth > el.clientWidth + 1 && fs > 12 && guard--) { fs *= 0.95; el.style.fontSize = fs + 'px'; }
  }
};
