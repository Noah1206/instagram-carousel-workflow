#!/usr/bin/env node
// 음원 → 비트 격자 music/<이름>.json : BPM, 박 간격, 마디 첫 박, 스톰프(저음)·클랩(고음) 타격 시점
// 사용: node beats.mjs music/claps.wav [--meta '{"title":"…","license":"…"}']     자가검증: node beats.mjs --selftest
// make.mjs가 이 json을 읽어 모든 컷·글자 등장을 격자에 맞춘다. 측정은 HyperFrames `audio`(이미 설치된 도구)를 쓴다.
import { spawnSync } from "node:child_process";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
if (+process.versions.node.split(".")[0] < 22) {
  const nvm = path.join(os.homedir(), ".nvm/versions/node");
  const node = ["/opt/homebrew/bin/node", ...(fs.existsSync(nvm) ? fs.readdirSync(nvm).filter((v) => +v.slice(1).split(".")[0] >= 22).map((v) => path.join(nvm, v, "bin/node")) : [])].find((p) => fs.existsSync(p));
  if (!node) throw new Error("Node 22.19 이상이 필요합니다");
  process.exit(spawnSync(node, process.argv.slice(1), { stdio: "inherit" }).status ?? 1);
}
const HF = path.join(os.homedir(), ".claude/skills/hyperframes/scripts/plugin-cli.mjs");
const ENV = { ...process.env, PATH: path.dirname(process.execPath) + ":" + process.env.PATH, npm_config_cache: path.join(ROOT, ".cache/npm") };
const r3 = (n) => Math.round(n * 1000) / 1000;
const measure = (file, only, extra = []) => {
  const r = spawnSync("node", [HF, "audio", file, "--only", only, "--json", ...extra], { encoding: "utf8", env: ENV, maxBuffer: 1 << 27 });
  if (r.status !== 0) throw new Error(`audio ${only} 실패\n${r.stderr.slice(-400)}`);
  return JSON.parse(r.stdout).items[0];
};
const off = (t, ph, P) => { const d = (((t - ph) % P) + P) % P; return Math.min(d, P - d); }; // 격자점까지 거리

// 타격(onset)들에 가장 잘 맞는 등간격 격자 {P 박 간격, ph 첫 박}. 제작된 음원은 템포가 일정하므로 박 추적기의 개별 박보다 직선 맞춤이 정확하다
export function fit(onsets, P0) {
  let best = { s: -1 };
  for (let P = P0 * 0.97; P <= P0 * 1.03; P += 0.0005)
    for (let ph = 0; ph < P; ph += 0.005) {
      let s = 0;
      for (const o of onsets) if (off(o.t, ph, P) < 0.03) s += o.strength;
      if (s > best.s) best = { s, P, ph };
    }
  // 격자에 붙은 타격만으로 최소제곱 직선 t = ph + k·P 다시 맞춤
  let sw = 0, sk = 0, st = 0, skk = 0, skt = 0;
  for (const o of onsets) {
    if (off(o.t, best.ph, best.P) >= 0.04) continue;
    const k = Math.round((o.t - best.ph) / best.P), w = o.strength;
    sw += w; sk += w * k; st += w * o.t; skk += w * k * k; skt += w * k * o.t;
  }
  const P = (sw * skt - sk * st) / (sw * skk - sk * sk), ph = (st - P * sk) / sw;
  return { P, ph: ((ph % P) + P) % P };
}

export function analyze(file) {
  const base = measure(file, "bpm,beats,loudness");
  const bt = base.beats.times;
  if (bt.length < 8) throw new Error(`${path.basename(file)}: 일정한 박이 없는 음원입니다 (${base.beats.reason ?? "박 " + bt.length + "개"}). 비트가 뚜렷한 곡을 고르세요.`);
  const iv = bt.slice(1).map((x, i) => x - bt[i]).sort((a, b) => a - b);
  const all = measure(file, "onsets").onsets.events;
  let { P, ph } = fit(all, iv[iv.length >> 1]);
  while (P < 0.45) P *= 2; // 박 간격을 0.45~0.9초(67~133 BPM)로 통일: 컷은 박, 글자는 반박·반의반박
  while (P >= 0.9) P /= 2;
  const lo = measure(file, "onsets", ["--band", "30,160"]).onsets.events;
  const hi = measure(file, "onsets", ["--band", "1500,9000"]).onsets.events;
  // 강한 타격만, 반의반박 격자에 붙는 것만 (격자에서 45ms 넘게 벗어난 건 박자 밖 소리)
  const hits = (ev) => [...new Set(ev.filter((o) => o.strength >= 0.45 && off(o.t, ph, P / 4) < 0.045).map((o) => r3(ph + Math.round((o.t - ph) / (P / 4)) * (P / 4))))].filter((t) => t >= 0).sort((a, b) => a - b);
  // 마디 첫 박: 4박 중 저음이 가장 센 자리
  // 곡의 마지막 타격이 얹힌 박: 끝맺음 '쿵'은 길게 울려서 세기 값이 낮게 나오므로 기준을 낮춰 잡는다
  // ponytail: 잔향 속 잡음이 0.1을 넘으면 한 박 늦게 잡힐 수 있음. 그러면 json의 last를 손으로 고치면 된다
  const lastOn = all.filter((o) => o.strength >= 0.1 && off(o.t, ph, P) < 0.08).at(-1);
  const sum = [0, 0, 0, 0];
  for (const o of lo) if (off(o.t, ph, P) < 0.04) sum[((Math.round((o.t - ph) / P) % 4) + 4) % 4] += o.strength;
  const bar0 = ph + sum.indexOf(Math.max(...sum)) * P;
  // 소리가 실제로 끝나는 곳: 파일 끝까지 이어지는 무음(-45dB 아래)은 길이에서 뺀다 → 영상이 무음으로 끝나지 않는다
  const sd = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "silencedetect=noise=-45dB:d=0.2", "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const ss = [...sd.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]), se = [...sd.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const end = ss.length && se.length && se.at(-1) > base.duration - 0.05 ? ss.at(-1) : base.duration;
  return { duration: r3(base.duration), lufs: base.loudness.lufsIntegrated, bpm: Math.round(600 / P) / 10, period: r3(P * 1e3) / 1e3, phase: r3(ph), bar0: r3(bar0 % (4 * P)), confidence: base.beats.confidence, end: r3(end), last: lastOn && r3(ph + Math.round((lastOn.t - ph) / P) * P), stomps: hits(lo), claps: hits(hi) };
}

if (process.argv[2] === "--selftest") {
  const o = (P, ph, n) => Array.from({ length: n }, (_, k) => ({ t: ph + k * P + (k % 2 ? 0.004 : -0.004), strength: 1 }));
  const f = fit([...o(0.5, 0.26, 40), { t: 3.13, strength: 0.4 }, { t: 7.9, strength: 0.3 }], 0.51); // 추적기 값이 2% 틀려도 실제 격자를 찾는다
  assert.ok(Math.abs(f.P - 0.5) < 0.001 && Math.abs(f.ph - 0.26) < 0.01, JSON.stringify(f));
  assert.ok(off(2.26, 0.26, 0.5) < 1e-9 && Math.abs(off(2.5, 0.26, 0.5) - 0.24) < 1e-9);
  console.log("selftest ok");
  process.exit(0);
}

const file = path.resolve(process.argv[2] ?? "");
if (!process.argv[2] || !fs.existsSync(file)) throw new Error("사용: node beats.mjs <음원 파일> [--meta '{…}']");
const out = path.join(ROOT, "music", path.basename(file, path.extname(file)) + ".json");
const mi = process.argv.indexOf("--meta");
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : {};
const res = { embed: true, ...prev, ...(mi > 0 ? JSON.parse(process.argv[mi + 1]) : {}), file: path.relative(ROOT, file), ...analyze(file) };
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log(`${path.basename(out)}: ${res.bpm} BPM (박 ${res.period}초, 첫 박 ${res.phase}초, 마디 첫 박 ${res.bar0}초), ${res.duration}초(소리 끝 ${res.end}초, 마지막 타격 ${res.last}초), ${res.lufs} LUFS, 스톰프 ${res.stomps.length} · 클랩 ${res.claps.length}`);
