// What a person sees, asked by position on the screen and not by what the DOM holds.
// It runs in the page, so it can use nothing from outside.
export function whatIsNotSeen(post: Element): string[] {
  type Sign = {
    sign: string;
    box: DOMRect;
    parent: Element;
    link: Element | null;
    inSite: boolean;
  };
  const INK = /[^\s\p{Default_Ignorable_Code_Point}\p{C}\p{M}\u2800]/u;
  const problems = new Set<string>();
  const signs: Sign[] = [];
  const spaceBefore = new Set<Sign>();
  const breakBefore = new Set<Sign>();
  const clip = post.querySelector('.markdown') ?? post;

  const nodes = document.createTreeWalker(post, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let space = false;
  let mayBreak = false;
  while (nodes.nextNode()) {
    const node = nodes.currentNode as Text;
    const parent = node.parentElement ?? post;
    let at = 0;
    for (const sign of node.data) {
      range.setStart(node, at);
      range.setEnd(node, (at += sign.length));
      if (/\s/.test(sign)) space = true;
      if (/[^\S\u00a0\u2007\u202f]/.test(sign)) mayBreak = true;
      if (!INK.test(sign)) continue;
      const box = range.getBoundingClientRect();
      const link = parent.closest('a');
      const found = { sign, box, parent, link, inSite: parent.closest('.site') !== null };
      if (space) spaceBefore.add(found);
      if (mayBreak) breakBefore.add(found);
      space = false;
      mayBreak = false;
      signs.push(found);
    }
  }
  const text = (from: number) =>
    signs
      .slice(from, from + 20)
      .map(({ sign }) => sign)
      .join('');
  const onOneLine = (a: DOMRect, b: DOMRect) =>
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;

  signs.forEach(({ box, parent }, index) => {
    if (box.width === 0 || box.height === 0) problems.add(`has no place: ${text(index)}`);
    let { left, right } = box;
    for (let around: Element | null = parent; around; around = around.parentElement) {
      const { overflowX } = getComputedStyle(around);
      const edge = around.getBoundingClientRect();
      if (overflowX === 'auto' || overflowX === 'scroll') {
        const start = edge.left - around.scrollLeft;
        if (left < start - 1 || right > start + around.scrollWidth + 1) {
          problems.add(`cannot be scrolled to: ${text(index)}`);
        }
        if (!(around instanceof HTMLElement) || around.tabIndex < 0) {
          problems.add(`scrolls without the keyboard: ${text(index)}`);
        }
        ({ left, right } = edge);
      }
      if (around === clip) {
        if (left < edge.left - 1 || right > edge.right + 1) problems.add(`cut off: ${text(index)}`);
        break;
      }
    }
  });

  // A box that lies over a letter takes its clicks.
  signs.forEach(({ box, parent, link }, index) => {
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const scroller = parent.closest('[role=group]')?.getBoundingClientRect();
    if (scroller && (x < scroller.left || x > scroller.right)) return;
    if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return;
    const hit = document.elementFromPoint(x, y);
    if (hit?.closest('a') !== link) problems.add(`a click meets something else: ${text(index)}`);
  });

  signs.forEach((sign, index) => {
    const before = signs[index - 1];
    if (!before || !spaceBefore.has(sign) || !onOneLine(before.box, sign.box)) return;
    const gap = Math.max(sign.box.left - before.box.right, before.box.left - sign.box.right);
    if (gap < 0.5) problems.add(`lost the space before: ${text(index)}`);
  });

  const blockOf = ({ parent }: Sign) =>
    parent.closest('p, li, .number, td, th, pre, h1, h2, h3, h4, h5, h6');
  // A narrow column or a cut may tear a long run of signs, but not a short word or number.
  for (let start = 0, end = 1; start < signs.length; start = end, end += 1) {
    const block = blockOf(signs[start] as Sign);
    while (
      end < signs.length &&
      !breakBefore.has(signs[end] as Sign) &&
      blockOf(signs[end] as Sign) === block
    ) {
      end += 1;
    }
    const word = signs.slice(start, end);
    if (word.length > 10 || !word.every(({ sign }) => /[\w.,:;!?]/.test(sign))) continue;
    if (!word.every(({ box }) => onOneLine(box, (word[0] as Sign).box))) {
      problems.add(`torn: ${text(start)}`);
    }
  }

  // Every letter has its place for itself.
  const placed = signs.toSorted((a, b) => a.box.left - b.box.left);
  placed.forEach(({ box, sign }, index) => {
    for (let at = index + 1; at < placed.length; at += 1) {
      const next = placed[at] as Sign;
      if (next.box.left > box.right - 2) break;
      if (onOneLine(box, next.box) && next.box.right > box.left + 2) {
        problems.add(`two on one place: ${sign} and ${next.sign}`);
      }
    }
  });

  // Left of a site stands the end of its own link, or it begins the line under that end.
  for (const link of post.querySelectorAll('a')) {
    const own = signs.filter((sign) => sign.link === link);
    const site = own.find(({ inSite }) => inSite);
    const words = own.filter(({ inSite }) => !inSite);
    if (!site || words.length === 0) continue;
    const name = own.map(({ sign }) => sign).join('');
    const line = site.box.height * 1.6;
    const sameBlock = signs.filter((sign) => blockOf(sign) === blockOf(site));
    const beside = sameBlock
      .filter(({ box }) => onOneLine(box, site.box) && box.right <= site.box.left + 1)
      .sort((a, b) => b.box.right - a.box.right)[0];
    if (beside?.link === link) {
      if (site.box.left - beside.box.right > line) problems.add(`a gap before the site: ${name}`);
    } else if (beside) {
      problems.add(`beside something else: ${name}`);
    } else {
      const above = words.filter(
        ({ box }) => site.box.top - box.top < line && box.top < site.box.top,
      );
      const end = Math.max(...above.map(({ box }) => box.right));
      const last = above.find(({ box }) => box.right === end);
      if (!last) problems.add(`a gap before the site: ${name}`);
      else if (
        sameBlock.some(
          (o) => o.link !== link && onOneLine(o.box, last.box) && o.box.left >= end - 1,
        )
      ) {
        problems.add(`beside something else: ${name}`);
      }
    }
    // Only an address that begins with the very site it opens may be longer than two lines.
    const isOwnAddress = ['http://', 'https://'].some((scheme) =>
      /^(?:[/?#(]|$)/.test(
        name.startsWith(scheme + link.host) ? name.slice((scheme + link.host).length) : '-',
      ),
    );
    const first = words[0]?.box ?? site.box;
    if (!isOwnAddress && site.box.top - first.top > 2.5 * line) {
      problems.add(`far from its site: ${name}`);
    }
    words.forEach(({ box }, index) => {
      const next = words[index + 1]?.box;
      if (!next) return;
      const across = Math.max(next.left - box.right, box.left - next.right);
      const isGap = onOneLine(box, next) ? across > line : Math.abs(next.top - box.top) > line;
      if (isGap) problems.add(`a gap in the link: ${name}`);
    });
  }
  return [...problems].map((problem) => problem.slice(0, 90));
}
