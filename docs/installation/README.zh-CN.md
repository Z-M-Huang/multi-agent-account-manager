# 安装与更新

[首页](../../README.zh-CN.md) · [English](README.md)

从[本分支发布页](https://github.com/Z-M-Huang/multi-agent-account-manager/releases)下载，核对 SHA-256。如系统提示风险，请先确认来源和签名。

- **Windows 10/11 x64** — 先导出加密[备份](../sync/README.zh-CN.md)，退出叠号，再运行安装程序。需要 WebView2。安装程序会在原目录覆盖升级已注册的原版「叠号」，在已安装应用中显示为 **Diehao**。首次安装请选择空目录。
- **macOS 14 及以上** — 打开通用 DMG，将 Diehao.app 拖到应用程序目录。tar 包仅用于更新。
- **Android 7 及以上 ARM64** — 安装已签名的 APK。文件名中的 universal 是历史名称。请更新系统 WebView 以支持多配置文件。未签名的 CI 包无法直接安装。
- **iOS** — 使用同一身份为 IPA 自行签名。独立 WebKit 存储需要 iOS 17 或更高版本。改变签名标识可能导致重新安装。
- **Chrome 或 Edge** — 解压浏览器伴侣 ZIP 并[完成配对](../accounts/README.zh-CN.md)。

Windows 会沿用原版的 `%APPDATA%\com.ldjx.accountmanager` 和 `%LOCALAPPDATA%\com.ldjx.accountmanager`。卸载时勾选「删除应用数据」会删除这些目录中的数据。此前单独安装的 **Diehao Fork** 及其数据会保留。如需转移其中的账号，请导出并导入加密备份。

macOS、Android 和 iOS 仍使用独立的应用标识。从原版切换时，请重新登录或导入备份，核对数据前请保留原版。若其他应用已处理 Cue 链接，请使用手动登录方式。

Z-M-Huang 根据 ldjx7 的原版说明改写，适用于叠号独立分支。
