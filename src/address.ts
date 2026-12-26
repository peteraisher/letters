import { letters } from './data';
import { stopsOf, tell } from './engine/words';

// The scripts lie one folder below the page, before the build and after it.
const script = import.meta.url;
/** Where the site begins. */
const root = new URL('../', script).pathname;

/**
 * The address of a letter in a year. Each documented year is a page of its own (scripts/pages.ts), so that a link can show what it leads to;
 * a year in between is noted behind it.
 */
export function address(letter?: string, year?: number): string {
  if (!letter) return root;
  const page = `${root}${encodeURIComponent(letter)}/`;
  if (year === undefined) return page;
  const at = Math.round(year);
  const stops = stopsOf(letters.get(letter)!);
  const stop = stops.findLast((s) => s <= at) ?? stops[0];
  return `${page}${stop}/${stop === at ? '' : `#${at}`}`;
}

/** What the address asks for. Older links have it all behind the #: #K/777. */
export function asked(): { letter?: string; year?: number } {
  const [path, note] = [location.pathname.slice(root.length), location.hash.slice(1)].map(decodeURIComponent);
  const year = /^-?\d+$/.test(note) ? note : undefined;
  const [letter, stop] = (note && !year ? note : path).split('/');
  const at = Number.parseFloat(year ?? stop);
  return letters.has(letter.toUpperCase()) ? { letter: letter.toUpperCase(), year: Number.isFinite(at) ? at : undefined } : {};
}

/** Goes to an address of ours; src/main.ts turns the page. */
export function follow(to: string) {
  history.pushState(null, '', to);
  dispatchEvent(new PopStateEvent('popstate'));
}

/** Writes down where the reader is: in the address, and in what a phone reads when they share the page. */
export function note(letter?: string, year?: number) {
  const to = address(letter, year);
  if (to !== location.pathname + location.hash) history.replaceState(null, '', to);
  const { title, description } = tell(letter ? letters.get(letter) : undefined, year);
  document.title = title;
  const page = new URL(to, location.href);
  page.hash = '';
  for (const [name, value] of [['og:title', title], ['og:description', description], ['og:url', page.href], ['og:image', `${page.href}card.png`]])
    document.querySelector(`meta[property="${name}"]`)?.setAttribute('content', value);
}
