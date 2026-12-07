/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  absoluteVerifyUrl,
  appendFromParam,
  readSafeReturnUrl,
  verifyPathForSlug,
} from './appLinks';

describe('absoluteVerifyUrl', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_PUBLIC_APP_URL', 'https://learn.example.com');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds from a bare slug', () => {
    expect(verifyPathForSlug('abc-123')).toBe('/verify/abc-123');
    expect(absoluteVerifyUrl('abc-123')).toBe('https://learn.example.com/verify/abc-123');
  });

  it('accepts an API verifyPath', () => {
    expect(absoluteVerifyUrl('/verify/abc-123')).toBe('https://learn.example.com/verify/abc-123');
  });
});

describe('appendFromParam', () => {
  it('carries the return URL', () => {
    expect(appendFromParam('https://jobs.example.com/hub', 'https://a.test/x')).toBe(
      'https://jobs.example.com/hub?from=https%3A%2F%2Fa.test%2Fx',
    );
  });

  it('leaves the URL untouched without a from value', () => {
    expect(appendFromParam('https://jobs.example.com/hub', null)).toBe(
      'https://jobs.example.com/hub',
    );
  });
});

describe('readSafeReturnUrl', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_PUBLIC_APP_URL', 'https://learn.example.com');
    vi.stubEnv('VITE_LINEAR_JOB_URL', 'https://jobs.example.com');
    vi.stubEnv('VITE_GAMES_URL', 'https://games.example.com');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts sibling app origins on other subdomains', () => {
    const from = 'https://learn.example.com/home';
    expect(readSafeReturnUrl(`?from=${encodeURIComponent(from)}`)).toBe(from);
  });

  it('accepts the current origin', () => {
    const from = `${location.origin}/dashboard`;
    expect(readSafeReturnUrl(`?from=${encodeURIComponent(from)}`)).toBe(from);
  });

  it('rejects unknown origins', () => {
    expect(
      readSafeReturnUrl(`?from=${encodeURIComponent('https://evil.example/phish')}`),
    ).toBeNull();
  });

  it('rejects non-http protocols', () => {
    expect(readSafeReturnUrl(`?from=${encodeURIComponent('javascript:alert(1)')}`)).toBeNull();
  });

  it('accepts root-relative paths on the current host', () => {
    expect(readSafeReturnUrl('?from=%2Fdashboard')).toBe(
      `${typeof location !== 'undefined' ? location.origin : 'http://localhost'}/dashboard`,
    );
  });

  it('rejects protocol-relative paths', () => {
    expect(readSafeReturnUrl('?from=%2F%2Fevil.example%2Fphish')).toBeNull();
    expect(readSafeReturnUrl('?from=%2F%5Cevil.example%2Fphish')).toBeNull();
  });

  it('returns null without a from param', () => {
    expect(readSafeReturnUrl('?tab=pipeline')).toBeNull();
  });

  it('rejects untrusted ports, protocol downgrades, and embedded credentials on the current hostname, and handles unpaired surrogates safely', () => {
    expect(
      readSafeReturnUrl(`?from=${encodeURIComponent('http://localhost:9999/phish')}`),
    ).toBeNull();
    expect(
      readSafeReturnUrl(`?from=${encodeURIComponent('http://learn.example.com/downgrade')}`),
    ).toBeNull();
    expect(
      readSafeReturnUrl(
        `?from=${encodeURIComponent(`http://evil:pass@${location.host}/dashboard`)}`,
      ),
    ).toBeNull();
    expect(() => verifyPathForSlug('bad\uD800slug')).not.toThrow();
    expect(() => appendFromParam('::not-a-url::', 'bad\uD800from')).not.toThrow();
  });

  it('repairs lone surrogates where String#toWellFormed does not exist', () => {
    const native = Object.getOwnPropertyDescriptor(String.prototype, 'toWellFormed');
    // Safari before 16.4 has no toWellFormed; the fallback must give the same answer.
    delete (String.prototype as { toWellFormed?: unknown }).toWellFormed;
    try {
      expect(verifyPathForSlug('bad\uD800slug')).toBe(
        `/verify/${encodeURIComponent('bad\uFFFDslug')}`,
      );
      expect(verifyPathForSlug('ok\uD83D\uDE00')).toBe(
        `/verify/${encodeURIComponent('ok\uD83D\uDE00')}`,
      );
      expect(verifyPathForSlug('\uDE00lead')).toBe(`/verify/${encodeURIComponent('\uFFFDlead')}`);
    } finally {
      if (native) Object.defineProperty(String.prototype, 'toWellFormed', native);
    }
  });
});
