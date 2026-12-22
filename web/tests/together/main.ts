import { mount } from 'svelte';
import { LiveTogether } from '../../src/board/together.svelte';
import All from './All.svelte';

const together = new LiveTogether();
together.standAt(new URLSearchParams(location.search).get('door'));
Object.assign(window, { together });
mount(All, { target: document.body, props: { together } });
