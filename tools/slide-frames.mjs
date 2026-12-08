// 레퍼런스 캐러셀의 장 영상을 0.5초 간격으로 읽어 모눈 그림으로 저장(ego lite, 인스타 로그인 상태). '다음'만 누른다(좋아요 · 댓글 · 팔로우 없음). 구조를 재려는 것이고, 남의 영상을 받아 쓰지 않는다
//   { echo 'globalThis.DIR="/절대/경로/"; globalThis.JOBS=[["게시물코드",[1,2,3]]]; globalThis.PARTS=4;'; cat tools/slide-frames.mjs; } | ego-browser nodejs
// 결과: DIR/코드-장-묶음.jpg (묶음 하나 = 5초, 10프레임)
const fs = await import("node:fs/promises"); const DIR = globalThis.DIR; if (!DIR || !globalThis.JOBS) throw new Error("DIR · JOBS가 필요합니다"); await fs.mkdir(DIR, { recursive: true });
const task = await taskSpace(globalThis.SPACE ?? "reference-slide-frames"); const page = task.page("p1"); const out = {};
for (const [code, want] of globalThis.JOBS) {
  try {
    await page.goto(`https://www.instagram.com/p/${code}/`, { timeout: 60000 }); await page.waitForTimeout(7000);
    const clip = await page.evaluate(() => { const b = [...document.querySelectorAll("main img, main video")].map((e) => e.getBoundingClientRect()).filter((b) => b.width > 300 && b.height > 300 && b.x >= 0 && b.x < innerWidth / 2).sort((p, q) => p.y - q.y || p.x - q.x)[0]; return b && { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, innerHeight - b.y) }; });
    for (let n = 1; n <= Math.max(...want); n++) {
      if (want.includes(n)) {
        await page.waitForTimeout(1500);
        for (let part = 0; part < (globalThis.PARTS ?? 4); part++) {
          const r = await page.evaluate(async ([c, t0]) => { const v = [...document.querySelectorAll("video")].find((v) => { const b = v.getBoundingClientRect(); return b.x < c.x + c.width / 2 && b.x + b.width > c.x + c.width / 2 && b.width > 200; }); if (!v) return null; v.pause(); const W = 216, H = 270, cv = document.createElement("canvas"); cv.width = W * 10; cv.height = H; const g = cv.getContext("2d");
            for (let k = 0; k < 10; k++) { const t = t0 + k * 0.5; if (t > v.duration - 0.05) break; await new Promise((ok) => { v.addEventListener("seeked", ok, { once: true }); v.currentTime = t; setTimeout(ok, 1200); }); g.drawImage(v, k * W, 0, W, H); }
            return [v.duration, cv.toDataURL("image/jpeg", 0.8)]; }, [clip, part * 5]);
          if (!r) { out[code + "-" + n] = "영상 없음"; break; }
          await fs.writeFile(`${DIR}${code}-${n}-${part}.jpg`, Buffer.from(r[1].split(",")[1], "base64")); out[code + "-" + n] = r[0];
        }
      }
      const nx = await page.evaluate((c) => { const b = [...document.querySelectorAll('button[aria-label="다음"]')].map((e) => e.getBoundingClientRect()).find((b) => b.x > c.x && b.x < c.x + c.width + 10 && b.y > c.y && b.y < c.y + c.height); return b && [b.x + b.width / 2, b.y + b.height / 2]; }, clip);
      if (!nx) break; await page.mouse.click(nx[0], nx[1], { label: "다음 슬라이드" }); await page.waitForTimeout(900);
    }
  } catch (e) { out[code] = "실패: " + String(e?.message ?? e).slice(0, 200); }
}
console.log("JSON" + JSON.stringify(out)); await task.finish({ keep: [] });
