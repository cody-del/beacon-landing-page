// Guards the exterior page's download weight on phones (Google Ads landing page).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, statSync, existsSync} from 'node:fs';

const dist = new URL('./dist/', import.meta.url);
const read = path => readFileSync(new URL(path, dist), 'utf8');
const html = read('exterior-shades/index.html');
const css = read('styles.css') + read('exterior-shades/exterior-shades.css');

test('exterior page fonts are WOFF2, not the 1.6 MB of TTF files', () => {
  const sources = [...read('styles.css').matchAll(/@font-face\{[^}]*url\('([^']+)'\)/g)].map(m => m[1]);
  assert.ok(sources.length >= 5);
  for (const src of sources) {
    assert.match(src, /\.woff2$/);
    assert.ok(existsSync(new URL(src, dist)), src);
  }
});

test('exterior hero video waits for page load and phones get the small file', () => {
  assert.match(html, /<script src="\/interior-hero\.js" defer>/);
  assert.doesNotMatch(html, /hero-video\.js/);
  const video = html.match(/<video[^>]*>/)[0];
  assert.match(video, /preload="none"/);
  assert.match(video, /data-src="\/assets\/beacon-exterior-hero\.mp4"/);
  assert.match(video, /data-mobile-src="\/assets\/beacon-exterior-hero-mobile\.mp4"/);
  assert.ok(statSync(new URL('assets/beacon-exterior-hero-mobile.mp4', dist)).size < 1_200_000);
});

test('exterior page uses the light logo, poster and gallery images', () => {
  for (const heavy of ['beacon-logo.png', 'beacon-exterior-hero-poster.jpg', 'beacon-gallery-outdoor-shade.jpg']) {
    assert.ok(!html.includes(heavy) && !css.includes(heavy), heavy);
  }
  for (const [, path] of (html + css).matchAll(/["'(]\/(assets\/[^"')]+)/g)) {
    assert.ok(existsSync(new URL(path, dist)), path);
  }
});
