import crypto from "crypto";
import { env } from "./env.js";

const KEY = Buffer.from(env.aesKeyHex.slice(0, 64), "hex");

/**
 * AES-256-GCM off-chain PII encryption (DPDP Act 2023 compliance).
 */
export function encryptPII(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const plaintext = JSON.stringify(obj);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptPII(blob) {
  const [ivHex, tagHex, dataHex] = String(blob).split(":");
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8"));
}

export function sha256Hex(input) {
  return "0x" + crypto.createHash("sha256").update(input).digest("hex");
}

/**
 * Paper Eq. (2): C_DTID = SHA-256(DID || H(KYC) || t_start || t_end || salt)
 */
export function computeDtidCommitment({ dtidCode, kycRef, validFromUnix, validUntilUnix }) {
  const kycDigest = crypto.createHash("sha256").update(String(kycRef)).digest("hex");
  return sha256Hex(`${dtidCode}|${kycDigest}|${validFromUnix}|${validUntilUnix}|${env.dtidSalt}`);
}

/**
 * Paper Eq. (3): C_SOS = SHA-256(DID || t_inc || geoCell || sev || CID_ev)
 */
export function computeSosCommitment({ dtidCode, timestampUnix, lat, lon, severity, evidenceCid = "NONE" }) {
  const geoCell = `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
  return sha256Hex(`${dtidCode}|${timestampUnix}|${geoCell}|${severity}|${evidenceCid}`);
}

/**
 * Builds a Merkle root from hex leaf hashes (64-leaf batch support).
 */
export function buildMerkleRoot(leafHashes) {
  if (!leafHashes.length) return sha256Hex("EMPTY_BATCH");
  let level = leafHashes.map((h) => Buffer.from(h.replace(/^0x/, ""), "hex"));
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      const hash = crypto.createHash("sha256").update(Buffer.concat([left, right])).digest();
      next.push(hash);
    }
    level = next;
  }
  return "0x" + level[0].toString("hex");
}

/**
 * Compact <= 85-byte SMS SOS payload:
 * Format: SOS|<DTID>|<EPOCH>|<LAT>,<LON>|<RISK>|<HMAC12>
 */
export function signSmsSosPacket({ dtidCode, epoch, lat, lon, riskCode, deviceHmacKey }) {
  const body = `SOS|${dtidCode}|${epoch}|${Number(lat).toFixed(5)},${Number(lon).toFixed(5)}|${riskCode}`;
  const hmac12 = crypto
    .createHmac("sha256", deviceHmacKey)
    .update(body)
    .digest("hex")
    .slice(0, 12);
  return `${body}|${hmac12}`;
}

export function verifySmsSosPacket(packet, deviceHmacKey) {
  const parts = String(packet).trim().split("|");
  if (parts.length !== 6 || parts[0] !== "SOS") {
    return { valid: false, reason: "Malformed SOS SMS packet" };
  }
  const [prefix, dtidCode, epochStr, coords, riskCode, tag] = parts;
  const body = `${prefix}|${dtidCode}|${epochStr}|${coords}|${riskCode}`;
  const expected = crypto
    .createHmac("sha256", deviceHmacKey)
    .update(body)
    .digest("hex")
    .slice(0, 12);
  if (tag !== expected) {
    return { valid: false, reason: "HMAC verification failed" };
  }
  const [latStr, lonStr] = coords.split(",");
  return {
    valid: true,
    dtidCode,
    epoch: Number(epochStr),
    lat: Number(latStr),
    lon: Number(lonStr),
    riskCode,
  };
}
