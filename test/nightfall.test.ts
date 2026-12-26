import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

// The colours are chosen when the code loads, and the page listens for nightfall only once it is drawn.
let dark = false;
let heard: (() => void)[] = [];
const reload = vi.fn();

// The first load is slow on a busy computer: once beforehand, so that it does not count against a test.
beforeAll(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  await import('../src/ui/dom');
}, 60_000);
beforeEach(() => {
  [dark, heard] = [false, []];
  reload.mockClear();
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ get matches() { return dark; }, addEventListener: (_: string, f: () => void) => heard.push(f) }));
  vi.stubGlobal('location', { reload });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('starts the page afresh when night falls while it is open', async () => {
  const { atNightfall } = await import('../src/ui/dom');
  atNightfall();
  vi.runAllTimers();
  expect(reload).not.toHaveBeenCalled();
  heard.forEach((f) => f());
  expect(reload).toHaveBeenCalledOnce();
});

it('notices that night fell before the page was drawn', async () => {
  const { atNightfall } = await import('../src/ui/dom');
  dark = true;
  atNightfall();
  vi.runAllTimers();
  expect(reload).toHaveBeenCalledOnce();
});

it('leaves a page alone that the reader has already left', async () => {
  const { atNightfall } = await import('../src/ui/dom');
  const gone = new AbortController();
  dark = true;
  atNightfall(undefined, gone.signal);
  gone.abort();
  vi.runAllTimers();
  expect(reload).not.toHaveBeenCalled();
});
