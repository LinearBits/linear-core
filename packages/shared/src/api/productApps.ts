/**
 * Registry of the user-facing products that link to each other from shell
 * chrome. They all ship in the one LinearBits deployment, so each entry is a
 * route on this origin. Admin stays out: it is role-gated and reached from the
 * auth menu.
 */
import { gamesAppUrl, linearJobAppUrl, memoryAppUrl, publicAppUrl } from './config';

export type ProductAppId = 'pad' | 'jobs' | 'games' | 'memory';

export interface ProductApp {
  readonly id: ProductAppId;
  readonly label: string;
  readonly blurb: string;
  /** Landing route inside that app. */
  readonly homePath: string;
  readonly url: (path?: string) => string;
}

function joinPath(base: string, path: string): string {
  const normalized = base.replace(/\/+$/, '');
  if (!path || path === '/') return normalized;
  return `${normalized}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Root paths stay bare so app home URLs have no trailing slash. */
function rootAware(build: (path?: string) => string): (path?: string) => string {
  return (path = '') => build(path === '/' ? '' : path);
}

export const PRODUCT_APPS: readonly ProductApp[] = [
  {
    id: 'pad',
    label: 'LinearBits',
    blurb: 'Lessons, code studio, interview prep',
    homePath: '/',
    url: (path = '') => joinPath(publicAppUrl(), path),
  },
  {
    id: 'jobs',
    label: 'Jobs',
    blurb: 'Job board, hub, resumes',
    homePath: '/jobs',
    url: rootAware(linearJobAppUrl),
  },
  {
    id: 'games',
    label: 'Games',
    blurb: 'Arcade rooms and Planning Poker',
    homePath: '/erp/games',
    url: rootAware(gamesAppUrl),
  },
  {
    id: 'memory',
    label: 'Memory Palaces',
    blurb: 'Walkable memory palaces',
    homePath: '/erp/palaces',
    url: rootAware(memoryAppUrl),
  },
];

export function productApp(id: ProductAppId): ProductApp {
  const found = PRODUCT_APPS.find((app) => app.id === id);
  if (!found) throw new Error(`Unknown product app: ${id}`);
  return found;
}

/** Home URL for a sibling app, honouring its landing route. */
export function productAppHomeUrl(id: ProductAppId): string {
  const app = productApp(id);
  return app.url(app.homePath);
}

/** Sibling apps to offer from `current`, in registry order. */
export function otherProductApps(current: ProductAppId): readonly ProductApp[] {
  return PRODUCT_APPS.filter((app) => app.id !== current);
}
