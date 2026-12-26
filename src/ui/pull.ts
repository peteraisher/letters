/** A finger must travel this far, in pixels, before it pulls: less may be a tap. */
const SLOP = 8;

export interface Pull {
  /** A finger has begun to pull. */
  grab(): void;
  /** It is so many pixels from where it began. */
  by(pixels: number): void;
  /** It lets go there, moving at so many pixels a millisecond. */
  release(pixels: number, speed: number): void;
}

/** Sideways pulls on an element, which leave taps and a second finger alone. */
export function pullable(el: Element, on: Pull, signal: AbortSignal, wants: (e: PointerEvent) => boolean) {
  let from: { id: number; x: number; y: number; pulling: boolean } | undefined;
  /** Where the finger was of late, to tell how fast it leaves. */
  let trail: { x: number; at: number }[] = [];
  const speed = () => {
    const [first, last] = [trail.find((t) => t.at > performance.now() - 90), trail.at(-1)];
    return first && last && last.at > first.at ? (last.x - first.x) / (last.at - first.at) : 0;
  };
  const end = (x: number, fast = speed()) => {
    const was = from;
    from = undefined;
    if (was?.pulling) on.release(x - was.x, fast);
  };
  el.addEventListener('pointerdown', (event) => {
    const e = event as PointerEvent;
    if (from) return end(trail.at(-1)?.x ?? from.x, 0); // a second finger: a pinch
    if (!e.isPrimary || e.button || !wants(e)) return;
    from = { id: e.pointerId, x: e.clientX, y: e.clientY, pulling: false };
    trail = [];
  }, { signal });
  addEventListener('pointermove', (e) => {
    if (!from || e.pointerId !== from.id) return;
    const [x, y] = [e.clientX - from.x, e.clientY - from.y];
    if (!from.pulling) {
      if (Math.abs(x) < SLOP || Math.abs(x) < Math.abs(y)) return;
      from.pulling = true;
      on.grab();
    }
    trail.push({ x: e.clientX, at: performance.now() });
    on.by(x);
  }, { signal });
  for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => {
    if (from && e.pointerId === from.id) end(type === 'pointerup' ? e.clientX : trail.at(-1)?.x ?? from.x, type === 'pointerup' ? undefined : 0);
  }, { signal });
}
