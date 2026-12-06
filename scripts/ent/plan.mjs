#!/usr/bin/env node
/**
 * 연예 이슈 블로그(skwon_) 그림 계획서 채우기 (2026-12-01). 계획서에는 장면(scene)만 짧게 적고,
 * 이 스크립트가 원고의 [이미지 N] 설명을 title 로, 스타일·금지 문장을 붙인 prompt 를 채운다.
 * 규칙 정본: content/ent/README.md 5 "이미지 — 저작권 걱정 없는 것만". 기준 값: scripts/ent/rules.mjs
 *
 *   node scripts/ent/plan.mjs content/ent/image-plans/<슬러그>.json [...]
 *
 * 계획서 모양:
 *   { "slug": "...", "brand": "연예", "mood": "stage",
 *     "images": [
 *       { "n": 1, "scene": "an empty TV studio set ...", "overlay": { "kind": "thumb", "title": "첫 줄\n둘째 줄", "look": "band", "theme": "plum" } },
 *       { "n": 2, "scene": "..." },
 *       { "n": 4, "kind": "card", "card": { "type": "steps", "title": "...", "items": [...] } } ] }
 * 다시 돌려도 된다 (scene 이 그대로면 prompt 도 같다).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePost } from '../lib/parse-post.mjs';
import { STYLE, NO_PEOPLE, NO_TEXT, THUMB } from './rules.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const files = process.argv.slice(2);
if (!files.length) { console.error('사용법: node scripts/ent/plan.mjs content/ent/image-plans/<슬러그>.json'); process.exit(1); }

for (const f of files) {
  const plan = JSON.parse(fs.readFileSync(f, 'utf8'));
  const md = path.join(ROOT, 'content', 'ent', 'posts', `${plan.slug}.md`);
  if (!fs.existsSync(md)) { console.error(`❌ 원고 없음: ${md}`); process.exitCode = 1; continue; }
  const spots = Object.fromEntries(parsePost(fs.readFileSync(md, 'utf8')).blocks.filter((b) => b.type === 'image').map((b) => [b.n, b.lines[0].t]));
  plan.brand = '연예';
  plan.images = plan.images.map((im) => {
    const out = { n: im.n, file: `${String(im.n).padStart(2, '0')}.png`, title: spots[im.n] || im.title || '' };
    if (im.kind === 'card') return { ...out, kind: 'card', card: im.card };
    // 실제 사진 (2026-12-02 사용자 "AI 사진 말고 드라마·연예 사진으로") — 방송사 공식 장면 사진(still) 또는 그 사람 혼자 나온 자유 이용 사진(person·file).
    // 못 받으면 scene 으로 사람 없는 AI 그림을 대신 만든다 (그래서 prompt 도 채운다)
    if (im.kind === 'photo') { out.kind = 'photo'; out.photo = im.photo; }
    out.scene = im.scene || '';
    out.prompt = [`Scene: ${out.scene}`, im.overlay?.kind === 'thumb' ? THUMB : '', STYLE(plan.mood), NO_PEOPLE, NO_TEXT].filter(Boolean).join(' ');
    // 대표사진 글씨는 가운데 아래(pos safe) — 네이버가 16:9 로 잘라도 글씨가 남게 (2026-12-07 사용자 "글자가 잘려서 나와")
    if (im.overlay) out.overlay = im.overlay.kind === 'thumb' ? { ...im.overlay, pos: 'safe' } : im.overlay;
    return out;
  });
  fs.writeFileSync(f, JSON.stringify(plan, null, 2) + '\n');
  console.log(`✅ ${f} (${plan.images.length}장)`);
}
