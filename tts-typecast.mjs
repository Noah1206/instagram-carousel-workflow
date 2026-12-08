#!/usr/bin/env node
// Typecast API 음성 합성 (인터넷·크레딧 사용: 1글자 = 1크레딧). make.mjs가 목소리 이름이 tc_/uc_로 시작하면 tts.py 대신 이걸 부른다.
// 사용: node tts-typecast.mjs <voice_id> <빠르기 0.5~2.0> <out1.wav> <문장1> [<out2.wav> <문장2> …]
//       node tts-typecast.mjs voices        ← 남자 목소리 목록 (ssfm-v31)
// 출력: 한 줄에 하나씩 "길이(초)<TAB>파일" (tts.py와 같음)
// API 키: 프로젝트 폴더의 .env 에 TYPECAST_API_KEY=... 한 줄 (사용자가 직접 넣는다)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url)); // 폴더 이름이 한글이라 URL 그대로 쓰면 %xx로 깨진다
const env = fs.existsSync(path.join(ROOT, ".env")) ? fs.readFileSync(path.join(ROOT, ".env"), "utf8") : "";
const KEY = process.env.TYPECAST_API_KEY || env.match(/^\s*TYPECAST_API_KEY\s*=\s*["']?([^"'\s]+)/m)?.[1];
if (!KEY) { console.error("Typecast API 키가 없습니다 → 프로젝트 폴더 .env 에 TYPECAST_API_KEY=... 를 넣어 주세요."); process.exit(1); }
const API = "https://api.typecast.ai", MODEL = "ssfm-v31";
const call = async (p, body) => {
  const r = await fetch(API + p, { method: body ? "POST" : "GET", headers: { "X-API-KEY": KEY, ...(body && { "Content-Type": "application/json" }) }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`Typecast ${r.status} ${await r.text()}`);
  return r;
};

const [voice, speed, ...rest] = process.argv.slice(2);
if (voice === "voices") {
  const list = await (await call(`/v3/voices?model=${MODEL}&gender=male`)).json();
  for (const v of list) console.log([v.voice_id, v.voice_name?.kor ?? v.voice_name?.eng ?? "", v.age ?? "", (v.use_cases ?? []).join(","), v.models.find((m) => m.version === MODEL)?.emotions.join(",") ?? ""].join("\t"));
  process.exit(0);
}
const lines = []; // 대사 앞뒤 문맥을 같이 넘겨 말투(Smart Emotion)가 장면끼리 이어지게 한다
for (let i = 0; i < rest.length; i += 2) lines.push({ out: rest[i], text: rest[i + 1] });
for (const [i, { out, text }] of lines.entries()) {
  const r = await call("/v1/text-to-speech", {
    voice_id: voice, text, model: MODEL, language: "kor",
    prompt: { emotion_type: "smart", previous_text: lines[i - 1]?.text ?? "", next_text: lines[i + 1]?.text ?? "" },
    output: { audio_tempo: Number(speed), audio_format: "wav" },
  });
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(out, buf);
  const rate = buf.readUInt32LE(28); // WAV 헤더의 초당 바이트 수
  const data = buf.indexOf("data") + 8;
  console.log(`${((buf.length - data) / rate).toFixed(3)}\t${out}`);
}
