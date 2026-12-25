import type { LetterFile, Line } from './types';

/**
 * Joins letters that share a history. A line that `begins` in another letter takes over that letter's
 * early forms; the other letter in turn shows the newcomer leaving. Each links to the other's page.
 * A line that `visits` shows one form of a letter that is not related by shape, and links to its page.
 */
export function family(files: Map<string, LetterFile>): Map<string, LetterFile> {
  const guests = new Map<string, Line[]>();
  const strands = new Map([...files].map(([k, f]) => [k, { ...f.strands }]));

  const joined = new Map([...files].map(([letter, file]) => {
    const lines = file.lines.map((line): Line => {
      if (line.visits) {
        const { letter: home, line: id, year } = line.visits;
        const stage = files.get(home)?.lines.find((l) => l.id === id)?.stages.find((s) => s.year === year);
        if (!stage) throw new Error(`${letter}: "${line.id}" shows an unknown form, ${home} ${id} ${year}`);
        strands.set(letter, { ...files.get(home)!.strands, ...strands.get(letter)! });
        return { ...line, stages: [{ ...stage, link: { letter: home, year } }] };
      }
      if (!line.begins) return line;
      const { letter: origin, line: id } = line.begins;
      const source = files.get(origin)?.lines.find((l) => l.id === id);
      if (!source) throw new Error(`${letter}: "${line.id}" begins in an unknown line, ${origin} ${id}`);
      const [first, ...rest] = line.stages;
      const { year } = first;
      strands.set(letter, { ...files.get(origin)!.strands, ...file.strands });
      strands.set(origin, { ...file.strands, ...strands.get(origin)! });
      guests.set(origin, [...(guests.get(origin) ?? []), { id: `to-${letter}-${line.id}`, from: id, onward: letter, stages: [{ ...first, link: { letter, year } }] }]);
      return { ...line, stages: [...source.stages.filter((s) => s.year < year), { ...first, link: { letter: origin, year } }, ...rest] };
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
