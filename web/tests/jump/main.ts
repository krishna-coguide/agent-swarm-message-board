// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import { LiveTogether } from '../../src/board/together.svelte';
import '../../src/look/look.css';
import Page from './Page.svelte';
import Rows from './Rows.svelte';
import Search from './Search.svelte';

// ?name=&width= shows the finished word alone. ?typed= shows the rows too, in the light of ?reached=,
// where the list is ?list= wide and the window ?width=. ?asks= asks real boards, in that swarm or in all, and
// finds no post if ?bare is there.
const asked = new URLSearchParams(location.search);
const typed = asked.get('typed');
const look = asked.get('look');
if (look) document.documentElement.dataset.look = look;
const target = document.body;
const open = asked.get('asks');
if (open !== null) {
  const together = new LiveTogether();
  together.standAt(null);
  history.replaceState(null, '', '/');
  Object.assign(window, { together });
  mount(Search, { target, props: { together, open: open || null, hasPosts: !asked.has('bare') } });
} else if (typed === null) {
  const [name, width] = [asked.get('name'), Number(asked.get('width'))];
  mount(Page, { target, props: { name, width } });
} else {
  target.dataset.width = asked.get('width') ?? 'full';
  target.style.width = `${asked.get('list') ?? 480}px`;
  mount(Rows, { target, props: { begun: typed, reached: Number(asked.get('reached')) } });
}
