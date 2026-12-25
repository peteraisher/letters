import '@fontsource-variable/hanken-grotesk';
import './style.css';
import { letters } from './data';

const wanted = decodeURIComponent(location.hash.slice(1)).split('/')[0].toUpperCase();
addEventListener('hashchange', () => {
  sessionStorage.setItem('ground', getComputedStyle(document.body).backgroundColor);
  location.reload();
});

// No letter in the address: the front page. One that we do not have: the front page as well.
if (letters.has(wanted)) void import('./page');
else {
  document.documentElement.classList.add('door');
  void import('./door');
}
