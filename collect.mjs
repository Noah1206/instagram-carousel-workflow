// 레퍼런스 릴스 수집 — ego lite(ego-browser) 전용. Brave 등 다른 브라우저로 돌리지 말 것
// 조회수·좋아요·댓글·캡션을 references/meta.json에 합치고, 영상을 references/videos/에 저장한다
// 사용(프로젝트 폴더에서, 샌드박스 밖). ego lite의 nodejs는 환경변수·현재 폴더를 넘겨받지 않으므로 첫 줄에 값을 붙여서 넣는다:
//   { echo "const ROOT = '$PWD', REELS = 'clauder.kr/DfcbtGBhZSu 85hyung/DeDhFoLyb2R';"; cat collect.mjs; } | ego-browser nodejs
// 후보 찾기는 손으로: https://www.instagram.com/explore/search/keyword/?q=<짧은 키워드> 와 계정의 /<user>/reels/ (타일에 조회수 표시)
const fs = await import("node:fs/promises");
const dir = ROOT + "/references";
const metaPath = dir + "/meta.json";
const meta = JSON.parse(await fs.readFile(metaPath, "utf8")); // 없으면 여기서 멈춤 = 프로젝트 폴더가 아님
const items = REELS.split(/\s+/).filter(Boolean).map((s) => s.split("/"));
if (!items.length || items.some((x) => x.length !== 2)) throw new Error("REELS = '계정/릴스코드 계정/릴스코드' 형식으로 주세요");

const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const toId = (c) => { let n = 0n; for (const ch of c) n = n * 64n + BigInt(A.indexOf(ch)); return n.toString(); }; // 릴스 코드 → 미디어 id

const task = await taskSpace("reels-collect");
const page = task.page("p1");
await page.goto("https://www.instagram.com/");
for (const [u, c] of items) {
  try {
    const r = await page.fetch("https://www.instagram.com/api/v1/media/" + toId(c) + "/info/", { headers: { "x-ig-app-id": "936619743392459" }, timeout: 20000 });
    if (!r.ok) { console.log(c, "HTTP", r.status, r.body.slice(0, 120)); continue; }
    const it = JSON.parse(r.body).items[0];
    const row = { user: u, code: c, url: "https://www.instagram.com/reel/" + c + "/", duration: it.video_duration, plays: it.play_count ?? it.ig_play_count, likes: it.like_count, comments: it.comment_count, taken_at: new Date(it.taken_at * 1000).toISOString().slice(0, 10), caption: it.caption?.text || "", file: null };
    const v = (it.video_versions || []).sort((a, b) => (a.width || 0) - (b.width || 0))[0]; // 가장 작은 해상도(분석용으로 충분)
    if (v) {
      const name = u + "_" + c + ".mp4";
      const d = await page.fetch(v.url, { saveAs: dir + "/videos/" + name, timeout: 90000 });
      row.file = d.ok ? name : "HTTP " + d.status;
    }
    const i = meta.findIndex((m) => m.code === c);
    i < 0 ? meta.push(row) : (meta[i] = row);
    console.log(JSON.stringify({ ...row, caption: row.caption.slice(0, 60) }));
    await page.waitForTimeout(1500); // 계정 보호: 천천히
  } catch (e) { console.log(c + " ERR " + String(e).slice(0, 160)); }
}
await fs.writeFile(metaPath, JSON.stringify(meta, null, 2));
await task.finish({ keep: [] });
