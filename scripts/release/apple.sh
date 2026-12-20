#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
inspect() {
  local plist="$1/Info.plist"
  [[ $(plutil -extract CFBundleIdentifier raw "$plist") == io.github.z-m-huang.diehao ]]
  [[ $(plutil -extract CFBundleVersion raw "$plist") == "$((DIEHAO_BUILD/10000)).$((DIEHAO_BUILD/100%100)).$((DIEHAO_BUILD%100))" ]]
  [[ $(plutil -extract CFBundleShortVersionString raw "$plist") == "$VERSION" ]]
  echo "release Apple identity verified $VERSION $DIEHAO_BUILD"
}
if [[ "$1" == ios ]]; then
  cp src-tauri/target/ios/account-manager-ios-unsigned.ipa out/
  unzip -q out/*.ipa -d "$tmp"
  apps=("$tmp"/Payload/*.app)
  [[ ${#apps[@]} == 1 && ! -e "${apps[0]}/_CodeSignature" ]]
  inspect "${apps[0]}"
  [[ $(plutil -extract CFBundleDisplayName raw "${apps[0]}/Info.plist") == 'Diehao Fork' ]]
  diff -r src-tauri/legal "${apps[0]}/legal"
  exit
fi
name='Diehao Fork.app'
dir=src-tauri/target/universal-apple-darwin/release/bundle/macos
app="$dir/$name"
codesign --force --deep --sign - "$app"
mkdir "$tmp/archive" "$tmp/stage"
COPYFILE_DISABLE=1 tar -czf out/account-manager-macos-universal.app.tar.gz -C "$dir" "$name"
tar -xzf out/*.tar.gz -C "$tmp/archive"
cp -R "$app" "$tmp/stage/"
ln -s /Applications "$tmp/stage/Applications"
# hdiutil can underestimate the temporary writable volume when copying a signed app.
size_kib=$(du -sk "$app" | cut -f1)
df -h "$tmp" out
echo "release DMG payload_kib=$size_kib headroom_mib=128"
hdiutil create -size "$((size_kib + 128 * 1024))k" -fs HFS+ -volname "Diehao Fork" \
  -srcfolder "$tmp/stage" -format UDZO out/account-manager-macos-universal.dmg
hdiutil attach -readonly -nobrowse -mountpoint "$tmp/mounted" out/*.dmg
trap 'hdiutil detach "$tmp/mounted" && rm -rf "$tmp"' EXIT
for location in archive mounted; do
  apps=("$tmp/$location"/*.app)
  [[ ${#apps[@]} == 1 ]]
  contents="$tmp/$location/$name/Contents"
  inspect "$contents"
  codesign --verify --deep --strict "$tmp/$location/$name"
  lipo "$contents/MacOS/diehao-fork" -verify_arch arm64 x86_64
  diff -r src-tauri/legal "$contents/Resources/legal"
done
