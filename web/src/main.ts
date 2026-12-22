import './storage';
import { mount } from 'svelte';
import App from './App.svelte';
import { showLook } from './look/look';
import './look/look.css';

showLook();

mount(App, { target: document.body });
