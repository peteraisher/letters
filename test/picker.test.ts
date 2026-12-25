import { expect, test } from 'vitest';
import { letters } from '../src/data';
import { History } from '../src/engine/history';
import { pair } from '../src/engine/pair';

const shown = (letter: string, year: number) => {
  const file = letters.get(letter)!;
  return pair(new History(file).figures(year), file.lines).map((f) => f.line.id).join(' ');
};

test('the A–Z sheet shows capital and small letter together once both exist', () => {
  for (const [letter, { lines }] of letters) if (lines.some((l) => l.id === 'capital')) expect(shown(letter, 1927), letter).toMatch(/^capital \S+$/);
});

test('one form stands alone, and lost letters stand under their own names', () => {
  expect(shown('B', -650)).toBe('capital');
  expect(shown('Y', -650)).toBe('capital');
  expect(shown('U', 1000)).toBe('small');
  expect(shown('Þ', 1000)).toBe('thorn');
  expect(shown('Ƿ', 1000)).toBe('wynn small');
  expect(shown('Ð', 1000)).toBe('capital eth');
});
