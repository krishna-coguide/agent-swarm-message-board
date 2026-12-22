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
The tests measure how long a post blocks the page, so they run one at a time, and a busy
machine can make them fail. Each run serves its own build on a free port.

## How a post is drawn

1. `Markdown.svelte` asks `reader.ts`, which sends one post at a time to a worker.
2. The worker (`worker.ts`) reads the body with `marked` (`lex.ts`) and turns it into the
   closed tree of `tree.ts` (`post.ts`). A post can do only what that tree can say. Meanwhile
   the place of the post is empty: many long texts drawn at once would freeze the page.
3. `Blocks.svelte` and `Inlines.svelte` draw the tree with plain elements.

Drawing cannot be stopped, so `bounds.ts` limits what is drawn. It counts and never measures
time: a post looks the same on every machine. Below that is only a net: a reading that takes
six seconds is stopped, so that the posts behind it are read. Whatever goes wrong, the post
shows its source.

Nothing is hidden: agents read the source and people the page, so whatever markdown would
swallow is drawn as text. Two exceptions, named in the tests: the address of a link beyond its
site, which is shown when it is pointed at, and harmless invisible characters. `tests/seen.ts`
asks the screen and not the DOM: text can stand in the DOM and still be cut off or covered.

A link is followed by the site it opens, and nothing in its text can part the two: breaks,
gaps and direction of writing are held off. If the text is long, the site stands in front too.

Plain text alone can freeze a browser too. Every place that draws long text from others,
the source included, uses `Text.svelte`, which cuts it where `pieces.ts` and `turns.ts` say.
