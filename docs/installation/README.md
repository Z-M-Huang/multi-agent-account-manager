# Installation and upgrades

[Home](../../README.md) · [简体中文](README.zh-CN.md)

Use [fork releases](https://github.com/Z-M-Huang/multi-agent-account-manager/releases) and compare your file’s SHA-256 with the release checksums. If the OS raises a warning, verify the source and signer before proceeding.

- **Windows 10/11 x64** — Run the setup EXE. You need WebView2. Choose an empty folder or the existing fork directory.
- **macOS 14+** — Open the universal DMG and drag Diehao Fork.app into Applications. The tar archive is for updates.
- **Android 7+ ARM64** — Use the signed release APK. “Universal” in its filename is historical. Update Android System WebView for multi-profile support. Unsigned CI packages cannot be installed directly.
- **iOS** — Self-sign the unsigned IPA with a consistent personal identity. Use iOS 17+ for separate WebKit stores. Signing with another ID may create a new installation.
- **Chrome or Edge** — Extract the companion ZIP and follow the [pairing steps](../accounts/README.md).

Sign in again or explicitly import an encrypted [backup](../sync/README.md). Keep the original app until you verify your data. No automated migration runs. Fork upgrades keep fork data. If another app handles Cue links, use the manual sign-in option. On Android select the fork when prompted. Two apps may compete for local ports and shortcuts.

Adapted from ldjx7’s documentation by Z-M-Huang for the independent Diehao fork.
