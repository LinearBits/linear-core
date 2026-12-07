import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomId } from './randomId';

const realCrypto = globalThis.crypto;

function withCrypto(value: unknown) {
  Object.defineProperty(globalThis, 'crypto', { value, configurable: true, writable: true });
}

describe('randomId', () => {
  afterEach(() => {
    withCrypto(realCrypto);
    vi.restoreAllMocks();
  });

  it('uses randomUUID when it is available', () => {
    withCrypto({ randomUUID: () => 'uuid-value' });
    expect(randomId()).toBe('uuid-value');
  });

  it('applies the prefix on the randomUUID branch', () => {
    // `isLocalId` recognises its own ids by prefix, so the prefix cannot be
    // attached on only one of the branches.
    withCrypto({ randomUUID: () => 'uuid-value' });
    expect(randomId('local-')).toBe('local-uuid-value');
  });

  it('falls back to getRandomValues outside a secure context', () => {
    withCrypto({
      getRandomValues: (bytes: Uint8Array) => {
        bytes.fill(0xab);
        return bytes;
      },
    });
    expect(randomId('take-')).toBe(`take-${'ab'.repeat(16)}`);
  });

  it('still returns an id when crypto is absent entirely', () => {
    withCrypto(undefined);
    const id = randomId('r-');
    expect(id.startsWith('r-')).toBe(true);
    expect(id.length).toBeGreaterThan(4);
  });

  it('pads random suffix even when Math.random returns 0', () => {
    withCrypto(undefined);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const id = randomId('p-');
    expect(id).toMatch(/^p-[a-z0-9]+-00000000$/);
  });

  it('survives a crypto object that throws on randomUUID', () => {
    withCrypto({
      get randomUUID() {
        throw new Error('blocked');
      },
    });
    expect(randomId('x-').startsWith('x-')).toBe(true);
  });
});
