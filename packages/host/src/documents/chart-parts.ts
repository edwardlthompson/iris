export const CHART_W = 1200;
export const CHART_H = 700;
export const PALETTE = ["#2563eb", "#16a34a", "#f97316", "#9333ea", "#dc2626", "#0891b2"];

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** The title and the legend strip shared by every chart kind. */
export function chartHeader(title: string | undefined, names: string[]): string {
  const heading = title
    ? `<text x="60" y="58" font-size="34" font-weight="bold" fill="#111827">${esc(title)}</text>`
    : "";
  let x = 60;
  const legend = names.map((name, i) => {
    const label = name.slice(0, 28);
    const item =
      `<rect x="${x}" y="84" width="18" height="18" fill="${PALETTE[i % PALETTE.length]}"/>` +
      `<text x="${x + 26}" y="99" font-size="20" fill="#374151">${esc(label)}</text>`;
    x += 46 + label.length * 11;
    return item;
  });
  return heading + legend.join("");
}

export function svgFrame(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_W}" height="${CHART_H}" viewBox="0 0 ${CHART_W} ${CHART_H}" font-family="Arial, Helvetica, sans-serif"><rect width="100%" height="100%" fill="#ffffff"/>${body}</svg>`;
}
