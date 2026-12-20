# 测试版与稳定版

[首页](../../README.zh-CN.md) · [English](README.md)

当前禁止发布。[问题 #4](https://github.com/Z-M-Huang/multi-agent-account-manager/issues/4) 跟踪 Android 正式签名及升级测试。每个合并到 main 的 PR（含文档）均触发验证。可在 main 手动运行 Build installers。验证模式不上传文件，Android 无签名 APK 无法安装，临时密钥只签副本。macOS 使用临时本机签名，Windows 无签名，iOS 需自行签名。浏览器扩展单独打包。

## 启用前

1. 完成[分发审核](../licensing/README.zh-CN.md)，检查平台标识、并存安装、重新启动、登录冲突、同版本升级、卸载以及原应用数据完整性。禁止私有覆盖层。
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

起始版本 0.10.0，构建号为 10000 加从 905958d 开始的第一父提交距离。候选序号为距上个边界的距离减一。允许跳号。稳定版后补丁号增加。维护者可在 main 通过 start-prerelease.yml 的 release_base 选择更高版本。通过 release.yml 的 source_rc（如 fork-v0.10.0-rc.2）仅提升当前版本已验证的最新构建，复用原文件。更新程序只读取本分支的稳定版。

写入队列最多等待 100 项。检查合并 PR、提交、运行 ID、尝试次数和草稿。仅在确定缺失时用 release-rc.yml 的 pr 和 merge 参数从 main 补发。摘要、原文件证明或不可变状态冲突时停止，禁止改标签和覆盖文件。同步服务器镜像另行批准，FORK_DOCKER_CLEARED_SHA 必须等于 main 提交，手动填写 version_tag（如 v1.2.3），latest 可选。部署示例引用上游镜像。

## 诊断

在 Actions 对应任务日志中按提交和尝试筛选，保留 90 天。设置中导出本地日志，按操作 ID 检索。轮转前收集，导出尾部为 256 KiB。确认来源、预期与实际值、耗时、结果和补救措施。缺少记录时不可断定成功。

```sh
gh run view RUN_ID --repo Z-M-Huang/multi-agent-account-manager --log | rg -F 'release'
rg -F '[updater]' diehao-diag-*.txt | rg -F 'op=ID'
rg -F '[identity]' diehao-diag-*.txt | rg -F 'op=ID'
```
