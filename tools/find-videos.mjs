// 공식 사이트 페이지에 있는 <video> 주소를 찾는다(ego lite). 제품 시연 영상을 캐러셀 위 칸에 쓰려고
//   { echo 'globalThis.URLS=["https://…"];'; cat tools/find-videos.mjs; } | ego-browser nodejs
// 나온 주소는 curl로 EP/media/official/ 에 받는다. 남의(다른 크리에이터의) 영상은 받지 않는다 — 그 제품을 만든 곳의 공식 영상만
const task = await taskSpace(globalThis.SPACE ?? "official-videos"); const page = task.page("p1"); const out = {};
for (const u of globalThis.URLS) {
  try {
    await page.goto(u, { timeout: 60000 }); await page.waitForTimeout(5000);
    const sh = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < sh; y += 800) { await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(300); }
    out[u] = await page.evaluate(() => [...new Map([...document.querySelectorAll("video")].map((v) => [v.currentSrc || v.src || v.querySelector("source")?.src || "", [v.videoWidth + "x" + v.videoHeight, Math.round(v.duration * 10) / 10]])).entries()].filter(([s]) => s && !s.startsWith("blob:")));
  } catch (e) { out[u] = String(e?.message ?? e).slice(0, 200); }
}
console.log(JSON.stringify(out, null, 1)); await task.finish({ keep: [] });
