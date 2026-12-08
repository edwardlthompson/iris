# Iris Troubleshooting

## Chrome / Edge ML-KEM TLS ClientHello Split-Packet Stalls

When connecting from Chrome or Android WebView over an HTTPS tunnel (Cloudflare Quick Tunnel, corporate Wi-Fi, or some cellular/VPN carriers), connections can stall or fail with `ERR_CONNECTION_TIMED_OUT` / `ERR_SSL_PROTOCOL_ERROR`.

**Why it happens:** Chromium enables post-quantum hybrid key exchange (`ML-KEM768` / Kyber) by default in TLS 1.3. The larger key share expands the initial `ClientHello` beyond 1,500 bytes, splitting it across multiple TCP packets. Some middleboxes, carrier NATs, and VPNs drop or mishandle split `ClientHello` packets ([Chromium Security Blog](https://blog.google/chromium/advancing-our-amazing-bet-on-asymmetric/)).

**Workarounds:**
1. **Use LAN or Tailscale mesh** (`Settings → Remote access` / Tailscale IP) to bypass middlebox TLS inspection.
2. **Disable ML-KEM in Chrome** if a carrier blocks split `ClientHello`: open `chrome://flags/#enable-tls13-kyber` (or `#post-quantum-kyber`) and set to **Disabled**, then relaunch Chrome.
3. **Disable VPN MTU clamping** temporarily if the tunnel hangs only while a VPN is active.
