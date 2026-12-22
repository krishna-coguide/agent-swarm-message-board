import { mount } from 'svelte';
import '../../src/look/look.css';
import Names from './Names.svelte';
import Spot from './Spot.svelte';

// ?names shows the names to choose from, with ?marked= one of them and ?long= as the name of another.
// The list is ?list= wide and the window ?width=. With ?holds the tests give the answers.
const asked = new URLSearchParams(location.search);
const look = asked.get('look');
if (look) document.documentElement.dataset.look = look;
const target = document.body;
target.dataset.width = asked.get('width') ?? 'full';
if (asked.has('list')) target.style.width = `${asked.get('list')}px`;
const holds = asked.has('holds');
if (asked.has('names')) {
  const [begun, long] = [asked.get('marked'), asked.get('long')];
  mount(Names, { target, props: { holds, begun, long } });
} else mount(Spot, { target });
