import { formatYear } from './history';
import type { LetterFile } from './types';

/** Every documented year of a letter. */
export const stopsOf = (file: LetterFile) => [...new Set(file.lines.flatMap((l) => l.stages.map((s) => s.year)))].sort((a, b) => a - b);

/** What a link says about the page it leads to. */
export function tell(file?: LetterFile, year?: number): { title: string; description: string } {
  if (!file) return { title: 'Letters: where the alphabet comes from', description: 'Four thousand years of the alphabet, stroke by stroke: watch every letter change.' };
  const was = `${file.letter} was ${file.was.what}`;
  if (year === undefined) return { title: was, description: 'Watch it change, stroke by stroke.' };
  const stop = stopsOf(file).findLast((s) => s <= Math.round(year));
  const forms = file.lines.filter((l) => !l.onward).flatMap((l) => l.stages).filter((s) => s.year === stop);
  const names = [...new Set(forms.map((s) => `${s.name}, ${s.place}.`))];
  return { title: `${file.letter} in ${formatYear(year)}`, description: [...names, `${was}.`].join(' ') };
}
