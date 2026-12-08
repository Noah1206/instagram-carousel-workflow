// 개발 지식 틀(episode.json의 "layout": "split"): 캐릭터 없이 — 첫 장면은 화면 가득 실제 화면 녹화 + 제목 두 줄, 그 뒤는 위 49% 설명 패널 + 아래 배경 + 가운데 큰 자막.
// 구성 근거: references/analysis/creative_of_coding-structure.md (화면 띠·패널 안 순서·대본 7칸). 구조만 옮기고 문장·영상·자료는 우리 것.
// 화면은 실제 녹화가 주인공이다(사용자 지정, 2026-12-07): 폰 화면 크기(1080×1920)로 찍은 mp4를 화면 가득 깔고("bg"), "real" 카드 장면은 머리띠(칩 + 제목 + 주소줄) 아래가 전부 그 영상이다. 어둡게 덮지 않고, 자막은 검은 테두리 + 가벼운 그림자로 읽힌다
// make.mjs가 부른다(직접 실행하지 않는다). 음성·박자·음악·렌더는 make.mjs 것을 H로 받아 그대로 쓴다
import fs from "node:fs";
import path from "node:path";

const PANEL = 940; // 그린 카드(gift 등)가 있는 장면에서 위 설명 패널이 내려오는 높이(전체의 49%)
const TOP = 269, X = 66; // 인스타 릴스 안전 영역의 위·왼쪽 끝(hyperframes check --safe-zone reels: 세로 14~65%, 가로 6~94%)
const CAP_MID = 1320; // 자막 글자 가운데(전체의 69% 높이). 사용자 지정(2026-12-07): "자막 위치를 좀더 밑으로" — 인스타 안전 영역 아래 끝(1248px)을 조금 넘는다(check가 경고로 알려 준다)
const CARD_W = 948, CARD_Y = 436, CARD_H = 474, BAR = 56, GIFT_H = 262; // 카드 한 장(패널의 23~47% 자리), 창 머리줄 높이, 받을 자료 카드 높이
const MIN_SEC = 26, MAX_SEC = 42; // 레퍼런스 14편: 29~48초, 중간 33초
const MOVE = 0.7; // 녹화 영상은 움직임(스크롤)으로 시작한다 — 네모·꼬리표는 그게 끝난 뒤에 그린다. 영상마다 "move"로 바꾼다
const HEAD = CARD_Y + BAR; // 실제 화면 장면의 머리띠(분류 칩 + 제목 + 주소줄) 높이. 그 아래는 전부 실제 화면이다 — 어둡게 덮거나 선으로 나누지 않는다(사용자 지정, 2026-12-07)
const HOLE = [HEAD, CAP_MID - 90]; // 네모·꼬리표를 둘 수 있는 세로 범위(머리띠 아래 ~ 자막 위). 녹화할 때 보여 줄 줄은 701px쯤에 오게 스크롤한다
const AC = "#FF5A1F"; // 강조색(주황)
const TONE = { warn: "#FFC83D", ok: "#3DDC84", gift: AC, bad: "#FF4D3D" }; // 분류 칩·도장 색: 노랑 = 문제·원인·근거, 초록 = 해결·결과, 주황 = 자료 받기

// 글자는 모두 인스타 릴스 안전 영역(세로 269~1248px, 가로 65~1015px) 안에 둔다. 읽는 글자는 28px 이상
const SPLIT_CSS = `@font-face{font-family:"Paperlogy";src:url("assets/fonts/Paperlogy-8ExtraBold.ttf");font-weight:800}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:#0d1117}
#root{position:relative;width:1080px;height:1920px;font-family:"Paperlogy",sans-serif;font-weight:800;color:#fff;--ac:${AC}}
#hk,#pb,.sc{position:absolute;inset:0}
.bgv{position:absolute;left:0;top:0;width:1080px;height:1920px}
#hk{background:linear-gradient(rgba(8,8,10,.9),rgba(8,8,10,.86) 28%,rgba(8,8,10,0) 46%)}
#hk-in{position:absolute;left:0;top:${TOP + 6}px;width:1080px;text-align:center;line-height:1.26;white-space:nowrap;text-shadow:0 0 22px rgba(0,0,0,.95),0 0 6px #000,0 5px 0 rgba(0,0,0,.5)}
#hk-in b{color:var(--ac)}
#pb-in{position:absolute;left:0;top:0;width:1080px;height:${HEAD}px;background:#14110f}
.fill{position:absolute;left:0;top:${HEAD}px;width:1080px;height:${PANEL - HEAD + 5}px;background:#14110f;border-bottom:5px solid var(--ac)}
.sc .in{position:absolute;left:0;top:0;width:1080px;height:${PANEL}px}
.chip{position:absolute;left:${X}px;top:${TOP + 3}px;height:52px;padding:0 20px;border-radius:12px;font-size:30px;line-height:55px;color:#14110f;white-space:nowrap}
.src{position:absolute;right:${X}px;top:${TOP + 16}px;font-size:28px;line-height:1;color:#8f877e;white-space:nowrap}
.ptt{position:absolute;left:${X}px;top:${TOP + 70}px;width:${CARD_W}px;line-height:1.2;white-space:nowrap}
.ptt b{color:#fff}
.card{position:absolute;left:${X}px;top:${CARD_Y}px;width:${CARD_W}px;height:${CARD_H}px;border-radius:22px;overflow:hidden}
.card.dk{background:#1d1916;border:2px solid #322b25}
.card.lt{background:#fff;color:#14110f}
.card.rl{left:0;width:1080px;height:${BAR}px;border-radius:0}
.rl .bar{padding-left:${X}px}
.mk{position:absolute;left:0;top:0}
.bar{height:${BAR}px;display:flex;align-items:center;gap:11px;padding:0 22px;background:rgba(255,255,255,.05);font:500 28px/1 "JetBrains Mono","Paperlogy",monospace;color:#a39b92}
.lt .bar{background:#eceef2;color:#5c6470}
.bar i{width:16px;height:16px;border-radius:50%;background:#ff5f57}
.bar i+i{background:#febc2e}
.bar i+i+i{background:#28c840}
.bar span{margin-left:12px}
.stw{position:absolute;transform:rotate(-6deg);z-index:6}
.stp{font-size:68px;line-height:1;padding:18px 28px 12px;border-radius:20px;color:#fff;white-space:nowrap;box-shadow:0 10px 0 rgba(0,0,0,.4)}
.pad{padding:34px 36px 0}
.brow{margin-bottom:26px}
.bl{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:14px;font-size:38px;line-height:1}
.bl b{font-size:56px}
.bt{height:52px;border-radius:12px;background:rgba(255,255,255,.07);overflow:hidden}
.bt i{display:block;height:52px;border-radius:12px;transform-origin:0 50%}
.note{font-size:28px;line-height:1.3;color:#a39b92;white-space:nowrap}
.pv{position:relative;height:${CARD_H - BAR}px;overflow:hidden}
.pan{position:absolute;left:0;top:0}
.pan img{display:block}
.hb{position:absolute;overflow:visible}
.hb rect{fill:none;stroke:${TONE.bad};stroke-width:7;stroke-dasharray:1000;stroke-dashoffset:1000}
.tg{position:absolute;font-size:30px;line-height:1;padding:12px 16px 9px;border-radius:10px;background:${TONE.bad};color:#fff;white-space:nowrap}
.tb{padding:24px 30px 0;font-size:40px;line-height:1}
.tb .pr{height:78px;padding:0 22px;border-radius:14px;border:2px solid #3a322b;display:flex;align-items:center;white-space:pre;margin-bottom:18px;font-size:38px}
.tb .pr u{text-decoration:none;color:var(--ac);margin-right:14px}
.tb .ln{height:88px;display:flex;align-items:center;gap:18px;white-space:pre}
.tb .ln .no{flex:none;width:50px;height:50px;border-radius:12px;background:${TONE.warn};color:#14110f;font-size:30px;line-height:54px;text-align:center}
.tb .ln span{flex:none}
.tb .ln em{margin-left:auto;font-style:normal;font-size:28px;line-height:1;padding:12px 16px 9px;border-radius:10px;background:rgba(61,220,132,.16);color:${TONE.ok};white-space:nowrap}
.tb.code{padding-top:44px}
.tb.code .ln span{font:500 32px/1 "JetBrains Mono","Paperlogy",monospace;color:#d6dbe2}
.tb.code em{font-family:"Paperlogy",sans-serif}
.tb.code span i{font-style:normal;color:#79c0ff}
.tb.code span s{text-decoration:none;color:#a5d6ff}
.tb.code span em{all:unset;color:#7ee787}
.gf{height:${GIFT_H}px}
.gf ul{list-style:none;padding:14px 28px 0;display:grid;grid-template-columns:1fr 1fr;gap:10px 24px;font-size:30px;line-height:1}
.gf li{display:flex;align-items:center;gap:12px;white-space:nowrap;height:40px}
.gf li b{color:${TONE.warn};font-size:28px}
.gf li.hz span{filter:blur(8px);opacity:.75}
.cm{position:absolute;left:${X}px;top:${CARD_Y + GIFT_H + 14}px;width:${CARD_W}px;height:72px;border-radius:36px;border:2px solid #3a322b;background:#1d1916;display:flex;align-items:center;padding:0 28px 0 18px;font-size:30px;line-height:1}
.cm .av{width:42px;height:42px;border-radius:50%;background:#4a413a;margin-right:16px}
.cm .tx{white-space:pre}
.cm .post{margin-left:auto;color:#8f877e}
.plw{position:absolute;left:0;top:${CARD_Y + GIFT_H + 14 + 72 + 14}px;width:1080px;display:flex;justify-content:center}
.pl{font-size:32px;line-height:1;padding:19px 34px 15px;border-radius:34px;background:var(--ac);color:#fff;white-space:nowrap}
.cp{position:absolute;left:0;top:${CAP_MID - 70}px;width:1080px;height:140px;display:flex;justify-content:center;align-items:center;z-index:30}
.cp span{display:block;white-space:nowrap;line-height:1;letter-spacing:-.02em;text-shadow:3px 3px 0 #000,-3px 3px 0 #000,3px -3px 0 #000,-3px -3px 0 #000,0 6px 16px rgba(0,0,0,.4)}
.cp b{color:var(--ac)}`;

export default function buildSplit(ep, musicName, dir, H) {
  const { VOICE, DEFAULT_MUSIC, REEL, voice, plan, chunks, weight, snap, needsSay, loadMusic, bed, media, show, pop, r3, wid, esc, mark, fit } = H;
  const M = loadMusic(musicName ?? ep.music ?? DEFAULT_MUSIC), P = M.P, sub = P / 2 <= 0.3 ? 2 : 4, n = ep.scenes.length;
  if (ep.title?.length !== 2) throw new Error('개발 지식 틀: "title"은 두 줄이어야 합니다. ["[누구]라면", "*[무엇]* 하지 마세요"]');
  if (ep.scenes[0].panel) throw new Error("개발 지식 틀: 첫 장면(훅)에는 panel을 넣지 않습니다 — 화면 가득 배경 + 제목 두 줄 + 자막.");
  const lines = ep.scenes.map((sc, i) => {
    if (i && !CARDS[sc.panel?.card?.type]) throw new Error(`장면 ${i}: panel.card.type은 ${Object.keys(CARDS).join(", ")} 중 하나여야 합니다 (받은 값: ${sc.panel?.card?.type})`);
    const t = (sc.say ?? sc.vo).replaceAll("*", "").replace(/\s*\/\s*/g, " ").trim();
    if (needsSay(t)) throw new Error(`장면 ${i}: 대사에 숫자·영어("${needsSay(t)}")가 있습니다. "say"에 읽는 대로 적으세요 (예: "2.5초" → "이 점 오 초", "AI" → "에이아이").`);
    return t;
  });
  const voDir = path.join(REEL, "assets/vo");
  fs.rmSync(voDir, { recursive: true, force: true }), fs.mkdirSync(voDir, { recursive: true });
  const vo = voice(lines, voDir, ep.voice ?? VOICE);
  const { S, t0, T, extra, whole } = plan(M, vo.map((x) => x.v));
  if (T < MIN_SEC || T > MAX_SEC) throw new Error(`영상 길이 ${T}초 → ${MIN_SEC}~${MAX_SEC}초를 벗어납니다. ${T < MIN_SEC ? "대사를 늘리" : "더 짧은 음원을 고르"}세요.`);
  const end = (i) => (i === n - 1 ? T : S[i + 1]);

  const caps = [], scenes = [], audio = [], js = [], vids = []; // vids = 화면 가득 까는 녹화 영상 { t 시작 시각, src, from 영상 속 시작 지점, move 처음 움직이는 시간 }
  ep.scenes.forEach((sc, i) => {
    const v = vo[i].v, E = end(i), p = `s${i}`;
    // 자막: 말에 맞춘 경계를 가장 가까운 격자점으로 옮긴다(make.mjs build와 같은 방식) → 자막이 박에 넘어가고, 패널 안 그림은 그 자막과 같이 뜬다
    const cs = chunks(sc.vo), cut = [0], st = [];
    let rest = cs.reduce((a, c) => a + weight(c), 0);
    cs.slice(0, -1).forEach((c, k) => { cut.push(snap(cut[k] + ((v - cut[k]) * weight(c)) / rest, cut[k], vo[i].pauses)); rest -= weight(c); });
    cs.forEach((c, k) => {
      let t = k ? M.q(t0[i] + cut[k], sub) : extra[i] ? M.q(t0[i], 1, "floor") : S[i];
      if (k && t < st[k - 1] + 0.28) t = M.q(st[k - 1] + 0.28, sub, "ceil");
      st.push(r3(t));
    });
    cs.forEach((c, k) => {
      const en = r3(k === cs.length - 1 ? E : st[k + 1]);
      if (en - st[k] < 0.2) throw new Error(`장면 ${i}: 자막 "${c.t}"이 들어갈 자리가 없습니다 (${st[k]}~${en}초). vo를 줄이세요.`);
      caps.push(`<div id="c${i}_${k}" class="clip cp" data-start="${st[k]}" data-duration="${r3(en - st[k])}" data-track-index="5"><span style="font-size:${Math.min(96, Math.floor(940 / wid(c.t)))}px">${c.html}</span></div>`);
    });
    audio.push(`<audio id="vo${i}" class="clip" data-start="${r3(t0[i])}" data-duration="${r3(v)}" data-track-index="6" data-volume="1" src="assets/vo/s${i}.wav"></audio>`);
    const find = (key) => {
      const k = cs.findIndex((c) => c.t.includes(key));
      if (k < 0) throw new Error(`장면 ${i}: "${key}"이(가) 자막 줄(${cs.map((c) => c.t).join(" / ")}) 어디에도 없습니다. on 값은 대사 속 낱말이어야 합니다.`);
      return k;
    };
    // "bg": 이 장면부터 깔리는 녹화 영상. 여러 개면 둘째부터는 "on" 낱말의 자막 줄에서 바뀐다. bg가 없는 장면은 앞 장면 영상이 이어진다
    [].concat(sc.bg ?? []).forEach((b) => vids.push({ ...(b.src ? b : { src: b }), t: b.on ? st[find(b.on)] : r3(S[i]) }));
    if (!i) return;

    let lastHit = -1;
    const on = (key) => { const t = st[find(key)]; return (lastHit = Math.min(E - 0.4, t > lastHit + P / 2 - 0.01 ? t : M.q(lastHit + P / 2, 2, "ceil"))); }; // 같은 줄에 여럿이면 반박씩 뒤로
    const pn = sc.panel, a = r3(S[i] + (i === 1 ? 0.22 : 0)); // 첫 패널은 내려오는 동안 기다렸다 뜬다
    const tt = pn.titleOn ? st[find(pn.titleOn)] : null; // 제목 강조색이 켜지는 시각(없으면 도장과 같이, 도장도 없으면 장면 시작 0.5초 뒤)
    const card = CARDS[pn.card.type](pn.card, p, { S: a, E, on, vids, media: (src) => media(dir, src), show, pop, r3, esc, wid });
    let stamp = "";
    if (pn.stamp) {
      const t = on(pn.stamp.on);
      stamp = `<div class="stw" style="right:${pn.stamp.x ?? 84}px;top:${pn.stamp.y ?? 762}px" data-layout-allow-overlap><div class="stp" id="${p}-st" style="background:${TONE[pn.stamp.tone ?? "bad"]}">${esc(pn.stamp.t)}</div></div>`;
      card.js.push(pop(`#${p}-st`, t + 0.1));
      card.js.push(`tl.to("#${p}-tt b",{color:"${AC}",duration:.15,ease:"none"},${r3(tt ?? t)})`);
    } else card.js.push(`tl.to("#${p}-tt b",{color:"${AC}",duration:.15,ease:"none"},${r3(tt ?? a + 0.5)})`);
    scenes.push(`<section id="${p}" class="clip sc" style="z-index:${i + 3}" data-start="${r3(S[i])}" data-duration="${r3(E - S[i])}" data-track-index="3">${pn.card.type === "real" ? "" : '<i class="fill"></i>'}<div class="in" id="${p}-in"><span class="chip" style="background:${TONE[pn.tone ?? "warn"]}">${esc(pn.chip)}</span>${pn.src ? `<span class="src">${esc(pn.src)}</span>` : ""}<div class="ptt" id="${p}-tt" style="font-size:${fit(pn.title, 62, CARD_W)}px">${mark(pn.title)}</div>${card.html}${stamp}</div></section>`);
    js.push(show(`#${p}-in`, a, 0.12), `tl.fromTo("#${p}-tt",{y:22},{y:0,duration:.28,ease:"power3.out"},${a})`, ...card.js.filter(Boolean));
  });

  // 녹화 영상: 다음 영상이 시작할 때까지 깔린다. 훅 제목은 첫 프레임부터 보인다(썸네일)
  if (vids[0]?.t !== 0) throw new Error('개발 지식 틀: 첫 장면에 "bg"(화면 녹화 mp4, 1080×1920)가 있어야 합니다.');
  const video = vids.map((v, k) => {
    const m = media(dir, v.src), d = r3((vids[k + 1]?.t ?? T) - v.t), from = v.from ?? 0;
    if (!(d > 0)) throw new Error(`녹화 영상 ${v.src}: 다음 영상과 같은 때에 시작합니다 (${v.t}초). "on" 낱말을 다른 자막 줄로 옮기세요.`);
    if (!(m.dur >= from + d - 0.05)) throw new Error(`녹화 영상 ${v.src}: 길이 ${m.dur}초 < 깔려 있어야 하는 ${r3(from + d)}초. 끝 장면을 늘려 다시 만드세요(ffmpeg tpad=stop_mode=clone).`);
    return `<video id="v${k}" class="clip bgv" style="z-index:1" src="${m.url}" muted playsinline data-start="${v.t}" data-duration="${d}"${from ? ` data-media-start="${from}"` : ""} data-track-index="0"></video>`;
  });
  js.push(`tl.fromTo("#hk-in",{scale:1.06},{scale:1,duration:.45,ease:"power3.out"},0)`,
    `tl.to("#hk-in",{opacity:0,duration:.15,ease:"none"},${r3(S[1])})`,
    `tl.fromTo("#pb-in",{y:${-HEAD}},{y:0,duration:.3,ease:"power3.out"},${r3(S[1])})`);

  if (M.embed !== false) {
    bed(M, T, vo.map((x, i) => ({ file: x.file, t0: t0[i] })));
    audio.push(`<audio id="bgm" class="clip" data-timeline-role="music" data-start="0" data-duration="${T}" data-track-index="7" data-volume="1" src="assets/music/bgm.wav"></audio>`);
  }
  fs.writeFileSync(path.join(REEL, "index.html"), `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, height=1920" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>
${SPLIT_CSS}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${T}" data-width="1080" data-height="1920">
${video.join("\n")}
<div id="sh" class="clip" style="z-index:2" data-start="0" data-duration="${T}" data-track-index="4" data-layout-ignore></div>
<div id="hk" class="clip" style="z-index:2" data-start="0" data-duration="${r3(S[1] + 0.2)}" data-track-index="1"><div id="hk-in"><div style="font-size:${fit(ep.title[0], 68, 980)}px">${mark(ep.title[0])}</div><div style="font-size:${fit(ep.title[1], 78, 1000)}px">${mark(ep.title[1])}</div></div></div>
<div id="pb" class="clip" style="z-index:3" data-start="${r3(S[1])}" data-duration="${r3(T - S[1])}" data-track-index="2" data-layout-ignore><div id="pb-in"></div></div>
${scenes.join("\n")}
${caps.join("\n")}
${audio.join("\n")}
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${js.filter(Boolean).join(";\n")};
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
`);
  return { T, M, S, extra, whole, idle: S.map((x, i) => end(i) - x - vo[i].v) };
}

// 카드 종류. (card, id접두어, { S 장면 시작, E 끝, on(낱말) → 그 낱말이 든 자막 줄이 뜨는 시각, media, show, pop, r3, esc }) → { html, js }
const win = (cls, label, inner, esc) => `<div class="card ${cls}"><div class="bar"><i></i><i></i><i></i><span>${esc(label)}</span></div>${inner}</div>`;
const typed = (s, esc) => [...s].map((c) => `<span>${esc(c)}</span>`).join("");
export const CARDS = {
  // 실제 화면: 머리띠 아래에 화면 가득 깔린 녹화(bg)가 그대로 보인다. 카드는 주소줄만 그린다.
  // steps = 그 낱말에서 빨간 네모(box = 영상 픽셀 [x, y, w, h])와 꼬리표(label). box 대신 at: [x, y]를 주면 꼬리표만 그 자리에 붙는다.
  // 영상이 움직이는 동안은 기다렸다 그리고, 영상이 바뀌면 사라진다
  real: (c, p, { on, vids, pop, r3, esc, wid }) => {
    const js = [];
    const marks = (c.steps ?? []).map((s, q) => {
      const [x, y, w = 0, h = 0] = s.box ?? s.at;
      if (x < 0 || x + w > 1080 || y < HOLE[0] || y + h > HOLE[1]) throw new Error(`"${s.on}"의 자리 [${s.box ?? s.at}]가 화면(세로 ${HOLE[0]}~${HOLE[1]}px, 가로 0~1080px) 밖입니다. 녹화할 때 그 줄이 머리띠 아래 ~ 자막 위에 오게 스크롤하세요.`);
      const t0 = on(s.on), v = vids.findLast((v) => v.t <= t0), t = r3(Math.max(t0, v.t + (v.move ?? MOVE))), off = vids.find((v) => v.t > t)?.t;
      const lw = s.label ? 30 * wid(s.label) + 34 : 0, below = y + h + 14 + 52 <= HOLE[1]; // 꼬리표는 네모 아래, 자리가 없으면 네모 안 아래쪽
      js.push(s.box && `tl.fromTo("#${p}-b${q}",{strokeDashoffset:1000},{strokeDashoffset:0,duration:.35,ease:"none"},${t})`, s.label && pop(`#${p}-g${q}`, t + (s.box ? 0.25 : 0)), off && `tl.set("#${p}-m${q}",{opacity:0},${off})`);
      return `<div class="mk" id="${p}-m${q}">${s.box ? `<svg class="hb" style="left:${x - 4}px;top:${y - 4}px;width:${w + 8}px;height:${h + 8}px" viewBox="0 0 ${w + 8} ${h + 8}"><rect id="${p}-b${q}" x="4" y="4" width="${w}" height="${h}" rx="10" pathLength="1000"/></svg>` : ""}${s.label ? `<span class="tg" id="${p}-g${q}" style="left:${Math.round(Math.max(X, Math.min(s.box && !below ? x + 14 : x, 1080 - X - lw)))}px;top:${!s.box ? y : below ? y + h + 14 : y + h - 64}px">${esc(s.label)}</span>` : ""}</div>`;
    });
    return { html: win("rl", c.url, "", esc) + marks.join(""), js };
  },
  // 길이 비교 막대: 줄마다 그 낱말에서 왼쪽부터 자란다. w = 막대 길이(%)
  bars: (c, p, { on, show, r3, esc }) => {
    const js = [];
    const rows = c.rows.map((r, k) => {
      const t = on(r.on), col = TONE[r.tone] ?? "#fff";
      js.push(show(`#${p}-r${k}`, t), `tl.fromTo("#${p}-b${k}",{scaleX:0},{scaleX:1,duration:.4,ease:"power2.out"},${r3(t)})`);
      return `<div class="brow" id="${p}-r${k}"><div class="bl"><span>${esc(r.label)}</span><b style="color:${col}">${esc(r.value)}</b></div><div class="bt"><i id="${p}-b${k}" style="width:${r.w}%;background:${col}"></i></div></div>`;
    });
    return { html: `<div class="card dk pad">${rows.join("")}${c.note ? `<p class="note">${esc(c.note)}</p>` : ""}</div>`, js };
  },
  // 실제 웹페이지 캡처: 단계마다 그 자리로 옮겨 가서(0.45초) 빨간 네모를 그리고 꼬리표를 붙인다. box = 그림 픽셀 [x, y, w, h]
  page: (c, p, { S, on, media, pop, r3, esc }) => {
    const im = media(c.src), k = (CARD_W * (c.zoom ?? 1)) / im.w, vh = CARD_H - BAR, js = [];
    const marks = c.steps.map((s, q) => {
      const [x, y, w, h] = s.box.map((v) => v * k), t = on(s.on), py = Math.max(0, Math.min(im.h * k - vh, y + h / 2 - vh / 2)), px = Math.max(0, Math.min(im.w * k - CARD_W, x + w / 2 - CARD_W / 2));
      js.push(`tl.to("#${p}-pan",{x:${r3(-px)},y:${r3(-py)},duration:.45,ease:"power2.inOut"},${r3(Math.max(S, t - 0.45))})`, `tl.fromTo("#${p}-b${q}",{strokeDashoffset:1000},{strokeDashoffset:0,duration:.35,ease:"none"},${r3(t)})`, s.label && pop(`#${p}-g${q}`, t + 0.25));
      return `<svg class="hb" style="left:${r3(x - 10)}px;top:${r3(y - 8)}px;width:${r3(w + 20)}px;height:${r3(h + 16)}px" viewBox="0 0 ${r3(w + 20)} ${r3(h + 16)}"><rect id="${p}-b${q}" x="3" y="3" width="${r3(w + 14)}" height="${r3(h + 10)}" rx="10" pathLength="1000"/></svg>${s.label ? `<span class="tg" id="${p}-g${q}" style="left:${r3(Math.min(x, im.w * k - 40 - 30 * [...s.label].length))}px;top:${r3(y + h + 16)}px">${esc(s.label)}</span>` : ""}`;
    });
    return { html: win("lt", c.url, `<div class="pv"><div class="pan" id="${p}-pan" data-layout-ignore><img src="${im.url}" width="${r3(im.w * k)}" height="${r3(im.h * k)}" alt="">${marks.join("")}</div></div>`, esc), js };
  },
  // 터미널(term)·코드 창(code): prompt가 있으면 장면 시작부터 타이핑되고, 줄은 그 낱말에서 하나씩 뜬다. n = 번호 딱지, tag = 오른쪽 초록 꼬리표
  term: (c, p, x) => linesCard(c, p, x),
  code: (c, p, x) => linesCard(c, p, x),
  // 받을 자료: 파일 안 항목이 차례로 뜨고(open개만 읽히고 나머지는 흐림) → 댓글 입력칸에 타이핑 → DM 발송 알약
  gift: (c, p, { S, on, show, pop, r3, esc }) => {
    const tc = on(c.commentOn), tp = on(c.pillOn), open = c.open ?? 3, cs = [...c.comment];
    const js = [...c.items.map((_, k) => show(`#${p}-i${k}`, S + 0.25 + k * 0.1)), show(`#${p}-cm`, tc - 0.12),
      `tl.fromTo("#${p}-cm .tx span",{opacity:0},{opacity:1,duration:.01,stagger:${r3(Math.max(0.02, Math.min(0.07, (tp - tc - 0.25) / cs.length)))}},${r3(tc)})`,
      `tl.to("#${p}-cm .post",{color:"${AC}",duration:.1,ease:"none"},${r3(tp - 0.15)})`, pop(`#${p}-pl`, tp)];
    return { html: `<div class="card dk gf"><div class="bar"><i></i><i></i><i></i><span>${esc(c.file)}</span></div><ul>${c.items.map((t, k) => `<li id="${p}-i${k}"${k >= open ? ' class="hz"' : ""}><b>${String(k + 1).padStart(2, "0")}</b><span>${esc(t)}</span></li>`).join("")}</ul></div><div class="cm" id="${p}-cm"><i class="av"></i><span class="tx">${typed(c.comment, esc)}</span><span class="post">게시</span></div><div class="plw"><div class="pl" id="${p}-pl">→ ${esc(c.pill)}</div></div>`, js };
  },
};
function linesCard(c, p, { S, on, show, pop, r3, esc }) {
  const js = [], ts = [], code = c.type === "code";
  const hl = (t) => (code ? esc(t).replace(/(&lt;\/?)([a-z0-9]+)/g, "$1<em>$2</em>").replace(/(^| )([a-z-]+)=/g, "$1<i>$2</i>=").replace(/(&quot;.*?&quot;)/g, "<s>$1</s>") : esc(t));
  const rows = c.lines.map((l, k) => {
    const t = l.on ? on(l.on) : S + 0.15 + k * 0.12;
    ts.push(t);
    js.push(show(`#${p}-l${k}`, t), l.tag && pop(`#${p}-g${k}`, l.tagOn ? on(l.tagOn) : t + 0.15));
    return `<div class="ln" id="${p}-l${k}">${l.n ? `<b class="no">${l.n}</b>` : ""}<span>${hl(l.t)}</span>${l.tag ? `<em id="${p}-g${k}">${esc(l.tag)}</em>` : ""}</div>`;
  });
  let prompt = "";
  if (c.prompt) {
    const first = c.lines[0]?.on ? ts[0] : S + 1.5, cs = [...c.prompt];
    prompt = `<div class="pr"><u>›</u>${typed(c.prompt, esc)}</div>`;
    js.unshift(`tl.fromTo("#${p}-in .pr span",{opacity:0},{opacity:1,duration:.01,stagger:${r3(Math.max(0.015, Math.min(0.06, (first - S - 0.4) / cs.length)))}},${r3(S + 0.15)})`);
  }
  return { html: win("dk", c.label, `<div class="tb ${c.type}">${prompt}${rows.join("")}</div>`, esc), js };
}
