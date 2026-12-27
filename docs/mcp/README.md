# Retrieve original media with MCP

[Home](../../README.md) · [简体中文](README.zh-CN.md)

Manage both directions under **Settings → MCP Extensions** on desktop.

1. **Local MCP Server (For Claude Code / Codex)**:
   - Enable the local HTTP MCP server, click **Save Local Server**, then **Copy Claude / Codex Config**. The generated Bearer token covers desktop tools, media tools and downloads. All holders share access to eligible outputs. **Reset token** invalidates the old configuration for all clients.
   - The read-only endpoint defaults to `http://127.0.0.1:19732/mcp`. Changing **Listen IP** to an assigned private IPv4 address lets remote token holders control this computer. Enable Desktop Control for desktop tools and the original-media tools over MCP and HTTP. Always Ask permits reads only. Generation requires GUI automation permission. HTTP is unencrypted. Protect the entire connection before using a LAN address.
   - The same token now authorizes 12 upstream `diehao_*` tools independently of Desktop Control. Clients can list accounts, send messages and local files, check tasks, access groups and read or update notes. Account listing and task requests now include configured external API and CLI agents. A request to a paid API can incur charges. Account selection for `send_prompt` does not limit these tools. The four Studio tools require the Studio extension. Review who has the token before upgrading.
   - In Community Edition, select signed-in Muse or Hark accounts under **Built-in Brain → Model** and click **Save**. Check `tools/list` for available models. `send_prompt` uses the first eligible account for the requested provider. Busy accounts wait. Only confirmed pre-send failures can switch accounts. Reuse the same `idempotency_key` UUID on retries. Poll `get_request_status`, then use `list_attachments` or `get_attachment` to find an available original.
   - Read the advertised `resource_uri` with `resources/read` for originals up to 11 MiB. For larger files use the relative `download_path` on the trusted Diehao HTTP origin with its configured MCP token. Never forward a hub credential. Save in the client workspace and verify `size_bytes` and `sha256`. Both methods use the existing media cache and its cleanup rules.
2. **External MCP Clients (For Built-in Brain)**:
   - Connect **Stdio** or **HTTP (JSON / SSE + optional Bearer Token)** MCP servers (presets for **Playwright Browser**, **Desktop Filesystem**, and **HTTP MCP**), test & discover tools in one click, and let the Built-in Brain invoke them automatically.

Save originals promptly. Above 400 files or 300 MiB the cache prunes oldest files toward 300 files and 200 MiB, keeping the most recent ten minutes.

---

Adapted from ldjx7’s documentation. Modified by Z-M-Huang for the independent Diehao fork.
