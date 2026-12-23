# 许可证与分发前检查

[首页](../../README.zh-CN.md) · [English](README.md)

Copyright 2026 ldjx7。Z-M-Huang 根据 [叠号](https://github.com/ldjx7/multi-agent-account-manager) 的文档编写本独立分支指南。保留 [Apache 2.0](../../LICENSE) 全文、版权、专利、商标及适用声明。第 4 节要求对修改过的文件作明显标注，并保留适用的 NOTICE。第 6 节未授予产品名称使用权。发布前请独立确认叠号名称、图标与各平台标识的使用权。上游参考了 [botark](https://github.com/qybaihe/botark) 的原生协议工作台和 [Resin](https://github.com/Resinat/Resin) 的粘性路由设计，并感谢 LINUX DO 社区。

## 文件清单

发布源码与上游 v0.9.12（`7916c57466828f92646f5277b9dadc68bb9840b8`）比较。若压缩合并后本地缺少该提交，清单命令只从上游获取指定提交，不导入标签。应用检查更新时不会执行此操作。

历史基准 118c4b7（v0.9.5）未包含 NOTICE。到 905958d 有 4 个新增文件及下列 23 个修改文件。源文件、脚本和 Cargo 文件在文件头标注，能力 JSON 使用 description，Tauri 配置使用 bundle.longDescription，文档正文标明改编来源。16 个历史文件仅补充声明。发布时重新检查所有新增、修改、删除、生成及版本写入后的文件，保留后续新增的 NOTICE。

```text
README.en.md
README.md
src-tauri/Cargo.lock
src-tauri/Cargo.toml
src-tauri/build.rs
src-tauri/capabilities/manager.json
src-tauri/src/desktop_tools.rs
src-tauri/src/lib.rs
src-tauri/src/mcp_bridge.rs
src-tauri/src/protocol_client.rs
src-tauri/src/protocol_hark.rs
src-tauri/src/protocol_muse.rs
src-tauri/src/session_manager/cloud_sync.rs
src-tauri/src/session_manager/direct_chat.rs
src-tauri/src/session_manager/group_chat.rs
src-tauri/src/session_manager/media_cache.rs
src-tauri/src/session_manager/mod.rs
src-tauri/src/session_manager/tests.rs
src-tauri/src/storage.rs
src-tauri/src/storage/database.rs
src/locales/en.ts
src/main.ts
src/types.ts
```

## 发布许可

桌面 EXE、DMG 和更新包附带独立可执行文件，Android APK 通过共享库加载，iOS IPA 静态链接。请检查 [sing-box v1.12.24 条款](sing-box-LICENSE.txt)、[GPLv3](GPL-3.0.txt) 或更新版本，以及衍生作品的名称和关联限制。单独核查浏览器扩展 ZIP 的依赖与素材。审核组合作品、平台限制及 [第 6 节对应源码](https://www.gnu.org/licenses/gpl-3.0.html#section6)，包括固定版本的依赖以及构建和安装说明。此处不作法律结论，未通过前禁止分发。

在本目录建立 clearance.json，字段如下。使用仓库根目录的 npm ci --prefix scripts/release --ignore-scripts 安装工具，将 inventory 字符串替换为所列命令的 JSON 输出。每个平台填写具体清单及依据。证据链接应包含签署日期和负责人，包括中间上传许可和不可变发布设置检查结果。texts 为包含 legal/ 目录和完整第三方声明的 ZIP，source 为匹配版本的完整对应源码 ZIP。两者使用公开 HTTPS 地址与小写 SHA-256。审核后记录最终文件（含结尾换行）的摘要。修改依赖、打包、声明或标识后重新审核。参见[发布步骤](../releases/README.zh-CN.md)。

```json
{
  "inventory": "node scripts/release/prepare.mjs inventory",
  "certificate": "lowercase SHA-256",
  "checked": "YYYY-MM-DD",
  "evidence": {
    "naming": "https URL",
    "installation": "https URL",
    "notices": "https URL",
    "transfer": "https URL",
    "immutable": "https URL",
    "protection": "https URL",
    "devices": "https URL",
    "combinedWork": "https URL"
  },
  "packages": {
    "windows": {
      "licenses": "",
      "dependencies": "",
      "assets": "",
      "source": "",
      "instructions": ""
    },
    "macos": {
      "licenses": "",
      "dependencies": "",
      "assets": "",
      "source": "",
      "instructions": ""
    },
    "dmg": {
      "licenses": "",
      "dependencies": "",
      "assets": "",
      "source": "",
      "instructions": ""
    },
    "ios": {
      "licenses": "",
      "dependencies": "",
      "assets": "",
      "source": "",
      "instructions": ""
    },
    "android": {
      "licenses": "",
      "dependencies": "",
      "assets": "",
      "source": "",
      "instructions": ""
    },
    "extension": {
      "licenses": "",
      "dependencies": "",
      "assets": "",
      "source": "",
      "instructions": ""
    }
  },
  "texts": {
    "url": "",
    "sha256": ""
  },
  "source": {
    "url": "",
    "sha256": ""
  }
}
```
