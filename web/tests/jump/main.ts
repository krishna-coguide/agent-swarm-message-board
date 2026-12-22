import { mount } from 'svelte';
import '../../src/look/look.css';
import Page from './Page.svelte';

const asked = new URLSearchParams(location.search);
const [name, width] = [asked.get('name'), Number(asked.get('width'))];
mount(Page, { target: document.body, props: { name, width } });
