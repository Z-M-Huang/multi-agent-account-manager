# Proxy pools and routing

[Home](../../README.md) · [简体中文](README.zh-CN.md)

1. **Router Proxy Pool (Desktop / iOS / Android with embedded sing-box)**: Open **Proxy Pools** in the sidebar → **+ New Pool**. Add Clash/Base64 subscription URLs or node links (`vmess/vless/ss/trojan/hysteria2/tuic/anytls`) for region filtering, **IPv6 routing**, and real endpoint latency tests, or add manual `HTTP / HTTPS / SOCKS5` rules with port ranges and templates:

   ```text
   http://{account}:TOKEN@127.0.0.1:2260
   socks5://user-session-{session}:pass@us.example.com:1000
   socks5://user-session-{rand}:pass@us.example.com:1000
   http://127.0.0.1:17891-17895
   ```

   - Enable **Dynamic rotating mode** for residential rotating gateways, use `{session}` for sticky per-account IP (with one-click **Rotate IP** in Account Settings), or `{rand}` for per-connection IP rotation.
   - Check **Bypass system TUN** to avoid double-proxying loops with Clash/Shadowrocket.
2. **Global Pre-Proxy Chaining (`Frontline → Exit IP`)**: Select a frontline transit pool or manual proxy at the top of Proxy Pools, then enable **Via Global Pre-Proxy** on target accounts so residential exit IPs are reached through your transit node without enabling a system proxy.
3. **Mobile Proxy Support**: Both iOS and Android embed a native **sing-box** engine for subscription proxy pools and per-account `HTTP / HTTPS / SOCKS5` proxies (Android applies per-account WebView & download proxy routing via `ProxyController`).

<p align="center">
  <img src="../screenshots/desktop-v05-proxy-pool.png" alt="Router Proxy Pool & Global Pre-Proxy Chaining" width="84%" />
</p>

---

Adapted from ldjx7’s documentation. Modified by Z-M-Huang for the independent Diehao fork.
