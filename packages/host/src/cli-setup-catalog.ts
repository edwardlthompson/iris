/**
 * The command-line tools the onboarding can check and set up. Every command here is one the official
 * pages show (checked on 29 November 2026), or one verified in the spikes (docs/features/cli-legs.md).
 * The onboarding only ever runs these fixed entries. It never runs text sent from a phone.
 */
export type CliToolId =
  | "cursor"
  | "antigravity"
  | "grok"
  | "gemini"
  | "kiro"
  | "fx"
  | "copilot"
  | "pi";

/** How the onboarding finds out whether the person is signed in. */
export type SignInCheck =
  /** Runs `<tool> <args>` and looks for text in its output. */
  | {
      kind: "output";
      args: readonly string[];
      signedInText: string;
      notSignedInText: string | null;
    }
  /** Runs `<tool> <args>` and reads the exit code: 0 means signed in. */
  | { kind: "exit"; args: readonly string[] }
  /** A session can be created over the tool's ACP server. */
  | { kind: "acp" }
  /** A credentials file exists under the home folder. */
  | { kind: "file"; relativePath: string };

export type CliCatalogEntry = {
  id: CliToolId;
  name: string;
  /** The name the terminal runs. */
  command: string;
  /** Recommended tools are counted in the checklist's progress. */
  recommended: boolean;
  /**
   * The install command for each system. The person sees it before it runs. Null means the tool has no installer for
   * that system, and the install step refuses to run rather than guess a command.
   */
  install: { windows: string | null; unix: string };
  /** Where the install comes from, in words, for the confirmation step. */
  installSource: string;
  /** Arguments for the read-only version check, or null when no version check is documented. */
  versionArgs: readonly string[] | null;
  /** Arguments that open the tool's sign-in, or null when the tool has no sign-in step. */
  signInArgs: readonly string[] | null;
  signInCheck: SignInCheck | null;
  /** The oldest version Iris supports for sign-in, or null when any version works. */
  minVersion?: string;
  /** The tool's ACP server, which Iris talks to, or null when there is none. */
  acp: { args: readonly string[]; authMethod: string | null } | null;
  signInCommand: string | null;
  signInNote: string;
  note: string;
  guide: string;
};

export const CLI_CATALOG: readonly CliCatalogEntry[] = [
  {
    id: "cursor",
    name: "Cursor CLI",
    command: "agent",
    recommended: true,
    install: {
      windows: "irm 'https://cursor.com/install?win32=true' | iex",
      unix: "curl https://cursor.com/install -fsS | bash",
    },
    installSource: "cursor.com",
    versionArgs: ["--version"],
    signInArgs: ["login"],
    signInCheck: {
      kind: "output",
      args: ["status"],
      signedInText: "logged in",
      notSignedInText: "not logged in",
    },
    acp: { args: ["acp"], authMethod: "cursor_login" },
    signInCommand: "agent login",
    signInNote: "Follow its steps. Then run agent status to check.",
    note: "",
    guide: "cursor.com/docs/cli/installation",
  },
  {
    id: "antigravity",
    name: "Antigravity CLI",
    command: "agy",
    recommended: true,
    install: {
      windows: "irm https://antigravity.google/cli/install.ps1 | iex",
      unix: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    },
    installSource: "antigravity.google",
    versionArgs: ["--version"],
    signInArgs: ["login"],
    signInCheck: { kind: "exit", args: ["login", "--status"] },
    minVersion: "1.5.28",
    acp: { args: ["acp"], authMethod: null },
    signInCommand: "agy login",
    signInNote: "Answer the setup questions. Then sign in with Google in the browser.",
    note: "",
    guide: "antigravity.google/docs/getting-started?tab=cli",
  },
  {
    id: "grok",
    name: "Grok Build",
    command: "grok",
    recommended: false,
    install: {
      windows: "irm https://x.ai/cli/install.ps1 | iex",
      unix: "curl -fsSL https://x.ai/cli/install.sh | bash",
    },
    installSource: "x.ai",
    versionArgs: null,
    signInArgs: ["login"],
    signInCheck: {
      kind: "output",
      args: ["models"],
      signedInText: "you are logged in",
      notSignedInText: null,
    },
    acp: null,
    signInCommand: "grok login",
    signInNote:
      "The browser sign-in opens. On a remote machine, use grok login --device-auth instead.",
    note: "Check access and pricing first. Iris does not use Grok Build yet.",
    guide: "docs.x.ai/build/overview",
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    command: "gemini",
    recommended: false,
    install: {
      windows: "npm install -g @google/gemini-cli",
      unix: "npm install -g @google/gemini-cli",
    },
    installSource: "the npm registry",
    versionArgs: null,
    signInArgs: null,
    signInCheck: { kind: "file", relativePath: ".gemini/oauth_creds.json" },
    acp: null,
    signInCommand: null,
    signInNote:
      "Use a paid API key or a Gemini Code Assist license. The project page explains how.",
    note: "Not for personal Google accounts. Those lost access on 18 June 2026. Use Antigravity instead.",
    guide: "github.com/google-gemini/gemini-cli",
  },
  {
    id: "kiro",
    name: "Kiro CLI",
    command: "kiro-cli",
    recommended: false,
    install: {
      windows: "irm 'https://cli.kiro.dev/install.ps1' | iex",
      unix: "curl -fsSL https://cli.kiro.dev/install | bash",
    },
    installSource: "cli.kiro.dev",
    versionArgs: null,
    signInArgs: ["login"],
    // Kiro's own login stores the access token inside Kiro (--auth-method=cli). Iris checks sign-in by opening a session.
    signInCheck: { kind: "acp" },
    acp: { args: ["acp", "--agent-engine=v3", "--auth-method=cli"], authMethod: null },
    signInCommand: "kiro-cli login",
    signInNote: "Follow its steps. Iris then checks that Kiro answers over its ACP server.",
    note: "Kiro's autopilot is on only for Turbo. Every other level asks before writes and commands.",
    guide: "kiro.dev/docs/cli",
  },
  {
    id: "fx",
    name: "fx",
    command: "fx",
    recommended: false,
    install: {
      // fx's installer is for macOS and Linux only (fx.sh). Windows has none, so the install step refuses to run.
      windows: null,
      unix: "curl -fsSL https://fx.sh/setup.sh | bash",
    },
    installSource: "fx.sh",
    versionArgs: null,
    signInArgs: ["login"],
    signInCheck: { kind: "acp" },
    acp: { args: ["acp"], authMethod: null },
    signInCommand: "fx login",
    signInNote: "Follow its steps. Iris then checks that fx answers over its ACP server.",
    note: "fx needs 0.0.13 or newer, and 0.0.14 or newer for Turbo (Full access). Its own backends and login are used; Iris adds none.",
    guide: "fx.sh",
  },
  {
    id: "copilot",
    name: "GitHub Copilot CLI",
    command: "copilot",
    recommended: false,
    install: {
      windows: "npm install -g @github/copilot",
      unix: "npm install -g @github/copilot",
    },
    installSource: "the npm registry (@github/copilot)",
    versionArgs: null,
    signInArgs: ["login"],
    // Copilot's own login is used. Iris checks sign-in by opening a session over Copilot's ACP server.
    signInCheck: { kind: "acp" },
    acp: { args: ["--acp"], authMethod: null },
    signInCommand: "copilot login",
    signInNote:
      "Sign in with a GitHub account that has Copilot. Iris then checks that Copilot answers over its ACP server.",
    note: "Iris does not pass your GitHub token to Copilot, since that would replace its login. A COPILOT_GITHUB_TOKEN you save does apply.",
    guide: "docs.github.com/en/copilot/how-tos/copilot-cli",
  },
  {
    id: "pi",
    name: "Pi",
    command: "pi-acp",
    recommended: false,
    install: {
      windows:
        "npm install -g --ignore-scripts @earendil-works/pi-coding-agent; npm install -g pi-acp@0.0.36",
      unix:
        "npm install -g --ignore-scripts @earendil-works/pi-coding-agent && npm install -g pi-acp@0.0.36",
    },
    installSource: "the npm registry (Pi and the pi-acp adapter)",
    versionArgs: null,
    signInArgs: null,
    signInCheck: { kind: "acp" },
    acp: { args: [], authMethod: null },
    signInCommand: "pi",
    signInNote:
      "Run pi in a terminal, type /login, and choose your model provider. Iris then checks that pi-acp answers. Pi needs Node.js 22.19 or newer.",
    note: "pi-acp is a third-party adapter, pinned to 0.0.36. Pi keeps its own models and sign-in.",
    guide: "pi.dev",
  },
];
