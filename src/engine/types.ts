/** What a letter file (letters/*.yaml) may say. See README for the drawing guide. */

/** The writing tool. Stages set a default; any stroke can override any field. */
export interface Pen {
  /** Nib width in units (cap height is 700). */
  width: number;
  /** Nib thickness as a share of width: 1 = round point. In handwriting, below 0.5 the nib has a straight edge. */
  thin?: number;
  /** Angle at which the nib is held, degrees anticlockwise from horizontal. */
  angle?: number;
  /** Thickness multipliers spread evenly along the stroke. */
  swell?: number[];
}

export interface End {
  /** Angle of the end edge, degrees anticlockwise from horizontal. Default: square to the stroke. */
  cut?: number;
  /** How far the serif reaches past the stem: [left, right]. */
  serif?: [number, number];
  /**
   * Bring the end to a point: trim it along this angle, starting from one corner.
   * For two legs that meet, give the angle of the other leg. Needs `cut`.
   */
  point?: number;
  /** With `point`: how much of the end stays flat, from that corner on. For two legs that meet, the width of their shared top. */
  flat?: number;
  /** Round the end off. */
  round?: boolean;
  /** How far this end's serif curves back along the stroke, where it differs from the stage's. */
  bracket?: number;
}

export interface Stroke extends Partial<Pen> {
  /** Centre line as SVG path data. Baseline is y=0, cap height y=-700, x is centred on 0. */
  d: string;
  start?: End;
  end?: End;
  /** Written in one movement, even where a broad nib goes up against its edge. For a light sweep that the original shows; without it the pen lifts there. */
  sweep?: boolean;
}

export interface Stage {
  year: number;
  circa?: boolean;
  name: string;
  place: string;
  /** [longitude, latitude] */
  at: [number, number];
  /** Key into palette.yaml grounds. */
  ground: string;
  /** At most 45 characters: it has to be read before the letter moves on. */
  note?: string;
  /** Another letter's page, at the year the two part. Worked out by family.ts. */
  link?: { letter: string; year: number };
  pen: Pen;
  /** Corner softness, in units. */
  soft?: number;
  /** Default end treatment for all strokes. */
  ends?: End;
  /** Serif slab thickness and the length of the curve joining it to the stem. */
  serif?: { slab: number; bracket: number };
  /** Keyed by strand; `strand.anything` adds a further stroke to the same strand. */
  strokes: Record<string, Stroke>;
  /** How the letter was written, for forms made by a moving pen. Its strokes end in the nib's own mark, not in `ends`. */
  hand?: Hand;
  /** Drawn and coloured in like a picture, not written: a grand initial. It has no `hand`. */
  painted?: boolean;
  /** Taken over from the letter this one began as, which may well live on. Worked out by family.ts. */
  borrowed?: boolean;
  /** The real thing: where this very form stands in a photograph. */
  seen?: Seen;
}

export interface Seen {
  /** Key into photos/photos.yaml. */
  photo: string;
  /** The pixel under the drawing's origin: middle of the letter, on the baseline. */
  at: [number, number];
  /** Letter units to a pixel. */
  scale: number;
  /** Placed by eye: too faint for `fit check` to judge. */
  eye?: boolean;
  /** Neighbouring letters that touch this one, or crowd it: boxes [left, top, right, bottom] in letter units that measuring and fitting pass over. */
  not?: [number, number, number, number][];
  /** Every copy of this letter on the page, for a rare one: left to itself, tools/stack.py would count others that look like it. */
  copies?: [number, number][];
}

/** A printed letter averaged over many copies on its page, each point then called ink or paper: tools/stack.py. */
export interface Average {
  form: string;
  copies: number;
  scale: number;
  /** The outline, in letter units. */
  d: string;
}

export interface Photo {
  file: string;
  /** Width and height in pixels. */
  size: [number, number];
  /** A table with dated columns: the right edge of each in pixels, and its first and last year. */
  dates?: [number, number, number][];
  /** Light ink on a dark ground. */
  light?: boolean;
  /** Stone, leather or metal whose grain and shadows look like ink: `fit missed` cannot tell what was left out. */
  rough?: boolean;
  /** Hardly any difference between letter and ground: the page shows it with more contrast. We measure it as it is. */
  faint?: boolean;
  /** What it shows, in a few words. */
  what: string;
  /** Who to thank, and under which licence it may be shown. */
  credit: string;
  licence: string;
  source: string;
}

export interface Hand {
  /** What the scribe held. */
  tool: string;
  /** Strokes in the order they were made. A leading minus means drawn from end to start. */
  order: string[];
  /** 1 = a careful book hand; higher is quicker. */
  pace?: number;
}

export interface Line {
  id: string;
  /** The line this one grows out of. */
  from?: string;
  /** The other letter this one began as: its forms up to our first are ours too. `at` is the year of the form that leaves it, if that is not our first. */
  begins?: { letter: string; line: string; at?: number };
  /** A form of another letter that has a page of its own, but belongs in this story too. Stands in for `stages`. */
  visits?: { letter: string; line: string; year: number };
  /** The letter this form goes on to become, on a page of its own. Worked out by family.ts. */
  onward?: string;
  /** Set when the form died out. */
  until?: number;
  /** Size it settles to after its last documented form (default 1). */
  size?: number;
  stages: Stage[];
}

/** One stroke followed through its whole life. */
export interface Strand {
  ink: string;
  story: string;
  /** Another strand that it makes one thing with, as the two arms of the first v in w: they share an ink and a story, and light up together. A file needs to say no more than this. */
  with?: string;
}

export interface LetterFile {
  letter: string;
  strands: Record<string, Strand>;
  lines: Line[];
  /** Ends the sentence “A was …” on the front page. `year` is when it looked like that; without one, at the start.
   * A `quiet` letter takes no turn by itself there, only when pointed at: its origin is unsure, dull, or few readers know the letter. */
  was: { what: string; year?: number; quiet?: boolean };
}

export interface Palette {
  grounds: Record<string, string>;
  inks: Record<string, string>;
  /** The same inks, as light on a dark screen. */
  lights: Record<string, string>;
}
