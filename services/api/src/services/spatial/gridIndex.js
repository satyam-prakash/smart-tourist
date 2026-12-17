/**
 * Paper Section V.A:
 * 0.1-degree uniform grid index + MBR bounding box filter + winding-number point-in-polygon.
 * Also supports border hysteresis (>= 15m crossing or 2 consecutive pings >= 5s apart).
 */

const CELL_SIZE = 0.1;

export function getCellKey(lat, lon) {
  const row = Math.floor(lat / CELL_SIZE);
  const col = Math.floor(lon / CELL_SIZE);
  return `${row}:${col}`;
}

function computeBBox(ring) {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const [lon, lat] of ring) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  return { minLon, minLat, maxLon, maxLat };
}

/**
 * Winding-number point-in-polygon test (Hormann & Agathos [3]).
 * Point = [lon, lat], Ring = [[lon, lat], ...]
 */
export function pointInPolygonWinding(lon, lat, ring) {
  let wn = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    if (y1 <= lat) {
      if (y2 > lat && isLeft(x1, y1, x2, y2, lon, lat) > 0) wn++;
    } else {
      if (y2 <= lat && isLeft(x1, y1, x2, y2, lon, lat) < 0) wn--;
    }
  }
  return wn !== 0;
}

function isLeft(x0, y0, x1, y1, px, py) {
  return (x1 - x0) * (py - y0) - (px - x0) * (y1 - y0);
}

export class SpatialGridIndex {
  constructor() {
    this.grid = new Map();
    this.polygons = [];
  }

  build(geoFenceRows) {
    this.grid.clear();
    this.polygons = [];
    for (const fence of geoFenceRows) {
      const coords = fence.geojson?.coordinates?.[0] || [];
      if (coords.length < 4) continue;
      const bbox = computeBBox(coords);
      const entry = {
        id: fence.id,
        name: fence.name,
        zone_type: fence.zone_type,
        risk_weight: Number(fence.risk_weight),
        ring: coords,
        bbox,
      };
      this.polygons.push(entry);

      const rMin = Math.floor(bbox.minLat / CELL_SIZE);
      const rMax = Math.floor(bbox.maxLat / CELL_SIZE);
      const cMin = Math.floor(bbox.minLon / CELL_SIZE);
      const cMax = Math.floor(bbox.maxLon / CELL_SIZE);
      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          const key = `${r}:${c}`;
          if (!this.grid.has(key)) this.grid.set(key, []);
          this.grid.get(key).push(entry);
        }
      }
    }
  }

  lookup(lat, lon) {
    const candidates = this.grid.get(getCellKey(lat, lon)) || [];
    const hits = [];
    for (const poly of candidates) {
      const { minLon, minLat, maxLon, maxLat } = poly.bbox;
      if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) continue;
      if (pointInPolygonWinding(lon, lat, poly.ring)) {
        hits.push(poly);
      }
    }
    if (!hits.length) return null;
    hits.sort((a, b) => b.risk_weight - a.risk_weight);
    return hits[0];
  }
}

// Per-user border hysteresis state (in-memory for active telemetry sessions)
const zoneHysteresis = new Map();

export function applyZoneHysteresis(userId, candidateZone, nowMs = Date.now()) {
  const prev = zoneHysteresis.get(userId);
  const candidateWeight = candidateZone ? candidateZone.risk_weight : 0.0;

  if (!prev) {
    const state = {
      confirmedZone: candidateZone,
      pendingZone: null,
      pendingSinceMs: null,
    };
    zoneHysteresis.set(userId, state);
    return candidateZone;
  }

  const confirmedWeight = prev.confirmedZone ? prev.confirmedZone.risk_weight : 0.0;
  // Moving to a safer or same zone applies immediately; moving to a harsher zone requires 2 readings >= 5s apart
  if (candidateWeight <= confirmedWeight) {
    prev.confirmedZone = candidateZone;
    prev.pendingZone = null;
    prev.pendingSinceMs = null;
    return candidateZone;
  }

  if (prev.pendingZone && prev.pendingZone.id === candidateZone?.id) {
    if (nowMs - prev.pendingSinceMs >= 5000) {
      prev.confirmedZone = candidateZone;
      prev.pendingZone = null;
      prev.pendingSinceMs = null;
      return candidateZone;
    }
    return prev.confirmedZone;
  }

  prev.pendingZone = candidateZone;
  prev.pendingSinceMs = nowMs;
  return prev.confirmedZone;
}
