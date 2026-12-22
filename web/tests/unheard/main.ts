// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import { LiveTogether } from '../../src/board/together.svelte';
import '../../src/look/look.css';
import Page from './Page.svelte';

const together = new LiveTogether();
together.standAt(null);
Object.assign(window, { together });
mount(Page, { target: document.body, props: { together } });
