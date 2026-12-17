import { Router } from "express";
import { query } from "../db/pool.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { decryptPII, computeSosCommitment } from "../config/crypto.js";
import { verifyIncidentOnChain } from "../services/blockchain/registryClient.js";
import { emitAuthorityEvent } from "../services/realtime/socketManager.js";

const router = Router();

router.get("/", requireAuth, requireRole("AUTHORITY", "ADMIN"), async (_req, res) => {
  const result = await query(
    `SELECT i.id, i.trigger_type, i.severity, i.status, i.incident_hash, i.chain_tx_hash,
            i.created_at, i.resolved_at, i.snapshot_json,
            ST_Y(i.location) AS lat, ST_X(i.location) AS lon,
            u.full_name AS tourist_name, u.phone AS tourist_phone,
            d.dtid_code, d.permit_type,
            eu.unit_name AS assigned_unit_name
     FROM incidents i
     JOIN users u ON u.id = i.user_id
     LEFT JOIN digital_tourist_ids d ON d.id = i.dtid_id
     LEFT JOIN emergency_units eu ON eu.id = i.assigned_unit_id
     ORDER BY i.created_at DESC LIMIT 50`
  );
  return res.json({ incidents: result.rows });
});

router.get("/:id", requireAuth, requireRole("AUTHORITY", "ADMIN"), async (req, res) => {
  const result = await query(
    `SELECT i.*, ST_Y(i.location) AS lat, ST_X(i.location) AS lon,
            u.full_name AS tourist_name, u.phone AS tourist_phone,
            d.dtid_code, d.permit_type, d.encrypted_emergency_contacts,
            eu.unit_name AS assigned_unit_name, eu.unit_type AS assigned_unit_type
     FROM incidents i
     JOIN users u ON u.id = i.user_id
     LEFT JOIN digital_tourist_ids d ON d.id = i.dtid_id
     LEFT JOIN emergency_units eu ON eu.id = i.assigned_unit_id
     WHERE i.id = $1`,
    [req.params.id]
  );
  if (!result.rowCount) return res.status(404).json({ error: "Incident not found" });

  const row = result.rows[0];
  let emergencyContacts = [];
  if (row.encrypted_emergency_contacts) {
    try {
      emergencyContacts = decryptPII(row.encrypted_emergency_contacts);
    } catch {
      emergencyContacts = [];
    }
  }
  delete row.encrypted_emergency_contacts;

  return res.json({ incident: row, emergency_contacts: emergencyContacts });
});

router.post("/:id/dispatch", requireAuth, requireRole("AUTHORITY", "ADMIN"), async (req, res) => {
  const updated = await query(
    `UPDATE incidents SET status = 'DISPATCHED' WHERE id = $1 RETURNING id, status`,
    [req.params.id]
  );
  if (!updated.rowCount) return res.status(404).json({ error: "Incident not found" });
  emitAuthorityEvent("incident:updated", updated.rows[0]);
  return res.json(updated.rows[0]);
});

router.post("/:id/resolve", requireAuth, requireRole("AUTHORITY", "ADMIN"), async (req, res) => {
  const updated = await query(
    `UPDATE incidents SET status = 'RESOLVED', resolved_at = NOW() WHERE id = $1 RETURNING id, status, resolved_at`,
    [req.params.id]
  );
  if (!updated.rowCount) return res.status(404).json({ error: "Incident not found" });
  emitAuthorityEvent("incident:updated", updated.rows[0]);
  return res.json(updated.rows[0]);
});

router.get("/:id/verify-chain", requireAuth, async (req, res) => {
  try {
    const result = await query(
      `SELECT i.id, i.severity, i.incident_hash, i.chain_tx_hash, i.snapshot_json,
              ST_Y(i.location) AS lat, ST_X(i.location) AS lon, d.dtid_code
       FROM incidents i
       LEFT JOIN digital_tourist_ids d ON d.id = i.dtid_id
       WHERE i.id = $1`,
      [req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Incident not found" });

    const row = result.rows[0];
    const recomputedHash = computeSosCommitment({
      dtidCode: row.dtid_code || "UNVERIFIED",
      timestampUnix: row.snapshot_json?.timestamp_unix || 0,
      lat: row.lat,
      lon: row.lon,
      severity: row.severity,
      evidenceCid: row.snapshot_json?.evidence_cid || "NONE",
    });

    const dbMatchesRecomputed = recomputedHash === row.incident_hash;
    const chainCheck = await verifyIncidentOnChain(row.id, row.incident_hash);

    return res.json({
      incident_id: row.id,
      stored_hash: row.incident_hash,
      recomputed_hash: recomputedHash,
      db_integrity_ok: dbMatchesRecomputed,
      on_chain_matches: chainCheck.matches,
      chain_tx_hash: row.chain_tx_hash,
      blockchain_mock: chainCheck.mock,
      tamper_evident_verified: dbMatchesRecomputed && chainCheck.matches,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
