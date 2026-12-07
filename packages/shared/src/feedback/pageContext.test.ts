import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  capturePageContext,
  capturedClientErrors,
  describePageContext,
  inferRoute,
  installFeedbackErrorCapture,
  resetFeedbackErrorCapture,
} from './pageContext';

/**
 * These run under the shared package's node environment, so each test installs
 * the minimal globals it needs rather than assuming a DOM.
 */
function stubBrowser(overrides: Record<string, unknown> = {}) {
  const listeners = new Map<string, (event: never) => void>();
  const win = {
    location: {
      href: 'https://linearpad.example/learn/two-sum#/workspace',
      pathname: '/learn/two-sum',
      hash: '',
      hostname: 'linearpad.example',
    },
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 2,
    screen: { width: 2560, height: 1440 },
    matchMedia: (query: string) => ({
      matches: query.includes('dark') || query.includes('pointer: coarse'),
    }),
    addEventListener: (type: string, fn: (event: never) => void) => listeners.set(type, fn),
    removeEventListener: (type: string) => listeners.delete(type),
    ...overrides,
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', { title: 'Two Sum — LinearBits', referrer: 'https://news.example/story/42' });
  vi.stubGlobal('navigator', {
    language: 'en-GB',
    languages: ['en-GB', 'en'],
    onLine: true,
    platform: 'MacIntel',
    userAgentData: { platform: 'macOS' },
    connection: { effectiveType: '4g' },
  });
  return { win, listeners };
}

afterEach(() => {
  // Detach before the stubbed window disappears, or the uninstall runs against
  // a global that no longer exists.
  resetFeedbackErrorCapture();
  vi.unstubAllGlobals();
});

describe('inferRoute', () => {
  it('ignores the hash, which carries deep-link state and invite tokens', () => {
    expect(inferRoute('https://app.example/interview?room=ABC#guestToken=SECRET-123')).toBe(
      'interview',
    );
    // A hash-routed host has to pass its route; the hash is never read for it.
    expect(inferRoute('https://app.example/#/plans?tab=next')).toBe('home');
  });

  it('falls back to the first path segment', () => {
    expect(inferRoute('https://app.example/jobs/12345')).toBe('jobs');
  });

  it('names the root route rather than returning empty', () => {
    expect(inferRoute('https://app.example/')).toBe('home');
  });

  it('returns empty for an unparseable href instead of throwing', () => {
    expect(inferRoute('not a url')).toBe('');
  });
});

describe('capturePageContext', () => {
  it('captures the page the reporter is standing on', () => {
    stubBrowser();
    const context = capturePageContext({ app: 'pad', route: 'workspace', appVersion: 'abc123' });
    expect(context.app).toBe('pad');
    expect(context.route).toBe('workspace');
    expect(context.path).toBe('/learn/two-sum');
    expect(context.pageTitle).toBe('Two Sum — LinearBits');
    expect(context.appVersion).toBe('abc123');
  });

  it('keeps the referrer to its origin so the reporter is not tracked across pages', () => {
    stubBrowser();
    const context = capturePageContext({ app: 'pad' });
    expect(context.diagnostics.referrer).toBe('https://news.example');
  });

  it('never captures the query string', () => {
    stubBrowser({
      location: { href: 'https://app.example/hub?token=secret', pathname: '/hub', hash: '' },
    });
    const context = capturePageContext({ app: 'jobs' });
    expect(context.path).not.toContain('token');
  });

  it('never captures the URL hash, where invite capability tokens live', () => {
    stubBrowser({
      location: {
        href: 'https://app.example/interview?room=ABC123#guestToken=SECRET-GUEST-TOKEN-123',
        pathname: '/interview',
        hash: '#guestToken=SECRET-GUEST-TOKEN-123',
        hostname: 'app.example',
      },
    });
    // No host route, so the route is inferred from the URL as well.
    const context = capturePageContext({ app: 'pad' });
    expect(context.path).toBe('/interview');
    expect(context.route).toBe('interview');
    expect(JSON.stringify(context)).not.toContain('SECRET');
    expect(describePageContext(context).join('\n')).not.toContain('SECRET');
  });

  it('reads locale, viewport, and colour scheme into diagnostics', () => {
    stubBrowser();
    const { diagnostics } = capturePageContext({ app: 'pad' });
    expect(diagnostics.viewport).toBe('1440×900');
    expect(diagnostics.screen).toBe('2560×1440');
    expect(diagnostics.locale).toBe('en-GB');
    expect(diagnostics.languages).toBe('en-GB, en');
    expect(diagnostics.colorScheme).toBe('dark');
    expect(diagnostics.hostname).toBe('linearpad.example');
    expect(diagnostics.platform).toBe('macOS');
    expect(diagnostics.pointer).toBe('coarse');
    expect(diagnostics.connection).toBe('4g');
  });

  it('skips environment probing when diagnostics are declined', () => {
    stubBrowser();
    const { diagnostics } = capturePageContext({ app: 'pad', includeDiagnostics: false });
    expect(diagnostics).toEqual({});
  });

  it('merges app-specific extras into diagnostics', () => {
    stubBrowser();
    const { diagnostics } = capturePageContext({ app: 'pad', extra: { lessonId: 'two-sum' } });
    expect(diagnostics.lessonId).toBe('two-sum');
  });

  it('degrades to an empty context outside a browser', () => {
    const context = capturePageContext({ app: 'company' });
    expect(context.path).toBe('');
    expect(context.pageTitle).toBe('');
  });

  it('clamps oversize fields to the column limits', () => {
    stubBrowser();
    const context = capturePageContext({ app: 'pad', route: 'x'.repeat(500) });
    expect(context.route.length).toBe(120);
  });
});

describe('client error capture', () => {
  it('records uncaught errors for the next report', () => {
    const { listeners } = stubBrowser();
    installFeedbackErrorCapture();
    listeners.get('error')?.({
      message: 'Cannot read properties of undefined',
      filename: 'https://app.example/assets/studio.js',
      lineno: 42,
    } as never);

    const errors = capturedClientErrors();
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toBe('Cannot read properties of undefined');
    expect(errors[0]?.source).toBe('https://app.example/assets/studio.js:42');
  });

  it('keeps only the most recent five errors', () => {
    const { listeners } = stubBrowser();
    installFeedbackErrorCapture();
    for (let i = 0; i < 8; i += 1) {
      listeners.get('error')?.({ message: `boom ${i}` } as never);
    }
    const errors = capturedClientErrors();
    expect(errors).toHaveLength(5);
    expect(errors[0]?.message).toBe('boom 3');
    expect(errors[4]?.message).toBe('boom 7');
  });

  it('records unhandled rejections with their error name', () => {
    const { listeners } = stubBrowser();
    installFeedbackErrorCapture();
    listeners.get('unhandledrejection')?.({ reason: new TypeError('bad json') } as never);
    expect(capturedClientErrors()[0]?.message).toBe('TypeError: bad json');
  });

  it('is idempotent so remounting does not double-record', () => {
    const { listeners } = stubBrowser();
    const first = installFeedbackErrorCapture();
    installFeedbackErrorCapture();
    listeners.get('error')?.({ message: 'once' } as never);
    expect(capturedClientErrors()).toHaveLength(1);
    first();
  });
});

describe('installFeedbackErrorCapture holders', () => {
  it('keeps recording until the last holder disposes', () => {
    const { listeners } = stubBrowser();
    const first = installFeedbackErrorCapture();
    const second = installFeedbackErrorCapture();
    first();
    first();
    listeners.get('error')?.({ message: 'still on' } as never);
    expect(capturedClientErrors()).toHaveLength(1);
    second();
    expect(listeners.has('error')).toBe(false);
  });
});

describe('describePageContext', () => {
  it('renders a human-readable summary of what will be attached', () => {
    stubBrowser();
    const lines = describePageContext(
      capturePageContext({
        app: 'pad',
        route: 'workspace',
        extra: { itemId: 'two-sum', language: 'python', theme: 'dark', mode: 'learn' },
      }),
    );
    expect(lines[0]).toContain('Two Sum');
    expect(lines.some((line) => line.startsWith('Route: workspace'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Host: linearpad.example'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Window: 1440×900'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Device: macOS'))).toBe(true);
    expect(lines.some((line) => line === 'Item: two-sum')).toBe(true);
    expect(lines.some((line) => line === 'Language: python')).toBe(true);
    expect(lines.some((line) => line === 'App theme: dark')).toBe(true);
  });

  it('lists hub page when no focused item is attached', () => {
    stubBrowser();
    const lines = describePageContext(
      capturePageContext({
        app: 'pad',
        route: 'home',
        extra: { hubPage: 'dashboard' },
      }),
    );
    expect(lines.some((line) => line === 'Hub: dashboard')).toBe(true);
  });
});
