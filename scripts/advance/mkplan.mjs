// 그림 계획서 만들기 — 저장소(워크트리) 폴더에서: node <이 파일> <spec.mjs>
// spec.mjs: export default [ { slug, thumb:{…}, images:[…5개] }, … ]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const st = JSON.parse(fs.readFileSync('standards/image-style.json', 'utf8'));
const specs = (await import(pathToFileURL(path.resolve(process.argv[2])).href)).default;
const cap = (s) => s.trim().replace(/\.?$/, '.');
for (const s of specs) {
  const md = fs.readFileSync(`content/posts/${s.slug}.md`, 'utf8');
  const get = (k) => (md.match(new RegExp(`^${k}: *(.*)$`, 'm')) || [])[1]?.trim() || '';
  const t = s.thumb; const shot = st.thumb_shots[t.shot]; if (!shot) throw new Error(`${s.slug}: shot ${t.shot}`);
  const place = t.setting ? '주제' : t.place; const setting = t.setting ? cap(`Setting: ${t.setting}`) : st.thumb_places[t.place];
  if (!setting) throw new Error(`${s.slug}: place ${t.place}`);
  if (!st.thumb_lights[t.light]) throw new Error(`${s.slug}: light ${t.light}`);
  if (shot.사람 && !st.thumb_moods[t.mood]) throw new Error(`${s.slug}: mood ${t.mood}`);
  if (!t.scene.toLowerCase().includes(t.anchor.toLowerCase())) throw new Error(`${s.slug}: anchor 가 scene 에 없음 — ${t.anchor}`);
  const one = { n: 1, file: '01.png', title: t.title,
    prompt: [shot.prompt, setting, cap(t.scene), st.thumb_band_space, st.thumb_lights[t.light], shot.사람 ? cap(`Expression: ${st.thumb_moods[t.mood]}`) : '', st.style_care, st.topic_tail].filter(Boolean).join(' '),
    shot: t.shot, bg: 'natural colors of the real place', note: '대표', thumb_shot: t.shot, thumb_theme: t.theme, thumb_person: shot.사람 ? t.person : '없음', thumb_place: place, thumb_light: t.light,
    ...(shot.사람 ? { thumb_mood: t.mood } : {}), overlay: { kind: 'thumb', look: 'band', theme: t.theme, font: t.font, title: t.text }, anchor: t.anchor };
  const rest = s.images.map((im, i) => {
    const n = i + 2, file = `0${n}.png`;
    if (im.card) return { n, file, title: im.title, kind: 'card', card: im.card };
    if (!im.scene.toLowerCase().includes(im.anchor.toLowerCase())) throw new Error(`${s.slug} ${n}번: anchor 가 scene 에 없음 — ${im.anchor}`);
    return { n, file, title: im.title, prompt: [cap(`Camera and composition: ${im.shot}`), cap(im.scene), cap(`Background: ${im.bg}`), st.style_care, st.topic_tail].join(' '), shot: im.shot, bg: im.bg, anchor: im.anchor };
  });
  // 원고 [이미지 N] 설명도 계획서 title 로 맞춘다
  let out = md; for (const im of [one, ...rest]) out = out.replace(new RegExp(`^\\[이미지 ${im.n}\\].*$`, 'm'), `[이미지 ${im.n}] ${im.title}`);
  if (out !== md) fs.writeFileSync(`content/posts/${s.slug}.md`, out);
  const plan = { slug: s.slug, title: get('title'), source: `${get('publish_at')} ${get('lane')} — 생활보장, 실사풍`, note: '6장 = 대표사진 1 + 장면 + 정보 카드. 정보 카드는 로컬 합성(비용 0)', images: [one, ...rest] };
  fs.writeFileSync(`content/image-plans/${s.slug}.json`, JSON.stringify(plan, null, 1) + '\n'); console.log('계획서', s.slug);
}
