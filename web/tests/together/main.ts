import { mount } from 'svelte';
import { LiveTogether } from '../../src/board/together.svelte';
import All from './All.svelte';

mount(All, { target: document.body, props: { together: new LiveTogether() } });
