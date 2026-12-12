// 성글벙글 메인 배너 (2026-12-11 사용자 "성글벙글이라는 주제로 블로그 메인을 변경, 친근한 설계사로 안 할 거니까 위젯과 동일하게").
// fresh.mjs 와 위젯 자리는 똑같다 — 카드 5칸 x 486+186k · 가로 170 · 위 (321+H-600)~H. 지금 걸린 투명 위젯 5개를 그대로 쓴다.
// 설계사 사람 사진·이름 말풍선·"보험사 34개사 비교" 칩을 빼고, 생활밀착형 블로그 '성글벙글'(성대의 싱글벙글) 이름을 앞에 둔다.
// 그림에는 통화기호·동전·지폐·돈 봉투를 쓰지 않는다 (memory/CLAUDE.md [4]) — 서류·체크 아이콘만.
// node content/consult/banner/seonggeul.mjs [--h 800] [--guide] [--scale 2] → seonggeul-banner.png (저장소에 올리지 않음)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { launch } from '../../../scripts/lib/overlay.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '../../..');
const A = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const GUIDE = process.argv.includes('--guide');
const font = f => { const fp = [path.join(ROOT, 'scripts/lib/fonts', f), path.join(ROOT, 'scripts/threads/fonts', f)].find(x => fs.existsSync(x)); return `data:font/${f.endsWith('.otf') ? 'otf' : 'ttf'};base64,${fs.readFileSync(fp).toString('base64')}`; };
const H = +A('--h', 800), D = H - 600;
const INK = '#2b2622', TE = '#1f6b5c', CO = '#ff7a59', SUN = '#ffc93c', CREAM = '#fff8ec';

// 카드 아이콘 (돈 그림 없이)
const IC = {
  // 보험금·실비: 영수증 + 체크
  bill: `<svg viewBox="0 0 64 64"><path d="M14 8h30v44l-3.75-3-3.75 3-3.75-3-3.75 3-3.75-3-3.75 3-3.75-3L14 52z" fill="#fff" stroke="${TE}" stroke-width="3" stroke-linejoin="round"/><path d="M21 18h16M21 25h16M21 32h10" stroke="${TE}" stroke-width="3" stroke-linecap="round"/><circle cx="46" cy="44" r="12" fill="${CO}"/><path d="M40.5 44.5l4 4 7-8" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  // 병원비·돌봄: 병원 건물 + 하트
  care: `<svg viewBox="0 0 64 64"><path d="M10 54V24l14-8 14 8v30" fill="#fff" stroke="${TE}" stroke-width="3" stroke-linejoin="round"/><path d="M24 25v10M19 30h10" stroke="${CO}" stroke-width="3.2" stroke-linecap="round"/><path d="M17 54v-9h14v9" fill="none" stroke="${TE}" stroke-width="3" stroke-linejoin="round"/><path d="M6 54h32" stroke="${TE}" stroke-width="3" stroke-linecap="round"/><path d="M47 52c-9-6-13-10.5-13-15.5 0-4 3-7 6.5-7 2.8 0 4.8 1.6 6.5 4 1.7-2.4 3.7-4 6.5-4 3.5 0 6.5 3 6.5 7 0 5-4 9.5-13 15.5z" fill="${CO}"/></svg>`,
  // 지원금·제도: 서류 + 도장
  doc: `<svg viewBox="0 0 64 64"><rect x="12" y="8" width="32" height="44" rx="4" fill="#fff" stroke="${TE}" stroke-width="3"/><path d="M19 18h18M19 25h18M19 32h12" stroke="${TE}" stroke-width="3" stroke-linecap="round"/><circle cx="44" cy="45" r="11" fill="#fff" stroke="${CO}" stroke-width="3"/><circle cx="44" cy="45" r="5.5" fill="${CO}"/></svg>`,
  insta: `<svg viewBox="0 0 64 64"><defs><linearGradient id="ig" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FEDA75"/><stop offset=".35" stop-color="#FA7E1E"/><stop offset=".65" stop-color="#D62976"/><stop offset="1" stop-color="#4F5BD5"/></linearGradient></defs><rect x="6" y="6" width="52" height="52" rx="15" fill="url(#ig)"/><rect x="17" y="17" width="30" height="30" rx="9" fill="none" stroke="#fff" stroke-width="4"/><circle cx="32" cy="32" r="7.5" fill="none" stroke="#fff" stroke-width="4"/><circle cx="41.5" cy="22.5" r="2.5" fill="#fff"/></svg>`,
  kakao: `<svg viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="15" fill="#FEE500"/><path d="M32 17c-10 0-18 6.3-18 14 0 5 3.3 9.3 8.3 11.8l-2 7.4 8-5.2c1.2.2 2.4.3 3.7.3 10 0 18-6.3 18-14.1S42 17 32 17z" fill="#3A1D1D"/></svg>`,
};
// 위젯 5칸 순서 = 지금 걸린 위젯 주소 순서 (content/consult/README.md 🔗) — 바꾸면 위젯 주소도 같이 바꾼다
const COLS = [['bill', '보험금·실비', '청구 서류·기한 정리'], ['care', '병원비·돌봄', '의료비·간병·요양'], ['doc', '지원금·제도', '놓치기 쉬운 혜택'], ['insta', '인스타그램', '카드뉴스로 쉽게'], ['kakao', '카카오톡 채널', '궁금한 건 편하게']];
const X = k => 486 + k * 186;

// 오른쪽 그림: 웃는 해(싱글벙글) + 생활 아이콘 배지
const badge = (cx, cy, r, inner, bg = '#fff') => `<g><circle cx="${cx}" cy="${cy + 6}" r="${r}" fill="rgba(120,80,20,.10)"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${bg}" stroke="#f1dfbf" stroke-width="2"/><g transform="translate(${cx - r * .62} ${cy - r * .62}) scale(${r * 1.24 / 64})">${inner}</g></g>`;
const house = `<path d="M10 30L32 12l22 18" fill="none" stroke="${TE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 27v24h32V27" fill="#fff" stroke="${TE}" stroke-width="4" stroke-linejoin="round"/><path d="M27 51V38h10v13" fill="${CO}" stroke="${TE}" stroke-width="3" stroke-linejoin="round"/>`;
const leaf = `<path d="M14 50C14 26 30 12 52 12c0 24-14 38-38 38z" fill="#7cc08a" stroke="${TE}" stroke-width="3.5" stroke-linejoin="round"/><path d="M14 50L40 24" stroke="${TE}" stroke-width="3.5" stroke-linecap="round"/>`;
const clip = `<rect x="14" y="12" width="36" height="44" rx="5" fill="#fff" stroke="${TE}" stroke-width="3.5"/><rect x="24" y="7" width="16" height="10" rx="3" fill="${SUN}" stroke="${TE}" stroke-width="3"/><path d="M21 29l4 4 7-8M21 43l4 4 7-8" stroke="${CO}" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M36 30h8M36 44h8" stroke="${TE}" stroke-width="3.5" stroke-linecap="round"/>`;
const heart = `<path d="M32 54C16 43 9 35 9 26c0-7 5.4-12 11.6-12 5 0 8.6 2.8 11.4 7 2.8-4.2 6.4-7 11.4-7C49.6 14 55 19 55 26c0 9-7 17-23 28z" fill="${CO}"/>`;
const bulb = `<path d="M32 8c-10 0-17 7.4-17 16.5 0 6.4 3.6 10.4 6.4 13.4 1.8 2 2.6 3.6 2.6 6.1h16c0-2.5.8-4.1 2.6-6.1 2.8-3 6.4-7 6.4-13.4C49 15.4 42 8 32 8z" fill="${SUN}" stroke="${TE}" stroke-width="3.5" stroke-linejoin="round"/><path d="M25 50h14M27 56h10" stroke="${TE}" stroke-width="3.5" stroke-linecap="round"/>`;
const SX = 1645, SY = 300, SR = 150;
const rays = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; const r1 = SR + 22, r2 = SR + (i % 2 ? 46 : 62); return `<path d="M${(SX + r1 * Math.cos(a)).toFixed(1)} ${(SY + r1 * Math.sin(a)).toFixed(1)}L${(SX + r2 * Math.cos(a)).toFixed(1)} ${(SY + r2 * Math.sin(a)).toFixed(1)}" stroke="${SUN}" stroke-width="12" stroke-linecap="round"/>`; }).join('');
const art = `<svg class="art" width="1920" height="${H}">
<defs><radialGradient id="sunf" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#ffbe2e"/></radialGradient>
<radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff3c4" stop-opacity=".95"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></radialGradient></defs>
<circle cx="${SX}" cy="${SY}" r="330" fill="url(#glow)"/>
${rays}
<circle cx="${SX}" cy="${SY + 8}" r="${SR}" fill="rgba(160,100,10,.12)"/>
<circle cx="${SX}" cy="${SY}" r="${SR}" fill="url(#sunf)"/>
<path d="M${SX - 62} ${SY - 18}q18 -26 36 0M${SX + 26} ${SY - 18}q18 -26 36 0" stroke="${INK}" stroke-width="10" fill="none" stroke-linecap="round"/>
<path d="M${SX - 70} ${SY + 28}q70 78 140 0" fill="#fff" stroke="${INK}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/>
<circle cx="${SX - 98}" cy="${SY + 22}" r="18" fill="#ff9a7a" opacity=".55"/><circle cx="${SX + 98}" cy="${SY + 22}" r="18" fill="#ff9a7a" opacity=".55"/>
${badge(1455, 150, 52, house)}${badge(1850, 170, 44, leaf)}${badge(1470, 470, 46, heart)}${badge(1845, 455, 54, clip)}${badge(1660, 610, 40, bulb)}
</svg>`;
// 바탕 점무늬
const dots = (() => { let r = 11; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280; return `<svg class="pat" width="1920" height="${H}">${Array.from({ length: 70 }, () => `<circle cx="${(rnd() * 1920).toFixed(0)}" cy="${(rnd() * H).toFixed(0)}" r="${(2 + rnd() * 5).toFixed(1)}" fill="${['#ffc93c', '#ff9a7a', '#9fd3b4'][Math.floor(rnd() * 3)]}" opacity="${(0.25 + rnd() * 0.3).toFixed(2)}"/>`).join('')}</svg>`; })();
const chk = `<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="11" fill="${TE}"/><path d="M7 12.5l3.2 3.2L17 9" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// 🖼 바탕 그림 (2026-12-11 사용자 — ChatGPT 로 받은 거실 그림 "이 사진에 맞춰서 성글벙글 다시 위젯까지"): --bgimg <그림> [--bgx 200]
// 그림을 세로 H 에 맞춰 오른쪽에 붙이고(왼쪽 bgx 픽셀은 잘라 화분을 뺌), 왼쪽 빈자리는 잘린 자리의 세로 한 줄을 늘려 벽·바닥 색을 그대로 잇는다.
const BGI = A('--bgimg', ''); const BG = BGI && fs.existsSync(BGI) ? `data:image/${/\.webp$/i.test(BGI) ? 'webp' : /\.png$/i.test(BGI) ? 'png' : 'jpeg'};base64,${fs.readFileSync(BGI).toString('base64')}` : '';
const BGX = +A('--bgx', 200);
const TOP = A('--top', 'A'); // A 깔끔판(낱말 한 줄) · B 깔끔판(낱말 없음) · warm 손글씨판
const bgLayer = () => `<canvas id="bgc" style="position:absolute;left:0;top:0;width:1920px;height:${H}px"></canvas><div class="veil"></div>
<script>(()=>{const S=${+A('--scale', 2)},c=document.getElementById('bgc');c.width=1920*S;c.height=${H}*S;const g=c.getContext('2d');const im=new Image();
im.onload=()=>{const sc=${H}/im.height,sx=${BGX},w=(im.width-sx)*sc,x0=1920-w;g.scale(S,S);g.imageSmoothingQuality='high';
g.drawImage(im,sx,0,im.width-sx,im.height,x0,0,w,${H});g.drawImage(im,sx,0,2,im.height,0,0,x0+1,${H});window.__bg=1};im.src='${BG}';})()</script>`;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:BH;src:url(${font('BlackHanSans-Regular.ttf')})}
@font-face{font-family:J;src:url(${font('Jua-Regular.ttf')})}
@font-face{font-family:PB;src:url(${font('Pretendard-Bold.otf')})}
@font-face{font-family:GG;src:url(${font('Gaegu-Bold.ttf')})}
@font-face{font-family:PM;src:url(${font('Pretendard-Medium.otf')})}
*{margin:0;box-sizing:border-box}body{width:1920px;height:${H}px;overflow:hidden}
.bn{position:relative;width:1920px;height:${H}px;overflow:hidden;background:linear-gradient(115deg,${CREAM} 0%,#fff1d6 55%,#ffe6bf 100%);font-family:PM;color:${INK}}
svg.pat,svg.art{position:absolute;inset:0}
.wave{position:absolute;left:0;right:0;bottom:0;height:${170 + 60}px;background:linear-gradient(180deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.55) 100%)}
.tag{position:absolute;left:500px;top:${D ? 84 : 40}px;padding:9px 22px;border-radius:24px;background:${TE};color:#fff;font-family:J;font-size:26px;letter-spacing:1.5px}
.tag b{color:${SUN};font-weight:normal}
.ttl{position:absolute;left:494px;top:${D ? 168 : 104}px;font-family:BH;font-size:${D ? 138 : 112}px;line-height:1;letter-spacing:6px;color:${INK}}
.ttl span{color:${CO}}
.ttl:after{content:'';position:absolute;left:6px;right:10px;bottom:4px;height:22px;border-radius:11px;background:${SUN};opacity:.55;z-index:-1}
.sub{position:absolute;left:500px;top:${D ? 336 : 236}px;font-family:PB;font-size:${D ? 38 : 32}px;letter-spacing:.5px;color:#4a413a}
.sub em{font-style:normal;color:${TE}}
.chips{position:absolute;left:500px;top:${D ? 410 : 290}px;display:flex;gap:14px}
.chip{display:flex;align-items:center;gap:9px;padding:9px 20px 9px 11px;border-radius:26px;background:#fff;border:2px solid #f1dfbf;font-family:J;font-size:23px;letter-spacing:1px;color:#3a332d;box-shadow:0 6px 14px rgba(120,80,20,.08)}
.col{position:absolute;top:${321 + D}px;width:170px;height:279px}
.card{position:absolute;left:4px;right:4px;top:22px;height:232px;border-radius:24px;background:#fff;box-shadow:0 12px 28px rgba(120,80,20,.13);border:2px solid #f3e4c8;text-align:center}
.card .ic{width:80px;height:80px;margin:24px auto 0;border-radius:50%;background:#fff4dc;display:flex;align-items:center;justify-content:center}
.card .ic svg{width:58px;height:58px}
.card .t{margin-top:16px;font-family:J;font-size:24px;letter-spacing:.5px;color:${INK}}
.card .s{margin-top:6px;font-size:14px;letter-spacing:.3px;color:#7a6f66}
.card .go{position:absolute;left:0;right:0;bottom:16px;font-family:PB;font-size:15px;color:${TE}}
.card.k{background:#fff8c9;border-color:#f3e27a}.card.k .ic{background:#fff}.card.k .go{color:#5b4a00}
.card.i .ic{background:#fdeef3}.card.i .go{color:#c13584}
.veil{position:absolute;left:0;top:0;width:1300px;height:520px;background:radial-gradient(ellipse 760px 330px at 640px 260px,rgba(255,250,238,.55) 0%,rgba(255,250,238,0) 100%)}
${BG ? `
/* 🖼 바탕 그림판 — 위쪽 글씨를 거실 그림 색(나무 갈색·코랄·청록 머그·버터 노랑)에 맞춤 (2026-12-11 사용자 "위젯은 그대로, 위를 이미지랑 어울리게") */
.bn .tag{background:rgba(255,248,236,.9);color:#b8613e;border:2px solid #edc49b;box-shadow:0 6px 16px rgba(170,110,50,.12);display:flex;align-items:center;gap:8px;padding:8px 22px 8px 14px}
.bn .tag b{color:#e0a01e}
.bn .tag svg{width:28px;height:28px}
.bn .ttl{font-family:J;font-size:150px;letter-spacing:4px;top:124px;color:#6b4a32;text-shadow:0 4px 0 rgba(255,255,255,.75),0 14px 30px rgba(150,95,40,.18)}
.bn .ttl span{color:#ec7656}
.bn .ttl:after{background:#ffd76a;opacity:.6;bottom:14px;height:26px}
.hand{position:absolute;left:1010px;top:154px;font-family:GG;font-size:40px;color:#e07a5a;transform:rotate(-8deg);letter-spacing:1px}
.hand:before{content:'';position:absolute;left:-26px;top:30px;width:20px;height:3px;border-radius:2px;background:#e07a5a;transform:rotate(-30deg)}
.bn .sub{color:#5c4636;top:328px;font-size:40px;letter-spacing:1px}
.words{position:absolute;left:502px;top:406px;display:flex;align-items:center;gap:18px;font-family:PB;font-size:24px;letter-spacing:2px;color:#8a6a4f}
.words i{width:6px;height:6px;border-radius:50%;background:#e3a77f}
.bn .sub em{color:#2f7474}
${TOP === 'A' || TOP === 'B' ? `
/* ✨ 깔끔판 (2026-12-11 사용자 "너무 조잡해, 더 깔끔하게") — 손글씨·점·꾸밈을 빼고 제목·한 줄·작은 낱말만 */
.hand{display:none}
.bn .ttl{font-size:136px;top:146px;letter-spacing:6px;text-shadow:0 2px 0 rgba(255,255,255,.8)}
.bn .ttl:after{display:none}
.bar{position:absolute;left:504px;top:304px;width:44px;height:4px;border-radius:2px;background:#ec7656}
.bn .sub{top:328px;font-family:PM;font-size:31px;letter-spacing:1.5px;color:#6b5442}
.bn .sub em{color:#6b5442}
.words{top:388px;gap:16px;font-family:PM;font-size:19px;letter-spacing:3px;color:#a08266}
.words i{width:1px;height:14px;border-radius:0;background:#d8bd9f}
${TOP === 'B' ? '.words{display:none}' : ''}` : ''}
.bn .chip{background:rgba(255,251,242,.88);border:2px solid #ecd3ad;color:#5c4636;box-shadow:0 6px 16px rgba(150,95,40,.10)}
.bn .chip svg circle{fill:#2f7474}
.veil{background:radial-gradient(ellipse 820px 360px at 700px 270px,rgba(255,250,238,.7) 0%,rgba(255,250,238,0) 100%) !important}
` : ''}
${TOP === 'C' || TOP === 'D' ? `
/* 🧸 클레이판 (2026-12-11 사용자 "배경이랑 안 어울려") — 바탕 그림의 클레이 3D 느낌으로: 두툼한 입체 글씨 */
.bn .ttl{font-family:J;font-size:150px;top:120px;letter-spacing:4px;color:#ffc24a;text-shadow:0 1px 0 #e79a2a,0 2px 0 #e79a2a,0 3px 0 #e79a2a,0 4px 0 #e79a2a,0 5px 0 #e79a2a,0 6px 0 #e79a2a,0 7px 0 #e79a2a,0 8px 0 #e79a2a,0 9px 0 #e79a2a,0 16px 22px rgba(150,90,30,.35)}
.bn .ttl span{color:#f58a68;text-shadow:0 1px 0 #d0654a,0 2px 0 #d0654a,0 3px 0 #d0654a,0 4px 0 #d0654a,0 5px 0 #d0654a,0 6px 0 #d0654a,0 7px 0 #d0654a,0 8px 0 #d0654a,0 9px 0 #d0654a,0 16px 22px rgba(150,90,30,.35)}
.bar{display:none}
.hand{display:none}
.bn .sub{top:318px;font-family:J;font-size:36px;letter-spacing:1px;color:#7a5236}
.words{top:376px;font-family:J;font-size:22px;letter-spacing:2px;color:#9a7356;gap:14px}
.words i{width:7px;height:7px;border-radius:50%;background:#f2b0a0}
` : ''}
${TOP === 'D' ? `
/* 🪧 벽 액자판 — 둥근 나무 테 크림 판 위에 글씨 */
.board{position:absolute;left:452px;top:78px;width:640px;height:392px;border-radius:44px;background:linear-gradient(180deg,#fffaf0,#fff2dc);border:14px solid #d9a46c;box-shadow:inset 0 4px 0 rgba(255,255,255,.8),0 6px 0 #b98450,0 22px 40px rgba(140,85,30,.28)}
.board:before,.board:after{content:'';position:absolute;top:-30px;width:22px;height:22px;border-radius:50%;background:#f58a68;box-shadow:0 4px 0 #c9654a}
.board:before{left:120px}.board:after{right:120px}
.bn .ttl{left:0;width:1544px;text-align:center;top:136px;font-size:132px}
.bn .sub{left:452px;width:640px;text-align:center;top:308px;font-size:32px}
.words{left:452px;width:640px;justify-content:center;top:366px;font-size:21px}
` : ''}
.guide{position:absolute;top:${321 + D}px;width:170px;height:279px;border:2px dashed rgba(220,40,40,.85)}
</style></head><body><div class="bn">
${BG && TOP === 'D' ? '' : ''}${BG ? bgLayer() + (TOP === 'D' ? '<div class="board"></div>' : '') : `${dots}<div class="wave"></div>${art}`}
${BG ? '' : `<div class="tag">${BG ? '<svg viewBox="0 0 32 32"><g stroke="#f2b632" stroke-width="2.6" stroke-linecap="round"><path d="M16 2v4M16 26v4M2 16h4M26 16h4M6 6l3 3M23 23l3 3M26 6l-3 3M9 23l-3 3"/></g><circle cx="16" cy="16" r="7" fill="#ffd24a"/></svg>' : ''}성대의 <b>싱글벙글</b> 생활 이야기</div>`}
<div class="ttl">성글<span>벙글</span></div>${BG ? '<div class="hand">오늘도 싱글벙글!</div>' : ''}
${BG ? '<div class="bar"></div><div class="sub">오늘 필요한 생활 정보를, <em>쉽고 정확하게</em></div>' : '<div class="sub">살림 노하우부터 <em>병원비·보험금</em>까지, 쉽게 풀어요</div>'}
${BG ? '<div class="words"><span>살림</span><i></i><span>제철</span><i></i><span>병원비</span><i></i><span>보험금</span><i></i><span>지원 제도</span></div>' : `<div class="chips"><div class="chip">${chk}공식 자료로 확인한 정보</div><div class="chip">${chk}매일 아침 새 글</div></div>`}
${COLS.map(([ic, t, s], k) => `<div class="col" style="left:${X(k)}px"><div class="card ${ic === 'kakao' ? 'k' : ic === 'insta' ? 'i' : ''}"><div class="ic">${IC[ic]}</div><div class="t">${t}</div><div class="s">${s}</div><div class="go">바로가기 ›</div></div></div>`).join('')}
${GUIDE ? [0, 1, 2, 3, 4].map(k => `<div class="guide" style="left:${X(k)}px"></div>`).join('') : ''}
</div></body></html>`;
const OUTN = A('--out', GUIDE ? 'seonggeul-banner-guide.png' : 'seonggeul-banner.png');
const SCALE = +A('--scale', 2);
const b = await launch(); const p = await b.newPage({ viewport: { width: 1920, height: H }, deviceScaleFactor: SCALE });
await p.setContent(html); if (BG) await p.waitForFunction(() => window.__bg === 1, null, { timeout: 15000 }); await p.waitForTimeout(400);
await p.screenshot({ path: path.resolve(HERE, OUTN) }); await b.close(); console.log('ok', OUTN);
