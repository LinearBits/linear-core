# @linearbits/credentials-contracts

Reference ERC-5192 soulbound credential contract (`contracts/LinearPadCredential.sol`) and zero-dependency offline verifier (`src/verify.mjs`, `bin/verify-credential.mjs`) for LinearBits proof-of-mastery credentials.

## Offline verification

A LinearBits credential is an Ed25519-signed compact JWS whose RFC 8785 (JCS) evidence bundle is SHA-256 hashed and optionally Merkle-anchored. Verification requires zero third-party packages and trusts nothing except the credential bytes and published JWKS:

```bash
npx verify-linearbits-credential --api https://linearbits.com --slug <slug>
npx verify-linearbits-credential --jws-file cred.jws --jwks-file jwks.json
npx verify-linearbits-credential --cred-file cred.json --jwks-file jwks.json
```

Or programmatically:

```js
import { verifyCredentialOffline } from '@linearbits/credentials-contracts';

const result = verifyCredentialOffline({ jws, jwks, anchor });
```

## On-chain soulbound contract (optional)

`contracts/LinearPadCredential.sol` is an EIP-5192 non-transferable ERC-721 referencing `OpenZeppelin` contracts. Compile and deploy with Foundry or Hardhat when enabling Stage 4 on-chain credential markers.

## License

MIT — Copyright (c) 2026 Ahmed Abdelmaaboud and LinearBits Contributors.
