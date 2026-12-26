import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { windows } from '../scripts/windows';
import { inkStage } from '../src/engine/ribbon';
import type { LetterFile } from '../src/engine/types';
import { inkBox, windowKey } from '../src/engine/window';

describe('the windows on the photographs', () => {
  const cuts = windows();
  const seen = readdirSync('letters').filter((f) => /^[^.]+\.yaml$/.test(f) && !/^(palette|seen)/.test(f))
    .flatMap((f) => (parse(readFileSync(`letters/${f}`, 'utf8')) as LetterFile).lines.flatMap((l) => l.stages ?? []).filter((s) => s.seen));

  it('cuts none of the letter off', () => {
    const cut = seen.filter((s) => {
      const { at: [x, y], scale } = s.seen!;
      const { box, photo: { size } } = cuts.get(windowKey(s.seen!))!;
      const ink = inkBox(inkStage(s));
      // The photograph's own edge is as far as anyone can see.
      return box.left > Math.max(0, ink.left / scale + x) || box.top > Math.max(0, ink.top / scale + y)
        || box.left + box.width < Math.min(size[0], ink.right / scale + x) || box.top + box.height < Math.min(size[1], ink.bottom / scale + y);
    });
    expect(cut.map((s) => `${s.name} ${s.year}`)).toEqual([]);
  });
});
