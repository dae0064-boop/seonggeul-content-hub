/**
 * 이 PC 그래픽카드로 그림 만들기 (비용 0, 2026-12-22 사용자 "gpt api 로 이미지 만드는 게 너무 부담").
 *
 * 프로그램 stable-diffusion.cpp + 모델 Z-Image-Turbo (Apache 2.0). 모두 한 폴더(기본 ~/local-image)에 있고,
 * 그 폴더만 지우면 없어진다. 폴더: bin/sd-cli.exe · models/*.gguf · models/ae.safetensors
 *
 * 여러 블로그 작업이 겹치면 그래픽카드 메모리가 모자라므로 gpu.lock 으로 한 번에 한 장만 만든다.
 */
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { launch } from "./overlay.mjs";

const STEPS = 8;
// 1 보다 커야 NEGATIVE(글자 막기)가 듣는다. 대신 한 장이 20초 → 33초 (2026-12-22 시험)
const CFG = process.env.LOCAL_IMAGE_CFG || "2.0";
const NEGATIVE = "text, letters, Chinese characters, Hangul, words, numbers, captions, subtitles, signage, printed labels, logo, watermark, money, extra fingers, deformed hands";
const RUN_LIMIT_MS = 5 * 60_000; // 한 장이 이보다 오래 걸리면 멈춘 것으로 본다
const LOCK_STALE_MS = RUN_LIMIT_MS + 60_000;
const LOCK_WAIT_MS = 60 * 60_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function localPaths(env = process.env) {
  const dir = env.LOCAL_IMAGE_DIR || join(homedir(), "local-image");
  return {
    dir,
    exe: join(dir, "bin", "sd-cli.exe"),
    model: join(dir, "models", "z_image_turbo-Q5_0.gguf"),
    llm: join(dir, "models", "Qwen3-4B-Instruct-2507-Q4_K_M.gguf"),
    vae: join(dir, "models", "ae.safetensors"),
  };
}

// 서류 이름을 적으면 양식 제목·표를 글자로 그린다 → '인쇄 없는 흰 종이' 로 부른다
const PAPER = /\b((?:blank|plain|empty|medical|clinic|hospital|insurance|application|consent|itemized|official|paper)\s+)*(receipts?|prescriptions?|charts?|forms?|certificates?|documents?|statements?|invoices?|contracts?|notices?|leaflets?|brochures?|pamphlets?|bills?)\b(?!\s+(?:envelope|bag|folder|holder|binder|counter|clip))/gi;

// 대표사진 구도 문구(image-style.json thumb_shots)는 "one person…" 같은 틀이라, 앞에 두면 장면에 없는 사람을 주인공으로 그린다.
// 장면 설명 뒤에 짧은 말로 붙인다
const FRAMING = [
  [/one person's face and shoulders/i, "Close-up portrait framing, the faces large in the frame, softly blurred background."],
  [/two people of different ages/i, "Medium shot from the waist up, faces visible."],
  [/close-up of hands only/i, "Tight close-up on the hands, shallow depth of field."],
  [/like a miniature diorama/i, "Wide shot showing the whole place, the people small in the frame."],
  [/hero shot of the one key object/i, "Large still-life close-up of the object, slightly from above, filling the frame."],
  [/top-down flat lay/i, "Top-down flat lay view, objects neatly arranged."],
];

export const isNoPeople = (prompt) => /\bno people\b/i.test(prompt);

/**
 * 계획서 문장을 이 모델에 맞게 바꾼다. 계획서는 GPT 에게 하는 지시("글자를 그리지 마라", "제목 띠가 올라가니 비워라")를
 * 담고 있는데, 이 모델은 금지·이유를 이해하지 못하고 적힌 낱말을 그린다 (2026-12-22 시험 — "title band" 가 글자 띠로 그려졌다).
 * 그래서 지시문은 빼고 보이는 장면으로만 말한다.
 */
export function localPrompt(prompt, { titleBand = false } = {}) {
  const sentences = prompt.split(/(?<=\.)\s+/).filter(Boolean);
  const isWorkerRule = (t) => /^If workers appear/i.test(t);
  const hasWorker = sentences.some((t) => !isWorkerRule(t) && /\bworkers?\b|gloved hands|work gloves/i.test(t));
  // 사람 없는 장면·손만 나오는 장면에서는 사람을 떠올리게 하는 공통 문구를 뺀다 (빼지 않으면 사람이 끼어든다)
  const noPeople = isNoPeople(prompt);
  let framing = "";
  const handsOnly = /hands only|only the hands|no face/i.test(prompt);
  const out = [];
  for (const t of sentences) {
    const shot = /^Camera and composition:/i.test(t) && FRAMING.find(([re]) => re.test(t));
    if (shot) framing = shot[1];
    else if (/^Key object:/i.test(t)) continue;
    else if (/title band/i.test(t)) out.push(framing, titleBand ? "" : "The main subject sits in the upper half of the frame; the lower middle is a plain, softly blurred surface.");
    else if (isWorkerRule(t)) { if (hasWorker && !noPeople && !handsOnly) out.push("Workers wear safety helmets and work gloves and are seen from behind or from the side."); }
    else if (/^No people/i.test(t)) continue;
    else if (/nobody is in pain/i.test(t)) { if (!noPeople && !handsOnly) out.push("Everyone looks calm and comfortable."); }
    else if (/^(Do not|No |Don't)|named first|^Show only what|^Topic-specific/i.test(t)) continue;
    else out.push(t.replace(/^(Camera and composition|Shot type|Setting|Scene|Lighting|Background): /i, ""));
  }
  if (framing && !out.includes(framing)) out.push(framing);
  if (noPeople) out.unshift("Still life product photograph of objects only, in an empty unoccupied room.");
  let text = out.filter(Boolean).join(" ").replace(PAPER, (m, adj, noun) => (/s$/i.test(noun) ? "unprinted plain white paper sheets" : "unprinted plain white paper sheet"));
  if (noPeople) text = text.replace(/,?\s*\bno people\b/gi, "").replace(/real Korean people in real Korean places/gi, "a real Korean place");
  else if (handsOnly) text = text.replace(/real Korean people in real Korean places/gi, "a real Korean place");
  // "calendar" 라고 하면 엉뚱한 연도(2021)를 그려 넣는다 → 빈 네모칸 종이로 부른다 (2026-12-26)
  text = text.replace(/\b((?:blank|empty|wordless|plain)\s+)?(wall|desk|pocket)?\s*calendar\b(\s+(without numbers|with (empty|blank) squares))?/gi,
    (m, adj, kind) => `${m.startsWith(" ") ? " " : ""}${kind === "wall" ? "large wall-mounted " : "small tabletop "}sheet of white paper printed only with a grid of empty squares`);
  return text.replace(/\ba (?=unprinted)/gi, "an ");
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

/** 다른 작업이 그리는 중이면 기다린다. 돌려주는 함수를 부르면 풀린다 */
async function takeLock(file) {
  const until = Date.now() + LOCK_WAIT_MS;
  for (let told = false; ; ) {
    try {
      const fd = openSync(file, "wx");
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return () => rmSync(file, { force: true });
    } catch (e) {
      if (e.code !== "EEXIST" && e.code !== "EPERM") throw e;
    }
    try {
      const pid = Number(readFileSync(file, "utf8"));
      const age = Date.now() - statSync(file).mtimeMs;
      if ((pid && !alive(pid)) || age > LOCK_STALE_MS) { rmSync(file, { force: true }); continue; }
    } catch { /* 그사이 풀렸다 */ }
    if (Date.now() > until) throw new Error("다른 그림 작업이 1시간 넘게 끝나지 않아요");
    if (!told) { console.log("⏳ 다른 그림을 만드는 중이라 차례를 기다려요"); told = true; }
    await sleep(1000);
  }
}

/** 그림 한 장을 file 에 만든다. 걸린 초를 돌려준다 */
// 색 띠 대표사진: 아래 절반은 제목 띠가 덮는다. "위쪽에 그려라"는 문장을 모델이 잘 따르지 않아 주제 사물이 띠에 가려졌다
// (2026-12-22 시험). 그래서 띠 위에 보이는 만큼(가로로 긴 그림)만 만들고, 아래는 맨 아랫부분을 뒤집어 흐리게 이어 붙인다
const BAND_VISIBLE = 0.625;

async function extendDown(file, w, h) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const out = await page.evaluate(async ({ src, w, h }) => {
      const im = new Image(); im.src = src; await im.decode();
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d"), top = im.height, rest = h - top;
      // 뒤집은 그림을 먼저 그대로 깔고 그 위에 흐린 것을 덮는다 (흐린 가장자리는 투명해져 이음매에 어두운 줄이 생긴다)
      g.save(); g.translate(0, top * 2); g.scale(1, -1); g.drawImage(im, 0, 0); g.filter = "blur(14px)"; g.drawImage(im, 0, 0); g.restore();
      g.drawImage(im, 0, 0);
      return rest > 0 ? c.toDataURL("image/png").split(",")[1] : null;
    }, { src: `data:image/png;base64,${readFileSync(file).toString("base64")}`, w, h });
    if (out) writeFileSync(file, Buffer.from(out, "base64"));
  } finally { await browser.close(); }
}

/** @param {boolean} [o.titleBand] 아래쪽에 색 띠 제목이 올라가는 대표사진 */
export async function generateLocal({ prompt, size, file, titleBand = false, env = process.env }) {
  const p = localPaths(env);
  for (const f of [p.exe, p.model, p.llm, p.vae]) if (!existsSync(f)) throw new Error(`로컬 그림 파일이 없어요: ${f}`);
  const [w, h] = size.split("x");
  const genH = titleBand ? String(Math.round((Number(h) * BAND_VISIBLE) / 64) * 64) : h;
  const release = await takeLock(join(p.dir, "gpu.lock"));
  const started = Date.now();
  try {
    rmSync(file, { force: true }); // 옛 그림이 남아 있으면 실패해도 성공으로 보인다
    const r = spawnSync(p.exe, [
      "--diffusion-model", p.model, "--llm", p.llm, "--vae", p.vae,
      "-p", localPrompt(prompt, { titleBand }), "-n", isNoPeople(prompt) ? `person, people, human body, face, ${NEGATIVE}` : NEGATIVE, "--cfg-scale", CFG, "--steps", String(STEPS), "-W", w, "-H", genH,
      "--attn-type", "off,diffusion=flash", "--offload-to-cpu", "--seed", String(Math.floor(Math.random() * 2 ** 31)), "-o", file,
    ], { encoding: "utf8", timeout: RUN_LIMIT_MS, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    if (r.status !== 0 || !existsSync(file)) {
      const why = r.error?.message || `${r.stdout}\n${r.stderr}`.trim().split(/\r?\n/).slice(-4).join(" / ");
      throw new Error(`그림을 만들지 못했어요 (${why.slice(0, 400)})`);
    }
    if (genH !== h) await extendDown(file, Number(w), Number(h));
    return (Date.now() - started) / 1000;
  } finally {
    release();
  }
}
