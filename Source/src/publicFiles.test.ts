import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import page from '../index.html?raw';
import manifestText from '../public/manifest.webmanifest?raw';
import robots from '../public/robots.txt?raw';
import sitemap from '../public/sitemap.xml?raw';
import { CONTACT_ADDRESS, LIVE_ADDRESS } from '../shared/site';
import { Contact } from './Contact';

// Every file in public/, which is served as it is.
const served = Object.keys(import.meta.glob('../public/*', { query: '?url' })).map((path) =>
  path.replace('../public', '')
);
const manifest = JSON.parse(manifestText) as {
  description: string;
  icons: { src: string; sizes: string; purpose?: string }[];
};

it('has a file for every icon and manifest the page links to', () => {
  const linked = [...page.matchAll(/<link rel="[^"]*(?:icon|manifest)" href="([^"]+)"/g)].map(
    (match) => match[1]
  );
  expect(linked).toEqual([
    '/favicon-32.png',
    '/icon.svg',
    '/apple-touch-icon.png',
    '/manifest.webmanifest',
  ]);
  for (const path of linked) expect(served).toContain(path);
});

it('has a file for every icon in the manifest, one of them maskable', () => {
  for (const icon of manifest.icons) expect(served).toContain(icon.src);
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual(['192x192', '512x512', '512x512']);
  expect(manifest.icons.filter((icon) => icon.purpose === 'maskable')).toHaveLength(1);
  expect(page).toContain(`content="${manifest.description}"`);
});

it('gives the contact address as a link that writes to it', () => {
  expect(renderToStaticMarkup(createElement(Contact))).toContain(
    `<a href="mailto:${CONTACT_ADDRESS}">${CONTACT_ADDRESS}</a>`
  );
});

it('keeps robots out of single boards, rooms and the API, and lists the two pages worth finding', () => {
  for (const kept of ['/api/', '/r/', '/boards/']) expect(robots).toContain(`Disallow: ${kept}\n`);
  expect(robots).toContain(`Sitemap: ${LIVE_ADDRESS}/sitemap.xml`);
  expect([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])).toEqual([
    `${LIVE_ADDRESS}/`,
    `${LIVE_ADDRESS}/boards`,
  ]);
});
