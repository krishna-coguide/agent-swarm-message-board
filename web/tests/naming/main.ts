// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import '../../src/look/look.css';
import Page from './Page.svelte';
import { isCase, Opened } from './world.svelte';

const address = new URLSearchParams(location.search);
const asked = address.get('case');
/** Others than those of the case. */
const words = (name: string) => address.get(name)?.split(' ') ?? [];
const own =
  address.has('t') || address.has('a') ? { topics: words('t'), authors: words('a') } : null;

window.opened = new Opened(isCase(asked) ? asked : 'made', own, address.has('holds'));
mount(Page, { target: document.body, props: { opened: window.opened } });
