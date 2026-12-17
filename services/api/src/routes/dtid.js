import { Router } from "express";
import crypto from "crypto";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { encryptPII, computeDtidCommitment } from "../config/crypto.js";
import {
  anchorIdentityOnChain,
  revokeIdentityOnChain,
  verifyIdentityOnChain,
} from "../services/blockchain/registryClient.js";

const router = Router();

const issueSchema = z.object({
  kyc_doc_type: z.enum(["PASSPORT", "AADHAAR", "DRIVING_LICENSE"]).default("PASSPORT"),
  kyc_doc_number: z.string().min(4),
  permit_type: z.enum(["NONE", "ILP", "PAP", "RAP"]).default("NONE"),
  trip_days: z.number().int().min(1).max(90).default(7),
  emergency_contacts: z
    .array(
      z.object({
        name: z.string(),
        relation: z.string(),
        phone: z.string(),
      })
    )
    .min(1),
});

router.post("/issue", requireAuth, validateBody(issueSchema), async (req, res) => {
  try {
    const { kyc_doc_type, kyc_doc_number, permit_type, trip_days, emergency_contacts } =
      req.validated;

    const dtidCode = `DTID-2026-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const validFrom = new Date();
    const validUntil = new Date(Date.now() + trip_days * 24 * 3600 * 1000);
    const validFromUnix = Math.floor(validFrom.getTime() / 1000);
    const validUntilUnix = Math.floor(validUntil.getTime() / 1000);

    const kycRef = `${kyc_doc_type}:${kyc_doc_number}`;
    const identityHash = computeDtidCommitment({
      dtidCode,
      kycRef,
      validFromUnix,
      validUntilUnix,
    });

    const encryptedKyc = encryptPII({
      docType: kyc_doc_type,
      docMasked: `****${kyc_doc_number.slice(-4)}`,
      holderName: req.user.name,
    });
    const encryptedContacts = encryptPII(emergency_contacts);
    const deviceHmacKey = crypto.randomBytes(16).toString("hex");

    const chainRes = await anchorIdentityOnChain(dtidCode, identityHash, validUntilUnix);

    const inserted = await query(
      `INSERT INTO digital_tourist_ids
       (user_id, dtid_code, encrypted_kyc_blob, encrypted_emergency_contacts, device_hmac_key, permit_type, identity_hash, chain_tx_hash, valid_from, valid_until)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id, dtid_code, permit_type, identity_hash, chain_tx_hash, valid_from, valid_until, status`,
      [
        req.user.sub,
        dtidCode,
        encryptedKyc,
        encryptedContacts,
        deviceHmacKey,
        permit_type,
        identityHash,
        chainRes.txHash,
        validFrom,
        validUntil,
      ]
    );

    const dtid = inserted.rows[0];
    return res.status(201).json({
      dtid,
      device_hmac_key: deviceHmacKey,
      qr_payload: JSON.stringify({
        dtid_code: dtid.dtid_code,
        identity_hash: dtid.identity_hash,
        permit_type: dtid.permit_type,
        valid_until: dtid.valid_until,
        tx_hash: dtid.chain_tx_hash,
      }),
      blockchain_mock: chainRes.mock,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/mine", requireAuth, async (req, res) => {
  const result = await query(
    `SELECT id, dtid_code, permit_type, identity_hash, chain_tx_hash, valid_from, valid_until, status, device_hmac_key
     FROM digital_tourist_ids WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [req.user.sub]
  );
  if (!result.rowCount) return res.status(404).json({ error: "No Digital Tourist ID issued yet" });
  const dtid = result.rows[0];
  return res.json({
    dtid,
    qr_payload: JSON.stringify({
      dtid_code: dtid.dtid_code,
      identity_hash: dtid.identity_hash,
      permit_type: dtid.permit_type,
      valid_until: dtid.valid_until,
      tx_hash: dtid.chain_tx_hash,
    }),
  });
});

router.post("/verify", async (req, res) => {
  try {
    const dtidCode = req.body.dtid_code;
    if (!dtidCode) return res.status(400).json({ error: "dtid_code is required" });

    const result = await query(
      `SELECT d.dtid_code, d.permit_type, d.identity_hash, d.chain_tx_hash, d.valid_from, d.valid_until, d.status, u.full_name
       FROM digital_tourist_ids d
       JOIN users u ON u.id = d.user_id
       WHERE d.dtid_code = $1`,
      [dtidCode]
    );
    if (!result.rowCount) {
      return res.status(404).json({ valid: false, error: "DTID not found" });
    }
    const row = result.rows[0];
    const notExpired = new Date(row.valid_until) > new Date();
    const chainCheck = await verifyIdentityOnChain(row.dtid_code, row.identity_hash);
    const valid =
      row.status === "ACTIVE" &&
      notExpired &&
      chainCheck.isValid &&
      !chainCheck.isRevoked &&
      (!req.body.identity_hash || req.body.identity_hash === row.identity_hash);

    return res.json({
      valid,
      dtid_code: row.dtid_code,
      holder_name: row.full_name,
      permit_type: row.permit_type,
      status: row.status,
      valid_until: row.valid_until,
      chain_tx_hash: row.chain_tx_hash,
      on_chain_verified: chainCheck.isValid,
      blockchain_mock: chainCheck.mock,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/:dtidCode/revoke", requireAuth, requireRole("AUTHORITY", "ADMIN"), async (req, res) => {
  try {
    const { dtidCode } = req.params;
    const updated = await query(
      `UPDATE digital_tourist_ids SET status = 'REVOKED' WHERE dtid_code = $1 RETURNING dtid_code, status`,
      [dtidCode]
    );
    if (!updated.rowCount) return res.status(404).json({ error: "DTID not found" });
    const chainRes = await revokeIdentityOnChain(dtidCode);
    return res.json({ ...updated.rows[0], revoke_tx_hash: chainRes.txHash });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
