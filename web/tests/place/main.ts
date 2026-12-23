// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import '../../src/look/look.css';
import Page from './Page.svelte';
import { isCase, Place } from './place.svelte';
import { isSince } from './since';

// ?case= says what stands at the head, ?since= when she last looked. ?none: nothing is new, ?all: there is
// nothing earlier, ?refused: the server has not given it, ?fresh= so many have come meanwhile. The list is ?list= wide and the window ?width=.
// With ?holds nothing answers a press.
const asked = new URLSearchParams(location.search);
const look = asked.get('look');
if (look) document.documentElement.dataset.look = look;
const target = document.body;
target.dataset.width = asked.get('width') ?? 'full';
if (asked.has('list')) target.style.width = `${asked.get('list')}px`;
const [name, since] = [asked.get('case'), asked.get('since')];
window.place = new Place(isCase(name) ? name : 'morning', isSince(since) ? since : 'yesterday', {
  hasNew: !asked.has('none'),
  hasEarlier: !asked.has('all'),
  isRefused: asked.has('refused'),
  fresh: Number(asked.get('fresh') ?? 0),
  holds: asked.has('holds'),
});
mount(Page, { target, props: { place: window.place } });
