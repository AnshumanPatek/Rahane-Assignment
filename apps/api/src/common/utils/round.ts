/**
 * Round half away from zero to `dp` decimal places, for presentation only.
 *
 * The engine never rounds; values are rounded once, here, at the API boundary.
 * Number.EPSILON nudges values like 1.005 (stored as 1.00499999…) the right way.
 */
export function round(value: number, dp: number): number {
  const f = 10 ** dp;
  const r = (Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * f)) / f;
  return r === 0 ? 0 : r; // never return −0
}
