import { animate } from 'motion';
import { inks } from '../data';
import { Ductus } from '../engine/ductus';
import { formatDate, formatYear, type Figure, type History } from '../engine/history';
import { nibPath } from '../engine/ribbon';
import { html, svg } from './dom';
import { Glyph } from './glyph';

/** Room a full-size letter claims, in letter units. */
const WIDE = 830;
const TALL = 740;
/** Pixels kept clear above for the year, and below for captions. */
const HEAD = 76;
const FOOT = 150;

/** How far a form hangs below the line, in stage units, beyond the usual dip of a round letter. */
const drop = ({ shape, size }: Figure) => {
  let low = 0;
  for (const { a, b } of shape.values()) for (const e of [a, b]) for (let i = 1; i < e.length; i += 2) low = Math.max(low, e[i]);
  return Math.max(0, low - 30) * size;
};

interface Actor {
  group: SVGGElement;
  glyph: Glyph;
  pen: SVGGElement;
  caption: HTMLElement;
  text: { name: HTMLElement; when: HTMLElement; note: HTMLElement; write: HTMLButtonElement; link: HTMLAnchorElement };
  figure?: Figure;
  writing?: { stop(): void };
}

/** The big letters: every form alive in the current year, side by side. */
export class StageView {
  private root: SVGSVGElement;
  private captions: HTMLElement;
  private actors = new Map<string, Actor>();
  private year = 0;

  constructor(private host: HTMLElement, private history: History) {
    this.root = svg('svg', { class: 'letters', role: 'img' }, host);
    this.captions = html('div', { class: 'captions' }, host);
    new ResizeObserver(() => this.draw(this.year)).observe(host);
  }

  private actor(figure: Figure): Actor {
    const id = figure.line.id;
    const known = this.actors.get(id);
    if (known) return known;
    const group = svg('g', {}, this.root);
    const caption = html('div', { class: 'caption' }, this.captions);
    const actor: Actor = {
      group, caption,
      glyph: new Glyph(this.history.file, group),
      pen: svg('g', { class: 'pen' }, group),
      text: {
        name: html('strong', {}, caption),
        when: html('span', {}, caption),
        note: html('p', {}, caption),
        write: html('button', { type: 'button', class: 'write' }, caption),
        link: html('a', { class: 'link' }, caption),
      },
    };
    actor.text.write.addEventListener('click', () => void this.write(id));
    actor.glyph.el.addEventListener('click', () => void this.write(id));
    this.actors.set(id, actor);
    return actor;
  }

  draw(year: number) {
    if (year !== this.year) for (const a of this.actors.values()) a.writing?.stop();
    this.year = year;
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.root.setAttribute('viewBox', `0 0 ${w} ${h}`);

    const figures = this.history.figures(year);
    const total = figures.reduce((sum, f) => sum + f.weight, 0);
    const drops = new Map(figures.map((f) => [f, drop(f)]));
    const deepest = Math.max(0, ...drops.values());
    const k = Math.min(w / (total * WIDE), Math.max(80, h - HEAD - FOOT) / (TALL + deepest));
    const base = Math.min(h - FOOT - deepest * k, h / 2 + 330 * k);

    // Each form has a slot; until it is fully apart it sits part-way back inside its parent.
    let left = w / 2 - (total * WIDE * k) / 2;
    const slots = new Map(figures.map((f) => {
      const width = f.weight * WIDE * k;
      left += width;
      return [f.line.id, { f, x: left - width / 2, width }];
    }));
    const place = (id: string): number => {
      const { f, x } = slots.get(id)!;
      const parent = f.line.from;
      return parent && slots.has(parent) && f.apart < 1 ? x * f.apart + place(parent) * (1 - f.apart) : x;
    };

    for (const [id, actor] of this.actors) {
      const on = slots.has(id);
      actor.group.style.display = actor.caption.style.display = on ? '' : 'none';
      if (!on) actor.figure = undefined;
    }
    for (const { f, width } of slots.values()) {
      const actor = this.actor(f);
      actor.figure = f;
      const x = place(f.line.id);
      const size = k * f.size;
      actor.group.setAttribute('transform', `translate(${x.toFixed(2)} ${base.toFixed(2)}) scale(${size.toFixed(4)})`);
      actor.group.style.opacity = f.opacity.toFixed(3);
      if (!actor.writing) actor.glyph.draw(f.shape);

      const { stage, line } = f;
      const { name, when, note, write, link } = actor.text;
      const lost = line.until !== undefined && !line.onward;
      name.textContent = stage.name;
      when.textContent = lost && width < 100 ? `until ${formatYear(line.until!)}` : lost ? `${formatDate(stage)}, gone by ${formatYear(line.until!)}` : `${stage.place}, ${formatDate(stage)}`;
      note.textContent = width < 190 ? '' : (stage.note ?? '');
      const hand = stage.hand;
      const ready = !!hand && f.near > 0.97 && Math.abs(year - stage.year) < 1;
      write.hidden = !ready;
      write.textContent = width < 190 ? 'Write it' : `Write it: ${hand?.tool.toLowerCase()}`;
      link.hidden = !stage.link || f.near < 0.5;
      if (stage.link) {
        link.href = `#${stage.link.letter}/${stage.link.year}`;
        link.textContent = `Follow ${stage.link.letter} →`;
      }
      const wide = Math.max(72, Math.min(width - 10, 300));
      const middle = Math.min(Math.max(x, wide / 2 + 6), w - wide / 2 - 6);
      actor.caption.style.cssText = `left:${middle}px;top:${base + 18 + drops.get(f)! * k}px;width:${wide}px;opacity:${(f.opacity * f.apart ** 6 * Math.min(1, f.near * 5)).toFixed(3)}`;
      actor.group.classList.toggle('writable', ready);
    }
    const names = figures.map((f) => f.stage.name).join(', ');
    this.root.setAttribute('aria-label', `${this.history.file.letter}, ${formatYear(year)}: ${names}`);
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
