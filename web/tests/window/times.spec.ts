import { test } from '@playwright/test';
import data from './data.json' with { type: 'json' };
// Nothing here goes red. Each opening prints one line that begins with ZZ. Every other one has nothing
// put into the page, because looking keeps a page awake. LOOK names one form alone, for example
// `clock bare`.
const { LOOK = '' } = process.env;
for (const round of [1, 2, 3, 4, 5])
  for (const clock of [true, false])
    for (const isLookedAt of [true, false])
      for (const [width, height] of [
        [1440, 900],
        [390, 844],
        [1000, 420],
      ] as const)
        if (`${clock ? 'clock' : 'real'} ${isLookedAt ? 'looked' : 'bare'}`.startsWith(LOOK))
          test(`${clock ? 'clock' : 'real'} ${isLookedAt ? 'looked at' : 'bare'} ${width}, ${round}`, async ({
            page,
            browserName,
          }) => {
            test.skip(browserName !== 'webkit');
            test.setTimeout(90_000);
            if (isLookedAt)
              await page.addInitScript(() => {
                const real = {
                  raf: requestAnimationFrame.bind(window),
                  set: setTimeout.bind(window),
                  now: performance.now.bind(performance),
                  Channel: MessageChannel,
                };
                const log: Record<string, number | null> = {};
                const at = (name: string) => {
                  log[name] ??= Math.round(real.now());
                };
                const w = window as unknown as Record<string, unknown>;
                w.log = log;
                w.at = at;
                const worst: Record<string, number> = {
                  realFrame: 0,
                  clockFrame: 0,
                  channel: 0,
                  realTimer: 0,
                  clockTimer: 0,
                };
                const open: Record<string, number> = {};
                w.worst = worst;
                w.open = () =>
                  Object.fromEntries(
                    Object.entries(open).map(([k, v]) => [k, Math.round(real.now() - v)]),
                  );
                const loop = (name: string, ask: (then: () => void) => void) => {
                  const again = () => {
                    const from = real.now();
                    open[name] = from;
                    ask(() => {
                      delete open[name];
                      worst[name] = Math.max(worst[name] ?? 0, Math.round(real.now() - from));
                      real.set(again, 30);
                    });
                  };
                  again();
                };
                loop('realFrame', (f) => real.raf(f));
                loop('realTimer', (f) => real.set(f, 0));
                const c = new real.Channel();
                let then = () => {};
                c.port1.onmessage = () => then();
                loop('channel', (f) => {
                  then = f;
                  c.port2.postMessage(0);
                });
                real.set(() => {
                  loop('clockFrame', (f) => requestAnimationFrame(f));
                  loop('clockTimer', (f) => setTimeout(f, 0));
                }, 0);
                const post = Worker.prototype.postMessage;
                let asked = 0;
                Worker.prototype.postMessage = function (this: Worker, q: unknown) {
                  asked += 1;
                  at(`asked${asked}`);
                  post.call(this, q);
                };
                const Real = Worker;
                let answers = 0;
                window.Worker = class extends Real {
                  constructor(url: string | URL, options?: WorkerOptions) {
                    super(url, options);
                    at('workerMade');
                    this.addEventListener('message', ({ data }) => {
                      if (data === 'ready') at('workerReady');
                      if (data === 'done') {
                        answers += 1;
                        at(`answer${answers}`);
                      }
                    });
                  }
                } as typeof Worker;
                new MutationObserver(() => {
                  const box = document.querySelector('.scroll');
                  if (!box) return;
                  const empty = box.querySelectorAll('.first, .markdown:empty').length;
                  if (box.querySelector('[data-comment]')) {
                    at('commentsThere');
                    if (!empty) at('allDrawn');
                  }
                  if (log.commentsThere && !box.classList.contains('trying')) at('shown');
                }).observe(document, {
                  childList: true,
                  subtree: true,
                  attributes: true,
                  attributeFilter: ['class'],
                });
              });
            if (clock) await page.clock.setFixedTime(data.now * 1000);
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.setViewportSize({ width, height });
            const start = Date.now();
            await page.goto('/window/?later&item=4185');
            const went = Date.now() - start;
            const comment = page
              .getByRole('article')
              .filter({ hasText: 'those are the 74 who wrote' });
            await page.locator('section.list h1').waitFor({ timeout: 60_000 });
            const heading = Date.now() - start;
            const seen = await comment.waitFor({ timeout: 5_000 }).then(
              () => 'seen',
              () => 'NOT IN 5 S',
            );
            const took = Date.now() - start;
            const look = () =>
              page.evaluate(() => {
                const w = window as unknown as { log: object; worst: object; open: () => object };
                const box = document.querySelector('.scroll');
                const state = {
                  page: document.visibilityState,
                  hasFocus: document.hasFocus(),
                  isTrying: box?.classList.contains('trying'),
                  undrawn: box?.querySelectorAll('.first, .markdown:empty').length,
                  comments: box?.querySelectorAll('[data-comment]').length,
                };
                return JSON.stringify(
                  w.log ? { ...state, ...w.log, worst: w.worst, open: w.open() } : state,
                );
              });
            const first = await look();
            let later = '';
            if (seen !== 'seen') {
              later = await comment.waitFor({ timeout: 40_000 }).then(
                () => `seen after ${Date.now() - start}`,
                () => 'never in 40 s',
              );
              later += await look();
            }
            console.log(
              'ZZ',
              test.info().project.name,
              clock ? 'clock' : 'real',
              isLookedAt ? 'looked' : 'bare',
              width,
              `round ${round} worker ${test.info().parallelIndex}/${test.info().workerIndex}`,
              seen,
              `after ${took} goto ${went} h1 ${heading}`,
              first,
              later,
            );
          });
