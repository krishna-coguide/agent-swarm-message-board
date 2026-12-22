import { mount } from 'svelte';
import { LiveTogether } from '../../src/board/together.svelte';
import All from './All.svelte';
import Moves from './Moves.svelte';

const together = new LiveTogether();
const asked = new URLSearchParams(location.search);
together.standAt(asked.get('door'));
Object.assign(window, { together });
mount(asked.has('moving') ? Moves : All, { target: document.body, props: { together } });
