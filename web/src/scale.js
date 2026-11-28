import { scaleSequential, scaleSequentialLog } from 'd3-scale';
import { interpolateViridis, interpolateYlGnBu, interpolateYlOrRd } from 'd3-scale-chromatic';

// Viridis for neutral data: readable for color-blind users and high contrast on the dark globe
const PALETTES = { better: interpolateYlGnBu, worse: interpolateYlOrRd, neutral: interpolateViridis };

/** Latest year that has at least 80% of the best year's country coverage. */
export function latestGoodYear(data) {
  const counts = {};
  for (const byYear of Object.values(data)) for (const y in byYear) counts[y] = (counts[y] || 0) + 1;
  const best = Math.max(...Object.values(counts));
  return Math.max(...Object.keys(counts).filter((y) => counts[y] >= 0.8 * best).map(Number));
}

export function quantile(sorted, p) {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
}

/**
 * Color scale over all of an indicator's values (all years, so colors compare across years).
 * The ends are the 2nd and 98th percentiles, so one extreme country (Hong Kong's coffee) does not wash out
 * the rest; values past them get the end colors. Skewed positive data (population, GDP) gets a log scale.
 */
export function makeScale(values, higherIs) {
  const sorted = [...values].sort((a, b) => a - b);
  const lo = quantile(sorted, 0.02);
  const hi = quantile(sorted, 0.98);
  const log = lo > 0 && hi / lo > 100;
  const palette = PALETTES[higherIs] || PALETTES.neutral;
  const color = higherIs === 'neutral' || !PALETTES[higherIs]
    ? palette
    : (t) => palette(0.15 + 0.85 * t); // skip the palest end, which vanishes on a dark globe
  const d3scale = (log ? scaleSequentialLog : scaleSequential)([lo, hi === lo ? lo + 1 : hi], color).clamp(true);
  const scale = (v) => (log && v <= 0 ? color(0) : d3scale(v));
  return { scale, lo, hi, log, color, clippedLo: sorted[0] < lo, clippedHi: sorted.at(-1) > hi };
}
