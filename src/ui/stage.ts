import { animate } from 'motion';
import { address } from '../address';
import { average, inks, photos, view as viewOf } from '../data';
import { SOFT, windowOn } from '../engine/window';
import { Ductus } from '../engine/ductus';
import { formatDate, formatYear, type Figure, type History } from '../engine/history';
import { inkStage, nibPath } from '../engine/ribbon';
import type { Seen, Stage } from '../engine/types';
import { html, svg, watchSize } from './dom';
import { Glyph } from './glyph';
import { latest, reach, settled, slot, WIDE } from '../engine/row';

const TALL = 740;
/** Pixels kept clear above for the year, and below for captions. */
const HEAD = 76;
const FOOT = 150;
/** Pixels a row of buttons may move out from under its caption, nearest first, before it is stacked. */
const ASTRAY = [0, 25, -25, 50, -50, 75, -75];
/** Pixels a caption and its two buttons like to have. */
const COLUMN = 200;
/** On a phone there is room for one caption: upright below the letters, on its side to the left of them. The style sheet has the same two. */
const NARROW = matchMedia('(max-width: 700px)');
const LOW = matchMedia('(max-height: 500px)');
/** Lying down: pixels kept for the caption on the left, and for the map and the buttons on the right. */
const ASIDE = { left: 232, right: 234 };

/** Long words may break where their column is too narrow, and only there: a soft hyphen shows only at the end of a line. */
const breakable = (text: string) => text.replace('Contrapollonopolis', 'Contra\u00ADpollono\u00ADpolis').replace('Blackletter', 'Black\u00ADletter').replace('handwriting', 'hand\u00ADwriting');

/** A caption fades while its form is still leaving its parent, or turning into the next. */
const clarity = (f: Figure) => settled(f) * Math.min(1, f.near * 5);

/**
 * How far a form hangs below the line, in stage units, beyond the usual dip of a round letter:
 * over its own caption, and over those to its left and right, which a long tail may reach.
 */
const drop = ({ shape, size, weight, present }: Figure) => {
  const low = { own: 0, left: 0, right: 0 };
  const edge = (weight * WIDE) / 2;
  for (const { a, b } of shape.values()) for (const e of [a, b]) for (let i = 1; i < e.length; i += 2) {
    const [x, y] = [e[i - 1] * size, Math.max(0, e[i] - 30) * size * present];
    // Eased in as the tail nears the next column, so that no caption jumps.
    const over = Math.min(1, Math.max(0, (Math.abs(x) - edge) / 80 + 1));
    const side = x < 0 ? 'left' : 'right';
    low.own = Math.max(low.own, y);
    low[side] = Math.max(low[side], y * over);
  }
  return low;
};

/** What to lay under our letter: the photograph it was traced from, or the average of all its copies on that page. */
type View = 'real' | 'mean';

interface Actor {
  group: SVGGElement;
  glyph: Glyph;
  pen: SVGGElement;
  /** The photograph behind the letter, laid ready before anyone asks for it, and what it shows. */
  real: SVGGElement;
  laid?: Seen;
  /** Which of the two someone has pressed. */
  held?: View;
  caption: HTMLElement;
  text: { name: HTMLElement; when: HTMLElement; note: HTMLElement; write: HTMLButtonElement; real: HTMLButtonElement; mean: HTMLButtonElement; link: HTMLAnchorElement };
  figure?: Figure;
  writing?: { stop(): void };
}

/** The big letters: every form alive in the current year, side by side. */
export class StageView {
  private root: SVGSVGElement;
  private captions: HTMLElement;
  /** Where the photograph on show comes from. Kept clear of the captions, so that nothing moves under the pointer. */
  private credit: HTMLAnchorElement;
  private actors = new Map<string, Actor>();
  /** Where each form stands, in pixels from the left. */
  private places = new Map<string, number>();
  private year = 0;
  /** On a phone, the form whose caption shows: the one touched last, or else the newest. */
  private picked?: string;
  private current?: string;
  private mark: SVGRectElement;
  /** Held on to, so that the browser keeps them ready. */
  private pictures: HTMLImageElement[] = [];
  /** The photographs, behind all the letters, so that no page covers one. */
  private pages: SVGGElement;
  /** The corner the map takes up, without its faded edges. */
  private map = { left: Infinity, bottom: 0 };

  constructor(private host: HTMLElement, private history: History, map: HTMLElement, gone: AbortSignal) {
    this.root = svg('svg', { class: 'letters', role: 'img' }, host);
    this.pages = svg('g', {}, this.root);
    this.captions = html('div', { class: 'captions' }, host);
    this.mark = svg('rect', { class: 'picked', width: 28, height: 3, rx: 1.5 }, this.root);
    this.root.addEventListener('click', (e) => this.pick(e.clientX - this.root.getBoundingClientRect().left));
    this.credit = html('a', { class: 'credit', target: '_blank', rel: 'noreferrer', hidden: '' }, host);
    watchSize(host, gone, () => {
      this.map = { left: map.offsetLeft + map.offsetWidth * 0.14, bottom: map.offsetTop + map.offsetHeight * 0.84 };
      this.draw(this.year);
    });
    gone.addEventListener('abort', () => this.still());
    // The page draws first: that asks for the photographs on show, and these may not wait for the others.
    setTimeout(() => gone.aborted || this.fetch());
  }

  private actor(figure: Figure): Actor {
    const id = figure.line.id;
    const known = this.actors.get(id);
    if (known) return known;
    const group = svg('g', {}, this.root);
    const real = svg('g', { class: 'real' }, this.pages);
    const caption = html('div', { class: 'caption' }, this.captions);
    const parts = { name: html('strong', {}, caption), when: html('span', {}, caption), note: html('p', {}, caption) };
    const choices = html('div', { class: 'choices' }, caption);
    const actor: Actor = {
      group, caption, real,
      glyph: new Glyph(this.history.file, group),
      pen: svg('g', { class: 'pen' }, group),
      text: {
        ...parts,
        write: html('button', { type: 'button', class: 'write' }, choices, 'Write it'),
        real: html('button', { type: 'button', class: 'write', 'aria-pressed': 'false' }, choices, 'The real one'),
        mean: html('button', { type: 'button', class: 'write', 'aria-pressed': 'false' }, choices),
        link: html('a', { class: 'link' }, choices),
      },
    };
    actor.text.write.addEventListener('click', () => void this.write(id));
    // Pointing at a button is a glance; pressing it keeps the picture there.
    for (const view of ['real', 'mean'] as const) {
      const button = actor.text[view];
      button.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.reveal(actor, view));
      button.addEventListener('pointerleave', () => this.reveal(actor, actor.held));
      button.addEventListener('click', () => this.hold(actor, actor.held === view ? undefined : view));
    }
    actor.glyph.el.addEventListener('click', () => void ((!this.current || this.current === id) && this.write(id)));
    this.actors.set(id, actor);
    return actor;
  }

  /**
   * Side by side as they branched: the newest nearest its parent, so that nothing crosses another form on its way out.
   * The order is the same in every year: a form keeps its place when the one it came from dies out.
   */
  private inRow(figures: Figure[]): Figure[] {
    const { lines } = this.history.file;
    const under = (id?: string): string[] => {
      const next = lines.filter((l) => l.from === id);
      if (id) next.sort((a, b) => b.stages[0].year - a.stages[0].year);
      return next.flatMap((l) => [l.id, ...under(l.id)]);
    };
    return under().flatMap((id) => figures.filter((f) => f.line.id === id));
  }

  /** How far a form reaches into the map's corner, in pixels. Nothing if it stays below or to the left of it. */
  private intrusion(f: Figure, x: number, base: number, k: number): number {
    const { right, up } = reach(f);
    return Math.max(0, Math.min(x + right * k - this.map.left, 3 * (this.map.bottom - base + up * k)));
  }

  /** Touching a letter, or near it, brings its caption. */
  private pick(x: number) {
    if (!this.current) return;
    const far = (id: string) => Math.abs((this.places.get(id) ?? Infinity) - x);
    this.picked = [...this.places.keys()].reduce((a, b) => (far(b) < far(a) ? b : a));
    for (const [id, actor] of this.actors) if (id !== this.picked && actor.group.classList.contains('is-real')) {
      this.hold(actor);
    }
    this.draw(this.year);
  }

  /** Fetches what the photographs show of this letter before anyone asks, so that they are there at once. */
  private fetch() {
    for (const { seen } of this.history.file.lines.flatMap((l) => l.stages)) {
      if (!seen) continue;
      const picture = new Image();
      picture.fetchPriority = 'low';
      picture.src = viewOf(seen).src;
      // Unpacked too, or the first look would wait for that.
      picture.decode().catch(() => {});
      this.pictures.push(picture);
    }
  }

  /** Every pen is put down. */
  private still() {
    for (const a of this.actors.values()) a.writing?.stop();
  }

  draw(year: number) {
    if (year !== this.year) {
      this.still();
      this.picked = undefined;
    }
    this.year = year;
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.root.setAttribute('viewBox', `0 0 ${w} ${h}`);

    const figures = this.inRow(this.history.figures(year));
    const rooms = figures.map(slot);
    let total = rooms.reduce((sum, r) => sum + r.left + r.right, 0);
    const low = figures.map(drop);
    // What hangs over from next door. A neighbour that is only half here leaves room for the one behind it.
    const beside = (i: number, way: 1 | -1): number => {
      const j = i + way;
      return low[j] ? Math.max(low[j][way > 0 ? 'left' : 'right'], (1 - figures[j].present) * beside(j, way)) : 0;
    };
    const drops = new Map(figures.map((f, i) => [f, Math.max(low[i].own, beside(i, -1), beside(i, 1))]));
    const deepest = Math.max(0, ...drops.values());
    const lying = LOW.matches;
    const single = lying || NARROW.matches;
    const [left, right, head, under] = lying ? [ASIDE.left, ASIDE.right, 8, 16] : [0, 0, HEAD, FOOT];
    const reaches = new Map(single ? figures.map((f) => [f, reach(f)]) : []);
    const tallest = Math.max(TALL, ...[...reaches].map(([f, r]) => r.up * f.present));
    let k = Math.min((w - left - right) / total, Math.max(80, h - head - under) / (tallest + deepest));
    let middle = (left + w - right) / 2;
    // On a low screen letters are small and their columns with them: these widen as far as the row has room, for the captions.
    if (!single) {
      const open = figures.map((f) => f.weight / f.size);
      const column = Math.min(COLUMN, (0.7 * w) / open.reduce((sum, o) => sum + o, 0));
      rooms.forEach((room, i) => {
        const least = (open[i] * column) / 2 / k;
        room.left = Math.max(room.left, least);
        room.right = Math.max(room.right, least);
      });
      total = Math.max(total, Math.min(w / k, rooms.reduce((sum, room) => sum + room.left + room.right, 0)));
      const wide = rooms.reduce((sum, room) => sum + room.left + room.right, 0);
      if (wide > total) rooms.forEach((room) => { room.left *= total / wide; room.right *= total / wide; });
    }
    const foot = () => Math.min(h - under - deepest * k, Math.max(h / 2 + 330 * k, single ? head + tallest * k : 0));

    // Each form has a slot; until it is fully apart it sits part-way back inside its parent.
    const slots = new Map<string, { f: Figure; x: number; width: number }>();
    const place = (id: string): number => {
      const { f, x } = slots.get(id)!;
      const parent = f.line.from;
      if (!parent || !slots.has(parent) || f.apart >= 1) return x;
      // A parent that dies out lets go of it.
      const held = (1 - f.apart) * slots.get(parent)!.f.stays;
      return x * (1 - held) + place(parent) * held;
    };
    const settle = () => {
      let left = middle - (total * k) / 2;
      figures.forEach((f, i) => {
        const room = rooms[i];
        slots.set(f.line.id, { f, x: left + room.left * k, width: 2 * Math.min(room.left, room.right) * k });
        left += (room.left + room.right) * k;
      });
    };
    settle();
    // Tall forms make way for the map: the row moves left as far as it can, and shrinks by the rest.
    const deep = new Map(figures.map((f) => [f.line.id, this.intrusion(f, place(f.line.id), foot(), k)]));
    // One that is only half here counts by as much; but it stands where its parent does, and takes over from it without a jump.
    const crowd = Math.max(0, ...figures.map((f) => {
      const own = deep.get(f.line.id)!;
      return own * f.opacity + Math.min(own, deep.get(f.line.from ?? '') ?? 0) * (1 - f.opacity);
    }));
    if (crowd > 0) {
      const start = middle - (total * k) / 2;
      const shift = Math.min(crowd, Math.max(0, start - 8));
      const room = total * k;
      const less = Math.min(room * 0.4, crowd - shift);
      k *= 1 - less / room;
      middle -= shift + less / 2;
      settle();
    }
    // On a phone every pixel counts: the row fits by its ink, not by its slots.
    const ink = () => {
      const x = figures.map((f) => place(f.line.id));
      let [from, to] = [Infinity, -Infinity];
      // Those that are fully here first; the others reach beyond them only as far as they are present.
      figures.map((f, i) => ({ f, x: x[i] })).sort((a, b) => b.f.present - a.f.present).forEach(({ f, x }, i) => {
        const [a, b] = [x - reaches.get(f)!.left * k, x + reaches.get(f)!.right * k];
        from = i ? from - Math.max(0, from - a) * f.present : a;
        to = i ? to + Math.max(0, b - to) * f.present : b;
      });
      return [from, to];
    };
    if (single && figures.length) {
      const [from, to] = [left + 8, w - right - 8];
      const [a, b] = ink();
      k *= Math.min(1, (to - from) / (b - a));
      settle();
      const [c, d] = ink();
      middle += Math.max(0, from - c) - Math.max(0, d - to);
      settle();
    }
    const base = foot();
    this.current = !single ? undefined : this.picked && slots.has(this.picked) ? this.picked : latest(figures)?.line.id;
    this.places = new Map([...slots.keys()].map((id) => [id, place(id)]));
    this.mark.style.display = this.current && slots.size > 1 ? '' : 'none';
    if (this.current) this.mark.setAttribute('transform', `translate(${place(this.current) - 14} ${base + deepest * k + 8})`);

    for (const [id, actor] of this.actors) {
      const on = slots.has(id);
      actor.group.style.display = actor.real.style.display = actor.caption.style.display = on ? '' : 'none';
      if (!on) actor.figure = undefined;
    }
    for (const { f, width: slot } of slots.values()) {
      const width = lying ? ASIDE.left - 14 : single ? Math.min(w - 2, 310) : slot;
      const actor = this.actor(f);
      actor.figure = f;
      const x = place(f.line.id);
      const size = k * f.size;
      for (const g of [actor.group, actor.real]) g.setAttribute('transform', `translate(${x.toFixed(2)} ${base.toFixed(2)}) scale(${size.toFixed(4)})`);
      actor.group.style.opacity = f.opacity.toFixed(3);
      if (!actor.writing) actor.glyph.draw(f.shape);

      const { stage, line } = f;
      const { name, when, note, write, link } = actor.text;
      const lost = line.until !== undefined && !line.onward && !stage.borrowed;
      name.textContent = breakable(stage.name);
      when.textContent = lost && width < 100 ? `until ${formatYear(line.until!)}` : lost ? `${formatDate(stage)}, gone by ${formatYear(line.until!)}` : breakable(`${stage.place}, ${formatDate(stage)}`);
      note.textContent = width < 190 ? '' : (stage.note ?? '');
      const hand = stage.hand;
      const ready = !!hand && f.near > 0.97 && Math.abs(year - stage.year) < 1;
      write.hidden = !ready;
      link.hidden = !stage.link || f.near < 0.5;
      if (stage.link) {
        link.href = address(stage.link.letter, stage.link.year);
        link.textContent = `Follow ${stage.link.letter} →`;
      }
      const wide = Math.max(72, Math.min(width - 10, 300));
      const centre = Math.min(Math.max(x, wide / 2 + 6), w - wide / 2 - 6);
      const spot = lying ? `left:${16 + wide / 2}px;top:46px` : `left:${centre}px;top:${base + 18 + (single ? deepest : drops.get(f)!) * k}px`;
      actor.caption.style.cssText = `${spot};width:${wide}px;opacity:${clarity(f).toFixed(3)}${this.current && this.current !== line.id ? ';display:none' : ''}`;
      actor.group.classList.toggle('writable', ready);
      const seen = !!stage.seen && f.near > 0.97 && Math.abs(year - stage.year) < 1;
      actor.text.real.hidden = !seen;
      const mean = seen ? average(stage.seen!) : undefined;
      actor.text.mean.hidden = !mean;
      if (mean) actor.text.mean.textContent = `Average of ${mean.copies}`;
      actor.real.classList.toggle('ready', seen);
      if (seen) this.lay(actor, stage);
      if (!seen && actor.group.classList.contains('is-real')) {
        this.hold(actor);
      }
    }
    if (!single) this.part(slots.keys());
    const names = figures.map((f) => f.stage.name).join(', ');
    this.root.setAttribute('aria-label', `${this.history.file.letter}, ${formatYear(year)}: ${names}`);
  }

  /** Buttons stand on one line, wider than their caption. Where that line runs into the caption beside it, it moves over a little, or else they go below one another. */
  private part(ids: Iterable<string>) {
    const rows = [...ids].map((id) => this.actors.get(id)!).map(({ caption, text: { mean } }) => {
      const parts = [...caption.children] as HTMLElement[];
      const choices = parts.pop()!;
      choices.classList.remove('stacked');
      choices.style.translate = '';
      return { choices, parts, mean };
    });
    const boxes = (of: Element[]) => of.map((e) => {
      const text = document.createRange();
      text.selectNodeContents(e);
      return e.matches('button, a') ? e.getBoundingClientRect() : text.getBoundingClientRect();
    }).filter((r) => r.width);
    const all = rows.map(({ choices, parts }) => ({ buttons: boxes([...choices.children]), text: boxes(parts) }));
    const touch = (a: DOMRect, b: DOMRect) => a.left < b.right + 4 && b.left < a.right + 4 && a.top < b.bottom + 2 && b.top < a.bottom + 2;
    // On a low screen a note can push them onto the buttons of the page, or the timeline: then it makes way, and after it the average.
    const page = [...boxes([...document.querySelectorAll('#controls button')]), document.querySelector('#timeline')!.getBoundingClientRect()];
    rows.forEach(({ choices, parts, mean }, i) => {
      const { buttons } = all[i];
      if (buttons.length > 1) {
        const moved = (by: number) => buttons.map((r) => new DOMRect(r.x + by, r.y, r.width, r.height));
        const free = (row: DOMRect[]) => row.every((a) => a.left > 4 && a.right < innerWidth - 4 && !all.some((other, j) => j !== i && [...other.text, ...other.buttons].some((b) => touch(a, b))));
        const by = ASTRAY.find((n) => free(moved(n)));
        choices.classList.toggle('stacked', by === undefined);
        if (by) {
          choices.style.translate = `${by}px`;
          all[i].buttons = moved(by);
        }
      }
      const low = () => boxes([...choices.children]).some((a) => page.some((b) => touch(a, b)));
      if (low()) parts.at(-1)!.textContent = '';
      if (low()) mean.hidden = true;
    });
  }

  /** Keeps one of the two pictures there, or neither. */
  private hold(actor: Actor, view?: View) {
    actor.held = view;
    for (const v of ['real', 'mean'] as const) actor.text[v].ariaPressed = String(v === view);
    this.reveal(actor, view);
  }

  /** Shows the photograph of the very letter this one was traced from, or the average of its copies, or hides them. */
  private reveal(actor: Actor, view?: View) {
    const seen = actor.figure?.stage.seen;
    for (const g of [actor.group, actor.real]) g.classList.toggle('is-real', !!view);
    this.credit.hidden = !view || !seen;
    if (!view || !seen) return;
    actor.real.classList.toggle('is-mean', view === 'mean');
    actor.writing?.stop();
    const photo = photos[seen.photo];
    const how = view === 'mean' ? `Average of ${average(seen)!.copies} copies, in plain black and white. ` : '';
    this.credit.href = photo.source;
    this.credit.textContent = `${how}${photo.what}. ${photo.credit}. ${photo.licence}${photo.faint ? ', contrast raised' : ''}`;
  }

  /** Puts the photograph in its place, unseen. A picture made only when someone points at the button is one the browser may still have to ask the server for. */
  private lay(actor: Actor, stage: Stage) {
    const { real } = actor;
    const seen = stage.seen!;
    if (actor.laid === seen) return;
    actor.laid = seen;
    const [[x, y], k] = [seen.at, seen.scale];
    const { src, box } = viewOf(seen);
    real.replaceChildren();
    // A window on the page: the letter with its neighbours, soft at the edges.
    const { left, top, right, bottom } = windowOn(inkStage(stage), seen, photos[seen.photo]);
    const [wide, tall] = [right - left, bottom - top];
    const id = `window-${actor.figure!.line.id}`;
    svg('feGaussianBlur', { stdDeviation: 14 }, svg('filter', { id: `${id}-soft` }, real));
    const mask = svg('mask', { id, maskUnits: 'userSpaceOnUse', x: left, y: top, width: wide, height: tall }, real);
    svg('rect', { x: left + SOFT, y: top + SOFT, width: wide - 2 * SOFT, height: tall - 2 * SOFT, rx: 60, fill: '#fff', filter: `url(#${id}-soft)` }, mask);
    const view = svg('g', { mask: `url(#${id})`, class: 'photo' }, real);
    const mean = average(seen);
    if (mean) {
      const paper = svg('g', { mask: `url(#${id})`, class: 'mean' }, real);
      svg('rect', { x: left, y: top, width: wide, height: tall }, paper);
      svg('path', { d: mean.d }, paper);
    }
    const image = svg('image', { href: src, x: box.left, y: box.top, width: box.width, height: box.height, transform: `scale(${k}) translate(${-x} ${-y})` }, view);
    // Safari does not paint a picture that arrives behind a mask until something else changes: so it goes in only once it is here and unpacked.
    image.remove();
    const picture = new Image();
    picture.src = src;
    void picture.decode().catch(() => {}).then(() => view.append(image));
  }

  /** Handwritten forms documented in exactly this year. */
  writable(year: number) {
    return this.history.file.lines.filter((l) => l.stages.some((s) => s.year === year && s.hand)).map((l) => l.id);
  }

  /** Write a letter out as its scribe would have. Resolves when done or interrupted. */
  write(id: string): Promise<void> {
    const actor = this.actors.get(id);
    const stage = actor?.figure?.stage;
    if (!actor || !stage?.hand || Math.abs(stage.year - this.year) >= 1) return Promise.resolve();
    actor.writing?.stop();
    const { shape } = actor.figure!;
    const ductus = new Ductus(stage);
    const { group, pen } = actor;
    const strands = this.history.file.strands;

    const ghost = new Glyph(this.history.file, group);
    ghost.el.classList.add('ghost');
    group.prepend(ghost.el);
    ghost.draw(shape);
    pen.replaceChildren();
    // The edge of the nib, carried on as a line: strokes along it come out thin, strokes across it thick.
    const holder = svg('g', {}, pen);
    if (stage.pen.thin && stage.pen.thin < 0.8) svg('line', { class: 'edge', x1: -190, x2: 190 }, holder);
    const nib = svg('path', { class: 'nib' }, holder);
    const spots: [number, number][] = [];
    const strokes = ductus.passes.filter((p) => !p.joined);
    const marks = strokes.map((p, i) => {
      // At the start of the stroke, or as far along it as it takes to clear the other numbers.
      const clear = p.x.findIndex((px, j) => spots.every(([sx, sy]) => Math.hypot(px - sx, p.y[j] - sy) > 66));
      const [x, y] = [p.x[Math.max(clear, 0)], p.y[Math.max(clear, 0)]];
      spots.push([x, y]);
      const mark = svg('g', { class: 'mark', transform: `translate(${x} ${y})` }, pen);
      svg('circle', { r: 27 }, mark).style.fill = inks[strands[p.strand].ink];
      svg('text', { y: 13 }, mark).textContent = String(i + 1);
      return mark;
    });
    const label = svg('text', { class: 'tool', x: 0, y: -780 }, pen);
    const { tool } = stage.hand;
    const name = (angle: number) => {
      const text = angle ? `${tool}, held at ${angle}°` : tool;
      if (label.textContent !== text) label.textContent = text;
    };
    name(ductus.angle);
    group.classList.add('is-writing');

    return new Promise((resolve) => {
      let over = false;
      const stop = () => {
        if (over) return;
        over = true;
        run.stop();
        clearTimeout(timer);
        ghost.el.remove();
        pen.replaceChildren();
        group.classList.remove('is-writing');
        actor.writing = undefined;
        if (actor.figure) actor.glyph.draw(actor.figure.shape);
        resolve();
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const run = animate(0, ductus.duration, {
        duration: ductus.duration,
        ease: 'linear',
        onUpdate: (t) => {
          const { inked, nib: n } = ductus.at(t);
          actor.glyph.draw(shape, inked);
          const rise = 1 + n.lifted * 0.25;
          holder.setAttribute('transform', `translate(${n.x.toFixed(1)} ${(n.y - n.lifted * 26).toFixed(1)}) rotate(${-n.angle}) scale(${rise.toFixed(3)})`);
          nib.setAttribute('d', nibPath(n.rx, n.ry));
          name(n.angle);
          holder.classList.toggle('lifted', n.lifted > 0.01);
          marks.forEach((m, i) => m.classList.toggle('on', t >= strokes[i].start));
        },
        onComplete: () => {
          holder.remove();
          timer = setTimeout(stop, 1300);
        },
      });
      actor.writing = { stop };
    });
  }
}
