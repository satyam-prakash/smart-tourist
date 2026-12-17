import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { generateSafetyAwareTrip } from "../services/planner/tripPlanner.js";
import { env } from "../config/env.js";

const router = Router();

const planSchema = z.object({
  city_name: z.string().min(2).default(env.defaultCity),
  start_date: z.string(),
  end_date: z.string(),
  budget_tier: z.enum(["LOW", "MEDIUM", "HIGH"]).default("MEDIUM"),
  interests: z.array(z.string()).default(["attraction", "park"]),
  avoid_caution_after_dark: z.boolean().default(true),
});

router.post("/plan", requireAuth, validateBody(planSchema), async (req, res) => {
  try {
    const { city_name, start_date, end_date, budget_tier, interests, avoid_caution_after_dark } =
      req.validated;

    const { cityConfig, dailyPlans, aiSummary } = await generateSafetyAwareTrip({
      cityName: city_name,
      startDate: start_date,
      endDate: end_date,
      interests,
      avoidCautionAfterDark: avoid_caution_after_dark,
    });

    const tripRes = await query(
      `INSERT INTO trips (user_id, city_name, start_date, end_date, budget_tier, preferences)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [
        req.user.sub,
        cityConfig.city_name,
        start_date,
        end_date,
        budget_tier,
        JSON.stringify({ interests, avoid_caution_after_dark, aiSummary }),
      ]
    );
    const trip = tripRes.rows[0];

    for (const day of dailyPlans) {
      for (const item of day.items) {
        await query(
          `INSERT INTO itinerary_items (trip_id, day_number, order_index, poi_name, category, location, safety_tier, notes)
           VALUES ($1,$2,$3,$4,$5,ST_SetSRID(ST_MakePoint($6,$7),4326),$8,$9)`,
          [
            trip.id,
            day.day_number,
            item.order_index,
            item.poi_name,
            item.category,
            item.lon,
            item.lat,
            item.safety_tier,
            item.notes,
          ]
        );
      }

      if (day.route.coordinates.length >= 2) {
        const wkt = `LINESTRING(${day.route.coordinates.map(([lon, lat]) => `${lon} ${lat}`).join(", ")})`;
        await query(
          `INSERT INTO trip_routes (trip_id, day_number, route_geom, distance_m, duration_s)
           VALUES ($1,$2,ST_GeomFromText($3,4326),$4,$5)`,
          [trip.id, day.day_number, wkt, day.route.distance_m, day.route.duration_s]
        );
      }
    }

    return res.status(201).json({
      trip,
      city: cityConfig,
      ai_summary: aiSummary,
      days: dailyPlans,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/mine", requireAuth, async (req, res) => {
  const trips = await query(
    `SELECT * FROM trips WHERE user_id = $1 ORDER BY created_at DESC LIMIT 5`,
    [req.user.sub]
  );
  return res.json({ trips: trips.rows });
});

router.get("/:tripId", requireAuth, async (req, res) => {
  const { tripId } = req.params;
  const tripRes = await query(`SELECT * FROM trips WHERE id = $1`, [tripId]);
  if (!tripRes.rowCount) return res.status(404).json({ error: "Trip not found" });

  const itemsRes = await query(
    `SELECT id, day_number, order_index, poi_name, category,
            ST_Y(location) AS lat, ST_X(location) AS lon, safety_tier, notes
     FROM itinerary_items WHERE trip_id = $1 ORDER BY day_number, order_index`,
    [tripId]
  );
  const routesRes = await query(
    `SELECT day_number, ST_AsGeoJSON(route_geom)::json AS route_geojson, distance_m, duration_s
     FROM trip_routes WHERE trip_id = $1 ORDER BY day_number`,
    [tripId]
  );

  return res.json({
    trip: tripRes.rows[0],
    items: itemsRes.rows,
    routes: routesRes.rows,
  });
});

export default router;
