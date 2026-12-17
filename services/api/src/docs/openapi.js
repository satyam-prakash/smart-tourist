export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Smart Tourist Safety & City Exploration API (SIH25002 + SIH25137)",
    version: "1.0.0",
    description:
      "Contract-first REST API for the Tourist React PWA, Authority Web Dashboard, AI Trip Planner, PostGIS Geo-Fencing, and Zero-PII Blockchain Registry.",
  },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths: {
    "/auth/register": { post: { summary: "Register Tourist or Authority user" } },
    "/auth/login": { post: { summary: "Login and obtain JWT token" } },
    "/dtid/issue": { post: { summary: "Issue zero-PII Blockchain Digital Tourist ID (DTID)" } },
    "/dtid/mine": { get: { summary: "Fetch active user's DTID & QR payload" } },
    "/dtid/verify": { post: { summary: "Verify DTID QR signature and on-chain status" } },
    "/cities/active": { get: { summary: "Get configured cities & bounding boxes" } },
    "/cities/configure": { post: { summary: "Switch active city via Nominatim lookup" } },
    "/trips/plan": { post: { summary: "Generate safety-aware Overpass + OSRM trip itinerary" } },
    "/trips/{tripId}": { get: { summary: "Get itinerary stops and GeoJSON route polyline" } },
    "/geofences": { get: { summary: "List active Safe/Caution/Restricted polygons" }, post: { summary: "Create geo-fence (Authority)" } },
    "/geofences/sync": { get: { summary: "Sync offline polygon bundle for PWA IndexedDB" } },
    "/telemetry/ping": { post: { summary: "Evaluate contextual risk R_t, geo-fence, and route deviation" } },
    "/sos/trigger": { post: { summary: "Trigger SOS incident, anchor hash on-chain, dispatch unit" } },
    "/sos/sms-webhook": { post: { summary: "Ingest 85-byte HMAC-SHA256 offline SMS SOS packet" } },
    "/incidents": { get: { summary: "List SOS incidents for Authority Dashboard" } },
    "/incidents/{id}/dispatch": { post: { summary: "Mark incident DISPATCHED" } },
    "/incidents/{id}/resolve": { post: { summary: "Mark incident RESOLVED" } },
    "/incidents/{id}/verify-chain": { get: { summary: "Verify incident hash against blockchain" } },
  },
};
