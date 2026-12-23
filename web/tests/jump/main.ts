// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import '../../src/look/look.css';
import Page from './Page.svelte';
import Rows from './Rows.svelte';

// ?name=&width= shows the finished word alone. ?typed= shows the rows too, in the light of ?reached=,
// where the list is ?list= wide and the window ?width=.
const asked = new URLSearchParams(location.search);
const typed = asked.get('typed');
const look = asked.get('look');
if (look) document.documentElement.dataset.look = look;
const target = document.body;
if (typed === null) {
  const [name, width] = [asked.get('name'), Number(asked.get('width'))];
  mount(Page, { target, props: { name, width } });
} else {
  target.dataset.width = asked.get('width') ?? 'full';
  target.style.width = `${asked.get('list') ?? 480}px`;
  mount(Rows, { target, props: { begun: typed, reached: Number(asked.get('reached')) } });
}
