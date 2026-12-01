/**
 * 티스토리 원고 → 본문 HTML.
 *
 * 2026-10-02 사용자 지시: 티스토리도 네이버와 같은 지침으로 쓴다. 그래서 원고 형식은 네이버 원고와 같고
 * (scripts/lib/parse-post.mjs 가 읽는다), 여기서는 그걸 티스토리 에디터에 넣을 HTML 로 바꾸기만 한다.
 *
 *   덩어리(빈 줄로 나뉜 줄들)  → <p> 안에서 줄마다 <br> — 모바일에서 원고 줄바꿈 그대로
 *   덩어리 사이                → 빈 문단 한 줄 (인용구·이미지 위아래는 빼서 붙인다 — 네이버와 같은 규칙)
 *   인용구(소제목)             → <h2> 를 인용구 모양(따옴표 + 밑줄)으로. 구글은 소제목(H2)으로 읽는다
 *   [빨간글씨] [파란글씨]      → 글자색 + 굵게 (#ff0010 / #0078cb)
 *   [노란배경]                 → 배경색 + 굵게 (#ffe94d — 2026-11-09 사용자 "티스토리도 같은 강조로", 그 전 #fff8b2)
 *   [초록배경]                 → 연초록 배경 + 진초록 글씨 + 굵게 (체크포인트 상자, 같은 날)
 *   인용구(말풍선) "…"         → 티스토리 인용구 3번(<blockquote data-ke-style="style3">, 상자) — 티스토리에는 말풍선 모양이 없다
 *   [이미지 N] 설명            → 표시 문단으로 남긴다 (사진 넣기는 아직 손으로)
 *   인사말 앞 사실 한 문장     → 티스토리 인용구 1번(<blockquote data-ke-style="style1">) — 2026-10-13 사용자 지시
 *   [쿠팡 링크]                → opts.coupang 이 있으면 rel="sponsored" 링크 한 줄 (구글: 제휴 링크는 sponsored 로 표시)
 */
import { parsePost, leadBlock } from './parse-post.mjs';
import { isMarker } from './coupang.mjs';

export { parsePost };

const COLOR = {
  red: 'color: #ff0010;',
  blue: 'color: #0078cb;',
  yellow: 'background-color: #ffe94d;',
  green: 'background-color: #dff3e4; color: #0f5a3c;',
};
// 네이버 인용구 4번(라인&따옴표)과 비슷하게: 가운데 정렬, 위에 따옴표, 아래 밑줄
const QUOTE_H2 = 'text-align: center; font-size: 1.3em; line-height: 1.5; padding: 4px 8px 12px; margin: 8px 0 4px; border-bottom: 2px solid #4a3a30;';
const QUOTE_MARK = 'display: block; font-size: 1.6em; line-height: 1; color: #b8a99a;';
const BLANK = '<p data-ke-size="size16">&nbsp;</p>';

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const styled = (t, s) => (s ? `<span style="${COLOR[s]}"><b>${esc(t)}</b></span>` : esc(t));

function lineHtml(l) {
  if (l.segs) return l.segs.map((g) => styled(g.t, g.s)).join('');
  return styled(l.t, l.s);
}

/** post: parsePost() 결과. opts.blocks 로 바꾼 덩어리, opts.coupang = { url, label } (scripts/lib/coupang.mjs), opts.related = [{ title, url }] */
export function toHtml(post, opts = {}) {
  const out = [];
  let prev = null;
  const blocks = opts.blocks || post.blocks;
  const lead = leadBlock(blocks);
  for (const b of blocks) {
    const tight = b.type === 'quote' || b.type === 'image' || prev === 'quote' || prev === 'image';
    // 말풍선(상자 인용구) 위아래 빈 줄은 그대로 둔다 — 소제목처럼 붙이지 않는다
    if (prev && !tight) out.push(BLANK);
    if (b === lead) {
      out.push(`<blockquote data-ke-style="style1">${b.lines.map(lineHtml).join('<br>')}</blockquote>`);
      prev = 'quote'; continue;
    }
    if (opts.coupang && isMarker(b)) {
      out.push(`<p data-ke-size="size16"><a href="${esc(opts.coupang.url)}" target="_blank" rel="sponsored noopener"><b>▶ 쿠팡에서 ${esc(opts.coupang.label)} 보기</b></a></p>`);
      prev = b.type; continue;
    }
    if (b.type === 'bubble') {
      out.push(`<blockquote data-ke-style="style3">${esc(b.lines[0].t)}</blockquote>`);
    } else if (b.type === 'quote') {
      out.push(`<h2 data-ke-size="size26" style="${QUOTE_H2}"><span style="${QUOTE_MARK}">“</span>${esc(b.lines[0].t)}</h2>`);
    } else if (b.type === 'image') {
      out.push(`<p data-ke-size="size16">[이미지 ${b.n}] ${esc(b.lines[0]?.t || '')}</p>`);
    } else {
      out.push(`<p data-ke-size="size16">${b.lines.map(lineHtml).join('<br>')}</p>`);
    }
    prev = b.type;
  }
  // 1차 원문 링크 (2026-12-01 사용자 "개선안 적용해 줘" — 구글은 보험·세금·제도 글의 출처를 중요하게 본다): 원고 source_url 을
  // 출처 줄("…확인한 정보를 바탕으로 정리했어요 / (YYYY년 M월 기준…)") 바로 아래에 보통 링크로. 글자 수 확인과 상관없는 끝 쪽이다
  if (post.sourceUrls?.length) {
    const links = `<p data-ke-size="size16"><b>▶ 원문 확인</b><br>${post.sourceUrls.map((u) => { let h = u; try { h = new URL(u).hostname.replace(/^www\./, ''); } catch {} return `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(h)}</a>`; }).join('<br>')}</p>`;
    const at = out.findIndex((x) => /확인한 정보를 바탕으로/.test(x));
    if (at >= 0) { let k = at; if (out[k + 2] && /기준/.test(out[k + 2]) && !/확인한 정보를 바탕으로/.test(out[k + 2])) k += 2; out.splice(k + 1, 0, BLANK, links); }
    else out.push(BLANK, links);
  }
  // 함께 보면 좋은 글 (2026-11-03 사용자 승인) — 닫는 인사 아래, 같은 블로그 글로 가는 보통 링크 (scripts/lib/tistory-related.mjs)
  if (opts.related?.length) {
    out.push(BLANK);
    out.push(`<p data-ke-size="size16"><b>▶ 함께 보면 좋은 글</b><br>${opts.related.map((r) => `<a href="${esc(r.url)}">${esc(r.title)}</a>`).join('<br>')}</p>`);
  }
  return out.join('\n');
}
