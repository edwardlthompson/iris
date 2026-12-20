/**
 * Arguments for the host CLI (`iris-host`). The CLI starts the daemon on every run, so it checks for a help request
 * before anything else: --help must print the usage text and exit without binding a port, opening a log or reading keys.
 */

/** True when the arguments ask for the usage text. */
export function wantsHelp(args: readonly string[]): boolean {
  return args.includes("--help") || args.includes("-h");
}

/** Usage text for `iris-host`. It says that --help does not start the host. */
export function hostUsage(): string {
  return [
    "Usage: iris-host [--help]",
    "",
    "Starts the Iris host: the pairing code, the LAN WebSocket and the leg runtime.",
    "Pass --help (or -h) to print this text and exit. --help does not start the host.",
  ].join("\n");
}
