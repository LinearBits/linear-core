/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  adminAppUrl,
  animationsAppUrl,
  apiServerHttpBase,
  companyAppUrl,
  gamesAppUrl,
  knownAppOrigins,
  linearJobAppUrl,
  memoryAppUrl,
  publicAppUrl,
} from './config';

describe('animationsAppUrl', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('opens the Animation Hub on the current Learn origin', () => {
    vi.stubGlobal('location', { origin: 'https://learn-dev.linearbits.com' });
    expect(animationsAppUrl()).toBe('https://learn-dev.linearbits.com/learn/animation-hub');
    expect(animationsAppUrl('/gallery')).toBe(
      'https://learn-dev.linearbits.com/learn/animation-hub/gallery',
    );
  });
});

describe('apiServerHttpBase', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('uses configured VITE_API_SERVER_URL when set', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.example.test');
    expect(apiServerHttpBase()).toBe('https://api.example.test');
  });

  it('uses the serving origin when configured with slash', () => {
    vi.stubEnv('VITE_API_SERVER_URL', '/');
    vi.stubGlobal('location', new URL('http://127.0.0.1:14431/learn'));
    expect(apiServerHttpBase()).toBe('http://127.0.0.1:14431');
  });

  it('honors the API override on unrelated hosts named learning-hub', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.example.test');
    vi.stubGlobal('location', {
      hostname: 'learning-hub.example.test',
      protocol: 'https:',
      origin: 'https://learning-hub.example.test',
    });
    expect(apiServerHttpBase()).toBe('https://api.example.test');
  });

  it('keeps an alternate hostname of the reference hub on its own API proxy', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://linearbits.com');
    const origin = 'https://learning-hub-production-3554.up.railway.app';
    vi.stubGlobal('location', new URL(origin));
    expect(apiServerHttpBase()).toBe(origin);
  });

  it('keeps Learn on the same origin when the public API hostname is unusable', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.linearbits.com');
    vi.stubGlobal('location', {
      hostname: 'linearbits.com',
      protocol: 'https:',
      origin: 'https://linearbits.com',
    });
    expect(apiServerHttpBase()).toBe('https://linearbits.com');
  });

  it('rewrites a baked dead API host to the local pad port on loopback', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.linearbits.com');
    vi.stubGlobal('location', {
      hostname: 'localhost',
      protocol: 'http:',
      origin: 'http://localhost:4321',
    });
    expect(apiServerHttpBase()).toBe('http://localhost:8070');
  });

  it('rewrites a baked dead API host to Learn apex off the hub', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.linearbits.com');
    vi.stubGlobal('location', {
      hostname: 'games.linearbits.com',
      protocol: 'https:',
      origin: 'https://games.linearbits.com',
    });
    expect(apiServerHttpBase()).toBe('https://linearbits.com');
  });

  it('keeps the development hub on its own origin when the build baked learn-dev', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://learn-dev.linearbits.com');
    vi.stubGlobal('location', {
      hostname: 'linear-pad-learning-hub-development.up.railway.app',
      protocol: 'https:',
      origin: 'https://linear-pad-learning-hub-development.up.railway.app',
    });
    expect(apiServerHttpBase()).toBe('https://linear-pad-learning-hub-development.up.railway.app');
  });

  it('keeps configured loopback API URLs on the page host', () => {
    vi.stubEnv('VITE_API_SERVER_URL', 'http://localhost:8070');
    vi.stubGlobal('location', { hostname: '127.0.0.1', protocol: 'http:' });
    expect(apiServerHttpBase()).toBe('http://127.0.0.1:8070');
  });

  it('defaults to this origin on Learn hosts that reverse-proxy pad', () => {
    vi.stubEnv('VITE_API_SERVER_URL', '');
    vi.stubGlobal('location', {
      hostname: 'linearbits.com',
      protocol: 'https:',
      origin: 'https://linearbits.com',
    });
    expect(apiServerHttpBase()).toBe('https://linearbits.com');
  });

  it('defaults to the Learn apex on sibling product subdomains', () => {
    vi.stubEnv('VITE_API_SERVER_URL', '');
    vi.stubGlobal('location', {
      hostname: 'games.linearbits.com',
      protocol: 'https:',
      origin: 'https://games.linearbits.com',
    });
    expect(apiServerHttpBase()).toBe('https://linearbits.com');
  });

  it('keeps localhost :8070 for local dev', () => {
    vi.stubEnv('VITE_API_SERVER_URL', '');
    vi.stubGlobal('location', { hostname: 'localhost', protocol: 'http:' });
    expect(apiServerHttpBase()).toBe('http://localhost:8070');
  });

  // productionServer.mjs on :4455 serves a PROD bundle. Loopback hosts always
  // resolve to :8070 (even in PROD) so the pad API ALLOWED_ORIGINS must list
  // the preview origin — otherwise lesson bodies 403 → offline snapshot.
  it('keeps :8070 for loopback productionServer preview hosts', () => {
    vi.stubEnv('VITE_API_SERVER_URL', '');
    vi.stubGlobal('location', {
      hostname: '127.0.0.1',
      protocol: 'http:',
      origin: 'http://127.0.0.1:4455',
    });
    expect(apiServerHttpBase()).toBe('http://127.0.0.1:8070');
  });
});

describe('one deployment for every product', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('ignores the old per-app VITE_* URLs and stays on this origin', () => {
    vi.stubEnv('VITE_MEMORY_URL', 'https://linear-pad-memory-production.up.railway.app');
    vi.stubEnv('VITE_GAMES_URL', 'https://arcade.example.com');
    vi.stubEnv('VITE_COMPANY_URL', 'https://company.example.com');
    vi.stubEnv('VITE_ADMIN_URL', 'https://admin.example.com');
    vi.stubEnv('VITE_LINEAR_JOB_URL', 'https://jobs.example.com');
    vi.stubGlobal('location', {
      hostname: 'linearbits.com',
      protocol: 'https:',
      origin: 'https://linearbits.com',
    });
    expect(memoryAppUrl('/erp/palaces')).toBe('https://linearbits.com/erp/palaces');
    expect(gamesAppUrl('/erp/games')).toBe('https://linearbits.com/erp/games');
    expect(companyAppUrl('/erp/company')).toBe('https://linearbits.com/erp/company');
    expect(adminAppUrl('/admin')).toBe('https://linearbits.com/admin');
    expect(linearJobAppUrl('/jobs')).toBe('https://linearbits.com/jobs');
    expect(knownAppOrigins()).toEqual(['https://linearbits.com']);
  });

  it('keeps development pages on the development origin', () => {
    for (const host of [
      'learn-dev.linearbits.com',
      'linear-pad-learning-hub-development.up.railway.app',
    ]) {
      vi.stubGlobal('location', { hostname: host, protocol: 'https:', origin: `https://${host}` });
      for (const url of [
        memoryAppUrl(),
        companyAppUrl(),
        adminAppUrl(),
        gamesAppUrl(),
        linearJobAppUrl(),
      ]) {
        expect(url).toBe(`https://${host}`);
      }
    }
  });

  it('uses the local fallback when no browser hostname is available', () => {
    vi.stubEnv('VITE_PUBLIC_APP_URL', '');
    vi.stubGlobal('location', { assign: vi.fn() });
    expect(publicAppUrl()).toBe('http://localhost:4321');
  });

  it('keeps a development build on development origins even on a company subdomain', async () => {
    vi.stubEnv('VITE_PUBLIC_APP_URL', '');
    vi.stubEnv('VITE_API_SERVER_URL', '');
    vi.stubEnv('VITE_DEPLOY_ENVIRONMENT', 'development');
    vi.stubGlobal('location', {
      hostname: 'company-dev.linearbits.com',
      protocol: 'https:',
      origin: 'https://company-dev.linearbits.com',
    });
    vi.resetModules();
    const developmentConfig = await import('./config');
    expect(developmentConfig.apiServerHttpBase()).toBe('https://company-dev.linearbits.com');
    expect(developmentConfig.publicAppUrl()).toBe('https://learn-dev.linearbits.com');
    vi.resetModules();
  });
});
