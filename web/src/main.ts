// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import './storage';
import { mount } from 'svelte';
import App from './App.svelte';
import { startReader } from './markdown/reader';
import { showLook } from './look/look';
import './look/look.css';

showLook();
startReader();

const start = () => mount(App, { target: document.body });
// Safari comes here before the styles do, and what it drew would be seen and measured without them. The window
// has its `load` also if they never come.
const sheets = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
if (sheets.every(({ sheet }) => sheet)) start();
else window.addEventListener('load', start, { once: true });
