import type { Figure } from './history';

/** The capital and the small letter where both exist, or the one form there is. */
export const pair = (figures: Figure[], lines: { id: string }[]): Figure[] => {
  // A guest from another letter's page does not stand for this one.
  const alive = figures.filter((f) => f.opacity > 0.5 && !f.line.id.startsWith('to-'));
  const named = (id: string) => lines.some((l) => l.id === id);
  // Lost letters name a form after themselves (ash, eth, thorn, wynn): it stands in for the capital or small letter they lack.
  const other = alive.find((f) => f.line.id !== 'capital' && f.line.id !== 'small');
  const capital = alive.find((f) => f.line.id === 'capital') ?? (named('capital') ? undefined : other);
  const small = alive.find((f) => f.line.id === 'small') ?? (named('small') ? undefined : other);
  // A small letter only just leaving its capital is not one yet.
  return [...new Set([capital, small && capital && small.apart < 0.5 ? undefined : small])].filter((f) => f !== undefined);
};
