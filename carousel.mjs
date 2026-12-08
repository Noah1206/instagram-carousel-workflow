#!/usr/bin/env node
// 캐러셀(슬라이드) 게시물, 1080×1350(4:5). 표지·정리 장은 jpg, 본문 장은 6~11초 mp4(위 화면만 움직이고 아래 글은 그대로).
// 사용: node carousel.mjs episodes/<폴더>/carousel.json   (결과: 같은 폴더의 slides/01.jpg, 02.mp4 … + slides/sheet.jpg)
// 구조는 사용자가 좋아요 한 prompt_what 캐러셀 3개(references/analysis/prompt_what-carousel.md 7장)에서: 표지 → 본문 장(위 = 실제 화면, 아래 = 제목 + 본문 3~4줄, 결론 한 줄만 색) → 정리 장
// 사용자(2026-12-08): "다 ai 느낌이 나 … 쓸데없는 거 넣지말고, 그냥 밑에 검은색 투명도가 그라데이션으로 밑으로 갈수록 짙게 배경을 넣고, 흰색 텍스트를 넣어줘. 쓸데없는 노란색 그런건 진짜 지워주고, 다른 색으로 … 위쪽에 실제 화면이 움직이게 … 밑에 텍스트는 그대로 두고"
//   → 번호 배지 · 칩 · 형광펜 · 종이색 · 계정 장 없음. 검정 바탕 + 흰 글자 + 강조색 하나(AC). 화면 아래쪽이 검정으로 녹아든다.
// carousel.json: { "tag": "AI 소식", "cover": { "title": ["첫 줄 *강조*", "둘째 줄"], "bg": "media/a.mp4@3" },
//   "slides": [{ "title": "짧은 제목", "shot": "media/a.mp4@4.2-12"(그 구간 그대로, 끝을 안 적으면 SEC초) | "media/a.jpg"(칸 크기면 그대로, 칸보다 길면 위 · 가운데 · 아래 컷 3개) | 세로 영상(폰 녹화 — 통째로 가운데에), "body": ["줄", "*결론 줄*"] }],
//   "recap": { "title": "정리", "rows": ["줄"], "ask": "질문 한 줄" }, "source": "출처 한 줄", "music": "snaps-in-your-face"(없으면 소리 없음) }
// 음악(사용자: "음악도 추가해줘"): music/<이름>.wav를 본문 장 영상에 차례로 이어 넣는다 — 넘기면 곡이 이어진다. 표지 · 정리 장은 그림이라 소리가 없다. 사용 조건을 확인한 음원만(STYLE.md 6장)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url)), file = path.resolve(process.argv[2] ?? ""), dir = path.dirname(file);
const c = JSON.parse(fs.readFileSync(file, "utf8"));
const errs = [];
if (c.cover?.title?.length !== 2 || c.cover.title.filter((l) => l.includes("*")).length !== 1) errs.push("표지 제목은 두 줄, 한 구절만 *…*");
c.slides.forEach((s, i) => {
  if ([...s.title].length > 14) errs.push(`${i + 1}번 제목이 14자를 넘음: ${s.title}`);
  if (s.body.length < 2 || s.body.length > 4) errs.push(`${i + 1}번 본문은 2~4줄`);
  s.body.forEach((l) => [...l.replace(/\*/g, "")].length > 26 && errs.push(`${i + 1}번 본문 줄이 26자를 넘음: ${l}`));
  if (s.body.filter((l) => l.startsWith("*")).length !== 1) errs.push(`${i + 1}번은 결론 줄이 딱 하나여야 함`);
});
if (errs.length) throw new Error(errs.join("\n"));

const SEC = 8, SHOT_H = 864, FADE = 280; // 본문 장 기본 길이(초, 사용자: "너무 동영상이 짧아" — 4초였음) / 위 화면 높이(화면 6.4 : 글 3.6 — 사용자: "텍스트 부분이 반을 차지 … 6:4, 7:3 이정도로", 16:9 화면은 양옆이 잘린다) / 화면 아랫변에서 위로 이만큼이 검정으로 녹아든다
const ME = c.me ?? "@prismline.ai", AC = "#8AB4FF"; // 강조색 하나(표지의 한 구절 · 본문의 결론 줄). 노랑은 쓰지 않는다
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "carousel-")), url = (p) => pathToFileURL(p).href;
const ff = (...a) => execFileSync("ffmpeg", ["-v", "error", "-y", ...a]);
const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]);
fs.copyFileSync(path.join(ROOT, "reel/assets/fonts/Paperlogy-8ExtraBold.ttf"), path.join(tmp, "t.ttf")); // cover-snap은 html과 같은 폴더의 파일만 읽는다
const CSS = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:"T";src:url("t.ttf")}
@font-face{font-family:"B";src:local("AppleSDGothicNeo-Medium"),local("Malgun Gothic"),local("Noto Sans CJK KR");font-weight:500}
@font-face{font-family:"B";src:local("AppleSDGothicNeo-Bold"),local("Malgun Gothic Bold"),local("Noto Sans CJK KR Bold");font-weight:700}
*{margin:0;padding:0;box-sizing:border-box}
body{width:1080px;height:1920px;background:#000;overflow:hidden}
#s{position:relative;width:1080px;height:1350px;overflow:hidden;background:#000;color:#fff;font-family:"B",sans-serif;font-weight:500}
img{display:block;width:100%;height:100%;object-fit:cover}
h1{font:66px/1.2 "T";letter-spacing:-.03em;white-space:nowrap}
.body{margin-top:22px;font-size:35px;line-height:54px;letter-spacing:-.02em;color:rgba(255,255,255,.86)}.body p{white-space:nowrap}.body b{font-weight:700;color:${AC}}
.txt{position:absolute;left:64px;top:${SHOT_H + 30}px;width:952px}
.me{position:absolute;left:64px;bottom:40px;font-size:24px;letter-spacing:.04em;color:rgba(255,255,255,.4)}.pg{position:absolute;right:64px;bottom:40px;font-size:24px;color:rgba(255,255,255,.4)}
</style><div id="s">`;
const FIT = `</div><script>for (const t of document.querySelectorAll("h1")) for (let s = parseInt(getComputedStyle(t).fontSize); t.scrollWidth > 952 && s > 50; ) t.style.fontSize = --s + "px";</script>`;
// 맥은 기본 WebKit(cover-snap.swift)으로, 윈도우 · 리눅스는 크롬 계열 브라우저(윈도우에 기본으로 있는 Edge)의 headless로 찍는다. CAROUSEL_BROWSER에 실행 파일 경로를 주면 어디서든 그것을 쓴다
const BROWSER = process.env.CAROUSEL_BROWSER || (process.platform !== "darwin" && ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"].flatMap((k) => process.env[k] ? ["Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"].map((x) => path.join(process.env[k], x)) : []).concat("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge").find((x) => fs.existsSync(x)));
if (!BROWSER && process.platform !== "darwin") throw new Error("크롬 계열 브라우저를 찾지 못했습니다. CAROUSEL_BROWSER에 Edge나 Chrome 실행 파일 경로를 넣어 주세요.");
const snap = (html, name) => { // html 한 장 → 1080×1350 png
  const h = path.join(tmp, "p.html"), raw = path.join(tmp, "p.png"), o = path.join(tmp, name + ".png"); fs.writeFileSync(h, CSS + html + FIT);
  if (BROWSER) execFileSync(BROWSER, ["--headless", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2", "--window-size=1080,1920", "--virtual-time-budget=3000", "--user-data-dir=" + path.join(tmp, "prof"), "--screenshot=" + raw, url(h)], { stdio: "ignore" });
  else execFileSync("swift", [path.join(ROOT, "cover-snap.swift"), h, raw], { stdio: ["ignore", "ignore", "inherit"] });
  ff("-i", raw, "-vf", "scale=1080:1920:flags=lanczos,crop=1080:1350:0:0", o); return o;
};
const still = (s, name) => { const [f, at] = s.split("@"), o = path.join(tmp, name + ".png"); ff(...(at ? ["-ss", at] : []), "-i", path.join(dir, f), "-frames:v", "1", o); return o; };
const out = path.join(dir, "slides"); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
const N = c.slides.length + 2, name = (i, ext) => path.join(out, String(i).padStart(2, "0") + "." + ext), posters = [];

// 표지: 화면이 다 채우고 아래로 갈수록 검정 + 꼬리표 + 두 줄 제목
const CVCSS = `.tag{position:absolute;left:64px;top:956px;font-size:28px;font-weight:700;line-height:50px;padding:0 22px;border:2px solid rgba(255,255,255,.9);border-radius:27px;letter-spacing:.04em}
.ct{position:absolute;left:64px;top:1034px}.ct b{color:${AC}}`, CVTXT = `<div class="tag">${esc(c.tag)}</div><h1 class="ct" style="font-size:84px;line-height:1.24">${c.cover.title.map((l) => esc(l).replace(/\*(.+?)\*/g, "<b>$1</b>")).join("<br>")}</h1><div class="me">${ME}</div>`;
const cvVid = !/\.(jpe?g|png)$/i.test(c.cover.bg.split("@")[0]), CSEC = 5; // 표지 바탕이 영상이면 표지도 영상(레퍼런스 DgfEvHGEcI0 첫 장 = 4.9초 영상 위에 꼬리표 · 제목 고정) — 사용자(2026-12-08): "첫장이 영상이던데?"
if (!cvVid) { const cv = snap(`<style>.d{position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,0) 520px,rgba(0,0,0,.6) 860px,rgba(0,0,0,.94) 1350px)}${CVCSS}</style><img src="${url(still(c.cover.bg, "cvbg"))}"><i class="d"></i>${CVTXT}`, "cover");
  ff("-i", cv, "-q:v", "2", name(1, "jpg")); posters.push(name(1, "jpg")); }

// 긴 화면은 컷으로 나눠 전환으로 잇는다. 카메라 움직임은 없다 — 사용자(2026-12-08): "카메라 줌이나 각도 그런건 싹 지워줘"(줌 · 기울임 · 당겨 들어가기 · 옆으로 지나가기를 넣었다가 뺌). 화면은 늘 정면, 제 크기, 멈춘 채로 보인다
const XF = [["slideleft", "slideup"], ["smoothup", "fade"], ["fade", "slideright"], ["wipeleft", "smoothdown"], ["slideup", "fade"], ["smoothleft", "slideleft"]];
const flat = (f) => `crop=1080:${SHOT_H}:0:(ih-${SHOT_H})*${f}`;
// 긴 그림: 위 · 가운데 · 아래 대목을 컷 3개로
const tour = (sec, i) => { const X = 0.45, D = +((sec + 2 * X) / 3).toFixed(3), xf = XF[i % XF.length];
  return `[0:v]fps=30,scale=1080:-2,split=3[s0][s1][s2];` + [0, 0.5, 1].map((f, k) => `[s${k}]${flat(f)},trim=duration=${D},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[c${k}]`).join(";") +
    `;[c0][c1]xfade=transition=${xf[0]}:duration=${X}:offset=${(D - X).toFixed(3)}[x];[x][c2]xfade=transition=${xf[1]}:duration=${X}:offset=${(2 * D - 2 * X).toFixed(3)}[pre]`; };
// 세로 영상(폰 화면 녹화): 레퍼런스(prompt_what 캐러셀 장 영상을 0.5초 간격으로 잼, 2026-12-08)대로 폰을 통째로, 가공 없이, 제 속도로 어두운 바탕 가운데에 놓는다. 자르기 · 컷 나누기 · 배속 없음
const PH = SHOT_H - 28, PBG = "#1b1d22";
const vshot = (pw, ph) => { const w = Math.round(PH * pw / ph / 2) * 2, x = (1080 - w) / 2;
  return [`[0:v]fps=30,scale=${w}:${PH},pad=1080:${SHOT_H}:${x}:14:white[pre]`, snap(`<style>.b{position:absolute;left:0;top:0;width:1080px;height:${SHOT_H}px;background:linear-gradient(${PBG} ${SHOT_H - 90}px,#000 ${SHOT_H}px)}.p{position:absolute;left:${x}px;top:14px;width:${w}px;height:${PH}px;border-radius:46px;background:#fff}</style><div class="b"></div><div class="p"></div>`, "vmask")]; };

// 본문 장: 글자 판(위 화면 자리는 검정) + 가림판(화면이 아래로 갈수록 검정으로 녹게) 위에 움직이는 화면을 얹는다
const song = c.music && path.join(ROOT, "music", c.music + ".wav"), songLen = song && +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", song]); let songAt = 0;
const mask = snap(`<style>#s{background:linear-gradient(#fff ${SHOT_H - FADE}px,#000 ${SHOT_H}px)}</style>`, "mask");
if (cvVid) { const [f, at] = c.cover.bg.split("@"), T = String(CSEC), o = name(1, "mp4"), po = path.join(tmp, "cvposter.jpg");
  const cm = snap(`<style>#s{background:linear-gradient(#fff 520px,#666 860px,#0f0f0f 1350px)}</style>`, "cmask"), ct = snap(`<style>${CVCSS}</style>${CVTXT}`, "ctext");
  ff("-ss", at ?? "0", "-t", T, "-i", path.join(dir, f), "-loop", "1", "-t", T, "-i", cm, "-loop", "1", "-t", T, "-i", ct, "-filter_complex",
    `[0:v]fps=30,scale=1080:1350:force_original_aspect_ratio=increase,crop=1080:1350,format=gbrp[v];[1:v]fps=30,format=gbrp[m];[2:v]fps=30,format=gbrp[t];[v][m]blend=all_mode=multiply[vm];[vm][t]blend=all_mode=addition,format=yuv420p[o]`,
    ...(song ? ["-t", T, "-i", song, "-map", "3:a", "-af", `afade=t=in:d=0.25,afade=t=out:st=${CSEC - 0.4}:d=0.4,volume=0.8`, "-c:a", "aac", "-b:a", "192k"] : ["-an"]), "-map", "[o]", "-t", T, "-r", "30", "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", o);
  ff("-ss", "1", "-i", o, "-frames:v", "1", "-q:v", "2", po); posters.push(po); songAt += CSEC; }
c.slides.forEach((s, i) => {
  const text = snap(`<div class="txt"><h1>${esc(s.title)}</h1><div class="body">${s.body.map((l) => `<p>${l.startsWith("*") ? `<b>${esc(l.replace(/\*/g, ""))}</b>` : esc(l)}</p>`).join("")}</div></div><div class="me">${ME}</div><div class="pg">${i + 2} / ${N}</div>`, "t" + i);
  const [f, at] = s.shot.split("@"), src = path.join(dir, f), o = name(i + 2, "mp4"), [from, to] = (at ?? "").split("-");
  const probe = (e) => String(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", e, "-of", "csv=p=0", src])).trim().split(",").map(Number);
  const still = /\.(jpe?g|png)$/i.test(f), [pw, ph] = probe("stream=width,height"), vert = !still && ph / pw > 1.2; // 세로 영상 = 폰 화면 녹화
  const sec = vert ? +(probe("format=duration")[0] - 0.15).toFixed(2) : to ? to - from : SEC, T = String(sec), n = Math.round(sec * 30);
  const tall = still && ph / pw > SHOT_H / 1080 + 0.05;
  const input = vert ? ["-i", src] : at ? ["-ss", from, "-t", T, "-i", src] : still ? ["-loop", "1", "-t", String(sec + 1), "-i", src] : ["-i", src];
  const [vpre, vmask] = vert ? vshot(pw, ph) : [];
  const pre = vert ? vpre : at ? "[0:v]fps=30[pre]" : tall ? tour(sec, i) : `[0:v]fps=30,scale=1080:${SHOT_H}:force_original_aspect_ratio=increase,crop=1080:${SHOT_H}:(iw-1080)/2:0[pre]`;
  ff(...input, "-loop", "1", "-t", T, "-i", vmask ?? mask, "-loop", "1", "-t", T, "-i", text, "-filter_complex",
    `${pre};[pre]scale=1080:${SHOT_H}:force_original_aspect_ratio=increase,crop=1080:${SHOT_H},pad=1080:1350:0:0:black,format=gbrp[v];[1:v]fps=30,format=gbrp[m];[2:v]fps=30,format=gbrp[t];[v][m]blend=all_mode=multiply[vm];[vm][t]blend=all_mode=addition,format=yuv420p[o]`,
    ...(song ? ["-ss", String(songAt % Math.max(1, songLen - sec)), "-t", T, "-i", song, "-map", "3:a", "-af", `afade=t=in:d=0.25,afade=t=out:st=${sec - 0.4}:d=0.4,volume=0.8`, "-c:a", "aac", "-b:a", "192k"] : ["-an"]), "-map", "[o]", "-t", T, "-r", "30", "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", o);
  songAt += sec;
  const p = path.join(tmp, `poster${i}.jpg`); ff("-ss", "2", "-i", o, "-frames:v", "1", "-q:v", "3", p); posters.push(p);
});

// 정리 장: 글자만
const rc = snap(`<style>.r{position:absolute;left:64px;top:150px;width:952px}.row{margin-top:44px;font-size:44px;font-weight:700;letter-spacing:-.02em;white-space:nowrap}.row i{font-style:normal;color:rgba(255,255,255,.4);margin-right:24px}
.ask{position:absolute;left:64px;top:1010px;font-size:42px;font-weight:700;letter-spacing:-.02em;color:${AC}}.so{position:absolute;left:64px;top:1110px;width:952px;font-size:23px;line-height:34px;color:rgba(255,255,255,.45)}</style>
<div class="r"><h1>${esc(c.recap.title)}</h1><div style="margin-top:56px">${c.recap.rows.map((r, i) => `<div class="row"><i>${i + 1}</i>${esc(r)}</div>`).join("")}</div></div>
<div class="ask">${esc(c.recap.ask)}</div><div class="so">${esc(c.source)}</div><div class="me">${ME}</div><div class="pg">${N} / ${N}</div>`, "recap");
ff("-i", rc, "-q:v", "2", name(N, "jpg")); posters.push(name(N, "jpg"));

posters.forEach((p, i) => ff("-i", p, "-pix_fmt", "yuvj420p", "-q:v", "3", path.join(tmp, `sh${String(i).padStart(2, "0")}.jpg`))); // 픽셀 형식이 섞이면 tile이 마지막 장만 남긴다
ff("-start_number", "0", "-i", path.join(tmp, "sh%02d.jpg"), "-frames:v", "1", "-vf", `scale=432:-1,tile=4x${Math.ceil(N / 4)}:padding=6:color=white`, path.join(out, "sheet.jpg"));
fs.rmSync(tmp, { recursive: true });
console.log(`캐러셀 ${N}장(본문 ${c.slides.length}장은 영상): ${out}`);
