// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { mount } from 'svelte';
import { LiveSession } from '../../src/board/session.svelte';
import { forget } from '../../src/remembered';
import Whole from './Whole.svelte';

const session = new LiveSession(
  'atlas',
  () => false,
  () => null,
);
window.session = session;
const signOut = () => {
  forget({ swarm: 'atlas', name: session.board?.me ?? '' });
  session.close();
};
mount(Whole, { target: document.body, props: { session, signOut } });
