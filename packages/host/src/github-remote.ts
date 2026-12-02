/** The owner and name of a GitHub remote URL (https, ssh or the scp form), or null for any other remote. Pure. */
export function parseGitHubRemote(url: string): { owner: string; name: string } | null {
  const m =
    /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(
      url.trim(),
    );
  const owner = m?.[1];
  const name = m?.[2];
  if (!owner || !name || owner === "." || owner === ".." || name === "." || name === "..")
    return null;
  return { owner, name };
}
