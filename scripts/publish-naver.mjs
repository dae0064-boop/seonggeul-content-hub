#!/usr/bin/env node
/**
 * 네이버 블로그 글 작성 → 임시저장 (또는 예약발행 준비) 자동화
 *
 * 이미 로그인된 크롬(디버깅 포트 9222)에 CDP로 attach 하므로 재로그인/캡차가 없다.
 *
 *   node scripts/publish-naver.mjs --post <파일.json> --save-draft --images <폴더> --color --dump
 *
 * 순서
 *   1) 제목 → 본문을 "글자만" 먼저 전부 입력한다.
 *      [이미지 N] 자리는 "[이미지 N] 설명" 한 줄로 표시해 둔다.
 *   2) --color : 입력이 끝난 뒤 빨간글씨/노란배경 줄을 하나씩 찾아 마우스로 정확히 선택하고 색을 입힌다.
 *   3) --images: "[이미지 N]" 표시 줄을 찾아 지우고 그 자리에 <폴더>/NN.png 를 넣는다.
 *   4) --save-draft: 에디터의 "저장" 버튼만 누른다. "발행" 패널은 열지도 않는다.
 *
 * 글자색이 깨지던 이유 (2026-09 테스트에서 본 증상)
 *   색을 입힌 직후 선택 영역이 그대로 남아 있었고, 그 상태에서 다음 줄을 입력하니
 *   선택된 글자가 새 글자로 덮어써졌다 → "칠하려던 글자가 사라지고 뒷글이 그 색을 입는" 현상.
 *   그래서 색은 본문 입력이 전부 끝난 뒤에 따로 입히고(뒤에 입력할 글이 없다),
 *   입힐 때마다 글자가 그대로 있는지 확인하고, 사라졌으면 Ctrl+Z 로 되돌린 뒤 수동 목록에 넣는다.
 *
 * 실제 발행은 --publish-now 를 사람이 직접 붙였을 때만 한다. 기본은 아무것도 발행하지 않는다.
 */

import { quietPage } from './lib/quiet-page.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { readMyBlogId, resolveRelated } from './lib/naver-related.mjs';
import { applyBrandconnect, DISCLOSURE as SHOP_DISCLOSURE } from './lib/brandconnect.mjs';
import { leadBlock } from './lib/parse-post.mjs';
import { cleanCredit } from './lib/official-photo.mjs';
import { topicFor } from './lib/naver-topic.mjs';
import { pickSubFor, careTopFor } from './lib/naver-subcategory.mjs';
import { chulgeoCategory } from './chulgeo/category.mjs';

// ---------------------------------------------------------------- args
function parseArgs(argv) {
  const out = { cdp: 'http://localhost:9222', slow: 60, linebreak: 'soft', quote: true, quoteStyle: 'quotation_underline', leadQuoteStyle: 'default' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    switch (a) {
      case '--post':        out.post = next(); break;
      case '--blog-id':     out.blogId = next(); break;
      case '--at':          out.at = next(); break;
      case '--cdp':         out.cdp = next(); break;
      case '--slow':        out.slow = Number(next()); break;
      case '--linebreak':   out.linebreak = next(); break;
      case '--images':      out.images = next(); break;
      case '--color':       out.color = true; break;
      case '--quote':       out.quote = true; break;
      case '--no-quote':    out.quote = false; break;
      case '--quote-style': out.quoteStyle = next(); break;
      case '--lead-quote-style': out.leadQuoteStyle = next(); break;
      case '--format':      out.color = true; out.quote = true; break;
      case '--save-draft':  out.saveDraft = true; break;
      case '--dry-run':     out.dryRun = true; break;
      case '--publish-now': out.publishNow = true; break;
      case '--reserve':     out.reserve = true; break;
      case '--url':         out.url = next(); break;
      case '--dump':        out.dump = true; break;
      case '--no-tags':     out.tags = false; break;
      case '--no-related':  out.related = false; break;
      case '--no-source-link': out.sourceLink = false; break;
      case '--help':        out.help = true; break;
      default:
        if (a.startsWith('--')) throw new Error(`알 수 없는 옵션: ${a}`);
    }
  }
  return out;
}

const USAGE = `
네이버 블로그 글 작성 자동화 (기본: 임시저장까지만)

  node scripts/publish-naver.mjs \\
    --post content/posts/2026-10-01-dokgam-75.json \\
    --images content/images/2026-10-01-dokgam-75 \\
    --color --save-draft --dump

옵션
  --post <파일>      글 JSON (필수). build-post.mjs 로 .md 에서 생성한다.
  --images <폴더>    [이미지 N] 자리에 <폴더>/NN.png 를 넣는다 (post-images.mjs 결과 폴더)
  --color            빨간글씨/노란배경을 입력 후에 따로 입힌다. 실패한 줄은 목록으로 알려준다
  --format           --color 와 같음 (예전 이름)
  --no-quote         소제목을 인용구로 바꾸지 않는다 (기본은 인용구 4번 '라인&따옴표')
  --quote-style <s>  인용구 모양: default(1) quotation_line(2) quotation_bubble(3)
                     quotation_underline(4, 기본) quotation_postit(5) quotation_corner(6)
  --lead-quote-style <s>  인사말 앞 사실 한 문장을 넣는 인용구 모양 (기본 default = 1번 따옴표).
                     두 줄은 한 문단으로 이어 넣는다 — 인용구 글씨가 커서 모바일에서 저절로 두 줄이 된다
  --save-draft       에디터 "저장"(임시저장)을 누르고 끝낸다. 태그가 있으면 발행 패널을 열어
                     태그만 넣고 닫은 뒤 저장한다 (발행 확인 버튼은 누르지 않는다)
  --no-tags          --save-draft 에서 태그를 넣지 않는다
  --no-related       원고 related(함께 보면 좋은 글)를 넣지 않는다
  --no-source-link   원고 source_url(출처 원문 링크 카드)을 넣지 않는다
  --dry-run          발행 패널까지 열어 카테고리·태그를 넣고, 발행 버튼은 누르지 않는다
  --at "Y-M-D H:M"   (--dry-run 과 함께) 예약 시각을 채워 둔다
  --publish-now      실제 발행 버튼까지 누른다. 사람이 그 자리에서 결정했을 때만 쓴다
  --reserve          예약발행. 먼저 임시저장한 뒤 발행 패널에서 '예약'을 고르고 시각을 넣고,
                     예약·날짜·시·분이 맞게 들어갔는지 다시 읽어 확인한 다음에만 발행을 누른다.
                     하나라도 확인되지 않으면 누르지 않고 임시저장으로 남긴다 (종료 코드 2).
                     시각은 --at 이나 원고의 publish_at. 오늘 날짜, 지금부터 20분 뒤 이후만 받는다
  --dump             단계별 스크린샷/HTML 을 dumps/ 에 저장
  --blog-id <id>     글쓰기 주소에 쓸 블로그 아이디 (생략하면 GoBlogWrite 주소)
  --cdp <url>        CDP 주소 (기본 http://localhost:9222)
  --slow <ms>        붙여넣기가 안 될 때 키보드 입력 간 지연 (기본 60)
  --url <url>        글쓰기 URL 재정의 (로컬 목업 테스트용)

--save-draft / --dry-run / --publish-now 중 아무것도 없으면 본문만 채우고 멈춘다.
`;

// ---------------------------------------------------------------- utils
const log  = (...m) => console.log('  ', ...m);
const step = (...m) => console.log('\n▶', ...m);
const warn = (...m) => console.log('  ⚠', ...m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let dumpDir = null, dumpSeq = 0;
const stats = { select: { 마우스: 0, DOM: 0 } };
async function dump(page, label) {
  if (!dumpDir) return;
  const base = path.join(dumpDir, `${String(++dumpSeq).padStart(2, '0')}-${label}`);
  try {
    await page.screenshot({ path: `${base}.png`, fullPage: true, timeout: 6000 }).catch((e) => warn(`화면 기록 못 함(${label}): ${String(e.message).split("\n")[0]}`)); // 뒤쪽 탭은 사진이 안 찍힐 때가 있다 — 글자 기록은 남긴다
    fs.writeFileSync(`${base}.html`, await page.content());
    for (const f of page.frames()) {
      if (f === page.mainFrame()) continue;
      if (f.name() === 'mainFrame' || /PostWrite|postwrite/i.test(f.url())) {
        fs.writeFileSync(`${base}.frame.html`, await f.content());
      }
    }
    log(`덤프: ${base}.{png,html}`);
  } catch (e) { warn(`덤프 실패(${label}): ${e.message}`); }
}

async function findFirst(scope, selectors, { timeout = 8000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const sel of selectors) {
      try {
        const loc = scope.locator(sel).first();
        if (await loc.isVisible({ timeout: 300 })) return { loc, sel };
      } catch { /* 다음 후보 */ }
    }
    await sleep(250);
  }
  throw new Error(`요소를 찾지 못했습니다.\n시도한 선택자:\n${selectors.map(s => `    - ${s}`).join('\n')}`);
}

async function clickFirst(scope, selectors, opts) {
  const { loc, sel } = await findFirst(scope, selectors, opts);
  await loc.click();
  log(`클릭: ${sel}`);
  return loc;
}

/** 페이지와 에디터 프레임 양쪽에서 찾는다. 네이버는 주소에 따라 iframe 이 있거나 없다. */
async function findAnywhere(page, editor, selectors, opts) {
  const scopes = editor === page.mainFrame() ? [page] : [editor, page];
  let lastErr;
  for (const s of scopes) {
    try { return await findFirst(s, selectors, opts); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

async function resolveEditorFrame(page, timeout = 30000) {
  const probes = ['.se-content', '.se-main-container', '[class*="se-documentTitle"]'];
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      for (const p of probes) {
        try {
          if (await frame.locator(p).first().isVisible({ timeout: 200 })) {
            log(`에디터 프레임 감지 (${p}${frame === page.mainFrame() ? '' : `, iframe ${frame.name() || frame.url().slice(0, 60)}`})`);
            return frame;
          }
        } catch { /* 프레임 전환 중 */ }
      }
    }
    await sleep(400);
  }
  throw new Error('에디터 프레임을 찾지 못했습니다. --dump 로 화면을 확인하세요.');
}

/** 프레임 안 좌표 → 페이지 좌표 보정값 */
async function frameOffset(page, frame) {
  if (frame === page.mainFrame()) return { x: 0, y: 0 };
  const el = await frame.frameElement();
  const box = await el.boundingBox();
  return box ? { x: box.x, y: box.y } : { x: 0, y: 0 };
}

function parseAt(at) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(at.trim());
  if (!m) throw new Error(`--at 형식이 잘못됐습니다: "${at}" (예: "2026-09-12 07:30")`);
  const date = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  if (Number.isNaN(date.getTime())) throw new Error(`존재하지 않는 날짜: "${at}"`);
  if (+m[5] % 10 !== 0) warn(`네이버 예약은 보통 10분 단위입니다. 분(${m[5]})이 반영되지 않을 수 있습니다.`);
  const p = (n) => String(+n).padStart(2, '0');
  return { date, ymd: `${m[1]}-${p(m[2])}-${p(m[3])}`, hh: p(m[4]), mm: m[5] };
}

// 표시 줄은 짧게 "[이미지 N]" 만 쓴다. 길면 화면에서 두 줄로 접혀 키보드로 한 줄 선택이 안 된다.
const imageLabel = (block) => `[이미지 ${block.n}]`;

// ---------------------------------------------------------------- 툴바 / 서식
// 규칙 [11] 색상: 빨강 #ff0010 (글자색), 연한 노랑 #fff8b2 (배경색)
const COLORS = {
  red:    { hex: '#ff0010', rgb: [255, 0, 16],    prop: 'color',           name: '빨간글씨' },
  // 2026-11-09 사용자 "한다팀장보다 강조가 약하다" — 연노랑 #fff8b2 → 진한 노랑, 초록배경(체크포인트) 추가.
  // 붙여넣기 때 이 색이 그대로 들어가고, 안 들어가 팔레트로 다시 칠할 때는 팔레트에서 가장 가까운 색을 고른다(clickSwatch).
  yellow: { hex: '#ffe94d', rgb: [255, 233, 77],  prop: 'backgroundColor', name: '노란배경' },
  blue:   { hex: '#0078cb', rgb: [0, 120, 203],   prop: 'color',           name: '파란글씨' },
  green:  { hex: '#dff3e4', rgb: [223, 243, 228], prop: 'backgroundColor', name: '초록배경' },
};
/** 팔레트에서 hex 칸을 누른다. 같은 칸이 없으면 열린 팔레트에서 가장 가까운 색을 눌러 그 색을 돌려준다. */
async function clickSwatch(editor, color) {
  try { await clickFirst(editor, swatchSelectors(color.hex), { timeout: 1500 }); return color; } catch { /* 가까운 색으로 */ }
  const pick = await editor.evaluate((want) => {
    const hexOf = (b) => (b.getAttribute('title') || b.getAttribute('data-color') || '').trim();
    const cands = [...document.querySelectorAll('button.se-color-palette, [class*="palette"] button')]
      .filter((b) => /^#[0-9a-f]{6}$/i.test(hexOf(b)) && b.offsetParent);
    let best = null, bd = 1e9;
    for (const b of cands) {
      const h = hexOf(b), r = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      const d = r.reduce((a, v, i) => a + (v - want[i]) ** 2, 0);
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) return null;
    best.click();
    return hexOf(best);
  }, color.rgb);
  if (!pick) throw new Error(`팔레트에 ${color.hex} 와 비슷한 색이 없음`);
  log(`팔레트에 ${color.hex} 이 없어 가장 가까운 ${pick} 로 칠함 (${color.name})`);
  const rgb = [1, 3, 5].map((i) => parseInt(pick.slice(i, i + 2), 16));
  return { ...color, hex: pick, rgb };
}
const swatchSelectors = (hex) => [
  `button.se-color-palette[title="${hex}"]`,
  `button.se-color-palette[data-color="${hex}"]`,
  `.se-color-palette[title="${hex}" i]`,
  `[class*="palette"] button[title="${hex}" i]`,
  `[data-value="${hex}" i]`,
];
// 툴바의 "발행" — 발행 패널을 여는 버튼. 실제 발행은 패널 안의 확인 버튼(confirm_btn)이 한다.
const PUBLISH_OPEN = ['button[class*="publish_btn"]', 'button:has-text("발행")'];
const PUBLISH_LAYER_CLOSE = [
  '[class*="layer_publish"] button[class*="close"]',
  '[class*="publish_layer"] button[class*="close"]',
  'button[class*="btn_close"]',
  'button[aria-label*="닫기"]',
  'button:has-text("닫기")',
];
const TAG_INPUT = ['input#tag-input', '[class*="tag_input"] input', 'input[placeholder*="태그"]'];

/**
 * 발행 패널의 태그 칸에 태그를 하나씩 넣는다.
 * Enter 를 누르기 전에 커서가 태그 칸에 있는지 매번 확인한다 — 다른 곳(발행 확인 버튼)에
 * 커서가 있으면 Enter 가 발행을 눌러 버린다.
 */
// 네이버 태그 칸은 글자·숫자·_ 만 받는다. "K80.2" 처럼 점·%·~ 가 든 말은 Enter 가 먹지 않고 글자가 남아
// 뒤 태그가 모두 한 덩어리로 붙었다 (2026-12-26 화면 확인) → 그런 말은 빼고, 띄어쓰기를 지웠을 때 같은 말도 한 번만.
function usableTags(tags) {
  const seen = new Set(), ok = [], dropped = [];
  for (const raw of tags) {
    const t = String(raw).replace(/^#/, '').replace(/\s+/g, '');
    if (!t || seen.has(t)) continue;
    if (/[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ_]/.test(t) || /^\d+$/.test(t)) { dropped.push(t); continue; }
    seen.add(t); ok.push(t);
  }
  return { ok, dropped };
}

async function enterTags(page, editor, rawTags) {
  const { loc } = await findAnywhere(page, editor, TAG_INPUT, { timeout: 5000 });
  const { ok: tags, dropped } = usableTags(rawTags);
  if (dropped.length) log(`네이버가 받지 않는 태그 ${dropped.length}개 뺌: ${dropped.join(', ')}`);
  let n = 0;
  for (const t of tags) {
    await loc.click();
    const focused = await loc.evaluate((el) => el === el.ownerDocument.activeElement);
    if (!focused) throw new Error(`커서가 태그 칸에 없어 멈췄습니다 (${n}/${tags.length}개 입력)`);
    await page.keyboard.insertText(t.replace(/^#/, ''));
    await page.keyboard.press('Enter');
    await sleep(200);
    const left = await loc.evaluate((el) => ('value' in el ? el.value : el.textContent || '')).catch(() => '');
    if (left && left.replace(/^#/, '').trim()) {   // 받지 않은 글자를 지워 다음 태그에 붙지 않게
      log(`⚠ 태그가 들어가지 않아 지움: ${left}`);
      await loc.fill('').catch(() => {});
      continue;
    }
    n++;
  }
  log(`태그 ${n}개 입력`);
}

/** 발행 패널을 닫는다. 닫기 버튼이 없으면 Esc. */
async function closePublishLayer(page, editor) {
  try {
    await findAnywhere(page, editor, PUBLISH_LAYER_CLOSE, { timeout: 2500 }).then((r) => r.loc.click());
    log('발행 패널 닫음');
  } catch {
    await page.keyboard.press('Escape');
    log('발행 패널 닫음 (Esc)');
  }
  await sleep(800);
}

const RESERVE_LEAD_MIN = 20;  // 지금부터 이 분 안쪽 시각은 예약하지 않는다
const RESERVE_RADIO = ['label[for="radio_time2"]', 'input#radio_time2 + label', 'label:has-text("예약")'];
const RESERVE_RADIO_INPUT = ['input#radio_time2', 'input[type="radio"][value="pre"]', 'input[type="radio"][id*="time2"]'];
const RESERVE_HOUR = ['select[class*="hour_option"]', 'select[class*="hour"]'];
const RESERVE_MIN = ['select[class*="minute_option"]', 'select[class*="minute"]'];
const RESERVE_DATE = ['input[class*="input_date"]', '[class*="date_area"] input', 'input[class*="date"]', 'button[class*="date"]', '[class*="date_area"]'];
const PUBLISH_CONFIRM = ['button[class*="confirm_btn"]'];

const TOPIC_HOLD_MIN = 150;  // 발행까지 이보다 많이 남았으면 주제가 확인될 때까지 예약을 미룬다 (다시 할 기회가 있다)
const RESERVE_MAX_DAYS = 40;  // 오늘부터 이 날수 안쪽 날짜만 예약한다. 네이버 달력은 1년 뒤까지 열려 있다(2026-12-26 화면 확인). 2026-12-26 사용자 "1월 31일까지 예약"으로 7 → 40
const DATEPICKER_DAY = [
  '.ui-datepicker-calendar td:not(.ui-datepicker-other-month):not(.ui-state-disabled) a',
  '.ui-datepicker-calendar td:not(.ui-datepicker-other-month):not(.ui-state-disabled) button',
  '[class*="calendar"] td:not([class*="disable"]):not([class*="other"]) button',
  '[class*="calendar"] td:not([class*="disable"]):not([class*="other"]) a',
  '[class*="datepicker"] td:not([class*="disable"]):not([class*="other"]) a',
];
const DATEPICKER_NEXT = ['.ui-datepicker-next', 'a[title*="다음"]', 'button[class*="next"]', 'button[aria-label*="다음"]'];

const ymdOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isToday = (at) => at.ymd === ymdOf(new Date());

/**
 * (페이지 안에서 실행) 보이는 "YYYY년 M월" 머리글을 찾아 그 달력 안에서 글자가 정확히 d 인 칸에 표시를 단다.
 * 흐린(지난·다른 달·막힌) 칸은 고르지 않는다. 고른 칸에 data-sg-pick="1" 을 붙인다.
 */
function markDatepickerDay({ y, mo, d }) {
  document.querySelectorAll('[data-sg-pick]').forEach((e) => e.removeAttribute('data-sg-pick'));
  const visible = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const head = new RegExp(`^\\s*${y}\\s*년\\s*0?${mo}\\s*월\\s*$`);
  const heads = [...document.querySelectorAll('body *')].filter((e) => visible(e) && head.test(e.textContent || '') && ![...e.children].some((c) => head.test(c.textContent || '')));
  if (!heads.length) return { ok: false, why: `"${y}년 ${mo}월" 머리글이 보이지 않음` };
  const bad = /disab|other|prev|next|out|dim|inactive|not-?allow/i;
  for (const h of heads) {
    // 머리글에서 위로 올라가며 숫자 칸이 28개 이상 든 상자를 달력으로 본다
    let box = h.parentElement;
    const leaves = (root) => [...root.querySelectorAll('*')].filter((e) => !e.children.length && /^\d{1,2}$/.test((e.textContent || '').trim()));
    while (box && leaves(box).length < 28) box = box.parentElement;
    if (!box) continue;
    const cands = leaves(box).filter((e) => {
      if ((e.textContent || '').trim() !== String(d) || !visible(e)) return false;
      for (let x = e; x && x !== box; x = x.parentElement) {
        if (bad.test(typeof x.className === 'string' ? x.className : '') || x.getAttribute('aria-disabled') === 'true' || x.hasAttribute('disabled')) return false;
      }
      return true;
    });
    if (!cands.length) continue;
    // 같은 숫자가 둘 보이면(앞뒤 달이 흐리게 안 칠해진 달력) 앞쪽 날짜는 첫째, 뒤쪽 날짜는 마지막 칸 — 틀려도 아래 날짜 확인이 막는다
    const pick = d <= 14 ? cands[0] : cands[cands.length - 1];
    const t = pick.closest('a,button,td') || pick;
    t.setAttribute('data-sg-pick', '1');
    return { ok: true, desc: `${t.tagName.toLowerCase()}.${(typeof t.className === 'string' ? t.className : '').slice(0, 40)} "${d}"` };
  }
  return { ok: false, why: `달력에서 ${d}일 칸을 하나로 정하지 못함` };
}

/** 예약 날짜 칸을 눌러 달력을 열고, at 의 날짜(일)를 누른다. 다음 달이면 '다음' 을 한 번 누른다. */
async function pickReserveDate(page, editor, at) {
  const [, mo, d] = at.ymd.split('-').map(Number);
  try {
    const r = await findAnywhere(page, editor, RESERVE_DATE, { timeout: 3000 });
    await r.loc.click();
  } catch { return { ok: false, why: '날짜 칸을 찾지 못함' }; }
  await sleep(800);
  const nowD = new Date();
  const hops = (Number(at.ymd.slice(0, 4)) - nowD.getFullYear()) * 12 + mo - (nowD.getMonth() + 1);
  for (let h = 0; h < hops; h++) {
    try { await findAnywhere(page, editor, DATEPICKER_NEXT, { timeout: 2500 }).then((r) => r.loc.click()); await sleep(600); }
    catch { return { ok: false, why: "달력의 '다음 달' 버튼을 찾지 못함" }; }
  }
  // 2026-10-03 첫 실행: 클래스로 찾는 칸이 없었다(화면엔 "2026년 10월" 달력과 숫자 칸이 보임).
  // 그래서 화면 글자로 찾는다 — "YYYY년 M월" 머리글이 보이는 달력 안에서, 글자가 정확히 그 날짜인 칸을 누른다.
  const [y] = at.ymd.split('-').map(Number);
  for (const scope of editor === page.mainFrame() ? [page] : [editor, page]) {
    const found = await scope.evaluate(markDatepickerDay, { y, mo, d }).catch((e) => ({ ok: false, why: e.message }));
    if (!found.ok) continue;
    const cell = scope.locator('[data-sg-pick="1"]').first();
    try {
      await cell.click({ timeout: 3000 });
      await sleep(800);
      log(`달력 칸 누름: ${found.desc}`);
      return { ok: true };
    } catch (e) { return { ok: false, why: `날짜 칸을 누르지 못함 — ${e.message.split('\n')[0]}` }; }
  }
  for (const scope of editor === page.mainFrame() ? [page] : [editor, page]) {
    for (const sel of DATEPICKER_DAY) {
      const cells = scope.locator(sel);
      const n = await cells.count().catch(() => 0);
      for (let i = 0; i < n; i++) {
        const c = cells.nth(i);
        const t = (await c.innerText().catch(() => '')).trim();
        if (t !== String(d) || !(await c.isVisible().catch(() => false))) continue;
        await c.click();
        await sleep(800);
        return { ok: true };
      }
    }
  }
  await dump(page, 'reserve-datepicker');
  return { ok: false, why: `달력에서 ${d}일 칸을 찾지 못함` };
}

const RESERVE_MAX = 100;
/** 글쓰기 화면 위 '예약 발행 N건' 의 N. 단추가 없으면(0건이면 안 보임) null */
async function reservedCount(page, editor) {
  for (const scope of [editor, page]) {
    const t = await scope.locator('button[data-click-area="tpb*t.schedule"], button[class*="reserve_btn"]').first().innerText({ timeout: 1500 }).catch(() => '');
    const m = /(\d+)\s*건/.exec(t);
    if (m) return +m[1];
  }
  return null;
}

/**
 * 발행 패널에서 예약발행한다. 순서: 패널 열기 → 카테고리 → 태그 → '예약' → 시·분 → 다시 읽어 확인 → 발행.
 * 예약 라디오가 켜졌는지, 날짜가 원고의 날짜인지, 시·분이 맞는지 하나라도 확인되지 않으면 발행을 누르지 않는다.
 * (확인 없이 누르면 '현재' 발행이 돼 버린다 — 되돌릴 수 없다.)
 */
async function reservePublish(page, editor, post, at) {
  const fail = async (why) => { await dump(page, 'reserve-stop'); await closePublishLayer(page, editor); return { ok: false, why }; };
  step(`9. 예약발행 준비: ${at.ymd} ${at.hh}:${at.mm}`);
  try {
    await clickFirst(page, PUBLISH_OPEN, { timeout: 6000 }).catch(() => clickFirst(editor, PUBLISH_OPEN));
  } catch (e) { return { ok: false, why: `발행 패널을 열지 못함 — ${e.message.split('\n')[0]}` }; }
  await sleep(1500);
  await dump(page, 'publish-layer');

  if (post.category) {
    // 하위 카테고리 (2026-11-04 사용자 — "연예·방송 안에서도 드라마인지 예능인지, 뉴스도 정책인지 이슈인지").
    // 원고 subcategory: 가 있으면 그 이름을 먼저 고르고, 블로그에 그 이름이 없으면 위 카테고리(연예·방송 등)로 간다.
    let want = blogCategory(post);
    let got = null;
    const sub = pickSubFor(post);
    if (sub) {
      got = await pickCategory(page, editor, sub, { noFallback: true });
      if (got) want = sub;
      else warn(`하위 카테고리 "${sub}" 를 못 찾아 "${want}" 로 갑니다 — 블로그 카테고리 이름과 scripts/lib/naver-subcategory.mjs 를 맞춰 주세요`);
    }
    if (!got) got = await pickCategory(page, editor, want, { noFallback: !!post.issue });
    if (got !== want) {
      const mins = Math.round((new Date(`${at.ymd}T${at.hh}:${at.mm}:00`) - Date.now()) / 60000);
      if (post.issue) return fail(`카테고리 "${want}" 를 고르지 못함 — 이슈 글은 다른 카테고리로 예약하지 않고 다음 실행이 다시 합니다 (발행까지 ${mins}분)`);
      warn(`카테고리 "${want}" 대신 "${got || '기본'}" 로 갑니다`);
    }
  }
  // 주제가 맞는지 다시 읽어 확인된 글만 예약한다 (2026-10-29 사용자 — "주제를 자동으로 체크해서 예약발행 가능할까?").
  // 홈판은 관심 주제로 글을 보여 줘서, 살림 글이 '비즈니스·경제'로 들어가면 홈판에 닿기 어렵다.
  // 한 번 더 골라 보고도 안 되면 임시저장으로 두고 다음 실행(그날 13·16·19·22시 catchup-reserve, 다음 날 아침)이 다시 한다.
  // 다만 발행 시각이 TOPIC_HOLD_MIN 분 안쪽이면 다시 할 기회가 없어 기본 주제로라도 예약한다 — 안 올라가는 것보다 낫다.
  let topicOk = await pickTopic(page, editor, post);
  if (!topicOk) { warn('주제를 한 번 더 골라 봅니다'); topicOk = await pickTopic(page, editor, post); }
  if (!topicOk) {
    const mins = Math.round((new Date(`${at.ymd}T${at.hh}:${at.mm}:00`) - Date.now()) / 60000);
    if (mins > TOPIC_HOLD_MIN) return fail(`주제(${post.topic || topicFor(post)})가 맞는지 확인하지 못함 — 예약하지 않고 다음 실행이 다시 합니다 (발행까지 ${mins}분)`);
    warn(`주제를 확인하지 못했지만 발행까지 ${mins}분뿐이라 기본 주제로 예약합니다`);
  }
  if (post.tags?.length) {
    try { await enterTags(page, editor, post.tags); }
    catch (e) { warn(`태그 입력 실패 (${e.message}) — 예약 후 글 수정에서 넣어 주세요.`); }
  }

  // 예약 라디오
  try {
    await findAnywhere(page, editor, RESERVE_RADIO, { timeout: 5000 }).then((r) => r.loc.click());
  } catch { return fail("'예약' 버튼을 찾지 못함"); }
  await sleep(800);
  const radioOn = await findAnywhere(page, editor, RESERVE_RADIO_INPUT, { timeout: 2000 })
    .then((r) => r.loc.isChecked()).catch(() => false);
  if (!radioOn) return fail("'예약'이 선택됐는지 확인하지 못함");

  // 날짜: 오늘이 아니면(다음 날 예약, 2026-10-03 사용자 요청) 달력에서 그날을 고른다.
  // 고른 결과는 아래 "다시 읽어 확인"에서 연·월·일로 맞춰 본다 — 틀리면 발행을 누르지 않는다.
  if (!isToday(at)) {
    const picked = await pickReserveDate(page, editor, at);
    if (!picked.ok) return fail(`예약 날짜(${at.ymd})를 달력에서 고르지 못함 — ${picked.why}`);
    log(`달력에서 ${at.ymd} 선택`);
  }

  // 시·분
  const want = { 시: at.hh, 분: at.mm };
  for (const [label, sels] of [['시', RESERVE_HOUR], ['분', RESERVE_MIN]]) {
    try {
      const r = await findAnywhere(page, editor, sels, { timeout: 3000 });
      await r.loc.selectOption(want[label]).catch(() => r.loc.selectOption(String(+want[label])));
      await sleep(300);
      const got = await r.loc.inputValue();
      if (String(+got) !== String(+want[label])) return fail(`${label}이 ${want[label]} 대신 ${got} 로 들어감`);
      log(`${label}: ${got}`);
    } catch (e) { return fail(`${label} 칸을 찾지 못함 — ${e.message.split('\n')[0]}`); }
  }

  // 날짜 확인: 화면 글자에서 연·월·일 숫자를 읽어 원고 날짜와 맞춰 본다
  const [y, mo, d] = at.ymd.split('-').map(Number);
  let dateText = '';
  try {
    const r = await findAnywhere(page, editor, RESERVE_DATE, { timeout: 3000 });
    dateText = (await r.loc.inputValue().catch(() => '')) || (await r.loc.innerText().catch(() => ''));
  } catch { /* 아래에서 실패 처리 */ }
  const nums = (dateText.match(/\d+/g) || []).map(Number);
  const seq = `,${nums.join(',')},`;
  const dateOk = seq.includes(`,${y},${mo},${d},`) || seq.includes(`,${y % 100},${mo},${d},`);
  if (!dateOk) return fail(`예약 날짜를 확인하지 못함 (화면: "${dateText.trim().slice(0, 30)}")`);
  log(`날짜: ${dateText.trim()}`);
  await dump(page, 'reserve-ready');

  step('10. 예약발행 (예약·날짜·시·분 확인됨)');
  try {
    await findAnywhere(page, editor, PUBLISH_CONFIRM, { timeout: 5000 }).then((r) => r.loc.click());
  } catch { return fail('발행 확인 버튼을 찾지 못함'); }
  await sleep(3500);
  await dump(page, 'reserved');
  // 에디터를 벗어났으면(글 목록·글 보기로 이동) 예약이 들어간 것으로 본다
  const left = !/PostWriteForm|postwrite|Redirect=Write/i.test(page.url());
  if (!left) {
    // 화면이 그대로면 '발행 오류' 창이 떴는지 본다 — 예전엔 경고만 하고 예약된 것으로 적어, 한도에 막힌 글 8편이 '완료'로 남았다 (2026-12-26)
    for (const scope of [editor, page]) {
      const msg = await scope.locator('.se-popup-alert:visible').first().innerText({ timeout: 1500 }).catch(() => '');
      if (msg.trim()) return { ok: false, full: /예약 글 개수/.test(msg), why: `네이버 안내 창: ${msg.replace(/\s+/g, ' ').trim().slice(0, 80)}` };
    }
  }
  if (!left) warn(`발행을 눌렀지만 화면이 그대로예요 (${page.url().slice(0, 80)}). 예약 목록에서 꼭 확인하세요.`);
  return { ok: true, confirmed: left };
}

const TOOLBAR = {
  red: [
    'button.se-font-color-toolbar-button',
    'button[data-name="font-color"]',
    'button[class*="font-color"]',
    'button[title*="글자색"]',
  ],
  yellow: [
    'button.se-background-color-toolbar-button',
    'button[data-name="background-color"]',
    'button[class*="background-color"]',
    'button[title*="배경색"]',
  ],
  green: [
    'button.se-background-color-toolbar-button',
    'button[data-name="background-color"]',
    'button[class*="background-color"]',
    'button[title*="배경색"]',
  ],
  quote: [
    'button.se-insert-quotation-default-toolbar-button',
    'button[data-name="quotation"]',
    'button[title*="인용구"]',
  ],
  image: [
    'button.se-image-toolbar-button',
    'button[data-name="image"]',
    'button[title*="사진"]',
  ],
  save: [
    'button[class*="save_btn"]',
    'button:text-is("저장")',
    'button:has-text("저장"):not(:has-text("발행"))',
  ],
  helpClose: ['.se-help-panel-close-button', 'button[class*="help"][class*="close"]'],
};

/**
 * 에디터 본문 DOM 작업을 한 곳에서 한다 (프레임 안에서 실행된다).
 *   op 'locate' : text 의 nth 번째 위치를 찾아 화면 좌표(rects)를 돌려준다
 *   op 'select' : 그 구간을 DOM 선택 영역으로 지정한다
 *   op 'check'  : 그 구간이 남아 있는지, 원하는 색(prop=rgb)을 입었는지
 * 한 줄 전체가 같아야 맞은 것으로 본다(앞뒤가 줄 경계). 다른 줄 속의 같은 문구는 세지 않는다.
 */
function domOp({ op, text, nth, rgb, prop }) {
  const root = document.querySelector('.se-main-container') || document.querySelector('.se-content') || document.body;
  const paras = [...root.querySelectorAll('.se-text-paragraph')].filter((p) => !p.closest('.se-documentTitle'));
  let k = 0;
  for (const p of paras) {
    const nodes = []; let full = '';
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = w.nextNode())) {
      if (n.nodeType === 1) { if (n.tagName === 'BR' || ((n.tagName === 'DIV' || n.tagName === 'P') && full)) full += '\n'; continue; }
      nodes.push({ n, start: full.length });
      full += n.nodeValue;
    }
    const clean = full.replace(/\u200b/g, ' ');
    let from = 0, idx;
    while ((idx = clean.indexOf(text, from)) !== -1) {
      const end = idx + text.length;
      from = end;
      const b0 = idx === 0 || clean[idx - 1] === '\n' || !clean.slice(0, idx).trim();
      const b1 = end === clean.length || clean[end] === '\n' || !clean.slice(end).replace(/\n/g, '').trim();
      if (!b0 || !b1) continue;
      if (k++ !== nth) continue;

      const at = (pos, isEnd) => {
        for (let i = nodes.length - 1; i >= 0; i--) {
          const x = nodes[i];
          if (isEnd ? pos > x.start : pos >= x.start) return [x.n, Math.min(pos - x.start, x.n.nodeValue.length)];
        }
        return [nodes[0].n, 0];
      };
      const range = document.createRange();
      range.setStart(...at(idx, false));
      range.setEnd(...at(end, true));

      if (op === 'locate') {
        p.scrollIntoView({ block: 'center' });
        const rects = [...range.getClientRects()].filter((r) => r.width > 0)
          .map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }));
        return { found: true, rects };
      }
      if (op === 'select') {
        const host = p.closest('[contenteditable="true"], [contenteditable=""]') || p;
        if (host.focus) host.focus({ preventScroll: true });
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
        return { found: true };
      }
      // check
      const want = `rgb(${rgb.join(', ')})`;
      const inside = nodes.filter((x) => x.start < end && x.start + x.n.nodeValue.length > idx && x.n.nodeValue.trim());
      const styled = inside.length > 0 && inside.every((x) => {
        for (let e = x.n.parentElement; e && e !== p.parentElement; e = e.parentElement) {
          if (getComputedStyle(e)[prop] === want) return true;
        }
        return false;
      });
      return { found: true, present: true, styled };
    }
  }
  return { found: false, present: false, styled: false, count: k };
}

/** text 와 똑같은 줄이 본문(인용구 밖)에 몇 개 있는지 */
function domCount(text) {
  const root = document.querySelector('.se-main-container') || document.querySelector('.se-content') || document.body;
  return [...root.querySelectorAll('.se-text-paragraph')]
    .filter((p) => !p.closest('.se-documentTitle') && !p.closest('.se-quotation'))
    .filter((p) => p.textContent.replace(/\u200b/g, '').trim() === text).length;
}

const locateText = (editor, text, nth) => editor.evaluate(domOp, { op: 'locate', text, nth });
const selectTextByRange = (editor, text, nth) => editor.evaluate(domOp, { op: 'select', text, nth });
const checkStyled = (editor, text, nth, color) =>
  editor.evaluate(domOp, { op: 'check', text, nth, rgb: color.rgb, prop: color.prop });
const currentSelection = (editor) => editor.evaluate(() => String(getSelection()).replace(/\u200b/g, '').trim());

/** 화면에서 마우스로 text 구간을 끌어 선택한다. 빗나가면 DOM 선택으로 한 번 더. */
async function selectText(page, editor, text, nth) {
  const loc = await locateText(editor, text, nth);
  if (!loc.found || !loc.rects?.length) return { ok: false, why: `본문에서 글자를 찾지 못함 (같은 줄 ${loc.count ?? 0}개)` };
  await sleep(200);
  const again = await locateText(editor, text, nth); // 스크롤이 끝난 뒤 좌표를 다시 잰다
  const off = await frameOffset(page, editor);
  const first = again.rects[0], last = again.rects[again.rects.length - 1];
  await page.mouse.move(off.x + first.left + 0.5, off.y + (first.top + first.bottom) / 2);
  await page.mouse.down();
  await page.mouse.move(off.x + last.right - 0.5, off.y + (last.top + last.bottom) / 2, { steps: 12 });
  await page.mouse.up();
  await sleep(250);
  let sel = await currentSelection(editor);
  let how = "마우스";
  if (sel !== text) {
    await selectTextByRange(editor, text, nth);
    await sleep(200);
    sel = await currentSelection(editor);
    how = 'DOM';
  }
  if (sel !== text) return { ok: false, why: `선택이 빗나감 (선택된 글: "${sel.slice(0, 40)}")` };
  stats.select[how]++;
  return { ok: true, how };
}

async function collapseSelection(page, editor) {
  await editor.evaluate(() => { const s = getSelection(); if (s.rangeCount) s.collapseToEnd(); }).catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
}

/** 한 줄에 색을 입힌다. 성공 여부를 돌려주고, 글자가 사라지면 되돌린다. */
async function applyColor(page, editor, text, nth, style) {
  let color = COLORS[style];
  const before = await checkStyled(editor, text, nth, color);
  if (!before.present) return { ok: false, why: '본문에서 글자를 찾지 못함' };
  if (before.styled) return { ok: true, already: true };

  const sel = await selectText(page, editor, text, nth);
  if (!sel.ok) return sel;

  try {
    await clickFirst(editor, TOOLBAR[style], { timeout: 3000 });
    await sleep(400);
    // 팔레트를 열었을 때 선택이 풀렸으면 여기서 멈춘다 (글자를 잃지 않기 위해)
    if ((await currentSelection(editor)) !== text) {
      await page.keyboard.press('Escape').catch(() => {});
      return { ok: false, why: '팔레트를 여는 순간 선택이 풀림' };
    }
    color = await clickSwatch(editor, color);
    await sleep(350);
  } catch (e) {
    await page.keyboard.press('Escape').catch(() => {});
    return { ok: false, why: `툴바/팔레트를 찾지 못함 — ${e.message.split('\n')[0]}` };
  }

  await collapseSelection(page, editor);
  await sleep(200);
  const after = await checkStyled(editor, text, nth, color);
  if (!after.present) {
    warn(`글자가 사라졌습니다 → Ctrl+Z 로 되돌립니다: "${text}"`);
    await page.keyboard.press('Control+z');
    await sleep(500);
    const back = await checkStyled(editor, text, nth, color);
    return { ok: false, why: back.present ? '글자가 사라져 되돌림' : '글자가 사라졌고 되돌리기도 실패 — 직접 확인 필요', lost: !back.present };
  }
  if (!after.styled) return { ok: false, why: '눌렀지만 색이 들어가지 않음' };
  return { ok: true };
}

/**
 * 소제목 줄을 지우고 그 자리에 인용구(기본 4번 '라인&따옴표')를 넣어 같은 글을 쓴다.
 * 툴바 인용구 버튼 옆 ▼ 로 모양을 고른다. 모양 이름(2026-10 에디터 기준):
 *   default=1 따옴표, quotation_line=2 버티컬 라인, quotation_bubble=3 말풍선,
 *   quotation_underline=4 라인&따옴표, quotation_postit=5 포스트잇, quotation_corner=6 프레임
 */
async function insertQuoteAt(page, editor, text, style) {
  const ids = () => editor.evaluate(() => [...document.querySelectorAll('.se-component.se-quotation')].map((e) => e.id || e.dataset.compid || ''));
  const before = await ids();

  // 화면 밖에서 만든 선택(DOM 선택)으로 지우면 에디터가 다른 범위를 지울 수 있다
  // (2026-10-01: 첫 소제목에서 6줄이 같이 지워졌다가 되돌려짐). 이미지와 같은 방식으로,
  // 마우스로 줄 끝을 누르고 Shift+Home → Backspace 로 지운다.
  const countBefore = await editor.evaluate(domCount, text);
  if (!countBefore) return { ok: false, why: '소제목 줄을 찾지 못함' };
  if (!(await caretAtEnd(page, editor, text))) return { ok: false, why: '소제목 줄을 찾지 못함' };
  await page.keyboard.press('Shift+Home');
  await sleep(200);
  await page.keyboard.press('Backspace');
  await sleep(350);
  if ((await editor.evaluate(domCount, text)) >= countBefore) return { ok: false, why: '소제목 줄이 지워지지 않음 (그대로 둠)' };

  const restore = async () => { await page.keyboard.insertText(text).catch(() => {}); };
  try {
    await clickFirst(editor, [
      'button.se-document-toolbar-select-option-button[data-name="quotation"]',
      'button[data-name="quotation"][aria-haspopup="true"]',
    ], { timeout: 3000 });
    await sleep(400);
    await clickFirst(editor, [
      `button[data-name="quotation"][data-value="${style}"]`,
      `[data-value="${style}"]`,
      `button[class*="-${style}"]`,
      `button[class*="${style}"]`,
    ], { timeout: 3000 });
  } catch (e) {
    await page.keyboard.press('Escape').catch(() => {});
    await restore();
    return { ok: false, why: `인용구 모양 메뉴를 찾지 못함 — ${e.message.split('\n')[0]}` };
  }

  // 새 인용구가 생겼는지
  let newId = null;
  for (let i = 0; i < 20 && !newId; i++) {
    await sleep(250);
    const now = await ids();
    newId = now.find((x) => !before.includes(x)) || (now.length > before.length ? now[now.length - 1] : null);
  }
  if (!newId) { await restore(); return { ok: false, why: '인용구가 만들어지지 않음' }; }

  // 커서가 새 인용구 안에 있는지 보고, 아니면 그 안을 눌러 넣는다
  const inside = await editor.evaluate((id) => {
    const n = getSelection().anchorNode;
    const el = n && (n.nodeType === 1 ? n : n.parentElement);
    const comp = el && el.closest('.se-component');
    return !!comp && (comp.id === id || comp.dataset.compid === id);
  }, newId);
  if (!inside) {
    const target = editor.locator(`[id="${newId}"] .se-text-paragraph, [data-compid="${newId}"] .se-text-paragraph`).first();
    try { await target.click(); await sleep(300); } catch { /* 아래에서 확인 */ }
    const nowInside = await editor.evaluate((id) => {
      const n = getSelection().anchorNode; const el = n && (n.nodeType === 1 ? n : n.parentElement);
      const comp = el && el.closest('.se-component'); return !!comp && (comp.id === id || comp.dataset.compid === id);
    }, newId);
    if (!nowInside) return { ok: false, why: '새 인용구 안으로 커서가 들어가지 않음 — 빈 인용구 안에 소제목을 직접 써 주세요', lost: text };
  }
  await page.keyboard.insertText(text);
  await sleep(300);

  const got = await editor.evaluate((id) => {
    const el = document.getElementById(id) || document.querySelector(`[data-compid="${id}"]`);
    return el ? { text: el.textContent.replace(/\u200b/g, ''), cls: el.className } : null;
  }, newId);
  if (!got || !got.text.includes(text)) {
    await page.keyboard.press('Control+z').catch(() => {}); // 엉뚱한 곳에 들어간 글을 되돌린다
    return { ok: false, why: '인용구에 글이 들어가지 않음 (되돌림 — 화면 확인 필요)', lost: text };
  }
  await collapseSelection(page, editor);
  return { ok: true, styled: got.cls.includes(style) };
}

/**
 * 발행 패널에서 카테고리를 고른다. 이름이 정확히 같은 항목만 누른다 —
 * '일상'을 찾다 본문의 "…성글벙글의 일상 포스팅" 글자를 눌러 패널이 닫힌 적이 있다 (2026-10-02).
 * 고른 뒤 패널이 닫혔으면 다시 연다. 실패해도 멈추지 않는다 (기본 카테고리로 간다).
 */
/**
 * 원고 category·issue → 블로그 카테고리 실제 이름 (2026-11-02 사용자가 블로그 카테고리를 바꿈:
 * 생활·보장 / 다녀온 곳 / 생활·정보 / 이슈·뉴스 / 연예·방송). 원고 프런트매터는 예전 이름(생활정보·생활보장) 그대로 쓴다.
 * 고를 때 새 이름이 없으면 예전 이름도 찾아본다(pickCategory).
 */
const BLOG_CATEGORY = { 생활정보: '생활·정보', 생활보장: '생활·보장', '맛집': '생활·정보', '맛집·카페': '생활·정보' };
function blogCategory(post) {
  if (post.matjip) return '강팀장·일상'; // 2026-11-09 사용자가 맛집·나들이 → 강팀장·일상 으로 바꾸고 하위 칸(맛집·카페·여행·나들이)을 지움. 사용자가 다녀온 맛집 후기만 (matjip-draft.mjs). 자동 원고의 맛집·카페는 아래처럼 생활·정보로
  if (post.issue === '연예') return '연예·방송';
  if (post.issue === '정책') return '이슈·뉴스';
  if (post.category === '생활보장') return careTopFor(post); // 2026-11-09 생활·보장 → 위 카테고리 3개 (하위 없이)
  return BLOG_CATEGORY[post.category] || post.category;
}
const OLD_CATEGORY = { '생활·정보': '생활정보', '생활·보장': '생활보장', '이슈·뉴스': '생활·정보', '연예·방송': '생활·정보',
  // 2026-11-09 위 카테고리 3개를 아직 안 만들었으면 예전 생활·보장으로
  '강팀장·일상': '맛집·나들이', // 2026-11-09 — 이름을 못 찾으면 예전 이름
  '보험금·실비': '생활·보장', '병원비·돌봄': '생활·보장', '지원금·제도': '생활·보장' };

/** 고른 카테고리 이름을 돌려준다 (못 고르면 null). 이슈 글은 예전 이름(생활·정보)으로 물러서지 않는다 —
 *  2026-11-03 사용자: 연예인 글이 생활 카테고리에 들어갔다 "카테고리에 맞게". 못 고르면 예약하지 않는다(reservePublish). */
async function pickCategory(page, editor, category, { noFallback = false } = {}) {
  try { await pickCategoryOnce(page, editor, category, true); return category; }
  catch {
    const old = OLD_CATEGORY[category];
    if (old && !noFallback) { warn(`카테고리 "${category}" 를 못 찾아 "${old}" 로 다시 해 봅니다`); try { await pickCategoryOnce(page, editor, old, true); return old; } catch { return null; } }
    return null;
  }
}

async function pickCategoryOnce(page, editor, category, rethrow) {
  // 맛집·카페(지금 '다녀온 곳')는 사용자가 직접 쓴다 — 자동 발행 이름은 blogCategory() 가 정한다
  let ok = true;
  const exact = [
    `[class*="option"] label:text-is("${category}")`,
    `[class*="category"] label:text-is("${category}")`,
    `[class*="option"] span:text-is("${category}")`,
    `[class*="category"] span:text-is("${category}")`,
  ];
  // 발행 패널은 글쓰기 iframe 안에 열린다. 바깥 페이지만 찾아서 10/2 에 5편 모두 실패했다 → 두 곳 다 찾는다
  try {
    await findAnywhere(page, editor, ['button[class*="selectbox_button"]', 'button:has-text("카테고리")'], { timeout: 3000 }).then((r) => r.loc.click());
    await sleep(500);
    await findAnywhere(page, editor, exact, { timeout: 3000 }).then((r) => r.loc.click());
    log(`카테고리: ${category}`);
  } catch {
    ok = false;
    warn(`카테고리 자동 선택 실패 (${category})${rethrow ? '' : ' — 기본 카테고리로 갑니다'}`);
    // 다음에 고칠 수 있게 카테고리 근처 요소를 기록한다 (HTML 덤프는 Drive 로 올리지 않으므로 로그에 남긴다)
    for (const [name, scope] of [['page', page], ['editor', editor]]) {
      const found = await scope.evaluate((cat) => {
        const out = [];
        for (const el of document.querySelectorAll('button, label, span, a, li, div')) {
          const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
          const cls = typeof el.className === 'string' ? el.className : '';
          const hit = (t === cat || t.startsWith('카테고리')) && t.length < 40 && el.children.length < 4;
          if (hit || /category|selectbox/i.test(cls)) out.push(`${el.tagName.toLowerCase()}.${cls.split(' ').slice(0, 2).join('.')} "${t.slice(0, 30)}"`);
          if (out.length >= 15) break;
        }
        return out;
      }, category).catch(() => []);
      log(`  진단(${name}): ${found.length ? found.join(' | ') : '없음'}`);
    }
    await page.keyboard.press('Escape').catch(() => {});
  }
  await sleep(400);
  const open = await findAnywhere(page, editor, RESERVE_RADIO, { timeout: 1500 }).then(() => true).catch(() => false);
  if (!open) {
    warn('발행 패널이 닫혀 다시 엽니다');
    await clickFirst(page, PUBLISH_OPEN, { timeout: 4000 }).catch(() => clickFirst(editor, PUBLISH_OPEN).catch(() => {}));
    await sleep(1200);
  }
  if (!ok && rethrow) throw new Error(`카테고리 없음: ${category}`);
}

/**
 * 발행 패널의 '주제'를 글에 맞게 고른다 (2026-10-26 — 고르지 않아 살림 글이 모두 '비즈니스·경제'로 들어갔다).
 * 주제 칸 → 목록에서 이름이 정확히 같은 항목 → (있으면) 그 목록 안의 '확인'. 다시 읽어 맞는지 로그에 남긴다.
 * 실패해도 멈추지 않는다 — 지금처럼 기본 주제로 간다. 발행·예약 단추는 건드리지 않는다.
 */
async function pickTopic(page, editor, post) {
  const topic = post.topic || topicFor(post);
  if (!topic) { warn(`주제 이름이 목록에 없어 고르지 않습니다 (topic: ${post.topic})`); return true; }
  // 주제 칸 글자(지금 고른 주제)를 읽는다 — '주제' 이름표 바로 옆 줄
  const readNow = async () => {
    for (const scope of editor === page.mainFrame() ? [page] : [editor, page]) {
      const t = await scope.evaluate(() => {
        for (const el of document.querySelectorAll('strong, span, dt, label, div')) {
          if ((el.textContent || '').trim() !== '주제' || el.children.length) continue;
          const row = el.parentElement;
          const txt = (row?.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt.length < 60) return txt.replace(/^주제\s*/, '');
        }
        return '';
      }).catch(() => '');
      if (t) return t;
    }
    return '';
  };
  const before = await readNow();
  if (before.includes(topic)) { log(`주제: ${topic} (이미 맞음)`); return true; }
  let stage = '';
  let ok = false;
  try {
    // 주제 칸 열기: 지금 주제 글자가 든 링크·단추. 2026-10-27·28 로그 — 칸은 단추가 아니라 '주제' 이름표 옆
    // a.link__… "비즈니스·경제 >" 라서 button 만 찾다 20편 모두 실패했다
    const cur = before.replace(/[>›\s]+$/, '').trim();
    const openSel = [
      cur ? `a[class*="link"]:has-text("${cur}")` : null,
      cur ? `a:has-text("${cur}")` : null,
      cur ? `button:has-text("${cur}")` : null,
      'button[class*="subject"]', 'button[class*="topic"]', '[class*="subject"] button', 'a[class*="subject"]',
    ].filter(Boolean);
    stage = '주제 칸 열기';
    await findAnywhere(page, editor, openSel, { timeout: 3000 }).then((r) => r.loc.click());
    await sleep(1000);
    const item = [
      `[class*="subject"] label:text-is("${topic}")`, `[class*="subject"] button:text-is("${topic}")`,
      `[class*="subject"] span:text-is("${topic}")`, `[class*="subject"] a:text-is("${topic}")`,
      `[class*="theme"] label:text-is("${topic}")`, `[class*="theme"] button:text-is("${topic}")`, `[class*="theme"] a:text-is("${topic}")`,
      `label:text-is("${topic}")`, `li button:text-is("${topic}")`, `li a:text-is("${topic}")`, `li label:text-is("${topic}")`,
      `button:text-is("${topic}")`, `a:text-is("${topic}")`,
    ];
    stage = `목록에서 ${topic}`;
    await findAnywhere(page, editor, item, { timeout: 3000 }).then((r) => r.loc.click());
    await sleep(500);
    // '주제 설정' 창의 '확인' (발행 단추는 '발행' 글자라 여기에 걸리지 않는다).
    // 2026-10-29 화면 — 라디오는 골라졌는데 확인을 못 눌러 창이 열린 채 남았고, 예약 단추를 못 찾아 2편이 임시저장으로 남았다
    stage = '주제 설정 확인';
    await findAnywhere(page, editor, TOPIC_LAYER_BTN('확인'), { timeout: 2500 }).then((r) => r.loc.click());
    await sleep(800);
    const after = await readNow();
    ok = after.includes(topic);
    if (ok) log(`주제: ${topic} (전: ${before || '?'})`);
    else warn(`주제를 ${topic} 로 바꿨는지 확인하지 못함 (화면: "${after || '?'}") — 기본 주제로 갈 수 있어요`);
  } catch (e) {
    warn(`주제 자동 선택 실패 (${stage}) — 기본 주제(${before || '?'})로 갑니다 (${topic}): ${e.message.split('\n')[0]}`);
    for (const [name, scope] of [['page', page], ['editor', editor]]) {
      const found = await scope.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('button, label, span, a, li, strong')) {
          // 본문 글자(se-…)·맞춤법 검사 칸(nspt)은 빼고, 발행 패널 쪽만 남긴다
          if (el.closest('.se-content, .se-main-container, [class*="nspt"], .se-toolbar')) continue;
          const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
          const cls = typeof el.className === 'string' ? el.className : '';
          if ((/주제|·/.test(t) && t.length < 30 && el.children.length < 3) || /subject|topic|theme/i.test(cls)) out.push(`${el.tagName.toLowerCase()}.${cls.split(' ').slice(0, 2).join('.')} "${t.slice(0, 25)}"`);
          if (out.length >= 30) break;
        }
        return out;
      }).catch(() => []);
      log(`  진단 주제(${name}): ${found.length ? found.join(' | ') : '없음'}`);
    }
    await dump(page, 'topic-fail');
  }
  // 주제 설정 창이 아직 열려 있으면 '취소'로 닫는다 — 열린 채 '발행' 단추를 다시 누르면 패널이 엉킨다
  await closeTopicLayer(page, editor);
  await sleep(400);
  const open = await findAnywhere(page, editor, RESERVE_RADIO, { timeout: 1500 }).then(() => true).catch(() => false);
  if (!open) {
    warn('발행 패널이 닫혀 다시 엽니다');
    await clickFirst(page, PUBLISH_OPEN, { timeout: 4000 }).catch(() => clickFirst(editor, PUBLISH_OPEN).catch(() => {}));
    await sleep(1200);
  }
  return ok;
}

/** '주제 설정' 창 안의 단추 (확인·취소). 창 제목 글자에서 단추가 든 가장 가까운 조상으로 올라가 찾는다 */
const TOPIC_LAYER_BTN = (name) => [
  `xpath=//*[normalize-space(text())="주제 설정"]/ancestor::*[.//button[normalize-space(.)="${name}"]][1]//button[normalize-space(.)="${name}"]`,
  `[class*="subject"] button:text-is("${name}")`,
  `[class*="layer"] button:text-is("${name}")`,
];
const TOPIC_LAYER_TITLE = ['xpath=//*[normalize-space(text())="주제 설정"]'];

async function closeTopicLayer(page, editor) {
  const still = await findAnywhere(page, editor, TOPIC_LAYER_TITLE, { timeout: 600 }).then(() => true).catch(() => false);
  if (!still) return;
  warn('주제 설정 창이 열려 있어 취소로 닫습니다');
  await findAnywhere(page, editor, TOPIC_LAYER_BTN('취소'), { timeout: 1500 }).then((r) => r.loc.click())
    .catch(() => page.keyboard.press('Escape').catch(() => {}));
  await sleep(600);
}

/** 인용구 바로 아래 빈 문단의 화면 위치. 없으면 null */
function blankAfterQuote(i) {
  const q = [...document.querySelectorAll('.se-component.se-quotation')][i];
  const next = q && q.nextElementSibling;
  if (!next || !next.classList.contains('se-text')) return null;
  const ps = [...next.querySelectorAll('.se-text-paragraph')];
  if (!ps.length || ps[0].textContent.replace(/\u200b/g, '').trim()) return null;
  // 빈 문단 뒤에 같은 덩어리 안 글 줄이 있어야 Delete 로 당겨 붙일 수 있다
  if (ps.length < 2) return null;
  ps[0].scrollIntoView({ block: 'center' });
  const r = ps[0].getBoundingClientRect();
  return { x: r.left + 4, y: r.top + r.height / 2 };
}

/** 인용구마다 바로 아래 빈 문단을 지운다. 빈 문단에 커서를 두고 Delete — 다음 줄이 올라붙는다. */
async function removeBlankAfterQuotes(page, editor) {
  const n = await editor.evaluate(() => document.querySelectorAll('.se-component.se-quotation').length).catch(() => 0);
  let removed = 0, left = 0;
  for (let i = 0; i < n; i++) {
    let at = await editor.evaluate(blankAfterQuote, i).catch(() => null);
    if (!at) continue;
    await sleep(200);
    at = await editor.evaluate(blankAfterQuote, i).catch(() => null); // 스크롤 뒤 다시 잰다
    if (!at) continue;
    const before = await snapshot(editor);
    const off = await frameOffset(page, editor);
    await page.mouse.click(off.x + at.x, off.y + at.y);
    await sleep(200);
    await page.keyboard.press('Delete');
    await sleep(350);
    const lost = lostLines(before, await snapshot(editor));
    const still = await editor.evaluate(blankAfterQuote, i).catch(() => null);
    if (lost.length) {
      const back = await undoUntilRestored(page, editor, before);
      if (!back) throw new Error(`인용구 아래 빈 줄을 지우다 글이 사라졌고 되돌리지 못했습니다: ${lost.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
      left++;
    } else if (still) left++;
    else removed++;
  }
  return { removed, left };
}

/**
 * 인용구·그림 바로 위/아래의 빈 문단 화면 위치. 없으면 null.
 * [sel, i, side] — side 'before' 는 앞 글 덩어리의 마지막 빈 줄, 'after' 는 뒤 글 덩어리의 첫 빈 줄.
 * 그 덩어리에 글 줄이 하나도 없으면(빈 줄 하나뿐) 지울 수 없으니 null.
 */
function blankBeside([sel, i, side]) {
  const c = [...document.querySelectorAll(sel)][i];
  const sib = c && (side === 'after' ? c.nextElementSibling : c.previousElementSibling);
  if (!sib || !sib.classList.contains('se-text')) return null;
  const ps = [...sib.querySelectorAll('.se-text-paragraph')];
  if (ps.length < 2) return null;
  const p = side === 'after' ? ps[0] : ps[ps.length - 1];
  if (p.textContent.replace(/\u200b/g, '').trim()) return null;
  p.scrollIntoView({ block: 'center' });
  const r = p.getBoundingClientRect();
  return { x: r.left + 4, y: r.top + r.height / 2 };
}

const QUOTE_SEL = '.se-component.se-quotation';
const IMAGE_SEL = '.se-component.se-image';

/**
 * 인용구·그림 위아래 빈 줄을 지운다 (사용자 지시 2026-10-02: 그림 위·아래, 소제목 위에 빈 줄이 남는다).
 * 위쪽 빈 줄은 Backspace(앞 줄 끝으로 붙음), 아래쪽 빈 줄은 Delete(다음 줄이 올라붙음).
 * 지운 뒤 다른 글이 사라졌으면 되돌리고 그 자리는 그대로 둔다.
 */
async function removeBlanksBeside(page, editor, sel, side) {
  const n = await editor.evaluate((s) => document.querySelectorAll(s).length, sel).catch(() => 0);
  let removed = 0, left = 0;
  for (let i = 0; i < n; i++) {
    for (let tries = 0; tries < 3; tries++) { // 빈 줄이 두 줄일 수도 있다
      let at = await editor.evaluate(blankBeside, [sel, i, side]).catch(() => null);
      if (!at) break;
      await sleep(200);
      at = await editor.evaluate(blankBeside, [sel, i, side]).catch(() => null); // 스크롤 뒤 다시 잰다
      if (!at) break;
      const before = await snapshot(editor);
      const off = await frameOffset(page, editor);
      await page.mouse.click(off.x + at.x, off.y + at.y);
      await sleep(200);
      await page.keyboard.press(side === 'after' ? 'Delete' : 'Backspace');
      await sleep(350);
      const lost = lostLines(before, await snapshot(editor));
      if (lost.length) {
        const back = await undoUntilRestored(page, editor, before);
        if (!back) throw new Error(`빈 줄을 지우다 글이 사라졌고 되돌리지 못했습니다: ${lost.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
        left++;
        break;
      }
      removed++;
    }
  }
  return { removed, left };
}

/** "[이미지 N] 설명" 표시 줄을 지우고 그 자리에 그림 파일을 넣는다. */
// ---------------------------------------------------------------- 본문 지킴이
const PLACEHOLDERS = new Set(['사진 설명을 입력하세요.', '출처 입력', '내용을 입력하세요.']);
/** 본문(인용구 포함)의 글 줄 목록 */
const snapshot = (editor) => editor.evaluate(() => {
  const root = document.querySelector('.se-main-container') || document.querySelector('.se-content') || document.body;
  return [...root.querySelectorAll('.se-text-paragraph')].filter((p) => !p.closest('.se-documentTitle'))
    .map((p) => p.textContent.replace(/​/g, '').trim()).filter(Boolean);
});
/** before 에서 removed 만 빠졌는지. 다른 줄이 사라졌으면 그 줄들을 돌려준다 */
function lostLines(before, after, removed = []) {
  const pool = new Map();
  after.filter((t) => !PLACEHOLDERS.has(t)).forEach((t) => pool.set(t, (pool.get(t) || 0) + 1));
  const skip = new Map(); removed.forEach((t) => skip.set(t, (skip.get(t) || 0) + 1));
  const lost = [];
  for (const t of before) {
    if (PLACEHOLDERS.has(t)) continue;
    if ((skip.get(t) || 0) > 0) { skip.set(t, skip.get(t) - 1); continue; }
    const k = pool.get(t) || 0;
    if (k > 0) pool.set(t, k - 1); else lost.push(t);
  }
  return lost;
}
/** 다른 줄이 사라졌으면 Ctrl+Z 로 되돌려 본다 (최대 4번). 되돌렸으면 true */
async function undoUntilRestored(page, editor, before, tries = 4) {
  for (let i = 0; i < tries; i++) {
    await page.keyboard.press('Control+z');
    await sleep(500);
    if (!lostLines(before, await snapshot(editor)).length) return true;
  }
  return false;
}

/** 에디터 커서를 text 줄의 끝에 둔다. 진짜 마우스 클릭이라 에디터가 커서 위치를 정확히 안다. */
async function caretAtEnd(page, editor, text) {
  const loc = await locateText(editor, text, 0);
  if (!loc.found || !loc.rects?.length) return false;
  await sleep(200);
  const again = await locateText(editor, text, 0);
  const off = await frameOffset(page, editor);
  const last = again.rects[again.rects.length - 1];
  await page.mouse.click(off.x + last.right - 1, off.y + (last.top + last.bottom) / 2);
  await sleep(250);
  await page.keyboard.press('End');
  await sleep(150);
  return true;
}

/**
 * "[이미지 N]" 표시 줄을 지우고 그 자리에 그림 파일을 넣는다.
 * 2026-10-01: 화면 밖에서 만든 선택(DOM 선택)으로 지우니 에디터가 다른 범위를 지워 20줄이 사라졌다.
 * 이제 마우스로 줄 끝을 누르고 Shift+Home → Backspace 로, 에디터가 직접 아는 선택만 쓴다.
 * 매 단계 다른 줄이 사라지지 않았는지 보고, 사라졌으면 되돌린 뒤 실패로 멈춘다.
 */
async function insertImageAt(page, editor, label, file) {
  const count = () => editor.locator('.se-component.se-image, .se-module-image').count();
  const before = await count();
  const snap0 = await snapshot(editor);

  if (!(await caretAtEnd(page, editor, label))) return { ok: false, why: '표시 줄을 찾지 못함' };
  await page.keyboard.press('Shift+Home');
  await sleep(200);
  await page.keyboard.press('Backspace');
  await sleep(400);
  let snap1 = await snapshot(editor);
  let lost = lostLines(snap0, snap1, [label]);
  if (lost.length) {
    const back = await undoUntilRestored(page, editor, snap0);
    return { ok: false, why: `표시 줄을 지우다 다른 글 ${lost.length}줄이 같이 지워져 ${back ? '되돌림' : '되돌리지 못함'}`, lost: back ? null : lost };
  }
  if (snap1.includes(label)) return { ok: false, why: '표시 줄이 지워지지 않음 (그대로 둠)' };

  let chosen = false;
  try {
    const btn = await findFirst(editor, TOOLBAR.image, { timeout: 4000 });
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 8000 }),
      btn.loc.click(),
    ]);
    await chooser.setFiles(file);
    chosen = true;
  } catch (e) {
    try {
      const input = editor.locator('input[type="file"]').first();
      if (await input.count()) { await input.setInputFiles(file); chosen = true; }
    } catch { /* 아래에서 실패 처리 */ }
    if (!chosen) {
      // 표시 줄을 되살린다. 2026-11-11 철거 11/12 글: 파일 선택 창 대기 시간 초과 뒤 커서가 에디터 밖이라
      // 글자가 들어가지 않아, 다시 시도가 '표시 줄을 찾지 못함'으로 끝나 예약을 못 했다 → 안 되살아났으면 되돌리기로 살린다.
      await page.keyboard.press('Escape').catch(() => {});
      await sleep(300);
      if (!(await snapshot(editor)).includes(label)) {
        await page.keyboard.insertText(label);
        await sleep(400);
        if (!(await snapshot(editor)).includes(label)) await undoUntilRestored(page, editor, snap0);
      }
      return { ok: false, why: `사진 버튼/파일 선택 실패 — ${e.message.split('\n')[0]}` };
    }
  }

  const deadline = Date.now() + 40000;
  while (Date.now() < deadline) {
    if ((await count()) > before) {
      await sleep(1000);
      lost = lostLines(snap1, await snapshot(editor));
      if (lost.length) {
        const back = await undoUntilRestored(page, editor, snap1);
        return { ok: false, why: `그림을 넣으며 다른 글 ${lost.length}줄이 사라져 ${back ? '되돌림' : '되돌리지 못함'}`, lost: back ? null : lost };
      }
      return { ok: true };
    }
    await sleep(500);
  }
  return { ok: false, why: '업로드가 40초 안에 끝나지 않음 (화면 확인 필요)' };
}

/**
 * 그림마다 오른쪽 아래 'AI 활용 설정' 스위치를 켠다 (2026-11-14 사용자 — "앞으로 다 넣어줘, 저렇게 활용표기해야 할 것 같아".
 * 네이버 가이드: 생성형 AI 를 쓴 문서는 그 사실을 밝히라고 권고). 실제 화면에서 처음 쓰는 스위치라 상태를 읽을 수 있을 때만 누르고,
 * 누른 뒤 다시 읽어 켜졌는지 확인한다. 상태를 못 읽으면 누르지 않고 화면을 남긴다(ai-toggle 덤프) — 이 단계 때문에 발행이 멈추지는 않는다.
 */
async function setAiUsage(page, editor) {
  // 2026-11-21: 11/21·11/22 예약 20편 모두 '스위치 못 찾음' — 실제 화면 모양은
  // <div class="se-set-ai-mark-button"><p class="se-set-ai-mark-button-text">AI 활용 설정</p><button class="se-set-ai-mark-button-toggle">.
  // 그림을 고르지 않으면 숨어 있어 innerText 가 비어 글자로 못 찾았다 → 이 단추를 직접 찾고(글자는 textContent 로), 숨어 있으면 그림을 눌러 보이게 한다.
  const read = () => editor.evaluate(() => {
    const ON = /(^|[\s_-])(on|checked|active|is-on|selected|activated)($|[\s_-])/i;
    const OFF = /(^|[\s_-])(off|unchecked|inactive)($|[\s_-])/i;
    const imgs = [...document.querySelectorAll('.se-component.se-image')];
    return imgs.map((im, i) => {
      let scope = im.querySelector('.se-set-ai-mark-button-toggle');
      const known = !!scope;
      if (!scope) {
        const cands = [...im.querySelectorAll('button, label, [role="switch"], [role="checkbox"], [aria-checked], [aria-pressed], input[type="checkbox"], span, div, p')]
          .filter((e) => /AI\s*활용/.test((e.textContent || e.getAttribute('aria-label') || '').trim()) && (e.textContent || '').length < 30);
        const el = cands[cands.length - 1] || null;
        if (!el) return { i, found: false };
        scope = el.closest('.se-set-ai-mark-button')?.querySelector('button') || el.closest('button, label, [role="switch"], [role="checkbox"]') || el;
      }
      const wrap = scope.closest('.se-set-ai-mark-button') || scope;
      const box = wrap.querySelector('input[type="checkbox"]');
      let on = null;
      const aria = scope.getAttribute('aria-checked') ?? scope.getAttribute('aria-pressed') ?? wrap.querySelector('[aria-checked]')?.getAttribute('aria-checked');
      const cls = [wrap, ...wrap.querySelectorAll('*')].map((e) => (typeof e.className === 'string' ? e.className : '')).join(' ');
      if (aria === 'true' || aria === 'false') on = aria === 'true';
      else if (box) on = !!box.checked;
      else if (ON.test(cls)) on = true;
      else if (OFF.test(cls)) on = false;
      else if (known) on = false; // 알려진 단추에 켜짐 표시(클래스·aria)가 없으면 꺼진 것으로 본다 — 누른 뒤 다시 읽어 확인한다
      scope.setAttribute('data-sg-ai', String(i));
      const r = scope.getBoundingClientRect();
      // 2026-12-03: 12/2 14:35 실행부터 20편 모두 '상태 못 읽음' — 로그에 단추 앞부분만 남아 속을 못 봤다 → 단추 자체의 속(html)을 남긴다
      return { i, found: true, on, known, cls, visible: r.width > 0 && r.height > 0, html: wrap.outerHTML.slice(0, 300), inner: scope.outerHTML.slice(0, 400) };
    });
  }).catch(() => []);
  const first = await read();
  const res = { total: first.length, on: 0, turned: 0, unknown: 0, missing: 0 };
  for (const r of first) {
    if (!r.found) { res.missing++; continue; }
    if (r.on === true) { res.on++; continue; }
    if (r.on === null) { res.unknown++; continue; }
    if (!r.visible) {
      // 그림을 눌러 골라야 단추가 보인다
      await editor.locator('.se-component.se-image').nth(r.i).locator('img').first().click({ timeout: 4000 }).catch(() => {});
      await sleep(500);
    }
    const loc = editor.locator(`[data-sg-ai="${r.i}"]`).first();
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.hover({ force: true }).catch(() => {});
    await loc.click({ timeout: 4000 }).catch(() => loc.click({ force: true, timeout: 4000 }).catch(() => {}));
    await sleep(600);
    let again = (await read())[r.i];
    if (again && again.on !== true) {
      // 단추가 눌림을 안 받으면(12/2~ 모양이 바뀐 듯) 감싼 칸·글자를 눌러 본다
      for (const sel of ['.se-set-ai-mark-button-text', '.se-set-ai-mark-button']) {
        const alt = editor.locator('.se-component.se-image').nth(r.i).locator(sel).first();
        await alt.click({ timeout: 3000 }).catch(() => alt.click({ force: true, timeout: 3000 }).catch(() => {}));
        await sleep(600);
        again = (await read())[r.i];
        if (again && again.on === true) break;
      }
    }
    if (again && again.on === true) { res.turned++; res.on++; }
    else {
      res.unknown++;
      // 클래스가 바뀌었는데 켜짐 표시를 못 읽은 경우: 다음에 고칠 수 있게 바뀐 모양을 남긴다
      if (again && !res.after) res.after = again.inner || again.html;
    }
  }
  await page.keyboard.press('Escape').catch(() => {});
  if (res.unknown || res.missing) { await dump(page, 'ai-toggle'); const f = first.find((r) => r.found && r.on !== true); res.sample = f?.inner || f?.html || ''; }
  return res;
}

/**
 * 글 맨 끝(닫는 인사 아래)에 "▶ 함께 보면 좋은 글" 과 내 지난 글 링크 1~2개를 넣는다 (2026-10-07 사용자 승인).
 * 2026-10-08: 가짜 붙여넣기(스크립트가 만든 paste 이벤트)는 에디터가 카드로 바꾸지 않아 주소가 '글자'로만 들어갔다
 * (사용자: "링크가 글자로 붙으면 클릭도 안 된다", "링크 카드로 넣어줘"). 그래서 카드가 될 때까지 두 가지를 차례로 해 본다:
 *   ① 진짜 붙여넣기 — 주소를 클립보드에 복사(Ctrl+C)해 두고 에디터에서 Ctrl+V → 에디터가 링크 카드로 바꾼다
 *   ② 도구 막대 '링크' 단추 → 주소 입력 → 확인 (링크 카드)
 * 둘 다 안 되면 그 줄을 지운다 (글자 링크로 대신하지 않는다 — 사용자는 카드를 원한다). 눌리는 링크가 하나도 없으면 "함께 보면 좋은 글" 제목 줄까지 지운다 — 주소 글자만 남기지 않는다.
 * 다른 줄이 하나라도 사라지면 되돌리고 링크 없이 간다 — 이 단계 때문에 발행이 멈추지는 않는다.
 */
const OGLINK_SEL = '.se-component.se-oglink, .se-module-oglink';
const RELATED_HEAD = '▶ 함께 보면 좋은 글';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const RELATED_SEL = {
  ogButton: ['button.se-oglink-toolbar-button', 'button[data-name="oglink"]', 'button[data-log="dot.link"]'],
  ogInput: ['.se-popup-oglink input', 'input.se-popup-oglink-input', '.se-popup input[placeholder*="URL"]', '.se-popup input[type="text"]'],
  ogSearch: ['.se-popup-oglink button.se-popup-oglink-button', '.se-popup-oglink button[class*="search"]'],
  ogConfirm: ['.se-popup-oglink button.se-popup-button-confirm', '.se-popup button.se-popup-button-confirm', '.se-popup-oglink button:has-text("확인")'],
  };
/** 주소를 진짜 클립보드에 넣는다: 에디터 밖 임시 입력칸에 쓰고 Ctrl+A, Ctrl+C (진짜 키 입력이라 권한 없이 복사된다) */
async function copyToClipboard(page, text) {
  const ok = await page.evaluate(() => {
    const ta = document.createElement('textarea');
    ta.id = '__sg_clip'; ta.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:40px;opacity:0.01;z-index:2147483647';
    document.body.appendChild(ta); ta.focus();
    return document.activeElement === ta;
  });
  if (!ok) { await page.evaluate(() => document.getElementById('__sg_clip')?.remove()); return false; }
  await page.keyboard.insertText(text); await sleep(150);
  await page.keyboard.press(`${MOD}+a`); await sleep(100);
  await page.keyboard.press(`${MOD}+c`); await sleep(200);
  return page.evaluate((t) => { const ta = document.getElementById('__sg_clip'); const v = ta?.value; ta?.remove(); return v === t; }, text);
}
/**
 * 이 글(logNo)로 가는 눌리는 링크 수: 카드 안 링크 + 글자 링크.
 * 2026-10-09: 편집 화면의 카드에는 logNo 가 담긴 a 태그·data-url 이 없어(화면엔 'blog.naver.com' 만 보임) 카드가 생겨도 못 알아봤다 →
 * 실패로 보고 제목 줄만 지워 카드가 제목 없이 남았다(10/9 네이버 4편). 그래서 본문 안 링크 카드 '전체 수'를 세고(`all`),
 * 한 번에 카드 하나씩 넣으므로 늘어나면 그게 방금 넣은 카드다.
 */
const linksTo = (editor, logNo) => editor.evaluate((no) => {
  const root = document.querySelector('.se-main-container') || document.querySelector('.se-content') || document.body;
  const a = [...root.querySelectorAll('a[href]')].filter((x) => x.href.includes(no));
  const comps = [...root.querySelectorAll('.se-component')].filter((c) =>
    /oglink/.test(c.className) || c.querySelector('[class*="oglink"]'));
  const card = comps.filter((c) =>
    c.querySelector(`a[href*="${no}"]`) || (c.getAttribute('data-url') || '').includes(no) || c.textContent.includes(no)).length;
  return { anchors: a.length, cards: card, all: comps.length };
}, logNo);
const clickableNow = async (editor, logNo, base) => {
  const n = await linksTo(editor, logNo);
  return n.cards > base.cards || n.all > base.all;
};
/** 지금 줄의 글자를 지운다 (빈 줄은 그대로 둔다 — 빈 줄에서 Backspace 를 누르면 윗줄이 지워질 수 있다) */
async function clearCurrentLine(page, editor, url, logNo) {
  for (let i = 0; i < 3; i++) {
    const t = (await snapshot(editor)).find((x) => x.includes(logNo) || x === url);
    if (!t) return;
    if (!(await caretAtEnd(page, editor, t))) return;
    await page.keyboard.press('Shift+Home'); await sleep(150);
    await page.keyboard.press('Backspace'); await sleep(300);
  }
}
async function waitClickable(editor, logNo, base, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await clickableNow(editor, logNo, base)) return true; await sleep(500); }
  return false;
}
/** 링크 카드 하나를 제목 줄 바로 아래에 넣는다. 어떤 방법으로 됐는지 돌려준다 (없으면 how: null) */
async function addOneRelated(page, editor, l) {
  const base = await linksTo(editor, l.logNo);
  // ① 진짜 붙여넣기
  const copied = await copyToClipboard(page, l.url).catch(() => false);
  if (!(await caretAtEnd(page, editor, RELATED_HEAD))) return { how: null, why: '제목 줄을 찾지 못함' };
  await page.keyboard.press('Enter'); await sleep(300);
  await resetToggles(editor);
  if (copied) {
    await page.keyboard.press(`${MOD}+v`);
    if (await waitClickable(editor, l.logNo, base, 12000)) {
      // 카드가 생기고 주소 글자가 남았으면 지운다
      await clearCurrentLine(page, editor, l.url, l.logNo);
      return { how: '카드(붙여넣기)' };
    }
    await clearCurrentLine(page, editor, l.url, l.logNo);
  } else log('클립보드 복사가 안 돼 붙여넣기는 건너뜀');
  // ② 도구 막대 '링크' 단추 (커서는 제목 아래 빈 줄)
  try {
    if (!(await caretAtEnd(page, editor, RELATED_HEAD))) throw new Error('제목 줄 없음');
    await page.keyboard.press('ArrowDown'); await sleep(200);
    await clickFirst(editor, RELATED_SEL.ogButton, { timeout: 3000 });
    const { loc: input } = await findAnywhere(page, editor, RELATED_SEL.ogInput, { timeout: 4000 });
    await input.fill(l.url); await sleep(200);
    await input.press('Enter'); await sleep(1500);
    try { (await findAnywhere(page, editor, RELATED_SEL.ogSearch, { timeout: 800 })).loc.click(); await sleep(1500); } catch { /* Enter 로 검색됨 */ }
    const { loc: ok } = await findAnywhere(page, editor, RELATED_SEL.ogConfirm, { timeout: 8000 });
    await ok.click();
    if (await waitClickable(editor, l.logNo, base, 8000)) return { how: '카드(링크 단추)' };
  } catch (e) { log(`링크 단추로 넣기 안 됨: ${e.message.split('\n')[0]}`); }
  await page.keyboard.press('Escape').catch(() => {}); await sleep(300);
  await clearCurrentLine(page, editor, l.url, l.logNo);
  // 실패: 그 줄(제목 글자·주소 글자)을 지운다
  for (let i = 0; i < 3; i++) {
    const t = (await snapshot(editor)).find((x) => x === l.title || x.includes(l.logNo));
    if (!t || !(await caretAtEnd(page, editor, t))) break;
    await page.keyboard.press('Shift+Home'); await sleep(150);
    await page.keyboard.press('Backspace'); await sleep(300);
  }
  return { how: null, why: '붙여넣기·링크 단추 모두 카드가 안 생김' };
}
async function addRelatedLinks(page, editor, post, links) {
  const lastLine = [...post.blocks].reverse().find((b) => b.type !== 'image')?.lines.slice(-1)[0]?.t;
  if (!lastLine) return { ok: false, why: '마지막 줄을 모름' };
  const snap0 = await snapshot(editor);
  if (!(await caretAtEnd(page, editor, lastLine))) return { ok: false, why: '마지막 줄을 찾지 못함' };
  await page.keyboard.press('Enter'); await sleep(250);
  await page.keyboard.press('Enter'); await sleep(250);
  await resetToggles(editor);
  await page.keyboard.insertText(RELATED_HEAD);
  await sleep(300);
  let made = 0, cards = 0;
  // 제목 줄 바로 아래에 차례로 끼워 넣으므로 뒤에서부터 넣어야 원고 순서가 된다
  for (const l of [...links].reverse()) {
    const r = await addOneRelated(page, editor, l);
    if (r.how) { made++; cards++; log(`✓ ${r.how}: ${l.title}`); }
    else warn(`✗ 링크 카드를 만들지 못해 뺐어요 (${r.why}): ${l.title}`);
    await sleep(500);
  }
  if (!made) {
    // 링크가 하나도 없으면 제목 줄과 그 위 빈 줄을 지운다
    if (await caretAtEnd(page, editor, RELATED_HEAD)) {
      await page.keyboard.press('Shift+Home'); await sleep(150);
      await page.keyboard.press('Backspace'); await sleep(250);
      await page.keyboard.press('Backspace'); await sleep(250);
      await page.keyboard.press('Backspace'); await sleep(250);
    }
  }
  const after = await snapshot(editor);
  const lost = lostLines(snap0, after);
  if (lost.length) {
    const back = await undoUntilRestored(page, editor, snap0, 30);
    return { ok: false, why: `다른 글 ${lost.length}줄이 사라져 ${back ? '되돌림' : '되돌리지 못함'}`, lost: back ? null : lost };
  }
  // 주소가 글자로만 남은 줄이 있으면 실패로 본다 (눌리지 않는 주소는 남기지 않는다)
  const plain = after.filter((t) => links.some((l) => t.includes(l.logNo)) && /https?:\/\//.test(t));
  if (plain.length) warn(`주소 글자 줄이 남았어요: ${plain.join(' / ')}`);
  if (!made) return { ok: false, why: '링크 카드를 하나도 만들지 못해 "함께 보면 좋은 글"을 뺐어요' };
  return { ok: true, made, cards };
}

/**
 * 출처 ① 글의 원문 주소를 출처 줄("(2026년 10월 기준…)") 바로 아래에 링크 카드로 넣는다 (2026-10-19 원고부터 — STATUS "시험 순서" 출처 원문 링크).
 * 함께 보면 좋은 글과 같은 방법(진짜 붙여넣기 → 링크 단추)이고, 카드가 안 되면 그 줄을 지운다 — 주소 글자만 남기지 않는다 (2026-10-08 사용자 지시).
 * 다른 줄이 사라지면 되돌린다. 이 단계 때문에 발행이 멈추지는 않는다.
 */
function sourceAnchor(post) {
  const b = post.blocks.find((x) => x.type !== 'image' && x.lines.some((l) => /확인한 정보를 바탕으로/.test(l.t)));
  return b?.lines.slice(-1)[0]?.t || null;
}
async function addOneSource(page, editor, anchor, url) {
  const base = await linksTo(editor, url);
  const copied = await copyToClipboard(page, url).catch(() => false);
  if (!(await caretAtEnd(page, editor, anchor))) return { how: null, why: '출처 줄을 찾지 못함' };
  await page.keyboard.press('Enter'); await sleep(300);
  await resetToggles(editor);
  if (copied) {
    await page.keyboard.press(`${MOD}+v`);
    if (await waitClickable(editor, url, base, 12000)) { await clearCurrentLine(page, editor, url, url); return { how: '카드(붙여넣기)' }; }
    await clearCurrentLine(page, editor, url, url);
  } else log('클립보드 복사가 안 돼 붙여넣기는 건너뜀');
  try {
    if (!(await caretAtEnd(page, editor, anchor))) throw new Error('출처 줄 없음');
    await page.keyboard.press('ArrowDown'); await sleep(200);
    await clickFirst(editor, RELATED_SEL.ogButton, { timeout: 3000 });
    const { loc: input } = await findAnywhere(page, editor, RELATED_SEL.ogInput, { timeout: 4000 });
    await input.fill(url); await sleep(200);
    await input.press('Enter'); await sleep(1500);
    try { (await findAnywhere(page, editor, RELATED_SEL.ogSearch, { timeout: 800 })).loc.click(); await sleep(1500); } catch { /* Enter 로 검색됨 */ }
    const { loc: ok } = await findAnywhere(page, editor, RELATED_SEL.ogConfirm, { timeout: 8000 });
    await ok.click();
    if (await waitClickable(editor, url, base, 8000)) return { how: '카드(링크 단추)' };
  } catch (e) { log(`링크 단추로 넣기 안 됨: ${e.message.split('\n')[0]}`); }
  await page.keyboard.press('Escape').catch(() => {}); await sleep(300);
  await clearCurrentLine(page, editor, url, url);
  return { how: null, why: '붙여넣기·링크 단추 모두 카드가 안 생김' };
}
async function addSourceLinks(page, editor, post) {
  const anchor = sourceAnchor(post);
  if (!anchor) return { ok: false, why: '출처 ① 줄이 원고에 없음' };
  const snap0 = await snapshot(editor);
  let made = 0;
  // 출처 줄 바로 아래에 차례로 끼워 넣으므로 뒤에서부터 넣어야 원고 순서가 된다
  for (const url of [...post.sourceUrls].reverse()) {
    const r = await addOneSource(page, editor, anchor, url);
    if (r.how) { made++; log(`✓ ${r.how}: ${url}`); }
    else warn(`✗ 출처 링크 카드를 만들지 못해 뺐어요 (${r.why}): ${url}`);
    await sleep(500);
  }
  const after = await snapshot(editor);
  const lost = lostLines(snap0, after);
  if (lost.length) {
    const back = await undoUntilRestored(page, editor, snap0, 30);
    return { ok: false, why: `다른 글 ${lost.length}줄이 사라져 ${back ? '되돌림' : '되돌리지 못함'}`, lost: back ? null : lost };
  }
  const plain = after.filter((t) => post.sourceUrls.some((u) => t.includes(u)));
  if (plain.length) warn(`출처 주소 글자 줄이 남았어요: ${plain.join(' / ')}`);
  if (!made) return { ok: false, why: '출처 링크 카드를 하나도 만들지 못함' };
  return { ok: true, made };
}

/**
 * 쇼핑 커넥트 글(원고 brandconnect:, 2026-10-26 사용자): "▶ 네이버쇼핑에서 ○○ 보기" 줄 바로 아래에 상품 링크 카드를 넣는다.
 * 출처 링크와 같은 방법(진짜 붙여넣기 → 링크 단추). 카드가 안 되면 그 줄과 대가성 문구를 지워 보통 글로 남긴다 —
 * 링크 없는 글에 "수수료를 제공받습니다"만 남지 않게. 다른 줄이 사라지면 되돌린다. 이 단계 때문에 발행이 멈추지는 않는다.
 */
async function deleteLine(page, editor, text) {
  if (!(await caretAtEnd(page, editor, text))) return false;
  await page.keyboard.press('Shift+Home'); await sleep(150);
  await page.keyboard.press('Backspace'); await sleep(300);
  return !(await snapshot(editor)).includes(text);
}
async function addShopLink(page, editor, shop) {
  const snap0 = await snapshot(editor);
  const r = await addOneSource(page, editor, shop.anchor, shop.link.url);
  if (r.how) {
    const lost = lostLines(snap0, await snapshot(editor));
    if (!lost.length) return { ok: true, how: r.how };
    const back = await undoUntilRestored(page, editor, snap0, 30);
    return { ok: false, why: `다른 글 ${lost.length}줄이 사라져 ${back ? '되돌림' : '되돌리지 못함'}`, lost: back ? null : lost, removed: [] };
  }
  const removed = [];
  for (const t of [shop.anchor, ...SHOP_DISCLOSURE]) if (await deleteLine(page, editor, t)) removed.push(t);
  const lost = lostLines(snap0, await snapshot(editor), removed);
  if (lost.length) {
    const back = await undoUntilRestored(page, editor, snap0, 30);
    return { ok: false, why: `${r.why} — 줄을 지우다 다른 글 ${lost.length}줄이 사라져 ${back ? '되돌림' : '되돌리지 못함'}`, lost: back ? null : lost, removed: back ? [] : removed };
  }
  return { ok: false, why: r.why, removed };
}

// ---------------------------------------------------------------- 맛집 지도 ('장소')
/**
 * "[지도]" 줄을 지우고 그 자리에 네이버 '장소' 지도를 넣는다 (2026-11-04 사용자가 알려 준 순서):
 *   도구 막대 '장소'(초록 핀) → 위 칸에 가게 이름 → 왼쪽 결과에서 그 가게의 [+ 추가] → 아래 [확인]
 * 결과가 여럿이면(예: 불란서찐빵 / 불란서찐빵 핑크점) 이름에 검색어가 있고 주소에 place.addr 이 들어 있는 곳 하나만 고른다.
 * 실제 화면을 아직 스크립트로 본 적이 없어 선택자는 후보 배열이다 — 못 찾으면 창을 닫고 [지도] 줄을 되살린다(덤프 place-*).
 */
const MAP_LABEL = '[지도]';
const PLACE_SEL = {
  button: ['button.se-map-toolbar-button', 'button[data-name="map"]', 'button[data-log="dot.map"]', 'button[class*="map-toolbar"]', 'button:has-text("장소")'],
  input: ['.se-popup-placesMap input[type="text"]', '.se-place-search-input', 'input[placeholder*="장소"]', 'input[placeholder*="검색"]', '.se-popup input[type="text"]'],
  confirm: ['.se-popup-placesMap button.se-popup-button-confirm', '.se-popup button.se-popup-button-confirm', '.se-popup button:has-text("확인")', 'button:has-text("확인")'],
  close: ['.se-popup-placesMap button.se-popup-close-button', '.se-popup button.se-popup-close-button', '.se-popup-placesMap button[class*="close"]', '.se-popup button[class*="close"]', '.se-popup button[aria-label*="닫기"]', '.se-popup-placesMap [class*="close"]'],
};
const PLACE_MAP_SEL = '.se-component.se-placesMap, .se-component.se-map, .se-module-map, .se-component[class*="placesMap"]';

async function addPlaceMap(page, editor, place) {
  const maps = () => editor.locator(PLACE_MAP_SEL).count();
  const before = await maps();
  const snap0 = await snapshot(editor);
  if (!(await caretAtEnd(page, editor, MAP_LABEL))) return { ok: false, why: `"${MAP_LABEL}" 줄을 찾지 못함` };
  await page.keyboard.press('Shift+Home'); await sleep(200);
  await page.keyboard.press('Backspace'); await sleep(400);
  const lost = lostLines(snap0, await snapshot(editor), [MAP_LABEL]);
  if (lost.length) {
    const back = await undoUntilRestored(page, editor, snap0);
    return { ok: false, why: `줄을 지우다 다른 글 ${lost.length}줄이 지워져 ${back ? '되돌림' : '되돌리지 못함'}`, lost: back ? null : lost };
  }
  const giveUp = async (why) => {
    await dump(page, 'place-fail');
    // 창을 꼭 닫는다 — 2026-11-04 16:15 창 뒤 어두운 막(se-popup-dim)이 남아 저장 버튼이 눌리지 않았다
    for (let t = 0; t < 4; t++) {
      const dim = await editor.locator('.se-popup-dim').first().isVisible().catch(() => false)
        || await page.locator('.se-popup-dim').first().isVisible().catch(() => false);
      if (!dim && t) break;
      try { const c = await findAnywhere(page, editor, PLACE_SEL.close, { timeout: 1500 }); await c.loc.click(); log(`클릭: ${c.sel} (지도 창 닫기)`); }
      catch { await page.keyboard.press('Escape').catch(() => {}); }
      await sleep(700);
    }
    const back = (await snapshot(editor)).includes(MAP_LABEL) || await undoUntilRestored(page, editor, snap0);
    // [지도] 줄만 없어진 것은 글이 사라진 게 아니다 (2026-11-04 16:03 — 이것 때문에 저장 없이 멈췄다) → 그 줄만 빼고 계속
    const gone = back ? [] : lostLines(snap0, await snapshot(editor), [MAP_LABEL]);
    return { ok: false, why, lost: gone.length ? gone : null, labelGone: !back };
  };
  try {
    const btn = await findFirst(editor, PLACE_SEL.button, { timeout: 4000 });
    await btn.loc.click(); log(`클릭: ${btn.sel}`);
    await sleep(1500);
    const inp = await findAnywhere(page, editor, PLACE_SEL.input, { timeout: 6000 });
    const scope = (await editor.locator(inp.sel).first().isVisible().catch(() => false)) ? editor : page; // 창이 에디터 프레임 안인지
    // 검색어를 차례로 해 본다 (2026-11-04 사용자: "16호 원조로 안 나오면 16호원조 붙여서, 아니면 주소로 검색하면 다 나와")
    const queries = [...new Set([place.query, ...(place.queries || [])].filter(Boolean))];
    let pick = { n: 0, all: [] }; const tried = [];
    for (const [qi, query] of queries.entries()) {
    await inp.loc.fill(query); await sleep(300);
    await inp.loc.press('Enter'); await sleep(2500);
    await dump(page, `place-search-${qi + 1}`);
    // 검색 결과 줄 고르기 — 입력칸이 든 창 안에서 '추가' 버튼이 있거나 주소처럼 보이는 줄
    pick = await scope.evaluate(({ query, name, addr, byAddr }) => {
      const norm = (t) => (t || '').replace(/\s+/g, ' ').trim();
      const inp = [...document.querySelectorAll('input')].find((i) => i.offsetParent && i.value && i.value.includes(query));
      const box = inp?.closest('[class*="popup"], [role="dialog"]') || document.body;
      const items = [...box.querySelectorAll('li')].filter((li) => li.offsetParent && norm(li.textContent));
      const q = (name || query).replace(/\s/g, '');
      const rows = items.map((li, i) => ({ i, t: norm(li.textContent), name: norm((li.querySelector('strong, b, [class*="name"], [class*="title"]') || li.firstElementChild || li).textContent) }));
      let cand = rows.filter((x) => x.t.replace(/\s/g, '').includes(q) && (!addr || x.t.replace(/\s/g, '').includes(addr.replace(/\s/g, ''))));
      // 주소가 화면에서 '…'로 잘려 글자에 없을 수 있다 → 이름이 검색어와 똑같은 곳이 하나뿐이면 그곳 (넣은 뒤 지도 카드의 주소로 다시 본다)
      if (!cand.length) cand = rows.filter((x) => x.name.replace(/\s/g, '') === q);
      // 이름이 조금 달라도(네이버 등록 이름 "16호원조할머니칼국수 대부도본점" vs 원고 "16호 원조 할머니 손칼국수") 낱말이 가장 많이 겹치는 한 곳
      // — 주소 말(addr)이 있으면 그 주소인 줄만. 원고 이름 낱말의 절반 넘게 겹쳐야 고른다
      if (!cand.length) {
        const words = (name || query).split(/\s+/).filter((w) => w.length >= 2);
        const okAddr = (x) => !addr || x.t.replace(/\s/g, '').includes(addr.replace(/\s/g, ''));
        const scored = rows.filter(okAddr).map((x) => ({ ...x, sc: words.filter((w) => x.name.replace(/\s/g, '').includes(w)).length }));
        const best = Math.max(0, ...scored.map((x) => x.sc));
        if (best > words.length / 2) cand = scored.filter((x) => x.sc === best);
      }
      // 주소로 찾았을 때 결과가 하나뿐이면 그 주소
      if (!cand.length && byAddr && rows.length === 1) cand = rows;
      items.forEach((li) => li.removeAttribute('data-sg-place'));
      const all = items.map((li) => norm(li.textContent).slice(0, 60));
      if (cand.length !== 1) return { n: cand.length, all };
      items[cand[0].i].setAttribute('data-sg-place', '1');
      return { n: 1, picked: cand[0].t.slice(0, 80), all };
    }, { query, name: place.query, addr: place.addr, byAddr: query === place.address });
    tried.push(`"${query}" ${pick.n}곳`);
    if (pick.n === 1) { log(`장소 검색 "${query}" 에서 고름`); break; }
    }
    if (pick.n !== 1) return await giveUp(`검색 결과에서 하나로 고르지 못함 (${tried.join(' · ')} / 마지막 결과: ${pick.all.slice(0, 5).join(' ; ') || '없음'})`);
    const row = scope.locator('li[data-sg-place="1"]').first();
    await row.hover().catch(() => {}); await sleep(400);
    const add = row.locator('button:has-text("추가"), a:has-text("추가")').first();
    if (await add.isVisible({ timeout: 1500 }).catch(() => false)) await add.click();
    else { await row.click(); await sleep(500); await scope.locator('button:has-text("추가")').first().click({ timeout: 3000 }); }
    await sleep(1000);
    await dump(page, 'place-added');
    await clickFirst(scope, PLACE_SEL.confirm, { timeout: 4000 }).catch(() => clickFirst(page, PLACE_SEL.confirm, { timeout: 3000 }));
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if ((await maps()) > before) {
        await sleep(800);
        const lost2 = lostLines(snap0, await snapshot(editor), [MAP_LABEL]);
        if (lost2.length) {
          const back = await undoUntilRestored(page, editor, snap0, 6);
          return { ok: false, why: `지도를 넣으며 다른 글 ${lost2.length}줄이 사라져 ${back ? '되돌림' : '되돌리지 못함'}`, lost: back ? null : lost2 };
        }
        const card = await editor.locator(PLACE_MAP_SEL).last().innerText().catch(() => '');
        const addrOk = !place.addr || card.replace(/\s/g, '').includes(place.addr.replace(/\s/g, ''));
        return { ok: true, picked: `${pick.picked}${addrOk ? '' : ` — ⚠ 지도 카드에 "${place.addr}" 이 안 보임, 맞는 가게인지 확인`}`, checkAddr: !addrOk };
      }
      await sleep(500);
    }
    return await giveUp('확인을 눌렀는데 지도가 글에 보이지 않음');
  } catch (e) {
    return await giveUp(e.message.split('\n')[0]);
  }
}

// ---------------------------------------------------------------- 본문 넣기
/** 굵게/기울임/밑줄/취소선이 켜져 있으면 끈다. 켜진 채로 쓰면 글 전체에 그 서식이 붙는다. */
async function resetToggles(editor) {
  for (const name of ['bold', 'italic', 'underline', 'strikethrough']) {
    try {
      const btn = editor.locator(`button[data-name="${name}"].se-is-selected`).first();
      if (await btn.count() && await btn.isVisible()) {
        await btn.click();
        log(`켜져 있던 서식 끔: ${name}`);
        await sleep(150);
      }
    } catch { /* 버튼 없음 */ }
  }
}

/** 원고에서 본문에 들어가야 할 줄 목록 (이미지 자리는 표시 줄) */
function expectedLines(post) {
  const out = [];
  for (const b of post.blocks) {
    if (b.type === 'image') out.push(imageLabel(b));
    else for (const l of b.lines) out.push(l.t);
  }
  return out;
}

/** 색 하나를 입힌 글 조각 (붙여넣기용 HTML) */
function styledSpan(text, style) {
  const t = escHtml(text);
  if (!style) return t;
  const c = COLORS[style];
  // 강조는 세 색 모두 굵게 (사용자 지시 2026-10-01)
  return `<b><span style="${c.prop === 'color' ? 'color' : 'background-color'}:${c.hex}">${t}</span></b>`;
}

/** 줄 일부만 칠한 경우: nth 번째 그 줄에서 각 조각이 제 색을 입었는지 본다 */
function segCheckInPage({ text, nth, segs, colors }) {
  const root = document.querySelector('.se-main-container') || document.querySelector('.se-content') || document.body;
  const ps = [...root.querySelectorAll('.se-text-paragraph')].filter((p) => !p.closest('.se-documentTitle'))
    .filter((p) => p.textContent.replace(/\u200b/g, '').trim() === text);
  const p = ps[nth];
  if (!p) return { present: false, bad: [] };
  const nodes = []; let full = '';
  const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const v = n.nodeValue.replace(/\u200b/g, ''); nodes.push({ n, start: full.length, len: v.length }); full += v; }
  const lead = full.length - full.trimStart().length;
  const bad = [];
  let pos = lead;
  for (const g of segs) {
    const start = pos, end = pos + g.t.length; pos = end;
    if (!g.s) continue;
    const c = colors[g.s];
    const want = `rgb(${c.rgb.join(', ')})`;
    const cover = nodes.filter((x) => x.start < end && x.start + x.len > start && x.n.nodeValue.trim());
    const ok = cover.length && cover.every((x) => {
      for (let e = x.n.parentElement; e && e !== p.parentElement; e = e.parentElement) if (getComputedStyle(e)[c.prop] === want) return true;
      return false;
    });
    if (!ok) bad.push(g.t);
  }
  return { present: true, bad };
}

const escHtml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 원고 → 붙여넣을 HTML. 줄마다 문단 하나, 덩어리 사이엔 빈 문단. 색은 미리 입혀 둔다. */
function bodyHtml(post) {
  const parts = [];
  post.blocks.forEach((b, i) => {
    // 이미지 위아래에는 빈 줄을 두지 않는다 (사용자 지시 2026-10-01: 글과 그림이 붙어 이어지게)
    // 소제목 아래 빈 문단은 붙여 넣을 때는 둔다. 빼고 넣었더니 인용구로 바꿀 때 다음 줄이 같이 지워졌다
    // (2026-10-02 실행: 인용구 10개 중 9개 실패). 인용구를 다 만든 뒤 removeBlankAfterQuotes 가 지운다.
    if (i && b.type !== 'image' && post.blocks[i - 1].type !== 'image') parts.push('<p><br></p>');
    if (b.type === 'image') { parts.push(`<p>${escHtml(imageLabel(b))}</p>`); return; }
    for (const l of b.lines) {
      const segs = l.segs || [{ t: l.t, s: l.s }];
      parts.push(`<p>${segs.map((g) => styledSpan(g.t, g.s)).join('')}</p>`);
    }
  });
  return parts.join('');
}
const bodyText = (post) => post.blocks.map((b) => b.type === 'image' ? imageLabel(b) : b.lines.map((l) => l.t).join('\n')).join('\n\n'); // 붙여넣기 실패 시 참고용

const bodyCharCount = (editor) => editor.evaluate(() => {
  const ps = [...(document.querySelector('.se-main-container') || document.querySelector('.se-content') || document.body).querySelectorAll('.se-text-paragraph')].filter((p) => !p.closest('.se-documentTitle'));
  return ps.map((p) => p.textContent).join('').replace(/\u200b/g, '').trim().length;
});

/** 붙여넣은 글이 화면에 나타날 때까지 최대 10초 기다린다 */
async function waitForBody(editor, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((await bodyCharCount(editor)) > 50) { await sleep(1000); return true; }
    await sleep(400);
  }
  return false;
}

/**
 * 본문을 붙여넣는다. 한 줄씩 키보드로 치면 에디터가 문단을 새로 만드는 사이에 글자를 먹는다
 * (2026-10-01 실제로 119줄 중 16줄이 사라졌다). 그래서 한 번에 붙여넣는다.
 *   1) 클립보드에 HTML 을 넣고 Ctrl+V   2) 안 되면 붙여넣기 이벤트를 직접 보낸다
 *   3) 둘 다 안 되면 예전 방식(키보드)으로, 문단마다 천천히 친다
 */
async function pasteBody(page, editor, post, args) {
  const html = bodyHtml(post), text = bodyText(post);

  // 1) 시스템 클립보드 + Ctrl+V
  try {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://blog.naver.com' }).catch(() => {});
    await page.bringToFront().catch(() => {});
    const wrote = await editor.evaluate(async ({ html, text }) => {
      try {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        })]);
        return true;
      } catch (e) { return String(e); }
    }, { html, text });
    if (wrote === true) {
      await page.keyboard.press('Control+V');
      if (await waitForBody(editor)) return '클립보드 붙여넣기 (이 PC 의 클립보드 내용이 원고로 바뀌었어요)';
    } else {
      log(`클립보드 쓰기 안 됨: ${String(wrote).slice(0, 80)}`);
    }
  } catch (e) { log(`클립보드 방식 실패: ${e.message.split('\n')[0]}`); }

  // 2) 붙여넣기 이벤트 직접 보내기
  const dispatched = await editor.evaluate(({ html, text }) => {
    const target = document.activeElement && document.activeElement.isContentEditable
      ? document.activeElement
      : (getSelection().anchorNode?.parentElement?.closest('[contenteditable]') || document.querySelector('[contenteditable="true"]'));
    if (!target) return false;
    const dt = new DataTransfer();
    dt.setData('text/html', html);
    dt.setData('text/plain', text);
    target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return true;
  }, { html, text });
  if (dispatched && await waitForBody(editor)) return '붙여넣기 이벤트';
  if ((await bodyCharCount(editor)) > 0) {
    throw new Error('붙여넣기 결과를 확인하지 못했는데 본문에 글자가 생겼습니다. 두 번 들어가지 않게 여기서 멈춥니다.');
  }

  // 3) 키보드 — 문단마다 기다리며 천천히
  warn('붙여넣기가 안 돼서 키보드로 천천히 입력합니다 (몇 분 걸려요).');
  for (let bi = 0; bi < post.blocks.length; bi++) {
    const block = post.blocks[bi];
    const lines = block.type === 'image' ? [{ t: imageLabel(block) }] : block.lines;
    for (let li = 0; li < lines.length; li++) {
      await page.keyboard.insertText(lines[li].t);
      await sleep(Math.max(args.slow || 0, 120));
      if (li < lines.length - 1) { await page.keyboard.press('Enter'); await sleep(250); }
    }
    if (bi < post.blocks.length - 1) {
      await page.keyboard.press('Enter'); await sleep(250);
      await page.keyboard.press('Enter'); await sleep(250);
    }
  }
  return '키보드 입력 (느린 모드)';
}

const verifyBodyAll = (editor, want) => verifyBody(editor, want, { dupCheck: false });

/** 에디터 본문이 원고와 같은지 본다. 빠진 줄과 취소선 개수를 돌려준다. */
async function verifyBody(editor, expected, { dupCheck = true } = {}) {
  const got = await editor.evaluate(() => {
    const ps = [...(document.querySelector('.se-main-container') || document.querySelector('.se-content') || document.body).querySelectorAll('.se-text-paragraph')].filter((p) => !p.closest('.se-documentTitle'));
    return {
      lines: ps.map((p) => p.textContent.replace(/\u200b/g, '').trim()).filter(Boolean),
      strike: ps.reduce((n, p) => n + p.querySelectorAll('strike, s, [style*="line-through"]').length, 0),
    };
  });
  const pool = new Map();
  got.lines.forEach((l) => pool.set(l, (pool.get(l) || 0) + 1));
  const missing = [];
  for (const e of expected) {
    const k = pool.get(e) || 0;
    if (k > 0) pool.set(e, k - 1); else missing.push(e);
  }
  if (dupCheck && got.lines.length > expected.length + 5) missing.push(`(본문이 ${got.lines.length}줄로 원고 ${expected.length}줄보다 많음 — 두 번 들어간 것 같음)`);
  return { found: expected.length - missing.length, missing, strike: got.strike };
}

// ---------------------------------------------------------------- main
async function main() {
  const args = parseArgs(process.argv);
  if (args.help) { console.log(USAGE); return; }
  if (!args.post) throw new Error('--post 가 필요합니다. --help 참고.');
  if ([args.saveDraft, args.dryRun, args.publishNow, args.reserve].filter(Boolean).length > 1) {
    throw new Error('--save-draft / --dry-run / --publish-now / --reserve 는 하나만 쓰세요.');
  }
  if (args.at && !args.dryRun && !args.publishNow && !args.reserve) throw new Error('--at 은 --dry-run, --publish-now, --reserve 와 함께만 씁니다.');

  const post = JSON.parse(fs.readFileSync(args.post, 'utf8'));
  if (!post.title || !Array.isArray(post.blocks)) {
    throw new Error(`${args.post}: title 과 blocks 가 필요합니다. build-post.mjs 로 생성하세요.`);
  }
  // 다와이철거 글은 제목으로 파트 카테고리(주거 철거·상가·원상복구·목공)를 고른다 (2026-11-20 사용자). 공통 글은 게시판 그대로
  if (/content[\\/]chulgeo[\\/]posts[\\/]/.test(path.resolve(args.post)) && !post.category) {
    const c = chulgeoCategory(post.title);
    if (c) { post.category = c; log(`철거 카테고리: ${c}`); }
  }
  // 쇼핑 커넥트 링크는 발행할 때 목록(content/affiliate/brandconnect-links.tsv)에서 찾는다. 없으면 대가성 문구·링크 자리를 빼고 낸다
  const shop = applyBrandconnect(post);
  post.blocks = shop.blocks;
  // 공식 사진 출처 (2026-11-02, 이슈 글): 원고의 "[사진 출처 N]" 줄을 그림 폴더의 NN.credit.txt 첫 줄로 바꾼다.
  // 사진을 못 받아 AI 그림으로 대신했으면(credit 파일 없음) 그 줄을 뺀다
  {
    const CREDIT = /^\[사진 출처 (\d+)\]$/;
    for (const b of post.blocks) {
      if (!Array.isArray(b.lines) || !b.lines.some((l) => CREDIT.test((l.t || '').trim()))) continue;
      b.lines = b.lines.flatMap((l) => {
        const m = CREDIT.exec((l.t || '').trim());
        if (!m) return [l];
        const f = args.images && path.resolve(args.images, `${String(m[1]).padStart(2, '0')}.credit.txt`);
        const c = f && fs.existsSync(f) ? cleanCredit(fs.readFileSync(f, 'utf8').split(/\r?\n/)[0].trim()) : '';
        if (c) log(`사진 출처 ${m[1]}: ${c}`);
        return c ? [{ t: c }] : [];
      });
    }
    post.blocks = post.blocks.filter((b) => b.type === 'image' || !Array.isArray(b.lines) || b.lines.length);
  }
  if (shop.note) log(shop.note);
  // 인사말 앞 사실 한 문장 → 인용구 1번 (2026-10-13 사용자 지시). 두 줄을 한 문단으로 이어 붙여 넣고,
  // 소제목과 같은 방법(insertQuoteAt)으로 인용구로 바꾼다. 실패해도 글자는 남고 발행은 멈추지 않는다
  const lead = args.quote ? leadBlock(post.blocks) : null;
  if (lead) lead.lines = [{ t: lead.lines.map((l) => l.t).join(' ') }];
  if (args.reserve && !args.at) args.at = post.publishAt;
  if (args.reserve && !args.at) throw new Error('--reserve 에는 예약 시각이 필요합니다 (--at 또는 원고의 publish_at).');
  const at = args.at ? parseAt(args.at) : null;
  if (args.reserve) {
    // 자동 예약은 오늘~RESERVE_MAX_DAYS일 안쪽 날짜, 20분 뒤 이후, 10분 단위만 한다. 오늘이 아니면 달력에서 날짜를 고르고
    // (2026-10-03 사용자 요청 — 전날 밤에 다음 날 글을 예약), 고른 날짜를 다시 읽어 맞지 않으면 누르지 않는다.
    // 조건이 안 맞으면 멈추지 않고 임시저장으로 바꿔 글은 남긴다 (PC 가 늦게 켜진 날 등).
    const today = ymdOf(new Date());
    const daysAhead = Math.round((new Date(`${at.ymd}T00:00:00`) - new Date(`${today}T00:00:00`)) / 86400000);
    const why = daysAhead < 0 ? `예약 날짜(${at.ymd})가 오늘(${today})보다 앞`
      : daysAhead > RESERVE_MAX_DAYS ? `예약 날짜(${at.ymd})가 ${RESERVE_MAX_DAYS}일보다 멀다`
      : at.date.getTime() - Date.now() < RESERVE_LEAD_MIN * 60000 ? `예약 시각(${args.at})까지 ${RESERVE_LEAD_MIN}분이 안 남음`
      : +at.mm % 10 ? `네이버 예약은 10분 단위 (${args.at})` : '';
    if (why) {
      warn(`${why} — 예약하지 않고 임시저장만 합니다.`);
      args.reserve = false; args.saveDraft = true; args.reserveSkipped = why;
    }
  } else if (at && at.date.getTime() < Date.now()) throw new Error(`예약 시각이 과거입니다: ${args.at}`);

  // 이미지 파일 미리 확인
  const imageBlocks = post.blocks.filter((b) => b.type === 'image');
  const imageFiles = new Map();
  if (args.images) {
    if (!fs.existsSync(args.images)) throw new Error(`이미지 폴더가 없습니다: ${args.images}\n먼저 post-images.mjs 로 만드세요.`);
    for (const b of imageBlocks) {
      // 맛집 글은 사용자가 찍은 사진(jpg)이다 (2026-11-04, matjip-draft.mjs)
      const f = ['.png', '.jpg', '.jpeg', '.webp'].map((x) => path.resolve(args.images, `${String(b.n).padStart(2, '0')}${x}`)).find((x) => fs.existsSync(x));
      if (f) imageFiles.set(b.n, f);
    }
  }
  // 그림 8장은 지킨다 (2026-10-03 사용자 지시). 하나라도 없으면 예약하지 않는다
  if (args.reserve) {
    const lack = imageBlocks.filter((b) => !imageFiles.has(b.n)).map((b) => b.n);
    if (lack.length) throw new Error(`그림 ${lack.join(', ')}번 파일이 없어 예약하지 않습니다 (그림을 모두 넣어야 예약). 먼저 post-images.mjs 로 만드세요.`);
  }

  if (args.dump) {
    dumpDir = path.join('dumps', new Date().toISOString().replace(/[:.]/g, '-'));
    fs.mkdirSync(dumpDir, { recursive: true });
  }

  const textBlocks = post.blocks.filter((b) => b.type !== 'image');
  const allLines = textBlocks.flatMap((b) => b.lines);
  const styled = allLines.filter((l) => l.s || l.segs);
  const mode = args.reserve ? `예약발행 (${at.ymd} ${at.hh}:${at.mm}, 확인 후에만)`
    : args.saveDraft ? '임시저장 (발행 안 함)'
    : args.dryRun ? 'DRY-RUN (발행 패널까지, 발행 안 함)'
    : args.publishNow ? '⚠ 실제 발행'
    : '본문만 채우고 멈춤';

  console.log('═'.repeat(58));
  console.log(' 네이버 블로그 글 작성');
  console.log('═'.repeat(58));
  log(`글    : ${post.title}`);
  log(`본문  : ${textBlocks.length}덩어리 / ${allLines.length}줄 / ${allLines.map(l => l.t).join('').length}자`);
  log(`인용구: ${post.blocks.filter(b => b.type === 'quote').length}개 ${args.quote ? `(자동 — 인용구 ${args.quoteStyle})` : '(수동 — 목록 출력)'}`);
  log(`강조  : ${styled.length}줄 ${args.color ? '(입력 후 자동 적용)' : '(수동 — 목록 출력)'}`);
  log(`이미지: ${imageBlocks.length}자리 / 파일 ${args.images ? `${imageFiles.size}개 준비됨` : '넣지 않음 (표시 줄만)'}`);
  log(`모드  : ${mode}`);
  if (args.images && imageFiles.size < imageBlocks.length) {
    const miss = imageBlocks.filter((b) => !imageFiles.has(b.n)).map((b) => b.n);
    warn(`그림 파일이 없는 자리: ${miss.join(', ')} → 표시 줄로 남깁니다.`);
  }

  step('1. 실행 중인 크롬에 연결');
  let browser;
  try {
    browser = await chromium.connectOverCDP(args.cdp);
  } catch (e) {
    throw new Error(
      `${args.cdp} 에 연결하지 못했습니다.\n자동화용 크롬(9222)이 켜져 있는지 확인하세요.\n원인: ${e.message}`
    );
  }
  const context = browser.contexts()[0];
  if (!context) throw new Error('브라우저 컨텍스트가 없습니다. 크롬에 탭이 하나 이상 있어야 합니다.');
  log(`연결됨 — 열린 탭 ${context.pages().length}개`);

  const page = await quietPage(context);
  page.setDefaultTimeout(20000);
  const manual = [];
  const report = { color: { ok: 0, fail: 0 }, image: { ok: 0, fail: 0 }, quote: { ok: 0, fail: 0 } };

  try {
    step('2. 글쓰기 페이지 열기');
    const writeUrl = args.url
      || (args.blogId ? `https://blog.naver.com/${args.blogId}/postwrite` : 'https://blog.naver.com/GoBlogWrite.naver');
    await page.goto(writeUrl, { waitUntil: 'domcontentloaded' });
    await sleep(args.url ? 500 : 3000);
    if (!args.url && /nid\.naver\.com|nidlogin/.test(page.url())) {
      throw new Error(`로그인 페이지로 이동했습니다. 9222 크롬 창에서 네이버에 로그인돼 있는지 확인하세요.\n현재 URL: ${page.url()}`);
    }
    log(`URL: ${page.url()}`);
    // 2026-12-07 고장: 성글벙글 12/11 글 10편이 9222 크롬에서 연예 블로그(skwon_) 글쓰기로 열려 그 블로그에 예약됐다.
    //   원고 폴더로 어느 블로그여야 하는지 정하고, 글쓰기 화면의 블로그 아이디가 다르면 아무것도 넣지 않고 멈춘다
    {
      const p = path.resolve(args.post).replace(/\\/g, '/');
      const want = /\/content\/ent\//.test(p) ? 'skwon_' : /\/content\/chulgeo\//.test(p) ? 'breakandbuild' : 'seongdaeeyo';
      const u = page.url();
      const got = (/[?&]blogId=([\w-]+)/i.exec(u) || /blog\.naver\.com\/([\w-]+)(?:[\/?]|$)/i.exec(u) || [])[1] || '';
      const known = got && !/^(GoBlogWrite|PostWriteForm|PostView|PostList)/i.test(got);
      if (known && got.toLowerCase() !== want.toLowerCase()) {
        throw new Error(`다른 블로그 글쓰기 화면입니다 — 이 원고는 ${want} 블로그인데 지금 크롬은 ${got} 로 로그인돼 있습니다. 저장·예약하지 않고 멈춥니다.`);
      }
      log(`블로그 확인: ${known ? got : '(주소에 아이디 없음)'} — 원고는 ${want}`);
    }

    const editor = await resolveEditorFrame(page);
    await dump(page, 'write-page');

    // 네이버는 예약 글을 100개까지만 받는다 (2026-12-26 1월 한 달치 예약 중 "예약 글 개수가 100개가 넘어 …" 로 막힘).
    // 글쓰기 화면 위 '예약 발행 N건' 을 먼저 읽어, 꽉 찼으면 글을 넣지 않고 종료 코드 4 로 끝낸다 (임시저장 글이 쌓이지 않게)
    if (args.reserve) {
      const n = await reservedCount(page, editor);
      log(`지금 예약된 글: ${n ?? '(못 읽음)'}건 / ${RESERVE_MAX}건`);
      if (n !== null && n >= RESERVE_MAX) {
        console.log(`\n⏸ 예약 한도 ${RESERVE_MAX}건이 꽉 차 넣지 않았습니다. 글이 발행돼 자리가 나면 다음 실행이 이어서 합니다.`);
        process.exitCode = 4;
        return;
      }
    }

    step('3. 팝업 정리');
    // 주의: 'button:has-text("취소")' 처럼 넓게 잡으면 툴바의 "취소선" 버튼이 잡힌다
    // (2026-10-01 실제로 그렇게 눌려서 본문 전체에 취소선이 그어졌다). 팝업 안에서만 찾는다.
    try {
      const { loc } = await findFirst(editor, [
        '.se-popup-container .se-popup-button-cancel',
        '.se-popup-alert .se-popup-button-cancel',
        '[class*="se-popup"] button:text-is("취소")',
      ], { timeout: 3000 });
      await loc.click();
      log('작성 중이던 글 불러오기 팝업 → 취소 (새 글로 시작)');
      await sleep(600);
    } catch { log('불러오기 팝업 없음'); }
    try {
      await clickFirst(editor, TOOLBAR.helpClose, { timeout: 1500 });
      log('도움말 패널 닫음');
    } catch { /* 없음 */ }

    step('4. 제목 입력');
    await clickFirst(editor, [
      '.se-documentTitle .se-text-paragraph',
      '[class*="documentTitle"] [contenteditable="true"]',
      '.se-placeholder:has-text("제목")',
    ]);
    await sleep(300);
    await resetToggles(editor);
    await page.keyboard.insertText(post.title);
    log(post.title);

    step('5. 본문 넣기 (글자만, 붙여넣기 방식)');
    await clickFirst(editor, [
      '.se-component.se-text:not(.se-documentTitle) .se-text-paragraph',
      '.se-main-container .se-text-paragraph',
      '.se-placeholder:has-text("내용")',
    ]);
    await sleep(300);
    await resetToggles(editor);

    if (!args.quote) for (const b of post.blocks) if (b.type === 'quote') manual.push(`인용구 → "${b.lines[0].t}"`);
    const expected = expectedLines(post);
    const how = await pasteBody(page, editor, post, args);
    log(`방식: ${how}`);
    await sleep(800);
    await dump(page, 'body-text');

    const check = await verifyBody(editor, expected);
    log(`본문 확인: ${check.found}/${expected.length}줄 · 취소선 ${check.strike}곳`);
    if (check.missing.length || check.strike) {
      console.log('\n  빠지거나 달라진 줄:');
      check.missing.slice(0, 20).forEach((m) => console.log(`    - ${m}`));
      if (check.strike) console.log(`    - 취소선이 그어진 글자 ${check.strike}곳`);
      throw new Error('본문이 원고와 다르게 들어갔습니다. 저장하지 않고 멈춥니다 (탭은 열어둡니다. 저장하지 말고 닫아주세요).');
    }

    // ---- 색 입히기 (입력이 전부 끝난 뒤)
    const seen = new Map();
    const nthOf = (t) => { const k = seen.get(t) || 0; seen.set(t, k + 1); return k; };
    for (const line of allLines) {
      // 같은 글이 강조 없이 앞에 나올 수도 있으니 모든 줄을 순서대로 센다
      const nth = nthOf(line.t);
      if (line.segs) {
        // 낱말 단위 색은 붙여넣기로 들어간다. 여기서는 확인만 하고, 빠졌으면 손으로 칠할 목록에 넣는다
        const r = await editor.evaluate(segCheckInPage, { text: line.t, nth, segs: line.segs, colors: COLORS });
        for (const g of line.segs.filter((x) => x.s)) {
          if (r.present && !r.bad.includes(g.t)) report.color.ok++;
          else { report.color.fail++; manual.push(`${COLORS[g.s].name} → "${g.t}" (줄: ${line.t})`); }
        }
        continue;
      }
      if (!line.s) continue;
      const name = COLORS[line.s].name;
      if (!args.color) { manual.push(`${name} → "${line.t}"`); continue; }
      if (report.color.ok + report.color.fail === 0) step(`6. 강조 색 확인·입히기 (${styled.length}줄)`);
      const snapC = await snapshot(editor);
      const r = await applyColor(page, editor, line.t, nth, line.s);
      const lostC = lostLines(snapC, await snapshot(editor));
      if (lostC.length) {
        const back = await undoUntilRestored(page, editor, snapC);
        if (!back) throw new Error(`색을 입히다 글이 사라졌고 되돌리지 못했습니다: ${lostC.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
        r.ok = false; r.why = `다른 글 ${lostC.length}줄이 같이 바뀌어 되돌림`;
      }
      if (r.ok) { report.color.ok++; log(`✓ ${name}: ${line.t}`); }
      else {
        report.color.fail++;
        warn(`${name} 실패 (${r.why}): ${line.t}`);
        manual.push(`${name} → "${line.t}"  [${r.why}]`);
        if (r.lost) throw new Error(`글자가 사라졌습니다: "${line.t}". 저장하지 않고 멈춥니다. 화면을 확인하세요.`);
      }
    }
    if (args.color) await dump(page, 'colors');

    // ---- 소제목 → 인용구
    if (args.quote) {
      const quotes = post.blocks.filter((b) => b.type === 'quote' || b.type === 'bubble')
        .map((b) => ({ q: b.lines[0].t, style: b.type === 'bubble' ? 'quotation_bubble' : args.quoteStyle }));
      if (lead) quotes.unshift({ q: lead.lines[0].t, style: args.leadQuoteStyle, lead: true });
      if (quotes.length) step(`6-2. 소제목을 인용구로 (${quotes.length}개, 모양 ${args.quoteStyle}${lead ? ` · 첫 문장 ${args.leadQuoteStyle}` : ''})`);
      for (const { q, style } of quotes) {
        const snapQ = await snapshot(editor);
        const r = await insertQuoteAt(page, editor, q, style);
        const lostQ = lostLines(snapQ, await snapshot(editor));
        if (lostQ.length) {
          const back = await undoUntilRestored(page, editor, snapQ);
          if (!back) throw new Error(`인용구를 넣다 글이 사라졌고 되돌리지 못했습니다: ${lostQ.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
          r.ok = false; r.why = `다른 글 ${lostQ.length}줄이 같이 지워져 되돌림`;
        }
        if (r.ok) { report.quote.ok++; log(`✓ 인용구: ${q}${r.styled ? '' : ' (모양 확인 필요)'}`); }
        else {
          report.quote.fail++;
          warn(`인용구 실패 (${r.why}): ${q}`);
          manual.push(`인용구 → "${q}"  [${r.why}]`);
          if (report.quote.ok === 0 && report.quote.fail === 1) await dump(page, 'quote-fail');
        }
      }
      if (quotes.length) await dump(page, 'quotes');
      if (report.quote.ok) {
        // 인용구 바로 아래 빈 줄을 지운다 (사용자 지시 2026-10-01). 글이 하나라도 사라지면 되돌린다.
        const r = await removeBlankAfterQuotes(page, editor);
        log(`인용구 아래 빈 줄: ${r.removed}곳 지움${r.left ? ` · ${r.left}곳 남음 (그대로 둠)` : ''}`);
      }
    }

    // ---- 이미지 넣기
    for (const b of imageBlocks) {
      const label = imageLabel(b);
      const file = imageFiles.get(b.n);
      if (!file) { manual.push(`이미지 ${b.n} → "${label}" 자리에 직접 넣기`); continue; }
      if (report.image.ok + report.image.fail === 0) step(`7. 이미지 넣기 (${imageFiles.size}장)`);
      let r = await insertImageAt(page, editor, label, file);
      // 사진 버튼·파일 창이 한 번 늦게 뜨는 일이 있다 (2026-10-22 — filechooser 8초 초과로 그림 3이 빠진 채 예약됨). 한 번 더 해 본다
      if (!r.ok && !r.lost) { log(`이미지 ${b.n} 한 번 더 넣어 봅니다 (${r.why})`); await sleep(2000); r = await insertImageAt(page, editor, label, file); }
      if (r.ok) {
        report.image.ok++; log(`✓ 이미지 ${b.n}: ${path.basename(file)}`);
        if (r.leftover) manual.push(`이미지 ${b.n} 위의 표시 줄 "${label}" 지우기`);
      }
      else {
        report.image.fail++;
        warn(`이미지 ${b.n} 실패 (${r.why})`);
        if (r.lost) throw new Error(`이미지를 넣다가 글이 사라졌고 되돌리지 못했습니다: ${r.lost.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
        manual.push(`이미지 ${b.n} → "${label}" 자리에 ${path.basename(file)} 직접 넣기  [${r.why}]`);
      }
    }
    // ---- 그림마다 'AI 활용 설정' 켜기 (2026-11-14 사용자)
    if (report.image.ok) {
      const ai = await setAiUsage(page, editor);
      log(`AI 활용 설정: 그림 ${ai.total}장 중 켜짐 ${ai.on} (이번에 켬 ${ai.turned})${ai.unknown ? ` · 상태 못 읽음 ${ai.unknown}` : ''}${ai.missing ? ` · 스위치 못 찾음 ${ai.missing}` : ''}${ai.sample ? ` · 모양: ${ai.sample.replace(/\s+/g, ' ').slice(0, 400)}` : ''}${ai.after ? ` · 누른 뒤: ${ai.after.replace(/\s+/g, ' ').slice(0, 200)}` : ''}`);
      if (ai.on < ai.total) manual.push(`그림 ${ai.total - ai.on}장의 'AI 활용 설정' 켜기 (자동으로 못 켬)`);
    }
    // ---- 인용구 위, 그림 위·아래 빈 줄 지우기 (사용자 지시 2026-10-02)
    {
      const parts = [];
      for (const [sel, side, name] of [[QUOTE_SEL, 'before', '인용구 위'], [IMAGE_SEL, 'before', '그림 위'], [IMAGE_SEL, 'after', '그림 아래']]) {
        const r = await removeBlanksBeside(page, editor, sel, side);
        parts.push(`${name} ${r.removed}곳${r.left ? `(${r.left}곳 남김)` : ''}`);
      }
      log(`빈 줄 지움: ${parts.join(' · ')}`);
      // 그림 주변 구조를 기록한다 (사용자가 그림 위·아래 빈 줄을 봤는데 위 단계가 0곳을 찾았다 — 원인 확인용)
      const shape = await editor.evaluate(() => {
        const desc = (el) => {
          if (!el) return '없음';
          const kind = ['se-image', 'se-quotation', 'se-text'].find((k) => el.classList.contains(k)) || (el.className || '').toString().split(' ').slice(0, 2).join('.');
          if (kind !== 'se-text') return kind;
          const ps = [...el.querySelectorAll('.se-text-paragraph')].map((p) => (p.textContent.replace(/\u200b/g, '').trim() ? '글' : '빈'));
          return `text[${ps.length > 4 ? [...ps.slice(0, 2), '…', ...ps.slice(-2)].join(',') : ps.join(',')}]`;
        };
        return [...document.querySelectorAll('.se-component.se-image')].slice(0, 3)
          .map((im, i) => `그림${i + 1}: ${desc(im.previousElementSibling)} → 그림 → ${desc(im.nextElementSibling)}`);
      }).catch(() => []);
      shape.forEach((l) => log(`  구조 ${l}`));
    }
    if (args.images) await dump(page, 'images');


    // ---- 강조 글씨가 굵게 들어갔는지 (빨강·파랑·노랑 배경 모두)
    {
      const notBold = await editor.evaluate((colors) => {
        const root = document.querySelector('.se-main-container') || document.querySelector('.se-content') || document.body;
        const wants = Object.values(colors).map((c) => [c.prop, `rgb(${c.rgb.join(', ')})`]);
        const out = [];
        // 글자(텍스트 노드) 기준으로 본다. 네이버는 <span style="color"><b>글자</b></span> 로 넣는다
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = w.nextNode())) {
          const t = n.nodeValue.replace(/\u200b/g, '').trim();
          const el = n.parentElement;
          if (!t || !el || el.closest('.se-documentTitle') || !el.closest('.se-text-paragraph')) continue;
          const p = el.closest('.se-text-paragraph');
          let colored = false;
          for (let e = el; e && e !== p.parentElement; e = e.parentElement) {
            const cs = getComputedStyle(e);
            if (wants.some(([prop, v]) => cs[prop] === v)) { colored = true; break; }
          }
          if (colored && !(parseInt(getComputedStyle(el).fontWeight, 10) >= 600)) out.push(t);
        }
        return [...new Set(out)];
      }, COLORS);
      log(`굵게 확인: 굵게 안 된 강조 ${notBold.length}곳`);
      notBold.forEach((t) => manual.push(`굵게 → "${t}"`));
    }

    // ---- 출처 원문 링크 카드 (원고 source_url, 2026-10-19 원고부터). 실패해도 발행은 그대로 한다
    if (args.sourceLink !== false && post.sourceUrls?.length) {
      step(`7-2a. 출처 원문 링크 (${post.sourceUrls.length}개)`);
      try {
        const r = await addSourceLinks(page, editor, post);
        if (r.ok) log(`출처 링크 ${r.made}개 넣음 — 모두 링크 카드`);
        else {
          warn(`출처 링크 넣기 실패 (${r.why})`);
          if (r.lost) throw new Error(`출처 링크를 넣다가 글이 사라졌고 되돌리지 못했습니다: ${r.lost.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
        }
        await dump(page, 'source-link');
      } catch (e) {
        if (/저장하지 않고 멈춥니다/.test(e.message)) throw e;
        warn(`출처 링크 단계 건너뜀 (${e.message.split('\n')[0]})`);
      }
    }

    // ---- 맛집 지도 ('장소' 버튼, 2026-11-04 사용자가 순서를 알려 줌: 장소 → 검색 → 추가 → 확인). 실패하면 [지도] 줄을 남긴다
    if (post.place) {
      step(`7-2m. 지도 (장소: ${post.place.query}${post.place.addr ? ` · ${post.place.addr}` : ''})`);
      try {
        const r = await addPlaceMap(page, editor, post.place);
        if (r.ok) {
          log(`✓ 지도 넣음 — ${r.picked}`);
          // 지도 위에 남는 빈 줄 지우기 (2026-11-04 사용자 캡처 — "자세한 위치는…" 과 지도 사이 공백)
          const blank = await removeBlanksBeside(page, editor, PLACE_MAP_SEL, 'before').catch(() => ({ removed: 0 }));
          log(`지도 위 빈 줄 ${blank.removed}곳 지움`);
          if (r.checkAddr) manual.push(`지도가 ${post.place.query} (${post.place.addr}) 인지 확인`);
          post.blocks = post.blocks.map((b) => (b.type === 'image' ? b : { ...b, lines: b.lines.filter((l) => l.t !== MAP_LABEL) }))
            .filter((b) => b.type === 'image' || b.lines.length);
        } else {
          warn(`지도 넣기 실패 (${r.why}) — "${MAP_LABEL}" 줄을 남깁니다`);
          if (r.lost) throw new Error(`지도를 넣다가 글이 사라졌고 되돌리지 못했습니다: ${r.lost.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
          if (r.labelGone) post.blocks = post.blocks.map((b) => (b.type === 'image' ? b : { ...b, lines: b.lines.filter((l) => l.t !== MAP_LABEL) }))
            .filter((b) => b.type === 'image' || b.lines.length);
          manual.push(`${r.labelGone ? '' : `"${MAP_LABEL}" 줄을 지우고 `}'장소' 버튼으로 ${post.place.query} 넣기  [${r.why}]`);
        }
        await dump(page, 'place-map');
      } catch (e) {
        if (/저장하지 않고 멈춥니다/.test(e.message)) throw e;
        warn(`지도 단계 건너뜀 (${e.message.split('\n')[0]})`);
        manual.push(`'장소' 버튼으로 ${post.place.query} 지도 넣기`);
      }
    }

    // ---- 쇼핑 커넥트 상품 링크 카드 (원고 brandconnect:, 2026-10-26 사용자). 실패하면 링크 줄·대가성 문구를 지우고 그대로 발행한다
    if (shop.link) {
      step(`7-2b. 쇼핑 커넥트 링크 (${post.brandconnect})`);
      try {
        const r = await addShopLink(page, editor, shop);
        if (r.ok) log(`쇼핑 링크 넣음 — ${r.how}`);
        else {
          warn(`쇼핑 링크 넣기 실패 (${r.why}) — 링크 줄·대가성 문구를 지우고 보통 글로 냅니다`);
          if (r.lost) throw new Error(`쇼핑 링크를 넣다가 글이 사라졌고 되돌리지 못했습니다: ${r.lost.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
          // 지운 줄은 마지막 확인에서 찾지 않는다
          const gone = new Set(r.removed);
          post.blocks = post.blocks.map((b) => (b.type === 'image' ? b : { ...b, lines: b.lines.filter((l) => !gone.has(l.t)) }))
            .filter((b) => b.type === 'image' || b.lines.length);
        }
        await dump(page, 'shop-link');
      } catch (e) {
        if (/저장하지 않고 멈춥니다/.test(e.message)) throw e;
        warn(`쇼핑 링크 단계 건너뜀 (${e.message.split('\n')[0]})`);
      }
    }

    // ---- 글 끝 "함께 보면 좋은 글" (원고 related, 2026-10-07 사용자 승인). 실패해도 발행은 그대로 한다
    if (args.related !== false && post.related?.length) {
      step(`7-2. 함께 보면 좋은 글 (${post.related.length}개)`);
      try {
        const blogId = args.blogId || readMyBlogId();
        const links = await resolveRelated(post, { blogId, log });
        if (!links.length) log('발행된 관련 글을 찾지 못해 넣지 않습니다');
        else {
          const r = await addRelatedLinks(page, editor, post, links);
          if (r.ok) log(`관련 글 ${r.made}개 넣음 — 모두 링크 카드`);
          else {
            warn(`관련 글 넣기 실패 (${r.why})`);
            if (r.lost) throw new Error(`관련 글을 넣다가 글이 사라졌고 되돌리지 못했습니다: ${r.lost.slice(0, 3).join(' / ')}. 저장하지 않고 멈춥니다.`);
          }
          await dump(page, 'related');
        }
      } catch (e) {
        if (/저장하지 않고 멈춥니다/.test(e.message)) throw e;
        warn(`관련 글 단계 건너뜀 (${e.message.split('\n')[0]})`);
      }
    }

    printManual(manual, report, args);

    // ---- 저장 전 마지막 확인: 원고 글이 다 있는지 (이미지 표시 줄은 그림으로 바뀌었으니 뺀다)
    {
      const inserted = new Set(imageBlocks.filter((b) => imageFiles.has(b.n)).map(imageLabel));
      const want = expectedLines(post).filter((l) => !inserted.has(l));
      const fin = await verifyBodyAll(editor, want);
      log(`최종 확인: ${fin.found}/${want.length}줄 · 취소선 ${fin.strike}곳`);
      if (fin.missing.length || fin.strike) {
        fin.missing.slice(0, 20).forEach((m) => console.log(`    - ${m}`));
        throw new Error('마지막 확인에서 원고와 다른 부분이 나왔습니다. 저장하지 않고 멈춥니다.');
      }
    }

    if (args.saveDraft && !args.reserve && args.tags !== false && post.tags?.length) {
      // 태그 칸은 발행 패널 안에만 있다. 패널을 열어 태그만 넣고 닫는다. 발행 확인 버튼은 누르지 않는다.
      step(`7-1. 태그 ${post.tags.length}개 (발행 패널을 열어 태그만 넣고 닫습니다)`);
      try {
        await clickFirst(page, PUBLISH_OPEN, { timeout: 6000 })
          .catch(() => clickFirst(editor, PUBLISH_OPEN));
        await sleep(1500);
        await dump(page, 'tag-layer');
        await enterTags(page, editor, post.tags);
        await dump(page, 'tag-filled');
        if (post.matjip) { // 맛집 후기는 임시저장 때 카테고리·주제도 골라 둔다 (못 골라도 저장은 한다 — 발행할 때 사용자가 고른다)
          const got = (post.subcategory && await pickCategory(page, editor, post.subcategory, { noFallback: true }))
            || await pickCategory(page, editor, blogCategory(post));
          log(got ? `카테고리: ${got}` : '⚠ 카테고리를 고르지 못함 — 발행할 때 직접 고르세요');
          if (!got) manual.push('카테고리 강팀장·일상 고르기');
          if (!(await pickTopic(page, editor, post).catch(() => false))) manual.push('주제 맛집 고르기');
        }
      } catch (e) {
        warn(`태그 입력 실패 — 저장 후 수동으로 넣으세요. (${e.message})`);
      }
      await closePublishLayer(page, editor);
    }

    if (args.saveDraft || args.reserve) {
      step(args.reserve ? '8. 임시저장 (예약 전에 먼저 저장해 둡니다)' : '8. 임시저장 (발행 버튼은 누르지 않습니다)');
      const { loc, sel } = await findAnywhere(page, editor, TOOLBAR.save, { timeout: 6000 });
      const label = (await loc.innerText().catch(() => '')).trim();
      if (/발행/.test(label)) throw new Error(`저장 버튼 대신 발행 버튼이 잡혔습니다 ("${label}"). 멈춥니다.`);
      await loc.click();
      log(`클릭: ${sel} ("${label || '저장'}")`);
      await sleep(2500);
      await dump(page, 'saved');
      // 그림 8장은 지킨다 (2026-10-03 사용자 지시) — 파일이 있어도 넣다가 빠졌으면 예약하지 않는다 (2026-10-22 그림 3 빠진 채 예약됨)
      if (args.reserve && report.image.fail > 0) {
        console.log(`\n⚠ 그림 ${report.image.fail}장을 넣지 못해 예약하지 않았습니다. 글은 임시저장에 남아 있어요.`);
        process.exitCode = 2;
        return;
      }
      if (args.reserve) {
        const r = await reservePublish(page, editor, post, at);
        if (r.ok) { console.log(`\n✅ 예약발행 완료 — ${at.ymd} ${at.hh}:${at.mm}`); return; }
        console.log(`\n⚠ 예약하지 않았습니다 (${r.why}). 글은 임시저장에 남아 있어요.`);
        process.exitCode = r.full ? 4 : 2;
        return;
      }
      console.log('\n✅ 임시저장 완료 — 발행하지 않았습니다.');
      if (args.reserveSkipped) { console.log(`   (예약하지 않은 이유: ${args.reserveSkipped})`); process.exitCode = 2; }
      log('네이버 글쓰기 화면 오른쪽 위 "저장" 옆 숫자를 누르면 임시저장 목록에서 볼 수 있어요.');
      if (post.category) log(`카테고리는 발행할 때 고르세요: ${blogCategory(post)} · 주제: ${topicFor(post) || '(규칙 없음)'}`);
      if (post.tags?.length) log(`태그: ${post.tags.join(', ')}`);
      log('임시저장 글을 다시 열었을 때 태그가 없으면 발행 패널에서 위 태그를 넣어 주세요.');
      return;
    }

    if (!args.dryRun && !args.publishNow) {
      console.log('\n✅ 본문 입력까지 했습니다. 저장·발행은 하지 않았습니다 (탭은 열어둡니다).');
      return;
    }

    step('8. 발행 설정 열기');
    await clickFirst(page, PUBLISH_OPEN, { timeout: 6000 })
      .catch(() => clickFirst(editor, PUBLISH_OPEN));
    await sleep(1500);
    await dump(page, 'publish-layer');

    if (post.category) {
      step(`9. 카테고리: ${post.category}`);
      await pickCategory(page, editor, blogCategory(post));
    }
    await pickTopic(page, editor, post);

    if (post.tags?.length) {
      step('10. 태그 입력');
      try { await enterTags(page, editor, post.tags); }
      catch (e) { warn(`태그 입력 실패 — 수동으로 넣으세요. (${e.message})`); }
    }

    if (at) {
      step(`11. 예약 설정: ${at.ymd} ${at.hh}:${at.mm}`);
      warn('예약 날짜/시각 자동 입력은 아직 검증 전입니다. 화면에서 꼭 확인하세요.');
      try {
        await findAnywhere(page, editor, ['label[for="radio_time2"]', 'label:has-text("예약")'], { timeout: 5000 }).then((r) => r.loc.click());
        await sleep(800);
        for (const [label, value, sels] of [
          ['시', at.hh, ['select[class*="hour_option"]', 'select[class*="hour"]']],
          ['분', String(Math.floor(+at.mm / 10) * 10).padStart(2, '0'), ['select[class*="minute_option"]', 'select[class*="minute"]']],
        ]) {
          try {
            const r = await findAnywhere(page, editor, sels, { timeout: 3000 });
            await r.loc.selectOption(value);
            log(`${label}: ${value}`);
          } catch { warn(`${label} 선택 실패 — 수동으로 ${value} 지정하세요.`); }
        }
        warn(`날짜(${at.ymd})는 달력에서 직접 고르세요.`);
      } catch { warn('예약 UI 자동 설정 실패 — 수동으로 지정하세요.'); }
      await dump(page, 'schedule');
    }

    if (!args.publishNow) {
      log('DRY-RUN — 발행 버튼을 누르지 않고 멈춥니다. 탭은 열어둡니다.');
      await dump(page, 'dry-run-final');
      console.log('\n✅ DRY-RUN 완료');
      return;
    }

    step('12. 최종 발행 (--publish-now)');
    await findAnywhere(page, editor, ['button[class*="confirm_btn"]'], { timeout: 5000 }).then((r) => r.loc.click());
    await sleep(3000);
    await dump(page, 'published');
    console.log(`\n✅ 완료 — ${at ? `${at.ymd} ${at.hh}:${at.mm} 예약됨` : '발행됨'}`);

  } catch (e) {
    console.error('\n❌ 실패:', e.message);
    await dump(page, 'error').catch(() => {});
    console.error(dumpDir
      ? `\n👉 ${dumpDir} 안의 파일을 보여주시면 선택자를 고치겠습니다.`
      : '\n👉 --dump 를 붙여 다시 실행하면 dumps/ 에 화면과 HTML이 남습니다.');
    process.exitCode = 1;
  } finally {
    // attach 한 브라우저는 사용자 것이다. 종료하지 않고 연결만 해제한다.
    // 이 실행이 연 탭만 닫는다 (2026-11-09 고장 고침 — 글마다 탭이 하나씩 남아 하루 72개까지 쌓여 크롬이 멈췄다).
    // 손으로 보는 --dry-run·--publish-now 는 화면을 확인할 수 있게 남긴다. 실패 화면은 위에서 덤프로 남겼다.
    if (!args.dryRun && !args.publishNow) await Promise.race([page.close({ runBeforeUnload: false }).catch(() => {}), sleep(5000)]);
    await browser.close().catch(() => {});
  }
}

function printManual(manual, report, args) {
  console.log('\n' + '─'.repeat(58));
  if (args.color) console.log(` 색 입히기   : 성공 ${report.color.ok} / 실패 ${report.color.fail}`);
  if (args.images) console.log(` 이미지 넣기 : 성공 ${report.image.ok} / 실패 ${report.image.fail}`);
  if (args.quote) console.log(` 인용구      : 성공 ${report.quote.ok} / 실패 ${report.quote.fail}`);
  if (args.color || args.images) console.log(` 선택 방식   : 마우스 ${stats.select['마우스']} / DOM ${stats.select.DOM}`);
  if (!manual.length) { console.log(' 손으로 할 것: 없음'); console.log('─'.repeat(58)); return; }
  console.log(` 손으로 할 것 (${manual.length}건)`);
  console.log('─'.repeat(58));
  manual.forEach((m, i) => console.log(`  ${String(i + 1).padStart(2)}. ${m}`));
}

main().catch((e) => { console.error('❌', e.message); process.exit(1); });
