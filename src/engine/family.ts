import { strandOf } from './ribbon';
import type { LetterFile, Line, Stage } from './types';

/** A form from a letter that is no relation: its strokes are not ours, even where they have the same names, so they take the name of its home. */
const foreign = (stage: Stage, name: (key: string) => string): Stage => ({
  ...stage,
  strokes: Object.fromEntries(Object.entries(stage.strokes).map(([key, stroke]) => [name(key), stroke])),
  hand: stage.hand && { ...stage.hand, order: stage.hand.order.map((entry) => entry.replace(/^(-?)(.*)$/, (_, back, key) => back + name(key))) },
});

/**
 * Joins letters that share a history. A line that `begins` in another letter takes over that letter's
 * early forms; the other letter in turn shows the newcomer leaving. Each links to the other's page.
 * A line that `visits` shows one form of a letter that is not related by shape, and links to its page.
 */
export function family(read: Map<string, LetterFile>): Map<string, LetterFile> {
  const files = new Map([...read].map(([k, f]) => [k, {
    ...f, strands: Object.fromEntries(Object.entries(f.strands).map(([key, s]) => [key, s.with ? { ...f.strands[s.with], with: s.with } : s])),
  }]));
  const guests = new Map<string, Line[]>();
  const strands = new Map([...files].map(([k, f]) => [k, { ...f.strands }]));

  const joined = new Map([...files].map(([letter, file]) => {
    const lines = file.lines.map((line): Line => {
      if (line.visits) {
        const { letter: home, line: id, year } = line.visits;
        const stage = files.get(home)?.lines.find((l) => l.id === id)?.stages.find((s) => s.year === year);
        if (!stage) throw new Error(`${letter}: "${line.id}" shows an unknown form, ${home} ${id} ${year}`);
        const name = (key: string) => `${home}-${key}`;
        for (const key of new Set(Object.keys(stage.strokes).map(strandOf))) strands.get(letter)![name(key)] = files.get(home)!.strands[key];
        return { ...line, stages: [{ ...foreign(stage, name), link: { letter: home, year } }] };
      }
      if (!line.begins) return line;
      const { letter: origin, line: id, at } = line.begins;
      const source = files.get(origin)?.lines.find((l) => l.id === id);
      if (!source) throw new Error(`${letter}: "${line.id}" begins in an unknown line, ${origin} ${id}`);
      const first = line.stages.find((s) => s.year === at) ?? line.stages[0];
      const { year } = first;
      strands.set(letter, { ...files.get(origin)!.strands, ...file.strands });
      strands.set(origin, { ...file.strands, ...strands.get(origin)! });
      guests.set(origin, [...(guests.get(origin) ?? []), { id: `to-${letter}-${line.id}`, from: id, onward: letter, stages: [{ ...first, link: { letter, year } }] }]);
      return { ...line, stages: [...source.stages.filter((s) => s.year < line.stages[0].year).map((s) => ({ ...s, borrowed: true })), ...line.stages.map((s) => (s === first ? { ...s, link: { letter: origin, year } } : s))] };
    });
    return [letter, { ...file, lines }] as const;
  }));
  // A newcomer is seen off at the next thing that happens in the letter it leaves, be it another departure.
  for (const [origin, leaving] of guests) {
    const events = [...joined.get(origin)!.lines, ...leaving].flatMap((l) => l.stages.map((s) => s.year));
    for (const l of leaving) l.until = Math.min(...events.filter((y) => y > l.stages[0].year));
  }
  return new Map([...joined].map(([k, f]) => [k, { ...f, strands: strands.get(k)!, lines: [...f.lines, ...(guests.get(k) ?? [])] }]));
}
