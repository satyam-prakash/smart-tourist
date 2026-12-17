// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title TouristSafetyRegistry
 * @notice Zero-PII integrity registry for Digital Tourist IDs (DTID),
 *         SOS incident hashes, and 64-leaf Merkle audit batches.
 */
contract TouristSafetyRegistry is AccessControl {
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");
    bytes32 public constant RESPONDER_ROLE = keccak256("RESPONDER_ROLE");

    struct IdentityRecord {
        bytes32 identityHash; // C_DTID = SHA-256(DID || H(KYC) || t_start || t_end || salt)
        uint64 validUntil;
        uint64 anchoredAt;
        bool isRevoked;
        bool exists;
    }

    struct IncidentRecord {
        bytes32 dtidHash;
        bytes32 payloadHash; // C_SOS = SHA-256(DID || t_inc || geoCell || sev || CID_ev)
        uint8 severity;      // 1=LOW, 2=MEDIUM, 3=HIGH, 4=CRITICAL
        uint8 status;        // 0=OPEN, 1=ACKNOWLEDGED, 2=DISPATCHED, 3=RESOLVED
        uint64 updatedAt;
        bool exists;
    }

    struct MerkleBatch {
        bytes32 merkleRoot;
        uint32 leafCount;
        uint64 anchoredAt;
        bool exists;
    }

    mapping(bytes32 => IdentityRecord) private identities;
    mapping(bytes32 => IncidentRecord) private incidents;
    mapping(bytes32 => MerkleBatch) private merkleBatches;

    event IdentityAnchored(bytes32 indexed dtidHash, bytes32 identityHash, uint64 validUntil, uint64 anchoredAt);
    event IdentityRevoked(bytes32 indexed dtidHash, uint64 revokedAt);
    event IncidentAnchored(bytes32 indexed incidentIdHash, bytes32 indexed dtidHash, bytes32 payloadHash, uint8 severity, uint8 status);
    event IncidentUpdated(bytes32 indexed incidentIdHash, bytes32 newPayloadHash, uint8 newStatus, uint64 updatedAt);
    event MerkleBatchAnchored(bytes32 indexed batchIdHash, bytes32 merkleRoot, uint32 leafCount, uint64 anchoredAt);

    constructor(address admin) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ISSUER_ROLE, admin);
        _grantRole(RESPONDER_ROLE, admin);
    }

    function anchorIdentity(
        bytes32 dtidHash,
        bytes32 identityHash,
        uint64 validUntil
    ) external onlyRole(ISSUER_ROLE) {
        require(dtidHash != bytes32(0) && identityHash != bytes32(0), "Invalid hash");
        require(validUntil > block.timestamp, "Expiry must be in future");

        identities[dtidHash] = IdentityRecord({
            identityHash: identityHash,
            validUntil: validUntil,
            anchoredAt: uint64(block.timestamp),
            isRevoked: false,
            exists: true
        });

        emit IdentityAnchored(dtidHash, identityHash, validUntil, uint64(block.timestamp));
    }

    function revokeIdentity(bytes32 dtidHash) external onlyRole(ISSUER_ROLE) {
        require(identities[dtidHash].exists, "DTID not found");
        require(!identities[dtidHash].isRevoked, "Already revoked");

        identities[dtidHash].isRevoked = true;
        emit IdentityRevoked(dtidHash, uint64(block.timestamp));
    }

    function verifyIdentity(
        bytes32 dtidHash,
        bytes32 identityHash
    ) external view returns (bool isValid, uint64 validUntil, bool isRevoked) {
        IdentityRecord memory rec = identities[dtidHash];
        if (!rec.exists) {
            return (false, 0, false);
        }
        bool notExpired = rec.validUntil >= block.timestamp;
        bool matches = (rec.identityHash == identityHash) && !rec.isRevoked && notExpired;
        return (matches, rec.validUntil, rec.isRevoked);
    }

    function anchorIncident(
        bytes32 incidentIdHash,
        bytes32 dtidHash,
        bytes32 payloadHash,
        uint8 severity
    ) external onlyRole(RESPONDER_ROLE) {
        require(incidentIdHash != bytes32(0) && payloadHash != bytes32(0), "Invalid hash");
        require(!incidents[incidentIdHash].exists, "Incident already anchored");

        incidents[incidentIdHash] = IncidentRecord({
            dtidHash: dtidHash,
            payloadHash: payloadHash,
            severity: severity,
            status: 0,
            updatedAt: uint64(block.timestamp),
            exists: true
        });

        emit IncidentAnchored(incidentIdHash, dtidHash, payloadHash, severity, 0);
    }

    function updateIncidentStatus(
        bytes32 incidentIdHash,
        bytes32 newPayloadHash,
        uint8 newStatus
    ) external onlyRole(RESPONDER_ROLE) {
        require(incidents[incidentIdHash].exists, "Incident not found");
        require(newStatus <= 3, "Invalid status");

        incidents[incidentIdHash].payloadHash = newPayloadHash;
        incidents[incidentIdHash].status = newStatus;
        incidents[incidentIdHash].updatedAt = uint64(block.timestamp);

        emit IncidentUpdated(incidentIdHash, newPayloadHash, newStatus, uint64(block.timestamp));
    }

    function verifyIncident(
        bytes32 incidentIdHash,
        bytes32 payloadHash
    ) external view returns (bool matches, uint8 status, uint64 updatedAt) {
        IncidentRecord memory rec = incidents[incidentIdHash];
        if (!rec.exists) {
            return (false, 0, 0);
        }
        return (rec.payloadHash == payloadHash, rec.status, rec.updatedAt);
    }

    function anchorMerkleBatch(
        bytes32 batchIdHash,
        bytes32 merkleRoot,
        uint32 leafCount
    ) external onlyRole(RESPONDER_ROLE) {
        require(batchIdHash != bytes32(0) && merkleRoot != bytes32(0), "Invalid batch");
        require(leafCount > 0, "Empty batch");

        merkleBatches[batchIdHash] = MerkleBatch({
            merkleRoot: merkleRoot,
            leafCount: leafCount,
            anchoredAt: uint64(block.timestamp),
            exists: true
        });

        emit MerkleBatchAnchored(batchIdHash, merkleRoot, leafCount, uint64(block.timestamp));
    }

    function getMerkleBatch(bytes32 batchIdHash) external view returns (bytes32 merkleRoot, uint32 leafCount, uint64 anchoredAt) {
        MerkleBatch memory batch = merkleBatches[batchIdHash];
        require(batch.exists, "Batch not found");
        return (batch.merkleRoot, batch.leafCount, batch.anchoredAt);
    }
}
