import '@fontsource-variable/hanken-grotesk';
import './style.css';
import { letters } from './data';

/** Leaves the page on show: everything it set going stops. */
let leave = () => {};
let turns = 0;
const { title } = document;

/** Turns to the page in the address, in place: a fresh load would fetch and read the whole alphabet again. */
async function turn() {
  const mine = ++turns;
  const [wanted, year] = decodeURIComponent(location.hash.slice(1)).split('/');
  const letter = wanted.toUpperCase();
  // No letter in the address: the front page. One that we do not have: the front page as well.
  const door = !letters.has(letter);
  const { open } = door ? await import('./door') : await import('./page');
  if (mine !== turns) return; // the reader has moved on already
  leave();
  document.documentElement.classList.toggle('door', door);
  document.title = title;
  leave = open(letter, year);
}

addEventListener('hashchange', () => void turn());
void turn();
