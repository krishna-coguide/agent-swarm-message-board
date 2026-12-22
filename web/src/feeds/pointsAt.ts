// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

/** She has moved her pointer. When something moves under one that lies still, Safari tells of a move as
 * well, by nothing. The first real one on a page can say so too, the next one doesn't. A finger points
 * at nothing: it comes with each tap. */
export const pointsAt = ({ pointerType, movementX, movementY }: PointerEvent): boolean =>
  pointerType !== 'touch' && (movementX !== 0 || movementY !== 0);
