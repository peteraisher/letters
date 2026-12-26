import { expect, it } from 'vitest';
import { round } from '../src/engine/round';

it('gives everyone a turn before anyone has another, never next door to the last one while there is a choice', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const items = Array.from({ length: 31 }, (_, i) => i);
  const turns = round(items, 0, (a, b) => Math.abs(a - b) > 2, random);
  const seen = Array.from({ length: 31 + 30 * 20 }, () => turns.next().value);
  expect(seen[0]).toBe(0);
  expect(new Set(seen.slice(0, 31)).size).toBe(31);
  for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  const close = seen.slice(1).filter((x, i) => Math.abs(x - seen[i]) <= 2).length;
  expect(close / seen.length).toBeLessThan(0.05);
  expect(seen.slice(1, 32)).not.toEqual([...seen.slice(1, 32)].sort((a, b) => a - b));
});
