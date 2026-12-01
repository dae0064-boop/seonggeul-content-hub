/**
 * 원고 정본(.md) 파서.
 *
 * 형식
 *   ---
 *   title: 제목
 *   main_keyword: 메인 키워드
 *   sub_keywords: 서브1, 서브2
 *   category: 생활정보
 *   tags: 태그1, 태그2
 *   publish_at: 2026-10-02 09:00   ← 예약발행 시각 (draft-day -Reserve 가 쓴다)
 *   related: 지난 글 제목 | 지난 글 제목   ← 글 끝 "함께 보면 좋은 글" (발행된 내 글 1~2편, 2026-10-07 사용자 승인)
 *   lead_keyword: 첫 인용구 키워드        ← 고정 인사말 앞 첫 인용구에 넣는, 제목과 다른 주제 키워드 (2026-10-15 원고부터)
 *   source_url: https://… | https://…    ← 출처 ①(기관 자료) 글의 원문 주소 1~2개. 발행 때 출처 줄 아래 링크 카드 (2026-10-19 원고부터)
 *   slot: 홈판                            ← 하루 2편 홈판형 글 표시. 제목을 공감형으로 쓴다 (2026-10-26 원고부터)
 *   title_test: 반전 | 기본               ← 홈판형 제목 시험 (2026-11-06~11-19 원고, 생활 홈판형만 — lint-post TITLE_TEST)
 *   greet: 1~6 · close: 1~5 · emph: A|B|C · title_type: 질문|숫자|상황|비교 · heads: 짧은형|기본|긴형
 *                                         ← 글 모양 돌려 쓰기 2 (2026-11-23 네이버 원고부터, lint-post VARY2_FROM)
 *   issue: 연예 | 정책                    ← 이슈 글 (2026-11-06 원고부터, 사용자 — 연예·방송·정책 이슈로 홈판 조회수). slot: 홈판 과 함께
 *   ---
 *
 *   본문 줄1
 *   본문 줄2            ← 빈 줄까지가 한 덩어리
 *
 *   인용구(소제목) 소제목 텍스트
 *
 *   [빨간글씨]강조되는 줄[/빨간글씨]
 *   [노란배경]배경색 들어가는 줄[/노란배경]
 *   75세 이상은 [파란글씨]10월 12일[/파란글씨]부터예요   ← 줄 안의 낱말만 칠할 수도 있다
 *
 * 강조 태그는 줄 경계를 넘어갈 수 있다(여러 줄을 한 번에 감싸는 경우).
 * 결과: 줄 전체가 한 색이면 { t, s }, 일부만 칠했으면 { t, segs: [{ t, s? }] }.
 * post.marks 에 색별 표시 개수(여러 줄을 감싼 태그도 1곳)를 담는다.
 */

// 초록배경 = 체크포인트·정리 덩어리 (2026-11-09 사용자 — 한다팀장 블로그보다 강조가 약하다, 11/10 네이버 원고부터)
const STYLE = { 빨간글씨: 'red', 노란배경: 'yellow', 파란글씨: 'blue', 초록배경: 'green' };
const TAG_RE = /\[(\/?)(빨간글씨|노란배경|파란글씨|초록배경)\]/g;
const QUOTE_PREFIX = '인용구(소제목)';
// 대화 한 줄을 네이버 말풍선 인용구(3번)로 (같은 날 사용자) — 소제목이 아니라 소제목 수·그림 자리 규칙에 들어가지 않는다
const BUBBLE_PREFIX = '인용구(말풍선)';

export function parsePost(raw) {
  let meta = {};
  let body = raw;

  const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(raw);
  if (fm) {
    for (const line of fm[1].split(/\r?\n/)) {
      const m = /^([A-Za-z_]+):\s*(.*)$/.exec(line.trim());
      if (m) meta[m[1]] = m[2].trim();
    }
    body = raw.slice(fm[0].length);
  }

  const blocks = [];
  const warnings = [];
  let carry = null; // 줄을 넘어 이어지는 강조
  const marks = { red: 0, yellow: 0, blue: 0, green: 0 };

  for (const chunk of body.trim().split(/\r?\n\s*\r?\n/)) {
    const lines = chunk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;

    // [이미지 N] 설명 — 사진 들어갈 자리. 본문으로 입력하지 않는다.
    const im = /^\[이미지\s*(\d+)\]\s*(.*)$/.exec(lines[0]);
    if (im) {
      blocks.push({ type: 'image', n: Number(im[1]), lines: [{ t: im[2].trim() }] });
      // 그림 바로 다음 줄(공식 사진 출처 "[사진 출처 N]")은 글로 남긴다 — 발행 때 출처 글자로 바뀐다
      if (lines.length > 1) blocks.push({ type: 'p', lines: lines.slice(1).map((t) => ({ t })) });
      continue;
    }

    if (lines[0].startsWith(BUBBLE_PREFIX)) {
      const text = lines[0].slice(BUBBLE_PREFIX.length).trim();
      if (!text) warnings.push('인용구(말풍선) 뒤에 텍스트가 없습니다.');
      if (lines.length > 1) warnings.push(`말풍선은 한 줄이어야 합니다: "${text}"`);
      blocks.push({ type: 'bubble', lines: [{ t: text }] });
      continue;
    }

    if (lines[0].startsWith(QUOTE_PREFIX)) {
      const text = lines[0].slice(QUOTE_PREFIX.length).trim();
      if (!text) warnings.push('인용구(소제목) 뒤에 텍스트가 없습니다.');
      if (lines.length > 1) warnings.push(`인용구는 한 줄이어야 합니다: "${text}"`);
      blocks.push({ type: 'quote', lines: [{ t: text }] });
      continue;
    }

    const out = [];
    for (const line of lines) {
      const segs = [];
      let last = 0, m;
      TAG_RE.lastIndex = 0;
      while ((m = TAG_RE.exec(line))) {
        if (m.index > last) segs.push({ t: line.slice(last, m.index), s: carry ? STYLE[carry] : null });
        if (m[1]) carry = null;
        else { carry = m[2]; marks[STYLE[m[2]]]++; }
        last = m.index + m[0].length;
      }
      if (last < line.length) segs.push({ t: line.slice(last), s: carry ? STYLE[carry] : null });

      const t = segs.map((x) => x.t).join('').trim();
      if (!t) continue;
      // 앞뒤 공백만 있는 조각은 정리
      const real = segs.filter((x) => x.t.trim());
      const styles = new Set(real.map((x) => x.s));
      if (styles.size === 1 && real[0].s) out.push({ t, s: real[0].s });
      else if ([...styles].some(Boolean)) {
        const clean = segs.filter((x) => x.t).map((x) => (x.s ? { t: x.t, s: x.s } : { t: x.t }));
        clean[0].t = clean[0].t.replace(/^\s+/, '');
        clean[clean.length - 1].t = clean[clean.length - 1].t.replace(/\s+$/, '');
        out.push({ t, segs: clean.filter((x) => x.t) });
      } else out.push({ t });
    }
    if (out.length) blocks.push({ type: 'p', lines: out });
  }

  if (carry) warnings.push(`강조 태그가 닫히지 않았습니다: [${carry}]`);

  return {
    title: meta.title || '',
    category: meta.category || '',
    tags: meta.tags ? meta.tags.split(',').map((s) => s.trim()).filter(Boolean) : [],
    mainKeyword: meta.main_keyword || '',
    subKeywords: meta.sub_keywords ? meta.sub_keywords.split(',').map((s) => s.trim()).filter(Boolean) : [],
    publishAt: meta.publish_at || '',
    format: (meta.format || '').trim(),
    related: meta.related ? meta.related.split('|').map((s) => s.trim()).filter(Boolean) : [],
    leadKeyword: (meta.lead_keyword || '').trim(),
    slot: (meta.slot || '').trim(),
    issue: (meta.issue || '').trim(),
    movedFrom: (meta.moved_from || '').trim(), // 다른 날에서 옮긴 원고 — lint 가 쓴 날 기준 규칙을 쓴다
    subcategory: (meta.subcategory || '').trim(), // 블로그 하위 카테고리 (2026-11-04 사용자 — 연예·방송 안에서도 드라마·예능, 뉴스도 정책·이슈로). 못 찾으면 위 카테고리로
    titleTest: (meta.title_test || '').trim(),   // 홈판형 제목 시험 반전 | 기본 (2026-11-02 사용자)
    people: (meta.people || '').trim(),   // 이슈 글에 나오는 실존 인물 이름 (그림 계획서 검사용)   // 이슈 글 (연예·정책) — lint-post ISSUE_FROM
    // 글 모양 돌려 쓰기 2 (2026-11-23 네이버 원고부터 — lint-post VARY2_FROM): 인사 1~6 · 닫는 인사 1~5 · 강조 팔레트 A·B·C · 제목 모양 · 소제목 길이
    greet: (meta.greet || '').trim(),
    close: (meta.close || '').trim(),
    emph: (meta.emph || '').trim().toUpperCase(),
    titleType: (meta.title_type || '').trim(),
    heads: (meta.heads || '').trim(),
    tone: (meta.tone || '').trim(),   // 말투 (2026-11-03 원고부터 — 하루 20편, 같은 주제라도 다른 느낌으로. lint-post TONES)
    lane: (meta.lane || '').trim(),   // 네이버 칸 (2026-11-30 원고부터 — lint-post LANE_FROM: 흔한실비 · 주변 · 코드기준 · 돌봄 · 금융)
    extra: (meta.extra || '').trim(),
    draftOnly: (meta.draft_only || '').trim(),   // 확인용 원고 (2026-11-03 사용자 "써서 임시저장해줘") — draft-test 로 임시저장만, 아침 예약은 건너뛴다   // 하루 5편 밖에 사용자가 따로 부탁한 글 (2026-10-26 쇼핑 커넥트 시험) — 하루 배분 검사에서 뺀다
    coupang: (meta.coupang || '').trim(),   // 티스토리 쿠팡 파트너스 글 — 상품 키워드 (content/affiliate/coupang-links.tsv)
    brandconnect: (meta.brandconnect || '').trim(),
    topic: (meta.topic || '').trim(),   // 네이버 글 주제 (발행 패널 '주제') — 없으면 scripts/lib/naver-topic.mjs 규칙으로 고른다   // 네이버 쇼핑 커넥트 글 — 상품 키워드 (content/affiliate/brandconnect-links.tsv)
    hub: meta.hub || '',                       // 티스토리 정리 글 (2026-12-07 원고부터 주 1편, related 8개까지)
    sourceUrls: meta.source_url ? meta.source_url.split('|').map((s) => s.trim()).filter(Boolean) : [],
    blocks,
    marks,
    warnings,
  };
}

/**
 * 고정 인사말 앞 첫 덩어리(사실 한 문장, 2026-10-12 원고부터). 발행할 때 인용구 1번(따옴표)으로 넣는다
 * (2026-10-13 사용자 지시 — 글자만 두지 말고 인용구로). 인사 없는 홈판형(2026-11-03 원고부터)은 첫 덩어리. 없으면 null. .json 의 blocks 에도 그대로 쓴다.
 */
export const OPEN_GREETING = '안녕하세요';
export function leadBlock(blocks) {
  // 2026-11-19 네이버 원고부터 대표사진 [이미지 1] 이 사실 한 문장 바로 다음에 온다 (lint-post TOP_IMG_FROM) — 그림은 건너뛰고 다음 글 덩어리를 본다
  const a = (blocks || [])[0];
  const b = (blocks || []).slice(1).find((x) => x.type !== 'image');
  if (!(a?.type === 'p' && a.lines.length <= 2 && a.lines[0]?.t !== OPEN_GREETING && b)) return null;
  if (b.type === 'p' && b.lines[0]?.t === OPEN_GREETING) return a;
  // 홈판형은 고정 인사 없이 첫 문장 → 바로 본론 (2026-11-01 사용자). 인사가 어디에도 없으면 첫 덩어리가 첫 문장이다
  return blocks.some((x) => x.type === 'p' && x.lines[0]?.t === OPEN_GREETING) ? null : a;
}

/** 자동화 스크립트가 실제로 입력할 텍스트 줄만 평평하게 뽑는다. */
export function flatLines(post) {
  return post.blocks.flatMap((b) => b.lines.map((l) => ({ ...l, block: b.type })));
}
