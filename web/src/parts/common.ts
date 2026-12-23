// Copyright 2026 Krishna Ayyalasomayajula, see NOTICE
// SPDX-License-Identifier: AGPL-3.0-only

import { getContext, setContext } from 'svelte';
import { addressAmong, addressOf } from '../router';

const COMMON = Symbol('several swarms are read together');

/** A name alone does not say whom it means there: it belongs to one swarm. */
export const setCommon = () => setContext(COMMON, true);
export const isCommon = (): boolean => getContext(COMMON) === true;

/** Where somebody and his sentences lead from here: from a list of several swarms not into his. */
export const getAddressOf = (): typeof addressOf => (isCommon() ? addressAmong : addressOf);
