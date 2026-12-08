// 찍어 둔 프레임 폴더(30fps, 0000.jpg…)에서 0.5초 칸마다 프레임 사이 변화량과 영상 안의 컷 시각을 뽑는다 → 어느 대목을 끊어 쓸지 고르는 근거.
// 실행: node motion-profile.mjs <episodes/…/rec/frames/이름> …   표시: # = 움직임 많음(≥1.5), · = 거의 멈춤(<0.3). 컷 = 한 프레임 변화량 ≥12
// (2026-12-07, 사용자 "짧게 끊어 넘기기" — news.mjs의 "from"은 컷 0.05초 뒤, 움직이는 칸에서 고른다)
import { execFileSync as x } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
for (const dir of process.argv.slice(2)) {
  const name = path.basename(dir), f = path.join(process.env.TMPDIR ?? "/tmp", name + ".df");
  x("/opt/homebrew/bin/ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", path.join(dir, "%04d.jpg"), "-vf", `scale=160:-2,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=${f}`, "-f", "null", "-"]);
  const v = fs.readFileSync(f, "utf8").split("\n").filter((l) => l.startsWith("lavfi")).map((l) => +l.split("=")[1]);
  console.log(name, "프레임", v.length + 1, "| 컷:", v.map((d, i) => [i, d]).filter(([, d]) => d >= 12).map(([i]) => ((i + 1) / 30).toFixed(2)).join(" "));
  let row = "";
  for (let k = 0; k * 15 < v.length; k++) { const s = v.slice(k * 15, k * 15 + 15), a = s.reduce((p, q) => p + q, 0) / s.length; row += `${(k / 2).toFixed(1)}:${a.toFixed(1)}${a < 0.3 ? "·" : a >= 1.5 ? "#" : ""}  ` + (k % 8 === 7 ? "\n" : ""); }
  console.log(row + "\n");
}
