# Computer use

[Home](../../README.md) · [简体中文](README.zh-CN.md)

Start with confirmation for every step. Review access to the screen, clipboard and files before enabling automation.

1. **Built-in Brain (Sidebar → Brain / Mobile Me → Local Brain)**:
   - Configure a primary OpenAI-compatible model (presets: **Magpie Local / OpenAI / OpenRouter / Gemini-compatible / DeepSeek / Ollama Local**), auto-fetch model lists, and enable **Vision** for screen understanding.
   - Mobile keeps its own local Brain config without overriding desktop; tap an online **`💻` Desktop Agent** in the mobile chat list to remotely control your computer.
2. **Local Computer Use (Settings → Desktop Control)**:
   - Once **Allow AI assistants to control this computer** is enabled, **Muse / Hark / Cue as well as the Built-in Brain** can invoke 10 desktop tools (`desktop_ui_tree`, `desktop_screenshot`, `desktop_mouse`, `desktop_keyboard`, `desktop_clipboard`, `desktop_open`, `desktop_file`, `desktop_shell`, `desktop_browser`, `desktop_send_file`).
   - Choose among 3 approval modes (**Auto GUI + confirm Shell/file writes**, **Confirm every step**, or **Auto all with app blocklist**), configure a foreground app blocklist & max steps (`0` = unlimited), check macOS Screen Recording / Accessibility permissions, and abort anytime with **`Cmd/Ctrl+Shift+Esc`**.
3. **Encrypted Remote Computer Control**:
   - Sign into **Self-Hosted Realtime Sync** on desktop and enable **Allow synced devices to remotely control this computer** (off by default) to issue tasks, approve high-risk steps, and receive files from your phone or another synced desktop over end-to-end encryption.

---

Adapted from ldjx7’s documentation. Modified by Z-M-Huang for the independent Diehao fork.
