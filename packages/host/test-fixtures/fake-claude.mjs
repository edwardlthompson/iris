// Stand-in for `claude -p --output-format stream-json`. Used only by the steer integration test.
const args = process.argv.slice(2);
const resume = args.includes("--resume") ? args[args.indexOf("--resume") + 1] : null;
// The prompt is the positional argument: not a flag, not a flag value (model or resume id).
const values = new Set([
  resume,
  "sonnet",
  "opus",
  "haiku",
  "fable",
  "stream-json",
  "bypassPermissions",
]);
/** The adapter sends the prompt over stdin (cli-runtime viaStdin); read it when there is no positional prompt. */
async function stdinText() {
  if (process.stdin.isTTY) return "";
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text.trim();
}
const prompt =
  args.find(
    (a, i) =>
      !a.startsWith("-") &&
      !values.has(a) &&
      args[i - 1] !== "--model" &&
      args[i - 1] !== "--output-format" &&
      args[i - 1] !== "--permission-mode",
  ) ?? (await stdinText());
const sessionId = resume || "sess-test-1";
const line = (o) => process.stdout.write(JSON.stringify(o) + "\n");
line({ type: "system", subtype: "init", session_id: sessionId });
if (resume) {
  line({
    type: "assistant",
    message: { content: [{ type: "text", text: `resumed with: ${prompt}` }] },
  });
  line({
    type: "result",
    subtype: "success",
    is_error: false,
    result: `resumed with: ${prompt}`,
    session_id: sessionId,
  });
} else {
  line({ type: "assistant", message: { content: [{ type: "text", text: "starting long edit" }] } });
  setTimeout(() => {
    line({
      type: "result",
      subtype: "success",
      is_error: false,
      result: "original finished",
      session_id: sessionId,
    });
  }, 30000);
}
