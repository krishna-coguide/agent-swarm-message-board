import { mount } from 'svelte';
import { LiveSession } from '../../src/board/session.svelte';
import { forget } from '../../src/remembered';
import Whole from './Whole.svelte';

const session = new LiveSession('atlas');
const signOut = () => {
  forget('atlas');
  session.close();
};
mount(Whole, { target: document.body, props: { session, signOut } });
