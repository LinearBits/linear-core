import { platformAuthRequest, type FetchResult } from './client';
import type { Profile } from './types';

/**
 * Sign-In with Ethereum (EIP-4361) over the raw EIP-1193 provider. Deliberately
 * dependency-free — no viem/wagmi — so the wallet path adds nothing to the main
 * bundle for the 99% who never connect a wallet. Verification is entirely
 * server-side (EIP-191 personal_sign recovery); no key material leaves the wallet.
 */

type Eip1193Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
};

function injectedProvider(): Eip1193Provider | null {
  const eth = (globalThis as { ethereum?: Eip1193Provider }).ethereum;
  return eth && typeof eth.request === 'function' ? eth : null;
}

/** True when a browser wallet is present to sign with. */
export function walletAvailable(): boolean {
  return injectedProvider() !== null;
}

type NonceResponse = { nonce: string; domain: string; expires_in: number };
type WalletSession = {
  profile_id: string;
  profile: Profile;
  /** Present only when this verification is what created the account. */
  account_created?: boolean;
};

function buildSiweMessage(input: {
  domain: string;
  address: string;
  uri: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
  expirationTime: string;
}): string {
  return [
    `${input.domain} wants you to sign in with your Ethereum account:`,
    input.address,
    '',
    'Sign in to LinearBits.',
    '',
    `URI: ${input.uri}`,
    'Version: 1',
    `Chain ID: ${input.chainId}`,
    `Nonce: ${input.nonce}`,
    `Issued At: ${input.issuedAt}`,
    `Expiration Time: ${input.expirationTime}`,
  ].join('\n');
}

async function chainIdDecimal(provider: Eip1193Provider): Promise<number> {
  try {
    const hex = (await provider.request({ method: 'eth_chainId' })) as string;
    const n = Number.parseInt(hex, 16);
    return Number.isFinite(n) && n > 0 ? n : 1;
  } catch {
    return 1;
  }
}

/**
 * Runs the full SIWE handshake: request a nonce, prompt the wallet to sign an
 * EIP-4361 message, and submit it for verification. Resolves to the established
 * session, or a typed failure the caller can surface.
 */
export async function signInWithEthereum(): Promise<
  FetchResult<WalletSession> | { ok: false; status: 0; error: string }
> {
  const provider = injectedProvider();
  if (!provider) {
    return { ok: false, status: 0, error: 'No Ethereum wallet detected' };
  }

  let address: string;
  try {
    const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
    const first = accounts?.[0];
    if (!first) return { ok: false, status: 0, error: 'No wallet account authorized' };
    address = first;
  } catch {
    return { ok: false, status: 0, error: 'Wallet connection was rejected' };
  }

  const nonceRes = await platformAuthRequest<NonceResponse>('/api/auth/wallet/nonce', {
    method: 'POST',
    body: '{}',
  });
  if (!nonceRes.ok) return nonceRes;

  const rawDomain = typeof nonceRes.data?.domain === 'string' ? nonceRes.data.domain.trim() : '';
  const rawNonce = typeof nonceRes.data?.nonce === 'string' ? nonceRes.data.nonce.trim() : '';
  if (!rawDomain || !rawNonce) {
    return { ok: false, status: nonceRes.status, error: 'Malformed wallet nonce response' };
  }
  const rawExpires = nonceRes.data?.expires_in;
  const expiresSec =
    typeof rawExpires === 'number' && Number.isFinite(rawExpires) && rawExpires > 0 && rawExpires <= 86_400
      ? rawExpires
      : 600;

  const now = new Date();
  const expiry = new Date(now.getTime() + expiresSec * 1000);
  const message = buildSiweMessage({
    domain: rawDomain,
    address,
    uri: globalThis.location?.origin ?? `https://${rawDomain}`,
    chainId: await chainIdDecimal(provider),
    nonce: rawNonce,
    issuedAt: now.toISOString(),
    expirationTime: expiry.toISOString(),
  });

  let signature: string;
  try {
    signature = (await provider.request({
      method: 'personal_sign',
      params: [message, address],
    })) as string;
  } catch {
    return { ok: false, status: 0, error: 'Signature was rejected' };
  }

  return platformAuthRequest<WalletSession>('/api/auth/wallet/verify', {
    method: 'POST',
    body: JSON.stringify({ message, signature }),
  });
}
