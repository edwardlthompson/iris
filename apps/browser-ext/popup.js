document.getElementById("sendBtn")?.addEventListener("click", async () => {
  const status = document.getElementById("status");
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active tab");
    const [{ result: selection }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => String(window.getSelection?.() || "").slice(0, 4000),
    });
    const res = await chrome.runtime.sendMessage({
      type: "send_tab_to_iris",
      url: tab.url || "",
      title: tab.title || "",
      selection: selection || "",
    });
    status.textContent = res?.ok ? "Sent to Iris ✓" : res?.error || "Failed";
  } catch (err) {
    status.textContent = err?.message || "Failed";
  }
});
