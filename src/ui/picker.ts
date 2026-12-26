import { address } from '../address';
import { letters } from '../data';
import { formatYear, History, type Figure } from '../engine/history';
import { pair } from '../engine/pair';
import { html, svg } from './dom';
import { Glyph } from './glyph';
import { reach } from '../engine/row';

/** A finger must pull the sheet down this far, in pixels, before it goes. */
const FAR = 90;
/** Letters under a finger this near the start may still be a tap. */
const SLOP = 10;

interface Look { figures: Figure[]; year: number; alive: boolean }

/** A tile, in letter units: its width inside the edge, the space between capital and small letter, and the size of a pair. */
const TILE = { wide: 980, gap: 90, pair: 0.76 };

/** Draws them side by side on one line, as large as the tile allows. */
const portray = (view: SVGSVGElement, letter: string, figures: Figure[]) => {
  view.replaceChildren();
  const sizes = figures.map(reach);
  const wide = sizes.reduce((sum, r) => sum + r.left + r.right, 0) + TILE.gap * (figures.length - 1);
  const k = Math.min(figures.length > 1 ? TILE.pair : 1, TILE.wide / wide);
  let x = (-wide / 2) * k;
  for (const [i, f] of figures.entries()) {
    x += sizes[i].left * k;
    new Glyph(letters.get(letter)!, svg('g', { transform: `translate(${x.toFixed(1)} 0) scale(${(k * f.size).toFixed(4)})` }, view)).draw(f.shape);
    x += (sizes[i].right + TILE.gap) * k;
  }
};

/** How a letter looked in a year, or else the nearest it ever came. */
class Past {
  private history: History;
  constructor(letter: string) {
    this.history = new History(letters.get(letter)!);
  }
  at(year: number): Look {
    const { stops, file } = this.history;
    const best = (y: number) => pair(this.history.figures(y), file.lines);
    const last = file.lines.every((l) => l.until !== undefined) ? stops.findLast((s) => best(s).length) ?? stops[0] : Infinity;
    const near = Math.min(Math.max(year, stops[0]), last);
    return { figures: best(near), year: near, alive: near === year };
  }
}

/** Kept from one letter to the next. */
const pasts = new Map<string, Past>();

/** For fingers: every letter as it looked in the year on screen, each a tap away. */
export class Picker {
  private sheet = html('dialog', { id: 'letters', 'aria-label': 'Choose a letter' }, document.body);
  private title: HTMLElement;
  private tiles = new Map<string, { link: HTMLAnchorElement; view: SVGSVGElement }>();
  private filling = 0;
  private order: string[];

  constructor(rows: string[][], here: string, button: HTMLElement, private year: () => number, private leave: () => void, gone: AbortSignal) {
    this.order = rows.flat();
    const head = html('header', {}, this.sheet);
    this.title = html('h2', {}, head);
    html('a', { href: address(), class: 'home' }, head, 'About');
    const grid = html('nav', { class: 'tiles' }, this.sheet);
    for (const row of rows) for (const letter of row) {
      const link = html('a', { href: address(letter), 'aria-label': letter }, grid);
      if (row !== rows[0] && letter === row[0]) link.classList.add('lost');
      // The sheet opens on this one. Left to itself, a browser starts at A, and Safari draws a ring there.
      if (letter === here) (link.setAttribute('aria-current', 'page'), (link.autofocus = true));
      const view = svg('svg', { viewBox: '-500 -780 1000 1010', 'aria-hidden': 'true' }, link);
      html('b', { 'aria-hidden': 'true' }, link, letter);
      this.tiles.set(letter, { link, view });
    }
    button.addEventListener('click', () => this.open(), { signal: gone });
    // Outside the sheet, or on the letter already open: just close.
    this.sheet.addEventListener('click', (e) => {
      const tile = (e.target as Element).closest<HTMLAnchorElement>('.tiles a');
      if (e.target === this.sheet || tile?.getAttribute('aria-current')) (e.preventDefault(), this.sheet.close());
    });
    this.sheet.addEventListener('close', () => {
      cancelAnimationFrame(this.filling);
      // Nor a ring on the button afterwards, for a finger.
      if (matchMedia('(pointer: coarse)').matches) button.blur();
    });
    this.pullable();
    gone.addEventListener('abort', () => (cancelAnimationFrame(this.filling), this.sheet.remove()));
  }

  private past(letter: string) {
    let past = pasts.get(letter);
    if (!past) pasts.set(letter, (past = new Past(letter)));
    return past;
  }

  private open() {
    this.leave();
    const year = this.year();
    this.title.textContent = `The alphabet in ${formatYear(year)}`;
    this.sheet.showModal();
    // Letter by letter, so that the sheet itself is there at once.
    const left = [...this.order];
    const fill = () => {
      const until = performance.now() + 10;
      while (left.length && performance.now() < until) this.fill(left.shift()!, year);
      if (left.length) this.filling = requestAnimationFrame(fill);
    };
    fill();
  }

  private fill(letter: string, year: number) {
    const tile = this.tiles.get(letter)!;
    const look = this.past(letter).at(year);
    tile.link.href = address(letter, look.year);
    tile.link.classList.toggle('absent', !look.alive);
    portray(tile.view, letter, look.figures);
    tile.link.classList.add('ready');
  }

  /** The sheet follows a finger down, and goes if let go low enough. */
  private pullable() {
    const { sheet } = this;
    let from: number | undefined;
    sheet.addEventListener('touchstart', (e) => (from = sheet.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : undefined), { passive: true });
    sheet.addEventListener('touchmove', (e) => {
      if (from === undefined) return;
      const by = Math.max(0, e.touches[0].clientY - from);
      if (by > SLOP) sheet.style.translate = `0 ${by - SLOP}px`;
    }, { passive: true });
    const drop = (e: TouchEvent) => {
      if (from === undefined) return;
      const by = e.type === 'touchend' ? e.changedTouches[0].clientY - from : 0;
      from = undefined;
      sheet.style.translate = '';
      if (by > FAR) sheet.close();
    };
    sheet.addEventListener('touchend', drop);
    sheet.addEventListener('touchcancel', drop);
  }
}
