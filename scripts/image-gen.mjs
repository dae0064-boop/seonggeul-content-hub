#!/usr/bin/env node
/**
 * 블로그 이미지 생성 (OpenAI)
 *
 *   node scripts/image-gen.mjs "가을 거실에서 선풍기 날개를 닦는 모습"
 *   node scripts/image-gen.mjs "..." --size 1536x1024 --out content/images/2026-10-01-fan
 *
 * 기본값: 모델 gpt-image-2, 품질 low (1장 약 $0.006), 1024x1024.
 *   --model   IMAGE_MODEL 로도 바꿀 수 있다
 *   --quality low | medium | high
 *   --size    1024x1024 | 1536x1024(가로) | 1024x1536(세로)
 *   --n       장수 (기본 1)
 *   --out     저장 폴더 (기본 content/images/<오늘>)
 *   --name    파일 이름 (확장자 빼고). 주면 시각 대신 이 이름으로 저장한다
 *   --engine  openai(기본) | local — local 은 이 PC 그래픽카드로 만든다 (비용 0, lib/local-image.mjs).
 *             .env 의 IMAGE_ENGINE=local 로 켜고, 그 줄을 지우면 OpenAI 로 돌아간다. local 이 실패해도 OpenAI 를 대신 부르지 않는다 (몰래 돈이 나가지 않게)
 *   --raw     그림 글자 금지 문장을 덧붙이지 않는다 (프롬프트에 이미 들어 있을 때)
 *
 * 그림에 글자를 넣지 말라는 문장을 항상 덧붙인다. 싼 모델은 한글이 깨진다.
 * 제목 글씨가 필요하면 그림을 만든 뒤 따로 얹는다.
 *
 * 키는 OPENAI_API_KEY 환경 변수, 없으면 저장소 루트 .env 에서 읽는다.
 * 외부 패키지를 쓰지 않는다. Node 18 이상이면 그냥 돌아간다.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { generateLocal } from "./lib/local-image.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API_BASE = process.env.OPENAI_API_BASE || "https://api.openai.com/v1";
const NO_TEXT = "Do not include any text, letters, numbers, logos or watermarks in the image.";

function loadEnv() {
  const path = join(ROOT, ".env");
  if (!existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return env;
}

function die(msg) {
  console.error(`❌ ${msg}`);
  process.exit(1);
}

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: "string" },
    engine: { type: "string" },
    "title-band": { type: "boolean" }, // local 에서만: 아래에 색 띠 제목이 올라가는 대표사진
    quality: { type: "string", default: "low" },
    size: { type: "string", default: "1024x1024" },
    n: { type: "string", default: "1" },
    out: { type: "string" },
    name: { type: "string" },
    raw: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  },
});

if (opt.help || !positionals.length) {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ""));
  process.exit(opt.help ? 0 : 1);
}

const env = { ...loadEnv(), ...process.env };
const engine = (opt.engine || env.IMAGE_ENGINE || "openai").trim();
if (!["openai", "local"].includes(engine)) die("--engine (IMAGE_ENGINE) 은 openai 나 local 이에요");
const key = (env.OPENAI_API_KEY || "").trim();
if (engine === "openai" && !key) die("OPENAI_API_KEY 가 없어요. 윈도우는 launchers/tools/openai-key.cmd, 그 밖은 .env 에 넣으세요");

const model = opt.model || env.IMAGE_MODEL || "gpt-image-2";
const n = Number(opt.n);
if (!["low", "medium", "high"].includes(opt.quality)) die("--quality 는 low / medium / high 중 하나예요");
if (!/^\d+x\d+$/.test(opt.size)) die("--size 는 1024x1024 같은 모양이어야 해요");
if (!Number.isInteger(n) || n < 1 || n > 4) die("--n 은 1~4 사이로 주세요");

const today = new Date().toISOString().slice(0, 10);
const outDir = resolve(opt.out || join(ROOT, "content", "images", today));

const prompt = opt.raw ? positionals.join(" ") : `${positionals.join(" ")}\n\n${NO_TEXT}`;
const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(9, 15);
const base = opt.name ? opt.name.replace(/[\\/:*?"<>|]/g, "_") : stamp;
const fileOf = (i, total) => join(outDir, `${base}${total > 1 ? `-${i + 1}` : ""}.png`);

if (engine === "local") {
  mkdirSync(outDir, { recursive: true });
  for (let i = 0; i < n; i++) {
    const file = fileOf(i, n);
    const sec = await generateLocal({ prompt, size: opt.size, file, titleBand: opt["title-band"], env }).catch((e) => die(e.message));
    console.log(`🖥  이 PC 에서 만듦 (비용 0) ${opt.size}, ${sec.toFixed(0)}초`);
    console.log(`✅ ${file}`);
  }
  process.exit(0);
}

console.log(`🎨 ${model} / ${opt.quality} / ${opt.size} × ${n}`);
// 1분당 장수 한도(429)에 걸리면 기다렸다 다시 보낸다 (2026-10-03 — 5편 40장을 한꺼번에 만들다 절반이 429 로 빠졌다)
const body = JSON.stringify({
  model,
  prompt,
  size: opt.size,
  quality: opt.quality,
  n,
});
let res, text;
for (let attempt = 1; ; attempt++) {
  res = await fetch(`${API_BASE}/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body,
  }).catch((e) => die(`OpenAI 에 접속하지 못했어요 (${e.cause?.code || e.message})`));
  text = await res.text();
  if (res.status !== 429 || attempt >= 8 || /quota|billing/i.test(text)) break;
  const sec = Math.min(90, Math.ceil(Number((/try again in ([\d.]+)s/i.exec(text) || [])[1]) || 20) + 3);
  console.log(`⏳ 1분당 한도에 걸려 ${sec}초 기다렸다 다시 보내요 (${attempt}/7)`);
  await new Promise((r) => setTimeout(r, sec * 1000));
}
if (!res.ok) {
  let msg = text.slice(0, 300);
  try { msg = JSON.parse(text).error.message; } catch {}
  if (res.status === 401) die("키가 맞지 않아요 (401)");
  if (/verif/i.test(msg)) die(`${model} 은 OpenAI 조직 인증이 필요해요 — ${msg}`);
  // 크레딧이 바닥나면 기다려도 안 된다 (2026-10-22 — 글마다 4번씩 다시 해 1시간 넘게 걸림). 종료 코드 3 으로 알린다
  if (/no credits|quota|billing/i.test(msg)) { console.error(`❌ HTTP ${res.status} — ${msg}`); console.error("❌ OpenAI 크레딧이 없어요 — 충전 전에는 그림을 만들 수 없어요"); process.exit(3); }
  die(`HTTP ${res.status} — ${msg}`);
}

const { data = [], usage } = JSON.parse(text);
mkdirSync(outDir, { recursive: true });
data.forEach((d, i) => {
  if (!d.b64_json) die("응답에 이미지가 없어요");
  const file = fileOf(i, data.length);
  writeFileSync(file, Buffer.from(d.b64_json, "base64"));
  console.log(`✅ ${file}`);
});
if (usage) console.log(`   토큰: 입력 ${usage.input_tokens ?? "?"} / 출력 ${usage.output_tokens ?? "?"}`);
