// node upload.mjs <episodes/폴더> [--dry] — 만든 릴스(reel.mp4 + cover.jpg + caption.txt)를 인스타그램 공식 API로 @prismline.ai에 올린다.
// 사용자가 그 편을 보고 "올려"라고 한 뒤에만 돌린다(편마다 승인). --dry = 올리지 않고 파일 규격·터널·토큰만 검사한다.
// 토큰: 프로젝트 폴더 .env 에 IG_TOKEN=... 한 줄 (사용자가 직접 넣는다: Meta 개발자 앱 → Instagram → "Instagram 로그인을 통한 API 설정" → 계정 옆 "토큰 생성"). 60일짜리라 올릴 때마다 갱신해 .env에 다시 적는다.
// 방식(2026-12-08 Meta 문서 확인): 이 API는 내 컴퓨터의 파일을 직접 받지 않고 공개 주소에서 가져간다 → 올리는 동안만 cloudflared 임시 터널(계정 필요 없음, 주소는 무작위)로 두 파일을 열고 끝나면 닫는다.
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import http from "node:http"; import crypto from "node:crypto";
import { spawn, execFileSync as x } from "node:child_process"; import { fileURLToPath } from "node:url"; import { Resolver } from "node:dns/promises";

const ROOT = path.dirname(fileURLToPath(import.meta.url)), ENVF = path.join(ROOT, ".env"), API = "https://graph.instagram.com", V = API + "/v27.0";
const ME = "prismline.ai"; // 이 계정이 아니면 올리지 않는다. 계정이 바뀌면 여기와 cover.mjs의 ME를 바꾼다
const dry = process.argv.includes("--dry"), dir = path.resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "");
const env = fs.existsSync(ENVF) ? fs.readFileSync(ENVF, "utf8") : "";
const TOKEN = process.env.IG_TOKEN || env.match(/^\s*IG_TOKEN\s*=\s*["']?([^"'\s]+)/m)?.[1];
const hide = (s) => (TOKEN ? String(s).replaceAll(TOKEN, "***") : String(s)); // 토큰은 어디에도 찍지 않는다
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const f = (n) => path.join(dir, n);
const call = async (url, params = {}, post = false) => {
  const q = new URLSearchParams({ ...params, access_token: TOKEN });
  const r = await fetch(post ? url : `${url}?${q}`, post ? { method: "POST", body: q } : {}), j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`인스타 API 오류 (${r.status}): ${JSON.stringify(j.error ?? j)}`);
  return j;
};

let tmp, srv, cf, code = 0;
try {
  // 1. 올릴 것이 다 있는지, 이미 올린 편이 아닌지
  for (const n of ["reel.mp4", "cover.jpg", "caption.txt"]) if (!fs.existsSync(f(n))) throw new Error(`${n} 이 없습니다: ${dir}`);
  if (fs.existsSync(f("uploaded.json"))) throw new Error(`이미 올린 편입니다 (${f("uploaded.json")}): ${fs.readFileSync(f("uploaded.json"), "utf8").trim()}`);
  if (fs.existsSync(f("music.txt")) && fs.readFileSync(f("music.txt"), "utf8").includes("음악이 들어 있지 않습니다")) throw new Error("이 편은 음악이 영상에 들어 있지 않습니다(music.txt) — API로는 인스타 음원을 붙일 수 없으니 앱에서 직접 올리세요.");
  if (!TOKEN && !dry) throw new Error("IG_TOKEN이 없습니다 → 프로젝트 폴더 .env 에 IG_TOKEN=... 한 줄을 넣어 주세요 (만드는 법은 이 파일 맨 위).");
  const caption = fs.readFileSync(f("caption.txt"), "utf8").trim();

  // 2. 문서 규격대로 다시 싸기(그림·소리는 그대로 복사: moov를 맨 앞으로, 편집 목록 없이) + 규격 검사
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ig-"));
  const reel = path.join(tmp, "reel.mp4"), cover = f("cover.jpg");
  x("ffmpeg", ["-v", "error", "-y", "-i", f("reel.mp4"), "-c", "copy", "-movflags", "+faststart", "-use_editlist", "0", reel]);
  const P = JSON.parse(x("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,r_frame_rate,sample_rate", "-of", "json", reel], { encoding: "utf8" }));
  const v = P.streams.find((s) => s.codec_type === "video"), a = P.streams.find((s) => s.codec_type === "audio"), sec = +P.format.duration;
  const fps = v ? v.r_frame_rate.split("/").reduce((n, d) => n / d) : 0, raw = fs.readFileSync(reel), jpg = fs.readFileSync(cover);
  const bad = [
    [!v || !["h264", "hevc"].includes(v.codec_name), "영상 코덱은 H264/HEVC"], [v?.width > 1920, "가로 1920 이하"], [fps < 23 || fps > 60, "초당 23~60장"],
    [!a || a.codec_name !== "aac" || +a.sample_rate > 48000, "소리는 AAC 48kHz 이하"], [sec < 3 || sec > 900, "길이 3초~15분"], [raw.length > 300e6, "300MB 이하"],
    [raw.indexOf("moov") > raw.indexOf("mdat") || raw.includes("elst"), "moov가 맨 앞·편집 목록 없음"], [jpg[0] !== 0xff || jpg[1] !== 0xd8 || jpg.length > 8e6, "표지는 JPEG 8MB 이하"],
    [!caption || [...caption].length > 2200 || (caption.match(/#/g) ?? []).length > 30 || (caption.match(/@/g) ?? []).length > 20, "게시글은 2,200자·해시태그 30개·@ 20개 이하"],
  ].filter(([b]) => b).map(([, m]) => m);
  if (bad.length) throw new Error("인스타 규격에 안 맞습니다: " + bad.join(" / "));
  console.log(`파일 검사 통과: 릴스 ${sec.toFixed(1)}초 · ${(raw.length / 1e6).toFixed(1)}MB · ${v.codec_name}/${a.codec_name} ${fps}fps, 표지 ${(jpg.length / 1e3).toFixed(0)}KB, 게시글 ${[...caption].length}자`);

  // 3. 토큰이 맞는 계정의 것인지
  let me;
  if (TOKEN) {
    me = await call(V + "/me", { fields: "user_id,username" });
    if (me.username !== ME) throw new Error(`토큰의 계정이 @${me.username} 입니다 — @${ME} 가 아니면 올리지 않습니다.`);
    console.log(`토큰 확인: @${me.username}`);
  } else console.log("토큰 없음(.env 의 IG_TOKEN) — 토큰 검사는 건너뜀");

  // 4. 두 파일만 여는 작은 서버 + 임시 터널
  const key = crypto.randomBytes(12).toString("hex"), open = { [`/${key}/reel.mp4`]: [reel, "video/mp4"], [`/${key}/cover.jpg`]: [cover, "image/jpeg"] };
  srv = http.createServer((q, s) => {
    const o = open[q.url]; if (!o) return s.writeHead(404).end();
    const size = fs.statSync(o[0]).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ""), from = m ? +m[1] : 0, to = m?.[2] ? Math.min(+m[2], size - 1) : size - 1;
    s.writeHead(m ? 206 : 200, { "content-type": o[1], "content-length": to - from + 1, "accept-ranges": "bytes", ...(m && { "content-range": `bytes ${from}-${to}/${size}` }) });
    q.method === "HEAD" ? s.end() : fs.createReadStream(o[0], { start: from, end: to }).pipe(s);
  });
  await new Promise((res, rej) => srv.once("error", rej).listen(0, "127.0.0.1", res));
  const cfg = path.join(tmp, "empty.yml"); fs.writeFileSync(cfg, ""); // 사용자의 ~/.cloudflared 설정·계정은 읽지 않는다(빈 설정으로 계정 없는 임시 터널만)
  cf = spawn("cloudflared", ["tunnel", "--config", cfg, "--no-autoupdate", "--url", `http://127.0.0.1:${srv.address().port}`], { stdio: ["ignore", "ignore", "pipe"] });
  const base = await new Promise((res, rej) => {
    let o = ""; cf.stderr.on("data", (d) => { o += d; const m = o.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/); if (m && o.includes("Registered tunnel connection")) res(m[0]); });
    cf.on("error", (e) => rej(new Error("cloudflared를 못 띄웠습니다: " + e.message))); cf.on("exit", () => rej(new Error("cloudflared가 끝났습니다\n" + o.slice(-600)))); setTimeout(() => rej(new Error("터널 주소를 60초 안에 못 받았습니다\n" + o.slice(-600))), 60000);
  });
  const url = (n) => `${base}/${key}/${n}`;
  // 새 주소는 이름 서버에 올라오기까지 30~80초 걸린다(2026-12-08 실측). 그 전에 보통 방식으로 물으면 "없음"이 여기저기 기억돼 한동안 안 열리므로, 권한 있는 이름 서버에만 물어 올라온 것을 본 뒤에 받아 본다
  const ns = (await Promise.all((await new Resolver().resolveNs("trycloudflare.com")).map((n) => new Resolver().resolve4(n)))).flat().slice(0, 3);
  for (let i = 0; ; i++) {
    const r = new Resolver(); r.setServers(ns); // 매번 새로 만든다(이 안에서도 "없음"을 기억한다)
    if (await r.resolve4(new URL(base).hostname).then(() => true, () => false)) break;
    if (i >= 90) throw new Error("터널 주소가 3분 안에 이름 서버에 안 올라왔습니다 — 다시 실행해 보세요.");
    await sleep(2000);
  }
  if (!(await fetch(url("cover.jpg")).then(async (r) => r.ok && (await r.arrayBuffer()).byteLength === jpg.length, () => false))) throw new Error("터널 주소로 파일이 안 열립니다.");
  if (!(await fetch(url("reel.mp4"), { headers: { range: "bytes=0-99" } }).then(async (r) => r.status === 206 && (await r.arrayBuffer()).byteLength === 100, () => false))) throw new Error("터널 주소로 영상이 안 열립니다.");
  console.log("터널 확인: 밖에서 파일이 열림");
  if (dry) { console.log("--dry: 여기까지. 인스타에는 아무것도 보내지 않았습니다."); }
  else {
    // 5. 올리기: 컨테이너 만들기 → 인스타가 가져가 처리할 때까지 기다리기 → 게시
    const box = await call(`${V}/${me.user_id}/media`, { media_type: "REELS", video_url: url("reel.mp4"), cover_url: url("cover.jpg"), caption, share_to_feed: "true" }, true);
    for (let i = 0, st = ""; st !== "FINISHED"; i++) {
      if (i >= 20) throw new Error("10분이 지나도 처리가 안 끝났습니다 (컨테이너 " + box.id + ")");
      await sleep(30000);
      const r = await call(`${V}/${box.id}`, { fields: "status_code,status" }); st = r.status_code; console.log(`처리 상태: ${st}`);
      if (st === "ERROR" || st === "EXPIRED") throw new Error("인스타가 영상을 받지 못했습니다: " + JSON.stringify(r));
    }
    const post = await call(`${V}/${me.user_id}/media_publish`, { creation_id: box.id }, true);
    const link = await call(`${V}/${post.id}`, { fields: "permalink" }).then((r) => r.permalink, () => null);
    fs.writeFileSync(f("uploaded.json"), JSON.stringify({ id: post.id, permalink: link, at: new Date().toISOString() }, null, 2) + "\n");
    console.log(`올렸습니다: ${link ?? post.id}`);
    // 6. 토큰 갱신(60일 연장). 만든 지 24시간이 안 됐으면 실패하는데, 그때는 그대로 둔다
    const nt = await call(API + "/refresh_access_token", { grant_type: "ig_refresh_token" }).catch(() => null);
    if (nt?.access_token && nt.access_token !== TOKEN && /^\s*IG_TOKEN\s*=/m.test(env)) fs.writeFileSync(ENVF, env.replace(/^(\s*IG_TOKEN\s*=\s*).*$/m, (_, k) => k + nt.access_token), { mode: 0o600 });
    console.log(nt?.expires_in ? `토큰 갱신: 앞으로 ${Math.floor(nt.expires_in / 86400)}일` : "토큰 갱신은 건너뜀(만든 지 24시간 안 됐거나 실패) — 60일 안에 한 번은 갱신돼야 합니다");
  }
} catch (e) { console.error(hide(e.message)); code = 1; }
finally { cf?.kill(); srv?.close(); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(code);
