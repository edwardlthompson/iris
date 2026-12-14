import { describe, expect, it } from "vitest";
import { MessageText } from "./message-text.js";

const text = (value: string, messageId?: string) => ({
  sessionUpdate: "agent_message_chunk",
  content: { type: "text", text: value },
  ...(messageId === undefined ? {} : { messageId }),
});
const toolCall = { sessionUpdate: "tool_call", toolCallId: "t1", title: "npm test" };

describe("MessageText", () => {
  it("joins the chunks of one message with no gap", () => {
    const reply = new MessageText();
    reply.add(text("Run the "));
    reply.add(text("tests."));
    expect(reply.text()).toBe("Run the tests.");
  });

  it("starts a new paragraph after a tool call, so the sentences do not run together", () => {
    const reply = new MessageText();
    reply.add(text("Running the tests."));
    reply.add(toolCall);
    reply.add({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });
    reply.add(text("0 failures."));
    expect(reply.text()).toBe("Running the tests.\n\n0 failures.");
  });

  it("starts a new paragraph after a thought or a plan", () => {
    const reply = new MessageText();
    reply.add(text("First."));
    reply.add({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "hmm" } });
    reply.add(text("Second."));
    reply.add({ sessionUpdate: "plan", entries: [] });
    reply.add(text("Third."));
    expect(reply.text()).toBe("First.\n\nSecond.\n\nThird.");
  });

  it("starts a new paragraph when the agent starts a new message", () => {
    const reply = new MessageText();
    reply.add(text("Hi", "m1"));
    reply.add(text(" there", "m1"));
    reply.add(text("Next", "m2"));
    expect(reply.text()).toBe("Hi there\n\nNext");
  });

  it("keeps a message going when later chunks carry no message id", () => {
    const reply = new MessageText();
    reply.add(text("Hi", "m1"));
    reply.add(text(" there"));
    expect(reply.text()).toBe("Hi there");
  });

  it("does not end a message for updates that carry no reply text", () => {
    const reply = new MessageText();
    reply.add(text("Hi"));
    reply.add({ sessionUpdate: "usage_update", used: 10, size: 100 });
    reply.add({ sessionUpdate: "available_commands_update", availableCommands: [] });
    reply.add(text(" there"));
    expect(reply.text()).toBe("Hi there");
  });

  it("skips chunks without text and paragraphs that are only whitespace", () => {
    const reply = new MessageText();
    reply.add({ sessionUpdate: "agent_message_chunk", content: { type: "image", data: "x" } });
    reply.add(text("   "));
    reply.add(toolCall);
    reply.add(text("Done."));
    expect(reply.text()).toBe("Done.");
  });

  it("reads the text so far while the reply is still streaming", () => {
    const reply = new MessageText();
    reply.add(text("A"));
    expect(reply.text()).toBe("A");
    reply.add(toolCall);
    reply.add(text("B"));
    expect(reply.text()).toBe("A\n\nB");
  });

  it("is empty when the agent sent no text", () => {
    expect(new MessageText().text()).toBe("");
  });
});

describe("MessageText message ids", () => {
  it("reports the newest message id of the reply, so a branch can stop after it", () => {
    const reply = new MessageText();
    reply.add(text("First. ", "msg_1"));
    reply.add(toolCall);
    reply.add(text("Second.", "msg_2"));
    expect(reply.messageId()).toBe("msg_2");
  });

  it("reports no id when the agent gave none", () => {
    const reply = new MessageText();
    reply.add(text("No ids here."));
    expect(reply.messageId()).toBeNull();
  });
});
