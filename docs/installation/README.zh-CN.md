# 安装与更新

[首页](../../README.zh-CN.md) · [English](README.md)

从[本分支发布页](https://github.com/Z-M-Huang/multi-agent-account-manager/releases)下载，核对 SHA-256。如系统提示风险，请先确认来源和签名。

- **Windows 10/11 x64** — 运行安装程序，需要 WebView2。选择空目录或已有的分支安装目录。
- **macOS 14 及以上** — 打开通用 DMG，将 Diehao Fork.app 拖到应用程序目录。tar 包仅用于更新。
- **Android 7 及以上 ARM64** — 安装已签名的 APK。文件名中的 universal 是历史名称。请更新系统 WebView 以支持多配置文件。未签名的 CI 包无法直接安装。
- **iOS** — 使用同一身份为 IPA 自行签名。独立 WebKit 存储需要 iOS 17 或更高版本。改变签名标识可能导致重新安装。
- **Chrome 或 Edge** — 解压浏览器伴侣 ZIP 并[完成配对](../accounts/README.zh-CN.md)。

请重新登录或手动导入加密[备份](../sync/README.zh-CN.md)。核对数据前请保留原版。不会自动迁移，分支升级会保留自己的数据。若其他应用已处理 Cue 链接，请使用手动登录方式。Android 提示时选择本分支。两个应用同时运行可能争用端口和快捷键。

Z-M-Huang 根据 ldjx7 的原版说明改写，适用于叠号独立分支。
