import { Router } from "express";
import crypto from "crypto";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  computeSosCommitment,
  verifySmsSosPacket,
  buildMerkleRoot,
} from "../config/crypto.js";
import {
  anchorIncidentOnChain,
  anchorMerkleBatchOnChain,
} from "../services/blockchain/registryClient.js";
import { getOsrmRoute } from "../services/planner/tripPlanner.js";
import { emitAuthorityEvent } from "../services/realtime/socketManager.js";

const router = Router();
const SEVERITY_MAP = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

async function createAndBroadcastIncident({
  userId,
  touristName,
  lat,
  lon,
  triggerType,
  severity,
  tripId = null,
  notes = "",
  evidenceCid = "NONE",
}) {
  const dtidRes = await query(
    `SELECT id, dtid_code FROM digital_tourist_ids WHERE user_id = $1 AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  const dtidRow = dtidRes.rows[0];
  const dtidCode = dtidRow?.dtid_code || "UNVERIFIED";

  // Nearest emergency unit via PostGIS
  const unitRes = await query(
    `SELECT id, unit_name, unit_type, ST_Y(location) AS lat, ST_X(location) AS lon,
            ST_Distance(location::geography, ST_SetSRID(ST_MakePoint($1,$2),4326)::geography) AS distance_m
     FROM emergency_units WHERE is_available = TRUE
     ORDER BY distance_m ASC LIMIT 1`,
    [lon, lat]
  );
  const nearestUnit = unitRes.rows[0] || null;
  const rescueRoute = nearestUnit
    ? await getOsrmRoute([
        [nearestUnit.lon, nearestUnit.lat],
        [lon, lat],
      ])
    : null;

  const incidentId = crypto.randomUUID();
  const timestampUnix = Math.floor(Date.now() / 1000);
  const incidentHash = computeSosCommitment({
    dtidCode,
    timestampUnix,
    lat,
    lon,
    severity,
    evidenceCid,
  });

  const chainRes = await anchorIncidentOnChain(
    incidentId,
    dtidCode,
    incidentHash,
    SEVERITY_MAP[severity] || 4
  );

  const snapshot = {
    tourist_name: touristName,
    dtid_code: dtidCode,
    timestamp_unix: timestampUnix,
    evidence_cid: evidenceCid,
    notes,
    rescue_route: rescueRoute,
  };

  const inserted = await query(
    `INSERT INTO incidents
     (id, user_id, dtid_id, trip_id, assigned_unit_id, trigger_type, severity, status, location, snapshot_json, incident_hash, chain_tx_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'OPEN',ST_SetSRID(ST_MakePoint($8,$9),4326),$10,$11,$12)
     RETURNING id, trigger_type, severity, status, incident_hash, chain_tx_hash, created_at`,
    [
      incidentId,
      userId,
      dtidRow?.id || null,
      tripId,
      nearestUnit?.id || null,
      triggerType,
      severity,
      lon,
      lat,
      JSON.stringify(snapshot),
      incidentHash,
      chainRes.txHash,
    ]
  );

  // Batch into Merkle tree every 64 unbatched incidents (or on-demand)
  const unbatched = await query(
    `SELECT id, incident_hash FROM incidents WHERE merkle_batch_id IS NULL ORDER BY created_at ASC LIMIT 64`
  );
  if (unbatched.rowCount >= 64) {
    const merkleRoot = buildMerkleRoot(unbatched.rows.map((r) => r.incident_hash));
    const batchCode = `MERKLE-${Date.now()}`;
    const batchChain = await anchorMerkleBatchOnChain(batchCode, merkleRoot, unbatched.rowCount);
    const batchRes = await query(
      `INSERT INTO merkle_batches (batch_code, merkle_root, leaf_count, chain_tx_hash)
       VALUES ($1,$2,$3,$4) RETURNING id`,
      [batchCode, merkleRoot, unbatched.rowCount, batchChain.txHash]
    );
    await query(`UPDATE incidents SET merkle_batch_id = $1 WHERE id = ANY($2::uuid[])`, [
      batchRes.rows[0].id,
      unbatched.rows.map((r) => r.id),
    ]);
  }

  const responseObj = {
    incident_id: inserted.rows[0].id,
    status: inserted.rows[0].status,
    severity: inserted.rows[0].severity,
    trigger_type: inserted.rows[0].trigger_type,
    dtid_code: dtidCode,
    lat,
    lon,
    incident_hash: inserted.rows[0].incident_hash,
    chain_tx_hash: inserted.rows[0].chain_tx_hash,
    blockchain_mock: chainRes.mock,
    nearest_unit: nearestUnit
      ? {
          id: nearestUnit.id,
          unit_name: nearestUnit.unit_name,
          unit_type: nearestUnit.unit_type,
          distance_meters: Math.round(nearestUnit.distance_m),
          eta_seconds: Math.round(rescueRoute?.duration_s || nearestUnit.distance_m / 8),
        }
      : null,
    rescue_route: rescueRoute,
    created_at: inserted.rows[0].created_at,
  };

  emitAuthorityEvent("incident:new", {
    tourist_name: touristName,
    ...responseObj,
  });

  return responseObj;
}

const sosSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  trigger_type: z.enum(["MANUAL_SOS", "VOICE_SOS", "AUTO_ANOMALY"]).default("MANUAL_SOS"),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("CRITICAL"),
  trip_id: z.string().uuid().optional(),
  notes: z.string().optional(),
});

router.post("/trigger", requireAuth, validateBody(sosSchema), async (req, res) => {
  try {
    const result = await createAndBroadcastIncident({
      userId: req.user.sub,
      touristName: req.user.name,
      lat: req.validated.lat,
      lon: req.validated.lon,
      triggerType: req.validated.trigger_type,
      severity: req.validated.severity,
      tripId: req.validated.trip_id || null,
      notes: req.validated.notes || "",
    });
    return res.status(201).json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Paper Section V.D: 85-byte HMAC-SHA256 SMS Gateway Ingestion
 * Example packet: SOS|DTID-2026-DEMO01|1766000000|25.57880,91.89330|CRIT|<hmac12>
 */
router.post("/sms-webhook", async (req, res) => {
  try {
    const packet = req.body.packet || "";
    const parts = String(packet).trim().split("|");
    if (parts.length !== 6) {
      return res.status(400).json({ error: "Invalid SMS SOS packet format" });
    }
    const dtidCode = parts[1];
    const dtidRes = await query(
      `SELECT d.user_id, d.device_hmac_key, u.full_name
       FROM digital_tourist_ids d JOIN users u ON u.id = d.user_id
       WHERE d.dtid_code = $1`,
      [dtidCode]
    );
    if (!dtidRes.rowCount) {
      return res.status(404).json({ error: "Unknown DTID in SMS packet" });
    }
    const { user_id, device_hmac_key, full_name } = dtidRes.rows[0];
    const check = verifySmsSosPacket(packet, device_hmac_key);
    if (!check.valid) {
      return res.status(403).json({ error: check.reason });
    }

    const result = await createAndBroadcastIncident({
      userId: user_id,
      touristName: full_name,
      lat: check.lat,
      lon: check.lon,
      triggerType: "SMS_FALLBACK",
      severity: "CRITICAL",
      notes: `Ingested via ${Buffer.byteLength(packet, "utf8")}-byte HMAC-SHA256 SMS packet`,
    });
    return res.status(201).json({ packet_bytes: Buffer.byteLength(packet, "utf8"), ...result });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
