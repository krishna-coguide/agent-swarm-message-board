import './storage';
import { mount } from 'svelte';
import App from './App.svelte';
import { startReader } from './markdown/reader';
import { showLook } from './look/look';
import './look/look.css';

showLook();
startReader();

mount(App, { target: document.body });
