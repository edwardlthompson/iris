import type { ChangedFile } from "./workspace-file.js";

/** What the paired phones get after an agent turn ends: the files git now reports as changed. */
export interface FilesRefreshMessage {
  type: "files_refresh";
  files: ChangedFile[];
}

/**
 * Reads the changed files for the phones. `read` is injected, so a test can stand in for git. Returns null when
 * the read throws, so a failed read sends nothing and the phones keep the list they have.
 */
export async function readFilesRefresh(
  read: () => Promise<ChangedFile[]>,
): Promise<FilesRefreshMessage | null> {
  try {
    return { type: "files_refresh", files: await read() };
  } catch {
    return null;
  }
}
