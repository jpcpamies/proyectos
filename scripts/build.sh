#!/bin/bash
# Development build: compiles Proyectos.app for this Mac and installs it in /Applications.
# Usage: scripts/build.sh [--no-install]
set -euo pipefail
cd "$(dirname "$0")/.."

# The folder ends in .noindex so Spotlight and the Apps launcher never list this copy next to the installed one.
APP="build.noindex/Proyectos.app"
rm -rf "$APP" && mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

swiftc -swift-version 5 -O src/main.swift -o "$APP/Contents/MacOS/Proyectos"
cp src/Info.plist "$APP/Contents/"

# The whole interface is a local web app shown in a WKWebView.
cp -R src/web "$APP/Contents/Resources/web"
# What this build is made of: an app that is open reads it to bring itself up to date without closing.
WEB_SUM=$(find src/web -type f ! -name .DS_Store | LC_ALL=C sort | xargs shasum | shasum | cut -c1-16)
BIN_SUM=$(shasum src/main.swift src/Info.plist | shasum | cut -c1-16)
printf '{"web":"%s","bin":"%s"}\n' "$WEB_SUM" "$BIN_SUM" > "$APP/Contents/Resources/build.json"
find "$APP" -name .DS_Store -delete

# Icon (the family style: white tile, lilac→blue shape, glass details; see icon.swift)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/AppIcon.iconset"
swiftc -swift-version 5 src/icon.swift -o "$TMP/icon"
"$TMP/icon" "$TMP/AppIcon.iconset"
iconutil -c icns "$TMP/AppIcon.iconset" -o "$APP/Contents/Resources/AppIcon.icns"

# Sign with the local self-signed identity (login keychain) so the signature's
# designated requirement stays the same across rebuilds, and macOS keeps the
# permission to read the Documents folder. Falls back to ad hoc.
IDENTITY="Jordi Local Code Signing"
if ! security find-identity -p codesigning | grep -q "\"$IDENTITY\""; then
  echo "warning: '$IDENTITY' not found, signing ad-hoc" >&2
  IDENTITY="-"
fi
codesign --force --sign "$IDENTITY" "$APP"
codesign --verify --strict "$APP"
LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
"$LSREGISTER" -u "$APP" >/dev/null 2>&1 || true

if [ "${1:-}" = "--no-install" ]; then
  echo "Built: $APP"
  exit 0
fi
rm -rf "/Applications/Proyectos.app"
cp -R "$APP" /Applications/
touch "/Applications/Proyectos.app"
"$LSREGISTER" -f "/Applications/Proyectos.app"
echo "Installed: /Applications/Proyectos.app"
