
// node draw.mjs BASE PLAN. Opens each page in a new browser: F is a foreign page, O is ours, @390 its
// width. Writes down when the page's timers stood still, from begin to end.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { webkit } = require('playwright-core');
const [base, plan, repeat = '1'] = process.argv.slice(2);
const engine = webkit;
const gauge = () => {
  const now = performance.now.bind(performance), set = setTimeout.bind(window), raf = requestAnimationFrame.bind(window);
  const g = { timer: [], frame: [], marks: {}, first: now() }; window.__g = g;
  const at = (n) => { g.marks[n] ??= Math.round(now()); };
  let t = now(); const tick = () => { const n = now(); if (n - t > 60) g.timer.push([Math.round(t), Math.round(n)]); t = n; set(tick, 4); }; set(tick, 4);
  let f = now(); const draw = () => { const n = now(); if (n - f > 100) g.frame.push([Math.round(f), Math.round(n)]); f = n; at('frame1'); raf(draw); }; raf(draw);
  addEventListener('DOMContentLoaded', () => at('dom')); addEventListener('load', () => at('load'));
  new MutationObserver(() => {
    const box = document.querySelector('.scroll');
    if (document.querySelector('section.list h1')) at('heading');
    if (box?.querySelector('[data-comment]')) { at('comments'); if (!box.classList.contains('trying')) at('shown'); }
  }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
};
for (let n = 1; n <= Number(repeat); n += 1)
  for (const one of plan.split(',')) {
    const t0 = Date.now(); const browser = await engine.launch(); const launched = Date.now() - t0;
    let k = 0;
    for (const what of one.split('+')) {
      k += 1; const [name, w = '1440'] = what.split('@');
      const page = await browser.newPage({ viewport: { width: Number(w), height: w === '390' ? 844 : 900 }, reducedMotion: 'reduce' });
      await page.addInitScript(gauge);
      const s0 = Date.now();
      await page.goto(base + (name === 'F' ? '/foreign.html' : '/window/?later&item=4185'));
      const went = Date.now() - s0;
      if (name !== 'F') await page.waitForFunction(() => window.__g.marks.shown, null, { timeout: 60000, polling: 100 }).catch(() => {});
      await new Promise((r) => setTimeout(r, 700));
      const g = await page.evaluate(() => window.__g);
      const long = (a) => a.reduce((m, x) => (x[1] - x[0] > m[1] - m[0] ? x : m), [0, 0]);
      console.log('DRAW ' + JSON.stringify({ n, browser: one, k, name, w, launched, went, marks: g.marks, timer: long(g.timer), timers: g.timer, frame: long(g.frame), sum: g.timer.reduce((a, x) => a + x[1] - x[0], 0) }));
      await page.close();
    }
    await browser.close();
  }
