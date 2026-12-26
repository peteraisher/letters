import { night } from '../data';

type Attrs = Record<string, string | number>;

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, parent?: Element) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  parent?.append(el);
  return el;
}

export function html<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, parent?: Element, text?: string) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (text !== undefined) el.textContent = text;
  parent?.append(el);
  return el;
}

/** At nightfall every colour changes, so the page starts afresh, where it was. Until the reader leaves it, if `gone` says so. */
export function atNightfall(before = () => {}, gone?: AbortSignal) {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const afresh = () => {
    before();
    location.reload();
  };
  dark.addEventListener('change', afresh, { signal: gone });
  // Night may have fallen while the page was being drawn, before anyone listened.
  if (dark.matches !== night) setTimeout(() => gone?.aborted || afresh());
}

/** Watches the size of an element until the reader leaves the page. */
export function watchSize(el: Element, gone: AbortSignal, then: () => void) {
  const watch = new ResizeObserver(then);
  watch.observe(el);
  gone.addEventListener('abort', () => watch.disconnect());
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
