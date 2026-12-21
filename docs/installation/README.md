# Installation and upgrades

[Home](../../README.md) · [简体中文](README.zh-CN.md)

Use [fork releases](https://github.com/Z-M-Huang/multi-agent-account-manager/releases) and compare your file’s SHA-256 with the release checksums. If the OS raises a warning, verify the source and signer before proceeding.

- **Windows 10/11 x64** — Export an encrypted [backup](../sync/README.md), quit Diehao and run the setup EXE. You need WebView2. Setup upgrades a registered upstream `叠号` installation in its current folder and lists it as **Diehao**. On a fresh install, choose an empty folder.
- **macOS 14+** — Open the universal DMG and drag Diehao.app into Applications. The tar archive is for updates.
- **Android 7+ ARM64** — Use the signed release APK. “Universal” in its filename is historical. Update Android System WebView for multi-profile support. Unsigned CI packages cannot be installed directly.
- **iOS** — Self-sign the unsigned IPA with a consistent personal identity. Use iOS 17+ for separate WebKit stores. Signing with another ID may create a new installation.
- **Chrome or Edge** — Extract the companion ZIP and follow the [pairing steps](../accounts/README.md).

Windows reuses the upstream profile in `%APPDATA%\com.ldjx.accountmanager` and `%LOCALAPPDATA%\com.ldjx.accountmanager`. Selecting **Delete app data** during uninstall removes that profile. A previous **Diehao Fork** installation and its data stay separate. To bring over accounts from it, export and import an encrypted backup.

macOS, Android and iOS keep their separate app IDs. When switching from upstream on those devices, sign in or import a backup. Keep the original app until you verify your data. If another app handles Cue links, use manual sign-in.

Adapted from ldjx7’s documentation by Z-M-Huang for the independent Diehao fork.
