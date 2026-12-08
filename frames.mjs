// node frames.mjs <영상.mp4 | 프레임 폴더(30fps, 0000.jpg…)> [--at 1.2,3.4 | --every 0.5] [--from 초] [--to 초] [--cols 3] [--out 이름]
// 여러 시각의 프레임을 시각(초)이 적힌 모눈 그림 몇 장(<이름>-1.jpg …, 한 장 1080×1920 이하)으로 묶는다 → 프레임을 한 장씩 열지 않고 이 그림만 본다 (2026-12-08, 사용자 "토큰 줄일 수 있어?").
// --at = 적어 준 시각들(make.mjs가 자막마다 한 장씩 이걸로 sheet-N.jpg를 만든다) · --every = 그 간격마다(기본 0.5초 — 공식 영상에서 쓸 대목 고를 때, 완성본의 컷을 훑어볼 때는 --cols 4)
// ponytail: 컷 자동 감지는 뺐다 — 같은 영상 안에서 끊은 컷은 점수가 움직임과 구별되지 않았다(0.03 대 0.025). 컷 시각이 꼭 필요하면 news.mjs가 시각을 내보내게 한다
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { execFileSync as x } from "node:child_process"; import { fileURLToPath } from "node:url";
const A = process.argv.slice(2), opt = (k, d) => (A.includes(k) ? A[A.indexOf(k) + 1] : d), src = path.resolve(A[0] ?? "");
if (!A[0] || !fs.existsSync(src)) { console.error("사용: node frames.mjs <영상.mp4 | 프레임 폴더> [--at 1.2,3.4 | --every 0.5] [--from 초] [--to 초] [--cols 3] [--out 이름]"); process.exit(1); }
const isDir = fs.statSync(src).isDirectory(), FPS = 30, pic = (t) => path.join(src, String(Math.round(t * FPS)).padStart(4, "0") + ".jpg"), txt = { encoding: "utf8" };
const [w, h] = x("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", isDir ? pic(0) : src], txt).trim().split(",").map(Number);
const dur = isDir ? fs.readdirSync(src).filter((n) => /^\d{4}\.jpg$/.test(n)).length / FPS : +x("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src], txt);
const from = +opt("--from", 0), to = Math.min(+opt("--to", dur), dur - 1 / FPS), step = +opt("--every", 0.5);
const T = (A.includes("--at") ? opt("--at").split(",").map(Number) : Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step)).filter((t) => t >= from && t <= to);
if (!T.length) { console.error("뽑을 시각이 없습니다"); process.exit(1); }

const cols = +opt("--cols", w < h ? 3 : 2), W = Math.floor(1080 / cols), H = Math.round((W * h) / w / 2) * 2, per = cols * Math.max(1, Math.floor(1920 / H));
const out = opt("--out", (isDir ? src : src.replace(/\.\w+$/, "")) + "-frames"), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fr-")), snap = path.join(path.dirname(fileURLToPath(import.meta.url)), "cover-snap.swift");
T.forEach((t, i) => x("ffmpeg", ["-v", "error", "-y", ...(isDir ? ["-i", pic(t)] : ["-ss", String(t), "-i", src]), "-frames:v", "1", "-vf", `scale=${W}:${H}`, "-q:v", "4", path.join(tmp, i + ".jpg")]));
let p = 0;
for (; p * per < T.length; p++) {
  const part = T.slice(p * per, p * per + per), rows = Math.ceil(part.length / cols);
  fs.writeFileSync(path.join(tmp, "p.html"), `<!doctype html><meta charset="utf-8"><style>*{margin:0}body{width:1080px;height:1920px;background:#111;display:grid;grid-template-columns:repeat(${cols},${W}px);align-content:start;overflow:hidden}div{position:relative;height:${H}px}img{display:block;width:${W}px;height:${H}px}b{position:absolute;left:0;top:0;padding:2px 8px;background:#000;color:#ff0;font:700 24px Menlo,monospace}</style>`
    + part.map((t, i) => `<div><img src="${p * per + i}.jpg"><b>${t.toFixed(2)}</b></div>`).join(""));
  x("swift", [snap, path.join(tmp, "p.html"), path.join(tmp, "p.png")], { stdio: ["ignore", "ignore", "inherit"] }); // 글자를 넣을 수 있는 ffmpeg(drawtext)이 없어서 표지와 같은 도구로 찍는다
  x("ffmpeg", ["-v", "error", "-y", "-i", path.join(tmp, "p.png"), "-vf", `scale=1080:1920:flags=lanczos,crop=1080:${rows * H}:0:0`, "-q:v", "3", `${out}-${p + 1}.jpg`]);
  console.log(`${out}-${p + 1}.jpg  ${part[0].toFixed(2)}~${part.at(-1).toFixed(2)}초 · ${part.length}장 (${cols}칸×${rows}줄, 왼쪽 위 노란 숫자 = 초)`);
}
for (let q = p + 1; fs.existsSync(`${out}-${q}.jpg`); q++) fs.rmSync(`${out}-${q}.jpg`); // 앞서 더 많이 만들어 둔 장이 남아 헷갈리지 않게
fs.rmSync(tmp, { recursive: true, force: true });
