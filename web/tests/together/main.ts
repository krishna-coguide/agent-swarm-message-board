// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import { LiveTogether } from '../../src/board/together.svelte';
import All from './All.svelte';
import Gathers from './Gathers.svelte';
import Moves from './Moves.svelte';

const together = new LiveTogether();
const asked = new URLSearchParams(location.search);
together.standAt(asked.get('door'));
Object.assign(window, { together });
const Page = asked.has('moving') ? Moves : asked.has('gathered') ? Gathers : All;
mount(Page, { target: document.body, props: { together } });
