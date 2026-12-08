#!/bin/zsh
# "릴스 만들기.app"을 app/ 안에 만든다(창 = main.swift, 아이콘 = account/logo.png). 만든 뒤 바탕화면으로 복사해 쓴다.
# 프로젝트 폴더를 옮겼거나 main.swift를 고쳤으면 다시 돌린다 — 앱이 프로젝트 폴더 위치를 기억한다(Resources/root.txt). app.mjs · app.html만 고쳤으면 다시 만들 필요 없다
set -e
cd "${0:A:h}/.."
C="app/릴스 만들기.app/Contents"
rm -rf "app/릴스 만들기.app"; mkdir -p "$C/MacOS" "$C/Resources"
swiftc -O app/main.swift -o "$C/MacOS/reels"
pwd > "$C/Resources/root.txt"
I="${TMPDIR:-/tmp}/reels.iconset"; mkdir -p "$I"
for s in 16 32 128 256 512; do
  sips -z $s $s account/logo.png --out "$I/icon_${s}x${s}.png" > /dev/null
  sips -z $((s * 2)) $((s * 2)) account/logo.png --out "$I/icon_${s}x${s}@2x.png" > /dev/null
done
iconutil -c icns "$I" -o "$C/Resources/icon.icns"
cat > "$C/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>릴스 만들기</string>
  <key>CFBundleDisplayName</key><string>릴스 만들기</string>
  <key>CFBundleIdentifier</key><string>ai.prismline.reels-maker</string>
  <key>CFBundleExecutable</key><string>reels</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
codesign --force -s - "app/릴스 만들기.app" 2> /dev/null || true
echo "만들었습니다: $PWD/app/릴스 만들기.app"
