import { describe, expect, it } from 'vitest';
import page from '../index.html?raw';
import worker, { type Env } from './index';
import { invitePage } from './preview';

const INVITE_TITLE = "You've been invited to a game of Bingo";
const INVITE_TEXT = 'Open the link to take your seat. Free, and no sign-up needed.';

const html = () =>
  new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: '"abc"' } });
const tag = (text: string, attribute: string, value: string) =>
  text.match(new RegExp(`<meta[^>]*${attribute}="${value}"[^>]*>`))?.[0];
const content = (text: string, attribute: string, value: string) =>
  tag(text, attribute, value)?.match(/content="([^"]*)"/)?.[1];

describe('invitePage', () => {
  it('turns the front page into the invite', async () => {
    const text = await invitePage(html()).text();
    expect(text).toContain('<title>' + INVITE_TITLE + '</title>');
    expect(content(text, 'name', 'description')).toBe(INVITE_TEXT);
    expect(content(text, 'property', 'og:title')).toBe(INVITE_TITLE);
    expect(content(text, 'property', 'og:description')).toBe(INVITE_TEXT);
    expect(content(text, 'property', 'og:image')).toBe('https://bingo.codeoni.com/invite.png');
    expect(content(text, 'property', 'og:image:alt')).not.toBe(
      content(page, 'property', 'og:image:alt')
    );
    expect(content(text, 'property', 'og:image:alt')).toBeTruthy();
    expect(content(text, 'name', 'robots')).toBe('noindex');
  });

  it('drops og:url, and leaves the rest of the page as it was', async () => {
    const text = await invitePage(html()).text();
    expect(tag(text, 'property', 'og:url')).toBeUndefined();
    for (const [attribute, value] of [
      ['property', 'og:type'],
      ['property', 'og:site_name'],
      ['property', 'og:image:width'],
      ['property', 'og:image:height'],
      ['name', 'twitter:card'],
    ]) {
      expect(tag(text, attribute!, value!)).toBe(tag(page, attribute!, value!));
    }
    expect(text).toContain('<script type="module" src="/src/main.tsx"></script>');
    // With the changed and the added tags taken out of both, nothing else differs.
    const plain = (t: string) =>
      t.replace(
        /<title>[^<]*<\/title>|<meta[^>]*(?:name="(?:description|robots)"|property="og:(?:title|description|image|image:alt|url)")[^>]*>\s*/g,
        ''
      );
    expect(plain(text)).toBe(plain(page));
  });

  it('keeps the status and headers of the page it is given', async () => {
    const reply = invitePage(html());
    expect(reply.status).toBe(200);
    expect(reply.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
  });
});

describe('the invite address', () => {
  const asked: string[] = [];
  // Like the real assets, a HEAD gets the headers only.
  const assets = {
    fetch: (request: Request) => (
      asked.push(request.method + ' ' + new URL(request.url).pathname),
      Promise.resolve(request.method === 'HEAD' ? new Response(null, html()) : html())
    ),
  };
  // Any use of a room fails the test, whatever the address.
  const rooms = new Proxy(
    {},
    {
      get: (_, name) => {
        throw new Error('A preview touched ROOMS.' + String(name));
      },
    }
  );
  const env = { ROOMS: rooms, ASSETS: assets } as unknown as Env;
  const ask = (path: string, init?: RequestInit) =>
    worker.fetch(new Request('https://bingo.codeoni.com' + path, init), env);

  it('shows the invite for a room code, in lower or upper case and with a slash, without touching a room', async () => {
    for (const path of ['/r/abc234', '/r/ABC234', '/r/abc234/']) {
      const reply = await ask(path);
      expect(reply.status).toBe(200);
      expect(await reply.text()).toContain('<title>' + INVITE_TITLE + '</title>');
    }
  });

  it('answers HEAD like GET without a body', async () => {
    const reply = await ask('/r/abc234', { method: 'HEAD' });
    expect(reply.status).toBe(200);
    expect(await reply.text()).toBe('');
  });

  it('gives the app, as it is, for anything else under /r/', async () => {
    for (const path of ['/r/nonsense-too-long', '/r/abc', '/r/', '/r/abc234/more']) {
      const reply = await ask(path);
      expect(reply.status).toBe(200);
      expect(await reply.text()).toBe(page);
    }
  });

  it('leaves other methods to the assets', async () => {
    asked.length = 0;
    await ask('/r/abc234', { method: 'POST', body: '{}' });
    expect(asked).toEqual(['POST /r/abc234']);
  });
});
