#!/usr/bin/env node
// 레퍼런스 릴스 프레임 단위 분석 → references/analysis/<이름>/ 에 수치(report.json)와 프레임 스트립(png)
// 사용: node analyze.mjs references/videos/x.mp4 [--cap x,y,w,h] [--light]
//   --cap   자막이 나오는 영역(영상 픽셀). 주면 자막이 바뀌는 프레임을 세서 자막 길이를 잰다
//   --light 수치만 (컷·오디오). 프레임 스트립과 이벤트 맵은 생략
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
if (+process.versions.node.split(".")[0] < 22) {
  const node = ["/opt/homebrew/bin/node"].find((p) => fs.existsSync(p));
  if (!node) throw new Error("Node 22.19 이상이 필요합니다");
  process.exit(spawnSync(node, process.argv.slice(1), { stdio: "inherit" }).status ?? 1);
}
const HF = path.join(os.homedir(), ".claude/skills/hyperframes/scripts/plugin-cli.mjs");
const ENV = { ...process.env, PATH: path.dirname(process.execPath) + ":" + process.env.PATH, npm_config_cache: path.join(ROOT, ".cache/npm") };

const args = process.argv.slice(2);
const video = path.resolve(args.find((a) => !a.startsWith("--")) ?? "");
if (!fs.existsSync(video) || !fs.statSync(video).isFile()) throw new Error("사용: node analyze.mjs <영상.mp4> [--cap x,y,w,h] [--light]");
const cap = args.includes("--cap") ? args[args.indexOf("--cap") + 1] : null;
const light = args.includes("--light");
const out = path.join(ROOT, "references/analysis", path.basename(video, path.extname(video)));
fs.mkdirSync(out, { recursive: true });

const measure = (...a) => {
  const r = spawnSync("node", [HF, "measure", ...a], { encoding: "utf8", env: ENV, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`measure ${a[0]} 실패\n${r.stdout}${r.stderr}`);
  return JSON.parse(r.stdout);
};
const ff = (af) => spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", video, "-vn", "-af", af, "-f", "null", "-"], { encoding: "utf8" }).stderr;
const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);

const probe = measure("probe", video);
const cuts = measure("cuts", video);
const shots = cuts.shots.map((s) => s.seconds).filter((s) => s >= 0.25); // 0.25초 미만은 전환 효과의 중간 프레임
const lufs = ff("ebur128").match(/I:\s+(-?[\d.]+) LUFS/g)?.pop()?.match(/-?[\d.]+/)?.[0];
const sil = [...ff("silencedetect=noise=-32dB:d=0.25").matchAll(/silence_duration: ([\d.]+)/g)].map((m) => +m[1]);

const report = {
  video: path.basename(video),
  size: `${probe.width}x${probe.height}`, fps: probe.fps, frames: probe.frames, seconds: probe.duration,
  shots: { count: shots.length, median_s: r2(median(shots)), min_s: r2(Math.min(...shots)), max_s: r2(Math.max(...shots)), cut_frames: cuts.cuts.map((c) => c.frame) },
  audio: { lufs: lufs ? +lufs : null, pauses: sil.length, pause_total_s: r2(sil.reduce((a, b) => a + b, 0)), note: sil.length < 3 ? "쉬는 구간이 거의 없음 → 배경음악이 계속 깔려 있을 가능성" : "말 사이 쉬는 구간 있음" },
};

if (!light) {
  const ev = measure("events", video, "--map", "-o", path.join(out, "events"));
  fs.writeFileSync(path.join(out, "events.json"), JSON.stringify(ev, null, 1));
  report.events = { ...ev.counts, per_second: r2((ev.counts.appear + ev.counts.change + ev.counts.cut) / probe.duration), hold_median_s: r2(median(ev.holds.map((h) => h.seconds))), hold_max_s: r2(Math.max(0, ...ev.holds.map((h) => h.seconds))) };
  // 훅: 첫 1.5초를 한 프레임도 빼지 않고
  measure("frames", video, "--range", "0,1.5", "--max", "45", "--width", "216", "-o", path.join(out, "hook"));
  // 첫 8초와 마지막 4초의 이벤트 주변 프레임 (진입·퇴장·전환이 어떻게 생겼는지)
  measure("frames", video, "--events", "--to", "8", "--width", "216", "-o", path.join(out, "strips-open"));
  measure("frames", video, "--events", "--from", String(Math.max(0, probe.duration - 4)), "--width", "216", "-o", path.join(out, "strips-close"));
}
if (cap) {
  const ce = measure("events", video, "--roi", cap, "-o", path.join(out, "cap"));
  // 크기 6 이상의 변화·등장·컷 = 자막 교체 (그보다 작은 건 배경 움직임)
  const sw = ce.events.filter((e) => e.type !== "hold" && (e.magnitude ?? 0) >= 6).map((e) => e.frame).filter((f, i, a) => !i || f - a[i - 1] >= 4);
  const gaps = sw.slice(1).map((f, i) => f - sw[i]);
  report.captions = { roi: cap, switches: sw.length, per_second: r2(sw.length / probe.duration), median_frames: median(gaps), min_frames: gaps.length ? Math.min(...gaps) : null, max_frames: gaps.length ? Math.max(...gaps) : null, switch_frames: sw };
}
fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, shots: { ...report.shots, cut_frames: undefined }, captions: report.captions && { ...report.captions, switch_frames: undefined } }, null, 1));
console.log("저장:", path.relative(ROOT, out));
