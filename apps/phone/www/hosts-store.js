/** Saved multi-host profiles (`iris.hosts`) so one phone can switch between several PCs (D-026). */
const KEY = "iris.hosts";

export function listSavedHosts() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveHostProfile({ name, host, code }) {
  const cleanHost = String(host || "").trim();
  if (!cleanHost) return listSavedHosts();
  const list = listSavedHosts().filter((h) => h.host !== cleanHost);
  list.unshift({
    name: String(name || cleanHost).trim(),
    host: cleanHost,
    code: String(code || "").trim(),
    savedAt: Date.now(),
  });
  const trimmed = list.slice(0, 12);
  localStorage.setItem(KEY, JSON.stringify(trimmed));
  return trimmed;
}

export function removeHostProfile(host) {
  const list = listSavedHosts().filter((h) => h.host !== host);
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}
