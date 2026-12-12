// 성글벙글 메인 배너 — 차분한 판 (2026-12-13 사용자 "너무 애들 같은 느낌, 괜찮은 느낌으로").
// 클레이 그림·둥근 글씨를 빼고 잡지처럼 단정하게. 위젯 자리는 seonggeul.mjs 와 똑같다 — 카드 5칸 x 486+186k · 가로 170 · 위 (321+H-600)~H.
// 그림에는 통화기호·동전·지폐·돈 봉투를 쓰지 않는다 (memory/CLAUDE.md [4]).
// node content/consult/banner/seonggeul-pro.mjs [--look green|ivory] [--guide] [--scale 2] [--out 파일]
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { launch } from '../../../scripts/lib/overlay.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const ROOT = path.resolve(HERE, '../../..');
const A = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const GUIDE = process.argv.includes('--guide');
const font = f => { const fp = [path.join(ROOT, 'scripts/lib/fonts', f), path.join(ROOT, 'scripts/threads/fonts', f)].find(x => fs.existsSync(x)); return `data:font/${f.endsWith('.otf') ? 'otf' : 'ttf'};base64,${fs.readFileSync(fp).toString('base64')}`; };
const H = 800, D = H - 600, LOOK = A('--look', 'green'), SCALE = +A('--scale', 2);

// 색 — green: 짙은 숲색 바탕 + 크림 글씨 + 금색 선 / ivory: 아이보리 바탕 + 먹색 글씨 + 짙은 초록 포인트
const C = LOOK === 'green'
  ? { bg: '#1f3a33', bg2: '#183029', ink: '#f6efe2', sub: '#cfc6b4', mute: '#93a89f', acc: '#c9a45c', line: 'rgba(201,164,92,.35)', card: '#fbf8f2', cardInk: '#1f2a26', cardSub: '#6d746f', icon: '#1f3a33', go: '#9a7a3c' }
  : { bg: '#f4efe6', bg2: '#ece4d6', ink: '#1f2622', sub: '#4d544f', mute: '#8b8579', acc: '#2f5a4c', line: 'rgba(47,90,76,.22)', card: '#ffffff', cardInk: '#1f2622', cardSub: '#7a7468', icon: '#2f5a4c', go: '#2f5a4c' };

const S = `fill="none" stroke="${C.icon}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"`;
const IC = {
  bill: `<svg viewBox="0 0 48 48"><path ${S} d="M12 6h24v36l-4-3-4 3-4-3-4 3-4-3-4 3z"/><path ${S} d="M18 15h12M18 21h12M18 27h7"/></svg>`,
  care: `<svg viewBox="0 0 48 48"><path ${S} d="M8 42V18l16-10 16 10v24M4 42h40"/><path ${S} d="M24 18v10M19 23h10"/><path ${S} d="M19 42v-7h10v7"/></svg>`,
  doc: `<svg viewBox="0 0 48 48"><path ${S} d="M13 6h16l8 8v28H13z"/><path ${S} d="M29 6v8h8M19 24h12M19 30h12M19 36h7"/></svg>`,
  insta: `<svg viewBox="0 0 48 48"><rect ${S} x="8" y="8" width="32" height="32" rx="9"/><circle ${S} cx="24" cy="24" r="7.5"/><circle cx="33" cy="15" r="1.8" fill="${C.icon}"/></svg>`,
  kakao: `<svg viewBox="0 0 48 48"><path ${S} d="M24 9C14.6 9 7 15 7 22.4c0 4.8 3.2 9 8 11.3L13.4 40l7.3-4.6c1.1.2 2.2.3 3.3.3 9.4 0 17-6 17-13.3S33.4 9 24 9z"/></svg>`,
};
const COLS = [['bill', '보험금·실비', '청구 서류·기한 정리'], ['care', '병원비·돌봄', '의료비·간병·요양'], ['doc', '지원금·제도', '놓치기 쉬운 혜택'], ['insta', '인스타그램', '카드뉴스로 쉽게'], ['kakao', '카카오톡 채널', '궁금한 건 편하게']];
const X = k => 486 + k * 186;

// 오른쪽 장식: 가는 선으로 그린 해(원 + 빛살) — 이름의 '싱글벙글'을 은은하게
// 아래 문구 (2026-12-13 사용자 "이 부분이 너무 유치해" → 낱말 줄 빼고 한 줄만, 고딕 가는 글씨)
const SUB = A('--sub', '꼭 필요한 생활 정보를, 정확하게 정리합니다');
const SX = 1640, SY = 250;
const rays = Array.from({ length: 24 }, (_, i) => { const a = i * Math.PI / 12, r1 = 132, r2 = i % 2 ? 158 : 176; return `<path d="M${(SX + r1 * Math.cos(a)).toFixed(1)} ${(SY + r1 * Math.sin(a)).toFixed(1)}L${(SX + r2 * Math.cos(a)).toFixed(1)} ${(SY + r2 * Math.sin(a)).toFixed(1)}"/>`; }).join('');
const deco = `<svg class="deco" width="1920" height="${H}"><g fill="none" stroke="${C.acc}" stroke-linecap="round">
<circle cx="${SX}" cy="${SY}" r="110" stroke-width="2" opacity=".9"/><circle cx="${SX}" cy="${SY}" r="96" stroke-width="1" opacity=".5"/>
<g stroke-width="2" opacity=".75">${rays}</g>
<circle cx="${SX}" cy="${SY}" r="250" stroke-width="1" opacity=".22"/><circle cx="${SX}" cy="${SY}" r="330" stroke-width="1" opacity=".14"/>
</g>
<path d="M0 ${H - 330} H1920" stroke="${C.line}" stroke-width="1"/>
</svg>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:SR;src:url(${font('NotoSerifKR-Black.ttf')})}
@font-face{font-family:GB;src:url(${font('GowunBatang-Bold.ttf')})}
@font-face{font-family:PB;src:url(${font('Pretendard-Bold.otf')})}
@font-face{font-family:PS;src:url(${font('Pretendard-SemiBold.otf')})}
@font-face{font-family:PM;src:url(${font('Pretendard-Medium.otf')})}
@font-face{font-family:PO;src:url(${font('Poppins-SemiBold.ttf')})}
*{margin:0;padding:0;box-sizing:border-box}body{width:1920px;height:${H}px}
.bn{position:relative;width:1920px;height:${H}px;overflow:hidden;background:linear-gradient(180deg,${C.bg} 0%,${C.bg2} 100%);color:${C.ink};font-family:PM}
.deco{position:absolute;left:0;top:0}
.eng{position:absolute;left:500px;top:120px;font-family:PO;font-size:17px;letter-spacing:7px;color:${C.acc}}
.ttl{position:absolute;left:494px;top:158px;font-family:SR;font-size:118px;line-height:1;letter-spacing:10px;color:${C.ink}}
.bar{position:absolute;left:502px;top:318px;width:56px;height:2px;background:${C.acc}}
.sub{position:absolute;left:502px;top:346px;font-family:PM;font-size:24px;letter-spacing:3px;color:${C.sub}}
.words{position:absolute;left:502px;top:404px;font-family:PM;font-size:17px;letter-spacing:4px;color:${C.mute}}
.col{position:absolute;top:${321 + D}px;width:170px;height:279px}
.card{position:absolute;left:4px;right:4px;top:22px;height:232px;border-radius:6px;background:${C.card};text-align:center;padding-top:30px;box-shadow:0 14px 30px rgba(0,0,0,${LOOK === 'green' ? '.28' : '.08'});${LOOK === 'green' ? '' : 'border:1px solid #e4dccd;'}}
.card .ic{width:46px;height:46px;margin:0 auto}.card .ic svg{width:46px;height:46px}
.card .t{margin-top:22px;font-family:PB;font-size:20px;letter-spacing:.5px;color:${C.cardInk}}
.card .s{margin-top:8px;font-size:13.5px;letter-spacing:.2px;color:${C.cardSub}}
.card .ln{width:22px;height:1px;background:${C.acc};margin:20px auto 0;opacity:.7}
.card .go{margin-top:14px;font-family:PS;font-size:13px;letter-spacing:2px;color:${C.go}}
.guide{position:absolute;top:${321 + D}px;width:170px;height:279px;border:2px dashed rgba(220,40,40,.85)}
</style></head><body><div class="bn">${deco}
<div class="eng">SEONGGEUL · LIFE NOTE</div>
<div class="ttl">성글벙글</div>
<div class="bar"></div>
<div class="sub">${SUB}</div>
${COLS.map(([ic, t, s], k) => `<div class="col" style="left:${X(k)}px"><div class="card"><div class="ic">${IC[ic]}</div><div class="t">${t}</div><div class="s">${s}</div><div class="ln"></div><div class="go">바로가기</div></div></div>`).join('')}
${GUIDE ? [0, 1, 2, 3, 4].map(k => `<div class="guide" style="left:${X(k)}px"></div>`).join('') : ''}
</div></body></html>`;
const OUTN = A('--out', GUIDE ? 'seonggeul-banner-guide.png' : 'seonggeul-banner.png');
const b = await launch(); const p = await b.newPage({ viewport: { width: 1920, height: H }, deviceScaleFactor: SCALE });
await p.setContent(html); await p.waitForTimeout(500);
await p.screenshot({ path: path.resolve(HERE, OUTN) }); await b.close(); console.log('ok', OUTN);
