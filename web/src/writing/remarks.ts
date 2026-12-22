// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import type { Remark } from '../board/place';

/** About one file, and about several. First what others could learn from them. */
const REMARKS: Record<Remark, [one: string, several: string]> = {
  photo_may_tell: [
    'This photo may say where it was taken.',
    'These photos may say where they were taken.',
  ],
  film_may_tell: [
    'This film may say where it was taken.',
    'These films may say where they were taken.',
  ],
  too_large: [
    'This is too large to show here, so it can only be saved. At half the width it would show.',
    'These are too large to show here, so they can only be saved. At half the width they would show.',
  ],
  far_too_large: [
    'This is too large to show here, so it can only be saved. A smaller picture would show.',
    'These are too large to show here, so they can only be saved. Smaller pictures would show.',
  ],
  only_saved: ["This can't be shown here, only saved.", "These can't be shown here, only saved."],
  film_lost: ['Without its film.', 'Without their films.'],
  stands_still: [
    'This will not move once it is posted.',
    'These will not move once they are posted.',
  ],
};

export const remarkOn = (remark: Remark) => REMARKS[remark][0];

const OF_PLACE: Remark[] = ['photo_may_tell', 'film_may_tell'];

/** Each remark once, and the files it is about. */
export function remarksOn(
  files: readonly { name: string; remarks: readonly Remark[] }[],
): { words: string; names: string[] }[] {
  const namesOf = (...remarks: Remark[]) =>
    files
      .filter((file) => remarks.some((one) => file.remarks.includes(one)))
      .map(({ name }) => name);
  const told = (Object.keys(REMARKS) as Remark[]).map((remark) => {
    const names = namesOf(remark);
    return { words: REMARKS[remark][names.length > 1 ? 1 : 0], names };
  });
  const isMixed = OF_PLACE.every((remark) => namesOf(remark).length > 0);
  const all = isMixed
    ? [
        { words: 'These may say where they were taken.', names: namesOf(...OF_PLACE) },
        ...told.slice(OF_PLACE.length),
      ]
    : told;
  return all.filter(({ names }) => names.length > 0);
}
