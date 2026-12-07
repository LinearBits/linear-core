import {
  platformAuthRequest,
  platformFetchStatus,
  requireDocument,
  type FetchResult,
} from './client';
import { EMPTY_RESPONSE_ERROR_MESSAGE } from './request';

/** Owner-facing credential (mirrors internal/credential Credential). */
export type Credential = {
  id: string;
  profileId: string;
  subjectKind: 'problem' | 'track' | 'interview' | 'certification';
  subjectId: string;
  contentVersion: string;
  status: 'issued' | 'revoked';
  publicSlug: string;
  verifyPath: string;
  signingKeyId: string;
  attestedBy?: string;
  issuedAt: string;
  revokedAt?: string;
};

/** Unauthenticated /verify/{slug} payload (mirrors PublicCredential). */
export type PublicCredential = {
  status: 'issued' | 'revoked';
  subjectKind: 'problem' | 'track' | 'interview' | 'certification';
  subjectId: string;
  contentVersion: string;
  issuedAt: string;
  revokedAt?: string;
  signingKeyId: string;
  evidenceHashHex: string;
  jws: string;
  holder: { displayName?: string; username?: string };
  evidence: Record<string, unknown>;
  anchor?: CredentialAnchor;
};

/** Merkle inclusion proof of a credential against a (optionally on-chain) root. */
export type CredentialAnchor = {
  status: 'pending' | 'submitted' | 'confirmed' | 'failed';
  chainId: number;
  merkleRootHex: string;
  txHashHex?: string;
  leafIndex: number;
  leafHex: string;
  proofHex: string[];
};

/** Issue a proof-of-mastery credential for a mastered problem. */
export function issueProblemCredential(input: {
  subjectId: string;
  contentVersion?: string;
}): Promise<FetchResult<Credential>> {
  return platformAuthRequest<Credential>('/api/credentials', {
    method: 'POST',
    body: JSON.stringify({ subjectKind: 'problem', ...input }),
  });
}

/** Issue a course/track clear credential when every required item is complete. */
export function issueTrackCredential(input: {
  subjectId: string;
  contentVersion?: string;
}): Promise<FetchResult<Credential>> {
  return platformAuthRequest<Credential>('/api/credentials', {
    method: 'POST',
    body: JSON.stringify({ subjectKind: 'track', ...input }),
  });
}

/** Claim a Learn certification award when server-owned evidence meets the rules. */
export function claimCertification(id: string): Promise<FetchResult<Credential>> {
  return platformAuthRequest<Credential>(`/api/certifications/${encodeURIComponent(id)}/claim`, {
    method: 'POST',
  });
}

const certificationEvidenceFields = [
  'problems_solved',
  'courses_completed',
  'day_streak',
  'daily_challenges',
  'review_reps',
] as const;

export type CertificationEvidence = Record<(typeof certificationEvidenceFields)[number], number>;

export async function fetchCertificationStanding(): Promise<FetchResult<CertificationEvidence>> {
  const result = requireDocument(
    await platformFetchStatus<CertificationEvidence>('/api/certifications/standing', { cache: 'no-store' }),
    certificationEvidenceFields,
  );
  if (!result.ok) return result;
  if (!certificationEvidenceFields.every((key) => Number.isSafeInteger(result.data[key]) && result.data[key] >= 0)) {
    return { ok: false, status: result.status, error: EMPTY_RESPONSE_ERROR_MESSAGE };
  }
  return result;
}

/**
 * List the signed-in learner's credentials, newest first. Returns the full
 * FetchResult so callers can tell "you hold nothing yet" apart from "we could
 * not check" — collapsing both to an empty list offered a second Claim button
 * for awards the learner already holds.
 */
export async function listCredentials(): Promise<FetchResult<Credential[]>> {
  const res = requireDocument(
    await platformFetchStatus<{ credentials: Credential[] }>('/api/credentials'),
    ['credentials'],
  );
  if (!res.ok) return res;
  if (!Array.isArray(res.data.credentials)) {
    return { ok: false, status: res.status, error: EMPTY_RESPONSE_ERROR_MESSAGE };
  }
  return { ok: true, status: res.status, data: res.data.credentials };
}

/** Revoke an issued credential; its public verify page then reports it revoked. */
export function revokeCredential(
  id: string,
  reason = '',
): Promise<FetchResult<{ status: string }>> {
  return platformAuthRequest<{ status: string }>(
    `/api/credentials/${encodeURIComponent(id)}/revoke`,
    { method: 'POST', body: JSON.stringify({ reason }) },
  );
}

/** Issue a new public link; every link shared before stops resolving. */
export function rotateCredentialSlug(id: string): Promise<FetchResult<Credential>> {
  return platformAuthRequest<Credential>(`/api/credentials/${encodeURIComponent(id)}/rotate-slug`, {
    method: 'POST',
  });
}

/**
 * Public verification fetch — used by the /verify/{slug} page. Returns the full
 * FetchResult so the page can tell a definitive 404 ("not found") apart from a
 * transport failure or 5xx ("could not check") — collapsing both to null told
 * recruiters a valid credential was fake during an outage.
 */
export function fetchPublicCredential(slug: string): Promise<FetchResult<PublicCredential>> {
  return platformFetchStatus<PublicCredential>(
    `/api/credentials/public/${encodeURIComponent(slug)}`,
  );
}
