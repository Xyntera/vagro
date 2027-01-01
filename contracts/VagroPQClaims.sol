// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/* A CLAIM VERIFIED BY A POST-QUANTUM SIGNATURE, BESIDE THE ATTESTOR RATHER THAN INSTEAD OF IT.

   X Layer mainnet activated two verification precompiles on 23 Dec 2026 (chain 196, block 79,227,000):
   ML-DSA-65 (FIPS 204) at 0x786C617965720000000000000000000000000100 and SLH-DSA-SHA2-128s (FIPS 205)
   at 0x786c617965720000000000000000000000000101. This contract uses the first. It answers a 32-byte word:
   the last byte is 1 when the signature verifies and 0 when it does not.

   The precompile's input is the public key, then the signature, then the message, concatenated with no
   framing: publicKey(1952 B) || signature(3309 B) || digest(32 B).

   What this contract does NOT claim: that the player's account is post-quantum. The account still signs
   transactions with ECDSA, as every X Layer account does today. What is post-quantum is the AUTHORISATION
   to claim - the player holds an ML-DSA-65 secret key, and this contract will not record a claim without a
   signature only that key could produce.

   The existing attestor flow in VagroBadges is untouched: a player with no post-quantum key claims exactly
   as before. This is a second door, not a replacement for the first. */
contract VagroPQClaims {
    /* the chain's ML-DSA-65 verifier, as published in okx/xlayer-reth v0.0.8.2 */
    address internal constant ML_DSA_65 = 0x786C617965720000000000000000000000000100;
    uint256 internal constant PK_BYTES = 1952;
    uint256 internal constant SIG_BYTES = 3309;

    mapping(address => mapping(uint256 => bool)) private _claimed;
    /* one post-quantum key, one address: a key that has claimed is bound to the address that claimed with it */
    mapping(bytes32 => address) public keyOwner;
    uint256 public claimCount;

    event PQClaim(address indexed claimant, uint256 indexed badgeId, bytes32 indexed publicKeyHash, bytes32 digest);

    /* the message the post-quantum key signs. It names the chain, this contract, the claimant, the badge and the
       key itself, so a signature for one of them cannot be replayed as a signature for another. */
    function digest(address claimant, uint256 badgeId, bytes32 publicKeyHash) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), claimant, badgeId, publicKeyHash));
    }

    function hasClaimed(address who, uint256 badgeId) external view returns (bool) {
        return _claimed[who][badgeId];
    }

    function claim(bytes calldata publicKey, bytes calldata signature, uint256 badgeId) external returns (bytes32 used) {
        require(publicKey.length == PK_BYTES, "public key is 1952 bytes");
        require(signature.length == SIG_BYTES, "signature is 3309 bytes");
        require(!_claimed[msg.sender][badgeId], "already claimed");
        bytes32 pkHash = keccak256(publicKey);
        address bound = keyOwner[pkHash];
        require(bound == address(0) || bound == msg.sender, "that key belongs to another address");

        used = digest(msg.sender, badgeId, pkHash);
        (bool ok, bytes memory ret) = ML_DSA_65.staticcall(abi.encodePacked(publicKey, signature, used));
        require(ok, "the verifier reverted");
        require(ret.length == 32 && abi.decode(ret, (uint256)) == 1, "the post-quantum signature does not verify");

        if (bound == address(0)) keyOwner[pkHash] = msg.sender;
        _claimed[msg.sender][badgeId] = true;
        claimCount += 1;
        emit PQClaim(msg.sender, badgeId, pkHash, used);
    }
}
