#!/usr/bin/env node
// 대본(episode.json) + 음원 비트 격자(music/<이름>.json) → 음성 → 비트에 맞춘 9:16 릴스 mp4
// 음원이 시계다: 컷은 박(스톰프·마디 첫 박 우선), 자막은 반박 격자에서 넘어가고 위 칸 그림은 그 자막과 같이 뜬다, 영상 길이 = 음원 길이
// 고정틀: 인트로·아웃트로는 방 안의 마스코트 혼자(solo), 그 사이는 6:4 — 위 60%는 주제를 그리는 모션 그래픽·실제 화면(tiles · compare · list · chat · shot · hero · cta), 아래 40%는 말하는 마스코트. 편마다 위 칸만 바뀐다
// 위 칸의 모양·움직임은 레퍼런스 실측(references/analysis/yt-1xZbgyh54qk/shots.md)을 세로 화면에 옮긴 것
// 사용: node make.mjs episodes/2026-12-05/episode.json [--plan] [--music <이름>]   (결과: 같은 폴더의 reel.mp4, sheet-1.jpg …, caption.txt, music.txt)
// 자가검증: node make.mjs --selftest
import { spawn, spawnSync } from "node:child_process";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// HyperFrames는 Node 22.19+ 필요 → 낮은 버전으로 실행되면 설치된 새 Node로 다시 실행
if (+process.versions.node.split(".")[0] < 22) {
  const nvm = path.join(os.homedir(), ".nvm/versions/node");
  const cands = ["/opt/homebrew/bin/node", ...(fs.existsSync(nvm) ? fs.readdirSync(nvm).filter((v) => +v.slice(1).split(".")[0] >= 22).map((v) => path.join(nvm, v, "bin/node")) : [])];
  const node = cands.find((p) => fs.existsSync(p));
  if (!node) throw new Error("Node 22.19 이상이 필요합니다 (현재 " + process.version + ")");
  process.exit(spawnSync(node, process.argv.slice(1), { stdio: "inherit" }).status ?? 1);
}

// ── 조절 손잡이 ────────────────────────────────────────────────
const VOICE = "tc_6763bf176da2dac3b4a1e925"; // Typecast "규민"(2026-12-06 사용자 선택, 인터넷·크레딧 사용). tc_/uc_가 아니면 Supertonic 3(F1~F5 여, M1~M5 남, 이전 기본 M3). episode.json의 "voice"로 편마다 바꿀 수 있다
const SPEED = 1.1; // 말 빠르기 (0.7~2.0)
const VO_LUFS = -14.5; // 목소리 크기 목표. 원본은 약 -25 LUFS라 매번 재서 맞춘다
const MIN_SEC = 35, MAX_SEC = 45; // 릴스 길이 허용 범위 (영상 길이는 음원 길이를 따른다). 우리 분야 197편 실측: 35~45초가 가장 자주 뜨고 댓글이 많다(STYLE.md 2장)
const GAP = 0.1; // 음성 끝 → 다음 컷까지 최소 여유(초)
const LEAD = 0.08; // 박 직후 음성 시작 (타격 바로 뒤에 말이 얹힘)
const TAIL = 0.8; // 마지막 대사 뒤 최소 여유
const SPLIT = 1152; // 6:4 고정틀의 경계. 위(0~1152) = 내용, 아래(1152~1920) = 말하는 마스코트
const XFADE = 0.167; // 위 칸 장면이 박에서 겹쳐 바뀌는 시간(5프레임)
const MASCOT = 0.56; // 6:4 장면의 마스코트 크기(원본 1024×1536 대비). 더 키우면 입이 인스타 글자(아이디·설명)에 가려진다
const SOLO = 0.9; // 캐릭터 단독 장면(인트로·아웃트로)의 마스코트 크기
const CAP_SOLO = 300; // 단독 장면의 자막 상자 위쪽 좌표. 마스코트 머리 바로 위(6:4 장면과 같은 관계)
const FACE = { k: 1.5, x: 512, y: 740 }; // 인트로 첫 박에 얼굴로 빠르게 줌 인 → 두 박 뒤 줌 아웃 (사용자 2026-12-06 "초반에 얼굴부분이 빠르게 줌되고, 아웃되어야해"). x·y = 원본 마스코트 그림에서 얼굴 가운데
const MOVE = 0.5; // 단독 ↔ 6:4로 바뀔 때 무대가 움직이는 시간(레퍼런스 실측: 화면 확대 이동 0.5초, 처음에 빠르고 끝에 느리게)
const MON = 100; // 실제 화면 모니터: 화면 위아래 테두리(16×2) + 목(54) + 받침(14)
const ZOOM = 0.4; // 실제 화면 안에서 초점으로 다가가는 시간(레퍼런스 실측 0.5초 — 장면이 짧아 머무는 시간을 벌려고 조금 줄였다)
const STILL = 1.2; // 위 칸 그림이 멈춰 있어도 되는 가장 긴 시간(초). [사용자] "화면이 멈춰있는 건 최대 1~2초" — 이보다 길어지면 그 사이에 그림이 톡 튄다(pulses)
const PULSE = 0.3; // 톡 튀는 시간: 0.1초에 3.5% 커졌다가 0.2초에 돌아온다
const ROOM = { src: "assets/room/room.jpg", w: 1024, h: 1536, desk: 1116 / 1536 }; // 방 배경 그림: 원본 크기, 책상 뒤쪽 모서리의 높이(실측 y 1112~1115). 그 아래(책상)는 마스코트 앞에 한 번 더 깔려 마스코트가 책상 뒤에 앉은 것처럼 보인다
const DEFAULT_MUSIC = "bouncy-mischief"; // episode.music이 없을 때 쓰는 음원 (music/<이름>.json)
const BED_LUFS = -20; // 말이 없을 때 음악 크기. 말이 나오면 아래 DUCK만큼 자동으로 줄어든다
const DUCK = "threshold=0.1:ratio=3:attack=15:release=250";
const CAP_Y = 1024; // 자막 상자 위쪽 좌표. 위 칸 맨 아래 한 줄(1024~1126) = 마스코트 머리 바로 위
const HF = path.join(os.homedir(), ".claude/skills/hyperframes/scripts/plugin-cli.mjs");
const REEL = path.join(ROOT, "reel");
const ENV = { ...process.env, PATH: path.dirname(process.execPath) + ":" + process.env.PATH, npm_config_cache: path.join(ROOT, ".cache/npm") };

const sh = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", env: ENV, maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 4).join(" ")} 실패 (exit ${r.status})\n${(r.stdout || "") + (r.stderr || "")}`);
  return r.stdout;
};
const r3 = (n) => Math.round(n * 1000) / 1000;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const typed = (s) => [...s].map((c) => `<i>${esc(c)}</i>`).join("");
const len = (s) => [...s].length;
const wid = (s) => [...s].reduce((a, c) => a + (c === " " ? 0.3 : c.charCodeAt(0) < 128 ? 0.6 : 1), 0); // 글자 폭(em) 어림
const lufs = (args) => { // 소리 크기(LUFS)와 피크(dBFS)
  const e = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr.split("Summary:").pop();
  return { I: +e.match(/I:\s+(-?[\d.]+) LUFS/)?.[1], peak: +e.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1] };
};

// 새 목소리(Supertonic 3)는 한글만 정확히 읽는다 → 숫자·영어가 남아 있으면 읽는 대로 적게 한다
const needsSay = (t) => t.match(/[0-9A-Za-z]+/)?.[0];
// 음성 합성: 장면별 문장 → 48kHz wav. 같은 문장은 .cache/tts에서 다시 쓴다(--plan을 여러 번 돌려도 한 번만 합성)
function voice(lines, voDir, v) {
  const py = path.join(ROOT, ".venv-tts/bin/python"), cache = path.join(ROOT, ".cache/tts");
  const tc = /^(tc|uc)_/.test(v); // Typecast 목소리 id(tc_…/uc_…) → tts-typecast.mjs (인터넷·크레딧), 아니면 Supertonic 3 (이 컴퓨터 안)
  if (!tc && (!fs.existsSync(py) || !fs.existsSync(path.join(ROOT, "models/supertonic-3/onnx/vocoder.onnx")))) throw new Error("Supertonic 3 음성이 설치되어 있지 않습니다 → STYLE.md 7장 '목소리 다시 설치'를 따르세요.");
  fs.mkdirSync(cache, { recursive: true });
  const raw = lines.map((t) => path.join(cache, crypto.createHash("sha1").update(`${v}|${SPEED}|${t}`).digest("hex").slice(0, 16) + ".wav"));
  const todo = lines.flatMap((t, i) => (fs.existsSync(raw[i]) ? [] : [raw[i], t]));
  if (todo.length) tc ? sh(process.execPath, [path.join(ROOT, "tts-typecast.mjs"), v, String(SPEED), ...todo]) : sh(py, [path.join(ROOT, "tts.py"), v, String(SPEED), ...todo]);
  // 음량은 이번 편 대사 전체를 한 번에 재서 똑같이 키운다 (장면마다 따로 맞추면 장면 사이 크기가 들쭉날쭉해진다)
  const { I } = lufs([...raw.flatMap((f) => ["-i", f]), "-filter_complex", `${raw.map((_, i) => `[${i}:a]`).join("")}concat=n=${raw.length}:v=0:a=1,ebur128`]);
  if (!Number.isFinite(I)) throw new Error("음성 음량을 재지 못했습니다");
  const trim = "silenceremove=start_periods=1:start_threshold=-50dB"; // 합성 음성 앞뒤에 0.3~0.5초 무음이 붙어 나온다 → 잘라야 말이 박 바로 뒤에 얹힌다
  return raw.map((f, i) => {
    const file = path.join(voDir, `s${i}.wav`);
    const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", f, "-af", `${trim},areverse,${trim},areverse,volume=${(VO_LUFS - I).toFixed(1)}dB,alimiter=limit=0.84:level=disabled,silencedetect=noise=-40dB:d=0.05`, "-ar", "48000", "-ac", "2", file], { encoding: "utf8" });
    if (r.status !== 0) throw new Error("ffmpeg 음성 변환 실패\n" + r.stderr);
    const pauses = [...r.stderr.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g)].map((m) => m[1] - m[2] / 2); // 말 사이 쉼의 한가운데(초)
    return { file, pauses, v: parseFloat(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])) };
  });
}
// 말하는 입: 목소리 크기를 1/15초(2프레임, 스톱모션 박자)마다 재서 소리가 날 때 입을 연다. 0.2초 넘게 벌리고 있지 않는다 → 음절처럼 뻐끔거린다
function mouth(wav) {
  const pcm = spawnSync("ffmpeg", ["-v", "error", "-i", wav, "-f", "s16le", "-ac", "1", "-ar", "8000", "-"], { maxBuffer: 1 << 26 }).stdout;
  const a = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~1))), W = 533, rms = [];
  for (let i = 0; i + W <= a.length; i += W) { let s = 0; for (let k = i; k < i + W; k++) s += a[k] * a[k]; rms.push(Math.sqrt(s / W)); }
  const thr = (0.4 * rms.reduce((x, y) => x + y, 0)) / Math.max(1, rms.length);
  let run = 0;
  return rms.map((r) => (run = r > thr && run < 3 ? run + 1 : 0) > 0);
}
// 글자 수로 어림한 자막 경계 b를 실제 말 사이 쉼에 붙인다 (0.3초 안에 쉼이 있으면 그쪽으로). 자막 하나는 최소 0.3초(레퍼런스 실측 최소 9프레임)
// ponytail: 글자 수 어림 + 무음 스냅이라 오차 ±0.2초. 더 정확해야 하면 whisper 단어 타임스탬프로 교체
const snap = (b, prev, pauses) => pauses.filter((x) => x > prev + 0.3 && Math.abs(x - b) < 0.3).sort((x, y) => Math.abs(x - b) - Math.abs(y - b))[0] ?? Math.max(b, prev + 0.3);

// "사장님, / 월급 안 받는 알바 / 한 명 *채용*하실래요?" → 자막 줄. / = 내가 정한 줄 바꿈(뜻 단위), *…* = 강조색
// 한 줄이 14자를 넘으면(또는 / 가 없으면) 12자 안쪽으로 낱말 단위로 알아서 끊는다 (쉼표·마침표 뒤에서 먼저)
function chunks(vo) {
  const out = [], text = (ws) => ws.map((w) => w.map((s) => s.t).join("")).join(" ");
  for (const seg of vo.split("/")) {
    const words = [[]]; // 낱말 = [{t, hl}] 조각들 ("*30분*씩" → 30분(강조) + 씩)
    seg.trim().split("*").forEach((part, i) => part.split(/(\s+)/).forEach((s) => (/^\s+$/.test(s) ? words.push([]) : s && words.at(-1).push({ t: s, hl: i % 2 === 1 }))));
    const ws = words.filter((w) => w.length), keep = len(text(ws)) <= 14;
    let cur = [];
    const flush = () => cur.length && (out.push({ t: text(cur), html: cur.map((w) => w.map((s) => (s.hl ? `<b>${esc(s.t)}</b>` : esc(s.t))).join("")).join(" ") }), (cur = []));
    for (const w of ws) {
      if (!keep && cur.length && (len(text([...cur, w])) > 12 || (/[,.?!]$/.test(text(cur)) && len(text(cur)) >= 5))) flush();
      cur.push(w);
    }
    flush();
  }
  return out;
}
const weight = (c) => Math.max(3, c.t.replace(/[^\p{L}\p{N}]/gu, "").length) + (/[,.?!]$/.test(c.t) ? 2 : 0); // 글자 수 비례, 쉼표·마침표로 끝나는 줄은 조금 더 오래

// ── 음원 격자 ────────────────────────────────────────────────
// m = beats.mjs가 만든 json. 여기서부터 시간은 모두 '영상 시각'(음원 시각 − start)
// 길이(full)는 소리가 실제로 끝나는 곳까지 — 파일 끝의 무음은 뺀다
function grid(m) {
  const st = m.start ?? 0, P = m.period;
  const snapTo = (o, step) => (t, mode = "round") => o + Math[mode]((t - o) / step + (mode === "ceil" ? -1e-4 : mode === "floor" ? 1e-4 : 0)) * step;
  const shift = (a) => a.map((t) => r3(t - st)).filter((t) => t >= 0);
  const beat = snapTo(m.phase - st, P);
  return { ...m, st, P, full: (m.end ?? m.duration) - st, stomps: shift(m.stomps), claps: shift(m.claps), q: (t, div = 1, mode) => (div === 1 ? beat(t, mode) : snapTo(m.phase - st, P / div)(t, mode)), barAt: snapTo(m.bar0 - st, 4 * P) };
}
function loadMusic(name) {
  const f = path.join(ROOT, "music", name + ".json");
  if (!fs.existsSync(f)) throw new Error(`music/${name}.json이 없습니다 → node beats.mjs music/${name}.wav 로 먼저 분석하세요`);
  return { name, ...grid(JSON.parse(fs.readFileSync(f, "utf8"))) };
}
const isStrong = (M, t) => M.stomps.some((s) => Math.abs(s - t) < 0.02) || Math.abs(M.barAt(t) - t) < 0.02; // 스톰프이거나 마디 첫 박
// 컷 지점: need 이후 첫 박. 그 박이나 바로 다음 박이 센 박이면 센 박에서 자른다
const cutAt = (M, need) => { const b = M.q(need, 1, "ceil"); return [b, b + M.P].find((t) => isStrong(M, t)) ?? b; };
// 장면 배치. vs = 장면별 음성 길이, extra = 장면별 '말 없이 화면만 치는' 박 수
function layout(M, vs, extra) {
  const S = [0], t0 = [0.12];
  for (let i = 1; i < vs.length; i++) {
    S[i] = cutAt(M, t0[i - 1] + vs[i - 1] + GAP);
    t0[i] = S[i] + extra[i] * M.P + LEAD;
  }
  return { S, t0, need: t0.at(-1) + vs.at(-1) + TAIL };
}
// 영상 길이 = 음원 길이. 곡 전체가 대본에 맞으면 곡 전체, 곡이 훨씬 길면 대본이 들어가는 가장 짧은 마디 단위에서 자른다.
// 남는 박은 장면 앞머리(말 없이 화면이 박에 맞춰 뜨는 구간)에 최대 2박씩 나눠 준다
function plan(M, vs) {
  const n = vs.length, extra = Array(n).fill(0);
  let L = layout(M, vs, extra);
  if (L.need > M.full) throw new Error(`대사가 음원보다 깁니다 (필요 ${L.need.toFixed(1)}초 > 음원 ${M.full.toFixed(1)}초). vo를 줄이거나 더 긴 음원을 고르세요.`);
  const whole = M.full <= MAX_SEC && M.full - L.need <= (2 * (n - 1) + 3) * M.P;
  const T = whole ? M.full : Math.min(M.full, M.barAt(L.need, "ceil"));
  for (let round = 0; round < 2; round++)
    for (let i = 1; i < n; i++) {
      extra[i]++;
      const t = layout(M, vs, extra);
      if (t.need <= T) L = t;
      else extra[i]--;
    }
  return { ...L, T: r3(T), extra, whole };
}

// 레퍼런스 실측(references/analysis/yt-1xZbgyh54qk/shots.md): 새 요소는 자막이 바뀌는 순간 '제자리에서' 0.13~0.2초 밝아진다. 미끄러져 들어오거나 커졌다 줄지 않는다
const show = (sel, t, d = 0.15) => `tl.fromTo("${sel}",{opacity:0},{opacity:1,duration:${d},ease:"none"},${r3(t)})`;
const pop = (sel, t) => `tl.fromTo("${sel}",{opacity:0,scale:.3},{opacity:1,scale:1,duration:.15,ease:"back.out(2.5)"},${r3(t)})`; // 체크 동그라미·도장만 톡 튀어나온다
const dim = (sel, t) => `tl.to("${sel}",{opacity:.4,duration:.13,ease:"none"},${r3(t)})`; // 지나간 내용은 40%로 흐려진다
const draw = (sel, t, d = 0.45) => `tl.fromTo("${sel}",{strokeDashoffset:1000},{strokeDashoffset:0,duration:${d},ease:"none"},${r3(t)})`; // 강조 네모: 왼쪽 위에서 시계 방향으로 그려진다 (GSAP이 px 값을 정수로 반올림하므로 선 길이를 1000으로 잡는다)
const mark = (s) => esc(s).replace(/\*(.+?)\*/g, "<b>$1</b>"); // *…* = 강조색
const fit = (s, max, w) => Math.min(max, Math.floor(w / wid(s.replaceAll("*", "")))); // 폭 w에 한 줄로 들어가는 글자 크기

// 선 그림 아이콘 (24×24, 직접 그린 것). 새 그림이 필요하면 여기에 한 줄 추가
const ICONS = {
  receipt: `<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>`,
  sparkle: `<path d="M10 3l1.8 5.2L17 10l-5.2 1.8L10 17l-1.8-5.2L3 10l5.2-1.8z"/><path d="M18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9z"/>`,
  megaphone: `<path d="M4 10v4h3l8 4V6l-8 4z"/><path d="M18 9a4 4 0 0 1 0 6"/><path d="M7 14v4h3v-3"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
  calendar: `<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>`,
  won: `<circle cx="12" cy="12" r="9"/><path d="M8 9l2 6 2-5 2 5 2-6M7.5 12h9"/>`,
  store: `<path d="M4 10l1.5-5h13L20 10v1a2.6 2.6 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0A2.6 2.6 0 0 1 4 11z"/><path d="M5.5 14v6h13v-6M10 20v-4h4v4"/>`,
  menu: `<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>`,
  chat: `<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>`,
  folder: `<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>`,
  bell: `<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>`,
  mail: `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 7l8 6 8-6"/>`,
  user: `<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>`,
};
const icon = (name) => {
  if (!ICONS[name]) throw new Error(`아이콘 "${name}"이 없습니다. 쓸 수 있는 이름: ${Object.keys(ICONS).join(", ")} (새로 필요하면 make.mjs의 ICONS에 추가)`);
  return `<svg class="ic" viewBox="0 0 24 24">${ICONS[name]}</svg>`;
};
const CHECK = `<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="26" fill="#22B573"/><path d="M15 27l8 8 15-17" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// 위 칸 제목 한 줄(title). title2가 있으면 같은 자리에서 0.2초 만에 바뀐다(retitle: 앞 제목이 꺼진 뒤 새 제목이 켜져 글자가 겹쳐 보이지 않는다)
const title = (pn, p) => (pn.title ? `<div class="tt" data-layout-allow-overlap><span id="${p}-t1" style="font-size:${fit(pn.title, 64, 920)}px">${mark(pn.title)}</span>${pn.title2 ? `<span id="${p}-t2" style="font-size:${fit(pn.title2, 64, 920)}px">${mark(pn.title2)}</span>` : ""}</div>` : "");
const retitle = (p, t) => [`tl.to("#${p}-t1",{opacity:0,duration:.08,ease:"none"},${r3(t)})`, show(`#${p}-t2`, t + 0.08, 0.12)];
// 강조 네모. k = 확대된 그림 안에 그릴 때의 보정(화면에서 늘 같은 굵기·여백이 되게), rx = 모서리 둥글기
const box = (id, x, y, w, h, k = 1, rx = 56) => `<svg class="hb" style="left:${r3(x - 18 * k)}px;top:${r3(y - 18 * k)}px;width:${r3(w + 36 * k)}px;height:${r3(h + 36 * k)}px" viewBox="0 0 ${r3(w + 36 * k)} ${r3(h + 36 * k)}"><rect id="${id}" x="${4 * k}" y="${4 * k}" width="${r3(w + 28 * k)}" height="${r3(h + 28 * k)}" rx="${r3(rx)}" pathLength="1000" style="stroke-width:${r3(7 * k)}px"/></svg>`;
const flip = (sel, t) => `tl.fromTo("${sel}",{opacity:0,rotationY:-90,transformPerspective:900},{opacity:1,rotationY:0,duration:.3,ease:"back.out(1.6)"},${r3(t)})`; // 카드가 뒤집히며 나타난다(레퍼런스 타일 뒤집기: 한 장 0.3초)
const slide = (sel, t, x = 70) => `tl.fromTo("${sel}",{opacity:0,x:${x}},{opacity:1,x:0,duration:.25,ease:"power3.out"},${r3(t)})`; // 옆에서 밀려 들어온다
const grow = (sel, t) => `tl.fromTo("${sel}",{opacity:0,scale:.8},{opacity:1,scale:1,duration:.25,ease:"back.out(2)"},${r3(t)})`; // 작게 → 제 크기로 톡
const fill = (sel, t, d = 0.2) => `tl.fromTo("${sel}",{scaleX:0,transformOrigin:"0 50%"},{scaleX:1,duration:${d},ease:"none"},${r3(t)})`; // 줄이 왼쪽에서부터 채워진다
// 마우스 화살표 + 누를 때 퍼지는 고리. 모든 6:4 장면에서 '누르기 → 채워짐 → 반응'의 누르기를 맡는다(움직임은 아래 taps). 화살표 끝(왼쪽 위)이 누르는 자리다. k = 확대된 그림 안에 그릴 때의 크기 보정, lt = 어두운 화면용(흰 고리)
const CURSOR = `<svg viewBox="0 0 28 42"><path d="M2 2v33l8.5-8 6 13.5 6-2.6-6-13.4H28z" fill="#fff" stroke="#14152A" stroke-width="2.6" stroke-linejoin="round"/></svg>`;
const finger = (id, k = 1, lt = "") => `<i class="tp rp${lt}" id="${id}r" style="width:${r3(76 * k)}px;height:${r3(76 * k)}px;border-width:${r3(5 * k)}px" data-layout-ignore></i><i class="cur" id="${id}" style="width:${r3(52 * k)}px;height:${r3(78 * k)}px" data-layout-ignore>${CURSOR}</i>`;
// three.js 코드(브라우저에서 돈다 — 안에 백틱과 달러-중괄호를 쓰지 않는다). 모든 그림은 hf-seek가 알려 주는 시각 t만으로 그린다(프레임이 순서 없이 렌더돼도 같다).
// shotCore = 실제 화면이 뜨는 3D 기기 한 대: 화면(캔버스 텍스처)에 같은 과정(타자 → 보내기 → 말풍선 → 답이 채워짐 → 네모)을 그리고, 구도(view)가 입체로 다가갔다 물러난다.
//   글자를 읽는 구간에서는 화면을 거의 정면(5도 안쪽)으로 둔다. tw·th = 내용 칸의 반폭·반높이 ÷ 거리
// shot3d = 그 기기만 2D 판의 창 안에 띄우는 시험판(shot 장면에만 "three": true)
const SHOT3D = String.raw`function shotCore(c, tw, th) {
  const A = new Image(), B = new Image(), scr = document.createElement("canvas"), g = scr.getContext("2d");
  scr.width = c.w; scr.height = c.h;
  const round = (w, h, r) => { const s = new THREE.Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
  // 기기: 어두운 몸통(모서리를 깎은 판) + 앞면의 화면(조명을 받지 않아 색이 캡처 그대로다)
  const bez = 46, dep = 70, bw0 = c.w + 2 * bez + 20, bh0 = c.h + 2 * bez + 20, dev = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(round(c.w + 2 * bez, c.h + 2 * bez, 112), { depth: dep, bevelEnabled: true, bevelSize: 10, bevelThickness: 10, bevelSegments: 4, curveSegments: 20 }), new THREE.MeshStandardMaterial({ color: 0x2a2c3a, roughness: 0.5, metalness: 0.5 }));
  body.position.z = -dep - 10; body.castShadow = true;
  const tex = new THREE.CanvasTexture(scr);
  tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 16; tex.repeat.set(1 / c.w, 1 / c.h); tex.offset.set(0.5, 0.5); // ShapeGeometry의 uv는 도형 좌표 그대로라서 0~1로 옮긴다
  const face = new THREE.Mesh(new THREE.ShapeGeometry(round(c.w, c.h, 72), 20), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.z = 1;
  dev.add(body, face);
  // 구도: 그림 좌표의 한 점을 거리 d에서, 옆으로 yaw도·위로 pit도 돌아가서 본다
  const dist = (rw, rh, fill) => Math.max(rw / (fill * 2 * tw), rh / (fill * 2 * th));
  const V = (x, y, d, yaw, pit) => ({ x: x - c.w / 2, y: c.h / 2 - y, d: d, yaw: yaw, pit: pit });
  const ix = c.input[0], iy = c.input[1], iw = c.input[2], ih = c.input[3], bx = c.ans[0], by = c.ans[1], bw = c.ans[2], bh = c.ans[3], br = c.ans[4];
  const ux = Math.min(c.ask[0], bx), uw = Math.max(c.ask[0] + c.ask[2], bx + bw) - ux, dC = dist(uw, 0, 0.9), full = dist(bw0, bh0, 0.8);
  const v0 = V(c.w / 2, c.h / 2, full * 1.05, -24, 9), v0b = V(c.w / 2, c.h / 2, full, -18, 8);
  const v1 = V(ix + iw / 2, iy + ih / 2, dist(iw, ih, 0.9), 5, -3), v1b = V(ix + iw / 2, iy + ih / 2, dist(iw, ih, 0.93), 3, -2);
  const v2 = V(ux + uw / 2, c.cy[0], dC, -4, 3), v3 = V(ux + uw / 2, c.cy[1], dC * c.near, 3, 2);
  const v4 = V(c.w / 2, c.h / 2, full, 18, 7), v4b = V(c.w / 2, c.h / 2, full * 1.04, 24, 8);
  const io = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2), lin = (x) => x, cl = (x) => Math.max(0, Math.min(1, x));
  const segs = [[c.S - 0.4, c.t1, v0, v0b, lin], [c.t1, c.t1 + c.Z, v0b, v1, io], [c.t1 + c.Z, c.tS, v1, v1b, lin], [c.tS, c.tS + c.Z, v1b, v2, io], [c.tP, c.tR + c.dR, v2, v3, io], [c.out, c.out + c.Z + 0.1, v3, v4, io], [c.out + c.Z + 0.1, c.E + 0.5, v4, v4b, lin]];
  const view = (t) => { let v = v0; for (const s of segs) if (t >= s[0]) { const k = s[4](cl((t - s[0]) / (s[1] - s[0]))); v = {}; for (const q in s[2]) v[q] = s[2][q] + (s[3][q] - s[2][q]) * k; } return v; };
  // 화면 그리기(그림 픽셀): 바탕 = 답이 나온 화면(A)에서 대화 띠를 덮은 것. 조각은 글자를 쳐 둔 화면(B)에서 오려 같은 자리에 얹는다
  const tx = c.text[0], ty = c.text[1], tw_ = c.text[2], th_ = c.text[3], sx = c.send[0], sy = c.send[1], n = c.cum.length - 1;
  const piece = (r, hh, dy) => hh > 0 && g.drawImage(B, r[0], r[1], r[2], hh, r[0], r[1] + dy, r[2], hh);
  function paint(t) {
    g.globalAlpha = 1; g.drawImage(A, 0, 0);
    g.fillStyle = c.edge; g.fillRect(0, c.th[0], c.w, c.th[1] - c.th[0]);
    const b = cl((t - c.tS - 0.12) / 0.2); // 말풍선이 아래에서 올라오며 밝아진다
    if (b > 0) { g.globalAlpha = b; piece(c.ask, c.ask[3], (1 - b) * 56); g.globalAlpha = 1; }
    if (t >= c.tS + 0.3 && t < c.tR) { g.fillStyle = "#fff"; g.beginPath(); g.arc(bx + 54, by + 54, 18 + 9 * Math.sin(Math.PI * cl((t - c.tS - 0.3) / (c.tR - c.tS - 0.3))), 0, 7); g.fill(); } // '생각 중' 점
    piece(c.ans, bh * cl((t - c.tR) / c.dR), 0); // 답이 위에서부터 채워진다
    if (t >= c.tT && t < c.tS + 0.08) { // 타자: 친 글자까지만 보이고 그 뒤는 바탕색 + 흰 커서
      piece(c.input, ih, 0);
      const x = tx + tw_ * c.cum[Math.min(n, Math.floor(((t - c.tT) / c.dT) * n + 1e-6))];
      g.fillStyle = c.bg; g.fillRect(x, ty, tx + tw_ + 8 - x, th_); g.fillStyle = "#fff"; g.fillRect(x, ty, 5, th_);
    }
    const k = cl((t - c.tR - c.dR) / 0.27); // 강조 네모: 왼쪽 위에서 시계 방향으로
    if (k > 0 && t < c.out) { const o = 20, L = 2 * (bw + bh + 4 * o); g.strokeStyle = "#F25A38"; g.lineWidth = 10; g.lineCap = "round"; g.setLineDash([L * k, L]); g.beginPath(); g.roundRect(bx - o, by - o, bw + 2 * o, bh + 2 * o, br + o); g.stroke(); g.setLineDash([]); }
    const a = cl((t - c.tS + 0.2) / 0.15) * (1 - cl((t - c.tS - 0.4) / 0.2)); // 손가락 점: 보내기 단추를 누르고 잔물결이 퍼진다
    if (a > 0) {
      const pr = t < c.tS ? 1 - 0.3 * cl((t - c.tS + 0.06) / 0.06) : 0.7 + 0.3 * cl((t - c.tS) / 0.2), q = cl((t - c.tS) / 0.35);
      g.globalAlpha = a; g.fillStyle = "rgba(20,21,42,.5)"; g.strokeStyle = "#fff"; g.lineWidth = 7; g.beginPath(); g.arc(sx, sy, 53 * pr, 0, 7); g.fill(); g.stroke();
      if (t >= c.tS && q < 1) { g.globalAlpha = 0.9 * (1 - q); g.beginPath(); g.arc(sx, sy, 53 * (0.4 + 1.8 * q), 0, 7); g.stroke(); }
      g.globalAlpha = 1;
    }
    tex.needsUpdate = true;
  }
  A.src = c.a; B.src = c.b;
  const push = (t) => (t < c.tS ? -18 * cl((t - c.tS + 0.06) / 0.06) : -18 * (1 - cl((t - c.tS) / 0.2))); // 누르는 순간 기기가 살짝 밀렸다 돌아온다
  return { dev: dev, bw0: bw0, bh0: bh0, paint: paint, view: view, push: push, ready: Promise.all([A.decode(), B.decode()]) };
}
function shot3d(p, c) {
  const cv = document.getElementById(p + "-gl"), W = cv.width, H = cv.height;
  const R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
  R.setSize(W, H, false); R.outputEncoding = THREE.sRGBEncoding;
  const scene = new THREE.Scene(), tan = Math.tan((28 * Math.PI) / 360), cam = new THREE.PerspectiveCamera(28, W / H, 50, 30000), k = shotCore(c, (tan * W) / H, tan);
  // 기기 뒤에 깔리는 부드러운 그림자(흐린 둥근 네모). 카메라가 돌면 기기와 어긋나 보여 깊이가 생긴다
  const sc = document.createElement("canvas"), sg = sc.getContext("2d");
  sc.width = sc.height = 512; sg.filter = "blur(26px)"; sg.fillStyle = "rgba(28,32,92,.5)"; sg.beginPath(); sg.roundRect(70, 70, 372, 372, 44); sg.fill();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(k.bw0 * 1.3, k.bh0 * 1.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  shadow.position.set(30, -50, -220);
  const key = new THREE.DirectionalLight(0xfff1dc, 1.2), rim = new THREE.DirectionalLight(0xa9b6ff, 1);
  key.position.set(-1200, 1600, 2400); rim.position.set(1800, 600, -1500);
  scene.add(new THREE.AmbientLight(0xffffff, 0.6), key, rim, shadow, k.dev);
  function draw(t) {
    if (t < c.S - 0.4 || t > c.E + 0.5) return; // 다른 장면에서는 그리지 않는다
    k.paint(t);
    const v = k.view(t), ya = (v.yaw * Math.PI) / 180, pi = (v.pit * Math.PI) / 180;
    cam.position.set(v.x + v.d * Math.sin(ya) * Math.cos(pi), v.y + v.d * Math.sin(pi), v.d * Math.cos(ya) * Math.cos(pi));
    cam.lookAt(v.x, v.y, 0);
    k.dev.position.z = k.push(t);
    R.render(scene, cam);
  }
  window.__hf = window.__hf || {}; window.__hf.buildReady = window.__hf.buildReady || {};
  window.__hf.buildReady[p] = k.ready.then(() => { draw(c.S); draw(c.S); }); // 첫 프레임은 그 뒤 프레임과 다르게 그려질 수 있어 한 번 버린다
  window.addEventListener("hf-seek", (e) => draw(e.detail.time));
}
`;
// three.js 전체판(편에 "three": true): 위 칸의 모든 6:4 장면을 하나로 이어진 3D 공간에 짓는다. 장면마다 '자리'가 옆으로 늘어서 있고, 컷마다 카메라가 다음 자리로 날아간다.
// 카드는 두께가 있는 판(앞면 = 캔버스 그림)으로 바닥에 서고, 손가락 공이 누르면 바닥에서 솟는다(누르기 → 채워짐 → 반응은 2D 판과 같은 시각). 그림자는 진짜 그림자(바닥만 받는다).
// 제목·자막은 3D 위에 얹는 DOM 그대로다. 단위는 화면 px(기본 거리 D에서 1단위 = 1px). C = { W, H 위 칸 크기, dy 내용 칸 가운데가 화면 가운데보다 내려간 만큼, st 장면들 }
const WORLD3D = String.raw`function world3d(C) {
  THREE.ColorManagement.legacyMode = false; // 색 값을 sRGB로 읽는다(안 그러면 주황·남색이 허옇게 뜬다)
  const cv = document.getElementById("g3c"), W = cv.width, H = cv.height;
  const R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
  R.setSize(W, H, false); R.outputEncoding = THREE.sRGBEncoding; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.localClippingEnabled = true;
  const scene = new THREE.Scene(), tan = Math.tan((28 * Math.PI) / 360), D = C.H / 2 / tan, cam = new THREE.PerspectiveCamera(28, W / H, 40, 40000);
  cam.setViewOffset(W, H, 0, (-C.dy * W) / C.W, W, H); // 보는 점이 내용 칸의 가운데에 오게 그림을 dy만큼 내린다
  const clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)], GAP = 1500, A = 0.12, B = 0.4, ready = []; // clip = 바닥 아래는 그리지 않는다(솟기 전의 카드). A·B = 컷 앞·뒤로 카메라가 나는 시간
  const INK = "#14152A", ACC = "#4F5BFF", POP = "#F25A38", GRAY = "#7B8099", LINE = "#E4E7F2", GREEN = "#22B573", F = (px) => "800 " + px + "px Paperlogy";
  const cl = (x) => Math.max(0, Math.min(1, x)), ramp = (t, a, d) => cl((t - a) / d), io = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2), out3 = (x) => 1 - Math.pow(1 - x, 3), back = (x) => 1 + 2.3 * Math.pow(x - 1, 3) + 1.3 * Math.pow(x - 1, 2);
  const press = (t, P) => Math.max(0, ...P.map((p) => (t < p[3] ? ramp(t, p[3] - 0.07, 0.07) : 1 - ramp(t, p[3], 0.22)))); // 누르는 순간 1, 앞뒤로 0
  const round = (w, h, r) => { const s = new THREE.Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s; };
  const texOf = (cvs) => { const t = new THREE.CanvasTexture(cvs); t.encoding = THREE.sRGBEncoding; t.anisotropy = 16; return t; };
  const sheet = (w, h) => { const cvs = document.createElement("canvas"), x = cvs.getContext("2d"); cvs.width = w * 2; cvs.height = h * 2; x.scale(2, 2); return [cvs, x]; }; // 그림 종이: 1단위 = 2px
  // 캔버스에 그리는 조각들(2D 판의 CSS와 같은 치수)
  const rr = (x, a, b, w, h, r, col) => { x.fillStyle = col; x.beginPath(); x.roundRect(a, b, Math.max(0, w), h, r); x.fill(); };
  const text = (x, s, a, b, px, col, align, max) => { x.font = F(px); const m = x.measureText(s).width, k = max && m > max ? max / m : 1; if (k < 1) x.font = F(Math.floor(px * k)); x.fillStyle = col; x.textAlign = align || "center"; x.textBaseline = "middle"; x.fillText(s, a, b); return m * k; };
  const ico = (x, ps, a, b, size, col, sw) => { x.save(); x.translate(a, b); x.scale(size / 24, size / 24); x.strokeStyle = col; x.lineWidth = sw; x.lineCap = x.lineJoin = "round"; for (const d of ps) x.stroke(new Path2D(d)); x.restore(); };
  const pill = (x, s, cx, cy, h, px, bg, fg, line) => { x.font = F(px); const w = x.measureText(s).width + h * 0.875; rr(x, cx - w / 2, cy - h / 2, w, h, h / 2, bg); if (line) { x.strokeStyle = line; x.lineWidth = 3; x.stroke(); } text(x, s, cx, cy + 2, px, fg); };
  const check = (x, r) => { x.strokeStyle = "#fff"; x.lineWidth = r * 0.23; x.lineCap = x.lineJoin = "round"; x.beginPath(); x.moveTo(r * 0.58, r * 1.04); x.lineTo(r * 0.88, r * 1.35); x.lineTo(r * 1.46, r * 0.69); x.stroke(); };
  // 카드: 두께가 있는 둥근 판 + 앞면(캔버스 그림, 조명을 받지 않아 색이 그대로다). 원점은 아랫변 가운데 — 바닥에 선다
  function card(w, h, r) {
    const g = new THREE.Group(), sh = sheet(w, h), tex = texOf(sh[0]);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(round(w, h, r), { depth: 22, bevelEnabled: true, bevelSize: 4, bevelThickness: 4, bevelSegments: 3, curveSegments: 16 }), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, clippingPlanes: clip }));
    body.position.set(0, h / 2, -26); body.castShadow = true;
    tex.repeat.set(1 / w, 1 / h); tex.offset.set(0.5, 0.5);
    const face = new THREE.Mesh(new THREE.ShapeGeometry(round(w, h, r), 16), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, clippingPlanes: clip }));
    face.position.set(0, h / 2, 0.5);
    g.add(body, face);
    return { g: g, x: sh[1], tex: tex, w: w, h: h, face: face };
  }
  // 톡 튀어나오는 동그라미(번호·체크): 얇은 원기둥 + 윗면 그림
  function disc(r, col, paint) {
    const g = new THREE.Group(), sh = sheet(2 * r, 2 * r);
    sh[1].fillStyle = col; sh[1].fillRect(0, 0, 2 * r, 2 * r); paint(sh[1], r);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 12, 48), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, clippingPlanes: clip }));
    rim.rotation.x = Math.PI / 2; rim.position.z = -6;
    const top = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ map: texOf(sh[0]), toneMapped: false, clippingPlanes: clip }));
    top.position.z = 0.5;
    g.add(rim, top);
    return g;
  }
  // 빈 자리: 점선 테두리만 있는 판(카드가 솟을 자리)
  function ghost(w, h, r) {
    const sh = sheet(w, h), x = sh[1];
    x.strokeStyle = "#B4BAD9"; x.lineWidth = 5; x.setLineDash([22, 16]); x.beginPath(); x.roundRect(3, 3, w - 6, h - 6, r); x.stroke();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texOf(sh[0]), transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(0, h / 2, -14);
    return m;
  }
  // 강조 네모: 주황 대롱이 왼쪽 위에서 시계 방향으로 그려진다(카드 앞에 떠 있다)
  function frame(w, h, r) {
    const pts = [], path = new THREE.CurvePath(), arc = (cx, cy, a0) => { for (let i = 0; i <= 8; i++) { const a = a0 - (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector3(cx + r * Math.cos(a), cy + r * Math.sin(a), 0)); } };
    arc(-w / 2 + r, h / 2 - r, Math.PI); arc(w / 2 - r, h / 2 - r, Math.PI / 2); arc(w / 2 - r, -h / 2 + r, 0); arc(-w / 2 + r, -h / 2 + r, -Math.PI / 2);
    pts.forEach((p, i) => path.add(new THREE.LineCurve3(p, pts[(i + 1) % pts.length])));
    return new THREE.Mesh(new THREE.TubeGeometry(path, 240, 6, 8, true), new THREE.MeshBasicMaterial({ color: POP, toneMapped: false }));
  }
  const rise = (cd, t, t0) => { const k = ramp(t, t0, 0.42); cd.g.visible = k > 0; cd.g.position.y = (cd.h + 40) * (back(k) - 1); cd.g.rotation.y = 0.5 * (1 - out3(k)); }; // 바닥에서 솟으며 살짝 돌아 선다(끝에 한 번 통 튄다)
  const pop = (m, t, t0) => { const k = ramp(t, t0, 0.22); m.visible = k > 0; m.scale.setScalar(Math.max(0.001, back(k))); m.rotation.z = -1.2 * (1 - out3(k)); };
  // 자리들. 저마다 { g 물체들, cy 볼 높이, taps [[x, y, z, 시각]…] 손가락이 누를 곳, paint(t) 그 시각의 모습 }을 돌려준다
  function tiles(c) {
    const g = new THREE.Group(), n = c.items.length, w = c.w, h = c.h, x0 = (k) => (k - (n - 1) / 2) * (w + 34), cs = [], gs = [];
    c.items.forEach((it, k) => {
      const cd = card(w, h, 44), gh = ghost(w, h, 44);
      cd.g.position.x = gh.position.x = x0(k);
      if (c.numbered) { const b = disc(32, POP, (x, r) => text(x, String(k + 1), r, r + 2, 34, "#fff")); b.position.set(-w / 2 + 18, h - 18, 10); cd.g.add(b); }
      g.add(cd.g, gh); cs.push(cd); gs.push(gh);
    });
    const one = c.box === "all" || c.box == null ? -1 : c.box, fr = c.box != null && frame(one < 0 ? n * w + 34 * (n - 1) + 28 : w + 28, h + 28, 58);
    if (fr) { fr.position.set(one < 0 ? 0 : x0(one), h / 2, 34); g.add(fr); }
    const taps = c.ts.map((t, k) => [x0(k) + 0.3 * w, 0.12 * h, 0, t]);
    if (c.tap2 != null) taps.push([x0(c.tap2) + 0.3 * w, 0.12 * h, 0, c.tb]);
    return { g: g, cy: h / 2, taps: taps, paint: (t) => {
      cs.forEach((cd, k) => {
        const it = c.items[k], x = cd.x, y = (h - (it.pill ? 293 : 211)) / 2;
        rise(cd, t, c.ts[k]); gs[k].material.opacity = 1 - ramp(t, c.ts[k], 0.25);
        if (!cd.g.visible) return;
        x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
        ico(x, it.icon, w / 2 - 70, y, 140, INK, 1.5); text(x, it.label, w / 2, y + 185, 46, INK, "center", w - 44);
        if (it.pill) { x.globalAlpha = ramp(t, c.ts[k] + 0.15, 0.15); pill(x, it.pill, w / 2, y + 263, 60, 40, ACC, "#fff"); x.globalAlpha = 1; }
        cd.tex.needsUpdate = true;
      });
      if (fr) { const k = ramp(t, c.tb, one < 0 ? 0.45 : 0.27); fr.visible = k > 0; fr.geometry.setDrawRange(0, Math.round(k * 240) * 48); }
    } };
  }
  function compare(c) {
    const g = new THREE.Group(), w = 458, h = 470, L = card(w, h, 44), Rc = card(w, h, 44), gh = ghost(w, h, 44), ck = disc(38, GREEN, check), top = (n) => 216 - 35 * n;
    L.g.position.x = -246; Rc.g.position.x = gh.position.x = 246; ck.position.set(w / 2 - 18, h - 18, 12); Rc.g.add(ck); g.add(L.g, Rc.g, gh);
    const lt = c.tl.map((t, j) => [-246, h - (top(c.L.n) + 70 * (j + 1) + 28), 0, t]), taps = lt.concat([[246, h * 0.42, 0, c.tr]]);
    const side = (cd, s, right, shown, fills) => {
      const x = cd.x;
      x.fillStyle = right ? "#fff" : "#F3F4FA"; x.fillRect(0, 0, w, h);
      pill(x, s.pill, w / 2, 68, 64, 34, right ? ACC : "#fff", right ? "#fff" : GRAY, right ? null : "#C3C8DC");
      for (let k = 0; k < s.n; k++) {
        const a = shown(k), y = top(s.n) + 70 * k, lx = s.icon ? 135 : 91;
        if (a <= 0) continue;
        x.globalAlpha = a; rr(x, 69, y, 320, 56, 28, right ? "#E3E6FF" : LINE);
        if (s.icon) ico(x, s.icon, 91, y + 13, 30, right ? ACC : GRAY, 2.2);
        rr(x, lx, y + 22, (367 - lx) * fills(k), 12, 6, right ? ACC : "#C3C8DC"); x.globalAlpha = 1;
      }
      text(x, s.big.split("*").join(""), w / 2, 382, 116, right ? ACC : GRAY, "center", 390);
      cd.tex.needsUpdate = true;
    };
    return { g: g, cy: h / 2, taps: taps, paint: (t) => {
      const k = io(ramp(t, c.tr, 0.3)); // 오른쪽이 솟으면 왼쪽은 뒤로 물러나며 어두워진다
      L.g.position.z = -220 * k - 14 * press(t, lt); L.face.material.color.setScalar(1 - 0.3 * k);
      side(L, c.L, false, (j) => (j ? ramp(t, c.tl[j - 1], 0.15) : 1), (j) => (j ? ramp(t, c.tl[j - 1] + 0.05, 0.15) : 1));
      rise(Rc, t, c.tr); gh.material.opacity = 1 - ramp(t, c.tr, 0.25);
      if (Rc.g.visible) side(Rc, c.R, true, () => 1, () => ramp(t, c.tr + 0.1, 0.3));
      pop(ck, t, c.tc);
    } };
  }
  function list(c) {
    const g = new THREE.Group(), n = c.items.length, w = 860, top = c.head ? 144 : 34, h = top + 103 * n + 22, cd = card(w, h, 44), cks = c.items.map(() => disc(27, GREEN, check));
    cks.forEach((m, k) => { m.position.set(789 - w / 2, h - (top + 103 * k + 53), 10); cd.g.add(m); });
    g.add(cd.g);
    const taps = c.ts.map((t, k) => [-110, h - (top + 103 * k + 53), 0, t]);
    return { g: g, cy: h / 2, taps: taps, paint: (t) => {
      const x = cd.x;
      x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
      if (c.head) { rr(x, 44, 34, 84, 84, 24, ACC); ico(x, c.head.icon, 61, 51, 50, "#fff", 1.8); text(x, c.head.text, 150, 79, 52, INK, "left"); }
      c.items.forEach((it, k) => {
        const y = top + 103 * k, m = y + 53, a = ramp(t, c.ts[k], 0.15);
        x.fillStyle = LINE; x.fillRect(44, y, w - 88, 3);
        x.globalAlpha = 1 - a; rr(x, 44, m - 26, 52, 52, 14, LINE); rr(x, 118, m - 11, 440, 22, 11, LINE); // 빈 줄(회색 뼈대)
        x.globalAlpha = a; ico(x, it.icon, 44, m - 26, 52, ACC, 1.8);
        const lx = 118 + text(x, it.text, 118, m + 2, 46, INK, "left") + 28;
        rr(x, lx, m - 8, (728 - lx) * ramp(t, c.ts[k] + 0.1, 0.3), 16, 8, LINE); x.globalAlpha = 1;
        pop(cks[k], t, c.tc[k]);
      });
      cd.tex.needsUpdate = true; cd.g.position.z = -16 * press(t, taps);
    } };
  }
  function shot(c) { // 실제 화면: 바닥 위에 뜬 기기. 누르기는 화면 안에 그려진다(shotCore)
    const s = 0.3, k = shotCore(c, (tan * 950) / C.H, (tan * 590) / C.H), g = new THREE.Group(), lift = (k.bh0 * s) / 2 + 30;
    k.dev.scale.setScalar(s); k.dev.position.y = lift; g.add(k.dev); ready.push(k.ready);
    return { g: g, cy: lift, taps: [], paint: (t) => { k.paint(t); k.dev.position.z = k.push(t) * s; }, pose: (t) => { const v = k.view(t); return { x: v.x * s, y: lift + v.y * s, d: v.d * s, yaw: v.yaw, pit: v.pit }; } };
  }
  // 손가락 공: 첫 자리 앞에 나타나 자리마다 옮겨 가서 누르고(공이 들어갔다 나오고 주황 고리가 퍼진다) 마지막에 사라진다
  const fin = new THREE.Mesh(new THREE.SphereGeometry(30, 40, 24), new THREE.MeshStandardMaterial({ color: 0x14152a, roughness: 0.3 }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.84, 1, 64), new THREE.MeshBasicMaterial({ color: POP, transparent: true, depthWrite: false, toneMapped: false }));
  let st = null;
  function finger(t) {
    const s = st.find((s) => s.taps.length && t >= s.taps[0][3] - 0.3 && t <= s.taps[s.taps.length - 1][3] + 0.6);
    fin.visible = ring.visible = false;
    if (!s) return;
    const P = s.taps, p = P[0].slice(0, 3);
    let hit = -1;
    P.forEach((q, i) => {
      if (i) { const d = Math.min(0.35, Math.max(0.1, q[3] - P[i - 1][3] - 0.2)), k = io(ramp(t, q[3] - d - 0.03, d)); for (let j = 0; j < 3; j++) p[j] += (q[j] - p[j]) * k; }
      if (t >= q[3]) hit = i;
    });
    const sc = ramp(t, P[0][3] - 0.3, 0.15) * (1 - ramp(t, P[P.length - 1][3] + 0.4, 0.2));
    fin.visible = sc > 0; fin.scale.setScalar(Math.max(0.001, sc)); fin.position.set(s.x + p[0], p[1], p[2] + 80 - 52 * press(t, P));
    if (hit >= 0) { const q = ramp(t, P[hit][3], 0.4), r = 30 * (0.6 + 2.4 * q); ring.visible = q < 1; ring.scale.set(r, r, 1); ring.material.opacity = 0.9 * (1 - q); ring.position.set(s.x + P[hit][0], P[hit][1], P[hit][2] + 4); }
  }
  function build() {
    st = C.st.map((c, i) => { const s = { tiles: tiles, compare: compare, list: list, shot: shot }[c.k](c); s.S = c.S; s.E = c.E; s.x = i * GAP; s.dir = i % 2 ? 1 : -1; s.g.position.x = s.x; scene.add(s.g); return s; });
    // 빛: 뒤 위에서 오는 따뜻한 주광(그림자가 카드 앞 바닥에 깔린다) + 앞에서 받쳐 주는 푸른 보조광. 바닥은 그림자만 받는 투명한 판이라 뒤의 배경색이 그대로 보인다
    const mid = ((st.length - 1) * GAP) / 2, half = mid + 1400, key = new THREE.DirectionalLight(0xfff1dc, 0.9), fill = new THREE.DirectionalLight(0xdfe4ff, 0.5), sc = key.shadow.camera;
    key.position.set(mid - 500, 2600, -1500); key.target.position.set(mid, 0, 0); fill.position.set(mid + 800, 900, 2600); fill.target.position.set(mid, 0, 0);
    key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.radius = 5; key.shadow.bias = -0.0003;
    sc.left = -half; sc.right = half; sc.top = half * 0.5 + 800; sc.bottom = -sc.top; sc.near = 300; sc.far = 8000;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * half + 3000, 7000), new THREE.ShadowMaterial({ color: 0x23286e, opacity: 0.2 }));
    floor.rotation.x = -Math.PI / 2; floor.position.x = mid; floor.receiveShadow = true;
    scene.add(new THREE.AmbientLight(0xffffff, 0.8), key, key.target, fill, fill.target, floor, fin, ring);
  }
  // 카메라: 자리마다 보는 점을 거리 d에서 옆으로 yaw도·위로 pit도 돌아가서 본다. 장면 동안 천천히 돌며 다가가고(멈춘 화면이 없다), 컷 앞뒤 A+B초 동안 다음 자리로 난다
  const base = (s, t) => { const u = cl((t - s.S) / (s.E - s.S)), p = s.pose ? s.pose(t) : { x: 0, y: s.cy, d: D * (1.07 - 0.07 * u), yaw: s.dir * (7 - 14 * u), pit: 9 + 2 * u }; p.x += s.x; return p; };
  function pose(t) {
    let i = 0;
    while (i < st.length - 1 && t >= st[i + 1].S - A) i++;
    const p = base(st[i], t);
    if (!i) p.d *= 1 + 0.3 * (1 - out3(ramp(t, st[0].S, 0.8))); // 첫 자리: 위 칸이 내려오는 동안 멀리서 다가온다
    else if (t < st[i].S + B) { const k = io(ramp(t, st[i].S - A, A + B)), q = base(st[i - 1], t); for (const j in p) p[j] = q[j] + (p[j] - q[j]) * k; p.d *= 1 + 0.1 * Math.sin(Math.PI * k); }
    return p;
  }
  let ok = false;
  function draw(t) {
    if (!ok || t < st[0].S - 0.2 || t > st[st.length - 1].E + 0.7) return;
    st.forEach((s) => { s.g.visible = t > s.S - 0.8 && t < s.E + 0.8; if (s.g.visible) s.paint(t); });
    finger(t);
    const p = pose(t), ya = (p.yaw * Math.PI) / 180, pi = (p.pit * Math.PI) / 180;
    cam.position.set(p.x + p.d * Math.sin(ya) * Math.cos(pi), p.y + p.d * Math.sin(pi), p.d * Math.cos(ya) * Math.cos(pi));
    cam.lookAt(p.x, p.y, 0);
    R.render(scene, cam);
  }
  window.__hf = window.__hf || {}; window.__hf.buildReady = window.__hf.buildReady || {};
  window.__hf.buildReady.world = document.fonts.load(F(40)).then(() => { build(); return Promise.all(ready); }).then(() => { ok = true; draw(st[0].S); draw(st[0].S); }); // 글꼴과 캡처가 다 온 뒤에 짓는다. 첫 프레임은 한 번 버린다
  window.addEventListener("hf-seek", (e) => draw(e.detail.time));
}
`;
// 선 그림 아이콘을 캔버스가 바로 그릴 수 있는 길(path d)들로 바꾼다(원·둥근 네모도 길로)
const ipath = (name) => (icon(name), [...ICONS[name].matchAll(/<(\w+) ([^>]*)\/>/g)].map(([, tag, a]) => {
  const g = (k) => +(a.match(new RegExp(`\\b${k}="([^"]*)"`))?.[1] ?? 0);
  if (tag === "path") return a.match(/d="([^"]*)"/)[1];
  if (tag === "circle") return `M${g("cx") - g("r")} ${g("cy")}a${g("r")} ${g("r")} 0 1 0 ${2 * g("r")} 0a${g("r")} ${g("r")} 0 1 0 ${-2 * g("r")} 0`;
  const x = g("x"), y = g("y"), w = g("width"), h = g("height"), r = g("rx");
  return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
}));

// 편 폴더의 그림(실제 화면 캡처)을 reel/assets/ep로 복사하고 크기와 가장자리 색을 잰다. px(x, y) = 그 자리의 색
function media(dir, src) {
  const from = path.join(dir, src), name = path.basename(src), to = path.join(REEL, "assets/ep", name);
  if (!fs.existsSync(from)) throw new Error(`그림이 없습니다: ${from}`);
  fs.mkdirSync(path.dirname(to), { recursive: true }), fs.copyFileSync(from, to);
  const [w, h, dur] = sh("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,duration", "-of", "csv=p=0", to]).trim().split(",").map(Number); // dur = 영상 길이(초), 그림이면 NaN
  const px = (x, y) => `rgb(${[...spawnSync("ffmpeg", ["-v", "error", "-i", to, "-vf", `crop=1:1:${x}:${y}`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout.subarray(0, 3)].join(",")})`;
  return { url: "assets/ep/" + name, w, h, dur, edge: px(4, 4), px };
}

// 위 칸(1080×1152)에 들어가는 화면 종류. 아래 칸(말하는 마스코트)은 build가 모든 편에 똑같이 깐다.
// (panel, id접두어, {S 장면 시작(컷), E 끝, T 영상 길이, P 한 박, M 음원,
//   on(낱말, 비율) → 그 낱말이 든 자막 줄이 뜨는 시각. 낱말이 없으면 비율(0~1) 위치의 자막 줄. 같은 줄에 여럿이면 반박씩 뒤로 민다})
// 실제 화면 장면(shot·screen)은 틀 없이 위 칸(1080×SPLIT)을 가득 채운다. 읽을 내용은 제목 딱지 아래 ~ 자막 위(FY0~FY1) 띠 가운데에 오게 맞춘다
const FY0 = 270, FY1 = CAP_Y - 24, FVH = FY1 - FY0, FVC = (FY0 + FY1) / 2;
const ftitle = (pn) => (pn.title ? `<div class="stt" data-layout-allow-overlap><span style="font-size:${fit(pn.title, 56, 760)}px">${pn.pill ? `<i>${esc(pn.pill)}</i>` : ""}${mark(pn.title)}</span></div>` : "");
const fwin = (p, im, inner) => `<div class="win full" style="background:${im.edge}" data-layout-allow-overflow><div class="pan" id="${p}-pan" data-layout-ignore><img src="${im.url}" width="${im.w}" height="${im.h}" alt="">${inner}</div><i class="ffade" style="background:linear-gradient(${im.edge} 78%, transparent)" data-layout-ignore></i></div>`; // 제목 딱지 뒤(위쪽 띠)는 화면 바탕색으로 덮어 딱지 둘레에 글자가 비치지 않게 한다
const dark = (rgb) => { const [r, g, b] = rgb.match(/\d+/g).map(Number); return r * 0.3 + g * 0.59 + b * 0.11 < 110; };
const PANELS = {
  // 캐릭터 단독(인트로·아웃트로): 위 칸 없이 방 안의 마스코트만 화면 가득. 무대를 키우고 줄이는 일은 build가 한다
  solo: () => ({ html: "", js: [] }),
  // 실제 화면(캡처 두 장): 입력창에 글자가 찍히고 → 보내기를 누르면 → 말풍선이 올라오고 → 답이 위에서부터 채워진다. 틀 없이 위 칸 가득, 화면이 입력창 → 대화로 옮겨 가고 마지막에 살짝 물러난다
  // src = 답이 다 나온 화면(입력창은 비어 있음), typed = 같은 화면에서 입력창에 글자만 친 것(보내기 전). 말풍선·답·친 글자는 typed에서 오려 쓴다. 좌표는 모두 그림 픽셀
  // input = 입력창, text = 친 글자, ask = 말풍선, answer = 답 [x, y, 너비, 높이(, 모서리 둥글기)], send = 보내기 단추 가운데 [x, y], thread = 대화가 쌓이는 띠 [위, 아래], prompt = 친 문장, on = 보내는 순간의 낱말
  shot(pn, p, { S, E, P, on, media, three }) {
    for (const k of ["src", "typed", "prompt", "input", "text", "send", "ask", "answer", "thread"]) if (!pn[k]) throw new Error(`장면 ${p.slice(1)}: 실제 화면(shot)에 "${k}"가 없습니다. 실제 화면은 입력 → 전송 → 답이 채워지는 과정을 보여 줘야 합니다 (STYLE.md 4장 "실제 화면 찍기").`);
    const im = media(pn.src), ty = media(pn.typed), W = 1080, Hw = SPLIT; // 틀 없이 위 칸 가득
    const [ix, iy, iw, ih] = pn.input, [tx, tyy, tw, th] = pn.text, [ax, ay] = pn.ask, [bx, by, bw, bh, br = 40] = pn.answer;
    const view = (x, y, w, h, fill) => { const s = Math.min((W * fill) / w, (FVH * fill) / h); return { s, v: `x:${r3(W / 2 - (x + w / 2) * s)},y:${r3(FVC - (y + h / 2) * s)},scale:${r3(s)}` }; };
    const s0 = W / im.w, all = { s: s0, v: `x:0,y:${r3(FY1 - (iy + ih) * s0)},scale:${r3(s0)}` }, inp = view(ix, iy, iw, ih, 0.97); // 처음 = 폭에 꽉 맞춰 아래쪽(빈 대화 + 입력창)
    // 대화 구간: 말풍선과 답이 가로로 다 들어가는 배율. 세로로 넘치면 답이 채워지는 동안 말풍선 쪽에서 답 끝까지 따라 내려가고, 다 들어가면 가운데에서 천천히 더 다가간다
    const ux = Math.min(ax, bx), uw = Math.max(ax + pn.ask[2], bx + bw) - ux, s = (W * 0.94) / uw, m = 24 / s, vh = FVH / s;
    const fits = by + bh - ay + 2 * m <= vh, mid = (ay + by + bh) / 2;
    const cam = (cy, k = s) => `x:${r3(W / 2 - (ux + uw / 2) * k)},y:${r3(FVC - cy * k)},scale:${r3(k)}`;
    const c0 = fits ? cam(mid) : cam(ay - m + vh / 2), c1 = fits ? cam(mid, s * 1.033) : cam(by + bh + m - vh / 2);
    const lead = 160; // 채워지는 답의 앞머리가 창 아래 끝에서 이만큼(그림 픽셀) 남았을 때부터 따라 내려간다 — 그 전에는 말풍선이 보이는 구도에 머문다
    // 시간표: 첫 박은 화면 전체 → 입력창으로 다가가 글자를 친다 → tS에 보내기를 누른다 → 대화로 올라가 답이 채워진다(tR부터 dR초) → 강조 네모 → 물러난다
    const t1 = r3(S + P), tS = Math.max(on(pn.on, 0.5), t1), out = E - ZOOM - 0.3, n = len(pn.prompt);
    const tT = Math.max(t1 + ZOOM / 2, tS - 0.12 - (n * P) / 4), dT = tS - 0.12 - tT, tR = tS + ZOOM + 0.15, dR = Math.min(1.4, out - 0.4 - tR);
    if (dT < 0.4) throw new Error(`장면 ${p.slice(1)}: 실제 화면에서 글자를 칠 시간이 ${Math.max(0, dT).toFixed(2)}초뿐입니다. on을 더 뒤 낱말로 옮기거나 그 앞 대사를 늘리세요.`);
    const tP = fits ? tS + ZOOM : Math.max(tS + ZOOM, tR + dR * Math.min(0.7, Math.max(0, (ay - m + vh - lead - by) / bh)));
    if (dR < 0.5) throw new Error(`장면 ${p.slice(1)}: 실제 화면에서 답이 채워질 시간이 ${Math.max(0, dR).toFixed(2)}초뿐입니다. on을 더 앞 낱말로 옮기거나 그 뒤 대사를 늘리세요.`);
    const cut = (id, [x, y, w, h], inner = "") => `<div class="cut" id="${id}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:url(${ty.url}) ${-x}px ${-y}px">${inner}</div>`; // typed 그림에서 그 자리만 오려 같은 자리에 얹는다
    const cum = [...pn.prompt].reduce((a, c) => [...a, a.at(-1) + wid(c)], [0]); // 글자마다 드러나는 폭(어림). 빈칸은 좁다
    if (pn.three || three) { // 시험판("three": true): 같은 과정·같은 시간표를 three.js 3D 기기의 화면에 그린다. 그림은 브라우저 쪽 shot3d가 hf-seek 시각만으로 그린다(손가락 점도 화면 안에 그린다)
      const cfg = { a: im.url, b: ty.url, w: im.w, h: im.h, edge: im.edge, bg: ty.px(tx + tw + 4, tyy + 2), S, E, Z: ZOOM, t1, tT, dT, tS, tR, dR, tP, out, cy: fits ? [mid, mid] : [ay - m + vh / 2, by + bh + m - vh / 2], near: fits ? 1 / 1.033 : 1, cum: cum.map((c) => c / cum.at(-1)), th: pn.thread, input: pn.input, text: pn.text, send: pn.send, ask: pn.ask, ans: [bx, by, bw, bh, br] };
      if (three) return { html: "", js: [], taps: [[pn.send, tS]], own: true, d3: cfg }; // 전체판(편에 "three": true): 기기는 world3d가 3D 공간 안에 세운다
      return {
        html: `${title(pn, p)}<div class="bd"><div class="ww"><div class="g3" style="height:${Hw}px" data-layout-allow-overflow><canvas id="${p}-gl" width="${W * 2}" height="${Hw * 2}" data-layout-ignore></canvas></div>${pn.pill ? `<span class="pill dk wl" data-layout-allow-overlap>${esc(pn.pill)}</span>` : ""}</div></div>`,
        js: [`shot3d("${p}",${JSON.stringify(cfg, (k, v) => (typeof v === "number" ? r3(v) : v))})`],
        taps: [[pn.send, tS]],
        own: true, // 누르기를 스스로 그린다 → build가 손가락 점을 따로 붙이지 않는다
      };
    }
    const go = (v, t) => `tl.to("#${p}-pan",{${v},duration:${ZOOM},ease:"power2.inOut"},${r3(t)})`;
    return {
      html:
        fwin(p, im, "" +
        `<div class="cut" style="left:0;top:${pn.thread[0]}px;width:${im.w}px;height:${pn.thread[1] - pn.thread[0]}px;background:${im.edge}"></div>` + // 대화 띠를 바탕색으로 덮어 '빈 대화'에서 시작한다
        cut(`${p}-ak`, pn.ask) + `<div class="cut dt" id="${p}-dt" style="left:${bx + 36}px;top:${by + 36}px"></div>` + cut(`${p}-an`, pn.answer) +
        cut(`${p}-ty`, pn.input, `<div class="cut tc" style="left:${tx - ix}px;top:${tyy - iy}px;width:${tw + 8}px;height:${th}px"><div class="cut" id="${p}-tc" style="left:0;top:0;width:${tw + 8}px;height:${th}px;background:${ty.px(tx + tw + 4, tyy + 2)};border-left:5px solid #fff"></div></div>`) + // 친 글자를 가린 덮개(왼쪽 테두리 = 깜빡이는 막대)가 글자마다 오른쪽으로 물러난다
        `${box(`${p}-hb`, bx, by, bw, bh, 1 / s, Math.min(br + 14 / s, (bh + 28 / s) / 2))}${finger(`${p}-tp`, 1 / inp.s, dark(im.edge) ? " lt" : "")}`) + ftitle(pn),
      js: [
        `tl.set("#${p}-pan",{${all.v},transformOrigin:"0 0"},0)`,
        `tl.set("#${p}-ty",{opacity:0},0)`,
        go(inp.v, t1),
        `tl.to("#${p}-pan",{${view(ix, iy, iw, ih, 0.93).v},duration:${r3(tS - t1 - ZOOM)},ease:"none"},${r3(t1 + ZOOM)})`, // 글자를 치는 동안 천천히 더 다가간다
        `tl.set("#${p}-ty",{opacity:1},${r3(tT)})`,
        ...cum.slice(1).map((c, k) => `tl.set("#${p}-tc",{x:${r3((c / cum.at(-1)) * tw)}},${r3(tT + ((k + 1) * dT) / n)})`),
        `tl.set("#${p}-ty",{opacity:0},${r3(tS + 0.08)})`, // 보내면 입력창이 비워진다
        go(c0, tS),
        `tl.fromTo("#${p}-ak",{opacity:0,y:${r3(40 / s)}},{opacity:1,y:0,duration:.2,ease:"power2.out"},${r3(tS + 0.12)})`, // 말풍선이 아래에서 올라온다
        `tl.fromTo("#${p}-dt",{opacity:0},{opacity:1,duration:.1,ease:"none"},${r3(tS + 0.3)})`, // 답을 기다리는 점
        `tl.to("#${p}-dt",{scale:1.5,duration:${r3((tR - tS - 0.3) / 2)},ease:"sine.inOut",yoyo:true,repeat:1},${r3(tS + 0.3)})`,
        `tl.set("#${p}-dt",{opacity:0},${r3(tR)})`,
        `tl.fromTo("#${p}-an",{clipPath:"inset(0% 0% 100% 0%)"},{clipPath:"inset(0% 0% 0% 0%)",duration:${r3(dR)},ease:"none"},${r3(tR)})`, // 답이 위에서부터 끊김 없이 채워진다 (토막으로 끊으면 글자 줄이 반쯤 잘린 채 멈춰 보인다)
        `tl.to("#${p}-pan",{${c1},duration:${r3(tR + dR - tP)},ease:"${fits ? "none" : "power1.inOut"}"},${r3(tP)})`, // 답을 따라 내려간다(다 들어가면 천천히 더 다가간다)
        draw(`#${p}-hb`, tR + dR, 0.27),
        `tl.set("#${p}-hb",{opacity:0},${r3(out)})`, // 네모는 사라질 때 0프레임(레퍼런스 실측)
        go(cam(mid, s * 0.9), out), // 끝에 살짝 물러나 답 전체의 가운데를 보여 준다(폭은 거의 꽉 찬 채)
      ],
      taps: [[pn.send, tS]],
    };
  },
  // 실제 화면 설명(캡처 한 장): 위 칸 가득 깔린 실제 화면 위에서, 단계(steps)마다 그 낱말(on)이 나오는 순간 마우스가 그 자리를 누르고 → 화면이 그곳으로 다가가고 → 강조 네모가 그려지고 → 이름표(label)가 뜬다. 앞 단계의 네모·이름표는 다음 단계로 옮겨 갈 때 사라진다
  // src = 그림, steps = [{ on, box: [x, y, 너비, 높이](그림 픽셀), label(선택, 10자 안쪽) }] 1~4개
  screen(pn, p, { S, E, on, media }) {
    if (!pn.src || !pn.steps?.length) throw new Error(`장면 ${p.slice(1)}: 실제 화면 설명(screen)에는 "src"와 "steps"(1~4개)가 있어야 합니다 (STYLE.md 4장).`);
    const im = media(pn.src), W = 1080, s0 = W / im.w, n = pn.steps.length;
    const cv = ([x, y, w, h], z = 1) => { const k = Math.min((W * 0.92) / w, (FVH * 0.78) / h, s0 * 1.6) * z; return { k, v: `x:${r3(W / 2 - (x + w / 2) * k)},y:${r3(FVC - (y + h / 2) * k)},scale:${r3(k)}` }; };
    const ts = pn.steps.map((st, j) => on(st.on, (j + 0.5) / n)), vs = pn.steps.map((st) => cv(st.box));
    for (const [j, t] of ts.entries()) if (t - ZOOM < (j ? ts[j - 1] + 0.3 : S + 0.15)) throw new Error(`장면 ${p.slice(1)}: 화면 설명 ${j + 1}번째 단계(on "${pn.steps[j].on}")가 앞 단계와 너무 붙어 있습니다. 대사를 늘리거나 on을 뒤 낱말로 옮기세요.`);
    const [fx, fy, fw, fh] = pn.steps[0].box, start = `x:0,y:${r3(FVC - (fy + fh / 2) * s0)},scale:${r3(s0)}`;
    const go = (v, t, d = ZOOM) => `tl.to("#${p}-pan",{${v},duration:${r3(d)},ease:"power2.inOut"},${r3(t)})`;
    return {
      html: fwin(p, im, pn.steps.map((st, j) => { const [x, y, w, h] = st.box, k = 1 / vs[j].k; return box(`${p}-b${j}`, x, y, w, h, k, 30 * k) + (st.label ? `<span class="pill ac slb" id="${p}-l${j}" style="left:${r3(x)}px;top:${r3(y - 108 * k)}px;height:${r3(76 * k)}px;padding:0 ${r3(30 * k)}px;font-size:${r3(44 * k)}px;border-radius:${r3(38 * k)}px">${esc(st.label)}</span>` : ""); }).join("") + finger(`${p}-tp`, 1 / vs[0].k, dark(im.edge) ? " lt" : "")) + ftitle(pn),
      js: [
        `tl.set("#${p}-pan",{${start},transformOrigin:"0 0"},0)`,
        `tl.to("#${p}-pan",{scale:${r3(s0 * 1.03)},duration:${r3(ts[0] - ZOOM - S)},ease:"none"},${r3(S)})`, // 첫 단계 전에도 천천히 다가간다
        ...pn.steps.flatMap((st, j) => [
          j && `tl.to(["#${p}-b${j - 1}","#${p}-l${j - 1}"],{opacity:0,duration:.12,ease:"none"},${r3(ts[j] - ZOOM)})`,
          go(vs[j].v, ts[j] - ZOOM),
          draw(`#${p}-b${j}`, ts[j], 0.27),
          st.label && pop(`#${p}-l${j}`, ts[j] + 0.12),
          `tl.to("#${p}-pan",{scale:${r3(vs[j].k * 1.04)},duration:${r3((j < n - 1 ? ts[j + 1] - ZOOM : E) - ts[j] - 0.02)},ease:"none"},${r3(ts[j] + 0.01)})`, // 다음 단계까지 계속 천천히 다가간다(멈춘 화면이 없게)
        ]),
      ],
      taps: pn.steps.map((st, j) => [[st.box[0] + st.box[2] * 0.82, st.box[1] + st.box[3] * 0.6], ts[j]]),
    };
  },
  // 표지 카드: 딱지 + 큰 글 + 작은 글 + 도장. 큰 글은 첫 프레임부터 보인다(훅)
  hero(pn, p, { S, on }) {
    const num = pn.count && pn.big.match(/^\d+/)?.[0], tc = num && (pn.countOn ? on(pn.countOn) : S + 0.15); // count: 큰 글 앞 숫자가 countOn 줄에서 0부터 올라간다(클로더 13편 공통 장치 — 숫자 카운트업이 증거)
    const tsub = pn.sub && on(pn.subOn, 0.4), tst = pn.stamp && on(pn.stampOn, 0.8);
    return {
      html: `<div class="bd"><div class="card hc">${pn.pill ? `<span class="pill dk">${esc(pn.pill)}</span>` : ""}<div class="hbig" style="font-size:${fit(pn.big, 176, 740)}px">${num ? `<span id="${p}-n">${num}</span>${mark(pn.big.slice(num.length))}` : mark(pn.big)}</div>${pn.sub ? `<div class="hsub" id="${p}-sub">${mark(pn.sub)}</div>` : ""}${pn.stamp ? `<div class="stw" data-layout-allow-overlap><div class="stamp" id="${p}-st">${esc(pn.stamp)}</div></div>` : ""}</div></div>`,
      js: [num && `tl.fromTo("#${p}-n",{textContent:0},{textContent:${num},duration:.7,ease:"power2.out",snap:{textContent:1}},${r3(tc)})`, pn.sub && show(`#${p}-sub`, tsub), pn.stamp && pop(`#${p}-st`, tst)],
      taps: [pn.stamp ? [`#${p}-st`, tst] : pn.sub && [`#${p}-sub`, tsub]], // 누르면 도장이 찍힌다
    };
  },
  // 타일 줄(2~4개): 선 그림 + 이름(+ 값 딱지). 빈 자리를 미리 보여 주지 않고, 말하는 순서대로 마우스가 누르는 순간 하나씩 나타난다. box: "all" = 전체에 강조 네모, 숫자 = 그 번째 타일에만. title2 = 네모와 함께 바뀌는 제목
  tiles(pn, p, { on }) {
    const n = pn.items.length, w = Math.min(320, Math.floor((950 - 34 * (n - 1)) / n)), h = pn.items.some((x) => x.pill) ? 440 : 380, W = n * w + 34 * (n - 1);
    const ts = pn.items.map((it, k) => on(it.on, k / n)), one = Number.isInteger(pn.box) ? pn.box - 1 : -1;
    const tb = pn.box || pn.title2 ? (one >= 0 && pn.boxOn == null ? ts[one] : on(pn.boxOn, 0.85)) : 0;
    return {
      html: `${title(pn, p)}<div class="bd"><div class="tiles" style="width:${W}px;height:${h}px">${pn.items.map((it, k) => `<div class="tile card" id="${p}-i${k}" style="width:${w}px">${pn.numbered ? `<span class="no">${k + 1}</span>` : ""}${icon(it.icon)}<span style="font-size:${fit(it.label, 46, w - 44)}px">${esc(it.label)}</span>${it.pill ? `<span class="pill ac" id="${p}-p${k}">${esc(it.pill)}</span>` : ""}</div>`).join("")}${pn.box ? (one >= 0 ? box(`${p}-hb`, one * (w + 34), 0, w, h) : box(`${p}-hb`, 0, 0, W, h)) : ""}</div></div>`,
      js: [...pn.items.flatMap((it, k) => [flip(`#${p}-i${k}`, ts[k]), it.pill && pop(`#${p}-p${k}`, ts[k] + 0.2)]), pn.box && draw(`#${p}-hb`, tb, one >= 0 ? 0.27 : 0.45), ...(pn.title2 ? retitle(p, tb) : [])],
      taps: [...ts.map((t, k) => [`#${p}-i${k}`, t, 0.8, 0.88]), tb > ts.at(-1) + 0.3 && [`#${p}-i${one >= 0 ? one : n - 1}`, tb, 0.8, 0.88]],
      d3: { w, h, items: pn.items.map((it) => ({ icon: ipath(it.icon), label: it.label, pill: it.pill })), numbered: !!pn.numbered, ts, box: pn.box ? (one >= 0 ? one : "all") : null, tb, tap2: tb > ts.at(-1) + 0.3 ? (one >= 0 ? one : n - 1) : null }, // 타일마다 한 번(그림·이름을 가리지 않게 오른쪽 아래), 강조 네모·제목이 바뀔 때 한 번 더
    };
  },
  // 좌우 비교: 왼쪽(예전, 회색)은 손가락이 누를 때마다 말풍선이 반박마다 쌓이고, 오른쪽(지금, 강조색) 카드는 마우스가 누르는 순간 나타나며 왼쪽이 흐려진다. 한 박 뒤 체크
  compare(pn, p, { S, E, P, on }) {
    const L = pn.left, R = pn.right, nL = L.n ?? 3, tr = on(R.on, 0.6), tl_ = Array.from({ length: nL - 1 }, (_, k) => Math.min(S + ((k + 1) * P) / 2, tr - 0.05));
    const side = (x, n, s) => `<span class="pill ${s === "r" ? "ac" : "ol"}">${esc(x.pill)}</span><div class="bubs">${Array.from({ length: n }, (_, k) => `<div class="bub" id="${p}-${s}${k}">${x.icon ? icon(x.icon) : ""}<i></i></div>`).join("")}</div><div class="cbig" style="font-size:${fit(x.big, 116, 390)}px">${mark(x.big)}</div>`;
    return {
      html: `${title(pn, p)}<div class="bd"><div class="cmp"><div class="cc card" id="${p}-l">${side(L, nL, "l")}</div><div class="cc card r" id="${p}-rc"><div class="cin" id="${p}-r">${side(R, R.n ?? 1, "r")}</div><span class="ckb" id="${p}-ck">${CHECK}</span></div></div></div>`,
      js: [...tl_.flatMap((t, k) => [slide(`#${p}-l${k + 1}`, t, -50), fill(`#${p}-l${k + 1} i`, t + 0.05, 0.15)]), dim(`#${p}-l`, tr), grow(`#${p}-rc`, tr), fill(`#${p}-r .bub i`, tr + 0.1, 0.3), pop(`#${p}-ck`, Math.min(tr + P, E - 0.3))],
      taps: [...tl_.map((t, k) => [`#${p}-l${k + 1}`, t]), [`#${p}-r`, tr]],
      d3: { L: { pill: L.pill, big: L.big, n: nL, icon: L.icon && ipath(L.icon) }, R: { pill: R.pill, big: R.big, n: R.n ?? 1, icon: R.icon && ipath(R.icon) }, tl: tl_, tr, tc: Math.min(tr + P, E - 0.3) },
    };
  },
  // 카드 + 목록: 머리줄(아이콘 + 이름) 아래에 말하는 순서대로 마우스가 누르면 줄이 뜨고 → 줄이 채워지고 → 한 박 뒤 체크가 붙는다
  list(pn, p, { E, P, on }) {
    const ts = pn.items.map((it, k) => on(it.on, k / pn.items.length));
    return {
      html: `${title(pn, p)}<div class="bd"><div class="card lc">${pn.head ? `<div class="lh"><span class="lhi">${icon(pn.head.icon)}</span><span>${esc(pn.head.text)}</span></div>` : ""}${pn.items.map((it, k) => `<div class="lw"><div class="lr" id="${p}-r${k}">${icon(it.icon)}<span>${esc(it.text)}</span><i></i><span class="ck" id="${p}-c${k}">${CHECK}</span></div></div>`).join("")}</div></div>`,
      js: ts.flatMap((t, k) => [slide(`#${p}-r${k}`, t), fill(`#${p}-r${k} > i`, t + 0.1, 0.3), pop(`#${p}-c${k}`, Math.min(t + P, E - 0.3))]),
      taps: ts.map((t, k) => [`#${p}-r${k}`, t]),
      d3: { head: pn.head && { icon: ipath(pn.head.icon), text: pn.head.text }, items: pn.items.map((it) => ({ icon: ipath(it.icon), text: it.text })), ts, tc: ts.map((t) => Math.min(t + P, E - 0.3)) },
    };
  },
  // 대화 카드: 보내기 단추를 누르면 내 한마디(검은 말풍선) → 답(딱지 + 써 내려가는 줄 + 체크). 답 내용은 글자 대신 줄로만 그린다
  chat(pn, p, { E, P, on }) {
    const R = pn.reply, n = R.lines ?? 3, tu = on(pn.userOn, 0.2), tr = on(R.on, 0.6);
    return {
      html: `${title(pn, p)}<div class="bd"><div class="card chc"><div class="cu" id="${p}-u">${esc(pn.user)}</div><div class="cr" id="${p}-r"><span class="pill ac">${R.icon ? icon(R.icon) : ""}${esc(R.label)}</span>${Array.from({ length: n }, (_, k) => `<i id="${p}-s${k}" style="width:${[100, 88, 62, 80][k % 4]}%"></i>`).join("")}<span class="ckb" id="${p}-ck">${CHECK}</span></div><div class="cinp"><b></b></div></div></div>`,
      js: [show(`#${p}-u`, tu), show(`#${p}-r`, tr), ...Array.from({ length: n }, (_, k) => fill(`#${p}-s${k}`, tr + 0.1 + k * 0.12)), pop(`#${p}-ck`, Math.min(tr + P, E - 0.3))],
      taps: [[`#${p} .cinp b`, tu]],
    };
  },
  // 댓글 유도: 댓글 칸에 키워드가 반의반박마다 한 글자씩 찍히고 → 화살표 → DM 카드. 곡의 마지막 타격이 읽을 시간(1.5초)을 남겨 주면 DM 카드를 거기에 맞춘다
  cta(pn, p, { P, M, on }) {
    const step = P / 4, tk = on(pn.on ?? pn.keyword, 0.3), tp = M.q(tk + len(pn.keyword) * step, 2, "ceil");
    const td = Math.max(on(pn.giftOn, 0.9), M.q(tp + P / 4, 2, "ceil"));
    return {
      html: `${title({ title: pn.title ?? `댓글에 *${pn.keyword}* 남기면` }, p)}<div class="bd"><div class="ctw"><div class="cm card"><span class="av">${icon("user")}</span><span class="tx">${typed(pn.keyword)}</span><span class="pill ac" id="${p}-post">게시</span></div><svg class="arw" id="${p}-ar" viewBox="0 0 40 84"><path d="M20 4v70M6 58l14 16 14-16"/></svg><div class="dm" id="${p}-dm"><span class="avb" data-layout-allow-overflow><img src="assets/mascot/talk.png" alt=""></span><span style="font-size:${fit(pn.gift, 46, 520)}px">${esc(pn.gift)}<small>DM으로 보내드려요</small></span>${icon("mail")}</div></div></div>`,
      js: [
        `tl.to("#${p} .tx i",{opacity:1,duration:.001,stagger:${r3(step)}},${r3(tk)})`,
        `tl.fromTo("#${p}-post",{scale:1.25},{scale:1,duration:.2,ease:"power2.out",immediateRender:false},${r3(tp)})`,
        `tl.fromTo("#${p}-ar",{opacity:0,scaleY:0,transformOrigin:"50% 0"},{opacity:1,scaleY:1,duration:.2,ease:"none"},${r3(td - 0.2)})`, // 화살표가 다 그려지는 순간 카드가 뜬다
        show(`#${p}-dm`, td),
      ],
      taps: [[`#${p}-post`, tp]],
    };
  },
};

// 6:4 장면마다 겉모습(바탕·카드)과 들어오는 방식을 돌려 쓴다 — 장면끼리 똑같아 보이지 않게. panel.look으로 하나만 바꿀 수 있다
const REAL = new Set(["shot", "screen"]); // 실제 화면 장면: 화면 안 카메라가 늘 움직이므로 바깥 카메라·톡 튀는 채움을 쓰지 않는다
const LOOKS = ["pastel", "bold", "paper", "dark"]; // 파스텔 + 흰 카드 / 파란 바탕 + 점무늬 / 모눈종이 + 굵은 테두리 카드 / 어두운 바탕 + 빛
const TRANS = { fade: XFADE, push: 0.3, zoom: 0.25 }; // 앞 6:4 장면에서 넘어오는 방식과 시간: 겹쳐 밝아짐 / 옆으로 밀어냄 / 커졌다 자리 잡음
const DRIFT = [["scale:1", "scale:1.05"], ["x:-22,scale:1.03", "x:22,scale:1.03"], ["scale:1.06", "scale:1"], ["rotation:-1.2,scale:1.03", "rotation:1.2,scale:1.03"]]; // 장면 내내 천천히 움직이는 카메라: 다가감 / 옆으로 흐름 / 물러남 / 기울어짐
function styleOf(scenes) {
  let k = -1;
  return scenes.map((sc, i) => {
    if (sc.panel?.type === "solo") return null;
    k++;
    const lk = sc.panel.look ?? LOOKS[k % LOOKS.length];
    if (!LOOKS.includes(lk)) throw new Error(`장면 ${i}: look은 ${LOOKS.join(", ")} 중 하나여야 합니다 (받은 값: ${lk})`);
    const tr = i && scenes[i - 1].panel?.type !== "solo" ? Object.keys(TRANS)[k % 3] : "drop"; // drop = 단독 장면 뒤에 위에서 내려옴
    return { lk, cls: lk === "pastel" ? `lk-pastel hue${(Math.floor(k / LOOKS.length) + 1) % 3}` : `lk-${lk}`, tr, drift: DRIFT[k % DRIFT.length] };
  });
}

// 음악 깔기: 쓸 구간만 자르고, 음성이 나오는 동안은 자동으로 줄인다(사이드체인). 곡 중간에서 끝나면 마지막 한 박 동안 페이드아웃
// vo가 비어 있으면(목소리 없는 틀 — news) 음악만 level 크기로 깐다
function bed(M, T, vo, level = BED_LUFS) {
  const out = path.join(REEL, "assets/music/bgm.wav"), fade = T < M.full - 0.05 ? M.P : 0.05;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const m = `[0:a]atrim=${M.st}:${r3(M.st + T)},asetpts=PTS-STARTPTS,volume=${(10 ** ((level - M.lufs) / 20)).toFixed(3)},afade=t=in:d=0.03,afade=t=out:st=${r3(T - fade)}:d=${r3(fade)}`;
  const fc = vo.length ? [
    ...vo.map((x, k) => `[${k + 1}:a]adelay=${Math.round(x.t0 * 1000)}:all=1[v${k}]`),
    `${vo.map((_, k) => `[v${k}]`).join("")}amix=inputs=${vo.length}:normalize=0,apad[vo]`,
    `${m}[m]`,
    `[m][vo]sidechaincompress=${DUCK}[out]`,
  ].join(";") : `${m},alimiter=limit=0.89:level=disabled[out]`;
  sh("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", path.join(ROOT, M.file), ...vo.flatMap((x) => ["-i", x.file]), "-filter_complex", fc, "-map", "[out]", "-t", String(T), "-ar", "48000", "-ac", "2", out]);
}

// 그림이 STILL초 넘게 멈춰 있지 않게 '톡' 튈 시각들. busy = 그림이 움직이는 구간 [시작, 끝]들, from~to = 장면에서 그림이 보이는 구간,
// caps = 자막이 바뀌는 시각(가까우면 거기에 맞춘다 — 말과 같이 튀어야 이유가 있어 보인다), q = 가장 가까운 박
function pulses(busy, from, to, caps, q) {
  const out = [];
  let t = from;
  for (const [a, b] of [...busy.sort((x, y) => x[0] - y[0]), [to, to]]) {
    while (a - t > STILL) {
      const want = t + (a - t) / Math.ceil((a - t) / STILL); // 빈 구간을 같은 길이 토막으로
      const at = Math.min(Math.max(caps.find((c) => Math.abs(c - want) <= 0.25) ?? q(want), t + 0.3), a - 0.4);
      out.push(r3(at)), (t = at + PULSE);
    }
    t = Math.max(t, b);
  }
  return out;
}
const span = (l) => { const t = +l.match(/,([\d.]+)\)$/)?.[1], d = +(l.match(/duration:([\d.]+)/)?.[1] ?? 0); return [t, t + d]; }; // 만들어 둔 tl.…(…,시각) 문장에서 움직이는 구간을 읽는다

// 화면 스타일과 마우스 움직임(taps): build와 대화 무대(duo.mjs)가 같이 쓴다
const CSS = `@font-face{font-family:"Paperlogy";src:url("assets/fonts/Paperlogy-8ExtraBold.ttf");font-weight:800}
:root{--ink:#14152A;--accent:#4F5BFF;--pop:#F25A38;--sun:#FFC83D;--gray:#7B8099;--line:#E4E7F2}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:#0F1024}
#root{position:relative;width:1080px;height:1920px;font-family:"Paperlogy",sans-serif;font-weight:800;color:var(--ink)}
.scene,#stage,.cap{position:absolute;inset:0}
#cam,#zm{position:absolute;left:0;top:0;width:1080px;height:1920px}
.room{position:absolute;max-width:none}
.tk-bob,.tk{position:absolute}
.tk{inset:0}
.tk img{position:absolute;inset:0;width:100%;height:100%}
.tk .mo{opacity:0}
.top{position:absolute;left:0;top:0;width:1080px;height:${SPLIT}px;overflow:hidden;border-radius:0 0 48px 48px}
.bg{position:absolute;left:-60px;top:0;width:1200px;height:${SPLIT}px}
.hue0 .bg{background:radial-gradient(620px 520px at 18% 22%,#C5CBFF,rgba(197,203,255,0) 70%),radial-gradient(640px 560px at 86% 78%,#DCD3FF,rgba(220,211,255,0) 70%),#EEF0FF}
.hue1 .bg{background:radial-gradient(620px 520px at 84% 20%,#FFD3C2,rgba(255,211,194,0) 70%),radial-gradient(640px 560px at 12% 80%,#FFE7B8,rgba(255,231,184,0) 70%),#FFF5EF}
.hue2 .bg{background:radial-gradient(620px 520px at 16% 24%,#BFEBD8,rgba(191,235,216,0) 70%),radial-gradient(640px 560px at 88% 78%,#CFE4FF,rgba(207,228,255,0) 70%),#EFFAF5}
.lk-bold .bg{background:radial-gradient(circle,rgba(255,255,255,.16) 3px,transparent 3.5px) 0 0/54px 54px,radial-gradient(700px 600px at 80% 15%,#7A84FF,rgba(122,132,255,0) 70%),#4F5BFF}
.lk-dark .bg{background:linear-gradient(rgba(255,255,255,.05) 2px,transparent 2px) 0 0/72px 72px,linear-gradient(90deg,rgba(255,255,255,.05) 2px,transparent 2px) 0 0/72px 72px,radial-gradient(640px 520px at 50% 58%,#2C3290,rgba(44,50,144,0) 72%),#14152A}
.lk-paper .bg{background:linear-gradient(#E9E5D8 2px,transparent 2px) 0 0/60px 60px,linear-gradient(90deg,#E9E5D8 2px,transparent 2px) 0 0/60px 60px,#FBF9F2}
.lk-bold .tt,.lk-dark .tt{color:#fff}
.lk-bold .tt b{color:var(--sun)}
.lk-dark .tt b{color:#9DA5FF}
.lk-bold .card{box-shadow:0 28px 60px rgba(14,18,90,.32)}
.lk-dark .card{box-shadow:0 28px 70px rgba(0,0,0,.45)}
.lk-paper .card{border:5px solid var(--ink);box-shadow:12px 12px 0 var(--ink)}
.lk-bold .cc:not(.r){background:rgba(255,255,255,.75)}
.lk-dark .cc:not(.r){background:rgba(255,255,255,.7)}
.lk-paper .cc:not(.r){border:5px dashed #BDB8A6;box-shadow:none;background:rgba(255,255,255,.5)}
.lk-bold .slot,.lk-dark .slot{border-color:rgba(255,255,255,.45)}
.lk-paper .slot{border-color:#BDB8A6}
.mon{padding:16px;border-radius:28px;background:linear-gradient(160deg,#34364A,#15161F);box-shadow:inset 0 0 0 2px rgba(255,255,255,.1),0 30px 70px rgba(20,22,60,.3)}
.mon .win{border-radius:8px;box-shadow:none}
.neck,.foot{display:block;margin:0 auto}
.neck{width:130px;height:54px;background:linear-gradient(90deg,#8E92A3,#E1E3EB 50%,#8E92A3);clip-path:polygon(20% 0,80% 0,94% 100%,6% 100%)}
.foot{width:330px;height:14px;border-radius:10px 10px 5px 5px;background:linear-gradient(#ECEEF4,#9EA2B3)}
.lk-dark .mon{box-shadow:inset 0 0 0 2px rgba(255,255,255,.14),0 0 140px rgba(110,120,255,.4)}
.pn{position:absolute;left:65px;top:300px;width:950px;height:700px;display:flex;flex-direction:column;align-items:center}
.tt{position:relative;width:950px;height:84px;margin-bottom:26px;flex:none}
.tt span{position:absolute;left:0;right:0;top:0;line-height:84px;text-align:center;white-space:nowrap;letter-spacing:-.02em}
.tt b,.hbig b{color:var(--accent)}
.bd{flex:1;width:100%;display:flex;align-items:center;justify-content:center}
.card{background:#fff;border-radius:48px;box-shadow:0 24px 60px rgba(40,45,110,.13)}
.pill{display:inline-flex;align-items:center;gap:10px;height:64px;padding:0 28px;border-radius:999px;font-size:34px;white-space:nowrap;flex:none}
.pill.dk{background:var(--ink);color:#fff}
.pill.ac{background:var(--accent);color:#fff}
.pill.ol{background:#fff;border:3px solid #C3C8DC;color:var(--gray)}
.ic{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.pill .ic{width:34px;height:34px;stroke-width:2.2}
.ck,.ckb{display:flex;flex:none}
.ck svg,.ckb svg{width:100%;height:100%}
.ckb{position:absolute;right:-20px;top:-20px;width:76px;height:76px}
.hc{position:relative;width:860px;padding:54px 60px 58px;display:flex;flex-direction:column;align-items:flex-start}
.hbig{margin-top:26px;line-height:1.08;letter-spacing:-.03em;white-space:nowrap}
.hsub{margin-top:14px;font-size:54px;line-height:1.2;color:var(--gray);white-space:nowrap}
.hsub b{color:var(--ink)}
.stw{position:absolute;right:46px;bottom:42px;transform:rotate(-9deg)}
.stamp{font-size:60px;line-height:1;color:var(--pop);border:8px solid var(--pop);border-radius:22px;padding:14px 26px 12px;background:rgba(255,255,255,.86)}
.tiles{position:relative;display:flex;gap:34px}
.slot{position:absolute;top:0;bottom:0;border:5px dashed #B4BAD9;border-radius:48px}
.tp{position:absolute;left:0;top:0;z-index:9;border-radius:50%;border-style:solid;border-color:var(--pop);opacity:0}
.tp.lt{border-color:#fff}
.cur{position:absolute;left:0;top:0;z-index:10;opacity:0}
.cur svg{display:block;width:100%;height:100%;overflow:visible}
.tile{position:relative;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;white-space:nowrap}
.tile .ic{width:140px;height:140px;stroke-width:1.5}
.tile .pill{height:60px;font-size:40px;margin-top:6px}
.no{position:absolute;left:-14px;top:-14px;width:64px;height:64px;border-radius:50%;background:var(--pop);color:#fff;font-size:34px;display:flex;align-items:center;justify-content:center}
.hb{position:absolute;overflow:visible}
.hb rect{fill:none;stroke:var(--pop);stroke-width:7;stroke-linecap:round;stroke-dasharray:1000;stroke-dashoffset:1000}
.cmp{display:flex;gap:34px}
.cc{position:relative;width:458px;height:470px;padding:36px 30px 30px}
.cc,.cin{display:flex;flex-direction:column;align-items:center;justify-content:space-between}
.cin{width:100%;height:100%}
.cc:not(.r){background:rgba(255,255,255,.6);box-shadow:none}
.bubs{display:flex;flex-direction:column;gap:14px}
.bub{display:flex;align-items:center;gap:14px;width:320px;height:56px;padding:0 22px;border-radius:28px;background:var(--line);color:var(--gray)}
.bub .ic{width:30px;height:30px;stroke-width:2.2}
.bub i{flex:1;height:12px;border-radius:6px;background:#C3C8DC}
.r .bub{background:#E3E6FF;color:var(--accent)}
.r .bub i{background:var(--accent)}
.cbig{line-height:1.05;letter-spacing:-.03em;white-space:nowrap;color:var(--gray)}
.r .cbig{color:var(--accent)}
.lc{width:860px;padding:34px 44px 22px}
.lh{display:flex;align-items:center;gap:22px;font-size:52px;padding-bottom:26px}
.lhi{display:flex;align-items:center;justify-content:center;width:84px;height:84px;border-radius:24px;background:var(--accent);color:#fff}
.lhi .ic{width:50px;height:50px}
.lw{position:relative;border-top:3px solid var(--line)}
.sk{position:absolute;left:0;top:24px;width:52px;height:52px;border-radius:14px;background:var(--line)}
.sk::after{content:"";position:absolute;left:74px;top:15px;width:440px;height:22px;border-radius:11px;background:var(--line)}
.lr{position:relative;display:flex;align-items:center;gap:22px;height:100px;background:#fff;font-size:46px;white-space:nowrap}
.lr .ic{width:52px;height:52px;color:var(--accent)}
.lr i{flex:1;height:16px;border-radius:8px;background:var(--line);margin:0 6px}
.lr .ck{width:54px;height:54px}
.chc{width:860px;padding:38px 40px 34px;display:flex;flex-direction:column;gap:26px}
.cu{align-self:flex-end;background:var(--ink);color:#fff;font-size:42px;line-height:1;padding:24px 34px 22px;border-radius:44px 44px 12px 44px;white-space:nowrap}
.cr{position:relative;align-self:flex-start;width:600px;padding:28px 30px 32px;border-radius:12px 40px 40px 40px;background:#EEF0FF;display:flex;flex-direction:column;align-items:flex-start;gap:18px}
.cr i{height:20px;border-radius:10px;background:#C5CBFF}
.cr .pill{height:56px;font-size:32px;padding:0 24px}
.cr .ckb{top:auto;bottom:-22px}
.cinp{height:64px;border-radius:32px;background:var(--line);display:flex;align-items:center;justify-content:flex-end;padding:0 10px}
.cinp b{width:46px;height:46px;border-radius:50%;background:#C3C8DC}
.ctw{display:flex;flex-direction:column;align-items:center;width:860px}
.cm{display:flex;align-items:center;gap:22px;width:100%;height:124px;padding:0 24px 0 26px;border-radius:62px;font-size:60px}
.av{display:flex;align-items:center;justify-content:center;width:78px;height:78px;border-radius:50%;background:var(--line);color:var(--gray);flex:none}
.av .ic{width:44px;height:44px;stroke-width:2.2}
.tx{flex:1;white-space:nowrap}
.tx i{font-style:normal;opacity:0}
.cm .pill{height:76px;font-size:38px;padding:0 32px}
.arw{width:44px;height:92px;margin:18px 0 14px;fill:none;stroke:var(--accent);stroke-width:7;stroke-linecap:round;stroke-linejoin:round}
.dm{display:flex;align-items:center;gap:24px;width:100%;padding:30px 36px;border-radius:44px;background:var(--ink);color:#fff;line-height:1.25;white-space:nowrap}
.dm small{display:block;font-size:34px;color:#A9B0FF}
.dm .ic{width:72px;height:72px;margin-left:auto;color:var(--sun)}
.avb{position:relative;width:100px;height:100px;border-radius:50%;overflow:hidden;background:#DADDF5;flex:none}
.avb img{position:absolute;width:160px;left:-30px;top:-85px}
.cap{z-index:30;display:flex;justify-content:center;align-items:flex-start;padding-top:${CAP_Y}px}
.cap span{display:block;white-space:nowrap;line-height:1;padding:20px 30px 18px;border-radius:18px;background:rgba(10,10,16,.92);color:#fff;letter-spacing:-.01em}
.cap b{color:var(--sun)}
.cap.sol{padding-top:${CAP_SOLO}px}
.win{position:relative;width:950px;border-radius:48px;overflow:hidden;box-shadow:0 24px 60px rgba(40,45,110,.18)}
.pan{position:absolute;left:0;top:0;transform-origin:0 0}
.pan img{display:block;max-width:none}
.ww{position:relative}
.g3{position:relative;width:950px;border-radius:48px;overflow:hidden}
.g3 canvas{display:block;width:100%;height:100%}
#g3w{position:absolute;inset:0}
#g3{position:absolute;left:0;top:0;width:1080px;height:${SPLIT}px;overflow:hidden;border-radius:0 0 48px 48px}
#g3c{display:block;width:1080px;height:${SPLIT}px}
.t3{position:absolute;left:65px;top:300px;opacity:0}
.t3 .tt span{left:50%;right:auto;transform:translateX(-50%);padding:0 36px;background:#fff;border-radius:42px;box-shadow:0 10px 28px rgba(40,45,110,.16)}
.cut{position:absolute;background-repeat:no-repeat}
.win.full{position:absolute;left:-65px;top:-300px;width:1080px;height:${SPLIT}px;border-radius:0;box-shadow:none}
.stt{position:absolute;left:-65px;top:-138px;width:1080px;display:flex;justify-content:center;z-index:5}
.stt span{display:flex;align-items:center;gap:18px;height:100px;padding:0 42px;border-radius:50px;background:#fff;color:var(--ink);white-space:nowrap;letter-spacing:-.02em;box-shadow:0 12px 34px rgba(10,10,30,.35)}
.stt b{color:var(--accent)}
.stt i{font-style:normal;font-size:28px;line-height:46px;padding:0 18px;border-radius:23px;background:var(--ink);color:#fff}
.ffade{position:absolute;left:0;top:0;width:1080px;height:${FY0 + 10}px;pointer-events:none}
.slb{position:absolute;display:flex;align-items:center;white-space:nowrap;z-index:6}
.tc{overflow:hidden}
.dt{width:36px;height:36px;border-radius:50%;background:#fff;opacity:0}
.wl{position:absolute;left:30px;top:-24px;height:48px;font-size:28px;padding:0 20px;box-shadow:0 0 0 3px #fff}`;
const TAPS = `// 마우스: 첫 대상의 오른쪽 아래에서 미끄러져 들어와 대상마다 옮겨 가서 누르고(화살표가 살짝 눌렸다 돌아오고 고리가 퍼진다) 마지막에 사라진다.
// pts = [[대상, 시각, fx, fy], …]. 대상이 선택자면 점이 놓인 칸(부모) 기준으로 그 안의 (fx, fy) 자리(기본 가운데)를 재고(offset — transform의 영향을 받지 않는다), [x, y]면 그대로 쓴다
function taps(id, pts) {
  const root = document.querySelector(id).parentNode;
  const xy = pts.map(([q, , fx = 0.5, fy = 0.5]) => {
    if (Array.isArray(q)) return q;
    let el = document.querySelector(q), x = el.offsetWidth * fx, y = el.offsetHeight * fy;
    for (; el && el !== root; el = el.offsetParent) (x += el.offsetLeft), (y += el.offsetTop);
    return [x, y];
  });
  const k = document.querySelector(id).offsetWidth / 52; // 확대된 그림 안이면 그만큼 크게 그려져 있다
  tl.set(id + "r", { xPercent: -50, yPercent: -50 }, 0).set(id, { x: xy[0][0] + 110 * k, y: xy[0][1] + 140 * k, transformOrigin: "0 0" }, 0);
  tl.fromTo(id, { opacity: 0 }, { opacity: 1, duration: 0.12, ease: "none" }, pts[0][1] - 0.45);
  tl.to(id, { x: xy[0][0], y: xy[0][1], duration: 0.33, ease: "power2.out" }, pts[0][1] - 0.42);
  pts.forEach(([, t], i) => {
    const [x, y] = xy[i], d = i && Math.min(0.35, Math.max(0.1, t - pts[i - 1][1] - 0.2));
    if (i) tl.to(id, { x, y, duration: d, ease: "power2.inOut" }, t - d - 0.03);
    tl.to(id, { scale: 0.82, duration: 0.06, ease: "power2.in" }, t - 0.06).to(id, { scale: 1, duration: 0.18, ease: "back.out(3)" }, t);
    tl.set(id + "r", { x, y, scale: 0.4, opacity: 0.9 }, t).to(id + "r", { scale: 2.2, opacity: 0, duration: 0.35, ease: "power2.out" }, t);
  });
  tl.to(id, { opacity: 0, duration: 0.2, ease: "none" }, pts.at(-1)[1] + 0.4);
}`;

function build(ep, musicName, dir) {
  const M = loadMusic(musicName ?? ep.music ?? DEFAULT_MUSIC);
  const isSolo = (i) => ep.scenes[i]?.panel?.type === "solo";
  const voDir = path.join(REEL, "assets/vo");
  fs.rmSync(voDir, { recursive: true, force: true }), fs.mkdirSync(voDir, { recursive: true });

  const n = ep.scenes.length;
  if (!isSolo(0) || !isSolo(n - 1)) throw new Error('고정틀: 첫 장면과 마지막 장면은 panel.type "solo"(방 안의 캐릭터 혼자)여야 합니다 (STYLE.md 4장).');
  if (!ep.scenes.some((sc) => sc.panel?.type === "shot")) throw new Error('고정틀: 실제 화면 장면(panel.type "shot")이 하나는 있어야 합니다. ego lite로 화면을 찍어 media/에 넣으세요 (STYLE.md 4장 "실제 화면 찍기").');
  const lines = ep.scenes.map((sc, i) => {
    if (!PANELS[sc.panel?.type]) throw new Error(`장면 ${i}: panel.type은 ${Object.keys(PANELS).join(", ")} 중 하나여야 합니다 (받은 값: ${sc.panel?.type})`);
    const t = (sc.say ?? sc.vo).replaceAll("*", "").replace(/\s*\/\s*/g, " ").trim();
    if (needsSay(t)) throw new Error(`장면 ${i}: 대사에 숫자·영어("${needsSay(t)}")가 있습니다. 목소리는 한글만 정확히 읽으니 "say"에 읽는 대로 적으세요 (예: "10초" → "십 초", "AI" → "에이아이", "챗GPT" → "챗지피티").`);
    return t;
  });
  const vo = voice(lines, voDir, ep.voice ?? VOICE);
  const { S, t0, T, extra, whole } = plan(M, vo.map((x) => x.v));
  if (T < MIN_SEC || T > MAX_SEC) throw new Error(`영상 길이 ${T}초 → ${MIN_SEC}~${MAX_SEC}초를 벗어납니다. ${T < MIN_SEC ? "vo 대사를 늘리" : "더 짧은 음원을 고르"}세요.`);
  const P = M.P, sub = P / 2 <= 0.3 ? 2 : 4; // 자막이 넘어가는 격자: 빠른 곡은 반박, 느린 곡은 반의반박

  // 무대(#cam) = 방 배경 + 마스코트 + 책상. 좌표는 '단독 장면' 기준(1080×1920)이고, 6:4 장면에서는 통째로 줄여 아래 칸에 넣는다
  const kc = MASCOT / SOLO, fw = Math.round(1024 * SOLO), fh = Math.round(1536 * SOLO);
  const fy = CAP_SOLO + 114 + 44 - Math.round(255 * SOLO); // 단독 장면: 자막 상자(높이 114) 44px 아래에 안테나 공(원본 y 255)
  const sy = SPLIT + 18 - Math.round(255 * MASCOT); // 6:4 장면: 안테나 공이 경계 바로 아래
  const cam = (solo) => (solo ? "x:0,y:0,scale:1" : `x:${r3(540 * (1 - kc))},y:${r3(sy - kc * fy)},scale:${kc.toFixed(4)}`);
  const deskY = fy + fh - 33, rw = Math.ceil(1080 / kc) + 4, rh = Math.round((rw * ROOM.h) / ROOM.w), rx = Math.round(540 - rw / 2), ry = Math.round(deskY - ROOM.desk * rh); // 책상 윗선이 마스코트 그림 아랫변을 33px 가린다. 방 그림은 줄어든 상태에서도 가로를 다 덮는 크기
  if (ry > 0 || ry + rh < 1920) throw new Error(`방 배경이 화면을 다 덮지 못합니다 (세로 ${ry}~${ry + rh}). ROOM.desk나 SOLO를 확인하세요.`);

  const W3 = !!ep.three, st3 = [], tt3 = [], sty = styleOf(ep.scenes); // 전체 three.js 판: 위 칸 그림을 world3d가 한 캔버스에 그린다(제목만 DOM)
  const scenes = [], caps = [], audio = [], js = [`tl.set("#cam",{${cam(isSolo(0))},transformOrigin:"0 0"},0)`];
  ep.scenes.forEach((sc, i) => {
    const last = i === n - 1, v = vo[i].v, E = last ? T : S[i + 1], p = `s${i}`, solo = isSolo(i);
    // 자막 먼저: 말에 맞춘 경계를 가장 가까운 격자점으로 옮긴다 → 자막이 박에 넘어가고, 위 칸 그림은 그 자막이 뜨는 순간에 같이 뜬다
    const cs = chunks(sc.vo), cut = [0], st = []; // cut = 줄별 시작 시각(음성 기준 초), st = 영상 시각
    let rest = cs.reduce((a, c) => a + weight(c), 0);
    cs.slice(0, -1).forEach((c, k) => {
      cut.push(snap(cut[k] + ((v - cut[k]) * weight(c)) / rest, cut[k], vo[i].pauses)); // 남은 시간을 남은 글자 수로 나눠 어림 → 앞에서 밀린 만큼 뒤도 따라감
      rest -= weight(c);
    });
    cs.forEach((c, k) => {
      let t = k ? M.q(t0[i] + cut[k], sub) : extra[i] ? M.q(t0[i], 1, "floor") : S[i];
      if (!k && i && solo !== isSolo(i - 1)) t = Math.max(t, M.q(S[i] + MOVE * 0.8, sub, "ceil")); // 무대가 움직이는 동안(단독 ↔ 6:4)에는 자막을 띄우지 않는다
      if (k && t < st[k - 1] + 0.28) t = M.q(st[k - 1] + 0.28, sub, "ceil");
      st.push(r3(t));
    });
    cs.forEach((c, k) => {
      const en = r3(k === cs.length - 1 ? E : st[k + 1]), id = `c${i}_${k}`;
      if (en - st[k] < 0.2) throw new Error(`장면 ${i}: 자막 "${c.t}"이 들어갈 자리가 없습니다 (${st[k]}~${en}초). vo를 줄이세요.`);
      caps.push(`<div id="${id}" class="clip cap${solo ? " sol" : ""}" data-start="${st[k]}" data-duration="${r3(en - st[k])}" data-track-index="3"><span style="font-size:${Math.min(solo ? 76 : 64, Math.floor(860 / wid(c.t)))}px">${c.html}</span></div>`); // 자막은 0프레임에 바뀐다(레퍼런스 실측). 단독 장면은 화면에 글자가 자막뿐이라 조금 크게
    });

    let lastHit = -1;
    const on = (key, frac = 0) => {
      const k = key == null ? Math.min(cs.length - 1, Math.floor(frac * cs.length)) : cs.findIndex((c) => c.t.includes(key));
      if (k < 0) throw new Error(`장면 ${i}: "${key}"이(가) 자막 줄(${cs.map((c) => c.t).join(" / ")}) 어디에도 없습니다. on 값은 대사 속 낱말이어야 합니다.`);
      return (lastHit = Math.min(E - 0.4, st[k] > lastHit + P / 2 - 0.01 ? st[k] : M.q(lastHit + P / 2, 2, "ceil")));
    };
    const pn = PANELS[sc.panel.type](sc.panel, p, { S: S[i], E, T, P, M, on, media: (src) => media(dir, src), three: W3 });
    if (!solo) {
      const tp = (pn.taps ?? []).filter(Boolean).map(([q, t, ...f]) => [q, r3(t), ...f]); // [누를 대상(선택자 또는 [x, y]), 시각(, 대상 안의 자리 fx, fy)]
      if (!tp.length) throw new Error(`장면 ${i}: 이 화면에는 누르는 동작이 없습니다. 고정틀: 모든 6:4 장면에 누르기 → 채워짐 → 반응이 있어야 합니다 (STYLE.md 5장).`);
      const leave = !last && isSolo(i + 1), c1 = last ? T : E + (leave ? MOVE : W3 ? XFADE : TRANS[sty[i + 1].tr]) + 0.04; // 다음 장면이 위에서 겹쳐 밝아지는(또는 이 칸이 위로 빠지는) 동안 남아 있는다
      scenes.push(`<section id="${p}" class="clip scene ${sty[i].cls}" style="z-index:${i + 1}" data-start="${r3(S[i])}" data-duration="${r3(c1 - S[i])}" data-track-index="${i % 2}"><div class="top" id="${p}-top"><div class="bg" id="${p}-bg" data-layout-ignore></div><div class="pn">${W3 ? "" : pn.html + (pn.own || pn.html.includes(`id="${p}-tp"`) ? "" : finger(`${p}-tp`))}</div></div></section>`);
      const mv = W3 ? `#${p}-top,#g3` : `#${p}-top`; // 3D 캔버스도 위 칸과 같이 내려오고 빠진다
      const tr = W3 && sty[i].tr !== "drop" ? "fade" : sty[i].tr, d = TRANS[tr] ?? MOVE, a = r3(S[i]);
      if (i) js.push({ // 컷은 박에서 시작한다. 단독 장면 뒤에는 위 칸이 위에서 내려온다
        drop: `tl.fromTo("${mv}",{y:${-SPLIT}},{y:0,duration:${MOVE},ease:"power3.out"},${a})`,
        fade: show(`#${p}-top`, S[i], d),
        push: `tl.fromTo("#${p}-top",{x:1080},{x:0,duration:${d},ease:"power3.inOut"},${a});tl.to("#s${i - 1}-top",{x:-1080,duration:${d},ease:"power3.inOut"},${a})`,
        zoom: `tl.fromTo("#${p}-top",{opacity:0,scale:1.15},{opacity:1,scale:1,duration:${d},ease:"power2.out"},${a})`,
      }[tr]);
      if (!W3 && !REAL.has(sc.panel.type)) js.push(`tl.fromTo("#${p} .pn",{${sty[i].drift[0]}},{${sty[i].drift[1]},duration:${r3(c1 - S[i])},ease:"none"},${a})`); // 카메라가 장면 내내 천천히 움직인다(실제 화면은 모니터 틀이 고정이고 화면 안만 다가간다)
      if (!W3 && sc.panel.title) js.push(`tl.fromTo("#${p}-t1",{y:46,opacity:0},{y:0,opacity:1,duration:.3,ease:"power3.out"},${r3(S[i] + (tr === "drop" ? MOVE * 0.5 : d * 0.5))})`); // 제목이 아래에서 올라온다
      if (leave) js.push(`tl.to("${mv}",{y:${-SPLIT},duration:${MOVE},ease:"power3.out"},${r3(E)})`);
      js.push(`tl.fromTo("#${p}-bg",{x:-30},{x:30,duration:${r3(c1 - S[i])},ease:"none"},${r3(S[i])})`, ...(W3 ? [] : [...pn.js.filter(Boolean), !pn.own && `taps("#${p}-tp",${JSON.stringify(tp)})`])); // 배경 빛 덩어리는 천천히 흐른다
      if (W3) {
        if (!pn.d3) throw new Error(`장면 ${i}: three.js 전체판("three": true)은 tiles·compare·list·shot 화면만 그릴 수 있습니다 (받은 값: ${sc.panel.type}).`);
        st3.push({ k: sc.panel.type, S: S[i], E, ...pn.d3 });
        tt3.push(`<div class="t3" id="${p}-tt">${title(sc.panel, p)}</div>`);
        js.push(show(`#${p}-tt`, S[i] + (i && isSolo(i - 1) ? MOVE * 0.4 : 0), XFADE), !leave && !last && `tl.to("#${p}-tt",{opacity:0,duration:${XFADE},ease:"none"},${r3(E)})`, ...(sc.panel.title2 ? retitle(p, pn.d3.tb) : []));
        if (sc.panel.type === "shot") js.push(`tl.to("#${p}-tt",{opacity:0,duration:.15,ease:"none"},${r3(pn.d3.t1)})`, show(`#${p}-tt`, pn.d3.out + ZOOM / 2)); // 화면으로 다가가 있는 동안은 제목이 대화를 가리지 않게 비켜 준다
      }
      const pops = W3 || REAL.has(sc.panel.type) ? [] : pulses([...pn.js.filter(Boolean).map(span).filter((x) => x[0] >= 0), ...tp.map(([, t]) => [t - 0.2, t + 0.35])], S[i] + (i && isSolo(i - 1) ? MOVE : XFADE), E, st, (t) => M.q(t, 1));
      pops.forEach((t) => js.push(`tl.to("#${p} .bd",{scale:1.035,duration:0.1,ease:"power2.out"},${t})`, `tl.to("#${p} .bd",{scale:1,duration:${r3(PULSE - 0.1)},ease:"power2.inOut"},${r3(t + 0.1)})`)); // 멈춘 화면은 길어도 STILL초
    }
    if (i && solo !== isSolo(i - 1)) js.push(`tl.to("#cam",{${cam(solo)},duration:${MOVE},ease:"power3.out"},${r3(S[i])})`); // 위 칸이 들어오면 무대가 아래 40%로 줄고, 빠지면 화면 가득 커진다

    // 아래 칸 마스코트의 입: 이 장면 목소리가 나는 동안 뻐끔거린다
    const flags = mouth(vo[i].file);
    flags.forEach((o, j) => o !== (flags[j - 1] ?? false) && js.push(`tl.set("#mc-mo",{opacity:${+o}},${r3(t0[i] + j / 15)})`));
    js.push(`tl.set("#mc-mo",{opacity:0},${r3(t0[i] + flags.length / 15)})`);
    audio.push(`<audio id="vo${i}" class="clip" data-start="${r3(t0[i])}" data-duration="${r3(v)}" data-track-index="4" data-volume="1" src="assets/vo/s${i}.wav"></audio>`);
  });

  // 무대(고정): 방 배경 → 말하는 마스코트 → 책상(같은 방 그림의 책상 부분만 앞에 한 번 더). 마스코트는 영상 내내 박마다 까딱이고 두 박마다 살짝 기운다
  const b0 = M.q(0, 1, "floor"), pos = (t, cycle) => r3(t < 0 ? t + cycle : t); // 영상 시작 전으로 넘어가면 한 주기 뒤로 (박 위치는 그대로)
  js.push(`tl.fromTo("#mc-bob",{y:0},{y:-14,duration:${r3(P / 2)},ease:"steps(1)",yoyo:true,repeat:${Math.ceil((T - b0) / (P / 2))}},${pos(b0 - P / 2, P)})`);
  js.push(`tl.fromTo("#mc-tk",{rotation:-1.2,transformOrigin:"50% 100%"},{rotation:1.2,duration:${r3(2 * P)},ease:"steps(1)",yoyo:true,repeat:${Math.ceil((T - b0) / (2 * P))}},${pos(b0, 4 * P)})`);
  const zIn = M.q(0, 1, "ceil"), zOut = M.q(zIn + 2 * P, 1); // 얼굴 줌: 인트로(단독 장면) 첫 박에 들어가 두 박 뒤 박에서 나온다. 무대 전체(#zm)를 얼굴 가운데를 축으로 키운다
  if (zOut + 0.3 > S[1]) throw new Error("인트로가 너무 짧아 얼굴 줌 인·아웃이 들어가지 않습니다. 첫 장면 vo를 늘리세요.");
  js.push(`tl.set("#zm",{transformOrigin:"540px ${r3(fy + FACE.y * SOLO)}px"},0)`, `tl.to("#zm",{scale:${FACE.k},duration:.16,ease:"power3.out"},${r3(zIn)})`, `tl.to("#zm",{scale:1,duration:.3,ease:"power2.inOut"},${r3(zOut)})`);
  const room = `left:${rx}px;top:${ry}px;width:${rw}px;height:${rh}px`;
  const stage = `<div id="stage" class="clip" data-start="0" data-duration="${T}" data-track-index="2" data-layout-ignore><div id="zm" data-layout-ignore><div id="cam" data-layout-ignore><img class="room" src="${ROOM.src}" style="${room}" alt=""><div class="tk-bob" id="mc-bob" data-layout-ignore style="left:${(1080 - fw) / 2}px;top:${fy}px;width:${fw}px;height:${fh}px"><div class="tk" id="mc-tk"><img src="assets/mascot/talk.png" alt=""><img class="mo" id="mc-mo" src="assets/mascot/talk-mouth.png" alt=""></div></div><img class="room" src="${ROOM.src}" style="${room};clip-path:inset(${r3(ROOM.desk * 100)}% 0 0 0)" alt=""></div></div></div>`;

  if (M.embed !== false) {
    bed(M, T, vo.map((x, i) => ({ file: x.file, t0: t0[i] })));
    audio.push(`<audio id="bgm" class="clip" data-timeline-role="music" data-start="0" data-duration="${T}" data-track-index="5" data-volume="1" src="assets/music/bgm.wav"></audio>`);
  }

  let g3 = "";
  if (W3) { // 카메라는 늘 천천히 움직이므로 멈춘 화면이 없다(톡 튀는 채움은 쓰지 않는다)
    const a = st3[0].S, b = Math.min(T, st3.at(-1).E + MOVE + 0.04);
    g3 = `<div id="g3w" class="clip" style="z-index:20" data-start="${r3(a)}" data-duration="${r3(b - a)}" data-track-index="6" data-layout-ignore><div id="g3"><canvas id="g3c" width="2160" height="${SPLIT * 2}" data-layout-ignore></canvas>${tt3.join("")}</div></div>`;
    js.push(`world3d(${JSON.stringify({ W: 1080, H: SPLIT, dy: 129, st: st3 }, (k, v) => (typeof v === "number" ? r3(v) : v))})`); // dy: 내용 칸(제목 아래 410~1000)의 가운데 705 − 위 칸 가운데 576
  }
  const use3d = W3 || js.some((l) => l && l.startsWith("shot3d("));
  const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, height=1920" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>${use3d ? '\n<script src="https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js"></script>' : ""}
<style>
${CSS}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${T}" data-width="1080" data-height="1920">
${stage}
${scenes.join("\n")}
${g3}
${caps.join("\n")}
${audio.join("\n")}
</div>
<script>
const tl = gsap.timeline({ paused: true });
${TAPS}
${use3d ? SHOT3D : ""}${W3 ? WORLD3D : ""}${js.filter(Boolean).join(";\n")};
window.__timelines["main"] = tl;
tl.seek(0);
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(REEL, "index.html"), html);
  return { T, M, S, extra, whole, idle: S.map((x, i) => (i === n - 1 ? T : S[i + 1]) - x - vo[i].v) };
}

const argv = process.argv.slice(2), flag = (f) => argv.includes(f), opt = (f) => (flag(f) ? argv[argv.indexOf(f) + 1] : undefined);
if (flag("--selftest")) {
  assert.deepStrictEqual(chunks("사장님, *리뷰 답글* 아직도 직접 쓰세요?").map((c) => c.t), ["사장님, 리뷰 답글", "아직도 직접 쓰세요?"]); // / 가 없으면 12자 안쪽으로 알아서
  assert.deepStrictEqual(chunks("하루 *30분*씩 / 메뉴, 영업시간, 말투를").map((c) => [c.t, c.html]), [["하루 30분씩", "하루 <b>30분</b>씩"], ["메뉴, 영업시간, 말투를", "메뉴, 영업시간, 말투를"]]); // 직접 끊은 줄(14자 안)은 그대로
  assert.strictEqual(snap(0.69, 0, [0.6, 1.25]), 0.6); // 가까운 쉼으로 붙음
  assert.strictEqual(r3(snap(0.69, 0.55, [0.6, 1.25])), 0.85); // 쉼이 너무 가까우면 최소 0.3초 간격
  assert.deepStrictEqual([needsSay("십 초면 끝나요."), needsSay("AI한테 10초"), needsSay("챗GPT에")], [undefined, "AI", "GPT"]); // 숫자·영어가 남으면 잡아낸다
  // 비트 격자: 120 BPM(박 0.5초), 마디 첫 박 0·2·4…, 스톰프 3.0초, 클랩 1.25초, 곡 길이 12초
  const F = grid({ period: 0.5, phase: 0, bar0: 0, duration: 12, lufs: -12, stomps: [3], claps: [1.25] });
  assert.strictEqual(r3(F.q(1.26, 1, "ceil")), 1.5);
  assert.strictEqual(r3(F.q(1.5, 1, "ceil")), 1.5); // 이미 박 위면 그대로
  assert.strictEqual(r3(cutAt(F, 2.3)), 3); // 2.5는 약박, 3.0이 스톰프 → 스톰프에서 컷
  assert.strictEqual(r3(cutAt(F, 1.6)), 2); // 마디 첫 박
  assert.deepStrictEqual(layout(F, [1, 1], [0, 0]).S, [0, 2]);
  const pl = plan(F, [1, 1]); // 곡(12초)이 대본(3.9초)보다 훨씬 김 → 마디 단위(4초)에서 자름
  assert.deepStrictEqual([pl.T, pl.whole, pl.extra], [4, false, [0, 0]]);
  const pw = plan(grid({ period: 0.5, phase: 0, bar0: 0, duration: 5.2, lufs: -12, stomps: [], claps: [] }), [1, 1]); // 곡이 5.2초 → 곡 전체 사용, 남는 2박은 둘째 장면 앞머리로
  assert.deepStrictEqual([pw.T, pw.whole, pw.extra], [5.2, true, [0, 2]]);
  // 실제 화면(shot): 첫 박(10.5초까지)은 전체 화면 → 입력창으로 다가가 글자를 침 → 11.5초에 보내기 → 대화로 올라가 답을 따라 내려감 → 장면 끝 0.7초 전에 물러남
  const shotAt = (E, tS = 11.5, three) => PANELS.shot({ three, src: "x", typed: "x", prompt: "공지 써줘", input: [0, 800, 1000, 150], text: [40, 830, 300, 50], send: [940, 900], ask: [500, 100, 450, 100], answer: [50, 300, 900, 400], thread: [60, 790] }, "s9", { S: 10, E, P: 0.5, on: () => tS, media: () => ({ url: "x", w: 1000, h: 1000, edge: "#000", px: () => "#111" }) });
  assert.deepStrictEqual(shotAt(14).js.filter((l) => l.startsWith('tl.to("#s9-pan"')).map((l) => +l.match(/},([\d.]+)\)$/)[1]), [10.5, 10.9, 11.5, 11.9, 13.3]);
  // 실제 화면 설명(screen): 단계마다 그 낱말 시각에 마우스가 누르고, 화면은 ZOOM만큼 먼저 그곳으로 옮겨 가 있다. 앞 단계 네모는 그때 사라진다
  const scr = PANELS.screen({ src: "x", steps: [{ on: "a", box: [100, 200, 800, 100], label: "월요일" }, { on: "b", box: [100, 600, 800, 100] }] }, "s8", { S: 10, E: 14, on: (w) => ({ a: 11, b: 12.5 })[w], media: () => ({ url: "x", w: 1000, h: 2000, edge: "rgb(0,0,0)" }) });
  assert.deepStrictEqual(scr.taps, [[[756, 260], 11], [[756, 660], 12.5]]);
  assert.ok(scr.js.includes(`tl.to(["#s8-b0","#s8-l0"],{opacity:0,duration:.12,ease:"none"},${12.5 - ZOOM})`) && scr.html.includes('id="s8-l0"') && !scr.html.includes('id="s8-l1"'));
  assert.deepStrictEqual(shotAt(14).taps, [[[940, 900], 11.5]]); // 보내기 단추를 누르는 순간
  assert.throws(() => shotAt(13), /답이 채워질 시간/);
  assert.throws(() => shotAt(14, 10.8), /글자를 칠 시간/);
  assert.ok(shotAt(14, 11.5, true).own && shotAt(14, 11.5, true).js[0].startsWith('shot3d("s9",{"a":"x"') && !/[`]|\$\{/.test(SHOT3D + WORLD3D));
  assert.deepStrictEqual(ipath("clock"), ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", "M12 7v5l3 2"]); // 원도 캔버스가 그릴 길로 바뀐다
  assert.ok(PANELS.list({ items: [{ icon: "menu", text: "메뉴" }] }, "s3", { E: 9, P: 0.5, on: () => 5 }).d3.tc[0] === 5.5 && shotAt(14, 11.5, false).d3 === undefined); // three.js 시험판: 같은 시간표를 넘기고 손가락 점은 스스로 그린다
  // 멈춘 화면 채우기: 빈 구간 1.8초 → 자막이 바뀌는 2.1초에 한 번, 빈 구간 2.8초 → 박(0.5초 격자)에 두 번
  assert.deepStrictEqual(pulses([[1, 1.2], [3, 3.2]], 0, 6, [2.1], (t) => Math.round(t * 2) / 2), [2.1, 4, 5]);
  const sq = styleOf(["solo", "tiles", "compare", "list", "shot", "tiles", "solo"].map((type) => ({ panel: { type } }))); // 6:4 장면 다섯이 다 다르게 들어오고, 이웃한 장면끼리 겉모습이 겹치지 않는다
  assert.deepStrictEqual(sq.map((x) => x && x.lk + "/" + x.tr), [null, "pastel/drop", "bold/push", "paper/zoom", "dark/fade", "pastel/push", null]);
  assert.deepStrictEqual(span('tl.to("#s1-x",{opacity:1,duration:.15,ease:"none"},4.518)'), [4.518, 4.668]);
  // 대화 무대: 장면 첫 차례는 박(2.0초)에서, 같은 장면에서 말을 받을 때는 반박 격자(1.25초)에서 시작한다
  const duo = (await import("./duo.mjs")).layTurns(F, [{ first: true, i: 0, v: 1 }, { i: 0, v: 0.5 }, { first: true, i: 1, v: 1 }], [0, 0], { cutAt, GAP, LEAD, TAIL, sub: 2 });
  assert.deepStrictEqual([duo.S, duo.g.map(r3), r3(duo.need)], [[0, 2], [0, 1.25, 2], 3.88]);
  // 개발 지식 틀: 터미널 카드의 프롬프트는 장면 시작부터 타이핑되고, 줄은 그 낱말이 든 자막과 같이 뜬다
  const term = (await import("./split.mjs")).CARDS.term({ type: "term", label: "x", prompt: "ab", lines: [{ t: "a", on: "A" }, { t: "b", on: "B" }] }, "s9", { S: 10, on: (w) => ({ A: 11, B: 12 })[w], show, pop, r3, esc });
  assert.ok(term.js[0].includes('"#s9-in .pr span"') && term.js[0].endsWith(",10.15)") && term.js.some((l) => l && l.includes('"#s9-l1"') && l.endsWith(",12)")));
  console.log("selftest ok");
  process.exit(0);
}

const epPath = path.resolve(argv.find((a) => a.endsWith(".json")) ?? "");
if (!fs.existsSync(epPath) || !fs.statSync(epPath).isFile()) throw new Error("사용: node make.mjs episodes/<날짜>/episode.json [--plan] [--music <이름>]");
const ep = JSON.parse(fs.readFileSync(epPath, "utf8"));
const outDir = path.dirname(epPath), alt = opt("--music"), tag = alt ? "-" + alt : "", out = path.join(outDir, `reel${tag}.mp4`); // --music으로 다른 음원 판을 만들면 reel-<음원>.mp4

const clock = [Date.now()];
// "layout": "duo" = 대화 무대(duo.mjs), "split" = 개발 지식 틀(split.mjs), "news" = AI 소식 틀(news.mjs). 음성·박자·화면 종류는 여기 것을 넘겨 같이 쓴다
const { T, M, S, extra, whole, idle, cuts } = ["duo", "split", "news"].includes(ep.layout)
  ? (await import(`./${ep.layout}.mjs`)).default(ep, alt, outDir, { PANELS, REAL, CSS, TAPS, VOICE, DEFAULT_MUSIC, GAP, LEAD, TAIL, MIN_SEC, MAX_SEC, PULSE, REEL, voice, mouth, chunks, weight, snap, needsSay, loadMusic, cutAt, plan, bed, pulses, span, finger, media, show, pop, mark, fit, esc, r3, wid })
  : build(ep, alt, outDir);
clock.push(Date.now());
console.log(`구성 완료: ${T}초 (${M.title ?? M.name}, ${M.bpm} BPM, ${whole ? "곡 전체" : "마디 단위로 자름"}), 장면 ${ep.scenes.length}개, 컷 ${S.map((t) => t.toFixed(2)).join(" · ")}초, 장면별 말 없는 시간 ${idle.map((x) => x.toFixed(1)).join(" · ")}초 (대사 합계 ${(T - idle.reduce((a, b) => a + b)).toFixed(1)}초)`);
if (flag("--plan")) process.exit(0); // 대본이 음원에 맞는지만 빨리 볼 때

// 검사와 렌더를 동시에 돌린다 (서로 기다릴 이유가 없다). 검사에서 오류가 나오면 렌더 결과는 버린다
const hf = (a) => new Promise((res) => { const c = spawn("node", [HF, ...a], { cwd: REEL, env: ENV }); let o = ""; c.stdout.on("data", (d) => (o += d)); c.stderr.on("data", (d) => (o += d)); c.on("close", (code) => res({ code, o: o.split("\n").filter((l) => !l.includes("trust settings") && !l.startsWith("@hf-progress")).join("\n") })); });
// 디스크 여유가 3GB 아래면 크롬 여러 개가 메모리(스왑)를 키우다 디스크가 꽉 차 렌더가 죽는다 → 그때만 검사 먼저, 렌더는 일꾼 2개로 (화질은 같고 시간만 더 걸린다)
const { bavail, bsize } = fs.statfsSync(ROOT), tight = bavail * bsize < 3e9;
if (bavail * bsize < 1.5e9 && !flag("--no-render")) throw new Error(`디스크 여유가 ${((bavail * bsize) / 1e9).toFixed(1)}GB뿐입니다. 렌더는 임시로 0.5GB쯤 쓰고 HyperFrames는 1GB 아래면 시작하지 않으니, 1.5GB 이상(권장 3GB) 비운 뒤 다시 실행하세요.`);
const render = () => (flag("--no-render") ? null : hf(["render", "--quality", "looks", ...(tight ? ["-w", "2"] : []), "-o", out]));
const [ck, rd] = tight ? [await hf(["check", "--safe-zone", "reels"]), await render()] : await Promise.all([hf(["check", "--safe-zone", "reels"]), render()]);
clock.push(Date.now());
if (ck.code !== 0 || flag("--verbose")) console.log(ck.o);
if (ck.code !== 0) throw new Error("검사(check)에서 오류가 나왔습니다 — 위 내용을 고친 뒤 다시 실행하세요.");
if (rd) {
  if (rd.code !== 0) throw new Error("렌더 실패\n" + rd.o.slice(-2000));
  const d = parseFloat(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]));
  if (Math.abs(d - T) > 0.5) throw new Error(`렌더 길이 ${d}초가 구성 ${T}초와 다릅니다`);
  // 확인용 그림: 장면마다 90% 지점(그림이 다 뜬 뒤)의 화면을 모눈으로 (열어 보고 글자 넘침·위치만 확인하면 된다)
  const marks = S.map((s, i) => r3(s + ((i === S.length - 1 ? T : S[i + 1]) - s) * 0.9));
  sh(process.execPath, [path.join(ROOT, "frames.mjs"), out, "--at", marks.join(","), "--out", path.join(outDir, `sheet${tag}`)]); // 시각이 적힌 3칸 모눈 그림 sheet-1.jpg … (옆으로 길게 붙인 한 장은 자막이 많으면 글자가 안 읽혔다)
  // 소식 틀: 화면(컷)마다 첫 프레임(앞 장면이 한 프레임 끼지 않았는지) + 마우스가 누르는 화면은 끝나기 0.15초 전(누를 것 위에 와 있는지) → cuts-1.jpg …  (첫 프레임 = ceil(t×30)번, 그 프레임 바로 앞 시각을 준다)
  if (cuts) sh(process.execPath, [path.join(ROOT, "frames.mjs"), out, "--cols", "4", "--out", path.join(outDir, `cuts${tag}`), "--at", cuts.slice(0, -1).flatMap((t, k) => [Math.max(0, Math.ceil(t * 30 - 1e-6) / 30 - 0.005), ...(ep.shots[k].tap ? [cuts[k + 1] - 0.15] : [])]).map(r3).join(",")]);
  const { I, peak } = lufs(["-i", out, "-af", "ebur128=peak=true"]);
  fs.writeFileSync(path.join(outDir, "caption.txt"), ep.caption.trim() + "\n");
  fs.writeFileSync(path.join(outDir, `music${tag}.txt`), (M.embed === false
    ? `이 영상에는 음악이 들어 있지 않습니다(저작권). 컷과 글자는 아래 음원의 박자에 맞춰져 있으니, 인스타 앱에서 올릴 때 이 음원을 추가하세요.\n음원: ${M.title} – ${M.artist}\n시작 지점: ${M.st}초 (${M.bpm} BPM)\n음악 볼륨은 20~30%로 낮추세요.\n`
    : `BGM: ${M.title} – ${M.artist} (${M.bpm} BPM, 영상에 포함됨)\n출처: ${M.source}\n사용 조건: ${M.license}\n`));
  console.log(`완료: ${out} (${d.toFixed(1)}초) · 음량 ${I} LUFS · 피크 ${peak} dBFS · 검사 오류 0\n걸린 시간: 음성·구성 ${((clock[1] - clock[0]) / 1000).toFixed(1)}초 + 검사·렌더 ${((clock[2] - clock[1]) / 1000).toFixed(1)}초 · 확인용 그림: ${path.join(outDir, `sheet${tag}-1.jpg`)} …${cuts ? ` (자막마다 한 장) · ${path.join(outDir, `cuts${tag}-1.jpg`)} … (컷마다 첫 프레임)` : ""}`);
}
