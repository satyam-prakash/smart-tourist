import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool.js";
import { validateBody } from "../middleware/validate.js";
import { resolveCityViaNominatim } from "../services/planner/tripPlanner.js";

const router = Router();

router.get("/active", async (_req, res) => {
  const result = await query(`SELECT * FROM city_configs ORDER BY updated_at DESC`);
  return res.json({ cities: result.rows, active: result.rows.find((c) => c.is_active) || result.rows[0] });
});

router.post(
  "/configure",
  validateBody(z.object({ city_name: z.string().min(2) })),
  async (req, res) => {
    try {
      const { city_name } = req.validated;
      const resolved = await resolveCityViaNominatim(city_name);
      await query(`UPDATE city_configs SET is_active = FALSE`);
      const saved = await query(
        `INSERT INTO city_configs (city_name, center_lat, center_lon, bbox_south, bbox_west, bbox_north, bbox_east, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE)
         ON CONFLICT (city_name) DO UPDATE SET
           center_lat = EXCLUDED.center_lat,
           center_lon = EXCLUDED.center_lon,
           bbox_south = EXCLUDED.bbox_south,
           bbox_west = EXCLUDED.bbox_west,
           bbox_north = EXCLUDED.bbox_north,
           bbox_east = EXCLUDED.bbox_east,
           is_active = TRUE,
           updated_at = NOW()
         RETURNING *`,
        [
          resolved.city_name,
          resolved.center_lat,
          resolved.center_lon,
          resolved.bbox_south,
          resolved.bbox_west,
          resolved.bbox_north,
          resolved.bbox_east,
        ]
      );
      return res.json({ city: saved.rows[0] });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }
);

export default router;
