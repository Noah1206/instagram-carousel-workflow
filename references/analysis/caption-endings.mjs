// 게시글 말끝을 꼴별로 세기: node references/analysis/caption-endings.mjs
// "~습니다 / ~어요 / ~나요? / ~세요 / ~죠 / 명사·토막 / 반말"로 나눠 세고, 회사 소식 12편의 말끝 흐름을 찍는다(문장은 찍지 않는다). 기계로 센 어림값.
import fs from "fs";
const R = decodeURIComponent(new URL("../", import.meta.url).pathname);
const all = [...JSON.parse(fs.readFileSync(R + "meta.json", "utf8")).filter((r) => r.user === "trenddalkak.ai"), ...JSON.parse(fs.readFileSync(R + "captions-only.json", "utf8"))];
const NEWS = ["DgFRlytBQ7y", "DdI03VOxK9R", "DcszOmcuwV5", "DYPe5EUpSmk", "DedK7LMyAct", "DfQb-ArJ4tK", "DfMRPeWgZ2W", "Dcfh5JRNQlJ", "Dcd_xTWNsWD", "DamAPAVBeKI", "DYesAb3yfyk", "DXd6pSOjzy5"];
const body = (c) => c.split("\n").filter((l) => !/^\s*(Editor|Source|Video|Created by|Reference|Coo?r?perat|Collaboration|Creator|Character|출처|영상 ・|openai\.com|@|#)/.test(l)).join("\n").replace(/#[^\s#]+/g, "");
const sents = (c) => body(c).split("\n").flatMap((l) => l.split(/(?<=[.?!…])\s+/)).map((s) => s.trim()).filter((s) => [...s.replace(/[^\p{L}\p{N}]/gu, "")].length >= 2);
const tail = (s) => s.replace(/[\s\p{Extended_Pictographic}️‍"”“’'‘)\]>.!?…~ㅋㅎㅠㅜ;,:*]+$/u, "");
const jong = (ch) => (ch.charCodeAt(0) - 0xac00) % 28;
const fine = (s) => {
  const t = tail(s), q = /\?/.test(s.slice(-4));
  if (/[가-힣]니다$/.test(t) && jong(t[t.length - 3]) === 17) return "~습니다";
  if (/[가-힣]니까$/.test(t) && jong(t[t.length - 3]) === 17) return "~습니까?";
  if (/죠$/.test(t)) return q ? "~죠?" : "~죠";
  if (/까요$/.test(t)) return "~까요?";
  if (/나요$/.test(t)) return "~나요?";
  if (/세요$/.test(t)) return q ? "~세요?" : "~세요";
  if (/데요$/.test(t)) return "~는데요";
  if (/네요$/.test(t)) return "~네요";
  if (/(거든요|잖아요)$/.test(t)) return "~거든요/~잖아요";
  if (/요$/.test(t)) return q ? "그 밖 ~요?" : "~어요/~예요";
  if (/[가-힣]다$/.test(t)) return "반말 ~다";
  if (/[가-힣]$/.test(t) && jong(t[t.length - 1]) === 16) return "ㅁ받침(음슴체·명사)";
  if (/(듯|네|지|군|돼|냐|까|라고)$/.test(t)) return "그 밖 반말";
  return "명사·토막";
};
const tally = (caps, name) => {
  const flat = caps.flatMap(sents), k = {};
  flat.forEach((s) => (k[fine(s)] = (k[fine(s)] || 0) + 1));
  console.log(`\n== ${name}: ${caps.length}편, 문장 ${flat.length}개`);
  console.log(Object.entries(k).sort((a, b) => b[1] - a[1]).map(([a, b]) => `${a} ${b}(${Math.round((b / flat.length) * 100)}%)`).join(" · "));
};
const news = all.filter((r) => NEWS.includes(r.code));
tally(news.map((r) => r.caption), "회사 소식 12편");
tally(all.map((r) => r.caption), "계정 전체 60편");
// 편마다 말끝의 흐름(문장은 찍지 않고 말끝 종류만)
console.log("\n== 회사 소식 편마다 말끝 흐름");
for (const r of news) { const S = sents(r.caption); console.log(`${r.code} (${S.length}문장, 본문 ${[...body(r.caption).replace(/\s/g, "")].length}자): ` + S.map(fine).map((x) => x.replace("ㅁ받침(음슴체·명사)", "ㅁ").replace("명사·토막", "명사")).join(" | ")); }
// 편마다 존댓말 아닌 문장의 몫
const share = all.map((r) => { const S = sents(r.caption), n = S.filter((s) => /^(반말|그 밖 반말)/.test(fine(s))).length; return [r.code, S.length, n]; });
console.log("\n반말 '~다'·그 밖 반말 문장이 3할 넘는 편:", share.filter(([, a, b]) => a >= 5 && b / a > 0.3).length, "/ 60 · 하나라도 있는 편:", share.filter(([, , b]) => b > 0).length);
console.log("'~요/~죠'로 끝나는 문장이 하나도 없는 편:", all.filter((r) => !sents(r.caption).some((s) => /(요|죠)$/.test(tail(s)))).length, "/ 60 (회사 소식 12편 중", news.filter((r) => !sents(r.caption).some((s) => /(요|죠)$/.test(tail(s)))).length, ")");
