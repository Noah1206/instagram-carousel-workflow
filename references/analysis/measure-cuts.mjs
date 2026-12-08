// 영상마다 컷(장면 점수 ≥0.25)과 프레임 사이 변화량을 잰다 → 화면이 얼마나 자주 바뀌는지. 실행: node measure-cuts.mjs <영상.mp4>["|crop=…"] … (2026-12-07, 레퍼런스 74편 + 우리 영상 비교에 씀)
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const OUT = (process.env.TMPDIR ?? "/tmp") + "/"; // 중간 파일·measure.json 두는 곳
const list = process.argv.slice(2); // "파일[|crop]" 꼴
const run = (args) => new Promise((res) => { const p = spawn("/opt/homebrew/bin/ffmpeg", args, { stdio: "ignore" }); p.on("close", res); });
const parse = (file, key) => { const o = []; let t = 0; for (const l of fs.readFileSync(file, "utf8").split("\n")) { const m = l.match(/pts_time:([\d.]+)/); if (m) t = +m[1]; else if (l.startsWith(key)) o.push([t, +l.split("=")[1]]); } return o; };
const q = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);
async function one(item) {
  const [f, crop] = item.split("|"), id = path.basename(f, ".mp4") + (crop ? "_band" : ""), a = OUT + id + ".sc", b = OUT + id + ".df";
  await run(["-v", "error", "-y", "-i", f, "-filter_complex", `${crop ? crop + "," : ""}fps=30,scale=160:-2,format=gray,split[a][b];[a]select='gte(scene\\,0)',metadata=print:key=lavfi.scene_score:file=${a}[x];[b]tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=${b}[y]`, "-map", "[x]", "-f", "null", "-", "-map", "[y]", "-f", "null", "-"]);
  const sc = parse(a, "lavfi.scene_score"), df = parse(b, "lavfi.signalstats.YAVG"), dur = sc.at(-1)?.[0] ?? 0;
  const cuts = []; for (const [t, v] of sc) if (v >= 0.25 && t > 0.1 && (!cuts.length || t - cuts.at(-1) > 0.25)) cuts.push(t);
  // 컷이 한 프레임에 끝나는가(딱 끊김) / 여러 프레임에 걸치는가(밀기·페이드·확대): 컷 앞뒤 0.2초 안에 변화량 ≥3인 프레임 수
  let hard = 0; for (const c of cuts) if (df.filter(([t, v]) => Math.abs(t - c) <= 0.2 && v >= 3).length <= 2) hard++;
  // 바뀜 = 컷 또는 큰 움직임(변화량 ≥2). 바뀜 사이 간격
  const ev = []; for (const [t, v] of df) if (v >= 2 && (!ev.length || t - ev.at(-1) > 0.25)) ev.push(t);
  const all = [...new Set([...cuts, ...ev].map((t) => +t.toFixed(2)))].sort((x, y) => x - y), gaps = [0, ...all, dur].slice(1).map((t, i, arr) => t - (i ? arr[i - 1] : 0));
  const sec = {}; for (const [t, v] of df) (sec[Math.floor(t)] ??= []).push(v);
  const still = Object.values(sec).filter((v) => v.reduce((x, y) => x + y, 0) / v.length < 0.3).length / Math.max(1, Object.keys(sec).length);
  const shots = [0, ...cuts, dur].slice(1).map((t, i, arr) => t - (i ? arr[i - 1] : 0));
  return { id, dur: +dur.toFixed(1), cuts: cuts.length, shotMed: +q(shots, 0.5).toFixed(2), shotMax: +Math.max(...shots).toFixed(1), hardPct: cuts.length ? Math.round((100 * hard) / cuts.length) : null, gapMed: +q(gaps, 0.5).toFixed(2), gap90: +q(gaps, 0.9).toFixed(2), gapMax: +Math.max(...gaps).toFixed(1), stillPct: Math.round(still * 100), motion: +(df.reduce((x, [, v]) => x + v, 0) / Math.max(1, df.length)).toFixed(2), cutsAt: cuts.map((t) => +t.toFixed(2)) };
}
const res = []; let i = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (i < list.length) { const it = list[i++]; try { res.push(await one(it)); } catch (e) { res.push({ id: it, err: String(e) }); } } }));
res.sort((x, y) => x.id.localeCompare(y.id)); fs.writeFileSync(OUT + "measure.json", JSON.stringify(res));
for (const r of res) console.log([r.id.padEnd(40), r.dur, "컷", r.cuts, "샷중앙", r.shotMed, "최장", r.shotMax, "딱끊김%", r.hardPct, "| 바뀜간격 중앙", r.gapMed, "90%", r.gap90, "최장", r.gapMax, "| 정지초%", r.stillPct, "평균변화", r.motion].join(" "));
