# Build from source and contribute

[Home](../../README.md) · [简体中文](README.zh-CN.md)

Install Node.js 22+, stable Rust 1.90+ and [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/). Clone this fork and run from its root.

```sh
npm ci
npm run tauri -- dev
```

For desktop bundles run `node scripts/fetch-sing-box.mjs` then `npm run tauri -- build --config src-tauri/tauri.desktop.conf.json` on the target system. Mobile requires Go 1.25 and the native SDK. Start in a fresh checkout if generated projects have the previous identifier. Use `npm run tauri -- android init` and `npm run tauri -- android build --apk --target aarch64` with Android SDK 36 and NDK 28. On macOS install Xcode and XcodeGen and run `bash scripts/build-ios-ipa.sh`.

## Contribute upstream

Start from a clean checkout. Set `FEATURE_COMMIT` to the selected feature SHA. Inspect the entire diff before opening a PR. Keep fork docs, identity and workflows out. To pull upstream changes into the fork, merge the fetched SHA on a new branch off origin/main and review it in a fork PR.

```sh
git fetch --no-tags https://github.com/ldjx7/multi-agent-account-manager.git main
git switch -c upstream/my-change FETCH_HEAD
git cherry-pick "$FEATURE_COMMIT"
git diff FETCH_HEAD...HEAD
```

Adapted from ldjx7’s documentation by Z-M-Huang for the independent Diehao fork.
