import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { env } from "../config/env.js";

const router = Router();

const createFenceSchema = z.object({
  city_name: z.string().min(2).default(env.defaultCity),
  name: z.string().min(2),
  zone_type: z.enum(["SAFE", "CAUTION", "RESTRICTED"]),
  coordinates: z.array(z.tuple([z.number(), z.number()])).min(4), // [[lon, lat], ...] closed ring
  description: z.string().optional(),
});

const RISK_MAP = { SAFE: 0.0, CAUTION: 0.5, RESTRICTED: 1.0 };

router.get("/", async (req, res) => {
  const city = req.query.city;
  const rows = city
    ? await query(
        `SELECT id, city_name, name, zone_type, risk_weight, description, is_active,
                ST_AsGeoJSON(boundary)::json AS geojson
         FROM geo_fences WHERE LOWER(city_name) = LOWER($1) AND is_active = TRUE`,
        [city]
      )
    : await query(
        `SELECT id, city_name, name, zone_type, risk_weight, description, is_active,
                ST_AsGeoJSON(boundary)::json AS geojson
         FROM geo_fences WHERE is_active = TRUE`
      );
  return res.json({ geo_fences: rows.rows });
});

router.get("/sync", async (req, res) => {
  const city = req.query.city || env.defaultCity;
  const rows = await query(
    `SELECT id, name, zone_type, risk_weight, ST_AsGeoJSON(boundary)::json AS geojson
     FROM geo_fences WHERE LOWER(city_name) = LOWER($1) AND is_active = TRUE`,
    [city]
  );
  return res.json({
    city_name: city,
    cell_size_deg: 0.1,
    synced_at: new Date().toISOString(),
    polygons: rows.rows,
  });
});

router.post(
  "/",
  requireAuth,
  requireRole("AUTHORITY", "ADMIN"),
  validateBody(createFenceSchema),
  async (req, res) => {
    try {
      const { city_name, name, zone_type, coordinates, description } = req.validated;
      const ring = [...coordinates];
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) {
        ring.push(first);
      }
      const wkt = `POLYGON((${ring.map(([lon, lat]) => `${lon} ${lat}`).join(", ")}))`;
      const result = await query(
        `INSERT INTO geo_fences (city_name, name, zone_type, risk_weight, boundary, description)
         VALUES ($1,$2,$3,$4,ST_GeomFromText($5, 4326),$6)
         RETURNING id, city_name, name, zone_type, risk_weight, description, ST_AsGeoJSON(boundary)::json AS geojson`,
        [city_name, name, zone_type, RISK_MAP[zone_type], wkt, description || null]
      );
      return res.status(201).json({ geo_fence: result.rows[0] });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
);

router.delete("/:id", requireAuth, requireRole("AUTHORITY", "ADMIN"), async (req, res) => {
  await query(`UPDATE geo_fences SET is_active = FALSE WHERE id = $1`, [req.params.id]);
  return res.json({ deleted: true });
});

export default router;
