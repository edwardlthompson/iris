/**
 * QR Code pairing scanner (D-008): uses WebRTC camera + Chromium BarcodeDetector API
 * to parse `iris://pair?host=...&code=...` or `{ host, code }` payloads.
 */
export function parseQrPairPayload(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (s.startsWith("{")) {
    try {
      const obj = JSON.parse(s);
      if (obj?.host || obj?.code) return { host: String(obj.host || ""), code: String(obj.code || "") };
    } catch {
      return null;
    }
  }
  try {
    const u = new URL(s);
    const host = u.searchParams.get("host") || u.searchParams.get("ws") || "";
    const code = u.searchParams.get("code") || u.searchParams.get("pair") || "";
    if (host || code) return { host, code };
  } catch {
    /* ignore */
  }
  return null;
}

export async function startQrScanner(videoEl, { onDetected, onError } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    onError?.("Camera unavailable in this browser.");
    return () => {};
  }
  let stream = null;
  let stopped = false;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    if (videoEl) {
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});
    }
    const Detector = globalThis.BarcodeDetector;
    if (!Detector) {
      onError?.("BarcodeDetector not supported on this WebView; paste pairing code manually.");
      return () => stream?.getTracks().forEach((t) => t.stop());
    }
    const detector = new Detector({ formats: ["qr_code"] });
    const tick = async () => {
      if (stopped) return;
      try {
        if (videoEl && videoEl.readyState >= 2) {
          const codes = await detector.detect(videoEl);
          for (const c of codes) {
            const parsed = parseQrPairPayload(c.rawValue);
            if (parsed) {
              stopped = true;
              stream?.getTracks().forEach((t) => t.stop());
              onDetected?.(parsed);
              return;
            }
          }
        }
      } catch {
        /* ignore single frame error */
      }
      if (!stopped) setTimeout(tick, 250);
    };
    void tick();
  } catch (err) {
    onError?.(err?.message || "Camera permission denied.");
  }
  return () => {
    stopped = true;
    stream?.getTracks().forEach((t) => t.stop());
  };
}
