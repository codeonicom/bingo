import { describe, expect, it } from 'vitest';
import { originAllowed } from './origins';

describe('originAllowed', () => {
  it('lets a request with no Origin through (not a browser)', () =>
    expect(originAllowed(null, 'https://bingo.codeoni.com/api/rooms')).toBe(true));
  it('lets the page through from its own address', () =>
    expect(
      originAllowed(
        'https://bingo.codeoni.com',
        'https://bingo.codeoni.com/api/rooms/abc234/socket'
      )
    ).toBe(true));
  it('lets a preview through from its own address', () =>
    expect(
      originAllowed(
        'https://abc123-bingo.someone.workers.dev',
        'https://abc123-bingo.someone.workers.dev/api/rooms'
      )
    ).toBe(true));
  it('lets local development through across ports', () => {
    expect(originAllowed('http://localhost:5173', 'http://127.0.0.1:8787/api/rooms')).toBe(true);
    expect(originAllowed('http://[::1]:5173', 'http://localhost:8788/api/rooms')).toBe(true);
  });
  it('refuses other sites, look-alikes and opaque origins', () => {
    expect(originAllowed('https://evil.example', 'https://bingo.codeoni.com/api/rooms')).toBe(
      false
    );
    expect(
      originAllowed('https://bingo.codeoni.com.evil.example', 'https://bingo.codeoni.com/api/rooms')
    ).toBe(false);
    expect(originAllowed('http://bingo.codeoni.com', 'https://bingo.codeoni.com/api/rooms')).toBe(
      false
    );
    expect(originAllowed('https://codeoni.com', 'https://bingo.codeoni.com/api/rooms')).toBe(false);
    expect(originAllowed('null', 'https://bingo.codeoni.com/api/rooms')).toBe(false);
  });
  it('refuses a local page talking to the live game', () =>
    expect(originAllowed('http://localhost:5173', 'https://bingo.codeoni.com/api/rooms')).toBe(
      false
    ));
});
