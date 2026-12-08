// node app.mjs [--check] — "릴스 만들기" 앱의 서버. 이 맥 안에서만 열린다(127.0.0.1:47815). 화면은 app.html, 창은 바탕화면의 "릴스 만들기.app"(app/main.swift)이 띄운다 (2026-12-08, 사용자 "앱형태로 만들어줄 수 이썽?" → "맥 앱")
// [새 릴스 만들기] = 예약 작업 '오늘의 릴스 만들기'의 문구(~/.claude/scheduled-tasks/make-daily-reel/SKILL.md)를 명령줄 Claude(claude -p)에 그대로 넘긴다 → 문구는 그 한 곳에서만 고친다
// [인스타에 올리기] = node upload.mjs episodes/<폴더>. 창에서 그 버튼을 두 번 누르는 것이 그 편의 승인이다
// .env의 CLAUDE_ARGS = 만들 때 claude 뒤에 붙일 옵션(권한 방식 · 모델). 사용자가 직접 적는다 — 권한 옵션을 이 파일에 박아 넣지 않는다
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import http from "node:http"; import crypto from "node:crypto"; import assert from "node:assert"; import readline from "node:readline";
import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url)), EPS = path.join(ROOT, "episodes"), PORT = 47815; // 포트는 app/main.swift와 같아야 한다
const KEY = crypto.randomBytes(16).toString("hex"); // 이 서버가 내준 화면에서 누른 버튼만 받는다(다른 웹페이지가 몰래 누르지 못하게)
const TASK = process.env.REELS_APP_PROMPT ?? path.join(os.homedir(), ".claude/scheduled-tasks/make-daily-reel/SKILL.md");
const NOTE = `\n\n(이 실행은 "릴스 만들기" 앱의 [새 릴스 만들기] 버튼으로 시작됐다. 화면 앞에 사용자가 없으니 질문하지 않는다. 8번에서는 파일을 보내는 도구(SendUserFile)가 없으면 건너뛰고, 알릴 내용만 마지막 답에 짧게 적는다 — 영상·표지·게시글은 앱의 목록에 나타난다. 올리기는 사용자가 앱의 [인스타에 올리기] 버튼으로 직접 하므로 upload.mjs는 실행하지 않는다.)`;

const env = () => { try { return fs.readFileSync(path.join(ROOT, ".env"), "utf8"); } catch { return ""; } };
const has = (ep, f) => fs.existsSync(path.join(EPS, ep, f)), json = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const known = (ep) => typeof ep === "string" && fs.readdirSync(EPS).includes(ep); // 주소·본문으로 들어온 폴더 이름은 실제 목록에 있는 것만
const episodes = () => fs.readdirSync(EPS).filter((ep) => !ep.startsWith("_") && has(ep, "reel.mp4"))
  .map((ep) => ({ ep, at: fs.statSync(path.join(EPS, ep, "reel.mp4")).mtimeMs, title: [].concat(json(path.join(EPS, ep, "episode.json"))?.title ?? ep).join(" "), cover: has(ep, "cover.jpg"), caption: has(ep, "caption.txt") ? fs.readFileSync(path.join(EPS, ep, "caption.txt"), "utf8").trim() : "", up: json(path.join(EPS, ep, "uploaded.json")) }))
  .sort((a, b) => b.at - a.at);

// Range 머리말 → [처음, 끝] (영상은 이게 돼야 창에서 재생된다). 범위가 파일 밖이면 null
const range = (h, size) => {
  const m = /^bytes=(\d*)-(\d*)$/.exec(h ?? ""); let a = 0, b = size - 1;
  if (m?.[1]) { a = +m[1]; if (m[2]) b = Math.min(+m[2], b); } else if (m?.[2]) a = Math.max(0, size - +m[2]);
  return a > b ? null : [a, b];
};
const send = (req, res, file, type) => {
  const size = fs.statSync(file).size, r = range(req.headers.range, size), part = !!req.headers.range;
  if (!r) return res.writeHead(416, { "content-range": `bytes */${size}` }).end();
  res.writeHead(part ? 206 : 200, { "content-type": type, "accept-ranges": "bytes", "content-length": r[1] - r[0] + 1, "cache-control": "no-store", ...(part && { "content-range": `bytes ${r[0]}-${r[1]}/${size}` }) });
  fs.createReadStream(file, { start: r[0], end: r[1] }).pipe(res);
};

// claude -p --output-format stream-json 의 한 줄 → 창에 보일 진행 줄들 (말한 것 + 무슨 도구를 썼는지 + 끝 요약)
const cut = (s, n) => (s.length > n ? s.slice(0, n) + "…" : s);
const say = (j) => j.type === "assistant" ? j.message.content.flatMap((b) => b.type === "text" && b.text.trim() ? [b.text.trim()] : b.type === "tool_use" ? [`▸ ${b.name} ${cut(String(b.input?.description ?? b.input?.file_path ?? b.input?.command ?? b.input?.pattern ?? ""), 140)}`.trim()] : [])
  : j.type === "result" ? [`${j.subtype === "success" && !j.is_error ? "끝" : `실패(${j.subtype}) ${cut(String(j.result ?? ""), 300)}`} · ${Math.round(j.duration_ms / 6e4)}분 · ${j.num_turns}턴 · 사용량 $${(+j.total_cost_usd).toFixed(2)} 상당`,
    ...(j.permission_denials?.length ? [`허락이 없어 거절된 작업 ${j.permission_denials.length}개 — .env의 CLAUDE_ARGS(권한 방식)를 확인해 주세요`] : [])] : [];

if (process.argv.includes("--check")) {
  assert.deepEqual(range("bytes=0-99", 1000), [0, 99]); assert.deepEqual(range("bytes=900-", 1000), [900, 999]); assert.deepEqual(range("bytes=-100", 1000), [900, 999]);
  assert.deepEqual(range(undefined, 10), [0, 9]); assert.equal(range("bytes=2000-", 1000), null);
  assert.deepEqual(say({ type: "assistant", message: { content: [{ type: "text", text: " 녹화합니다 " }, { type: "tool_use", name: "Bash", input: { command: "node make.mjs", description: "릴스 렌더" } }] } }), ["녹화합니다", "▸ Bash 릴스 렌더"]);
  assert.match(say({ type: "result", subtype: "success", is_error: false, duration_ms: 1.8e6, num_turns: 90, total_cost_usd: 12.3 })[0], /^끝 · 30분 · 90턴/);
  assert.equal(say({ type: "result", subtype: "success", duration_ms: 0, num_turns: 1, total_cost_usd: 0, permission_denials: [{}] }).length, 2); assert.deepEqual(say({ type: "system" }), []);
  console.log("check ok"); process.exit(0);
}

// 한 번에 한 작업만(만들기 또는 올리기). 창을 닫아도 서버가 계속 돌린다. 진행 줄은 app.log에도 남긴다
let job = null;
const start = (kind, ep, cmd, args, each) => {
  const p = spawn(cmd, args, { cwd: ROOT, detached: true, stdio: ["ignore", "pipe", "pipe"], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("CLAUDE"))) });
  const j = (job = { kind, ep, id: Date.now(), lines: [], done: false, ok: false, kill: () => { try { process.kill(-p.pid); } catch {} } }); // 딸린 프로세스(녹화·렌더)까지 같이 멈춘다
  const log = fs.createWriteStream(path.join(ROOT, "app.log")), add = (s) => { for (const l of [].concat(s)) { j.lines.push(l); log.write(l + "\n"); } };
  const fin = (ok, msg) => { if (j.done) return; j.done = true; j.ok = ok; j.end = Date.now(); add(msg); log.end(); };
  readline.createInterface({ input: p.stdout }).on("line", (l) => add(each(l)));
  readline.createInterface({ input: p.stderr }).on("line", add);
  p.on("error", (e) => fin(false, `— ${cmd} 을(를) 실행하지 못했습니다: ${e.message}`));
  p.on("close", (code) => fin(code === 0, code === 0 ? "— 끝났습니다" : `— 멈췄습니다 (종료 코드 ${code ?? "없음"})`));
};
const make = () => {
  const text = fs.readFileSync(TASK, "utf8").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
  // ponytail: 옵션은 빈칸으로만 나눈다 — 빈칸이 든 값("..."로 묶은 것)은 못 읽는다. 필요해지면 그때 따옴표를 읽는다
  const extra = (env().match(/^\s*CLAUDE_ARGS\s*=\s*(.*)$/m)?.[1] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2").split(/\s+/).filter(Boolean);
  start("make", null, "claude", ["-p", text + NOTE, "--output-format", "stream-json", "--verbose", ...extra], (l) => { try { return say(JSON.parse(l)); } catch { return l; } });
};

let last = Date.now();
const handle = async (req, res) => {
  last = Date.now();
  const u = new URL(req.url, "http://x"), busy = !!job && !job.done, end = (code, s, type = "text/plain; charset=utf-8") => res.writeHead(code, { "content-type": type, "cache-control": "no-store" }).end(s);
  if (req.headers.host !== `127.0.0.1:${PORT}`) return end(403, "이 맥 안에서만 엽니다");
  if (req.method === "GET") {
    if (u.pathname === "/") return end(200, fs.readFileSync(path.join(ROOT, "app.html"), "utf8").replace("__KEY__", KEY), "text/html; charset=utf-8");
    if (u.pathname === "/api/ping") return end(200, "ok");
    if (u.pathname === "/api/state") {
      const n = +u.searchParams.get("id") === job?.id ? +u.searchParams.get("n") || 0 : 0, e = env();
      return end(200, JSON.stringify({ episodes: episodes(), token: /^\s*IG_TOKEN\s*=\s*\S/m.test(e), args: /^\s*CLAUDE_ARGS\s*=\s*\S/m.test(e),
        job: job && { kind: job.kind, ep: job.ep, id: job.id, done: job.done, ok: job.ok, ms: (job.end ?? Date.now()) - job.id, from: n, lines: job.lines.slice(n) } }), "application/json");
    }
    const m = /^\/f\/([^/]+)\/(reel\.mp4|cover\.jpg)$/.exec(u.pathname);
    return m && known(m[1]) && has(m[1], m[2]) ? send(req, res, path.join(EPS, m[1], m[2]), m[2] === "reel.mp4" ? "video/mp4" : "image/jpeg") : end(404, "없음");
  }
  if (req.method !== "POST" || req.headers["x-key"] !== KEY) return end(403, "열려 있는 앱 창에서만 누를 수 있습니다. 창을 새로 고쳐 주세요.");
  let b = ""; for await (const c of req) b += c;
  const ep = json2(b).ep;
  if (u.pathname === "/api/stop") { if (busy) job.kill(); return end(200, "ok"); }
  if (u.pathname === "/api/open" && known(ep)) { spawn("open", [path.join(EPS, ep)]); return end(200, "ok"); }
  if (busy) return end(409, "지금 다른 작업이 돌고 있습니다. 끝난 뒤에 눌러 주세요.");
  if (u.pathname === "/api/make") { make(); return end(200, "ok"); }
  if (u.pathname === "/api/upload" && known(ep)) { start("upload", ep, process.execPath, [path.join(ROOT, "upload.mjs"), path.join("episodes", ep)], (l) => l); return end(200, "ok"); }
  end(404, "없음");
};
const json2 = (s) => { try { return JSON.parse(s) ?? {}; } catch { return {}; } };

http.createServer((req, res) => handle(req, res).catch((e) => { try { res.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end(String(e.message)); } catch {} }))
  .on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `이미 떠 있습니다(또는 ${PORT} 포트를 다른 프로그램이 쓰고 있습니다)` : e.message); process.exit(1); })
  .listen(PORT, "127.0.0.1", () => console.log(`릴스 만들기 앱: http://127.0.0.1:${PORT}`));
// 작업을 한 번도 돌리지 않은 서버는 30분 동안 아무도 안 보면 꺼진다(다음에 앱을 열면 새 코드로 다시 뜬다). 작업을 돌린 서버는 그 결과를 보여 주려고 남는다
setInterval(() => { if (!job && Date.now() - last > 18e5) process.exit(0); }, 6e4);
