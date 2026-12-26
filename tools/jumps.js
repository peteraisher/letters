// Does anything jump as the years go by? Steps finely along the axis, for every letter, on a phone and on a desk, and lists where a letter or its caption moves or grows far more in one step than in those around it. Best empty; under 9 is a change of pace. Takes about two minutes. Run in Playwright (browser_run_code_unsafe), with the page on port 5199.
async (page) => {
  const STEPS = 1200, bad = [];
  const jobs = [...'AWIDGVUSCEÐTRMBNHFKJLOPQXYZÆÞǷȜ'].flatMap((l) => [[l, 390, 664], [l, 1280, 800]]);
  const work = async () => {
    const p = await page.context().newPage();
    p.on('pageerror', (e) => bad.push(String(e)));
    await p.emulateMedia({ reducedMotion: 'reduce' });
    while (jobs.length) {
      const [l, width, height] = jobs.shift();
      await p.setViewportSize({ width, height }); await p.goto('about:blank'); await p.goto(`http://localhost:5199/#${l}/-1900`).catch(() => p.goto(`http://localhost:5199/#${l}/-1900`));
      await p.waitForFunction(() => document.querySelector('#stage .letters g')); await p.waitForTimeout(300);
      bad.push(...(await p.evaluate((steps) => {
        const stage = document.querySelector('#stage'), roll = (deltaY) => stage.dispatchEvent(new WheelEvent('wheel', { deltaY }));
        const tracks = {}, years = [], out = [];
        const note = (key, i, v) => ((tracks[key] ??= [])[i] = v);
        roll(-9000);
        for (let i = 0; i <= steps; i++) {
          if (i) roll(4000 / steps);
          years.push(document.querySelector('#year').textContent);
          document.querySelectorAll('#stage .letters > g').forEach((g, j) => {
            if (g.style.display === 'none' || +g.style.opacity < 0.05) return;
            const [x, y, k] = g.getAttribute('transform').match(/-?[\d.]+/g).map(Number);
            note(`letter ${j} across`, i, x); note(`letter ${j} down`, i, y); note(`letter ${j} height`, i, k * 700);
          });
          document.querySelectorAll('.caption').forEach((c, j) => {
            if (c.style.display === 'none' || +c.style.opacity < 0.05) return;
            note(`caption ${j} across`, i, parseFloat(c.style.left)); note(`caption ${j} down`, i, parseFloat(c.style.top));
          });
        }
        for (const [key, v] of Object.entries(tracks)) for (let i = 3; i < steps - 1; i++) {
          const step = (at) => v[at] - v[at - 1], around = [i - 2, i - 1, i + 1, i + 2].map(step).filter((d) => !Number.isNaN(d)).map(Math.abs);
          if (Math.abs(step(i)) > 4 && around.length && Math.abs(step(i)) > 3 * Math.max(...around)) out.push(`${years[i]}: ${key} by ${step(i).toFixed(1)}`);
        }
        return out;
      }, STEPS)).map((x) => `${l} ${width}x${height} ${x}`));
    }
    await p.close();
  };
  await Promise.all([1, 2, 3, 4].map(work));
  return bad;
}
