import { animate } from 'motion';
import { address, follow, note } from './address';
import { alphabet, grounds, letters, lost } from './data';
import { Lineage } from './engine/lineage';
import { dropcap, onTheWay, type Spot } from './engine/dropcap';
import { round } from './engine/round';
import { reach } from './engine/row';
import { atNightfall, calm, html, svg } from './ui/dom';
import { Glyph } from './ui/glyph';

/** Width of a tile inside its edge, in letter units. */
const WIDE = 940;
/** Seconds: back to the beginning, a look at it, home again. */
const [BACK, LOOK, HOME] = [2.2, 2, 1.3];
/** How long a letter takes to grow, in seconds. */
const SWELL = 0.95;
/** The middle of a tile, in letter units. */
const MIDDLE = -275;

/** A letter that can go back to what it was. */
class Tile {
  readonly link: HTMLAnchorElement;
  private readonly line: Lineage;
  private readonly svg: SVGSVGElement;
  private readonly body: SVGGElement;
  private readonly panel: HTMLElement;
  private readonly glyph: Glyph;
  private moving?: { stop(): void };
  private swelling?: { stop(): void };
  /** 0 as large as the rest, 1 as large as it gets. */
  size = 0;
  private placed = 0;
  private figure?: ReturnType<Lineage['at']>;
  private far?: ReturnType<typeof reach>;
  spot: Spot = { column: 0, row: 0 };
  busy = false;
  /** 0 is today, 1 is where it began. */
  private past = 0;

  constructor(readonly letter: string, parent: Element) {
    const file = letters.get(letter)!;
    this.line = new Lineage(file, grounds);
    this.link = html('a', { href: address(letter), 'aria-label': `${letter} was ${file.was.what}` }, parent);
    this.panel = html('i', {}, this.link);
    this.svg = svg('svg', { viewBox: '-500 -780 1000 1010', 'aria-hidden': 'true' }, this.link);
    this.body = svg('g', {}, this.svg);
    this.glyph = new Glyph(file, this.body);
  }

  draw(past = this.past) {
    this.past = past;
    this.figure = this.line.at(past);
    this.far = reach(this.figure);
    this.panel.style.background = this.figure.ground;
    this.place();
    this.glyph.draw(this.figure.shape);
    this.link.classList.add('ready');
  }

  /** At rest a letter stands on the line with the others. In its turn it stands in the middle, and fills the room it has. */
  private place() {
    if (!this.figure || !this.far) return;
    const { left, right, up, down } = this.far;
    const mix = (a: number, b: number) => a + (b - a) * this.size;
    const [rest, full] = [Math.min(1, WIDE / (left + right)), Math.min(WIDE / (left + right), WIDE / (up + down))];
    const k = mix(rest, full);
    const y = mix(0, MIDDLE + ((up - down) / 2) * full);
    this.body.setAttribute('transform', `translate(${(((left - right) / 2) * k).toFixed(1)} ${y.toFixed(1)}) scale(${(k * this.figure.size).toFixed(4)})`);
  }

  /** Moves its corner, in tiles, and says how much ink it keeps. */
  set(x: number, y: number, ink: number) {
    const { style } = this.link;
    // It grows from its middle, so half of what it gains is added to the way: that puts its corner where it belongs.
    const half = this.size / 2;
    style.transform = `translate(${((x + half) * 100).toFixed(2)}%, ${((y + half) * 100).toFixed(2)}%) scale(${(1 + this.size).toFixed(4)})`;
    style.zIndex = this.size ? '1' : '';
    this.svg.style.opacity = ink.toFixed(3);
    this.panel.style.opacity = this.size.toFixed(3);
    if (this.size !== this.placed) this.place();
    this.placed = this.size;
  }

  /** Home at once: nobody is looking. */
  rest() {
    this.moving?.stop();
    this.swelling?.stop();
    this.busy = false;
    this.size = 0;
    this.link.classList.remove('back');
    this.draw(0);
  }

  /** Does a little of what the journey needs beforehand; false when all is ready. */
  prepare = () => this.line.prepare();

  go(past: 0 | 1) {
    while (this.prepare());
    this.moving?.stop();
    this.link.classList.toggle('back', past === 1);
    this.swelling?.stop();
    if (calm()) {
      this.size = past;
      makeRoom();
      return this.draw(past);
    }
    // It steps forward first, and changes when all eyes are on it.
    this.swelling = animate(this.size, past, { duration: SWELL, ease: [0.3, 0, 0.1, 1], onUpdate: (v) => ((this.size = v), makeRoom()) });
    this.busy = true;
    this.moving = animate(this.past, past, {
      duration: Math.max(0.3, (past ? BACK : HOME) * Math.abs(past - this.past)),
      ease: 'easeInOut',
      onUpdate: (p) => this.draw(p),
      onComplete: () => {
        this.busy = false;
        this.draw(past);
      },
    });
  }
}

const grid = document.querySelector<HTMLElement>('#door .tiles')!;
const tiles = [...alphabet, ...lost].filter((l) => letters.has(l)).map((l) => new Tile(l, grid));
tiles.find((t) => t.letter === lost[0])?.link.classList.add('lost');

/** The reader is with a letter: this page rests, and is ready when they come back. */
let away = true;
/** Where everyone goes when a letter grows, for each letter. */
let plans = new Map<Tile, Spot[]>();
/** How many tiles there is room for. */
let [across, down] = [0, 0];
/** Notes where each letter stands, which depends on the screen. */
function survey() {
  if (away) return;
  const [x, y] = [tiles[0].link.offsetWidth, tiles[0].link.offsetHeight];
  for (const t of tiles) t.spot = { column: Math.round(t.link.offsetLeft / x), row: Math.round(t.link.offsetTop / y) };
  const spots = tiles.map((t) => t.spot);
  const columns = Math.max(...spots.map((s) => s.column)) + 1;
  across = Math.round(grid.clientWidth / x);
  down = spots.at(-1)!.row + 1;
  const spare = across > columns;
  plans = new Map(tiles.map((t, i) => [t, dropcap(spots, i, columns, spare)]));
  makeRoom();
}
/** A letter grows like a drop cap, and the others make room. */
function makeRoom() {
  const growing = tiles.flatMap((t, big) => (t.size > 0 ? [{ big, size: t.size, plan: plans.get(t)! }] : []));
  onTheWay(tiles.map((t) => t.spot), growing, across, down).forEach((to, i) => {
    const { column, row } = tiles[i].spot;
    tiles[i].set(to.column - column, to.row - row, to.ink);
  });
}
addEventListener('resize', survey);

const line = document.getElementById('was')!;
/** The letter that is in the past now. */
let shown: Tile | undefined;
/** One letter at a time is in the past, and the line above says what it was. */
function turn(tile: Tile) {
  if (tile === shown) return;
  shown?.go(0);
  shown = tile;
  tile.go(1);
  line.replaceChildren();
  const words = html('div', {}, line);
  html('b', {}, words, tile.letter);
  html('span', {}, words, ` was ${letters.get(tile.letter)!.was.what}.`);
}

// Left alone, the letters go back one after another, now here, now there; A was an ox, so A begins. The quiet ones wait to be asked. Point at one, and it is that one's turn, for as long as you do.
const turns = round(tiles.filter((t) => !letters.get(t.letter)!.was.quiet), tiles[0], (a, b) => Math.hypot(a.spot.column - b.spot.column, a.spot.row - b.spot.row) > 2.5);
let pointed: Tile | undefined;
let timer = 0;
const wait = () => {
  clearTimeout(timer);
  if (!calm()) timer = window.setTimeout(() => {
    if (!pointed) turn(turns.next().value);
    wait();
  }, (BACK + LOOK) * 1000);
};
const point = (tile?: Tile) => {
  if (tile === pointed) return;
  pointed = tile;
  if (tile) turn(tile);
  else {
    shown?.go(0);
    shown = undefined;
  }
  wait();
};
/** Where the pointer was when it chose its letter, in tiles. */
let chosen = { x: 0, y: 0 };
/** The letter you see under the pointer. Once chosen it stays so on all of its block, and until the pointer clearly moves on: letters slide home beneath it. */
const under = (e: MouseEvent) => {
  const box = grid.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = tiles[0].link;
  const [x, y] = [(e.clientX - box.left) / offsetWidth, (e.clientY - box.top) / offsetHeight];
  const plan = shown ? plans.get(shown)! : tiles.map((t) => t.spot);
  const found = tiles.find((t, i) => {
    const [across, down] = [x - plan[i].column, y - plan[i].row];
    const side = t === shown ? 2 : 1;
    return across >= 0 && across < side && down >= 0 && down < side;
  });
  if (found === pointed || (pointed && Math.hypot(x - chosen.x, y - chosen.y) < 0.6)) return pointed;
  chosen = { x, y };
  return found;
};
// Only a mouse that moves: one that happens to lie there must not choose what a newcomer sees first.
grid.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && point(under(e)));
grid.addEventListener('pointerleave', () => point());
// With a mouse, the letter that has grown is the one you get, even if another is still sliding past.
grid.addEventListener('click', (e) => {
  if (!e.isTrusted || !pointed || (e as PointerEvent).pointerType !== 'mouse' || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  follow(address(pointed.letter));
});
grid.addEventListener('focusin', (e) => point(tiles.find((t) => t.link === e.target)));
grid.addEventListener('focusout', () => point());

// Letter by letter, so that the page itself is there at once.
const left = [...tiles];
const fill = () => {
  const until = performance.now() + 10;
  if (away) return;
  while (left.length && performance.now() < until) left.shift()!.draw();
  if (left.length) requestAnimationFrame(fill);
  else warm();
};
// Then the journeys are made ready, while nothing moves, so that none of them stumbles on the way.
const cold = [...tiles];
const warm = () => {
  if (away) return;
  const until = performance.now() + 8;
  while (cold.length && !tiles.some((t) => t.busy) && performance.now() < until) if (!cold[0].prepare()) cold.shift();
  if (cold.length) setTimeout(warm, 20);
  // And the page behind the door.
  else void import('./page');
};

/** Shows the front page. Gives back how to leave it. */
export function open(): () => void {
  away = false;
  note();
  document.documentElement.style.setProperty('--ground', grounds.modern);
  const leaving = new AbortController();
  atNightfall(undefined, leaving.signal);
  survey();
  turn(turns.next().value);
  fill();
  wait();
  return () => {
    away = true;
    leaving.abort();
    clearTimeout(timer);
    pointed = shown = undefined;
    for (const t of tiles) if (t.size || t.busy) t.rest();
    makeRoom();
  };
}
