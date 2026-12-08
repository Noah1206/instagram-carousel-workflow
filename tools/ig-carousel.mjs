// 인스타그램 웹(ego lite에 로그인된 계정)으로 캐러셀을 올린다. 네 단계를 따로 돌리고, 단계마다 출력(JSON)을 읽어 확인한 뒤 다음으로 간다.
//   { echo 'globalThis.EP="/절대/경로/episodes/폴더/"; globalThis.ME="내계정"; globalThis.STEP="open";'; cat tools/ig-carousel.mjs; } | ego-browser nodejs
//   STEP: open(새 게시물 창 + slides/의 파일 넣기) → ratio(4:5 고르기, 확인 그림 EP/upload-check.jpg) → caption(다음 · 다음 · caption.txt 붙여 넣고 글자 수 · 계정 확인) → share(공유하기 누르고 올라간 주소 확인)
//   share는 사용자가 그 게시물을 올리라고 한 뒤에만 돌린다. 로그인 · 비밀번호 입력은 하지 않는다(로그인이 풀려 있으면 멈춘다).
const EP = globalThis.EP, ME = globalThis.ME, STEP = globalThis.STEP; if (!EP || !ME || !STEP) throw new Error("EP · ME · STEP이 필요합니다");
const fs = await import("node:fs/promises");
const task = await taskSpace(globalThis.SPACE ?? "ig-carousel-upload");
const page = task.page("p1");
const at = (sel, text) => page.evaluate(([sel, text]) => {
  const els = [...document.querySelectorAll(sel)].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (!text || (e.innerText || "").trim() === text || e.getAttribute("aria-label") === text); });
  const e = els[els.length - 1]; if (!e) return null; const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, els.length];
}, [sel, text]);
const tap = async (sel, text, label) => { const p = await at(sel, text); if (!p) throw new Error("없음: " + sel + " " + (text || "")); await page.mouse.click(p[0], p[1], { label }); return p; };
const dlg = () => page.evaluate(() => { const d = [...document.querySelectorAll("div[role=dialog]")].pop(); return d ? { text: (d.innerText || "").replace(/\s+/g, " ").slice(0, 260), files: d.querySelectorAll("input[type=file]").length, labels: [...d.querySelectorAll("svg[aria-label]")].map((s) => s.getAttribute("aria-label")).slice(0, 14), media: d.querySelectorAll("video, img, canvas").length } : null; });
const out = {};

const FILES = (await fs.readdir(EP + "slides")).filter((f) => /^\d+\.(jpg|mp4)$/.test(f)).sort();
try {
  if (STEP === "open") {
  await page.goto("https://www.instagram.com/", { timeout: 60000 }); await page.waitForTimeout(5000);
  out.home = await page.evaluate((ME) => ({ url: location.href, loginForm: !!document.querySelector("input[name=username]"), me: !!document.querySelector(`a[href="/${ME}/"]`), newPost: document.querySelectorAll('svg[aria-label="새로운 게시물"]').length }), ME);
  if (out.home.loginForm || !out.home.me || !out.home.newPost) throw new Error("로그인 상태가 아니거나 만들기 단추가 없음");
  await tap('svg[aria-label="새로운 게시물"]', "", "새 게시물 만들기"); await page.waitForTimeout(1500);
  const p = await page.evaluate(() => { const box = (e) => e.getBoundingClientRect(); const live = [...document.querySelectorAll("span,div")].filter((e) => (e.innerText || "").trim() === "라이브 방송" && box(e).width > 0).pop(); const posts = [...document.querySelectorAll('svg[aria-label="게시물"]')].filter((e) => box(e).width > 0).map((e) => [box(e).x + box(e).width / 2, box(e).y + box(e).height / 2]); if (!posts.length) return null; if (!live) return posts[posts.length - 1]; const ly = box(live).y; return posts.filter((q) => q[1] < ly).sort((a, b) => b[1] - a[1])[0] || posts[posts.length - 1]; });
  out.menu = p; if (p) { await page.mouse.click(p[0], p[1], { label: "게시물 고르기" }); await page.waitForTimeout(2000); }
  out.dlg1 = await dlg();
  if (!out.dlg1?.files) throw new Error("파일 넣는 칸이 없음");
  await page.setInputFiles("div[role=dialog] input[type=file]", FILES.map((f) => EP + "slides/" + f)); await page.waitForTimeout(12000);
  out.dlg2 = await dlg();
  } else if (STEP === "ratio") {
  await tap('div[role=dialog] svg[aria-label="자르기 선택"]', "", "자르기 고르기"); await page.waitForTimeout(1200);
  out.ratios = await page.evaluate(() => [...document.querySelectorAll("div[role=dialog] span")].map((s) => (s.innerText || "").trim()).filter((t) => /^(원본|\d+:\d+)$/.test(t)));
  await tap("div[role=dialog] span, div[role=dialog] div[role=button]", "4:5", "4:5 고르기"); await page.waitForTimeout(1200);
  await tap('div[role=dialog] svg[aria-label="미디어 갤러리 열기"]', "", "넣은 파일 목록 열기"); await page.waitForTimeout(1500);
  out.count = await page.evaluate(() => { const d = [...document.querySelectorAll("div[role=dialog]")].pop(); return { del: d.querySelectorAll('svg[aria-label="삭제"]').length, thumbs: [...d.querySelectorAll("div")].filter((e) => { const b = e.getBoundingClientRect(); return Math.abs(b.width - 94) < 3 && Math.abs(b.height - 94) < 3; }).length, labels: [...new Set([...d.querySelectorAll("svg[aria-label]")].map((s) => s.getAttribute("aria-label")))] }; });
  const shot = await page.cdp("Page.captureScreenshot", { format: "jpeg", quality: 60 }); await fs.writeFile(EP + "upload-check.jpg", Buffer.from(shot.data, "base64"));
  } else if (STEP === "caption") {
  const cap = (await fs.readFile(EP + "caption.txt", "utf8")).trim();
  await tap("div[role=dialog] div[role=button]", "다음", "다음"); await page.waitForTimeout(5000);
  out.edit = await dlg();
  await tap("div[role=dialog] div[role=button]", "다음", "다음"); await page.waitForTimeout(5000);
  out.share = await dlg();
  await tap("div[role=dialog] div[contenteditable]", "", "문구 칸 누르기"); await page.waitForTimeout(600);
  await page.keyboard.paste(cap); await page.waitForTimeout(2500);
  const norm = (s) => s.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const got = await page.evaluate(() => document.querySelector("div[role=dialog] div[contenteditable]").innerText);
  const a = norm(got), b = norm(cap);
  out.cap = { want: [...b].length, got: [...a].length, same: a === b, sameNoSpace: a.replace(/\s+/g, "") === b.replace(/\s+/g, ""), head: a.slice(0, 30), tail: a.slice(-40) };
  out.who = await page.evaluate(() => { const d = [...document.querySelectorAll("div[role=dialog]")].pop(); return { account: [...d.querySelectorAll("span")].map((s) => (s.innerText || "").trim()).filter((t) => /^[a-z0-9._]{3,30}$/.test(t)).slice(0, 3), share: [...d.querySelectorAll("div[role=button]")].filter((e) => (e.innerText || "").trim() === "공유하기").length }; });
  } else if (STEP === "share") {
  await tap("div[role=dialog] div[role=button]", "공유하기", "공유하기");
  let t = ""; for (let i = 0; i < 120; i++) { await page.waitForTimeout(2000); t = await page.evaluate(() => [...document.querySelectorAll("div[role=dialog]")].map((d) => (d.innerText || "").replace(/\s+/g, " ").slice(0, 120)).join(" | ")); if (/공유되었습니다|공유할 수 없|오류|문제가 발생|다시 시도/.test(t)) break; }
  out.after = t;
  if (/공유되었습니다/.test(t)) {
    await page.waitForTimeout(3000); await page.goto(`https://www.instagram.com/${ME}/`, { timeout: 60000 }); await page.waitForTimeout(6000);
    out.posts = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href*="/p/"]')].map((a) => a.getAttribute("href")))].slice(0, 3));
    if (out.posts[0]) { await page.goto("https://www.instagram.com" + out.posts[0], { timeout: 60000 }); await page.waitForTimeout(6000);
      out.post = await page.evaluate(() => ({ url: location.href, og: (document.querySelector('meta[property="og:description"]')?.content || "").slice(0, 110), next: document.querySelectorAll('button[aria-label="다음"]').length, video: document.querySelectorAll("main video").length })); }
  }
  } else throw new Error("STEP은 open | ratio | caption | share");
} catch (e) { out.err = String(e?.message ?? e).slice(0, 300); }
console.log(JSON.stringify({ spaceId: task.spaceId, ...out }));
if (STEP === "share" || out.err) await task.finish({ keep: [] });
