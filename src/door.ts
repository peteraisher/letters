import { animate } from 'motion';
import { alphabet, grounds, letters, lost } from './data';
import { Lineage } from './engine/lineage';
import { reach } from './engine/row';
import { calm, html, svg } from './ui/dom';
import { Glyph } from './ui/glyph';

/** Width of a tile inside its edge, in letter units. */
const WIDE = 940;
/** Seconds: back to the beginning, a look at it, home again. */
const [BACK, LOOK, HOME] = [2.2, 2, 1.3];

/** A letter that can go back to what it was. */
class Tile {
  readonly link: HTMLAnchorElement;
  private readonly line: Lineage;
  private readonly spot: SVGGElement;
  private readonly glyph: Glyph;
  private moving?: { stop(): void };
  busy = false;
  /** 0 is today, 1 is where it began. */
  private past = 0;

  constructor(readonly letter: string, parent: Element) {
    const file = letters.get(letter)!;
    this.line = new Lineage(file);
    this.link = html('a', { href: `#${letter}`, 'aria-label': `${letter} was ${file.was.what}` }, parent);
    this.spot = svg('g', {}, svg('svg', { viewBox: '-500 -780 1000 1010', 'aria-hidden': 'true' }, this.link));
    this.glyph = new Glyph(file, this.spot);
  }

  draw(past = this.past) {
    this.past = past;
    const figure = this.line.at(past);
    const far = reach(figure);
    const k = Math.min(1, WIDE / (far.left + far.right));
    this.spot.setAttribute('transform', `translate(${(((far.left - far.right) / 2) * k).toFixed(1)} 0) scale(${(k * figure.size).toFixed(4)})`);
    this.glyph.draw(figure.shape);
    this.link.classList.add('ready');
  }

  /** Does a little of what the journey needs beforehand; false when all is ready. */
  prepare = () => this.line.prepare();

  go(past: 0 | 1) {
    while (this.prepare());
    this.moving?.stop();
    this.link.classList.toggle('back', past === 1);
    if (calm()) return this.draw(past);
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

document.documentElement.style.setProperty('--ground', grounds.modern);
const grid = document.querySelector('#door .tiles')!;
const tiles = [...alphabet, ...lost].filter((l) => letters.has(l)).map((l) => new Tile(l, grid));
tiles.find((t) => t.letter === lost[0])?.link.classList.add('lost');

const line = document.getElementById('was')!;
/** The letter that is in the past now, and the last one that was. */
let shown: Tile | undefined;
let last: Tile | undefined;
/** One letter at a time is in the past, and the line above says what it was. */
function turn(tile: Tile) {
  if (tile === shown) return;
  shown?.go(0);
  shown = last = tile;
  tile.go(1);
  line.replaceChildren();
  const words = html('div', {}, line);
  html('b', {}, words, tile.letter);
  html('span', {}, words, ` was ${letters.get(tile.letter)!.was.what}.`);
}

// Left alone, the alphabet goes back letter by letter. Point at one, and it is that one's turn, for as long as you do.
let pointed: Tile | undefined;
let timer = 0;
const wait = () => {
  clearTimeout(timer);
  if (!calm()) timer = window.setTimeout(() => {
    if (!pointed) turn(tiles[(tiles.indexOf(last!) + 1) % tiles.length]);
    wait();
  }, (BACK + LOOK) * 1000);
};
const point = (at?: EventTarget | null) => {
  const tile = tiles.find((t) => t.link === (at as Element | null)?.closest?.('a'));
  if (tile === pointed) return;
  pointed = tile;
  if (tile) turn(tile);
  else {
    shown?.go(0);
    shown = undefined;
  }
  wait();
};
// Only a mouse that moves: one that happens to lie there must not choose what a newcomer sees first.
grid.addEventListener('pointermove', (e) => (e as PointerEvent).pointerType === 'mouse' && point(e.target));
grid.addEventListener('pointerleave', () => point());
grid.addEventListener('focusin', (e) => point(e.target));
grid.addEventListener('focusout', () => point());

// Letter by letter, so that the page itself is there at once.
const left = [...tiles];
const fill = () => {
  const until = performance.now() + 10;
  while (left.length && performance.now() < until) left.shift()!.draw();
  if (left.length) requestAnimationFrame(fill);
  else warm();
};
// Then the journeys are made ready, while nothing moves, so that none of them stumbles on the way.
const cold = [...tiles];
const warm = () => {
  const until = performance.now() + 8;
  while (cold.length && !tiles.some((t) => t.busy) && performance.now() < until) if (!cold[0].prepare()) cold.shift();
  if (cold.length) setTimeout(warm, 20);
};
turn(tiles[0]);
fill();
wait();
