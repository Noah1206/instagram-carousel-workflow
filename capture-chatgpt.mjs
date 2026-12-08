// 실제 챗GPT 화면 찍기 — ego lite(ego-browser) 전용. `shot` 장면에 넣을 화면 두 장과 좌표를 만든다.
//   chatgpt.png        답이 다 나온 화면 (입력창은 비어 있음)
//   chatgpt-typed.png  같은 화면에서 입력창에 PROMPT를 다시 쳐 둔 모습 (보내지 않음)
// make.mjs가 이 두 장으로 "글자를 친다 → 보낸다 → 말풍선 → 답이 채워진다"를 그린다 (STYLE.md 4장 "실제 화면 찍기").
// 사용(샌드박스 밖). ego lite의 nodejs는 환경변수를 넘겨받지 않으므로 첫 줄에 값을 붙여서 넣는다:
//   { echo "const OUT = '$PWD/episodes/<날짜>/media', PROMPT = '가게 예시 부탁 문장', START = '';"; cat capture-chatgpt.mjs; } | ego-browser nodejs
// START가 비어 있으면 임시 채팅(기록이 남지 않는다). 가게 정보를 넣어 둔 프로젝트에서 찍으려면 그 프로젝트 주소를 넣는다(그 프로젝트에 대화가 하나 남는다).
// PROMPT는 입력창 한 줄에 들어가는 짧은 문장으로, 실제 손님·가게·개인 정보 없이 지어낸 예시만 쓴다. 저장된 그림 두 장은 반드시 열어서 개인 정보가 없는지 확인한다.
// 끝나면 shot 장면에 붙여 넣을 값(JSON 한 줄)을 찍어 준다. 다 쓴 작업 공간은 따로 finish({ keep: [] })로 닫는다.
const fs = await import("node:fs");
const W = 430, K = 3, TOP = 68; // 휴대폰 폭이라 사이드바(계정 이름·지난 대화 제목)가 안 나온다. 그림은 3배(폭 1290px). TOP = 말풍선 윗변을 둘 자리(css px, 머리줄 52 + 16)
fs.mkdirSync(OUT, { recursive: true });
const task = await taskSpace("reels-collect");
const page = (await task.pages())[0] ?? (await task.newPage());
console.log({ taskSpaceId: task.spaceId });
const size = async (h) => { await page.cdp("Emulation.setDeviceMetricsOverride", { width: W, height: h, deviceScaleFactor: K, mobile: false }); await page.waitForTimeout(600); }; // 스크립트가 끝나면 풀리므로 찍기까지 한 번에 한다
// 화면 안에서 재는 함수. "focus" = 입력창에 커서를 둔다. { top } = 말풍선 윗변이 top에 오게 대화를 내린다. 늘 얹히는 단추를 숨기고 좌표(css px)를 돌려준다
const look = (act = null) => page.evaluate((act) => { // evaluate 인자는 JSON이어야 해서 빈 값은 null
  const q = (s) => document.querySelector(s), box = (el) => el?.getBoundingClientRect(), R = (r) => (r ? [r.x, r.y, r.width, r.height] : null);
  const pm = q("#prompt-textarea") ?? q("form div.ProseMirror"); // 답 카드('글쓰기')도 ProseMirror라서 입력창은 꼭 form 안의 것으로 고른다
  if (!pm?.closest("form")) return null;
  if (act === "focus") return pm.focus(), true;
  const bub = [...document.querySelectorAll('[data-user-message-bubble="true"]')].at(-1);
  const ans = q('main [data-testid="chatgpt-writing-block"]') ?? q("main [data-dil-response]"); // '글쓰기' 카드가 있으면 카드, 없으면 답 글 전체
  const sc = q(".thread-scroll-container");
  if (act?.top != null && bub && sc) sc.scrollTop += box(bub).top - act.top;
  let card = pm; // 입력창 카드 = 입력 칸을 감싼 둥근 상자
  while (card.tagName !== "FORM" && !(parseFloat(getComputedStyle(card).borderRadius) > 8 && box(card).width > 300)) card = card.parentElement;
  for (const el of document.querySelectorAll("a, button")) if (el.innerText?.trim() === "업그레이드") el.style.display = "none";
  for (let y = box(card).top - 60; y < box(card).top; y += 10) { const b = document.elementFromPoint(innerWidth / 2, y)?.closest("button"); if (b && !b.closest("form") && box(b).width < 60) b.style.visibility = "hidden"; } // 답 위에 뜨는 '아래로 가기' 단추
  const rg = document.createRange();
  rg.selectNodeContents(pm.querySelector("p") ?? pm); // 문단 안의 글자만 고른다 (입력 칸 전체를 고르면 폭이 칸 폭으로 나온다)
  const round = ans && [ans, ...ans.querySelectorAll("*")].find((el) => parseFloat(getComputedStyle(el).borderRadius) > 8 && box(el).width > box(ans).width - 2);
  return {
    ink: Math.max(0, ...[...document.querySelectorAll("header svg")].map(box).filter((r) => r.width && r.top < 52).map((r) => r.bottom)) || 36, // 머리줄 아이콘의 아랫변
    bub: R(box(bub)), ans: R(box(ans)), rad: round ? parseFloat(getComputedStyle(round).borderRadius) : 0,
    card: R(box(card)), text: R(rg.getBoundingClientRect()), send: R(box([...pm.closest("form").querySelectorAll("button")].at(-1))),
    typed: pm.innerText.trim().length, reply: ans?.innerText ?? "", busy: !!q('[data-testid="stop-button"], button[aria-label*="중지"], button[aria-label*="Stop"]'),
  };
}, act);
const type = async () => { if (!(await look("focus"))) throw new Error("입력창을 찾지 못했습니다 (로그인 확인)"); await page.keyboard.insertText(PROMPT); await page.waitForTimeout(700); };
const snap = async (name) => { // 자리를 맞추고, 커서 깜빡임이 찍히지 않게 포커스를 뺀 뒤 찍는다
  await look({ top: TOP });
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(500);
  const m = await look({ top: TOP });
  fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from((await page.cdp("Page.captureScreenshot", { format: "png" })).data, "base64"));
  return m;
};
let H = 860;
await size(H);
try {
  await page.goto(START || "https://chatgpt.com/?temporary-chat=true");
  await page.waitForTimeout(4000);
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "계속")?.click()); // "임시 채팅" 안내창이 뜨면 닫는다
  await page.waitForSelector("form div.ProseMirror", { timeout: 20000 }); // 새 채팅 화면의 입력창에는 #prompt-textarea가 없다
  await type();
  await page.keyboard.press("Enter");
  let m, prev = "", same = 0; // 답 글자가 4.5초 동안 그대로이고 '중지' 단추가 없으면 답이 끝난 것
  for (let i = 0; i < 60 && same < 3; i++) {
    await page.waitForTimeout(1500);
    m = await look();
    same = m && !m.busy && m.reply.length > 20 && m.reply === prev ? same + 1 : 0;
    prev = m?.reply ?? "";
  }
  if (same < 3) throw new Error("답이 끝나지 않았습니다 (로그인·사용 한도 확인)");
  // 머리줄 + 말풍선 + 답 + 입력창이 빈틈 없이 들어가는 높이로 창을 맞춘다 (답 아랫변과 입력창 사이 6px)
  for (let i = 0, slack = 9; i < 6 && (slack < 0 || slack > 2); i++) {
    m = await look({ top: TOP });
    slack = m.card[1] - (m.ans[1] + m.ans[3]) - 6;
    if (slack < 0 || slack > 2) await size((H = Math.round(H - slack)));
    if (H > 900) throw new Error(`답이 너무 깁니다 (필요한 높이 ${H}px). PROMPT에 "세 줄로" 같은 길이 조건을 넣으세요.`);
  }
  const a = await snap("chatgpt");
  await type();
  const b = await snap("chatgpt-typed");
  await look("focus"); // 초안이 남지 않게 입력창을 비운다 (보내지 않는다)
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(400);
  console.log("비운 뒤 입력창 글자 수:", (await look()).typed);
  if (a.typed || Math.abs(a.card[1] - b.card[1]) > 0.5 || Math.abs(a.card[3] - b.card[3]) > 0.5) throw new Error("두 화면의 입력창 자리가 다릅니다. PROMPT가 한 줄에 들어가게 더 짧게 쓰세요.");
  if (b.ans[1] + b.ans[3] > b.card[1] || b.bub[1] < b.ink) throw new Error("말풍선이나 답이 화면 밖으로 나갔습니다: " + JSON.stringify({ H, bub: b.bub, ans: b.ans, card: b.card }));
  const px = (r) => r.map((v) => Math.round(v * K));
  console.log("창 높이:", H, "· shot 장면에 넣을 값:\n" + JSON.stringify({ type: "shot", src: "media/chatgpt.png", typed: "media/chatgpt-typed.png", prompt: PROMPT, thread: [Math.round((b.ink + 3) * K), Math.round(b.card[1] * K) - 5], input: px(b.card), text: px(b.text), send: px([b.send[0] + b.send[2] / 2, b.send[1] + b.send[3] / 2]), ask: px(b.bub), answer: [...px(b.ans), Math.round(b.rad * K)] }));
  console.log("답:", b.reply.slice(0, 300));
} finally {
  await page.cdp("Emulation.clearDeviceMetricsOverride", {});
}
