// Gull (Kyle, 2026-12-17: "build the app as planned"; vault Docs/Sparrow/24 Gull Plan.md): the book app beside Sparrow,
// at gull/. Sparrow writes the book; Gull makes it: its pages, its look, its Kindle file. Both open the same chapters.
// Walled off from the main app like Pocket: nothing in Sparrow loads Gull's code (tests/gull-wall.test.ts).
import { render } from 'preact';
import './gull.css';
import { fromPhoneLink } from '../lib/settings.ts';
import { loadTheme, resolveTheme } from '../lib/theme.ts';
import { GullApp } from './GullApp.tsx';
import { placeHref } from './place.ts';

// Sparrow's Open in Gull carries the key and the book after `#`, so Gull opens even where the device keeps it apart
// from Sparrow (a home-screen icon of its own). Both are taken and wiped from the address bar before anything runs.
function take() {
  const settings = fromPhoneLink(location.hash);
  if (settings) {
    const book = new URLSearchParams(location.hash.replace(/^#/, '')).get('book') || '';
    history.replaceState(null, '', location.pathname + location.search + (book ? placeHref(book) : '#/'));
  }
  return settings;
}
// Light or dark as Sparrow is on this device (its colour theme, or the device's own setting).
const dark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const paint = () => document.documentElement.classList.toggle('dark', resolveTheme(loadTheme(), Boolean(dark && dark.matches)).mode === 'dark');
paint();
if (dark && dark.addEventListener) dark.addEventListener('change', paint);

render(<GullApp fromLink={take()} />, document.getElementById('app')!);

// Sparrow's service worker (one for the whole site) keeps Gull's page and files too, so it opens offline.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => { /* Gull still works online */ });
}
