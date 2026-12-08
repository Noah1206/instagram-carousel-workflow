// 게시글 말투 재기: node references/analysis/caption-voice.mjs [견줄 caption.txt]
// 문장 끝(합니다체/해요체/반말·음슴체/명사로 끝)·문장 길이·구어 표지를 센다. 기계로 센 어림값이다(문장 나누기가 완벽하지 않다).
import fs from "fs";
const R = decodeURIComponent(new URL("../", import.meta.url).pathname);
const all = [...JSON.parse(fs.readFileSync(R + "meta.json", "utf8")).filter((r) => r.user === "trenddalkak.ai"), ...JSON.parse(fs.readFileSync(R + "captions-only.json", "utf8"))];
const NEWS = ["DgFRlytBQ7y", "DdI03VOxK9R", "DcszOmcuwV5", "DYPe5EUpSmk", "DedK7LMyAct", "DfQb-ArJ4tK", "DfMRPeWgZ2W", "Dcfh5JRNQlJ", "Dcd_xTWNsWD", "DamAPAVBeKI", "DYesAb3yfyk", "DXd6pSOjzy5"]; // 회사 발표·신제품 소식 12편(내가 고름)
const body = (c) => c.split("\n").filter((l) => !/^\s*(Editor|Source|Video|Created by|Reference|Coo?r?perat|Collaboration|Creator|Character|출처|영상 ・|openai\.com|@|#)/.test(l)).join("\n").replace(/#[^\s#]+/g, "");
const sents = (c) => body(c).split("\n").flatMap((l) => l.split(/(?<=[.?!…])\s+/)).map((s) => s.trim()).filter((s) => [...s.replace(/[^\p{L}\p{N}]/gu, "")].length >= 2);
const tail = (s) => s.replace(/[\s\p{Extended_Pictographic}️‍"”“’'‘)\]>.!?…~ㅋㅎㅠㅜ;,:*]+$/u, "");
const kind = (s) => { const t = tail(s); return /[가-힣](니다|니까)$/.test(t) && (t.charCodeAt(t.length - 3) - 0xac00) % 28 === 17 ? "합니다" : /(요|죠)$/.test(t) ? "해요" : /(듯|[가-힣]다|네|지|군|돼|냐|까|라고|ㄱ)$/.test(t) || (/[가-힣]$/.test(t) && (t.charCodeAt(t.length - 1) - 0xac00) % 28 === 16) ? "반말" : "명사"; };
const len = (s) => [...s.replace(/\s/g, "")].length;
const med = (a) => { a = [...a].sort((x, y) => x - y); return a[Math.floor((a.length - 1) / 2)] ?? 0; };
const FEAT = { "나(저·제가·전)": /(^|[\s(])(저는|저도|제가|전 (?!세계)|저만의|저요|제 )/m, "근데·사실·솔직히": /근데|사실 |솔직히|아니 /, "오히려·결국·그냥·진짜": /오히려|결국|그냥|진짜/, "말줄임(.. …)": /\.\.|…/, "ㅋㅋ·ㅎㅎ": /ㅋㅋ|ㅎㅎ/, "괄호 혼잣말": /\([^)]{4,}\)/, "화살표 →": /→/, "글 중간의 물음": null, "따옴표 속 말": /["“”][^"“”]{4,}["“”]/, "여러분": /여러분/ };
const stat = (caps, name) => {
  const S = caps.map(sents), flat = S.flat(), k = { 합니다: 0, 해요: 0, 반말: 0, 명사: 0 };
  flat.forEach((s) => k[kind(s)]++);
  const L = flat.map(len), pct = (n, d) => Math.round((n / d) * 100) + "%";
  console.log(`\n== ${name} (${caps.length}편, 문장 ${flat.length}개 · 편당 ${med(S.map((x) => x.length))}개)`);
  console.log("문장 끝:", Object.entries(k).map(([a, b]) => `${a} ${pct(b, flat.length)}`).join(" · "));
  console.log(`문장 길이(빈칸 뺀 글자): 중앙 ${med(L)} · 15자 이하 ${pct(L.filter((x) => x <= 15).length, L.length)} · 45자 이상 ${pct(L.filter((x) => x >= 45).length, L.length)} · 편 안에서 가장 짧은/긴 문장 중앙 ${med(S.map((x) => Math.min(...x.map(len))))}/${med(S.map((x) => Math.max(...x.map(len))))}`);
  console.log(`한 편에서 문장 끝이 바뀌는 비율(앞 문장과 다른 끝): ${pct(S.reduce((a, x) => a + x.slice(1).filter((s, i) => kind(s) !== kind(x[i])).length, 0), flat.length - caps.length)}`);
  console.log("들어 있는 편:", Object.entries(FEAT).map(([n, re]) => `${n} ${caps.filter((c, i) => (re ? re.test(body(c)) : S[i].slice(0, -2).some((s) => /\?/.test(s)))).length}/${caps.length}`).join(" · "));
};
stat(all.filter((r) => NEWS.includes(r.code)).map((r) => r.caption), "회사 발표·신제품 소식");
stat(all.map((r) => r.caption), "계정 전체");
if (process.argv[2]) { const c = fs.readFileSync(process.argv[2], "utf8"); stat([c], "견줄 글: " + process.argv[2]); console.log(sents(c).map((s) => `  [${kind(s)} ${len(s)}] ${s}`).join("\n")); }
