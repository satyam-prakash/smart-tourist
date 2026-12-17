/**
 * Synthetic Spatial & Trajectory Evaluator (Paper Section VI)
 * Runs locally without needing DB: verifies 0.1-degree grid lookup speedup and
 * evaluates Cases A, B, C, and D across the contextual logistic risk formula R_t.
 */
import { SpatialGridIndex } from "../services/api/src/services/spatial/gridIndex.js";
import { evaluateContextualRisk } from "../services/api/src/services/risk/riskEngine.js";
import { signSmsSosPacket, computeDtidCommitment, buildMerkleRoot, sha256Hex } from "../services/api/src/config/crypto.js";

// 1. Benchmark 1,200 8-vertex polygons across a 2.0 x 1.5 degree grid
const polygons = [];
for (let i = 0; i < 1200; i++) {
  const baseLat = 25.0 + (i % 40) * 0.037;
  const baseLon = 91.0 + Math.floor(i / 40) * 0.065;
  const r = 0.012;
  const ring = [];
  for (let v = 0; v < 8; v++) {
    const angle = (v / 8) * Math.PI * 2;
    ring.push([baseLon + r * Math.cos(angle), baseLat + r * Math.sin(angle)]);
  }
  ring.push(ring[0]);
  const tier = i % 10 === 0 ? "RESTRICTED" : i % 10 <= 2 ? "CAUTION" : "SAFE";
  polygons.push({
    id: `poly-${i}`,
    name: `Zone-${i}`,
    zone_type: tier,
    risk_weight: tier === "RESTRICTED" ? 1.0 : tier === "CAUTION" ? 0.5 : 0.0,
    geojson: { type: "Polygon", coordinates: [ring] },
  });
}

const grid = new SpatialGridIndex();
grid.build(polygons);

const t0 = performance.now();
let hits = 0;
for (let q = 0; q < 10000; q++) {
  const lat = 25.0 + ((q * 73) % 1500) / 1000;
  const lon = 91.0 + ((q * 137) % 2000) / 1000;
  if (grid.lookup(lat, lon)) hits++;
}
const elapsedUs = ((performance.now() - t0) * 1000) / 10000;
console.log(`Grid-Indexed Lookup (1,200 polygons, 10k queries): ${elapsedUs.toFixed(2)} us/query (${hits} hits)`);

// 2. Simulate Paper Cases A, B, C, D
const cases = [
  { name: "Case A (Normal Safe Daytime Walk)", zoneWeight: 0.0, routeDeviationMeters: 20, aKin: 0.0, signalLossFactor: 0.0, localHour: 11 },
  { name: "Case B (Evening Caution Detour 0.95km)", zoneWeight: 0.5, routeDeviationMeters: 950, aKin: 0.15, signalLossFactor: 0.0, localHour: 21 },
  { name: "Case C (Restricted Zone Breach)", zoneWeight: 1.0, routeDeviationMeters: 600, aKin: 0.45, signalLossFactor: 0.2, localHour: 22 },
  { name: "Case D (Hill Pass Signal Drop + Stillness)", zoneWeight: 0.5, routeDeviationMeters: 1100, aKin: 0.8, signalLossFactor: 1.0, localHour: 21 },
];

console.log("\nTrajectory Risk Evaluation:");
for (const c of cases) {
  const res = evaluateContextualRisk(c);
  console.log(`- ${c.name}: R_t=${res.risk_r}, Score=${res.safety_score}, Tier=${res.escalation_tier}`);
}

// 3. Verify <= 85-byte SMS SOS Packet & Merkle Root
const sms = signSmsSosPacket({
  dtidCode: "DTID-2026-DEMO01",
  epoch: 1766000000,
  lat: 25.5788,
  lon: 91.8933,
  riskCode: "CRIT",
  deviceHmacKey: "demo_secret_key",
});
console.log(`\nOffline SMS Packet (${Buffer.byteLength(sms)} bytes): ${sms}`);

const dtidHash = computeDtidCommitment({
  dtidCode: "DTID-2026-DEMO01",
  kycRef: "PASS-IND-998877",
  validFromUnix: 1766000000,
  validUntilUnix: 1766600000,
});
const merkle = buildMerkleRoot(Array.from({ length: 64 }, (_, i) => sha256Hex(`leaf-${i}`)));
console.log(`C_DTID: ${dtidHash}`);
console.log(`64-Leaf Merkle Root: ${merkle}`);
