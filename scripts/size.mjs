/** The bar's size as a percentage of Argon's own. */
export const SIZE = { min: 100, max: 300, step: 10, initial: 150 };

/** The number the stylesheet multiplies the bar by, for a size in percent. */
export function sizeFactor(percent) {
  const size = Number.isFinite(percent) ? percent : SIZE.initial;
  return Math.min(SIZE.max, Math.max(SIZE.min, size)) / 100;
}
