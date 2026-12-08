// "릴스 만들기" 앱의 창. 서버(app.mjs)가 안 떠 있으면 띄우고 그 화면을 창 하나에 보여 준다 — 화면과 버튼은 전부 app.mjs · app.html에 있다. 빌드: app/build.sh
import Cocoa
import WebKit

let home = URL(string: "http://127.0.0.1:47815/")! // 포트는 app.mjs의 PORT와 같아야 한다
let root = ((try? String(contentsOfFile: Bundle.main.path(forResource: "root", ofType: "txt") ?? "", encoding: .utf8)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines) // 프로젝트 폴더(build.sh가 적어 둔다)

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate {
  let web = WKWebView(frame: .zero)
  var win: NSWindow!

  func applicationDidFinishLaunching(_ note: Notification) {
    // 메뉴가 없으면 ⌘Q · ⌘C · ⌘R이 듣지 않는다
    let bar = NSMenu(), main = NSMenu(), edit = NSMenu(title: "편집")
    main.addItem(withTitle: "새로 고침", action: #selector(WKWebView.reload(_:)), keyEquivalent: "r")
    main.addItem(withTitle: "릴스 만들기 끝내기", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    edit.addItem(withTitle: "복사", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "전체 선택", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    for m in [main, edit] { let i = NSMenuItem(); i.submenu = m; bar.addItem(i) }
    NSApp.mainMenu = bar

    win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1120, height: 840), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    win.title = "릴스 만들기"; win.contentView = web; web.navigationDelegate = self
    win.center(); win.setFrameAutosaveName("main"); win.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    open(0)
  }

  // 서버가 답하면 화면을 연다. 답이 없으면 한 번 띄우고 0.5초마다 20초까지 기다린다
  func open(_ tries: Int) {
    var req = URLRequest(url: home.appendingPathComponent("api/ping")); req.timeoutInterval = 1
    URLSession.shared.dataTask(with: req) { _, res, _ in
      DispatchQueue.main.async {
        if (res as? HTTPURLResponse)?.statusCode == 200 { self.web.load(URLRequest(url: home)); self.snap(); return }
        if tries == 0 { self.serve() }
        if tries >= 40 { self.web.loadHTMLString("<body style='font:15px -apple-system;padding:40px;background:#0c0c0d;color:#eee'><h3>앱 서버가 뜨지 않았습니다</h3><p>터미널에서 프로젝트 폴더로 가서 <code>node app.mjs</code> 를 실행하면 오류가 보입니다.</p><p>프로젝트 폴더를 옮겼다면 <code>app/build.sh</code> 를 다시 돌려 주세요.</p></body>", baseURL: nil); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.open(tries + 1) }
      }
    }.resume()
  }

  // 로그인 셸을 거쳐야 node · claude · ffmpeg 가 PATH에 잡힌다(아이콘으로 연 앱은 PATH가 거의 비어 있다). 창을 닫아도 서버는 남아 돌던 작업을 마친다
  func serve() {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/zsh")
    p.arguments = ["-lic", "cd \"$1\" && exec node app.mjs", "zsh", root]
    p.standardInput = FileHandle.nullDevice; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
    try? p.run()
  }

  // 확인용: REELS_APP_SNAP=<그림.png> 을 주고 실행 파일을 직접 돌리면 5초 뒤 창 안의 화면을 그 그림으로 남기고 끝낸다(창이 제대로 뜨는지 보는 유일한 검사)
  func snap() {
    guard let out = ProcessInfo.processInfo.environment["REELS_APP_SNAP"] else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 5) {
      self.web.takeSnapshot(with: nil) { img, _ in
        if let t = img?.tiffRepresentation, let png = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { try? png.write(to: URL(fileURLWithPath: out)) }
        NSApp.terminate(nil)
      }
    }
  }

  // 앱 화면 밖으로 나가는 링크(게시물 보기)는 기본 브라우저로 넘긴다
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    if let u = a.request.url, let h = u.host, h != "127.0.0.1" { NSWorkspace.shared.open(u); decisionHandler(.cancel) } else { decisionHandler(.allow) }
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
}

let delegate = App()
NSApplication.shared.delegate = delegate
NSApplication.shared.setActivationPolicy(.regular)
NSApplication.shared.run()
