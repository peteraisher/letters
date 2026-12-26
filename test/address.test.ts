import { beforeEach, describe, expect, it, vi } from 'vitest';
import { letters } from '../src/data';
import { stopsOf, tell } from '../src/engine/words';

/** Goes to a page and says what it asks for. */
const visit = async (to: string) => {
  const { pathname, hash } = new URL(to, 'https://example.org');
  vi.stubGlobal('location', { pathname, hash });
  return (await import('../src/address')).asked();
};

describe('addresses', () => {
  beforeEach(() => vi.unstubAllGlobals());

  it('leads back to the letter and the year it was made from', async () => {
    const { address } = await import('../src/address');
    for (const [letter, file] of letters) for (const year of [undefined, ...stopsOf(file), -1234, 811, 2026]) expect(await visit(address(letter, year)), address(letter, year)).toEqual({ letter, year });
    expect(await visit(address())).toEqual({});
  });

  it('names only pages that the build writes', async () => {
    const { address } = await import('../src/address');
    for (const [letter, file] of letters) for (const year of [-3000, 5, 811, 2026]) {
      const stop = Number(decodeURIComponent(address(letter, year).split('#')[0]).split('/').at(-2));
      expect(stopsOf(file)).toContain(stop);
    }
  });

  it('still understands the old ones', async () => {
    const { address } = await import('../src/address');
    expect(await visit(`${address()}#K/777`)).toEqual({ letter: 'K', year: 777 });
    expect(await visit(`${address()}#g`)).toEqual({ letter: 'G', year: undefined });
    expect(await visit(`${address()}#nonsense`)).toEqual({});
  });

  it('says what a link leads to', () => {
    for (const file of letters.values()) for (const year of [undefined, ...stopsOf(file)]) {
      const { title, description } = tell(file, year);
      expect(title.startsWith(`${file.letter} `)).toBe(true);
      expect(description).not.toMatch(/undefined|^\s*$/);
    }
  });
});
