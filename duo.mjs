// 대화 무대(틀 D, episode.json의 "layout": "duo"): 사장님과 마스코트가 한 무대에서 대화한다.
// 화면 띠: 위(0~965) = 소품 카드(기존 화면 종류 그대로, 모눈종이 겉모습) 또는 위쪽 가득 실제 화면 · 가운데(965~1385) = 캐릭터 둘(자리 고정, 표정·입·팔만 바뀜) · 아래(1425~) = 자막 한 줄(말하는 쪽 색)
// 구성 근거: references/analysis/prompt_what-structure.md (가)편 — 구조만 가져오고 캐릭터·그림은 우리 것(파란 로봇 마스코트 + 앞치마 사장님)
// make.mjs가 부른다(직접 실행하지 않는다). 음성·박자·화면 종류·렌더는 make.mjs 것을 H로 받아 그대로 쓴다
import fs from "node:fs";
import path from "node:path";

const BOSS_VOICE = "tc_6a21054564d676539427427e"; // Typecast "혜진"(중년 여성, 대화·릴스용). 듣지 않고 목록 정보만 보고 고른 값 — episode.json의 "voices": {"boss": …}로 바꿀 수 있다
const TOP = 965, PN_Y = 250, FLOOR = 1385, CAP = 1425; // 위 칸 높이, 소품 카드 칸(950×700)의 위쪽, 바닥선, 자막 위쪽
const SEAT = { boss: 110, bot: 570 }; // 캐릭터(400×420) 왼쪽 좌표. 사장님 왼쪽, 마스코트 오른쪽
const TURN_GAP = 0.12; // 한 장면 안에서 말이 넘어갈 때의 최소 쉼(초). 그 뒤 첫 반박에서 다음 사람이 말한다
const ZOOM = { k: 1.3, x: 330, y: 1300 }; // 첫 박에 사장님 쪽으로 빠르게 줌 인 → 두 박 뒤 줌 아웃 (사용자 2026-12-06 "초반에 얼굴부분이 빠르게 줌되고, 아웃되어야해")
const TR = { fade: 0.167, push: 0.3, zoom: 0.25 }; // 소품이 바뀌는 방식(장면마다 돌려 쓴다)

// ── 캐릭터 그림(직접 그린 SVG, 400×420, 발이 아래 끝) ─────────────────
const INK = "#14152A", S8 = `stroke="${INK}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"`;
const line = (d, w = 9) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const faces = (o) => Object.entries(o).map(([k, v]) => `<g class="f f-${k}">${v}</g>`).join("");
// 마스코트: 파란 로봇(빨간 안테나 공 + 노란 앞치마). 왼쪽(사장님)을 본다
const BLUE = "#7088EA", eyeW = (cx) => `<circle cx="${cx}" cy="196" r="42" fill="#FFFBF0" stroke="${INK}" stroke-width="6"/>`, pupil = (cx, r = 19) => `<circle cx="${cx}" cy="200" r="${r}" fill="${INK}"/>`;
const arcB = (cx) => line(`M${cx - 34} 206 Q${cx} 164 ${cx + 34} 206`), smileB = line("M170 256 Q200 284 230 256"), grinB = `<path d="M166 250 Q200 296 234 250 Z" fill="${INK}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`;
const starP = (cx) => `<path d="M${cx} 180l6 13 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2z" fill="#FFC83D" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
const BOT_FACE = {
  normal: eyeW(146) + eyeW(254) + pupil(139) + pupil(247) + smileB,
  happy: arcB(146) + arcB(254) + grinB,
  star: eyeW(146) + eyeW(254) + starP(142) + starP(250) + grinB,
  wow: eyeW(146) + eyeW(254) + pupil(140, 12) + pupil(248, 12) + `<ellipse cx="200" cy="266" rx="14" ry="18" fill="${INK}"/>`,
  wink: eyeW(146) + pupil(139) + arcB(254) + smileB,
};
const BOT_HEAD = `<rect x="192" y="48" width="16" height="34" fill="#5B6075" stroke="${INK}" stroke-width="6"/><circle cx="200" cy="34" r="24" fill="#F25A38" ${S8}/><circle cx="64" cy="200" r="28" fill="${BLUE}" ${S8}/><circle cx="336" cy="200" r="28" fill="${BLUE}" ${S8}/><ellipse cx="200" cy="196" rx="140" ry="124" fill="${BLUE}" ${S8}/>`;
const BOT = `<ellipse cx="200" cy="412" rx="130" ry="9" fill="rgba(20,21,42,.14)"/>
<g fill="${BLUE}" ${S8}><g class="arm"><rect x="72" y="300" width="40" height="92" rx="20" transform="rotate(16 92 310)"/></g><rect x="288" y="300" width="40" height="92" rx="20" transform="rotate(-16 308 310)"/><path d="M112 300 Q200 268 288 300 L302 416 L98 416 Z"/></g>
<path d="M146 322h108a12 12 0 0 1 12 12v82h-132v-82a12 12 0 0 1 12-12z" fill="#FFC83D" ${S8}/><rect x="172" y="358" width="56" height="34" rx="12" fill="#FFF7E2" stroke="${INK}" stroke-width="6"/>
${BOT_HEAD}${faces(BOT_FACE)}
<g class="mo"><ellipse cx="200" cy="266" rx="52" ry="34" fill="${BLUE}"/><path d="M178 256 Q200 250 222 256 Q226 288 200 290 Q174 288 178 256 Z" fill="${INK}"/><ellipse cx="200" cy="280" rx="11" ry="6" fill="#F25A38"/></g>`;
// 사장님: 올림머리 + 남색 앞치마. 오른쪽(마스코트)을 본다
const SKIN = "#FFE3CC", dot = (cx, r = 10) => `<circle cx="${cx}" cy="188" r="${r}" fill="${INK}"/>`, brow = (a, b, c, d) => line(`M${a} ${b} L${c} ${d}`, 8);
const BOSS_FACE = {
  neutral: dot(166) + dot(248) + brow(144, 152, 182, 152) + brow(232, 152, 270, 152) + line("M186 240 L228 240", 8),
  sad: dot(166) + dot(248) + brow(142, 160, 182, 148) + brow(232, 148, 272, 160) + line("M180 246 Q206 228 232 246", 8) + `<path d="M322 92q12 18 0 28q-12-10 0-28z" fill="#9CC4FF" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
  hmm: dot(166) + dot(248) + brow(144, 156, 182, 156) + brow(230, 140, 270, 146) + line("M186 244 L226 236", 8),
  wow: dot(166, 13) + dot(248, 13) + brow(144, 140, 180, 134) + brow(234, 134, 270, 140) + `<ellipse cx="207" cy="240" rx="14" ry="18" fill="${INK}"/>`,
  happy: line("M148 194 Q166 170 184 194", 8) + line("M230 194 Q248 170 266 194", 8) + `<path d="M176 228 Q206 270 236 228 Z" fill="${INK}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`,
};
const BOSS = `<ellipse cx="200" cy="412" rx="120" ry="9" fill="rgba(20,21,42,.14)"/>
<g fill="#FFFDF8" ${S8}><rect x="80" y="296" width="38" height="96" rx="19" transform="rotate(14 99 306)"/><g class="arm"><rect x="282" y="296" width="38" height="96" rx="19" transform="rotate(-14 301 306)"/></g><path d="M118 296 Q200 270 282 296 L296 416 L104 416 Z"/></g>
${line("M158 320 L172 284 M242 320 L228 284", 8)}<path d="M150 316h100a12 12 0 0 1 12 12v88h-124v-88a12 12 0 0 1 12-12z" fill="${INK}"/><rect x="176" y="356" width="48" height="30" rx="10" fill="none" stroke="#FFFDF8" stroke-width="5"/>
<rect x="184" y="266" width="32" height="28" fill="${SKIN}" ${S8}/><circle cx="200" cy="176" r="106" fill="${SKIN}" ${S8}/>
<circle cx="200" cy="56" r="32" fill="${INK}"/><path d="M94 180 Q88 66 200 66 Q312 66 306 180 Q296 128 252 112 Q230 136 150 132 Q112 140 94 180 Z" fill="${INK}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
<ellipse cx="130" cy="218" rx="18" ry="10" fill="#FFB9A3"/><ellipse cx="274" cy="218" rx="18" ry="10" fill="#FFB9A3"/>${faces(BOSS_FACE)}
<g class="mo"><ellipse cx="206" cy="242" rx="46" ry="30" fill="${SKIN}"/><ellipse cx="206" cy="240" rx="17" ry="14" fill="${INK}"/></g>`;
const WHO = { boss: { svg: BOSS, face: BOSS_FACE, rest: "neutral", arm: [-70, "301 306"] }, bot: { svg: BOT, face: BOT_FACE, rest: "normal", arm: [70, "92 310"] } }; // arm = 말할 때 팔을 드는 각도와 어깨 자리
const BOT_AVATAR = `<svg viewBox="40 20 320 320" style="position:absolute;left:5px;top:8px;width:90px;height:90px">${BOT_HEAD}${BOT_FACE.happy}</svg>`; // 댓글 유도 카드의 프로필 그림

const DUO_CSS = `#paper{position:absolute;inset:0;background:linear-gradient(#E9E5D8 2px,transparent 2px) 0 0/60px 60px,linear-gradient(90deg,#E9E5D8 2px,transparent 2px) 0 0/60px 60px,#FBF9F2}
.dq .top{height:${TOP}px;overflow:visible;border-radius:0}
.dq.real .top{overflow:hidden;border-radius:0 0 44px 44px;box-shadow:0 6px 0 var(--ink)}
.dq .pn{top:${PN_Y}px}
.fl{position:absolute;left:60px;top:${FLOOR - 3}px;width:960px;height:6px;border-radius:3px;background:var(--ink)}
.ch{position:absolute;top:${FLOOR - 420}px;width:400px;height:420px}
.ch .hop,.ch .sq{position:absolute;inset:0}
.ch svg{display:block;width:400px;height:420px;overflow:visible}
.ch .f,.ch .mo{opacity:0}
.cap.dq{padding-top:${CAP}px}
.cap.dq span{padding:22px 32px 20px;border-radius:26px;border:5px solid var(--ink)}
.cap.dq.boss{padding-right:140px}
.cap.dq.bot{padding-left:140px}
.cap.dq.boss span{background:var(--ink);color:#fff}
.cap.dq.bot span{background:#fff;color:var(--ink)}
.cap.dq.bot b{color:var(--accent)}`;

// 차례 배치: 장면의 첫 차례는 박(센 박 우선)에서 소품과 같이 시작하고, 그 안에서 말이 넘어갈 때는 반박 격자에서 받는다.
// turns = [{ first 장면의 첫 차례인가, i 장면 번호, v 음성 길이 }], extra = 장면별 '말 없이 소품만 뜨는' 박 수 → { S 장면 컷, g 차례별 자막이 뜨는 격자점, need 필요한 길이 }
export function layTurns(M, turns, extra, { cutAt, GAP, LEAD, TAIL, sub }) {
  const S = [0], g = [];
  let end = 0;
  turns.forEach((t, j) => {
    const at = !j ? 0 : t.first ? (S[t.i] = cutAt(M, end + GAP)) + extra[t.i] * M.P : M.q(end + TURN_GAP, sub, "ceil");
    g.push(at), (end = at + (j ? LEAD : 0.12) + t.v);
  });
  return { S, g, need: end + TAIL };
}

export default function buildDuo(ep, musicName, dir, H) {
  const { PANELS, REAL, CSS, TAPS, VOICE, DEFAULT_MUSIC, GAP, LEAD, TAIL, MIN_SEC, MAX_SEC, PULSE, REEL, voice, mouth, chunks, weight, snap, needsSay, loadMusic, cutAt, bed, pulses, span, finger, media, show, r3, wid } = H;
  const M = loadMusic(musicName ?? ep.music ?? DEFAULT_MUSIC), P = M.P, sub = P / 2 <= 0.3 ? 2 : 4, n = ep.scenes.length;
  const voices = { boss: BOSS_VOICE, bot: VOICE, ...ep.voices };
  if (!ep.scenes.some((sc) => sc.panel?.type === "shot")) throw new Error('고정틀: 실제 화면 장면(panel.type "shot")이 하나는 있어야 합니다 (STYLE.md 4장 "실제 화면 찍기").');
  const turns = ep.scenes.flatMap((sc, i) => {
    if (!PANELS[sc.panel?.type] || sc.panel.type === "solo") throw new Error(`장면 ${i}: 대화 무대의 panel.type은 ${Object.keys(PANELS).filter((k) => k !== "solo").join(", ")} 중 하나여야 합니다 (받은 값: ${sc.panel?.type})`);
    if (!sc.talk?.length) throw new Error(`장면 ${i}: "talk"(대사 차례 목록)가 비어 있습니다. [{ "who": "boss"|"bot", "vo": "…" }, …]`);
    return sc.talk.map((t, k) => {
      if (!WHO[t.who]) throw new Error(`장면 ${i}: who는 boss(사장님) 또는 bot(마스코트)이어야 합니다 (받은 값: ${t.who})`);
      for (const [w, f] of [[t.who, t.face], [t.who === "boss" ? "bot" : "boss", t.react]]) if (f && !WHO[w].face[f]) throw new Error(`장면 ${i}: ${w}의 표정은 ${Object.keys(WHO[w].face).join(", ")} 중 하나여야 합니다 (받은 값: ${f})`);
      const say = (t.say ?? t.vo).replaceAll("*", "").replace(/\s*\/\s*/g, " ").trim();
      if (needsSay(say)) throw new Error(`장면 ${i}: 대사 "${say}"에 숫자·영어("${needsSay(say)}")가 있습니다. "say"에 읽는 대로 적으세요 (예: "25개" → "이십오 개", "DM" → "디엠").`);
      return { ...t, i, first: !k, say };
    });
  });

  // 음성: 화자별로 한 번에 만든다(화자마다 같은 크기로 맞춰진다)
  const voRoot = path.join(REEL, "assets/vo");
  fs.rmSync(voRoot, { recursive: true, force: true });
  for (const w of Object.keys(WHO)) {
    const mine = turns.filter((t) => t.who === w);
    if (!mine.length) continue;
    fs.mkdirSync(path.join(voRoot, w), { recursive: true });
    voice(mine.map((t) => t.say), path.join(voRoot, w), voices[w]).forEach((x, k) => Object.assign(mine[k], x, { src: `assets/vo/${w}/s${k}.wav` }));
  }

  // 길이 = 음원 전체. 남는 박은 장면 앞머리(말 없이 소품만 뜨는 구간)에 최대 2박씩 나눠 준다
  // ponytail: 음원 전체를 쓰는 경우만 다룬다. 음원이 대본보다 훨씬 길면 make.mjs의 plan()처럼 마디 단위로 자르는 처리를 넣는다
  const T = r3(M.full), lay = (extra) => layTurns(M, turns, extra, { cutAt, GAP, LEAD, TAIL, sub }), extra = Array(n).fill(0);
  let L = lay(extra);
  if (L.need > T) throw new Error(`대사가 음원보다 깁니다 (필요 ${L.need.toFixed(1)}초 > 음원 ${T}초). 대사를 ${Math.ceil((L.need - T) * 6)}자쯤 줄이세요.`);
  if (T < MIN_SEC || T > MAX_SEC) throw new Error(`음원 길이 ${T}초 → ${MIN_SEC}~${MAX_SEC}초를 벗어납니다. 다른 음원을 고르세요.`);
  for (let round = 0; round < 2; round++)
    for (let i = 1; i < n; i++) {
      extra[i]++;
      const t = lay(extra);
      if (t.need <= T) L = t;
      else extra[i]--;
    }
  const S = L.S, end = (i) => (i === n - 1 ? T : S[i + 1]);

  // 자막: 차례마다 뜻 단위 줄로 끊고, 말 사이 쉼에 맞춘 경계를 가장 가까운 격자점으로 옮긴다(make.mjs와 같은 방식)
  let prev = -1;
  turns.forEach((t, j) => {
    t.g = L.g[j], t.t0 = t.g + (j ? LEAD : 0.12), t.cs = chunks(t.vo), t.st = [];
    const cut = [0];
    let rest = t.cs.reduce((a, c) => a + weight(c), 0);
    t.cs.slice(0, -1).forEach((c, k) => { cut.push(snap(cut[k] + ((t.v - cut[k]) * weight(c)) / rest, cut[k], t.pauses)); rest -= weight(c); });
    t.cs.forEach((c, k) => {
      let x = k ? M.q(t.t0 + cut[k], sub) : t.g;
      if (x < prev + 0.28) x = M.q(prev + 0.28, sub, "ceil");
      t.st.push((prev = r3(x)));
    });
  });
  const flat = turns.flatMap((t, j) => t.cs.map((c, k) => ({ c, st: t.st[k], who: t.who, i: t.i, id: `c${j}_${k}` })));
  const caps = flat.map((x, q) => {
    const en = r3(Math.min(flat[q + 1]?.st ?? T, end(x.i)));
    if (en - x.st < 0.2) throw new Error(`장면 ${x.i}: 자막 "${x.c.t}"이 들어갈 자리가 없습니다 (${x.st}~${en}초). 대사를 줄이세요.`);
    return `<div id="${x.id}" class="clip cap dq ${x.who}" data-start="${x.st}" data-duration="${r3(en - x.st)}" data-track-index="3"><span style="font-size:${Math.min(64, Math.floor(760 / wid(x.c.t)))}px">${x.c.html}</span></div>`;
  });

  // 소품(위 칸): 기존 화면 종류를 그대로 그린다. 그림은 그 장면 자막 줄이 뜨는 순간(on)에 같이 뜬다
  const scenes = [], js = [], trOf = (i) => Object.keys(TR)[(i - 1) % 3];
  ep.scenes.forEach((sc, i) => {
    const mine = turns.filter((t) => t.i === i), E = end(i), p = `s${i}`, real = REAL.has(sc.panel.type), cs = mine.flatMap((t) => t.cs), st = mine.flatMap((t) => t.st);
    let lastHit = -1;
    const on = (key, frac = 0) => {
      const k = key == null ? Math.min(cs.length - 1, Math.floor(frac * cs.length)) : cs.findIndex((c) => c.t.includes(key));
      if (k < 0) throw new Error(`장면 ${i}: "${key}"이(가) 자막 줄(${cs.map((c) => c.t).join(" / ")}) 어디에도 없습니다. on 값은 대사 속 낱말이어야 합니다.`);
      return (lastHit = Math.min(E - 0.4, st[k] > lastHit + P / 2 - 0.01 ? st[k] : M.q(lastHit + P / 2, 2, "ceil")));
    };
    const pn = PANELS[sc.panel.type](sc.panel, p, { S: S[i], E, T, P, M, on, media: (src) => media(dir, src), three: false });
    const tp = (pn.taps ?? []).filter(Boolean).map(([q, t, ...f]) => [q, r3(t), ...f]);
    if (!tp.length) throw new Error(`장면 ${i}: 이 화면에는 누르는 동작이 없습니다. 모든 소품에 누르기 → 채워짐 → 반응이 있어야 합니다 (STYLE.md 5장).`);
    const c1 = i === n - 1 ? T : E + TR[trOf(i + 1)] + 0.04, a = r3(S[i]), d = TR[trOf(i)]; // 다음 소품이 들어오는 동안 남아 있는다
    const html = pn.html.replace('<img src="assets/mascot/talk.png" alt="">', BOT_AVATAR);
    scenes.push(`<section id="${p}" class="clip scene lk-paper dq${real ? " real" : ""}" style="z-index:${i + 1}" data-start="${a}" data-duration="${r3(c1 - S[i])}" data-track-index="${i % 2}"><div class="top" id="${p}-top"><div class="pn">${html + (pn.own || html.includes(`id="${p}-tp"`) ? "" : finger(`${p}-tp`))}</div></div></section>`);
    if (i) js.push({
      fade: show(`#${p}-top`, S[i], d),
      push: `tl.fromTo("#${p}-top",{x:1080},{x:0,duration:${d},ease:"power3.inOut"},${a});tl.to("#s${i - 1}-top",{x:-1080,duration:${d},ease:"power3.inOut"},${a})`,
      zoom: `tl.fromTo("#${p}-top",{opacity:0,scale:1.15},{opacity:1,scale:1,duration:${d},ease:"power2.out"},${a})`,
    }[trOf(i)], trOf(i) !== "push" && `tl.to("#s${i - 1}-top",{opacity:0,duration:${d},ease:"none"},${a})`); // 카드 소품은 바탕이 비쳐서 앞 소품을 같이 지운다
    if (i && !real && sc.panel.title) js.push(`tl.fromTo("#${p}-t1",{y:46,opacity:0},{y:0,opacity:1,duration:.3,ease:"power3.out"},${r3(S[i] + d * 0.5)})`);
    js.push(...pn.js.filter(Boolean), !pn.own && `taps("#${p}-tp",${JSON.stringify(tp)})`);
    if (!real) pulses([...pn.js.filter(Boolean).map(span).filter((x) => x[0] >= 0), ...tp.map(([, t]) => [t - 0.2, t + 0.35])], S[i] + d, E, st, (t) => M.q(t, 1)).forEach((t) => js.push(`tl.to("#${p} .bd",{scale:1.035,duration:0.1,ease:"power2.out"},${t})`, `tl.to("#${p} .bd",{scale:1,duration:${r3(PULSE - 0.1)},ease:"power2.inOut"},${r3(t + 0.1)})`));
  });

  // 캐릭터: 박마다 숨 쉬듯 눌렸다 펴지고, 말을 받는 순간 톡 뛰며 팔을 든다. 표정은 차례마다(face = 말하는 쪽, react = 듣는 쪽), 입은 목소리 크기대로
  const cur = {}, audio = [], b0 = M.q(0, 1, "ceil");
  const face = (w, name, t) => {
    if (!name || cur[w] === name) return;
    js.push(cur[w] && `tl.set("#ch-${w} .f-${cur[w]}",{opacity:0},${r3(t)})`, `tl.set("#ch-${w} .f-${name}",{opacity:1},${r3(t)})`, t > 0 && `tl.fromTo("#ch-${w} .sq",{scaleX:1.07},{scaleX:1,duration:.2,ease:"power2.out"},${r3(t)})`);
    cur[w] = name;
  };
  Object.keys(WHO).forEach((w, k) => {
    face(w, turns.find((t) => t.who === w)?.face ?? WHO[w].rest, 0);
    const from = b0 + (k * P) / 2; // 둘이 반박 엇갈려 움직인다
    js.push(`tl.fromTo("#ch-${w} .sq",{scaleY:1,transformOrigin:"50% 100%"},{scaleY:.965,duration:${r3(P / 2)},ease:"sine.inOut",yoyo:true,repeat:${Math.max(0, Math.floor((T - from) / (P / 2)) - 1)}},${r3(from)})`);
  });
  turns.forEach((t, j) => {
    const w = t.who, o = w === "boss" ? "bot" : "boss", [deg, org] = WHO[w].arm, g = r3(t.g);
    face(w, t.face ?? WHO[w].rest, t.g), face(o, t.react, t.g);
    if (j) js.push(`tl.to("#ch-${w} .hop",{y:-30,duration:.12,ease:"power2.out"},${g})`, `tl.to("#ch-${w} .hop",{y:0,duration:.22,ease:"bounce.out"},${r3(t.g + 0.12)})`);
    js.push(`tl.to("#ch-${w} .arm",{rotation:${deg},svgOrigin:"${org}",duration:.2,ease:"back.out(2)"},${g})`, `tl.to("#ch-${w} .arm",{rotation:0,svgOrigin:"${org}",duration:.25,ease:"power2.inOut"},${r3(t.t0 + t.v)})`);
    const flags = mouth(t.file);
    flags.forEach((f, q) => f !== (flags[q - 1] ?? false) && js.push(`tl.set("#ch-${w} .mo",{opacity:${+f}},${r3(t.t0 + q / 15)})`));
    js.push(`tl.set("#ch-${w} .mo",{opacity:0},${r3(t.t0 + flags.length / 15)})`);
    audio.push(`<audio id="vo${j}" class="clip" data-start="${r3(t.t0)}" data-duration="${r3(t.v)}" data-track-index="4" data-volume="1" src="${t.src}"></audio>`);
  });
  const zIn = M.q(0, 1, "ceil"), zOut = M.q(zIn + 2 * P, 1);
  if (zOut + 0.3 > S[1]) throw new Error("첫 장면이 너무 짧아 줌 인·아웃이 들어가지 않습니다. 첫 장면 대사를 늘리세요.");
  js.push(`tl.set("#zm",{transformOrigin:"${ZOOM.x}px ${ZOOM.y}px"},0)`, `tl.to("#zm",{scale:${ZOOM.k},duration:.16,ease:"power3.out"},${r3(zIn)})`, `tl.to("#zm",{scale:1,duration:.3,ease:"power2.inOut"},${r3(zOut)})`);

  if (M.embed !== false) {
    bed(M, T, turns.map((t) => ({ file: t.file, t0: t.t0 })));
    audio.push(`<audio id="bgm" class="clip" data-timeline-role="music" data-start="0" data-duration="${T}" data-track-index="5" data-volume="1" src="assets/music/bgm.wav"></audio>`);
  }
  const chars = Object.keys(WHO).map((w) => `<div class="ch" id="ch-${w}" style="left:${SEAT[w]}px"><div class="hop"><div class="sq"><svg viewBox="0 0 400 420">${WHO[w].svg}</svg></div></div></div>`).join("");
  fs.writeFileSync(path.join(REEL, "index.html"), `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, height=1920" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>
${CSS}
${DUO_CSS}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${T}" data-width="1080" data-height="1920">
<div id="paper" class="clip" data-start="0" data-duration="${T}" data-track-index="2" data-layout-ignore></div>
${scenes.join("\n")}
<div id="stage" class="clip" style="z-index:25" data-start="0" data-duration="${T}" data-track-index="6" data-layout-ignore><div id="zm" data-layout-ignore><i class="fl"></i>${chars}</div></div>
${caps.join("\n")}
${audio.join("\n")}
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${TAPS}
${js.filter(Boolean).join(";\n")};
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
`);
  return { T, M, S, extra, whole: true, idle: S.map((x, i) => end(i) - x - turns.filter((t) => t.i === i).reduce((a, t) => a + t.v, 0)) };
}
