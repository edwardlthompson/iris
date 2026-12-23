"use strict";
// VS Code loads the extension's main file as CommonJS, so it has to use require() here.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const vscode = require("vscode");

function sendIrisMessage(payload) {
  const wsUrl = vscode.workspace.getConfiguration("iris").get("wsUrl", "ws://127.0.0.1:7842");
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.onopen = () => {
      ws.send(JSON.stringify(payload));
      setTimeout(() => ws.close(), 100);
      resolve();
    };
    ws.onerror = () => reject(new Error(`Could not connect to Iris at ${wsUrl}`));
  });
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand("iris.sendSelection", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) return vscode.window.showInformationMessage("No active editor.");
      const sel =
        editor.document.getText(editor.selection) || editor.document.getText().slice(0, 4000);
      const line = editor.selection.active.line + 1;
      try {
        await sendIrisMessage({
          type: "side_question",
          text: `VS Code context (${editor.document.fileName}:L${line}):\n${sel}`,
        });
        vscode.window.showInformationMessage("Sent selection to Iris.");
      } catch (err) {
        vscode.window.showErrorMessage(err.message);
      }
    }),
    vscode.commands.registerCommand("iris.openRemote", () => {
      vscode.env.openExternal(vscode.Uri.parse("http://127.0.0.1:8787/"));
    }),
    vscode.commands.registerCommand("iris.statusline", async () => {
      try {
        await sendIrisMessage({ type: "statusline_get" });
        vscode.window.showInformationMessage("Requested Iris statusline.");
      } catch (err) {
        vscode.window.showErrorMessage(err.message);
      }
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
