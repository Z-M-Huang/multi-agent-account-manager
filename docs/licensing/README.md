# Licenses and distribution review

[Home](../../README.md) · [简体中文](README.zh-CN.md)

Copyright 2026 ldjx7. Z-M-Huang adapted the [Diehao](https://github.com/ldjx7/multi-agent-account-manager) documentation for this independent fork. Keep [Apache 2.0](../../LICENSE) intact with applicable copyright, patent, trademark and attribution notices. Section 4 requires prominent change notices on modified files and applicable NOTICE material. Section 6 does not grant product naming rights. Verify the name, icons and platform identifiers separately. Upstream credits [botark](https://github.com/qybaihe/botark) for native protocol workbench ideas, [Resin](https://github.com/Resinat/Resin) for sticky routing and the LINUX DO community for support.

## File inventory

Compare release sources with upstream v0.9.12 (`7916c57466828f92646f5277b9dadc68bb9840b8`). When a squash checkout lacks that commit, the inventory command fetches the pinned object from upstream without tags. The application never uses that fetch for updates.

Historical baseline 118c4b7 (v0.9.5) has no NOTICE. At 905958d there were four additions and these 23 modifications. Source, scripts and Cargo files carry header notices. Capability JSON uses description and the Tauri config uses bundle.longDescription. Adapted pages credit the original author in the text. Sixteen historical files receive only notices. Review every addition, modification, deletion, generated file and stamped copy again for distribution. Include any later upstream NOTICE.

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

## Clearance record

The Windows installer, DMG and updater archive ship a separate executable. Android loads a shared library and iOS links statically. Review the [sing-box v1.12.24 terms](sing-box-LICENSE.txt), [GPLv3](GPL-3.0.txt) or later and the added restriction on derivative naming and association. Inventory the extension ZIP independently. Resolve combined-work and platform terms and [section 6 corresponding source](https://www.gnu.org/licenses/gpl-3.0.html#section6), including pinned dependencies and build and installation instructions. No legal determination has been made. Keep distribution off until cleared.

Create clearance.json here using the fields below. Run `npm ci --prefix scripts/release --ignore-scripts` at the root and replace the inventory string with the JSON output of the indicated command. Fill each package entry with specific inventory and evidence references. Link dated owner decisions including permission for intermediate transfers and verification of immutable releases. Supply public HTTPS links and lowercase SHA-256 for a texts ZIP containing legal/ with the complete third-party notices and a version-matched corresponding source ZIP. Review and hash the final record including its trailing newline. Renew the review after dependency, packaging, notice or identity changes. See [release steps](../releases/README.md).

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
