/** Tools a bot turn adds on top of its own: asking other bots and making files. Only bot turns are offered them. */
export const BOT_TOOLS = [
  {
    type: "function",
    function: {
      name: "list_bots",
      description: "List the other Iris bots you can ask, by name and mode.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "ask_bot",
      description:
        "Ask another Iris bot one question and get its answer. Use a name from list_bots. A bot that is already waiting on this answer cannot be asked again.",
      parameters: {
        type: "object",
        properties: {
          bot: { type: "string", description: "The bot's name or id" },
          message: { type: "string", description: "The question, complete enough to answer alone" },
        },
        required: ["bot", "message"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_document",
      description:
        "Make a file the user can save: xlsx, docx, pptx, pdf, csv, md, txt or html. Text kinds take blocks: {type:'heading',text,level?}, {type:'paragraph',text}, {type:'bullets',items}, {type:'table',columns,rows}, {type:'chart',chart:{kind:'bar'|'line'|'pie',title?,labels,series:[{name,values}]}}. Spreadsheets take sheets [{name,columns?,rows,charts?}]. Decks take slides [{title,blocks}].",
      parameters: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["xlsx", "docx", "pptx", "pdf", "csv", "md", "txt", "html"],
          },
          title: { type: "string" },
          filename: { type: "string" },
          blocks: { type: "array", items: { type: "object" } },
          sheets: { type: "array", items: { type: "object" } },
          slides: { type: "array", items: { type: "object" } },
        },
        required: ["kind", "title"],
      },
    },
  },
];

/** One line added to a bot's system prompt, so it knows the tools exist. */
export const BOT_TOOL_NOTE =
  "You can ask other Iris bots with ask_bot (list_bots shows who is there) and make files for the user with create_document.";
