/**
 * 연예 이슈 블로그(skwon_) 공통 기준 — plan.mjs(그림 문장)와 lint.mjs(검사)가 같이 쓴다.
 * 규칙 정본 설명: content/ent/README.md
 */
export const START = '2026-12-02';            // 첫 원고 날짜 (2026-12-01 사용자 — 하루 5편, 예약까지 자동)
export const PER_DAY = 5;
// 예약 시각 — 하루에 고르게 펼친다 (README 7: 한꺼번에 몰아 올리지 않음). 아침 07시대에 원고를 쓰고 아침 PC 가 예약한다
export const SLOTS = ['11:30', '14:00', '17:00', '19:30', '21:30'];
export const TITLE_TYPES = ['실명', '이름숨김', '비교', '나이반전', '궁금증'];
export const TOPICS = ['스타·연예인', '방송', '드라마', '영화', '음악', '패션·미용'];
// 블로그 카테고리 (2026-12-01 사용자 "카테고리 만들어줘" — skwon_ 블로그에 만듦) → 어울리는 네이버 주제
export const CATEGORIES = { '드라마': ['드라마'], '예능': ['방송'], '스타 패션': ['패션·미용'], '스타 소식': ['스타·연예인', '영화', '음악', '방송'] };
export const IMAGES = 6;                       // 대표 1 + 본문 5 (강의: 5장 이상)
export const PHOTOS = [3, 4];                  // 실제 사진(kind: photo) 장수 — 대표 1 포함 (2026-12-02 사용자 "AI 사진 말고 드라마·연예 사진으로")
export const PHOTOS_FROM = '2026-12-03';      // 이 날짜 원고부터 실제 사진 규칙
export const STILLS_MAX = 4;                   // 방송사 장면 사진(공식 유튜브 표지 포함)은 4장까지 — 2026-12-03 사용자 "대표사진을 실제 사진으로" 로 3 → 4
// 2026-12-03 사용자 "블로그 메인 사진을 실제 사진으로, 저렇게 쓰면 누가 뭔지 알고 들어오냐" — 12/3 인물 사진(위키미디어) 5편 모두 못 찾아 대표사진이 단색 바탕이 됐다.
// 이 날짜 원고부터 사진 칸은 모두 photo.still(방송사 공식 유튜브 표지·공식 홈페이지) 필수, person 은 덧붙이는 예비로만
export const STILL_ALL_FROM = '2026-12-04';
// 2026-12-09 사용자 "사진이 너무 양쪽으로 짤려, 글자는 따로 입력하지 말아봐 사진을 너무 가린다" — 대표사진을 16:9 방송 사진에서
// 정사각형으로 잘라 글씨 띠를 얹던 것을 그만둔다. 이 날짜 원고부터 사진은 원본 비율 그대로, overlay(글씨) 없음
export const NO_OVERLAY_FROM = '2026-12-10';
export const CARDS = [1, 2];                   // 정보 카드 장수
export const CHARS = [1200, 1600];             // 본문 공백 제외 — 2026-12-03 사용자 "글자수가 너무 짧다" → 900~1,400 에서 올림
export const HEADS = [5, 6];                   // 소제목 수 (그림 2~6 이 소제목 바로 다음)
// 2026-12-07 사용자 "글이 1000자 정도던데 더 노출이 잘되도록" — 이 날짜 원고부터 길게 + 검색 질문(Q&A)
export const LONG_FROM = '2026-12-07';
export const CHARS2 = [1800, 2300];            // 본문 공백 제외
export const HEADS2 = [6, 7];                  // 소제목 수 (Q&A 소제목 포함)
export const MAIN_MIN2 = 7;                    // 메인 키워드 본문 횟수
export const SUB_MIN2 = 3;                     // 서브 키워드 각 횟수
export const QA2 = [2, 3];                     // "Q." 질문 줄 수 — 소제목 "… Q&A" 아래, 자동완성 질문으로

/** 글 전체 빛·분위기 — 계획서 "mood" */
export const MOODS = {
  stage: 'dramatic stage lighting with soft spotlights and gentle haze',
  studio: 'clean bright TV studio lighting, soft and even',
  night: 'night city mood with warm bokeh lights in the background',
  daylight: 'soft natural daylight, calm and airy',
  warm: 'warm golden indoor light, cozy tones',
  cool: 'cool blue-toned light, calm and modern',
};
export const STYLE = (mood) => `Realistic editorial photograph taken with a full-frame camera, ${MOODS[mood] || MOODS.studio}, shallow depth of field, rich but natural colors, Korean setting.`;
// 저작권·초상권 (README 5): 실존 인물 얼굴을 그리지 않는다 — 사람 자체를 넣지 않는다
export const NO_PEOPLE = 'No people, faces, silhouettes or human figures anywhere in the image; show only objects, places and light.';
export const NO_TEXT = 'Do not draw any written words, letters, numbers or logos anywhere in the image; signs, screens, posters, papers and labels stay blank. No brand marks, no broadcaster logos.';
export const THUMB = 'Keep the top third of the image calm and simple, slightly out of focus, with nothing important in it, so a title can be placed there later. Put the main subject in the lower two thirds.';
export const THEMES = ['navy', 'forest', 'burgundy', 'cobalt', 'teal', 'plum', 'charcoal', 'brick', 'olive', 'rose'];
