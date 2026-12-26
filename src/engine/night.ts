import { lab } from 'd3-color';

/** By night nothing is printed: the strokes are light, and what they stand on is dark. It keeps its hue, and the oldest, darkest by day, now glows the most. */
export function nightGround(day: string): string {
  const { l, a, b } = lab(day);
  return lab(8 + (100 - l) * 0.75, a * 0.4, b * 0.4).formatHex();
}

/**
 * A share of an ink, such that two shares that add up to one make the whole ink where they overlap.
 * Inks multiply, so by day a share is a power of the colour. Lights add up on a screen, so by night it is a power of what the colour lacks.
 */
export function share([r, g, b]: number[], t: number, night: boolean): number[] {
  return [r, g, b].map((v) => (night ? 255 * (1 - (1 - v / 255) ** t) : 255 * (v / 255) ** t));
}
