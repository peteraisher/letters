import { interpolateLab } from 'd3-interpolate';
import { scaleLinear } from 'd3-scale';
import { animate } from 'motion';
import { address, note } from './address';
import { alphabet, grounds, inks, letters, lost } from './data';
import { formatYear, History } from './engine/history';
import { atNightfall, calm, html } from './ui/dom';
import { MapView } from './ui/map';
import { Picker } from './ui/picker';
import { pullable, type Pull } from './ui/pull';
import { StageView } from './ui/stage';
import { Timeline } from './ui/timeline';

const $ = (id: string) => document.getElementById(id)!;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The page of one letter. Gives back how to leave it. */
export function open(letter: string, start?: number): () => void {
  const leaving = new AbortController();
  const gone = leaving.signal;
  const history = new History(letters.get(letter)!);
  note(letter, start);

  html('a', { href: address(), class: 'home' }, $('alphabet'), 'Letters');
  for (const l of [...alphabet, ...lost]) {
    const link = html('a', letters.has(l) ? { href: address(l) } : { 'aria-disabled': 'true' }, $('alphabet'), l);
    if (l === lost[0]) link.classList.add('lost');
    if (l === letter) link.setAttribute('aria-current', 'page');
  }

  /** A finger takes time along, on the letters as on the timeline. */
  let held = 0;
  const pulled = (pixels: number) => history.axis.invert(Math.min(1, Math.max(0, held + (pixels / timeline.span) * (timeline.pulled ? -1 : 1))));
  const pull: Pull = {
    grab: () => (halt(), (held = history.axis(year))),
    by: (pixels) => show(pulled(pixels)),
    // It runs on a little, and comes to rest on a form if one is near.
    release: (pixels, speed) => void go(timeline.snap(pulled(pixels + speed * 180), 60), 0.4),
  };
  pullable($('stage'), pull, gone, (e) => e.pointerType !== 'mouse' && !(e.target as Element).closest('button, a'));

  const stage = new StageView($('stage'), history, $('map'), gone);
  const map = new MapView($('map'), history);
  const timeline = new Timeline($('timeline'), history, {
    scrub: (y) => (halt(), show(y)),
    release: (y) => (halt(), void go(timeline.snap(y), 0.3)),
    pick: (y) => (halt(), void visit(y)),
    pull,
  }, gone);

  const stops = history.grounds();
  // Where the row of letters has no room, the letter stands by the year, and opens the sheet as well.
  $('year').dataset.letter = letter;
  $('year').addEventListener('click', () => $('pick').click(), { signal: gone });
  new Picker([alphabet, lost], letter, $('pick'), () => year, () => halt(), gone);

  const ground = scaleLinear<string>()
    .domain(stops.map((s) => history.axis(s.year)))
    .range(stops.map((s) => grounds[s.ground]))
    .interpolate(interpolateLab)
    .clamp(true);

  // ---- Time: one number drives everything on screen.

  let year = history.stops[0];
  let moving: { stop(): void } | undefined;
  /** Changes whenever the reader takes over, so anything running on its own gives way. */
  let turn = 0;

  /** Once the letters are still, the address says where. */
  let noting: ReturnType<typeof setTimeout> | undefined;
  let noted = start;
  const noteYear = () => note(letter, (noted = year));

  function show(next: number) {
    year = next;
    document.documentElement.style.setProperty('--ground', ground(history.axis(year)));
    $('year').textContent = formatYear(year);
    stage.draw(year);
    map.draw(year);
    timeline.draw(year);
    clearTimeout(noting);
    if (year !== noted) noting = setTimeout(noteYear, 300);
  }

  function halt() {
    turn++;
    moving?.stop();
    document.body.classList.remove('playing');
    $('play').ariaLabel = 'Play';
  }

  /** Travel to a year at an even pace along the axis. */
  function go(to: number, seconds?: number): Promise<void> {
    moving?.stop();
    const [a, b] = [history.axis(year), history.axis(to)];
    if (calm() || a === b) return show(to), Promise.resolve();
    return new Promise((resolve) => {
      const run = animate(a, b, {
        duration: seconds ?? Math.min(3.2, 1.3 + Math.abs(b - a) * 5),
        ease: 'easeInOut',
        onUpdate: (u) => show(history.axis.invert(u)),
        onComplete: () => (show(to), resolve()),
      });
      moving = { stop: () => (run.stop(), resolve()) };
    });
  }

  /** Seconds it takes to read what is new in a year, with a moment to look at the letters first. */
  function reading(at: number) {
    const words = history.file.lines.flatMap((l) => l.stages).filter((s) => s.year === at)
      .flatMap((s) => `${s.name} ${s.place} ${s.note ?? ''}`.trim().split(/\s+/));
    return 1.2 + words.length * 0.3;
  }

  /** Go to a documented year, and if a pen made what is there, watch it write. */
  async function visit(to: number) {
    const mine = turn;
    await go(to);
    if (mine === turn && !calm()) await Promise.all(stage.writable(to).map((id) => stage.write(id)));
  }

  atNightfall(noteYear, gone);

  async function play() {
    halt();
    const mine = turn;
    document.body.classList.add('playing');
    $('play').ariaLabel = 'Pause';
    if (year >= history.now) await go(history.stops[0], 2.5);
    // On to today, past the last new form: what died out since then has to go.
    for (const stop of [...history.stops, history.now].filter((s) => s > year)) {
      if (mine !== turn) return;
      await go(stop);
      if (mine !== turn) return;
      await Promise.all([visit(stop), pause(reading(stop) * 1000)]);
    }
    if (mine === turn) halt();
  }

  function step(way: 1 | -1) {
    halt();
    const next = way > 0 ? [...history.stops, history.now].find((s) => s > year + 0.5) : history.stops.findLast((s) => s < year - 0.5);
    if (next !== undefined) void visit(next);
  }

  // ---- Controls

  $('play').addEventListener('click', () => (document.body.classList.contains('playing') ? halt() : void play()), { signal: gone });
  $('ink').addEventListener('click', () => {
    const plain = document.body.classList.toggle('plain');
    $('ink').setAttribute('aria-pressed', String(!plain));
  }, { signal: gone });
  addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) $('play').click();
    else return;
    e.preventDefault();
  }, { signal: gone });
  $('stage').addEventListener('wheel', (e) => {
    e.preventDefault();
    halt();
    const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    show(history.axis.invert(Math.min(1, Math.max(0, history.axis(year) + by / 4000))));
  }, { passive: false, signal: gone });

  // Point at a stroke and the same stroke lights up everywhere it ever appeared.
  const rules = html('style', {}, document.head);
  addEventListener('pointerover', (e) => {
    const strand = (e.target as Element).closest?.<SVGElement>('#stage .ink')?.dataset.strand;
    const { strands } = history.file;
    const whole = (key: string) => strands[key].with ?? key;
    const lit = strand ? Object.keys(strands).filter((key) => whole(key) === whole(strand)) : [];
    rules.textContent = strand ? `.ink${lit.map((key) => `:not([data-strand="${key}"])`).join('')} { opacity: .16 }` : '';
    $('story').hidden = !strand;
    if (strand) {
      const { story, ink } = strands[strand];
      $('story').textContent = story;
      $('story').style.background = inks[ink];
    }
  }, { signal: gone });
  addEventListener('pointermove', (e) => {
    $('story').style.translate = `${Math.min(e.clientX + 16, innerWidth - 220)}px ${e.clientY - 40}px`;
  }, { signal: gone });

  // ---- Opening: the letter you know, unwound to where it began.

  if (start !== undefined) show(start);
  else if (calm()) show(history.stops[0]);
  else {
    show(history.now);
    clearTimeout(noting); // on its way already
    const mine = turn;
    void pause(1100).then(() => (mine === turn ? go(history.stops[0], 6) : undefined));
  }

  return () => {
    halt();
    leaving.abort();
    clearTimeout(noting);
    rules.remove();
    $('story').hidden = true;
    for (const id of ['alphabet', 'stage', 'map', 'timeline']) $(id).replaceChildren();
  };
}
