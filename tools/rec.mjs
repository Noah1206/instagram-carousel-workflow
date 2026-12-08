// 캐러셀용 페이지 화면 찍기(ego lite). 로그인 없이 보이는 공식 페이지만. 폭 540 화면을 2배로 찍어 1080px 폭, 높이 = 폭 × HR(0.8이면 캐러셀 칸 5:4 그대로)
//   { echo 'globalThis.EP="/절대/경로/episodes/폴더/"; globalThis.SHOTS=[["이름","https://…","화면에서 찾을 글",위로 띄울 px,HR]];'; cat tools/rec.mjs; } | ego-browser nodejs
// 결과: EP/media/이름.jpg
const fs = await import("node:fs/promises"); const EP = globalThis.EP, SHOTS = globalThis.SHOTS; if (!EP || !SHOTS) throw new Error("EP · SHOTS가 필요합니다");
await fs.mkdir(EP + "media", { recursive: true });
const W = 540, task = await taskSpace(globalThis.SPACE ?? "carousel-page-shots"); const page = task.page("p1"); const out = {};
try {
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: W, height: 1100, deviceScaleFactor: 2, mobile: true });
  await page.cdp("Emulation.setScrollbarsHidden", { hidden: true });
  let at = "";
  for (const [name, url, what, up, hr] of SHOTS.filter((s) => !globalThis.PICK || globalThis.PICK.includes(s[0]))) {
    const H = W * hr; await page.cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: true });
    if (url !== at) { await page.goto(url, { timeout: 60000 }); await page.waitForTimeout(6000); at = url; }
    // 이 사이트는 고정 요소를 숨기거나 미리 굴리면 배치가 깨진다 → 그대로 두고 찾은 글 자리로 창만 굴려 보이는 화면을 찍는다
    const y = await page.evaluate((what) => { scrollTo(0, 0); const e = [...document.querySelectorAll("h1,h2,h3,h4,h5,p,span,strong,div,li,dt")].filter((x) => { const b = x.getBoundingClientRect(); return b.width > 20 && b.height > 8 && (x.innerText || "").includes(what); }).sort((p, q) => (/^H[12]$/.test(q.tagName) - /^H[12]$/.test(p.tagName)) || p.innerText.length - q.innerText.length)[0]; return e ? e.getBoundingClientRect().y : null; }, what);
    if (y == null) { out[name] = "못 찾음: " + what; continue; }
    await page.evaluate((t) => scrollTo({ top: t, behavior: "instant" }), Math.max(0, y - up)); await page.waitForTimeout(1500);
    const shot = await page.cdp("Page.captureScreenshot", { format: "jpeg", quality: 94 });
    await fs.writeFile(`${EP}media/${name}.jpg`, Buffer.from(shot.data, "base64")); out[name] = H;
  }
  await page.cdp("Emulation.clearDeviceMetricsOverride", {});
} catch (e) { out.err = String(e?.stack ?? e).slice(0, 500); }
console.log(JSON.stringify(out)); if (!globalThis.KEEP) await task.finish({ keep: [] });
