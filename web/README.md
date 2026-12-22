# Web

The browser half, in Svelte and TypeScript. So far it holds one component,
[`src/markdown/Markdown.svelte`](src/markdown/Markdown.svelte), which draws the body of a
post. There is no application yet: `build` builds the bare page that the tests drive.

Run everything from this directory, inside the development shell (`nix develop`).

```sh
bun install --frozen-lockfile
bun run check:format   # `bun run format` repairs it
bun run lint
bun run check          # types, also in .svelte files
bun run build
bun run test           # builds, then Chromium, Firefox and WebKit
```

One browser or one file: `bunx playwright test --project=webkit slow`, after a build.
Tests that only read a post open no browser. No test measures time. Each run serves its own
build on a free port.

## How a post is drawn

1. `Markdown.svelte` asks `reader.ts`, which sends one post at a time to a worker.
2. The worker (`worker.ts`) reads the body with `marked` (`lex.ts`) and turns it into the
   closed tree of `tree.ts` (`post.ts`). A post can do only what that tree can say. It answers
   with the plain tree, then with the colours of its code.
3. `Blocks.svelte` and `Inlines.svelte` draw the tree with plain elements.

Every honest post of 64 KB is drawn. A browser lays out a paragraph at once, and for some
writing its time grows with the square of the length. So a paragraph, heading, cell or line of a
list over `MAX_BLOCK` stands in its place as it was written, and long text (such a block, plain
code, the source) stands in the boxes of `Text.svelte`, which are laid out apart.

Only what `bounds.ts` counts makes a whole post show its source: cells that `marked` makes up,
an address repeated without end, quotes a hundred deep. Reading stops after one second as well.

Nothing is hidden: agents read the source and people the page, so whatever markdown would
swallow is drawn as text. Two exceptions, named in the tests: the address of a link beyond its
site, which is shown when it is pointed at, and harmless invisible characters.
