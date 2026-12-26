import { address } from '../address';
import { formatDate, formatYear, type History } from '../engine/history';
import { inkStage } from '../engine/ribbon';
import { html, svg, watchSize } from './dom';
import { Glyph } from './glyph';
import { pullable, type Pull } from './pull';

const PAD = 44;
/** No shorter than this between the first form and today. Where the screen is narrower, the playhead stays in the middle and time is pulled past it. */
const MIN = 952;
const THUMB = 34;

/** The family tree, laid along time. Drag anywhere on it, or pick a form. */
export class Timeline {
  private root: SVGSVGElement;
  private head!: SVGGElement;
  private nodes: { el: Element; year: number }[] = [];
  private width = 0;
  private pad = PAD;
  private year = 0;

  constructor(
    private host: HTMLElement,
    private history: History,
    private on: { scrub(year: number): void; release(year: number): void; pick(year: number): void; pull: Pull },
    gone: AbortSignal,
  ) {
    this.root = svg('svg', { role: 'group', 'aria-label': 'Timeline' }, html('div', { class: 'scroller' }, host));
    this.listen(gone);
    watchSize(host, gone, () => this.layout());
  }

  /** Pixels from the first form to today. */
  get span() {
    return this.width - 2 * this.pad;
  }

  /** Whether time is pulled past the playhead, or the playhead along time. */
  get pulled() {
    return this.width > this.host.clientWidth;
  }

  private x = (year: number) => this.pad + this.history.axis(year) * this.span;

  /** Rows: the first line runs straight; lost forms rise above it, living ones drop below. */
  private lanes() {
    const { tracks, now } = this.history;
    const taken = new Map<number, [number, number][]>();
    const lane = new Map<string, number>();
    const room = (THUMB * 1.3) / this.span;
    // Latest branches first, so they sit closest in and older ones arch over them.
    const waiting = tracks.toSorted((a, b) => (b.parent ? b.steps[0].year : Infinity) - (a.parent ? a.steps[0].year : Infinity) || 0);
    while (waiting.length) {
      const t = waiting.splice(waiting.findIndex((w) => !w.parent || lane.has(w.parent.line.id)), 1)[0];
      const home = t.parent ? lane.get(t.parent.line.id)! : 0;
      const way = t.line.until !== undefined && home <= 0 ? -1 : 1;
      const span: [number, number] = [this.history.axis(t.steps[0].year), this.history.axis(t.line.until ?? now)];
      let row = t.parent ? home + way : 0;
      while (taken.get(row)?.some(([a, b]) => span[0] < b + room && a < span[1] + room)) row += way;
      taken.set(row, [...(taken.get(row) ?? []), span]);
      lane.set(t.line.id, row);
    }
    const top = Math.min(...lane.values());
    return { row: (id: string) => lane.get(id)! - top, rows: Math.max(...lane.values()) - top + 1 };
  }

  private layout() {
    const { history, root, host } = this;
    if (!host.clientWidth) return;
    const wide = host.clientWidth;
    this.pad = wide - 2 * PAD < MIN ? wide / 2 : PAD;
    this.width = Math.max(MIN, wide - 2 * PAD) + 2 * this.pad;
    const height = host.clientHeight;
    root.setAttribute('width', String(this.width));
    root.setAttribute('height', String(height));
    root.replaceChildren();
    this.nodes = [];

    const { row, rows } = this.lanes();
    // Letters are small enough that a capital clears the small letter in the row below, and rings fit inside the edges.
    const room = height - 34;
    const thumb = Math.min(THUMB, (room / (rows + 0.6) - 3) / 0.78);
    const ring = thumb * 0.62;
    const pitch = rows > 1 ? (room - 2 * ring - 4) / (rows - 1) : room;
    const y = (id: string) => (rows > 1 ? ring + 2 + pitch * row(id) : room / 2);

    const branches = svg('g', { class: 'branches' }, root);
    for (const { line, steps, parent } of history.tracks) {
      const end = this.x(line.until ?? history.now);
      const at = y(line.id);
      let d = `M${this.x(steps[0].year)} ${at}`;
      if (parent) {
        const [x0, y0] = [this.x(steps[0].year), y(parent.line.id)];
        const bend = Math.min(60, this.x(steps[1].year) - x0);
        d = `M${x0} ${y0}C${x0 + bend / 2} ${y0} ${x0 + bend / 2} ${at} ${x0 + bend} ${at}`;
      }
      svg('path', { d: `${d}H${end}`, class: line.until === undefined || line.onward ? '' : 'lost' }, branches);
      if (line.onward) {
        const to = svg('a', { class: 'onward', href: address(line.onward, line.stages[0].year) }, root);
        svg('text', { x: end + 4, y: at + 6 }, to).textContent = `${line.onward} →`;
      } else if (line.until !== undefined) svg('path', { d: `M${end - 4} ${at - 4}l8 8m0-8l-8 8`, class: 'cross' }, branches);
    }

    // Year labels, wherever there is room for one.
    let last = -Infinity;
    for (const year of history.stops) {
      if (this.x(year) - last < 62) continue;
      last = this.x(year);
      svg('text', { class: 'tick', x: last, y: height - 9 }, root).textContent = formatYear(year);
    }

    // Behind every letter: a gap in the lines. Then the playhead, the rings, and the letters on top.
    const forms = history.tracks.flatMap(({ line, steps }) => steps.flatMap(({ stage, year }) => (stage ? [{ line, stage, year, at: y(line.id) }] : [])));
    for (const { year, at } of forms) svg('circle', { class: 'gap', r: ring, cx: this.x(year), cy: at }, root);

    this.head = svg('g', { class: 'head' }, root);
    svg('line', { y1: 0, y2: height - 26 }, this.head);
    svg('circle', { r: 5, cy: height - 26 }, this.head);

    // Forms of one year whose rings would touch share a single ring.
    for (const [year, same] of Map.groupBy(forms, (f) => f.year)) {
      const spans: [number, number][] = [];
      for (const { at } of same.toSorted((a, b) => a.at - b.at)) {
        const last = spans.at(-1);
        if (last && at - last[1] < 2 * ring + 4) last[1] = at;
        else spans.push([at, at]);
      }
      for (const [a, b] of spans) {
        const el = svg('rect', { class: 'ring', x: this.x(year) - ring, y: a - ring, width: 2 * ring, height: b - a + 2 * ring, rx: ring }, root);
        this.nodes.push({ el, year });
      }
    }

    for (const { line, stage, year, at } of forms) {
      const k = thumb / 760;
      const el = svg('g', { class: 'node', role: 'button', tabindex: 0, transform: `translate(${this.x(year)} ${at})` }, root);
      el.setAttribute('aria-label', `${stage.name}, ${stage.place}, ${formatDate(stage)}`);
      svg('title', {}, el).textContent = `${stage.name}, ${formatDate(stage)}`;
      svg('circle', { r: Math.min(ring, pitch / 2) }, el);
      const inner = svg('g', { transform: `scale(${k}) translate(0 ${line.stages.includes(stage) && stage.strokes ? this.middle(stage) : 0})` }, el);
      new Glyph(history.file, inner).draw(inkStage(stage));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.on.pick(year);
      });
      el.addEventListener('pointerup', () => !this.dragged && this.on.pick(year));
      this.nodes.push({ el, year });
    }
    this.draw(this.year);
  }

  /** Offset that centres a form on its node whatever its height. */
  private middle(stage: Parameters<typeof inkStage>[0]) {
    const ys = [...inkStage(stage).values()].flatMap(({ a, b }) => [...a, ...b].filter((_, i) => i % 2));
    return -(Math.min(...ys) + Math.max(...ys)) / 2;
  }

  private dragged = false;
  private listen(signal: AbortSignal) {
    const { pull } = this.on;
    pullable(this.root, { ...pull, grab: () => ((this.dragged = true), pull.grab()) }, signal, () => this.pulled);
    let from: number | undefined;
    const year = (e: PointerEvent) =>
      this.history.axis.invert((e.clientX - this.root.getBoundingClientRect().left - this.pad) / this.span);
    this.root.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.dragged = false;
      if (!this.pulled) from = e.clientX;
    });
    addEventListener('pointermove', (e) => {
      if (from === undefined) return;
      if (!this.dragged && Math.abs(e.clientX - from) < 5) return;
      this.dragged = true;
      this.on.scrub(year(e));
    }, { signal });
    addEventListener('pointerup', (e) => {
      if (from === undefined) return;
      from = undefined;
      const onNode = (e.target as Element).closest?.('.node, .onward');
      if (this.dragged || !onNode) this.on.release(year(e));
    }, { signal });
    addEventListener('pointercancel', () => (from = undefined), { signal });
  }

  draw(year: number) {
    this.year = year;
    if (!this.head) return;
    const x = this.x(year);
    this.head.setAttribute('transform', `translate(${x} 0)`);
    for (const n of this.nodes) {
      n.el.classList.toggle('here', Math.abs(this.x(n.year) - x) < 3);
      n.el.classList.toggle('past', n.year <= year);
    }
    const scroller = this.root.parentElement!;
    if (this.pulled) scroller.scrollLeft = x - scroller.clientWidth / 2;
  }

  /** Nearest documented year, if it is within a few pixels. */
  snap(year: number, within = 14) {
    const near = [...this.history.stops, this.history.now].reduce((a, b) => (Math.abs(this.x(b) - this.x(year)) < Math.abs(this.x(a) - this.x(year)) ? b : a));
    return Math.abs(this.x(near) - this.x(year)) < within ? near : year;
  }
}

