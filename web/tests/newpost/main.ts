import { mount } from 'svelte';
import '../../src/look/look.css';
import { newPostIn } from '../../src/router';
import { DATA, ScriptedBoard } from '../window/scripted.svelte';
import Page from './Page.svelte';

// The page has an address of the application, so that its links lead to one.
const about = Number(new URLSearchParams(location.search).get('item')) || null;
history.replaceState(null, '', newPostIn(DATA.swarm, about));

// The tests tell it what happens next.
window.board = new ScriptedBoard();
window.board.answer();
mount(Page, { target: document.body, props: { board: window.board } });
