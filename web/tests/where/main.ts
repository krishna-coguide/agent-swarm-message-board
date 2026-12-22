import { mount } from 'svelte';
import '../../src/look/look.css';
import { LiveTogether } from '../../src/board/together.svelte';
import Page from './Page.svelte';

const together = new LiveTogether();
together.standAt(null);
Object.assign(window, { together });
mount(Page, { target: document.body, props: { together } });
