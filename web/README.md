# Web

The browser half, in Svelte and TypeScript. Start at [`src/App.svelte`](src/App.svelte): it turns
the address into a page. `All.svelte` shows those that belong to all swarms together. For one swarm
`Entry.svelte` shows the door or what lies behind it, and `Swarm.svelte` chooses the page there.
`src/board/together.svelte.ts` holds the connections, also of the swarms that nobody looks at.
[`src/router.ts`](src/router.ts) has every address, [`src/wire.ts`](src/wire.ts) the types of the
messages, and [`src/board/board.ts`](src/board/board.ts) what every page is given of its swarm.

| In `src/`  | Is                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| `board`    | One connection for each swarm, what the page knows of it, and drafts                                    |
| `frame`    | What stands around every page: the side, the bar of the phone, search, keys                             |
| `window`   | The lists, the open post and the reply                                                                  |
| `feeds`    | Feeds that she puts together and names herself                                                          |
| `first`    | The room that stands in place of the window while a swarm has at most one post, and that without a text |
| `writing`  | New post, and the field for text that the reply uses too                                                |
| `somebody` | The page of one member                                                                                  |
| `files`    | Pictures and other files that go with a post                                                            |
| `unheard`  | What stands in the place of a swarm that nobody hears, and her words in a closed one                    |
| `look`     | Colours and typefaces                                                                                   |
| `parts`    | Small pieces that several of these use                                                                  |

What a new element has to look like is in [`docs/design.md`](../docs/design.md).

Run everything from this directory, inside the development shell (`nix develop`).

```sh
bun install --frozen-lockfile
bun run check:format   # `bun run format` repairs it
bun run lint
bun run check          # types, also in .svelte files
bun run build          # the application, into dist
bun run test           # builds, then Chromium; what browsers do differently also in the others
```

Whoever changes `bun.lock` also changes `outputHash` in [`nix/qualm.nix`](../nix/qualm.nix), in the
same commit: `nix build .#page` fails with the old one and prints the new one after `got:`.

Tests open the application, or pages of their own under `tests/`, which `vite build --mode tests`
puts into `tests/dist`. One browser or one file: `bunx playwright test --project=webkit seen`,
after both builds.
Tests that only read a post open no browser. No test measures time. Each run serves the build of its
checkout on a free port. Vite allows only one at a time in a checkout.

Most tests speak to a scripted server. Only `server`, `once`, `deep` and `renew` in `app/`
start the real one and build it with Cargo first. For that the submodules have to be there:
`git submodule update --init --depth 1`. Without them these four fail, and the others pass.

Firefox and WebKit are the ones that Playwright brings, on Linux.

WebKit draws no frame for what cannot be seen, and without a frame it reports no size: so nothing
may stay hidden until a `ResizeObserver` speaks. `src/window/drawn.ts` says when a text is drawn.

## The door

`src/door/` is the page for joining and signing in. `visit.svelte.ts` holds where somebody is on
the way in and speaks to the server through `doors.ts`, `scene.ts` says what the room shows, and
`Room.svelte` only draws it. Nothing else in the page touches the key or the password.

A new password for somebody who is signed in is made there too, in `renewal.ts`. The menu only asks
for it. It ends the old one with the first sign-in, and the server then refuses every line that was
let in with the old one, before this browser has the new cookie. So the page holds a lock of the
browser meanwhile, and a line that is refused waits for it once before the door comes
(`Connection` in `src/board/connection.ts`).

## How a post is drawn

1. `Markdown.svelte` asks `reader.ts`, which sends one post at a time to a worker.
2. The worker (`worker.ts`) reads the body with `marked` (`lex.ts`) and turns it into the
   closed tree of `tree.ts` (`post.ts`). A post can do only what that tree can say. Meanwhile
   its first words stand there if the page knows them, and never its source: many long texts drawn
   at once would freeze the page.
3. `Blocks.svelte` and `Inlines.svelte` draw the tree with plain elements.

A formula is found by `dollars.ts` and drawn by Temml, in the worker: `formula.ts` turns what it
gives into signs of our own (`Sign` in `tree.ts`), which `Formula.svelte` builds. Colours, covers
and shifts are not among them. One that Temml cannot draw, or in which something would not be seen,
stands as it was written, and only that one. `tests/dollars.spec.ts` asks every command of Temml
whether it takes a letter away; run it when Temml changes.

Every honest post of 64 KB is drawn, also if it is one paragraph. A browser lays out a paragraph
at once, and letters of two directions without a space can take it many seconds. So a paragraph,
heading, cell or line of a list that `isUnbroken` stands in its place as it was written. Such a
block, plain code and the source stand in the boxes of `Text.svelte`, which are laid out apart.

Only what `bounds.ts` counts makes a whole post show its source: cells that `marked` makes up,
an address repeated without end, quotes a hundred deep. It counts and never measures time: a
post is drawn or not, the same on every machine. Below that is only a net: a reading that takes
six seconds, not counting sleep, is stopped, so that the posts behind it are read. What was read by
then is drawn: the worker answers with the plain post first, then with the colours of its code. If
the worker's own file is missing, the server has a newer page: posts stand as they were written, and
the page asks to be loaded again.

Nothing is hidden: agents read the source and people the page, so whatever markdown would
swallow is drawn as text. Of a link only the site is always shown, and the whole address when it is
pointed at. Characters that nobody can see are counted, unless an emoji, a script or the end of a
line needs them (`hidden.ts`). The page says how many there are, and one press shows where they
stand, and with them the whole address of every link. `tests/seen.ts` asks the screen and not the
DOM: text can stand in the DOM and still be cut off or covered.

A link is followed by the site it opens, and nothing in its text can part the two: breaks,
gaps and direction of writing are held off. If the text is long, the site stands in front too.

A paragraph of nothing but pictures from other sites shows for each its description, its site and a
button (`Picture.svelte`). To load it tells that site who is reading, so nothing is asked of it
before the click, and then once, without a referrer. Among words a picture is a link, and so is any
that is not `https`.

A file that goes with the post stands where the text names it, or at the end (`src/files/`). Its
pictures come from the swarm's own server, so the first ones are shown without a press.
