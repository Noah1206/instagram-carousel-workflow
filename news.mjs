// AI 소식 틀(episode.json의 "layout": "news"): 검은 바탕 + 위 고정 제목 2~3줄 + 가운데 16:9 실제 화면 + 그 아래 출처 한 줄과 작은 자막 두 줄.
// 구성 근거: references/analysis/trenddalkak.ai-structure.md (뉴스형 6편 실측 + 레퍼런스 74편의 컷·움직임 실측). 구조만 옮긴다.
// 가운데 화면("shots", 차례대로 이어 붙는다) — 사용자 2026-12-07:
//   "글이 아니라 공식 영상이나, 페이지 각 화면 스크린별로 해서 … 모션그래픽으로 마우스를 직접 넣어서 workflow를"
//   "확대보다는, 화면전환이 더 나을 것 같아, 이미 동영상이 있으면 편집하지말고, 그 동영상을 full로 보여주는게"
//   통째로 튼 판(공식 영상이 차분해 거의 멈춘 초 26%)을 보고 "통째로 유지 / 짧게 끊어 넘기기" 중 사용자가 고른 것: "짧게 끊어 넘기기"
//   ① 공식 영상(mp4) — 기본은 짧게 끊어 넘기기: "from"초부터 "beats"박(2~4박 = 1~2초)만 원래 속도로 틀고 박에서 다음 화면으로 끊는다. 확대하지도 늘리지도 않는다.
//      "beats"가 없으면 그 영상을 끝까지 튼다(끝난 뒤 첫 박에서 넘어간다. 그 사이는 끝 그림 — mk.mjs가 끝 그림을 HOLD초 더 붙여 둔다)
//   ② 공식 페이지 화면(jpg): 한 장에 "beats"박(기본 4박), 2.2초를 넘기지 않는다. 확대하지 않는다 — 움직임은 화면 전환과 마우스로 낸다.
//      "tap"을 주면 마우스가 들어와 그 화면이 끝나기 한 박 전에 누르고, 다음 화면이 그 결과처럼 뜬다
//   전환은 모두 박에서 한 번에 끊는다(레퍼런스 컷 645개 중 90%가 한 프레임에 끊는 컷).
// 자막은 화면에 붙여 쓴다(shots[j].vo) — 사용자 2026-12-07 "화면 밑에 자막도 계속 바뀌어야해. 화면에 내용에 맞춰서. 그리고 자막도 색깔이 바뀜으로서 약간 디자인적 동적 요소도 주고"
//   그 화면이 뜨는 박에 자막도 같이 바뀌고, 다음 "vo"가 있는 화면까지 떠 있는다. 문장은 그 화면에 나오는 일을 말한다(영어 화면이면 한국어로 풀어 준다).
//   *낱말* = 강조: 흰 글자로 떴다가 0.1초 뒤 색으로 바뀐다. 색은 그때 나오는 화면의 색조에서 뽑는다(화면이 바뀌면 색도 바뀐다). 제목은 첫 프레임부터 끝까지 그대로.
// 목소리는 없다 — 글자와 음악만(사용자 2026-12-07 "글자만"). make.mjs가 부른다(직접 실행하지 않는다). 음악·렌더는 make.mjs 것을 H로 받아 그대로 쓴다
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

// 레퍼런스(720×1280)에서 잰 값 × 1.5
const VID_Y = 654, VID_H = 608; // 가운데 영상 칸(가로 가득, 16:9)
const TITLE_BOTTOM = 600, TITLE_PX = 64, TITLE_W = 1000; // 제목: 마지막 줄 아랫변이 영상 54px 위, 줄 간격 1.32
const SRC_Y = 1290, CAP_Y = 1352, CAP_PX = 44, CAP_W = 1000; // 출처 한 줄(회색 24px — 레퍼런스는 21px), 자막 한두 줄(레퍼런스 33~36px — 컷마다 바뀌어 읽을 시간이 짧으므로 조금 키웠다)
const MIN_SEC = 24, MAX_SEC = 91; // 레퍼런스 뉴스형은 40~91초 = 소재 영상 길이
const CAP_MIN = 1, CAP_CPS = 13, CAP_WORD = 0.7; // 자막 한 장: 1초 이상 + 낱말 수만큼(0.7×(0.5+0.3×낱말)초 — HyperFrames line_unread 바닥은 0.75, 4박에 8낱말을 넣으려고 조금 낮췄다) + 마지막 장은 2초 이상, 1초에 13자까지(한글 1, 영문·숫자 0.5, 빈칸 0). 사용자 2026-12-07 "자막 텍스트 내용을 더 많이 넣고, 속도를 더 빠르게" → 11자·0.75에서 올림
const HL_BASE = "#FFD84D"; // 강조색: 화면에 색이 거의 없을 때(흰 페이지)
// 강조색 = 그 화면(file의 at초)의 평균 색에서 색조만 가져와 밝고 진하게(검은 바탕에서 읽히게)
const tint = (file, at) => {
  const [r, g, b] = execFileSync("ffmpeg", ["-v", "error", ...(at ? ["-ss", String(at)] : []), "-i", file, "-frames:v", "1", "-vf", "scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (d < 0.05 * mx) return HL_BASE; // 흰 페이지는 0.00~0.02, 흰 폰 화면이 큰 분홍 장면이 0.07
  return `hsl(${Math.round(60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4))},100%,70%)`;
};
const STILL_MAX = 2.2; // 멈춘 화면 그림 한 장의 최대 시간(초) — 사용자 2026-12-07 "화면이 1초~2초마다 계속 움직이거나 전환되어야해"
const HOLD = 1; // mk.mjs가 영상 끝에 붙여 둔 끝 그림(초). 영상의 진짜 길이 = 파일 길이 − HOLD
const LUFS = -14; // 음악만 나오므로 음악이 곧 전체 음량이다
const CUR = 1.3; // 마우스 크기(52×78px의 배수)
const isVid = (src) => /\.(mp4|mov|webm)$/i.test(src); // jpg는 ffprobe가 길이 0.04초를 돌려주므로(png는 NaN) 확장자로 가른다

// 글꼴: 레퍼런스는 굵기가 중간인 고딕이다 → 이 맥에 깔린 Apple SD 산돌고딕 Neo(제목 Bold, 자막 SemiBold). 다른 컴퓨터에서 렌더하면 Paperlogy로 대신 그려진다
const CSS = `@font-face{font-family:"NewsGothic";src:local("AppleSDGothicNeo-Bold"),url("assets/fonts/Paperlogy-8ExtraBold.ttf");font-weight:700}
@font-face{font-family:"NewsGothic";src:local("AppleSDGothicNeo-SemiBold"),url("assets/fonts/Paperlogy-8ExtraBold.ttf");font-weight:600}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:#000}
#root{position:relative;width:1080px;height:1920px;background:#000;font-family:"NewsGothic",sans-serif;font-weight:700;color:#fff}
.nv,.nw{position:absolute;left:0;top:${VID_Y}px;width:1080px;height:${VID_H}px;object-fit:cover;overflow:hidden}
.nw img{display:block;width:100%;height:100%;object-fit:cover}
.tp{position:absolute;left:0;top:0;z-index:9;border-radius:50%;border-style:solid;border-color:#F25A38;opacity:0}
.cur{position:absolute;left:0;top:0;z-index:10;opacity:0}
.cur svg{display:block;width:100%;height:100%;overflow:visible}
#tt{position:absolute;left:0;bottom:${1920 - TITLE_BOTTOM}px;width:1080px;text-align:center;line-height:1.32;white-space:nowrap}
#src{position:absolute;left:0;top:${SRC_Y}px;width:1080px;text-align:center;font-size:24px;font-weight:600;line-height:1;color:#777;white-space:nowrap}
.cp{position:absolute;left:0;top:${CAP_Y}px;width:1080px;text-align:center;font-size:${CAP_PX}px;font-weight:600;line-height:1.34;white-space:nowrap}`;

export default function buildNews(ep, musicName, dir, H) {
  const { DEFAULT_MUSIC, REEL, loadMusic, bed, media, finger, r3, wid, esc, fit } = H;
  if (!(ep.title?.length >= 2 && ep.title.length <= 3)) throw new Error('AI 소식 틀: "title"은 2~3줄이어야 합니다.');
  if (!ep.shots?.length) throw new Error('AI 소식 틀: "shots"(가운데 칸에 차례로 들어갈 공식 영상 mp4·페이지 화면 jpg)가 없습니다.');
  ep.scenes = ep.shots.flatMap((sh, j) => (sh.vo ? [{ vo: sh.vo, at: j }] : [])); // 자막 = "vo"가 있는 화면마다 한 장
  if (ep.scenes[0]?.at !== 0) throw new Error('AI 소식 틀: 첫 화면(shots[0])에 자막 "vo"가 있어야 합니다.');
  const M = loadMusic(musicName ?? ep.music ?? DEFAULT_MUSIC), n = ep.scenes.length;
  ep.scenes.forEach((sc, i) => {
    const cap = sc.vo.split("/").map((s) => s.trim());
    if (cap.length > 2) throw new Error(`자막 ${i}: 두 줄까지입니다 ("/"는 한 번만).`);
    const wide = cap.find((s) => wid(s.replaceAll("*", "")) * CAP_PX > CAP_W);
    if (wide) throw new Error(`자막 ${i}: 줄 "${wide}"이 화면 폭을 넘습니다. "/" 자리를 옮기거나 줄이세요.`);
  });

  // 화면 줄: 영상은 제 길이만큼(끝난 뒤 첫 박까지), 화면 그림은 beats박. 마지막 화면은 마디 끝까지 간다
  const med = ep.shots.map((sh) => media(dir, sh.bg)), B = [0];
  ep.shots.forEach((sh, j) => B.push(r3(isVid(sh.bg) && !sh.beats ? M.q(B[j] + med[j].dur - HOLD - (sh.from ?? 0) - 0.02, 1, "ceil") : M.q(B[j] + (sh.beats ?? 4) * M.P))));
  const T = (B[B.length - 1] = r3(M.barAt(B.at(-1) - 0.02, "ceil")));
  if (T > M.full) throw new Error(`화면에 ${T}초가 필요한데 음원은 ${M.full.toFixed(1)}초입니다. 더 긴 음원을 고르세요.`);
  if (T < MIN_SEC || T > MAX_SEC) throw new Error(`영상 길이 ${T}초 → ${MIN_SEC}~${MAX_SEC}초를 벗어납니다.`);
  const S = ep.scenes.map((sc) => B[sc.at]), end = (i) => (i === n - 1 ? T : S[i + 1]);
  S.forEach((s, i) => {
    const d = end(i) - s, vo = ep.scenes[i].vo, need = Math.max(CAP_MIN, CAP_WORD * (0.5 + 0.3 * vo.replace(/\*/g, "").split(/[\s\/]+/).filter(Boolean).length), i === n - 1 ? 2 : 0), len = [...vo.replace(/[*\/\s]/g, "")].reduce((a, c) => a + (c.charCodeAt(0) < 128 ? 0.5 : 1), 0);
    if (d < need - 0.01 || len / d > CAP_CPS) throw new Error(`자막 ${i} "${vo}": ${d.toFixed(2)}초에 ${len}자 → 읽기 벅찹니다(${need.toFixed(2)}초 이상, 1초에 ${CAP_CPS}자까지). 줄이거나, 다음 화면의 "vo"를 빼서 두 화면에 걸치게 하세요.`);
  });

  const js = [];
  const body = [
    ...ep.shots.map((sh, j) => {
      const m = med[j], a = B[j], d = r3(B[j + 1] - a), at = `data-start="${a}" data-duration="${d}" data-track-index="0"`;
      if (isVid(sh.bg)) {
        if (sh.tap) throw new Error(`화면 ${j}: "tap"(마우스)은 화면 그림(jpg·png)에만 줄 수 있습니다.`);
        const left = m.dur - HOLD - (sh.from ?? 0); // from부터 남은 진짜 영상(끝에 붙인 끝 그림은 뺀다)
        if (left < d - (sh.beats ? 0 : M.P) - 0.05) throw new Error(`화면 ${j}: 영상 ${sh.bg}은 ${sh.from ?? 0}초부터 ${r3(left)}초 남았는데 ${d}초를 보여 주려 합니다. "from"이나 "beats"를 줄이세요.`);
        return `<video id="v${j}" class="clip nv" src="${m.url}" muted playsinline ${sh.from ? `data-media-start="${sh.from}" ` : ""}${at}></video>`;
      }
      if (d > STILL_MAX) throw new Error(`화면 ${j}: 멈춘 화면 그림 ${sh.bg}이 ${d}초 떠 있습니다(최대 ${STILL_MAX}초). "beats"를 줄이거나 화면을 더 넣으세요.`);
      if (sh.tap) js.push(`tap("#t${j}",${r3((sh.tap[0] * 1080) / m.w)},${r3((sh.tap[1] * 1080) / m.w)},${r3(a + 0.15)},${r3(B[j + 1] - M.P)});`);
      return `<div id="w${j}" class="clip nw" ${at}><img src="${m.url}" alt="">${sh.tap ? finger(`t${j}`, CUR) : ""}</div>`;
    }),
    ...ep.scenes.map((sc, i) => {
      const sh = ep.shots[sc.at], c = tint(path.join(dir, sh.bg), isVid(sh.bg) && sh.from);
      if (sc.vo.includes("*")) js.push(`tl.from("#c${i} .hl",{color:"#fff",duration:0.22,ease:"power1.out"},${r3(S[i] + 0.1)});`); // 흰 글자로 떴다가 강조색으로
      return `<div id="c${i}" class="clip cp" data-start="${S[i]}" data-duration="${r3(end(i) - S[i])}" data-track-index="2">${sc.vo.split("/").map((s) => esc(s.trim()).replace(/\*(.+?)\*/g, `<span class="hl" style="color:${c}">$1</span>`)).join("<br>")}</div>`;
    }),
  ];
  if (M.embed !== false) {
    bed(M, T, [], LUFS);
    body.push(`<audio id="bgm" class="clip" data-timeline-role="music" data-start="0" data-duration="${T}" data-track-index="4" data-volume="1" src="assets/music/bgm.wav"></audio>`);
  }
  const px = Math.min(...ep.title.map((s) => fit(s, TITLE_PX, TITLE_W))); // 제목 줄은 모두 같은 크기
  fs.writeFileSync(path.join(REEL, "index.html"), `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, height=1920" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>
${CSS}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${T}" data-width="1080" data-height="1920">
<div id="hd" class="clip" data-start="0" data-duration="${T}" data-track-index="1"><div id="tt" style="font-size:${px}px">${ep.title.map(esc).join("<br>")}</div>${ep.source ? `<div id="src">${esc(ep.source)}</div>` : ""}</div>
${body.join("\n")}
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
tl.to({}, { duration: ${T} }, 0);
// 마우스: t0에 오른쪽 아래에서 들어와 (x, y)로 가서 t에 누른다(화살표가 살짝 눌렸다 돌아오고 고리가 퍼진다). 다음 화면은 한 박 뒤에 뜬다
function tap(id, x, y, t0, t) {
  tl.set(id + "r", { xPercent: -50, yPercent: -50, x, y }, 0).set(id, { x: x + 330, y: y + 250, transformOrigin: "0 0" }, 0);
  tl.to(id, { opacity: 1, duration: 0.12, ease: "none" }, t0).to(id, { x, y, duration: t - t0 - 0.2, ease: "power2.inOut" }, t0);
  tl.to(id, { scale: 0.82, duration: 0.06, ease: "power2.in" }, t - 0.06).to(id, { scale: 1, duration: 0.18, ease: "back.out(3)" }, t);
  tl.fromTo(id + "r", { scale: 0.4, opacity: 0.9 }, { scale: 2.2, opacity: 0, duration: 0.35, ease: "power2.out", immediateRender: false }, t);
}
${js.join("\n")}
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
`);
  return { T, M, S, extra: Array(n).fill(0), whole: T > M.full - 0.05, idle: S.map((x, i) => end(i) - x), cuts: B }; // cuts = 화면마다 시작 시각 + 맨 끝(확인용 그림 cuts-N.jpg를 make.mjs가 만든다)
}
