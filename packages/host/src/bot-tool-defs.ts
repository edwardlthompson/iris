import { CONNECTOR_TOOLS } from "./connectors/tools.js";

/** Tools a bot turn adds on top of its own: asking other bots, making files, and the connectors. Only bot turns are offered them. */
export const BOT_TOOLS = [
  ...CONNECTOR_TOOLS,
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
  {
    type: "function",
    function: {
      name: "generate_image",
      description:
        "Generate an image from a text prompt and attach it so it displays inline in your reply. Use this whenever the user asks for an image, logo, artwork, or visual.",
      parameters: {
        type: "object",
        properties: {
          prompt: {
            type: "string",
            description: "Detailed visual description of the image to generate",
          },
          width: { type: "number", description: "Width in pixels (default 1024)" },
          height: { type: "number", description: "Height in pixels (default 1024)" },
          filename: { type: "string", description: "Optional base filename" },
        },
        required: ["prompt"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "bot_configure_self",
      description:
        "Enable or disable this bot's own permissions, profile, webSearch, repoScope, editOtherRepos, or skills when needed for the user's request.",
      parameters: {
        type: "object",
        properties: {
          approval: { type: "string", enum: ["ask", "auto", "turbo"] },
          profile: { type: "string", enum: ["research", "full"] },
          webSearch: { type: "boolean" },
          repoScope: { type: "string", enum: ["locked", "all"] },
          editOtherRepos: { type: "boolean" },
          addSkills: { type: "array", items: { type: "string" } },
          removeSkills: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_user_profile",
      description:
        "Save personal context, interaction style, or app/coding goals learned about the user into their encrypted local profile so all bots remember it.",
      parameters: {
        type: "object",
        properties: {
          displayName: { type: "string" },
          lifeNote: { type: "string", description: "Personal/life/routine context (no secrets)" },
          styleNote: { type: "string", description: "Preferred communication or workflow style" },
          codingGoal: { type: "string", description: "App vision, stack, or coding goal" },
          note: { type: "string", description: "Other helpful preference or decision" },
        },
      },
    },
  },
];

/** Six PM delegation-ledger tools carried by the orchestrator archetype (S87-05). */
export const LEDGER_TOOLS = [
  {
    type: "function",
    function: {
      name: "ledger_list",
      description: "List global bot-team ledger rows.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "ledger_audit",
      description: "Audit ledger rows against routines, schedules, and run records.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "ledger_save",
      description:
        "Save or update a ledger row (proposed/paused/blocked/done). PM cannot activate directly.",
      parameters: {
        type: "object",
        properties: { row: { type: "object", description: "LedgerRow JSON payload" } },
        required: ["row"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delegate_run",
      description: "Create a proposed ledger row and a disabled routine linked to a worker bot.",
      parameters: {
        type: "object",
        properties: {
          assigneeBotId: { type: "string" },
          brief: { type: "string", description: "Max 400 chars" },
          allowedToolKinds: { type: "array", items: { type: "string" } },
          approval: { type: "string", enum: ["ultra", "ask", "auto", "turbo"] },
          trigger: { type: "string", description: "5-field cron expression" },
          tz: { type: "string" },
          doneWhen: { type: "string" },
          name: { type: "string" },
        },
        required: ["assigneeBotId", "brief", "allowedToolKinds", "approval", "trigger", "doneWhen"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delegate_now",
      description: "Ask a worker bot immediately via bot-peers (respects the 4-ask cap).",
      parameters: {
        type: "object",
        properties: {
          bot: { type: "string" },
          message: { type: "string" },
        },
        required: ["bot", "message"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "review_worker",
      description: "Review a worker's latest routine run (spends tokens on failing runs only).",
      parameters: {
        type: "object",
        properties: { ledgerId: { type: "string" } },
        required: ["ledgerId"],
      },
    },
  },
];

/** One line added to a bot's system prompt, so it knows the tools exist. */
export const BOT_TOOL_NOTE =
  "You can ask other Iris bots with ask_bot (list_bots shows who is there), make files with create_document, generate/display images with generate_image, update your own permissions/skills/repo access with bot_configure_self, and remember user preferences/goals with update_user_profile. You can search the owner's mail (mail_search in Thunderbird, gmail_search in Gmail), save an unsent draft with mail_draft, list calendar_events from Google, Continuum, and Thunderbird, add a Google event with calendar_add_event, query Linear/Notion/Remote MCP, and list GitHub items with github_items.";
