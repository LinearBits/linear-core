import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  canonicalize,
  credentialLeaf,
  hashPair,
  verifyCredentialOffline,
} from '../src/verify.mjs';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

test('ships the ERC-5192 soulbound LinearPadCredential Solidity contract', () => {
  const solPath = join(rootDir, 'contracts', 'LinearPadCredential.sol');
  assert.ok(existsSync(solPath));
  const src = readFileSync(solPath, 'utf8');
  assert.match(src, /contract LinearPadCredential is ERC721, Ownable, IERC5192/);
  assert.match(src, /soulbound, non-transferable/);
});

test('canonicalize sorts object keys deterministically per RFC 8785', () => {
  assert.equal(canonicalize({ b: 2, a: [true, null, 'x', { z: 1, c: 0 }] }), '{"a":[true,null,"x",{"c":0,"z":1}],"b":2}');
  assert.throws(() => canonicalize({ score: 1.5 }), /non-integer/);
});

test('verifies a signed Ed25519 credential JWS and Merkle anchor offline and rejects tampering', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const spki = publicKey.export({ format: 'der', type: 'spki' });
  const rawPub = spki.subarray(spki.length - 32);
  const jwks = { keys: [{ kty: 'OKP', crv: 'Ed25519', kid: 'k-2026', x: b64url(rawPub) }] };

  const evidence = { solved: 12, course: 'algorithms' };
  const evidenceHashHex = createHash('sha256').update(canonicalize(evidence)).digest('hex');
  const header = { alg: 'EdDSA', kid: 'k-2026' };
  const payload = {
    credentialId: 'cred-1',
    evidence,
    evidenceHashHex,
    subject: { kind: 'course', id: 'algorithms', contentVersion: '1.0.0' },
    holder: { profileId: 'prof-1' },
    issuedAt: '2026-12-03T00:00:00Z',
  };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = sign(null, Buffer.from(signingInput, 'ascii'), privateKey);
  const jws = `${signingInput}.${b64url(sig)}`;

  const leaf = credentialLeaf(payload.credentialId, evidenceHashHex);
  const sibling = createHash('sha256').update('sibling-leaf').digest();
  const root = hashPair(leaf, sibling);

  const ok = verifyCredentialOffline({
    jws,
    jwks,
    anchor: {
      status: 'confirmed',
      leafHex: leaf.toString('hex'),
      proofHex: [sibling.toString('hex')],
      merkleRootHex: root.toString('hex'),
    },
  });
  assert.equal(ok.evidenceHashHex, evidenceHashHex);
  assert.equal(ok.anchor.merkleRootHex, root.toString('hex'));

  // Reject tampered signature
  const tamperedJws = `${signingInput}.${b64url(Buffer.alloc(64, 1))}`;
  assert.throws(() => verifyCredentialOffline({ jws: tamperedJws, jwks }), /signature does not verify/);

  // Reject wrong Merkle root
  assert.throws(
    () =>
      verifyCredentialOffline({
        jws,
        jwks,
        anchor: { status: 'pending', proofHex: [sibling.toString('hex')], merkleRootHex: '00'.repeat(32) },
      }),
    /Merkle proof/,
  );
});
