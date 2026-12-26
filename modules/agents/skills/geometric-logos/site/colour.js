// Keeps the bench readable whatever colours are chosen for the drawing.

const DARK_TEXT = "#000000";
const LIGHT_TEXT = "#ffffff";

/** "#abc", "abc" or "aabbcc" as "#aabbcc", or null if it isn't a hex colour. */
export function parseHex(text) {
  const digits = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`;
  if (/^[0-9a-f]{3}$/.test(digits)) return `#${[...digits].map((d) => d + d).join("")}`;
  return null;
}

/** WCAG relative luminance of a "#rrggbb" colour. */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Text and accent colours for the page: the drawing's own where they can be read on its paper. */
export function pageColours({ paper, ink, guide }) {
  const dark = contrast(LIGHT_TEXT, paper) > contrast(DARK_TEXT, paper);
  const text = contrast(ink, paper) >= 7 ? ink : dark ? LIGHT_TEXT : DARK_TEXT;
  return { dark, text, accent: contrast(guide, paper) >= 2.5 ? guide : text };
}
