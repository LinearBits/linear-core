import { describe, expect, it } from 'vitest';
import { getSessionCookieName, isSignedInHint, SESSION_COOKIE_NAME } from './sessionCookie';

describe('sessionCookie', () => {
  it('exports the platform cookie name', () => {
    expect(getSessionCookieName()).toBe('linear_pad_session');
    expect(SESSION_COOKIE_NAME).toBe('linear_pad_session');
  });

  it('detects a non-empty session cookie in a header string', () => {
    expect(isSignedInHint('linear_pad_session=abc123; Path=/')).toBe(true);
    expect(isSignedInHint('other=1; linear_pad_session=tok')).toBe(true);
  });

  it('rejects missing or empty session values', () => {
    expect(isSignedInHint('')).toBe(false);
    expect(isSignedInHint('foo=bar')).toBe(false);
    expect(isSignedInHint('linear_pad_session=')).toBe(false);
    expect(isSignedInHint('linear_pad_session=; Path=/')).toBe(false);
  });
});
