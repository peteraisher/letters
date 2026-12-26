import '@fontsource-variable/hanken-grotesk';
import './style.css';
import { address, asked, follow } from './address';

/** Leaves the page on show: everything it set going stops. */
let leave = () => {};
let turns = 0;

/** Turns to the page in the address, in place: a fresh load would fetch and read the whole alphabet again. */
async function turn() {
  const mine = ++turns;
  const { letter, year } = asked();
  // No letter in the address, or one that we do not have: the front page.
  const open = letter ? (await import('./page')).open.bind(null, letter, year) : (await import('./door')).open;
  if (mine !== turns) return; // the reader has moved on already
  leave();
  document.documentElement.classList.toggle('door', !letter);
  leave = open();
}

addEventListener('popstate', () => void turn());
// A link of ours changes the page in place, unless the reader wants it elsewhere.
addEventListener('click', (e) => {
  const link = (e.target as Element).closest?.('a[href]');
  if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const to = new URL(link.getAttribute('href')!, location.href);
  if (to.origin !== location.origin || !to.pathname.startsWith(address())) return;
  e.preventDefault();
  follow(to.href);
});
void turn();
