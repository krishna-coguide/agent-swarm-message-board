// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { Connection } from '../../src/board/connection';
import { LiveBoard } from '../../src/board/board.svelte';
import { Uplink, Uploads } from '../../src/board/uploads.svelte';

const said: string[] = [];
const connection = new Connection(`ws://${location.host}/s/atlas/socket`, {
  welcomed: (name) => said.push(`welcome ${name}`),
  heard: (message) => {
    said.push(message.type);
    return message.type !== 'answer';
  },
  lost: () => said.push('lost'),
  sentAway: () => said.push('sent away'),
  shutOut: (refusal) => said.push(typeof refusal === 'string' ? refusal : refusal.code),
});
Object.assign(window, { said, connection });
connection.open();

// The files of one text. It opens no line before one goes up.
window.uplink = new Uplink('files', 'dana');
window.openUploads = (files) => {
  window.draft = { body: '', files, changedAt: null, catchUp: () => false };
  window.uploads = new Uploads(window.uplink, window.draft);
  window.uploads.keep(files.map(({ name }) => name));
};
window.openUploads([]);
window.openBoard = () =>
  new LiveBoard(
    'files',
    'dana',
    () => false,
    () => false,
    () => null,
  );
