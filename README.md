# 인스타그램 캐러셀 작업 흐름 (Claude Code용)

주제 하나를 주면 Claude Code가 공식 영상과 화면을 모아 인스타그램 캐러셀(4:5, 장마다 영상)과 게시글을 만들고, 사용자가 "올려"라고 하면 브라우저로 올리는 작업 흐름입니다. [@prismline.ai](https://www.instagram.com/prismline.ai/) 계정을 만들면서 쓴 코드와 규칙입니다.

## 쓰는 법

Claude Code에 이렇게 말합니다.

```text
<이 저장소 주소> 를 받아서 CLAUDE.md대로, "<주제>"로 인스타 캐러셀을 만들어 줘. 내 계정은 @<계정>이야.
```

Claude가 [CLAUDE.md](CLAUDE.md)를 읽고 그 순서대로 진행합니다.

## 준비물

- macOS 또는 Windows (글 그림은 맥에서는 Swift · WebKit으로, 윈도우에서는 기본으로 깔린 Edge로 그립니다)
- Node.js 20 이상, ffmpeg. 맥은 Xcode 명령줄 도구(`swift`)도, 윈도우는 Git for Windows(Git Bash)도
- 윈도우에서 Edge · Chrome이 기본 위치에 없으면 환경 변수 `CAROUSEL_BROWSER`에 실행 파일 경로를 넣습니다
- 윈도우 쪽은 같은 경로(크롬 headless)를 맥에서 돌려 결과가 같은 것만 확인했습니다. 윈도우 기기에서 직접 돌려 보지는 못했습니다
- [Claude Code](https://claude.com/claude-code)
- ego lite 브라우저와 `ego-browser` 명령 — 조사, 화면 수집, 인스타 올리기에 씁니다. 인스타 로그인은 직접 해 두어야 합니다.

## 직접 돌려 보기

```bash
node carousel.mjs examples/pickle/carousel.json
```

본보기의 영상 파일(`media/official/*.webm`)은 저장소에 없습니다. 피클 공식 사이트의 영상이라 다시 나눠 주지 않습니다. `tools/find-videos.mjs`로 주소를 찾아 받은 뒤 돌리면 됩니다.

## 들어 있는 것

| 파일 | 하는 일 |
|---|---|
| `carousel.mjs` | `carousel.json` → `slides/01…` (표지, 본문 장 영상, 정리 장) |
| `cover-snap.swift` | HTML 한 장을 png로 (맥. 윈도우는 `carousel.mjs`가 Edge를 직접 부릅니다) |
| `tools/find-videos.mjs` | 공식 사이트의 영상 주소 찾기 |
| `tools/rec.mjs` | 공식 페이지 화면 찍기 |
| `tools/slide-frames.mjs` | 레퍼런스 캐러셀의 장 영상을 0.5초 간격으로 재기 |
| `tools/ig-carousel.mjs` | 인스타 웹으로 캐러셀 올리기(네 단계) |
| `STYLE.md` | 규칙과 근거. 11장이 캐러셀 |
| `make.mjs` 등 | 릴스용 코드(자료 파일은 없음) |

## 들어 있지 않은 것

음원, 목소리, 수집한 영상, 만든 결과물, 레퍼런스 계정의 영상과 캡처, 계정 로고, `.env`는 올리지 않았습니다.

## 알아둘 것

- 인스타 올리기는 공식 API가 아니라 웹 화면을 대신 누르는 방식입니다. 인스타 화면이 바뀌면 고쳐야 합니다. 공식 API로 올리는 `upload.mjs`는 릴스용이고 토큰(`IG_TOKEN`)이 필요합니다.
- 다른 사람의 영상·문장·그림을 가져다 쓰지 않습니다. 제품을 만든 곳의 공식 자료만 쓰고 출처를 적습니다.
- 글꼴은 Paperlogy입니다(`reel/assets/fonts/`). 사용 조건은 글꼴 배포처에서 확인하세요.
