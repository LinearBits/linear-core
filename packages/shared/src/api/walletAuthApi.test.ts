import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signInWithEthereum } from './walletAuthApi';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('wallet auth', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_SERVER_URL', 'https://api.example.test');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('uses the customer-facing product name in the SIWE statement', async () => {
    const address = '0x1234567890abcdef1234567890abcdef12345678';
    const providerRequest = vi.fn(async ({ method }: { method: string; params?: unknown[] }) => {
      if (method === 'eth_requestAccounts') return [address];
      if (method === 'eth_chainId') return '0x1';
      if (method === 'personal_sign') return '0xsigned';
      throw new Error(`Unexpected wallet method: ${method}`);
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ nonce: 'nonce-123', domain: 'learn.example.test', expires_in: 600 }),
      )
      .mockResolvedValueOnce(jsonResponse({ profile_id: 'profile-1', profile: {} }));
    vi.stubGlobal('ethereum', { request: providerRequest });
    vi.stubGlobal('fetch', fetchMock);

    await expect(signInWithEthereum()).resolves.toMatchObject({ ok: true, status: 200 });

    const signRequest = providerRequest.mock.calls.find(([request]) => request.method === 'personal_sign');
    const message = signRequest?.[0].params?.[0];
    expect(message).toContain('\n\nSign in to LinearBits.\n\n');
    expect(message).not.toContain('Sign in to Linear Bits.');
    expect(JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body))).toMatchObject({
      message,
      signature: '0xsigned',
    });
  });

  it('rejects malformed wallet nonce payloads and clamps out-of-range expires_in without throwing RangeError', async () => {
    const address = '0x1234567890abcdef1234567890abcdef12345678';
    const providerRequest = vi.fn(async ({ method }: { method: string }) => {
      if (method === 'eth_requestAccounts') return [address];
      if (method === 'eth_chainId') return '0x1';
      if (method === 'personal_sign') return '0xsigned';
      throw new Error(`Unexpected wallet method: ${method}`);
    });
    vi.stubGlobal('ethereum', { request: providerRequest });

    // Missing nonce/domain returns a clean failure without prompting personal_sign:
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({})));
    await expect(signInWithEthereum()).resolves.toMatchObject({
      ok: false,
      error: 'Malformed wallet nonce response',
    });
    expect(providerRequest).not.toHaveBeenCalledWith(
      expect.objectContaining({ method: 'personal_sign' }),
    );

    // Huge expires_in (1e20) clamps safely instead of throwing RangeError on expiry.toISOString():
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({ nonce: 'n-2', domain: 'learn.example.test', expires_in: 1e20 }),
        )
        .mockResolvedValueOnce(jsonResponse({ profile_id: 'p-1', profile: {} })),
    );
    await expect(signInWithEthereum()).resolves.toMatchObject({ ok: true, status: 200 });
  });
});
