#!/usr/bin/env node
// 릴스 표지(썸네일) 한 장, 1080×1920.
// 사용: node cover.mjs episodes/<폴더>/episode.json   (결과: 같은 폴더의 cover.jpg)
// episode.json: "cover": { "title": ["첫 줄 *강조 구절*", "둘째 줄"], "tag": "OpenAI · 12.02 발표", "bg": ["media/a.mp4@4.5", "media/a.mp4@2.5", "media/a.mp4@20.13"] }
//   bg 3개 = 위 칸(y 0~704, 실제 상황 장면 — 좌우 6.8%씩 잘리고 프로필 격자에서는 위 240px이 더 잘린다 → 볼거리가 세로 가운데에 있는 장면) + 가운데 칸(y 704~1312, 주인공 장면, 16:9 그대로) + 제목 뒤 칸(y 1312~1920, 글자·말풍선이 없는 차분한 장면 — 시연 영상은 컷이 바뀐 첫 프레임에만 말풍선이 없으니 컷 시각에서 0.01초 뺀 값을 적는다), 1개 = 세로 그림을 화면 가득
// 틀은 레퍼런스(trenddalkak.ai 표지 36장, references/analysis)에서: 제목 2줄 왼쪽 정렬·왼쪽 55px·글자 100px·줄 간격 124px, 제목 쪽으로 어두워지는 그림, 제목 아래 가운데 작은 표시
// 다른 점: 레퍼런스는 제목이 y 1190/1314이고 그 아래 28%가 검다 → 사용자(2026-12-07) "밑에 너무 어두운 부분을 지울 수 있어? 넓은것같아." → 제목을 프로필 격자 범위(y 240~1680)의 맨 아래(줄 가운데 y 1466/1590)로 내렸다 → "굳이 검은색 부분이 아예 없고, 자막은 그대로 위치에 있는 걸로 … 다만 텍스트에 그림자를 추가" → 검은 면을 없애고 제목 뒤를 셋째 그림으로 채웠다 → "별론데, 약간 텍스트 부분에서 화면 밑부분까지는 약간 검은색으로" "다만 넘 짙게는 하지말고" → 옅은 어둠(32→45%)을 깔았다 → "엥..? 별로 없는데? 그리고 더 짙게 해줘야해. 그라데이션으로" → 제목 위(y 1312)에서 화면 맨 아래까지 점점 짙어지는 그라데이션(DIM). 그림은 끝까지 비친다 — 완전히 검은 면은 두지 않는다
// 우리 계정 표시: 제목의 한 구절만 강조색(릴스 자막과 같은 *…* 규칙) + 로고 자리에 '누가 · 언제 발표' 한 줄 + 그 아래 계정 한 줄(프로필 로고의 유리 알약 + 주소 — 사용자 2026-12-08 "넣어줘". 릴스 탭에서만 보이고 격자에서는 잘린다)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const file = path.resolve(process.argv[2] ?? ""), dir = path.dirname(file);
const c = JSON.parse(fs.readFileSync(file, "utf8")).cover;
if (!(c?.title?.length === 2 && [1, 3].includes(c.bg?.length))) throw new Error('"cover": { "title": [두 줄], "bg": [장면 3개(또는 세로 그림 1개)], "tag": "누가 · 언제" }가 필요합니다.');
if (c.title.filter((l) => l.includes("*")).length !== 1) throw new Error("표지 제목은 한 구절만 *…*로 강조합니다.");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cover-"));
const shots = c.bg.map((s, i) => {
  const [f, at] = s.split("@"), o = path.join(tmp, `${i}.png`);
  execFileSync("ffmpeg", ["-v", "error", "-y", ...(at ? ["-ss", at] : []), "-i", path.join(dir, f), "-frames:v", "1", o]);
  return o;
});
fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "account/logo.png"), path.join(tmp, "logo.png")); // cover-snap은 c.html과 같은 폴더의 그림만 읽는다
const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]);
const DIM = [[1312, 0], [1466, 0.45], [1640, 0.65], [1920, 0.85]]; // 제목 위에서 화면 맨 아래까지 점점 짙어지는 어둠: [y, 검정의 진하기] — 제목 뒤 칸 윗변 / 제목 첫 줄 / 제목 아랫변 / 화면 맨 아래. 사용자: "더 짙게 해줘야해. 그라데이션으로"
const ME = "@prismline.ai"; // 계정 줄에 쓰는 주소. 계정이 바뀌면 여기와 account/logo.png만 바꾼다
const HL = "#FFD84D"; // news.mjs의 HL_BASE와 같은 노랑. 표지에서는 화면 색을 따라가지 않고 늘 이 색(격자에서 계정이 한눈에 보이게)
const url = (p) => pathToFileURL(p).href;
const font = url(path.join(path.dirname(fileURLToPath(import.meta.url)), "reel/assets/fonts/Paperlogy-8ExtraBold.ttf"));
fs.writeFileSync(path.join(tmp, "c.html"), `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:"NewsGothic";src:local("AppleSDGothicNeo-Bold"),url("${font}");font-weight:700}
@font-face{font-family:"NewsGothic";src:local("AppleSDGothicNeo-SemiBold"),url("${font}");font-weight:600}
*{margin:0;padding:0;box-sizing:border-box}
body{position:relative;width:1080px;height:1920px;overflow:hidden;background:#000;font-family:"NewsGothic",sans-serif;font-weight:700;color:#fff}
div.s{height:${shots.length === 1 ? 1920 : 608}px;overflow:hidden}${shots.length === 3 ? "div.s:first-child{height:704px}" : ""}
img{display:block;width:100%;height:100%;object-fit:cover}
i{position:absolute;inset:0;background:linear-gradient(${DIM.map(([y, a]) => `rgba(0,0,0,${a}) ${y}px`).join(",")})}
#tt{position:absolute;left:55px;top:1404px;width:max-content;font-size:100px;line-height:124px;letter-spacing:-.03em;white-space:nowrap;text-shadow:0 2px 6px rgba(0,0,0,.6),0 0 22px rgba(0,0,0,.45)}
#tt b{color:${HL}}
#tag{position:absolute;left:0;top:1700px;width:1080px;text-align:center;font-size:34px;font-weight:600;line-height:40px;letter-spacing:.02em;text-shadow:0 2px 4px rgba(0,0,0,.8),0 0 16px rgba(0,0,0,.7)}
#me{position:absolute;left:0;top:1746px;width:1080px;display:flex;justify-content:center;align-items:center;gap:10px;font-size:28px;font-weight:600;line-height:40px;letter-spacing:.02em;color:rgba(255,255,255,.9);text-shadow:0 2px 4px rgba(0,0,0,.8),0 0 16px rgba(0,0,0,.7)}
#me u{width:100px;height:32px;background:url("${url(path.join(tmp, "logo.png"))}") center/146px;filter:contrast(1.2);mix-blend-mode:screen}
</style>${shots.map((s) => `<div class="s"><img src="${url(s)}"></div>`).join("")}<i></i>
<div id="tt">${c.title.map((l) => esc(l).replace(/\*(.+?)\*/g, "<b>$1</b>")).join("<br>")}</div>${c.tag ? `<div id="tag">${esc(c.tag)}</div>` : ""}<div id="me"><u></u>${ME}</div>
<script>for (let t = document.getElementById("tt"), s = 100; t.offsetWidth > 970 && s > 70; ) t.style.fontSize = --s + "px";</script>`);

const png = path.join(tmp, "c.png"); // 맥 기본 WebKit으로 그린다. 레티나 화면이면 2배 크기로 나오므로 아래에서 1080×1920으로 맞춘다
execFileSync("swift", [path.join(path.dirname(fileURLToPath(import.meta.url)), "cover-snap.swift"), path.join(tmp, "c.html"), png], { stdio: ["ignore", "ignore", "inherit"] });
const out = path.join(dir, "cover.jpg");
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", png, "-vf", "scale=1080:1920:flags=lanczos", "-q:v", "2", out]);
fs.rmSync(tmp, { recursive: true });
console.log(`표지: ${out} (프로필 격자에는 가운데 3:4, y 240~1680만 보입니다)`);
