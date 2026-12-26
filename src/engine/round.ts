/**
 * Goes round all items for ever in an order that looks random: everyone has a turn before anyone has another.
 * The next one is `apart` from the one before it wherever that can be had, so that the eye has somewhere to go.
 */
export function* round<T>(items: T[], first: T, apart: (a: T, b: T) => boolean, random = Math.random): Generator<T, never> {
  let last = first;
  let left = items.filter((x) => x !== first);
  yield first;
  for (;;) {
    if (!left.length) left = items.filter((x) => x !== last);
    const far = left.filter((x) => apart(last, x));
    const from = far.length ? far : left;
    last = from[Math.floor(random() * from.length)];
    left = left.filter((x) => x !== last);
    yield last;
  }
}
