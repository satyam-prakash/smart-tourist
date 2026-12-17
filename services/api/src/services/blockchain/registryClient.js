import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { ethers } from "ethers";
import { env } from "../../config/env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const deploymentFile = path.join(__dirname, "contract-deployment.json");

let contractInstance = null;

function getContract() {
  if (env.mockBlockchain) return null;
  if (contractInstance) return contractInstance;
  if (!fs.existsSync(deploymentFile)) {
    console.warn("contract-deployment.json missing; falling back to MOCK blockchain mode.");
    return null;
  }
  const { address, abi } = JSON.parse(fs.readFileSync(deploymentFile, "utf8"));
  const provider = new ethers.JsonRpcProvider(env.rpcUrl);
  const wallet = new ethers.Wallet(env.signerPrivateKey, provider);
  contractInstance = new ethers.Contract(address, abi, wallet);
  return contractInstance;
}

const toBytes32 = (strOrHex) => {
  if (String(strOrHex).startsWith("0x") && String(strOrHex).length === 66) return strOrHex;
  return ethers.keccak256(ethers.toUtf8Bytes(String(strOrHex)));
};

export async function anchorIdentityOnChain(dtidCode, identityHash, validUntilUnix) {
  const contract = getContract();
  if (!contract) {
    return {
      mock: true,
      txHash: "0xmock_dtid_" + ethers.keccak256(ethers.toUtf8Bytes(dtidCode)).slice(2, 18),
    };
  }
  const tx = await contract.anchorIdentity(toBytes32(dtidCode), identityHash, validUntilUnix);
  const receipt = await tx.wait();
  return { mock: false, txHash: receipt.hash };
}

export async function revokeIdentityOnChain(dtidCode) {
  const contract = getContract();
  if (!contract) {
    return { mock: true, txHash: "0xmock_revoke_" + Date.now().toString(16) };
  }
  const tx = await contract.revokeIdentity(toBytes32(dtidCode));
  const receipt = await tx.wait();
  return { mock: false, txHash: receipt.hash };
}

export async function verifyIdentityOnChain(dtidCode, identityHash) {
  const contract = getContract();
  if (!contract) {
    return { mock: true, isValid: true, isRevoked: false };
  }
  const [isValid, validUntil, isRevoked] = await contract.verifyIdentity(
    toBytes32(dtidCode),
    identityHash
  );
  return { mock: false, isValid, validUntil: Number(validUntil), isRevoked };
}

export async function anchorIncidentOnChain(incidentId, dtidCode, payloadHash, severityInt) {
  const contract = getContract();
  if (!contract) {
    return {
      mock: true,
      txHash: "0xmock_sos_" + ethers.keccak256(ethers.toUtf8Bytes(incidentId)).slice(2, 18),
    };
  }
  const tx = await contract.anchorIncident(
    toBytes32(incidentId),
    toBytes32(dtidCode),
    payloadHash,
    severityInt
  );
  const receipt = await tx.wait();
  return { mock: false, txHash: receipt.hash };
}

export async function verifyIncidentOnChain(incidentId, payloadHash) {
  const contract = getContract();
  if (!contract) {
    return { mock: true, matches: true, status: 0 };
  }
  const [matches, status, updatedAt] = await contract.verifyIncident(
    toBytes32(incidentId),
    payloadHash
  );
  return { mock: false, matches, status: Number(status), updatedAt: Number(updatedAt) };
}

export async function anchorMerkleBatchOnChain(batchCode, merkleRoot, leafCount) {
  const contract = getContract();
  if (!contract) {
    return { mock: true, txHash: "0xmock_merkle_" + Date.now().toString(16) };
  }
  const tx = await contract.anchorMerkleBatch(toBytes32(batchCode), merkleRoot, leafCount);
  const receipt = await tx.wait();
  return { mock: false, txHash: receipt.hash };
}
