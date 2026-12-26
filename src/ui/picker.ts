import { animate } from 'motion';
import { letters } from '../data';
import { formatYear, History, type Figure } from '../engine/history';
import { pair } from '../engine/pair';
import { calm, html, svg } from './dom';
import { Glyph } from './glyph';
import { reach } from '../engine/row';

/** A finger must travel this far, in pixels, before a swipe counts. */
const FAR = 64;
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

/** For fingers: every letter as it looked in the year on screen, and a swipe to the one before or after. */
export class Picker {
  private sheet = html('dialog', { id: 'letters', 'aria-label': 'Choose a letter' }, document.body);
  private title: HTMLElement;
  private tiles = new Map<string, { link: HTMLAnchorElement; view: SVGSVGElement }>();
  private filling = 0;
  private order: string[];

  constructor(rows: string[][], private here: string, button: HTMLElement, private stage: HTMLElement, private year: () => number, private leave: () => void, gone: AbortSignal) {
    this.order = rows.flat();
    const head = html('header', {}, this.sheet);
    this.title = html('h2', {}, head);
    html('a', { href: '#', class: 'home' }, head, 'About');
    const grid = html('nav', { class: 'tiles' }, this.sheet);
    for (const row of rows) for (const letter of row) {
      const link = html('a', { href: `#${letter}`, 'aria-label': letter }, grid);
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
    this.swipeable(gone);
    gone.addEventListener('abort', () => (cancelAnimationFrame(this.filling), this.sheet.remove()));
  }

  private past(letter: string) {
    let past = pasts.get(letter);
    if (!past) pasts.set(letter, (past = new Past(letter)));
    return past;
  }

  private address = (letter: string, { year }: Look) => `#${letter}/${Math.round(year)}`;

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
    tile.link.href = this.address(letter, look);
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
      if (by > FAR * 1.4) sheet.close();
    };
    sheet.addEventListener('touchend', drop);
    sheet.addEventListener('touchcancel', drop);
  }

  /** Swipe the stage: the next letter comes in from the side as this one leaves. */
  private swipeable(signal: AbortSignal) {
    const { stage, order } = this;
    const peek = html('div', { class: 'peek', hidden: '', 'aria-hidden': 'true' }, stage.parentElement!);
    const view = svg('svg', { viewBox: '-500 -800 1000 1050' }, peek);
    signal.addEventListener('abort', () => (move(0), peek.remove()));
    let start: { id: number; x: number; y: number } | undefined;
    let way = 0;
    let look: Look | undefined;
    const next = () => order[(order.indexOf(this.here) + way + order.length) % order.length];
    const move = (x: number) => {
      stage.style.transform = x ? `translateX(${x}px)` : '';
      stage.style.opacity = x ? String(Math.max(0.15, 1 - Math.abs(x) / 260)) : '';
      peek.style.translate = `${-way * Math.max(0, 90 - Math.abs(x) * 1.1)}px 0`;
      peek.style.opacity = String(Math.min(1, Math.abs(x) / FAR));
      peek.classList.toggle('sure', Math.abs(x) >= FAR);
    };
    const turn = (to: number) => {
      way = to;
      look = this.past(next()).at(this.year());
      peek.hidden = false;
      peek.classList.toggle('left', way < 0);
      portray(view, next(), look.figures);
    };
    const rest = (from: number) => {
      const done = () => (move(0), (peek.hidden = true), (way = 0));
      if (calm()) done();
      else animate(from, 0, { duration: 0.22, ease: 'easeOut', onUpdate: (x) => way && move(x), onComplete: done });
    };
    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      // A second finger is a pinch, not a swipe.
      if (start) return void (way && rest(0), (start = undefined));
      if (e.isPrimary && !(e.target as Element).closest('button, a')) start = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }, { signal });
    addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const [x, y] = [e.clientX - start.x, e.clientY - start.y];
      if (!way && (Math.abs(x) < SLOP || Math.abs(x) < Math.abs(y) * 1.3)) return;
      if (!way) this.leave();
      const to = x < 0 ? 1 : -1;
      if (to !== way) turn(to);
      move(x);
    }, { signal });
    const end = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const x = e.clientX - start.x;
      start = undefined;
      if (!way) return;
      if (e.type === 'pointerup' && Math.abs(x) >= FAR && look) location.hash = this.address(next(), look);
      else rest(x);
    };
    addEventListener('pointerup', end, { signal });
    addEventListener('pointercancel', end, { signal });
  }
}
