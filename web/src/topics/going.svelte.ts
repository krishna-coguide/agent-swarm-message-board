import type { Attachment } from 'svelte/attachments';
import type { Typing } from './typing.svelte';

/** On the phone the last hit stands so far above the field. */
const ABOVE_FIELD = 12;

/** Brings the box that scrolls to what somebody types, and back when nothing is typed any more. */
export class Going {
  /** On the phone: what is found and out of sight, and the way there. */
  away = $state.raw<{ says: string; show: () => void } | null>(null);
  /** Where the box stood before the first letter. */
  private before: number | null = null;

  constructor(
    private readonly typing: Typing,
    private readonly isPhone: () => boolean,
  ) {}

  readonly follow: Attachment<HTMLElement> = (box) => {
    const { hits, best } = this.typing;
    this.away = null;
    if (!this.typing.words.trim()) {
      if (this.before !== null) box.scrollTop = this.before;
      this.before = null;
      return;
    }
    this.before ??= box.scrollTop;
    const links = [...box.querySelectorAll<HTMLElement>('[data-topic]')];
    const placesOf = (name: string) => links.filter(({ dataset }) => dataset.topic === name);
    const [first, last] = best === null ? [] : [placesOf(best)[0], placesOf(best).at(-1)];
    if (!first || !last) {
      box.scrollTop = 0;
      return;
    }
    const isHit = ({ dataset }: HTMLElement) => hits.includes(dataset.topic ?? '');
    if (!this.isPhone()) {
      box.scrollTop = placeFor(first, box);
      return;
    }
    // The list stands below everything else, so the last one of a name is the one in it.
    const letter = links.filter((link) => isHit(link) && sectionOf(link) === sectionOf(last));
    const lowest = Math.max(...letter.map((link) => link.getBoundingClientRect().bottom));
    box.scrollTop += lowest - box.getBoundingClientRect().bottom + ABOVE_FIELD;
    const listed = hits.flatMap((name) => placesOf(name).at(-1) ?? []);
    const look = () => (this.away = awayOf(box, listed));
    look();
    box.addEventListener('scroll', look);
    return () => box.removeEventListener('scroll', look);
  };
}

const sectionOf = (link: HTMLElement) => link.closest('section');

/** The top, if it can be seen from there, and else a third down from the edge. */
function placeFor(link: HTMLElement, box: HTMLElement): number {
  const from = (element: HTMLElement) =>
    element.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  if (from(link) + link.offsetHeight < box.clientHeight) return 0;
  return from(sectionOf(link) ?? link) - box.clientHeight * 0.3;
}

function awayOf(box: HTMLElement, listed: HTMLElement[]) {
  const { top, bottom } = box.getBoundingClientRect();
  const edges = listed.map((link) => ({ link, at: link.getBoundingClientRect() }));
  const above = edges.filter(({ at }) => at.top < top).sort((a, b) => a.at.top - b.at.top);
  const below = edges.filter(({ at }) => at.bottom > bottom).sort((a, b) => a.at.top - b.at.top);
  const next = above.at(-1) ?? below[0];
  if (!next) return null;
  const count = above.length + below.length;
  const arrow = above.length ? '↑' : '↓';
  let says = `${count} more ${arrow}`;
  if (count === 1) says = `${next.link.dataset.topic} ${arrow}`;
  else if (!below.length) says = `${count} further up ${arrow}`;
  else if (!above.length) says = `${count} further down ${arrow}`;
  return { says, show: () => next.link.scrollIntoView({ block: 'center', behavior: 'smooth' }) };
}
