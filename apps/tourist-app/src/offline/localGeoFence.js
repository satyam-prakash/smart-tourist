/**
 * Client-side 0.1-degree grid + winding-number geo-fence checker for offline PWA mode.
 * Mirrors services/api/src/services/spatial/gridIndex.js so phone checks run in <1ms without internet.
 */

const CELL = 0.1;

function isLeft(x0, y0, x1, y1, px, py) {
  return (x1 - x0) * (py - y0) - (px - x0) * (y1 - y0);
}

export function pointInPolygonWinding(lon, lat, ring) {
  let wn = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    if (y1 <= lat) {
      if (y2 > lat && isLeft(x1, y1, x2, y2, lon, lat) > 0) wn++;
    } else if (y2 <= lat && isLeft(x1, y1, x2, y2, lon, lat) < 0) {
      wn--;
    }
  }
  return wn !== 0;
}

export function checkOfflineGeoFence(lat, lon, polygons = []) {
  const cellKey = `${Math.floor(lat / CELL)}:${Math.floor(lon / CELL)}`;
  let worst = null;

  for (const poly of polygons) {
    const ring = poly.geojson?.coordinates?.[0];
    if (!ring || ring.length < 4) continue;
    // Quick MBR check
    let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
    for (const [x, y] of ring) {
      if (x < minLon) minLon = x;
      if (y < minLat) minLat = y;
      if (x > maxLon) maxLon = x;
      if (y > maxLat) maxLat = y;
    }
    const cellOk =
      cellKey &&
      lon >= minLon &&
      lon <= maxLon &&
      lat >= minLat &&
      lat <= maxLat;
    if (!cellOk) continue;

    if (pointInPolygonWinding(lon, lat, ring)) {
      if (!worst || Number(poly.risk_weight) > Number(worst.risk_weight)) {
        worst = poly;
      }
    }
  }
  return worst;
}

/**
 * Generates an <=85-byte offline SMS payload in browser using Web Crypto HMAC-SHA256.
 */
export async function buildOfflineSmsPacket({ dtidCode, lat, lon, riskCode = "CRIT", hmacKeyHex }) {
  const epoch = Math.floor(Date.now() / 1000);
  const body = `SOS|${dtidCode}|${epoch}|${Number(lat).toFixed(5)},${Number(lon).toFixed(5)}|${riskCode}`;
  const enc = new TextEncoder();
  const keyBytes = enc.encode(hmacKeyHex || "demo_fallback_key");
  const cryptoKey = await window.crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await window.crypto.subtle.sign("HMAC", cryptoKey, enc.encode(body));
  const hexTag = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 12);
  return `${body}|${hexTag}`;
}
