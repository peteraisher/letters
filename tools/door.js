// The front page at every size: does any of its lines wrap too far, move the alphabet, or run off the side? Best empty. Run in Playwright (browser_run_code_unsafe), with the page on port 5199.
async (page) => {
  const bad = [];
  page.on('pageerror', (e) => bad.push(String(e)));
  for (const [width, height] of [[1920, 1080], [1280, 800], [1024, 768], [768, 1024], [1024, 1366], [390, 844], [375, 667], [320, 568], [844, 390], [667, 375]]) {
    await page.setViewportSize({ width, height }); await page.goto('about:blank'); await page.goto('http://localhost:5199/'); await page.waitForTimeout(700);
    bad.push(...(await page.evaluate(async () => {
      const box = (q) => document.querySelector(q).getBoundingClientRect(), out = [], top = box('#door .tiles').top;
      const links = [...document.querySelectorAll('#door .tiles a')];
      if (links.length !== 31) out.push(`${links.length} letters`);
      for (const a of links) {
        a.focus({ preventScroll: true }); await new Promise((r) => setTimeout(r, 40));
        const range = document.createRange(); range.selectNodeContents(document.querySelector('#was div'));
        if (Math.abs(box('#door .tiles').top - top) > 1) out.push(`${a.ariaLabel}: moves the alphabet`);
        if (range.getBoundingClientRect().right > innerWidth - 8) out.push(`${a.ariaLabel}: off the side`);
      }
      if (document.documentElement.scrollWidth > innerWidth) out.push('scrolls sideways');
      return out;
    })).map((x) => `${width}x${height} ${x}`));
  }
  return bad;
}
