// Offline verifier for LinearBits proof-of-mastery credentials.
//
// Independently:
//   1. re-canonicalizes claims.evidence with RFC 8785 (JCS) and SHA-256s it,
//      confirming it equals claims.evidenceHashHex;
//   2. verifies the Ed25519 signature over the compact JWS using the JWK whose
//      kid matches the protected header;
//   3. optionally verifies the sorted-pair SHA-256 Merkle inclusion proof.

import { createHash, createPublicKey, verify as edVerify } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export function canonicalize(v) {
  if (v === null) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) throw new Error('non-integer number in evidence bundle');
    return String(v);
  }
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalize).join(',') + ']';
  if (typeof v === 'object') {
    const keys = Object.keys(v).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(v[k])).join(',') + '}';
  }
  throw new Error('unsupported type in evidence bundle: ' + typeof v);
}

export function b64urlToBuf(s) {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

export function ed25519PublicKeyFromRaw(raw) {
  const prefix = Buffer.from('302a300506032b6570032100', 'hex');
  return createPublicKey({ key: Buffer.concat([prefix, raw]), format: 'der', type: 'spki' });
}

export function sha256(...bufs) {
  const h = createHash('sha256');
  for (const b of bufs) h.update(b);
  return h.digest();
}

export function hashPair(a, b) {
  return Buffer.compare(a, b) > 0 ? sha256(b, a) : sha256(a, b);
}

export function credentialLeaf(credentialId, evidenceHashHex) {
  return sha256(
    Buffer.from('lb-cred-leaf/1\0', 'binary'),
    Buffer.from(credentialId, 'utf8'),
    Buffer.from([0]),
    Buffer.from(evidenceHashHex, 'hex'),
  );
}

export function verifyAnchor(payload, anchor) {
  const leaf = credentialLeaf(payload.credentialId, payload.evidenceHashHex);
  if (anchor.leafHex && leaf.toString('hex') !== anchor.leafHex) {
    throw new Error(`recomputed leaf ${leaf.toString('hex')} != anchor leaf ${anchor.leafHex}`);
  }
  let computed = leaf;
  for (const sibHex of anchor.proofHex ?? []) {
    computed = hashPair(computed, Buffer.from(sibHex, 'hex'));
  }
  if (computed.toString('hex') !== anchor.merkleRootHex) {
    throw new Error(`Merkle proof does not reach the anchored root (${anchor.status})`);
  }
  return { leafHex: leaf.toString('hex'), merkleRootHex: computed.toString('hex') };
}

export function verifyCredentialOffline({ jws, jwks, anchor = null }) {
  const parts = String(jws).split('.');
  if (parts.length !== 3) throw new Error('malformed compact JWS');

  const header = JSON.parse(b64urlToBuf(parts[0]).toString('utf8'));
  const payload = JSON.parse(b64urlToBuf(parts[1]).toString('utf8'));
  const signature = b64urlToBuf(parts[2]);

  if (header.alg !== 'EdDSA') throw new Error(`unexpected alg ${header.alg}`);

  const evidenceHashHex = createHash('sha256').update(canonicalize(payload.evidence)).digest('hex');
  if (evidenceHashHex !== payload.evidenceHashHex) {
    throw new Error(`evidence hash mismatch: recomputed ${evidenceHashHex} != claimed ${payload.evidenceHashHex}`);
  }

  const jwk = (jwks?.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error(`no JWK for kid ${header.kid}`);
  const pub = ed25519PublicKeyFromRaw(b64urlToBuf(jwk.x));
  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'ascii');
  if (!edVerify(null, signingInput, pub, signature)) {
    throw new Error('Ed25519 signature does not verify');
  }

  let anchorResult = null;
  if (anchor) {
    anchorResult = verifyAnchor(payload, anchor);
  }

  return { header, payload, evidenceHashHex, anchor: anchorResult };
}

function parseArg(argv, name, fallback) {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
}

async function loadFromArgs(argv) {
  const api = parseArg(argv, 'api');
  const slug = parseArg(argv, 'slug');
  const jwsFile = parseArg(argv, 'jws-file');
  const jwksFile = parseArg(argv, 'jwks-file');

  if (api && slug) {
    const cred = await (await fetch(`${api}/api/credentials/public/${slug}`)).json();
    const jwks = await (await fetch(`${api}/.well-known/linearbits-credential-jwks.json`)).json();
    return { jws: cred.jws, jwks, cred };
  }
  const credFile = parseArg(argv, 'cred-file');
  if (credFile && jwksFile) {
    const cred = JSON.parse(await readFile(credFile, 'utf8'));
    const jwks = JSON.parse(await readFile(jwksFile, 'utf8'));
    return { jws: cred.jws, jwks, cred };
  }
  if (jwsFile && jwksFile) {
    const jws = (await readFile(jwsFile, 'utf8')).trim();
    const jwks = JSON.parse(await readFile(jwksFile, 'utf8'));
    return { jws, jwks, cred: null };
  }
  throw new Error('provide --api and --slug, or --cred-file and --jwks-file, or --jws-file and --jwks-file');
}

export async function runCli(argv = process.argv.slice(2)) {
  const { jws, jwks, cred } = await loadFromArgs(argv);
  const { header, payload, evidenceHashHex } = verifyCredentialOffline({
    jws,
    jwks,
    anchor: cred?.anchor ?? null,
  });

  let anchorLine = '  anchor:    none';
  if (cred?.anchor) {
    const onChain =
      cred.anchor.status === 'confirmed' && cred.anchor.txHex
        ? ' (on-chain)'
        : ' (root not yet on-chain)';
    anchorLine = `  anchor:    proof OK, status ${cred.anchor.status}${onChain}`;
  }

  console.log('PASS — credential verified offline');
  console.log(`  subject:   ${payload.subject.kind} ${payload.subject.id} @ ${payload.subject.contentVersion}`);
  console.log(`  holder:    ${payload.holder.profileId}`);
  console.log(`  issuedAt:  ${payload.issuedAt}`);
  console.log(`  kid:       ${header.kid}`);
  console.log(`  evidence:  sha256 ${evidenceHashHex}`);
  console.log(anchorLine);
}
