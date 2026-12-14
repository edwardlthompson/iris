/**
 * The command-line tools the onboarding can check and set up. Every command here is one the official
 * pages show (checked on 29 November 2026), or one verified in the spikes (docs/features/cli-legs.md).
 * The onboarding only ever runs these fixed entries. It never runs text sent from a phone.
 */
export type CliToolId = "cursor" | "antigravity" | "grok" | "gemini";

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
  /** The install command for each system. The person sees it before it runs. */
  install: { windows: string; unix: string };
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
];
