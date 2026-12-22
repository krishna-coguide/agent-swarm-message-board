import { mount, unmount } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { type Box, PASSAGE_MS, type Traveller } from './Passage.svelte';
import Passage from './Passage.svelte';
import { poseOf } from './pose';

const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';

const one = (selector: string) => document.querySelector<HTMLElement>(selector);
function boxOf(element: Element): Box {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}

/** Where somebody is in the window: at his post, or in the field, where only the reader is. On the
 * phone there is only the list. */
function placeOf(name: string, hasPost: boolean): Traveller['to'] {
  const own = `[data-name="${name}"]`;
  const places: [as: 'head' | 'face', selector: string][] = hasPost
    ? [
        ['head', `.post .by ${own}`],
        ['face', `.post form ${own}`],
      ]
    : [['face', `a[data-item] ${own}`]];
  for (const [as, selector] of places) {
    const pose = poseOf(one(selector));
    if (pose) return { as, pose };
  }
  return null;
}

/** Lets `present` put the window in the place of the room, while the table becomes its reply field
 * and everybody goes to his place there. The window stands whole from the first moment; what moves
 * is drawn over it, and a key or a press only takes that away. */
export async function flyInto(present: () => Promise<void>): Promise<void> {
  const birds = [...document.querySelectorAll<SVGElement>('[data-bird]')].flatMap((picture) => {
    const from = poseOf(picture);
    return from ? [{ name: picture.dataset.bird ?? '', from }] : [];
  });
  const [side, words, before] = [one('nav'), one('.table form'), one('.table')];
  const old = [side, words].flatMap((element) => {
    if (!element) return [];
    const copy = element.cloneNode(true) as HTMLElement;
    const { x, y, width, height } = boxOf(element);
    copy.inert = true;
    copy.ariaHidden = 'true';
    Object.assign(copy.style, {
      position: 'fixed',
      zIndex: '3',
      left: `${x}px`,
      top: `${y}px`,
      width: `${width}px`,
      height: `${height}px`,
      margin: '0',
    });
    return [{ copy, isSide: element === side }];
  });
  const from = before && boxOf(before);

  await present();
  // What she stood at in the room is gone with it. A word she begins now would be single keys to the
  // window, and vote.
  if (document.activeElement === document.body) {
    (one('.post form textarea') ?? one('.list h1'))?.focus();
    const next = new AbortController();
    // A key still held down from the room is no letter.
    const press = (event: KeyboardEvent) => (event.repeat ? event.preventDefault() : next.abort());
    window.addEventListener('keydown', press, { capture: true, signal: next.signal });
  }
  const frame = one('.frame');
  if (prefersReducedMotion.current || !from || !frame) return;

  const post = one('.post form') && one('.post');
  const target = one(post ? '.post form' : 'main');
  if (!target) return;
  const passage = mount(Passage, {
    target: frame,
    props: {
      travellers: birds.map((bird) => ({
        ...bird,
        to: placeOf(bird.name, post !== null),
      })),
      table: { from, to: boxOf(target), isList: !post },
      post: post && boxOf(post),
    },
  });
  for (const { copy } of old) frame.append(copy);

  const moves: Animation[] = [];
  /** Hidden or as `first` says until it begins. */
  function move(
    elements: Iterable<Element>,
    [delay, duration]: [number, number],
    first: Keyframe = { opacity: 0 },
    last: Keyframe = {},
  ): void {
    for (const element of elements)
      moves.push(element.animate([first, last], { delay, duration, easing: EASE, fill: 'both' }));
  }
  const all = (selector: string) => document.querySelectorAll(selector);

  for (const { copy, isSide } of old)
    move([copy], isSide ? [50, 350] : [0, 220], { opacity: 1 }, { opacity: 0 });
  // Search, Inbox and Feed stay where they are.
  move(all('nav:not([inert]) .lists :is(h2, h2 ~ *)'), [450, 400]);
  if (post) {
    const box = boxOf(post);
    const inset = [
      from.y - box.y,
      box.x + box.width - from.x - from.width,
      box.y + box.height - from.y - from.height,
      from.x - box.x,
    ].map((px) => `${px}px`);
    move(
      [post],
      [100, 1100],
      {
        clipPath: `inset(${inset.join(' ')} round 36px 36px 0 0)`,
        backgroundColor: 'var(--ground)',
      },
      { clipPath: 'inset(0 round 0 12px 12px 0)' },
    );
    move(all('.list'), [900, 500]);
    move(all('.post h1'), [850, 350]);
    // They stand there when whoever flies has arrived.
    move(all('.post form, .post .by [data-name]'), [PASSAGE_MS, 1]);
    move(
      all('.post .by > :not([data-name]), .post h1 ~ :not(.by), .post form > :not(.me)'),
      [1450, 400],
    );
  } else {
    move(all('main a[data-item] [data-name]'), [PASSAGE_MS, 1]);
    // The faces have landed before the words come, or they would cross them.
    move(all('.list'), [1300, 300]);
  }

  let isMounted = true;
  const timer = setTimeout(() => {
    isMounted = false;
    void unmount(passage);
  }, PASSAGE_MS);
  const end = new AbortController();
  await new Promise<void>((resolve) => {
    const enough = () => resolve();
    window.addEventListener('keydown', enough, { capture: true, signal: end.signal });
    window.addEventListener('pointerdown', enough, { capture: true, signal: end.signal });
    window.addEventListener('resize', enough, { signal: end.signal });
    void Promise.all(moves.map(({ finished }) => finished)).then(enough, enough);
  });
  end.abort();
  clearTimeout(timer);
  if (isMounted) void unmount(passage);
  for (const animation of moves) animation.cancel();
  for (const { copy } of old) copy.remove();
}
