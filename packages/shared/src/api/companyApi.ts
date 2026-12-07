import { platformFetch, platformFetchStatus, type FetchResult } from './client';

/** Public marketing/company surface served by the shared Go backend. */

export interface CompanyServiceSummary {
  id: string;
  name: string;
  tagline: string;
  status: 'live' | 'free' | 'soon';
}

export interface CompanyOverview {
  name: string;
  tagline: string;
  mission: string;
  services: CompanyServiceSummary[];
}

export interface ContactInput {
  name: string;
  email: string;
  message: string;
  /** Optional routing hint, e.g. "partnership", "support", "press". */
  topic?: string;
}

export interface ContactResult {
  ok: boolean;
  id?: string;
}

/** GET /api/company/overview — mission + services (public read). */
export async function fetchCompanyOverview(): Promise<CompanyOverview | null> {
  return platformFetch<CompanyOverview>('/api/company/overview');
}

/** POST /api/company/contact — lead / contact capture (public, rate-limited). */
export async function submitCompanyContact(
  input: ContactInput,
): Promise<FetchResult<ContactResult>> {
  return platformFetchStatus<ContactResult>('/api/company/contact', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
