/** Shell cache plus notification taps that open the approval sheet. */
const CACHE = "iris-shell-v403";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./shell.js",
  "./ui-primitives.js",
  "./mic-meter.js",
  "./stt-worklet.js",
  "./stt-stabilizer.js",
  "./sheet-levels.js",
  "./host-restart-model.js",
  "./error-report.js",
  "./error-report-ui.js",
  "./boot.js",
  "./voice-reply-route.js",
  "./feed-tab.js",
  "./feed-row.js",
  "./ledger-panel.js",
  "./digest-panel.js",
  "./replit-handoff.js",
  "./vendor/openui/openui-bundle.min.js",
  "./vendor/openui/openui-styles.css",
  "./openui-island.js",
  "./openui-actions.js",
  "./usage-cache.js",
  "./proof-receipt.js",
  "./turn-options.js",
  "./speech-pace.js",
  "./chat-new-line.js",
  "./chat-limits-model.js",
  "./chat-unseen.js",
  "./chart-zoom-math.js",
  "./chart-zoom.js",
  "./commit-receipt-model.js",
  "./cost-breakdown-html.js",
  "./table-sort.js",
  "./back-nav.js",
  "./model-picker.js",
  "./live-ui.js",
  "./live-edit-ui.js",
  "./live-feed-blocks.js",
  "./live-filter.js",
  "./live-speech.js",
  "./voice-engines-model.js",
  "./voice-engines-ui.js",
  "./voice-engines-controller.js",
  "./tts-voices.js",
  "./follow-scroll.js",
  "./settings-sheet.js",
  "./autonomy-sheet.js",
  "./cloud-mode-model.js",
  "./cloud-budget-model.js",
  "./cloud-direct-chat.js",
  "./github-auth.js",
  "./artifact-pane.js",
  "./slash-autocomplete.js",
  "./mcp-app-view.js",
  "./voice-coding.js",
  "./tasks-sheet.js",
  "./chat-ux.js",
  "./schedule-nl-ui.js",
  "./code-intel-model.js",
  "./code-intel-sheet.js",
  "./tools-model.js",
  "./tools-sheet.js",
  "./rules-model.js",
  "./rules-sheet.js",
  "./goal-model.js",
  "./monitor-model.js",
  "./owner-question-model.js",
  "./workflow-model.js",
  "./pr-review-model.js",
  "./bot-memory-model.js",
  "./bot-secrets-model.js",
  "./profile-sheet.js",
  "./profile-summary.js",
  "./arena-ui.js",
  "./arena-model.js",
  "./command-palette.js",
  "./image-studio-ui.js",
  "./studio-v2-ui.js",
  "./mobile-shell.js",
  "./image-studio-canvas.js",
  "./app-version.js",
  "./update-model.js",
  "./update-check.js",
  "./update-ui.js",
  "./desktop-permissions.js",
  "./node-platform.js",
  "./node-actions-ui.js",
  "./wake-lock.js",
  "./bars-ui.js",
  "./diff-sheet.js",
  "./diff-deck.js",
  "./diff-deck-model.js",
  "./bots-ui.js",
  "./bots-tab.js",
  "./bots-usage.js",
  "./bots-thread-html.js",
  "./photo-shrink.js",
  "./bot-documents.js",
  "./export-file-name.js",
  "./bot-file-viewer.js",
  "./bots-density.js",
  "./bots-layout-model.js",
  "./schedule-picker-model.js",
  "./schedule-picker.js",
  "./bots-tier-checklist.js",
  "./bot-approval-sheet.js",
  "./bots-tab-form.js",
  "./bots-voice-overlay.js",
  "./bot-voice.js",
  "./plan-mode.js",
  "./budget-ui.js",
  "./costs-sheet.js",
  "./import-sheet.js",
  "./vim-mode.js",
  "./history-handoff.js",
  "./quick-chips.js",
  "./briefing-card.js",
  "./preview-ui.js",
  "./repo-switcher.js",
  "./css/bots-tab.css",
  "./css/images-tab.css",
  "./css/ux-elements.css",
  "./rich-markdown.js",
  "./link-guard.js",
  "./run-time.js",
  "./read-state.js",
  "./jump-unread.js",
  "./chat-ui.js",
  "./chat-usage.js",
  "./cost-leaderboard.js",
  "./message-copy.js",
  "./escalate-ui.js",
  "./run-card-model.js",
  "./list-sort.js",
  "./onboarding.js",
  "./onboarding-state.js",
  "./cli-setup-model.js",
  "./cli-install-model.js",
  "./approval-model.js",
  "./single-flight.js",
  "./native-link.js",
  "./rung-walk.js",
  "./rung-order.js",
  "./keepalive.js",
  "./persist-storage.js",
  "./haptics.js",
  "./voice.js",
  "./voice-ui.js",
  "./voice-desktop.js",
  "./agent-stream.js",
  "./stream-reveal.js",
  "./reveal-gate.js",
  "./ag-dial.js",
  "./tools-ui.js",
  "./leg-disconnect-model.js",
  "./legs-list-model.js",
  "./legs-idle-model.js",
  "./usage-stale.js",
  "./notify-text.js",
  "./queue-store.js",
  "./celebrate.js",
  "./celebrate-logic.js",
  "./ladder-data.js",
  "./image-ladder-data.js",
  "./ladder-model.js",
  "./ladder-build.js",
  "./local-builds.js",
  "./local-builds-model.js",
  "./ladder-side-list.js",
  "./ladder-dot-popup.js",
  "./ladder-view.js",
  "./ladder-live.js",
  "./ladder-snapshot-pick.js",
  "./ladder-plan-model.js",
  "./ladder-plan-view.js",
  "./ladder-routing-chart.js",
  "./composer-keys.js",
  "./routing-tiers-model.js",
  "./routing-source-order-model.js",
  "./llamacpp-health-model.js",
  "./ladder-access.js",
  "./slash-preview.js",
  "./branch-chat.js",
  "./images-tab.js",
  "./audio-tab.js",
  "./hosts-store.js",
  "./app-lock.js",
  "./qr-pair.js",
  "./images-tab-model.js",
  "./image-preview.js",
  "./images-models-model.js",
  "./images-save.js",
  "./images-gallery-menu.js",
  "./images-prompt-tools.js",
  "./glossary-sheet.js",
  "./close-button.js",
  "./files-ui.js",
  "./files-live.js",
  "./bot-collab-ui.js",
  "./bot-sync-queue.js",
  "./bots-suggestion-cards.js",
  "./prompt-library.js",
  "./voice-realtime.js",
  "./wake-word.js",
  "./meeting-recorder.js",
  "./skill-manager.js",
  "./offline-cache.js",
  "./theme-plugins.js",
  "./schedule-ops-ui.js",
  "./media-seal.js",
  "./secure-channel.js",
  "./devices-model.js",
  "./devices-sheet.js",
  "./usage-sort-row.js",
  "./tunnel-address.js",
  "./vendor/noble-hashes-1.8.0/crypto.js",
  "./vendor/noble-hashes-1.8.0/_md.js",
  "./vendor/noble-hashes-1.8.0/_u64.js",
  "./vendor/noble-hashes-1.8.0/utils.js",
  "./vendor/noble-hashes-1.8.0/hmac.js",
  "./vendor/noble-hashes-1.8.0/hkdf.js",
  "./vendor/noble-hashes-1.8.0/sha2.js",
  "./vendor/noble-ciphers-1.3.0/utils.js",
  "./vendor/noble-ciphers-1.3.0/_arx.js",
  "./vendor/noble-ciphers-1.3.0/_poly1305.js",
  "./vendor/noble-ciphers-1.3.0/salsa.js",
  "./vendor/noble-ciphers-1.3.0/chacha.js",
  "./vendor/noble-curves-1.9.7/esm/ed25519.js",
  "./vendor/noble-curves-1.9.7/esm/utils.js",
  "./vendor/noble-curves-1.9.7/esm/abstract/curve.js",
  "./vendor/noble-curves-1.9.7/esm/abstract/edwards.js",
  "./vendor/noble-curves-1.9.7/esm/abstract/hash-to-curve.js",
  "./vendor/noble-curves-1.9.7/esm/abstract/modular.js",
  "./vendor/noble-curves-1.9.7/esm/abstract/montgomery.js",
  "./css/themes.css",
  "./css/remote-a.css",
  "./css/remote-b.css",
  "./css/live-feed.css",
  "./css/iris-gate.css",
];

// The shell must come from the network, never the browser's HTTP cache: that cache outlives an in-place app update,
// so an old app-version.js or boot.js would keep the old version number and code on the phone.
const fresh = (url) => new Request(url, { cache: "reload" });

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map(fresh)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const path = new URL(req.url).pathname;
  // Scripts, styles, JSON and the page's own files go straight to the browser, which revalidates them with the
  // server's no-cache and ETag headers. Answering them here made every code request depend on this worker's own
  // network path; in the built-in browser that path failed, so the page never ran its code and could not pair.
  // The pairing record (/pair-code.json) must never come from a cache, or a stale code would stop auto-pairing.
  // OpenUI assets and page navigations keep offline Cache Storage fallback (S87-A3).
  if (
    req.mode !== "navigate" &&
    /\.(js|css|html|json)$/.test(path) &&
    !/\/(?:vendor\/openui\/|openui-(?:island|actions)\.js$)/.test(path)
  ) {
    return;
  }
  event.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === "navigate" ? caches.match("./index.html") : Response.error())),
      ),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL("./?approval=1", self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const open = clients.find((c) => c.url.startsWith(self.registration.scope));
      if (open) {
        open.postMessage({ type: "approval" });
        return open.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
