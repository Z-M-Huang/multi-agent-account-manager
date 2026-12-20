# Accounts and browser companion

[Home](../../README.md) · [简体中文](README.zh-CN.md)

Choose a provider in Contacts, select **Add account** and sign in. Use Muse, Hark, Cue, Xiaodou or ChatGPT · Dot, or an isolated web session for Instinct, Grok or a custom site. For an API or CLI agent, configure its model endpoint or local command. Refresh quotas, sort by available quota or use Smart Switch to choose an account. Keep sign-in details private.

## Native accounts

1. **ChatGPT · Dot**: Click `+ Add` next to `ChatGPT · Dot` and choose **Official OAuth Login** to authorize in your system browser (`localhost:1455` callback). 5-hour/weekly limits and Credits sync automatically.
2. **Xiaodou**: Click `+ Add` and connect via **SMS verification**, **Douyin/Doubao/Xiaodou app QR scan**, or **Cookie import**.

## Cue Multi-Roles & Group Binding

1. Open any Cue chat to view the **Role Bar**: **Sync Agents** pulls official Cloud Agents; **+ Role** creates local custom personas with strictly isolated history and topics.
2. When configuring a group chat, bind a specific Cloud Agent or custom persona to any Cue member.

<p align="center">
  <img src="../screenshots/desktop-v05-cue-roles.png" alt="Cue Multi-Role Bar" width="84%" />
</p>

## Chrome / Edge Browser Companion Extension (Desktop)

1. Go to **Settings → Integrations**, click **Apply & Enable** to start the `127.0.0.1` bridge and generate a pair token.
2. Click **Prepare & Open Extension Folder** to reveal `browser-extension` (or extract `account-manager-browser-extension.zip` from Releases).
3. Open `chrome://extensions` in Chrome or Edge, enable **Developer mode**, and drag the `browser-extension` folder onto the page (or use **Load unpacked**).
4. Open the extension side panel, enter the **Port** and **Pair Token**, and start chatting with your Diehao accounts or running browser automation tasks. Future updates reload automatically when idle.

## External IM Channels & Global Notebook

1. **External IM Channels (Desktop Settings → Integrations)**: Add **WeChat iLink** (scan QR to link) or **QQ Bot** (`AppID` + `AppSecret`), choose a target account or group chat, configure the sender allowlist, and reply remotely from WeChat/QQ.
2. **Global Notebook (Sidebar → Notes)**: Manage Markdown notes, pin/tag items, export `.md`, or click **Save to notebook** on any chat message. AI note edits/deletes require confirmation and support **Undo**.

## Application Settings (Desktop / Mobile)

Open **Settings** from the bottom-left on desktop (5 tabs: **General / AI & Sync / Notifications / Integrations / Network & Debug**) or **Me → Settings** on mobile:

| Setting | Default / Options | Description |
| --- | --- | --- |
| **Language** | `简体中文` / `English` | Switches the full interface immediately. |
| **Font & UI Zoom** | `70%–150%` (`80/90/100/110/125%`) | Live-previews both UI and embedded WebViews (`Cmd/Ctrl + +/-/0`, or `Ctrl + Scroll` inside WebView); cancels cleanly. |
| **Download directory** (Desktop) | System Downloads | Choose a custom local folder for chat attachments and WebView downloads, with one-click reset. |
| **Built-in Brain / Computer Use / MCP** | Sidebar Brain button | Configure the primary Brain model (with Vision), local/remote Computer Use policies & blocklist, Local MCP Server, and external MCP clients. |
| **Minimize to tray on close** (Desktop) | Enabled | Keeps tray icon and background protocol/IM channels running when closing the window. |
| **Auto-approve permission requests** | Enabled | Automatically approves safe read/write tool calls while blocking destructive actions (delete/logout/payment/password change). |
| **Enable direct protocol acceleration** | Enabled | Uses native channels for Hark / Muse / Cue / Xiaodou (Dot always uses native protocol), with automatic WebView fallback. |
| **Allow AI to read/write Global Notebook** | Enabled | Lets direct/group/browser agents read, create, and append notes; full overwrites and deletions require confirmation and can be undone. |
| **Keep only the active account alive per proxy** (Desktop) | Disabled | Releases previous same-provider background WebViews on account switch when sharing an IP (exempts dynamic rotating proxies). |
| **Max keep-alive WebViews / Idle reclaim** (Desktop) | `10` (`2–24`) / `30 min` | Caps concurrent background WebViews and reclaims idle tabs after timeout (`0` disables reclaim). |
| **Muse / Hark batch switch** (Desktop) | Quick action | Switch all Muse / Hark accounts to **Lightweight** mode or back to **WebView** in one click. |
| **Notifications & Sound** | Enabled + `Crystal` (`85%`) | Alerts on direct/group AI replies with 4 built-in sounds or custom `MP3/WAV/M4A/OGG` (`≤ 2MB`). |
| **Keep-alive / Quota interval** (Desktop) | `15 min` (`0–120`) | Controls background refresh/quota polling frequency (`0` = manual only). |
| **Chrome Companion & IM Channels** (Desktop) | Integrations tab | Configure bridge port/token, locate extension folder, and set up WeChat iLink / QQ Bot. |
| **Global shortcut** (Desktop) | `CommandOrControl+Shift+M` | Show/hide the main window from anywhere. |

<p align="center">
  <img src="../screenshots/desktop-v05-settings-general.png" alt="Desktop Settings: Language, Zoom, Keep-Alive & Direct Protocol" width="49%" />
  <img src="../screenshots/desktop-v05-settings-notify.png" alt="Desktop Settings: Notifications, Sounds, Polling & Shortcuts" width="49%" />
</p>

---

Adapted from ldjx7’s documentation. Modified by Z-M-Huang for the independent Diehao fork.
