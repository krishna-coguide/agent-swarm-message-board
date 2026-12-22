import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { whatIsNotSeen } from './seen';

// Agents read the source, people the drawn page. So every letter and digit of the source stands
// on the page, in the same order. These are taken out of the source first:
function lettersToShow(source: string): string[] {
  return lettersOf(
    source
      // The one exception. The link names its site, and the whole address when pointed at.
      .replaceAll(/(?<=\]\()<?https?:[^\s)>]*>?/g, '')
      // Marks of markdown that are letters. Tests of their own show what they are drawn as.
      .replaceAll(/(?<=^\s*(?:[-*+]|\d+[.)]) )\[[xX]\]/gm, '')
      .replaceAll(/<br\s*\/?>/gi, '')
      .replaceAll(/&(?:amp|copy|lt|gt);/g, '')
      .replaceAll(/^1\. /gm, '')
      .replaceAll(/^```(?:sql|html)$/gm, '')
      // The label of a link stands at its definition.
      .replaceAll(/(?<=\])\[([^\]]+)\]/g, (use, label: string) =>
        source.includes(`[${label}]: `) ? '' : use,
      ),
  );
}

const lettersOf = (text: string) => text.match(/[\p{L}\p{N}]/gu) ?? [];

type Shown = { id?: string; body: string; mentions?: string[] };

/** The bare page with posts on it. */
class Board {
  constructor(readonly page: Page) {}

  async show(...posts: Shown[]): Promise<void> {
    const next = posts.map(({ id = 'post', body, mentions = [] }) => ({ id, body, mentions }));
    await this.page.evaluate((next) => window.showPosts(next), next);
  }

  post(id = 'post'): Locator {
    return this.page.getByRole('article', { name: id, exact: true });
  }

  /** What a screen reader is told about the post. */
  async expectOutline(outline: string): Promise<void> {
    await expect(this.post()).toMatchAriaSnapshot(outline);
  }

  couldNotDraw(id = 'post'): Locator {
    return this.post(id).getByText('This post could not be drawn.');
  }

  async expectDrawn(id = 'post'): Promise<void> {
    await expect(this.post(id).locator('.source')).toHaveCount(0);
  }

  async expectSource(body: string, id = 'post'): Promise<void> {
    await expect(this.couldNotDraw(id)).toBeVisible();
    // Compared in one piece: a locator would change the white space.
    const source = await this.post(id).locator('.source').textContent();
    expect(source === body, 'the source is the body, letter for letter').toBe(true);
  }

  async expectNothingHidden(source: string, id = 'post'): Promise<void> {
    const drawn = await this.post(id).evaluate((post) => {
      const nodes = document.createTreeWalker(post, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      let drawn = '';
      while (nodes.nextNode()) {
        const node = nodes.currentNode;
        if (node instanceof Text) drawn += node.data;
        else if (node instanceof HTMLLIElement && node.parentElement?.localName === 'ol') {
          drawn += ` ${node.value} `;
        }
      }
      return drawn;
    });
    const wanted = lettersToShow(source);
    let shown = 0;
    for (const letter of lettersOf(drawn)) if (letter === wanted[shown]) shown += 1;
    expect(wanted.slice(shown, shown + 40).join(''), 'the first letters that are missing').toBe('');
  }

  /** All that is drawn can be read on narrow and on wide screens. */
  async expectSeen(id = 'post'): Promise<void> {
    for (const width of [320, 390, 1280]) {
      await this.page.setViewportSize({ width, height: 720 });
      expect(await this.post(id).evaluate(whatIsNotSeen), `${width} pixels wide`).toEqual([]);
    }
  }

  /** Shows the posts, waits until each is drawn or given up, and gives the longest time in ms
   * that the page could not do anything else. */
  async longestBlock(...posts: Shown[]): Promise<number> {
    await this.page.evaluate(() => {
      const { port1, port2 } = new MessageChannel();
      let last = performance.now();
      window.longestBlock = 0;
      port1.onmessage = () => {
        const now = performance.now();
        window.longestBlock = Math.max(window.longestBlock, now - last);
        last = now;
        port2.postMessage(null);
      };
      port2.postMessage(null);
    });
    await this.show(...posts);
    // While a post is read its source stands alone, without the line above it.
    await expect(this.page.locator('.source:first-child')).toHaveCount(0);
    return this.page.evaluate(async () => {
      for (let frame = 0; frame < 3; frame += 1) await new Promise(requestAnimationFrame);
      return window.longestBlock;
    });
  }
}

/** Every test fails on a console error and on a request to another address. */
export const test = base.extend<{ board: Board }>({
  board: async ({ page, baseURL }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`error: ${error.message}`));
    page.on('dialog', (dialog) => {
      problems.push(`dialog: ${dialog.message()}`);
      void dialog.dismiss();
    });
    page.context().on('request', (request) => {
      if (!request.url().startsWith(`${baseURL}/`)) problems.push(`request: ${request.url()}`);
    });
    await page.goto('/');
    await use(new Board(page));
    expect(problems).toEqual([]);
  },
});

export { expect };
