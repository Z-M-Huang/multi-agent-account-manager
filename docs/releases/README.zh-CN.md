# 测试版与稳定版

[首页](../../README.zh-CN.md) · [English](README.md)

当前未启用自动发布。[问题 #4](https://github.com/Z-M-Huang/multi-agent-account-manager/issues/4) 跟踪 Android 正式签名及升级测试。每个合并到 main 的 PR（含文档）均触发验证。可在 main 手动运行 Build installers。常规验证和试运行均不上传文件，Android 无签名 APK 无法安装，临时密钥只签副本。macOS 使用临时本机签名，Windows 无签名，iOS 需自行签名。浏览器扩展单独打包。

手动发布 Windows 版本时，在 `main` 上运行 **Build installers**，将 `windows_version` 设为版本号（如 `1.0.2`），将 `source` 设为完整的合并提交 SHA。CI 仅保留通过测试的未签名 Windows 安装程序，保留时间为一天。手动发布前，请对照构建日志核实提交、版本和 SHA-256。该工作流不会自动发布版本。

## 启用前

1. 完成[分发审核](../licensing/README.zh-CN.md)。在 Windows 上覆盖升级原版，确认已安装应用中只有一个 Diehao 条目并能打开原有账号。其他平台需验证独立安装和数据隔离。在设备上检查重新启动、登录冲突、同版本升级和卸载。禁止私有覆盖层。
2. 保护 main 和标签，检查旧分支和历史工作流。由管理员启用并记录不可变发布，工作流不需要管理权限。
3. 将下列四个密钥仅存入限制 main 的 fork-signing 环境。将证书及审核文件的 SHA-256 小写摘要分别写入同名变量列表中的两个摘要变量。中间构建产物视为公开，保留一天。
4. 单独批准后才将 FORK_RELEASES_ENABLED 设为 true。缺少任何必要输入时停止。

```text
ANDROID_KEYSTORE_BASE64
ANDROID_KEYSTORE_PASSWORD
ANDROID_KEY_ALIAS
ANDROID_KEY_PASSWORD

ANDROID_CERT_SHA256
FORK_CLEARANCE_SHA256
```

## 操作

源码版本跟随上游 0.9.12。更新程序只检查[本仓库](https://github.com/Z-M-Huang/multi-agent-account-manager/releases)最新发布的稳定版。若当前版本提示 `Wrong stable tag prefix` 或仍检查上游版本，请先手动安装一次包含此修复的版本。

- 对于 `v1.0.2` 等 `vX.Y.Z` 标签，所有构建均按数字比较版本号，并从 GitHub 读取发布说明和安装包信息。请使用工作流生成的平台文件名，或使用带版本号的文件名，如 `Diehao-1.0.2-b745c87-windows-x64-setup.exe`。没有匹配的安装包时，应用会提供发布页链接。安装前会重新检查所选版本和文件。Windows 客户端还会根据 GitHub 提供的文件大小和 SHA-256 校验下载内容。即使已配置签名公钥，此流程仍信任本仓库的发布者，发布者可以同时替换安装包及其摘要。
- 自动发布通道使用独立标签，例如 `fork-v1.0.0`，在 GitHub 显示为 v1.0.0。此通道要求发布内容不可变，并验证下文所述的两种签名。签名验证失败时停止更新。

构建号为 10000 加从 905958d 开始的第一父提交距离。候选序号为距上个边界的距离减一。允许跳号。稳定版后补丁号增加。维护者可在 main 通过 start-prerelease.yml 的 release_base 选择更高版本。通过 release.yml 的 source_rc（如 fork-v1.0.0-rc.2）仅提升当前版本已验证的最新构建，复用原文件。更新程序只读取本分支的稳定版。

写入队列最多等待 100 项。检查合并 PR、提交、运行 ID、尝试次数和草稿。仅在确定缺失时用 release-rc.yml 的 pr 和 merge 参数从 main 补发。摘要、原文件证明或不可变状态冲突时停止，禁止改标签和覆盖文件。同步服务器镜像另行批准，FORK_DOCKER_CLEARED_SHA 必须等于 main 提交，手动填写 version_tag（如 v1.2.3），latest 可选。部署示例引用上游镜像。

## 诊断

在 Actions 对应任务日志中按提交和尝试筛选，保留 90 天。设置中导出本地日志，按操作 ID 检索。轮转前收集，导出尾部为 256 KiB。确认来源、预期与实际值、耗时、结果和补救措施。缺少记录时不可断定成功。

```sh
gh run view RUN_ID --repo Z-M-Huang/multi-agent-account-manager --log | rg -F 'release'
rg -F '[updater]' diehao-diag-*.txt | rg -F 'op=ID'
rg -F '[identity]' diehao-diag-*.txt | rg -F 'op=ID'
```

## 更新签名

启用前离线生成两对不同的 Ed25519 密钥。仅将公钥的 JWK `x` 值（32 字节，无填充 base64url）分别写入 `scripts/release/update-keys.json` 的 `candidate` 和 `stable`。审核变更并重新完成分发审核。公钥为空时仍可验证构建，但无法自动发布或提示 `fork-v` 更新。

每个 PKCS#8 PEM 私钥分别存入仅允许 main 的受保护 GitHub 环境。在 `fork-candidate-signing` 中设置 `CANDIDATE_ED25519_PRIVATE_KEY`，在 `fork-stable-signing` 中设置 `STABLE_ED25519_PRIVATE_KEY`。稳定版签名须经维护者批准。禁止向 PR 提供私钥。Android 签名保持独立。

候选版对 `receipt.json` 原始字节签名。升级为稳定版时先验证签名和文件，再对包含收据 SHA-256 的 `latest.json` 签名。两个独立的 `.sig` 文件均使用标准 base64。应用在提示更新和安装前验证两种签名。若不匹配，停止发布并核对公钥与原始文件，保留既有发布。若密钥丢失或泄露，禁用发布、撤销访问权限，并通过独立验证的渠道分发内置已审核新公钥的版本。核对历史记录后再启用。
