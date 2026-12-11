/**
 * Standard normal distribution helpers.
 *
 * normCdf uses the double-precision algorithm from Graeme West,
 * "Better approximations to cumulative normal functions" (2005), based on
 * Hart (1968), algorithm 5666. Absolute error is about 1e-14, far tighter than
 * the common Abramowitz–Stegun 26.2.17 approximation (~7.5e-8), so put–call parity
 * and IV round-trip tests can use tight tolerances.
 *
 * It is built so that normCdf(x) + normCdf(−x) = 1 exactly (up to one rounding),
 * which is what makes put–call parity hold for prices from our pricer.
 */

const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

/** Standard normal density n(x) = e^(−x²/2) / √(2π). */
export function normPdf(x: number): number {
  return INV_SQRT_2PI * Math.exp(-0.5 * x * x);
}

/** Standard normal cumulative distribution N(x) = P(Z ≤ x). */
export function normCdf(x: number): number {
  const a = Math.abs(x);
  let tail: number; // P(Z > |x|)

  if (a > 37) {
    tail = 0;
  } else {
    const e = Math.exp(-0.5 * a * a);
    if (a < 7.07106781186547) {
      let num = 3.52624965998911e-2 * a + 0.700383064443688;
      num = num * a + 6.37396220353165;
      num = num * a + 33.912866078383;
      num = num * a + 112.079291497871;
      num = num * a + 221.213596169931;
      num = num * a + 220.206867912376;

      let den = 8.83883476483184e-2 * a + 1.75566716318264;
      den = den * a + 16.064177579207;
      den = den * a + 86.7807322029461;
      den = den * a + 296.564248779674;
      den = den * a + 637.333633378831;
      den = den * a + 793.826512519948;
      den = den * a + 440.413735824752;

      tail = (e * num) / den;
    } else {
      // Continued fraction for the far tail.
      let b = a + 0.65;
      b = a + 4 / b;
      b = a + 3 / b;
      b = a + 2 / b;
      b = a + 1 / b;
      tail = e / b / 2.506628274631;
    }
  }

  return x > 0 ? 1 - tail : tail;
}
