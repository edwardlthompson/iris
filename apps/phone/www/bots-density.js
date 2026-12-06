/**
 * Density of the Bots page. Compact is the default and keeps the tighter layout the page has always had.
 * Comfortable gives the rail and the thread more room. The choice is kept on this device, and the page
 * sets it on its root as data-density, which bots-tab.css reads.
 */
export const BOTS_DENSITY_DEFAULT = "compact";
export const BOTS_DENSITY_KEY = "iris.botsDensity";

/** Any value other than "comfortable" reads as the default, so a bad saved value never breaks the page. */
export function normalizeBotsDensity(value) {
  return value === "comfortable" ? "comfortable" : BOTS_DENSITY_DEFAULT;
}

/** The saved density, or the default when nothing is saved or storage cannot be read. */
export function readBotsDensity(storage) {
  try {
    return normalizeBotsDensity(storage?.getItem(BOTS_DENSITY_KEY));
  } catch {
    return BOTS_DENSITY_DEFAULT;
  }
}

/** Saves the density and returns the value kept. A storage that refuses the write only loses the save. */
export function saveBotsDensity(value, storage) {
  const density = normalizeBotsDensity(value);
  try {
    storage?.setItem(BOTS_DENSITY_KEY, density);
  } catch {
    /* storage unavailable or full: the choice lasts for this session only */
  }
  return density;
}

/** The browser's localStorage, or undefined where the browser refuses access to it. */
export function densityStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** The Comfortable / Compact switch. The segment for the density in use is pressed. */
export function botsDensitySwitchHtml(density) {
  const current = normalizeBotsDensity(density);
  const segment = (value, label) => {
    const on = value === current;
    return (
      `<button type="button" class="botsDensityBtn${on ? " on" : ""}" data-bt="density" data-density="${value}"` +
      ` aria-pressed="${on ? "true" : "false"}">${label}</button>`
    );
  };
  return (
    `<div class="botsDensity" role="group" aria-label="Density">` +
    segment("comfortable", "Comfortable") +
    segment("compact", "Compact") +
    `</div>`
  );
}
