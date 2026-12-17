import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import {
  SpatialGridIndex,
  applyZoneHysteresis,
} from "../services/spatial/gridIndex.js";
import {
  computeKinematicAnomaly,
  evaluateContextualRisk,
  fetchWeatherRiskFactor,
} from "../services/risk/riskEngine.js";
import { emitAuthorityEvent, emitTouristEvent } from "../services/realtime/socketManager.js";

const router = Router();
const gridIndex = new SpatialGridIndex();
let lastGridRefreshMs = 0;

async function ensureGridFresh() {
  if (Date.now() - lastGridRefreshMs < 30_000) return;
  const rows = await query(
    `SELECT id, name, zone_type, risk_weight, ST_AsGeoJSON(boundary)::json AS geojson
     FROM geo_fences WHERE is_active = TRUE`
  );
  gridIndex.build(rows.rows);
  lastGridRefreshMs = Date.now();
}

const pingSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  speed_mps: z.number().min(0).default(0),
  heading_deg: z.number().min(0).max(360).default(0),
  battery_pct: z.number().int().min(0).max(100).optional(),
  trip_id: z.string().uuid().optional(),
  signal_loss_factor: z.number().min(0).max(1).default(0),
  local_hour: z.number().int().min(0).max(23).optional(),
});

router.post("/ping", requireAuth, validateBody(pingSchema), async (req, res) => {
  try {
    const {
      lat,
      lon,
      speed_mps,
      heading_deg,
      battery_pct,
      trip_id,
      signal_loss_factor,
      local_hour,
    } = req.validated;

    await ensureGridFresh();
    const rawZone = gridIndex.lookup(lat, lon);
    const activeZone = applyZoneHysteresis(req.user.sub, rawZone);

    // Compute route deviation in meters via PostGIS if an active trip exists
    let routeDeviationM = 0;
    if (trip_id) {
      const devRes = await query(
        `SELECT MIN(ST_Distance(route_geom::geography, ST_SetSRID(ST_MakePoint($1,$2),4326)::geography)) AS dev_m
         FROM trip_routes WHERE trip_id = $3`,
        [lon, lat, trip_id]
      );
      routeDeviationM = Number(devRes.rows[0]?.dev_m || 0);
    }

    const { aKin, flags } = computeKinematicAnomaly(req.user.sub, {
      speedMps: speed_mps,
      headingDeg: heading_deg,
    });
    const weather = await fetchWeatherRiskFactor(lat, lon);

    const riskResult = evaluateContextualRisk({
      zoneWeight: activeZone ? activeZone.risk_weight : 0.0,
      zoneName: activeZone ? activeZone.name : "Unzoned Area",
      routeDeviationMeters: routeDeviationM,
      aKin,
      kinematicFlags: flags,
      signalLossFactor: signal_loss_factor,
      weatherPenalty: weather.penalty,
      localHour: local_hour ?? new Date().getHours(),
    });

    await query(
      `INSERT INTO telemetry_logs
       (user_id, trip_id, location, speed_mps, heading_deg, battery_pct, risk_r, safety_score, escalation_tier, risk_reasons, anomaly_flag)
       VALUES ($1,$2,ST_SetSRID(ST_MakePoint($3,$4),4326),$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        req.user.sub,
        trip_id || null,
        lon,
        lat,
        speed_mps,
        heading_deg,
        battery_pct ?? null,
        riskResult.risk_r,
        riskResult.safety_score,
        riskResult.escalation_tier,
        JSON.stringify(riskResult.reasons),
        riskResult.risk_r >= 0.4,
      ]
    );

    const payload = {
      ...riskResult,
      active_zone: activeZone
        ? { id: activeZone.id, name: activeZone.name, zone_type: activeZone.zone_type }
        : { name: "Unzoned Area", zone_type: "SAFE" },
      route_deviation_m: Math.round(routeDeviationM),
      weather_condition: weather.condition,
      anomaly_flag: riskResult.risk_r >= 0.4,
      lat,
      lon,
    };

    if (riskResult.risk_r >= 0.4) {
      emitTouristEvent(req.user.sub, "safety:alert", payload);
      emitAuthorityEvent("tourist:risk", {
        user_id: req.user.sub,
        tourist_name: req.user.name,
        ...payload,
      });
    }

    return res.json(payload);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/heatmap", async (_req, res) => {
  const result = await query(
    `SELECT ST_Y(location) AS lat, ST_X(location) AS lon, risk_r, escalation_tier, recorded_at
     FROM telemetry_logs
     WHERE recorded_at > NOW() - INTERVAL '2 hours'
     ORDER BY recorded_at DESC LIMIT 300`
  );
  return res.json({ points: result.rows });
});

export default router;
