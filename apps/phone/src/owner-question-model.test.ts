import { describe, expect, it } from "vitest";
import {
  ownerAnswerMessage,
  ownerQuestionChoices,
  ownerQuestionSheetHtml,
} from "../www/owner-question-model.js";

const question = {
  type: "owner_question",
  id: "q1",
  question: "Keep the old API?",
  choices: ["Yes", "No"],
};

describe("owner questions (A-036)", () => {
  it("accepts a question with two to four choices", () => {
    expect(ownerQuestionChoices(question)).toEqual(["Yes", "No"]);
    expect(ownerQuestionChoices({ ...question, choices: ["A", "B", "C", "D"] })).toHaveLength(4);
  });

  it("refuses a question with one choice, five choices, or an empty choice", () => {
    expect(ownerQuestionChoices({ ...question, choices: ["Only"] })).toBeNull();
    expect(ownerQuestionChoices({ ...question, choices: ["A", "B", "C", "D", "E"] })).toBeNull();
    expect(ownerQuestionChoices({ ...question, choices: ["Yes", "  "] })).toBeNull();
  });

  it("refuses another message type, a missing id, or an empty question", () => {
    expect(ownerQuestionChoices({ ...question, type: "tool_approval" })).toBeNull();
    expect(ownerQuestionChoices({ ...question, id: "" })).toBeNull();
    expect(ownerQuestionChoices({ ...question, question: "   " })).toBeNull();
    expect(ownerQuestionChoices(null)).toBeNull();
  });

  it("answers with the approval message that Allow and Deny use", () => {
    expect(ownerAnswerMessage(question, "No")).toEqual({
      type: "approval",
      id: "q1",
      decision: "No",
    });
  });

  it("escapes the question on the sheet, so it is never read as markup", () => {
    const html = ownerQuestionSheetHtml(
      { ...question, question: '<img src=x onerror="alert(1)"> keep?' },
      ["Yes", "No"],
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; keep?");
  });

  it("says which choice is used if no one answers", () => {
    const html = ownerQuestionSheetHtml(question, ["Yes", "No"]);
    expect(html).toContain('Iris picks "No".');
  });
});
