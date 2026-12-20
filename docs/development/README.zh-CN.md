# 源码构建与贡献

[首页](../../README.zh-CN.md) · [English](README.md)

安装 Node.js 22+、稳定版 Rust 1.90+ 和 [Tauri 环境依赖](https://v2.tauri.app/start/prerequisites/)。克隆本分支，在根目录运行：

```sh
npm ci
npm run tauri -- dev
```

桌面打包先运行 `node scripts/fetch-sing-box.mjs`，再运行 `npm run tauri -- build --config src-tauri/tauri.desktop.conf.json`。移动端需 Go 1.25 和平台 SDK。若生成的工程仍有旧标识，请使用新的工作目录。Android 使用 SDK 36、NDK 28，运行 `npm run tauri -- android init` 和 `npm run tauri -- android build --apk --target aarch64`。iOS 请在 macOS 安装 Xcode、XcodeGen 后运行 `bash scripts/build-ios-ipa.sh`。

## 向上游贡献

在干净的工作目录中将 `FEATURE_COMMIT` 设为选中的功能提交。提交 PR 前检查完整差异，排除本分支的文档、身份和工作流。需要同步上游时，从 origin/main 另建分支合并获取的提交，通过本仓库的 PR 审核。

```sh
git fetch --no-tags https://github.com/ldjx7/multi-agent-account-manager.git main
git switch -c upstream/my-change FETCH_HEAD
git cherry-pick "$FEATURE_COMMIT"
git diff FETCH_HEAD...HEAD
```

Z-M-Huang 根据 ldjx7 的原版说明改写，适用于叠号独立分支。
