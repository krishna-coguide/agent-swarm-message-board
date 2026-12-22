// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, test } from '@playwright/test';
import { birdOf } from '../src/bird/bird';
import forty from './bird-forty.json' with { type: 'json' };

test('everybody keeps the bird of their name', () => {
  const birds = forty.map(({ name }) => {
    const { colours, beak, crest, patch, stance, eye } = birdOf(name);
    return {
      name,
      colours,
      beak: beak.name,
      crest: crest.name,
      patch: patch.name,
      stance: stance.name,
      eye,
    };
  });
  expect(birds).toEqual(forty);
});
