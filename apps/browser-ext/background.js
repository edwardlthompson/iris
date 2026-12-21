chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "send_tab_to_iris") return false;
  const host = msg.wsUrl || "ws://127.0.0.1:7842";
  const ws = new WebSocket(host);
  ws.onopen = () => {
    ws.send(
      JSON.stringify({
        type: "side_question",
        text: `Context from browser tab:\nTitle: ${msg.title || ""}\nURL: ${msg.url || ""}\nSelection:\n${msg.selection || "(none)"}`,
      }),
    );
    ws.close();
    sendResponse({ ok: true });
  };
  ws.onerror = () => sendResponse({ ok: false, error: "Could not reach Iris host WebSocket." });
  return true;
});
