const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("TouristSafetyRegistry", function () {
  it("anchors, verifies, and revokes a Digital Tourist ID without storing PII", async function () {
    const [admin] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("TouristSafetyRegistry");
    const registry = await Registry.deploy(admin.address);

    const dtidHash = ethers.keccak256(ethers.toUtf8Bytes("DTID-2026-0001"));
    const identityHash = ethers.keccak256(ethers.toUtf8Bytes("C_DTID_PAYLOAD"));
    const validUntil = Math.floor(Date.now() / 1000) + 86400;

    await registry.anchorIdentity(dtidHash, identityHash, validUntil);

    const [isValid, , isRevoked] = await registry.verifyIdentity(dtidHash, identityHash);
    expect(isValid).to.equal(true);
    expect(isRevoked).to.equal(false);

    await registry.revokeIdentity(dtidHash);
    const [afterRevoke, , revokedFlag] = await registry.verifyIdentity(dtidHash, identityHash);
    expect(afterRevoke).to.equal(false);
    expect(revokedFlag).to.equal(true);
  });

  it("anchors and verifies SOS incidents and Merkle batches", async function () {
    const [admin] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("TouristSafetyRegistry");
    const registry = await Registry.deploy(admin.address);

    const incidentIdHash = ethers.keccak256(ethers.toUtf8Bytes("inc-001"));
    const dtidHash = ethers.keccak256(ethers.toUtf8Bytes("DTID-2026-0001"));
    const payloadHash = ethers.keccak256(ethers.toUtf8Bytes("C_SOS_PAYLOAD"));

    await registry.anchorIncident(incidentIdHash, dtidHash, payloadHash, 4);
    const [matches, status] = await registry.verifyIncident(incidentIdHash, payloadHash);
    expect(matches).to.equal(true);
    expect(status).to.equal(0);

    const batchIdHash = ethers.keccak256(ethers.toUtf8Bytes("batch-001"));
    const merkleRoot = ethers.keccak256(ethers.toUtf8Bytes("merkle-root-64"));
    await registry.anchorMerkleBatch(batchIdHash, merkleRoot, 64);
    const [storedRoot, leafCount] = await registry.getMerkleBatch(batchIdHash);
    expect(storedRoot).to.equal(merkleRoot);
    expect(leafCount).to.equal(64);
  });
});
