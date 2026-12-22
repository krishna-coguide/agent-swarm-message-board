import { prefersReducedMotion } from 'svelte/motion';
import { birdOf } from '../bird/bird';
import './flight.css';

const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';
const FLIGHT_MS = 1100;
// The author first.
const STARTS_MS = [80, 160, 220, 280];

type Box = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>;
type Named = { element: HTMLElement | SVGElement; name: string };

const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement | SVGElement>(selector),
];
const named = (selector: string, name: string): Named[] =>
  all(selector)
    .slice(0, 1)
    .map((element) => ({ element, name }));

function sentenceOf(selector: string) {
  const [element] = all(selector);
  if (!element) return null;
  return {
    words: element.textContent?.trim() ?? '',
    size: parseFloat(getComputedStyle(element).fontSize),
  };
}

/** Where somebody is in the window: at its field, at the head of the open post, in a row. */
function landingOf(bird: string): Named[] {
  const [place] = [
    `[data-seat="${bird}"]`,
    `.post .by [data-name="${bird}"]`,
    `[data-item] [data-name="${bird}"]`,
    `[data-name="${bird}"]`,
  ].flatMap(all);
  return place ? [{ element: place, name: `bird-${bird}` }] : [];
}

/** Lets `present` put the window in the place of the room, while everybody flies to the place he has
 * there. The browser takes a picture of both and moves those; the window itself stands from the
 * first moment, and a key or a press only takes the pictures away. */
export async function flyInto(present: () => Promise<void>): Promise<void> {
  const isWriting = document.activeElement?.matches('.table textarea') ?? false;
  async function show(): Promise<void> {
    await present();
    // Or a word she begins now would be single keys to the window, and vote.
    if (isWriting) document.querySelector<HTMLElement>('.post form textarea')?.focus();
  }
  if (!('startViewTransition' in document) || prefersReducedMotion.current) return show();
  const birds = all('[data-bird]').map((element) => element.dataset.bird ?? '');
  const styles = getComputedStyle(document.documentElement);
  const [ground, sheet, list] = ['--ground', '--sheet', '--list'].map((name) =>
    styles.getPropertyValue(name),
  );
  const spoken = sentenceOf('.said .words p');

  let title: ReturnType<typeof sentenceOf>;
  let hasPost = false;
  let marked: Named[] = [];
  const boxes = { room: new Map<string, Box>(), window: new Map<string, Box>() };
  function mark(things: Named[], where: Map<string, Box>): void {
    for (const { element } of marked) element.style.viewTransitionName = '';
    marked = things;
    for (const { element, name } of marked) {
      element.style.viewTransitionName = name;
      where.set(name, element.getBoundingClientRect());
    }
  }

  mark(
    [
      ...all('[data-bird]').map((element) => ({ element, name: `bird-${element.dataset.bird}` })),
      ...named('.table', 'table'),
      ...named('.said .words p', 'sentence'),
      ...named('nav', 'side'),
    ],
    boxes.room,
  );
  // The flight draws the tiles, because they change their colour.
  for (const { element, name } of marked)
    if (name.startsWith('bird-')) element.style.background = 'none';

  const transition = document.startViewTransition(async () => {
    await show();
    title = sentenceOf('.post h1');
    // On the phone there is only the list.
    hasPost = all('.post').some((element) => element.getBoundingClientRect().x < innerWidth);
    mark(
      [
        ...birds.flatMap(landingOf),
        ...named(hasPost ? '.post' : 'main', 'table'),
        ...(title && title.words === spoken?.words ? named('.post h1', 'sentence') : []),
        ...named('nav', 'side'),
      ],
      boxes.window,
    );
  });
  const enough = () => transition.skipTransition();
  window.addEventListener('keydown', enough, { capture: true });
  window.addEventListener('pointerdown', enough, { capture: true });

  try {
    await transition.ready;
    play();
    await transition.finished;
  } catch {
    // Skipped, or the browser would not: the window stands there all the same.
  } finally {
    window.removeEventListener('keydown', enough, { capture: true });
    window.removeEventListener('pointerdown', enough, { capture: true });
    mark([], boxes.window);
  }

  function animate(
    part: 'group' | 'old' | 'new',
    name: string,
    [delay, duration]: [number, number],
    frames: Keyframe[],
    easing = 'ease',
  ): void {
    const pseudoElement = `::view-transition-${part}(${name})`;
    document.documentElement.animate(frames, {
      pseudoElement,
      delay,
      duration,
      easing,
      fill: 'both',
    });
  }

  function fly(name: string, delay: number, over?: (from: Box, to: Box) => Box): boolean {
    const [from, to] = [boxes.room.get(name), boxes.window.get(name)];
    if (!from || !to) return false;
    const at = ({ x, y, width, height }: Box): Keyframe => ({
      transform: `translate(${x}px, ${y}px)`,
      width: `${width}px`,
      height: `${height}px`,
    });
    const way = over
      ? [at(from), { ...at(over(from, to)), offset: 0.5 }, at(to)]
      : [at(from), at(to)];
    animate('group', name, [delay, FLIGHT_MS], way, EASE);
    return true;
  }

  /** The author goes to his place under the sentence, and from half of the way on he is as far below
   * it as he is there: he never crosses it. */
  function under(from: Box, to: Box): Box {
    const box = square(from, to);
    const [start, end] = [boxes.room.get('sentence'), boxes.window.get('sentence')];
    if (!start || !end) return box;
    return { ...box, x: to.x + to.width, y: (start.y + end.y) / 2 + to.y - end.y };
  }

  function play(): void {
    const out: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
    const into: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
    const author = all('.post .by [data-name]')[0]?.dataset.name;
    const others = birds.filter((bird) => bird !== author);
    for (const bird of birds) {
      const name = `bird-${bird}`;
      const start = STARTS_MS[bird === author ? 0 : others.indexOf(bird) + 1] ?? 280;
      const isStaying = all(`[data-seat="${bird}"]`).length > 0;
      if (!fly(name, start, isStaying ? seated : bird === author ? under : square)) {
        // Whoever has no place there goes with the wall.
        animate(
          'group',
          name,
          [0, 400],
          [
            { opacity: 1, backgroundColor: sheet },
            { opacity: 0, backgroundColor: sheet },
          ],
        );
        continue;
      }
      // Whoever lands on what the table becomes is in front of it once he is small.
      if (isStaying || bird === author || !hasPost)
        animate('group', name, [start + FLIGHT_MS / 2, 1], [{ zIndex: 0 }, { zIndex: 2 }]);
      const small = { backgroundColor: birdOf(bird).colours.ground, borderRadius: '9px' };
      animate('group', name, isStaying ? [start + 250, 200] : [450, 600], [
        { backgroundColor: sheet, borderRadius: '12px' },
        isStaying ? { backgroundColor: 'transparent', borderRadius: '0' } : small,
      ]);
      // At the field he sits as he is there from half of the way on, without his tile.
      const change: [number, number] = isStaying
        ? [start + 350, 200]
        : [start + FLIGHT_MS - 150, 150];
      animate('old', name, change, isStaying ? out : [{ opacity: 1 }, { opacity: 1 }]);
      animate('new', name, change, into);
    }
    fly('table', 100);
    animate(
      'group',
      'table',
      [100, FLIGHT_MS],
      [
        { backgroundColor: ground, borderRadius: '36px 36px 0 0' },
        { backgroundColor: hasPost ? sheet : list, borderRadius: hasPost ? '0 12px 12px 0' : '0' },
      ],
    );
    animate('old', 'table', [0, 250], out);
    animate('new', 'table', [900, 500], into);
    const from = boxes.room.get('sentence');
    if (from && spoken && title && fly('sentence', 100)) {
      // The same letters get smaller. The line may break elsewhere, so the box says nothing of that.
      const size = { width: `${from.width}px`, height: `${from.height}px`, transformOrigin: '0 0' };
      animate(
        'old',
        'sentence',
        [100, FLIGHT_MS],
        [
          { ...size, transform: 'none' },
          { ...size, transform: `scale(${title.size / spoken.size})` },
        ],
        EASE,
      );
      animate('old', 'sentence', [FLIGHT_MS + 50, 50], out);
      animate('new', 'sentence', [FLIGHT_MS + 50, 50], into);
    } else animate('old', 'sentence', [0, 300], out);
    animate('old', 'side', [50, 350], out);
    animate('new', 'side', [450, 400], into);
    animate('old', 'root', [50, 350], out);
    animate('new', 'root', [900, 500], into);
  }
}

/** Square first, and then small. */
function square(from: Box, to: Box): Box {
  const edge = Math.min(from.width, from.height, 420) * 0.55;
  const between = (start: number, end: number) => start * 0.55 + end * 0.45 - edge / 2;
  return {
    x: between(from.x + from.width / 2, to.x + to.width / 2),
    y: between(from.y + from.height * 0.42, to.y + to.height / 2),
    width: edge,
    height: edge,
  };
}

/** Whoever stays at the table has the shape of his seat early, or his crest would be cut off. */
function seated(from: Box, to: Box): Box {
  const { x, y, width: edge } = square(from, to);
  const [width, height] = [to.width * 1.4, to.height * 1.4];
  return { x: x + (edge - width) / 2, y: y + (edge - height) / 2, width, height };
}
