/** Optional PIN / Biometric App Lock overlay (D-030). */
const PIN_KEY = "iris.appLockPinHash";

async function sha256Hex(text) {
  const buf = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isAppLockEnabled() {
  try {
    return Boolean(localStorage.getItem(PIN_KEY));
  } catch {
    return false;
  }
}

export async function setAppLockPin(pin) {
  const clean = String(pin || "").trim();
  if (!clean) {
    localStorage.removeItem(PIN_KEY);
    return false;
  }
  localStorage.setItem(PIN_KEY, await sha256Hex(clean));
  return true;
}

export async function verifyAppLockPin(pin) {
  const saved = localStorage.getItem(PIN_KEY);
  if (!saved) return true;
  return (await sha256Hex(String(pin || "").trim())) === saved;
}

export function showAppLockGate() {
  if (!isAppLockEnabled() || document.getElementById("irisLockGate")) return;
  const gate = document.createElement("div");
  gate.id = "irisLockGate";
  gate.style.cssText =
    "position:fixed;inset:0;z-index:9999;background:rgba(10,12,18,.97);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px";
  gate.innerHTML =
    `<h2 style="margin:0">🔒 Iris Locked</h2>` +
    `<p class="hint">Enter your App Lock PIN to unlock.</p>` +
    `<input id="irisLockPinInput" type="password" inputmode="numeric" placeholder="PIN" style="padding:10px 14px;border-radius:10px;border:1px solid #445;background:#161b26;color:#fff;font-size:18px;text-align:center;width:180px" />` +
    `<div id="irisLockErr" class="hint" style="color:#ff6b6b"></div>` +
    `<button type="button" id="irisLockUnlock" class="opt" style="padding:10px 24px">Unlock</button>`;
  document.body.appendChild(gate);
  const unlock = async () => {
    const val = gate.querySelector("#irisLockPinInput")?.value || "";
    if (await verifyAppLockPin(val)) gate.remove();
    else gate.querySelector("#irisLockErr").textContent = "Incorrect PIN";
  };
  gate.querySelector("#irisLockUnlock")?.addEventListener("click", () => void unlock());
  gate.querySelector("#irisLockPinInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") void unlock();
  });
}
