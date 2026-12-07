// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// Reference ERC-5192 soulbound credential token for Linear Pad.
//
// This contract is documentation for the OPTIONAL Stage 4 mint. It is NOT
// deployed or compiled by this repo — deploying it is an operational step. The
// credential is fully valid and independently verifiable WITHOUT any token
// (see /verify/{slug} + the JWKS + the Merkle anchor). The token merely gives a
// holder an on-chain, non-transferable marker whose metadata points back at the
// canonical verification page.
//
// Non-transferability is the point: a proof of mastery that could be bought or
// sold would be worthless. EIP-5192 marks every token permanently `locked`.

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// @dev Minimal EIP-5192 interface.
interface IERC5192 {
    /// @notice Emitted when a token is minted and permanently locked.
    event Locked(uint256 tokenId);
    /// @notice Always true here — tokens never unlock.
    function locked(uint256 tokenId) external view returns (bool);
}

contract LinearPadCredential is ERC721, Ownable, IERC5192 {
    // tokenId => public verification slug (the /verify/{slug} identifier).
    mapping(uint256 => string) private _slug;
    // Base URL of the credential metadata endpoint, e.g.
    // https://linearbits.com/api/credentials/public/
    string public metadataBase;
    uint256 public nextId = 1;

    constructor(string memory name, string memory symbol, string memory base)
        ERC721(name, symbol)
        Ownable(msg.sender)
    {
        metadataBase = base;
    }

    /// @notice Mint a soulbound credential for `to`, bound to a verification slug.
    /// Restricted to the issuer (owner); the off-chain system authorizes mints
    /// only for the credential's SIWE-linked holder.
    function mint(address to, string calldata slug) external onlyOwner returns (uint256 id) {
        id = nextId++;
        _slug[id] = slug;
        _safeMint(to, id);
        emit Locked(id);
    }

    /// @notice tokenURI resolves to the metadata endpoint, so wallets and
    /// marketplaces render the credential and deep-link to /verify/{slug}.
    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return string.concat(metadataBase, _slug[id], "/metadata");
    }

    /// @inheritdoc IERC5192
    function locked(uint256 id) external view returns (bool) {
        _requireOwned(id);
        return true;
    }

    function supportsInterface(bytes4 interfaceId) public view override returns (bool) {
        return interfaceId == type(IERC5192).interfaceId || super.supportsInterface(interfaceId);
    }

    // --- Soulbound enforcement: allow mint (from == 0) and burn (to == 0),
    // --- but revert on any wallet-to-wallet transfer. ---
    function _update(address to, uint256 id, address auth) internal override returns (address) {
        address from = _ownerOf(id);
        if (from != address(0) && to != address(0)) {
            revert("LinearPadCredential: soulbound, non-transferable");
        }
        return super._update(to, id, auth);
    }
}
