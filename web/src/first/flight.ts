// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount, unmount } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { OWN } from '../parts/intoWords';
import { copyOf, type Old, tileOf } from './cover';
import Passage, { type Scene, type Seated } from './Passage.svelte';
import PassageOnPhone, { type Line, type PhoneScene } from './PassageOnPhone.svelte';
import { poseOf } from './pose';
import type { Tile } from './ways';

const one = (selector: string) => document.querySelector<HTMLElement>(selector);
const wordsIn = (element: Element) => element.textContent.trim().replace(/\s+/g, ' ');
/** The last sentence on the table was the title. */
const isRead = (sentence: Line | null, title: Element) =>
  sentence !== null && wordsIn(sentence.copy) === wordsIn(title);
/** Its words alone, as they stand there: outside of what surrounds them they would lose their looks. */
function lineOf(element: HTMLElement): Line {
  const { fontSize, fontWeight, letterSpacing, lineHeight, color } = getComputedStyle(element);
  const words = document.createRange();
  words.selectNodeContents(element);
  const old = copyOf(element);
  Object.assign(old.copy.style, { fontSize, fontWeight, letterSpacing, lineHeight });
  return {
    ...old,
    color,
    size: parseFloat(fontSize),
    width: words.getBoundingClientRect().width,
    isOne: old.tile.height < 1.5 * parseFloat(lineHeight),
  };
}

const HOMES = ['post', 'field', 'side'] as const;

/** So long after the room is out of sight a press can still be meant for it. */
const AIMED_MS = 1_000;

/** The room as it stood. */
type Before = {
  birds: Seated[];
  table: Old;
  /** The side, or the bar of the phone. */
  nav: Old;
  sentence: Line | null;
};

function lookAround(): Before | null {
  const [table, nav, sentence] = [one('.table'), one('nav'), one('.table .words p')];
  if (!table || !nav) return null;
  const birds = [...document.querySelectorAll<SVGElement>('[data-bird]')].flatMap((picture) => {
    const from = poseOf(picture);
    const [x = 0, y = 0] = (picture.dataset.look ?? '').split(' ').map(Number);
    return from
      ? [{ name: picture.dataset.bird ?? '', from, look: [x, y] as [number, number] }]
      : [];
  });
  return {
    birds,
    table: copyOf(table),
    nav: copyOf(nav),
    sentence: sentence && lineOf(sentence),
  };
}

/** Lets `present` put the window in the place of the room, with `post` open, or on the phone in the
 * list. Everybody goes home then: whoever has written it to his post, she to the field for her
 * reply, and the others to their faces at the left. Without a post everything stands at once. */
export async function flyInto(post: number | null, present: () => Promise<void>): Promise<void> {
  const before = lookAround();

  await present();
  /** When the room went out of sight. */
  let gone = performance.now();
  const enter = () =>
    (one('.post form textarea') ?? one('.list h1'))?.focus({ preventScroll: true });
  // What she stood at in the room is gone with it. A word she begins now would be single keys to the
  // window, and vote.
  const isLost = document.activeElement === document.body;
  if (isLost) enter();
  const next = new AbortController();
  const press = (event: KeyboardEvent) => {
    if (!event.repeat) next.abort();
    // A key still held down from the room is no letter.
    else if (isLost) event.preventDefault();
  };
  window.addEventListener('keydown', press, { capture: true, signal: next.signal });
  // Where her line stood there may be bare ground now, and with a press on it she means the line.
  const lead = (event: MouseEvent) => {
    const isOwn = event.target instanceof Element && event.target.closest(OWN);
    if (isOwn || performance.now() - gone > AIMED_MS) return;
    event.preventDefault();
    enter();
  };
  window.addEventListener('mousedown', lead, { capture: true, signal: next.signal });
  const frame = one('.frame');
  if (post === null || prefersReducedMotion.current || !before || !frame) return;
  // With the keyboard of a phone the room goes away under it, and there is nothing to be seen.
  if (frame.style.height) return;

  const ended = new AbortController();
  const { signal } = ended;
  const onend = () => ended.abort();
  const isPhone = frame.dataset.width === 'phone';
  const scene = isPhone ? null : sceneIn(before);
  const phone = isPhone ? phoneSceneIn(before, post) : null;
  if (!scene && !phone) return;
  const passage = scene
    ? mount(Passage, { target: frame, props: { scene, onend } })
    : phone && mount(PassageOnPhone, { target: frame, props: { scene: phone, onend } });
  gone = Infinity;
  // Not before the end of a press, or its click would go through to the window.
  for (const event of ['keydown', 'click', 'pointercancel', 'resize'])
    window.addEventListener(event, onend, { capture: true, signal });
  signal.addEventListener('abort', () => {
    gone = performance.now();
    if (passage) void unmount(passage);
  });
}

/** Null if no post is open: then everything just stands there. */
function sceneIn({ birds, table, nav, sentence }: Before): Scene | null {
  const [main, list, form] = [one('main'), one('.list'), one('.post form')];
  const [side, heading] = [one('nav'), one('.post h1')];
  if (!main || !list || !form || !side || !heading) return null;

  const author = one('.post .by [data-name]')?.dataset.name;
  // Of two that are equally large it is the one who has written.
  const sizeOf = ({ name, from }: Seated) => from.width * from.height + Number(name === author);
  const most = Math.max(...birds.map(sizeOf));
  const homeOf = (bird: Seated): Scene['birds'][number]['home'] => {
    const face = `[data-name="${bird.name}"]`;
    const isLarge = sizeOf(bird) === most;
    const places = {
      post: one(`.post .by ${face}`),
      field: form.querySelector(face),
      side: [...side.querySelectorAll(`.moving ${face}`)].find(isInSight),
    };
    for (const home of HOMES) {
      const to = poseOf(places[home]);
      if (to) return { home, to, isLarge };
    }
    return null;
  };
  // Always the same order: whoever comes first keeps his way.
  const all = birds
    .map((bird) => ({ ...bird, home: homeOf(bird) }))
    .sort(({ home: one }, { home: other }) => {
      if (!one || !other) return Number(!one) - Number(!other);
      const by = HOMES.indexOf(one.home) - HOMES.indexOf(other.home);
      return by || one.to.x - other.to.x || one.to.y - other.to.y;
    });

  const faces = [...side.querySelectorAll('.moving [data-name]')].filter(isInSight);
  return {
    birds: all,
    faces: faces.map(tileOf),
    room: tileOf(main),
    list: tileOf(list),
    side: { ...nav, seen: changedIn(side, nav.tile) },
    table,
    field: tileOf(form),
    title: isRead(sentence, heading) ? copyOf(heading) : null,
  };
}

/** The piece of the side that is another one in the window. Search, Inbox and Feed stay, and her name
 * at the foot, unless it becomes a strip. */
function changedIn(side: Element, before: Tile): Tile {
  const [feed, foot] = [side.querySelector('.lists > :nth-child(2)'), side.querySelector('.me')];
  if (!feed || !foot || tileOf(side).width !== before.width) return before;
  const y = feed.getBoundingClientRect().bottom;
  return { ...before, y, height: tileOf(foot).y - y };
}

/** What finds no room on its line wraps below it, out of sight. */
function isInSight(face: Element): boolean {
  const crowd = face.closest('.crowd')?.getBoundingClientRect();
  return crowd !== undefined && face.getBoundingClientRect().bottom <= crowd.bottom;
}

function phoneSceneIn({ birds, table, nav, sentence }: Before, post: number): PhoneScene | null {
  const row = one(`a[data-item="${post}"]`);
  const [title, face] = [
    row?.querySelector<HTMLElement>('.title'),
    row?.querySelector<SVGElement>('[data-name]'),
  ];
  const to = poseOf(face);
  const author = birds.find(({ name }) => name === face?.dataset.name);
  if (!title || !to || !author) return null;
  const there = lineOf(title);
  return {
    author: { ...author, to },
    others: birds.filter((bird) => bird !== author),
    table,
    bar: nav,
    title: { from: (sentence ?? table).tile, to: there.tile },
    line:
      sentence?.isOne && there.isOne && isRead(sentence, title)
        ? { from: sentence, to: there }
        : null,
  };
}
