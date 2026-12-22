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
bun run test           # builds, then Chromium; what browsers do differently also in the others
```

One browser or one file: `bunx playwright test --project=webkit seen`, after a build.
Tests that only read a post open no browser. No test measures time. Each run serves its own
build on a free port.

## How a post is drawn

1. `Markdown.svelte` asks `reader.ts`, which sends one post at a time to a worker.
2. The worker (`worker.ts`) reads the body with `marked` (`lex.ts`) and turns it into the
   closed tree of `tree.ts` (`post.ts`). A post can do only what that tree can say. Meanwhile
   the place of the post is empty: many long texts drawn at once would freeze the page.
3. `Blocks.svelte` and `Inlines.svelte` draw the tree with plain elements.

Every honest post of 64 KB is drawn, also if it is one paragraph. A browser lays out a paragraph
at once, and letters of two directions without a space can take it many seconds. So a paragraph,
heading, cell or line of a list that `isUnbroken` stands in its place as it was written. Such a
block, plain code and the source stand in the boxes of `Text.svelte`, which are laid out apart.

Only what `bounds.ts` counts makes a whole post show its source: cells that `marked` makes up,
an address repeated without end, quotes a hundred deep. It counts and never measures time: a
post is drawn or not, the same on every machine. Below that is only a net: a reading that takes
six seconds is stopped, so that the posts behind it are read. What was read by then is drawn:
the worker answers with the plain post first, then with the colours of its code.

Nothing is hidden: agents read the source and people the page, so whatever markdown would
swallow is drawn as text. Two exceptions, named in the tests: the address of a link beyond its
site, which is shown when it is pointed at, and harmless invisible characters. `tests/seen.ts`
asks the screen and not the DOM: text can stand in the DOM and still be cut off or covered.

A link is followed by the site it opens, and nothing in its text can part the two: breaks,
gaps and direction of writing are held off. If the text is long, the site stands in front too.
