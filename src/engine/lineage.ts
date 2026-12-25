import type { Figure, History } from './history';

/** One line of a letter, followed back through whatever it grew out of. */
export class Lineage {
  /** Where the capital, or whatever stands for it, is today; or was last seen. */
  readonly home: number;
  /** When it looked like what the letter's file says it was. */
  readonly origin: number;
  private readonly id: string;

  constructor(readonly history: History) {
    const { lines, was } = history.file;
    const line = lines.find((l) => l.id === 'capital') ?? lines[0];
    this.id = line.id;
    this.home = line.until === undefined ? history.now : line.stages.at(-1)!.year;
    this.origin = was.year ?? history.stops[0];
  }

  at(year: number): Figure {
    const { figures, file } = { figures: this.history.figures(year), file: this.history.file };
    let id: string | undefined = this.id;
    while (id) {
      const found = figures.find((f) => f.line.id === id);
      if (found) return found;
      id = file.lines.find((l) => l.id === id)?.from;
    }
    throw new Error(`${file.letter}: nothing to show for ${year}`);
  }
}
