#!/usr/bin/env bash
set -euo pipefail
umask 077
tools="$ANDROID_HOME/build-tools/$BUILD_TOOLS"
input=unsigned/aligned.apk
output=out/account-manager-android-universal-release.apk
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
key="$scratch/signing.jks"
verify() {
  local report cert
  report=$("$tools/apksigner" verify --min-sdk-version 23 --verbose --print-certs "$1") || return 1
  for scheme in v1 v2 v3; do
    grep -E "^Verified using $scheme scheme .*: true$" <<<"$report" || return 1
  done
  cert=$(sed -n 's/^Signer #1 certificate SHA-256 digest: //p' <<<"$report")
  echo "release signing expected=$2 actual=$cert"
  [[ "$cert" == "$2" ]] && grep -q '^Number of signers: 1$' <<<"$report"
}
if [[ "$1" == inspect ]]; then
  mkdir unsigned
  mapfile -t apks < <(find src-tauri/gen/android/app/build/outputs/apk -path '*/release/*.apk')
  [[ ${#apks[@]} == 1 && ${apks[0]} == *-unsigned.apk ]]
  "$tools/zipalign" -P 16 4 "${apks[0]}" "$input"
  "$tools/zipalign" -c -P 16 4 "$input"
  unzip -tq "$input"
  # Zip alignment and the load segment alignment of each ARM64 library are independent.
  python3 - "$input" <<'PYTHON'
import struct, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as apk:
    libs = [i for i in apk.infolist() if i.filename.startswith("lib/arm64-v8a/") and i.filename.endswith(".so")]
    if not libs:
        raise SystemExit("Missing ARM64 libraries")
    for info in libs:
        data = apk.read(info)
        offset, = struct.unpack_from("<Q", data, 32)
        size, count = struct.unpack_from("<HH", data, 54)
        headers = [struct.unpack_from("<IIQQQQQQ", data, offset + i * size) for i in range(count)]
        aligns = [h[-1] for h in headers if h[0] == 1]
        print(f"ELF {info.filename}: compress={info.compress_type} PT_LOAD aligns={aligns}")
        if not aligns or min(aligns) < 16384:
            raise SystemExit(f"16 KB alignment check failed for {info.filename}")
PYTHON
  unzip -q "$input" 'assets/legal/*' -d "$scratch"
  diff -r src-tauri/legal "$scratch/assets/legal"
  badging=$("$tools/aapt" dump badging "$input")
  package=io.github.z_m_huang.diehao
  grep -F "package: name='$package' versionCode='$DIEHAO_BUILD' versionName='$VERSION'" <<<"$badging"
  grep -F "launchable-activity: name='$package.MainActivity'" <<<"$badging"
  grep -F "application-label:'Diehao'" <<<"$badging"
  grep -F "application-label-zh:'叠号'" <<<"$badging"
  grep -Fx "native-code: 'arm64-v8a'" <<<"$badging"
  if grep -q 'application-debuggable' <<<"$badging"; then exit 1; fi
  manifest=$("$tools/aapt" dump xmltree "$input" AndroidManifest.xml)
  for suffix in fileprovider downloadprovider; do grep -F "$package.$suffix" <<<"$manifest"; done
  if "$tools/apksigner" verify "$input" >"$scratch/log" 2>&1; then exit 1; fi
  grep -E 'Missing META-INF/MANIFEST.MF|No (JAR )?signatures|No (JAR )?signers|No APK Signature Scheme' "$scratch/log"
  sha256sum "$input"
  wc -c "$input"
  export ANDROID_KEY_ALIAS=fixture ANDROID_KEYSTORE_PASSWORD=disposable ANDROID_KEY_PASSWORD=disposable
  keytool -genkeypair -keystore "$key" -alias fixture -keyalg RSA -validity 1 -dname CN=fixture -storepass disposable
  ANDROID_CERT_SHA256=$(keytool -exportcert -keystore "$key" -alias fixture -storepass disposable | sha256sum | cut -d' ' -f1)
  output="$scratch/test.apk"
else
  [[ "$1" == sign ]]
  node scripts/release/prepare.mjs keys
  printf %s "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$key"
fi
"$tools/apksigner" sign --ks "$key" --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false --out "$output" "$input"
verify "$output" "$ANDROID_CERT_SHA256"
if [[ "$1" == inspect ]]; then
  if verify "$output" "$(printf '0%.0s' {1..64})"; then exit 1; fi
  head -c 512 "$output" > "$scratch/bad.apk"
  if verify "$scratch/bad.apk" "$ANDROID_CERT_SHA256"; then exit 1; fi
  echo 'release invalid copies rejected, fixture discarded on exit'
fi
