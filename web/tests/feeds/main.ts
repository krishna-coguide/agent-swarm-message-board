// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { LiveSession } from '../../src/board/session.svelte';
import { BegunSentence } from '../../src/feeds/begunSentence.svelte';
import { carryOut } from '../../src/feeds/carryOut';
import { AtFeed } from './atFeed.svelte';
import { countLikeSide, Listed } from './listed.svelte';
import { Shaped } from './shaped.svelte';
import { Visit } from './visit.svelte';

window.Shaped = Shaped;
const session = new LiveSession(
  'atlas',
  () => false,
  () => null,
);
window.session = session;
window.carryOut = (press) => {
  if (!session.board) throw new Error('nobody is let in yet');
  return carryOut(session.board, press);
};
window.beginSentence = () => {
  const begun = new BegunSentence({ swarm: 'atlas', name: 'dana' });
  begun.listen();
  return begun;
};
window.lookAt = (feed) => {
  if (!session.board) throw new Error('nobody is let in yet');
  return new Listed(session.board, feed);
};
window.countLikeSide = (feed) => {
  if (!session.board) throw new Error('nobody is let in yet');
  countLikeSide(session.board, feed);
};
window.readIn = (feed) => {
  if (!session.board) throw new Error('nobody is let in yet');
  return new AtFeed(session.board, feed);
};
window.Visit = Visit;
