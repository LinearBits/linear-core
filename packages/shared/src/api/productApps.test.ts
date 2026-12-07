/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_APPS, otherProductApps, productAppHomeUrl } from './productApps';

describe('product app registry', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_PUBLIC_APP_URL', 'https://learn.example.com');
    vi.stubEnv('VITE_GAMES_URL', 'https://games.example.com');
    vi.stubEnv('VITE_MEMORY_URL', 'https://memory.example.com');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('keeps every product on this one deployment, ignoring old per-app URLs', () => {
    const origin = location.origin;
    expect(productAppHomeUrl('pad')).toBe('https://learn.example.com');
    expect(productAppHomeUrl('jobs')).toBe(`${origin}/jobs`);
    expect(productAppHomeUrl('games')).toBe(`${origin}/erp/games`);
    expect(productAppHomeUrl('memory')).toBe(`${origin}/erp/palaces`);
  });

  it('omits the current app from the switcher list', () => {
    expect(otherProductApps('jobs').map((app) => app.id)).toEqual(['pad', 'games', 'memory']);
    expect(otherProductApps('pad').map((app) => app.id)).toEqual(['jobs', 'games', 'memory']);
    expect(otherProductApps('games').map((app) => app.id)).toEqual(['pad', 'jobs', 'memory']);
    expect(otherProductApps('memory').map((app) => app.id)).toEqual(['pad', 'jobs', 'games']);
  });

  it('supports deep links on the same origin', () => {
    const jobs = PRODUCT_APPS.find((app) => app.id === 'jobs');
    expect(jobs?.url('/jobs/hub')).toBe(`${location.origin}/jobs/hub`);
  });
});
