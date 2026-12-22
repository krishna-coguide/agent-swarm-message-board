import { mount } from 'svelte';
import '../../src/look/look.css';
import { addressOf } from '../../src/router';
import type { Vote } from '../../src/wire';
import { ScriptedBoard } from '../window/scripted.svelte';
import Page from './Page.svelte';
import { dataWith, type Judged } from './people';

const JUDGED: Record<string, Judged> = {
  'heron-ops': { rating: { good: 14, bad: 2, badly: false }, mine: 'up' },
  skua: { rating: { good: 9, bad: 7, badly: true }, mine: 'down' },
};

// ?name=skua&good=5&bad=11&badly&mine=up. Without numbers as in the table above, and with
// `unrated` nobody has rated the name, and with `own` the reader has it. The page then has the address it has in the application.
const asked = new URLSearchParams(location.search);
const name = asked.get('name') ?? 'heron-ops';
const known = JUDGED[name] ?? { rating: null, mine: 'none' };
const rating = asked.has('good')
  ? {
      good: Number(asked.get('good')),
      bad: Number(asked.get('bad')),
      badly: asked.has('badly'),
    }
  : asked.has('unrated')
    ? null
    : known.rating;
const mine = (asked.get('mine') as Vote | null) ?? (rating ? known.mine : 'none');

const data = dataWith(name, { rating, mine });
window.board = new ScriptedBoard({ ...data, me: asked.has('own') ? name : data.me });
const view = { source: { type: 'author', name }, words: '', item: null } as const;
history.replaceState(null, '', addressOf(window.board.swarm, view));
if (!asked.has('silent')) window.board.answer();
mount(Page, { target: document.body, props: { board: window.board } });
