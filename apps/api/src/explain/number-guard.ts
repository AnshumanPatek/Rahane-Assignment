/**
 * Checks that every number in the model's answer appears in the facts it was given.
 *
 * Numbers are compared after removing ₹, commas and trailing zeros, so "₹5,200",
 * "5200" and "5,200.00" all count as the same value. Small whole numbers (0–10) are
 * always allowed: "1 lot", "3 sections", "2 breakevens" are not invented figures.
 */
const NUMBER_RE = /\d[\d,]*(?:\.\d+)?/g;

export function normalizeNumber(raw: string): string {
  const n = Number(raw.replace(/,/g, ''));
  return Number.isFinite(n) ? String(n) : raw;
}

export function extractNumbers(text: string): string[] {
  return (text.match(NUMBER_RE) ?? []).map(normalizeNumber);
}

export function findUnknownNumbers(answer: string, factsText: string): string[] {
  const allowed = new Set(extractNumbers(factsText));
  for (let i = 0; i <= 10; i++) allowed.add(String(i));
  // Strip the fixed disclaimer and section titles before checking.
  const unknown = extractNumbers(answer).filter((n) => !allowed.has(n));
  return [...new Set(unknown)];
}
