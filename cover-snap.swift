// 표지 HTML 한 장을 1080×1920 화면으로 그려 PNG로 저장한다 (맥 기본 WebKit — 내려받은 크롬에 기대지 않는다). cover.mjs가 부른다: swift cover-snap.swift <c.html> <out.png>
import WebKit
let url = URL(fileURLWithPath: CommandLine.arguments[1]), out = URL(fileURLWithPath: CommandLine.arguments[2])
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
final class D: NSObject, WKNavigationDelegate {
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
      let c = WKSnapshotConfiguration(); c.rect = CGRect(x: 0, y: 0, width: 1080, height: 1920)
      w.takeSnapshot(with: c) { img, err in
        guard let cg = img?.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let png = NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:]) else { print("실패: \(String(describing: err))"); exit(1) }
        try! png.write(to: out); print("\(cg.width)x\(cg.height)"); exit(0)
      }
    }
  }
  func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { print("실패: \(e)"); exit(1) }
}
let w = WKWebView(frame: CGRect(x: 0, y: 0, width: 1080, height: 1920))
let win = NSWindow(contentRect: w.frame, styleMask: [.borderless], backing: .buffered, defer: false)
win.contentView = w
let d = D(); w.navigationDelegate = d
w.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
DispatchQueue.main.asyncAfter(deadline: .now() + 30) { print("시간 초과"); exit(1) }
app.run()
