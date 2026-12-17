import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { Navigation, Wifi, WifiOff, RefreshCw, AlertTriangle } from "lucide-react";
import { api } from "../lib/api.js";
import { saveOfflineGeoFences, loadOfflineGeoFences } from "../offline/db.js";
import { checkOfflineGeoFence } from "../offline/localGeoFence.js";

const ZONE_COLORS = {
  SAFE: "#10b981",
  CAUTION: "#f59e0b",
  RESTRICTED: "#ef4444",
};

export default function SafetyMap({ activeTrip, riskState, onRiskUpdate, onOpenSos }) {
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const userMarker = useRef(null);
  const [coords, setCoords] = useState({ lat: 25.5788, lon: 91.8933 });
  const [offlineMode, setOfflineMode] = useState(!navigator.onLine);
  const [polygons, setPolygons] = useState([]);
  const [tracking, setTracking] = useState(false);

  async function syncZones() {
    try {
      const city = activeTrip?.trip?.city_name || "Shillong";
      const { data } = await api.get(`/geofences/sync?city=${encodeURIComponent(city)}`);
      setPolygons(data.polygons || []);
      await saveOfflineGeoFences(city, data.polygons || []);
      setOfflineMode(false);
    } catch {
      const cached = await loadOfflineGeoFences();
      setPolygons(cached.polygons || []);
      setOfflineMode(true);
    }
  }

  useEffect(() => {
    syncZones();
  }, [activeTrip]);

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;
    const map = L.map(mapRef.current).setView([coords.lat, coords.lon], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);
    userMarker.current = L.circleMarker([coords.lat, coords.lon], {
      radius: 8,
      color: "#38bdf8",
      fillColor: "#0ea5e9",
      fillOpacity: 1,
    }).addTo(map);
    mapInstance.current = map;

    return () => {
      map.remove();
      mapInstance.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;

    const layerGroup = L.layerGroup().addTo(map);
    for (const poly of polygons) {
      if (!poly.geojson) continue;
      L.geoJSON(poly.geojson, {
        style: {
          color: ZONE_COLORS[poly.zone_type] || "#94a3b8",
          weight: 2,
          fillOpacity: 0.22,
        },
      })
        .bindPopup(`<b>${poly.name}</b><br/>Tier: ${poly.zone_type}`)
        .addTo(layerGroup);
    }

    if (activeTrip?.days) {
      for (const d of activeTrip.days) {
        if (d.route?.coordinates?.length >= 2) {
          L.geoJSON(d.route, { style: { color: "#38bdf8", weight: 4 } }).addTo(layerGroup);
        }
      }
    }

    return () => {
      layerGroup.remove();
    };
  }, [polygons, activeTrip]);

  async function sendPing(lat, lon, speed = 1.2) {
    setCoords({ lat, lon });
    if (userMarker.current) userMarker.current.setLatLng([lat, lon]);
    if (mapInstance.current) mapInstance.current.panTo([lat, lon]);

    try {
      const { data } = await api.post("/telemetry/ping", {
        lat,
        lon,
        speed_mps: speed,
        heading_deg: 90,
        trip_id: activeTrip?.trip?.id,
      });
      setOfflineMode(false);
      onRiskUpdate(data);
    } catch {
      setOfflineMode(true);
      const hit = checkOfflineGeoFence(lat, lon, polygons);
      const z = hit ? Number(hit.risk_weight) : 0;
      const offlineRisk = z >= 1 ? 0.84 : z >= 0.5 ? 0.52 : 0.12;
      onRiskUpdate({
        risk_r: offlineRisk,
        safety_score: Math.round((1 - offlineRisk) * 100),
        escalation_tier: offlineRisk >= 0.75 ? "TIER3_CRITICAL" : offlineRisk >= 0.4 ? "TIER1_CAUTION" : "NORMAL",
        active_zone: hit || { name: "Offline Area", zone_type: "SAFE" },
        reasons: hit ? [`Offline check: inside ${hit.zone_type} (${hit.name})`] : ["Offline mode: Safe"],
      });
    }
  }

  useEffect(() => {
    if (!tracking || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        sendPing(pos.coords.latitude, pos.coords.longitude, pos.coords.speed || 0);
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [tracking, polygons, activeTrip]);

  const tier = riskState?.escalation_tier || "NORMAL";
  const badgeColor =
    tier === "TIER3_CRITICAL"
      ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
      : tier === "TIER2_HIGH" || tier === "TIER1_CAUTION"
      ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
      : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";

  return (
    <div className="space-y-3 pb-24">
      <div className={`rounded-2xl border p-3.5 ${badgeColor}`}>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-wide opacity-80">Safety Score</div>
            <div className="text-2xl font-extrabold">
              {riskState?.safety_score ?? 92} / 100
              <span className="text-xs font-semibold ml-2">({tier})</span>
            </div>
          </div>
          <div className="text-right text-xs">
            <span className="inline-flex items-center gap-1">
              {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {offlineMode ? "Offline Grid" : "Online PostGIS"}
            </span>
            <div className="text-[11px] opacity-80 mt-0.5">
              Zone: {riskState?.active_zone?.name || "Police Bazaar Core"}
            </div>
          </div>
        </div>
        {riskState?.reasons?.length > 0 && (
          <div className="mt-2 text-xs flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{riskState.reasons.join(" · ")}</span>
          </div>
        )}
        {tier === "TIER3_CRITICAL" && (
          <button
            onClick={() => onOpenSos(coords)}
            className="mt-2 w-full rounded-xl bg-rose-600 text-white py-2 text-xs font-bold"
          >
            Critical Risk Detected — Confirm or Cancel SOS
          </button>
        )}
      </div>

      <div className="relative rounded-2xl overflow-hidden border border-slate-800 h-72">
        <div ref={mapRef} className="w-full h-full z-0" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => setTracking((t) => !t)}
          className={`rounded-xl py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 ${
            tracking ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-200"
          }`}
        >
          <Navigation className="w-3.5 h-3.5" />
          {tracking ? "Live Phone GPS: ON" : "Start Phone GPS"}
        </button>
        <button
          onClick={syncZones}
          className="rounded-xl bg-slate-800 hover:bg-slate-700 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Sync Offline Grid
        </button>
      </div>

      {/* Quick Demo Buttons to test Safe / Caution / Restricted without walking outside */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-3">
        <div className="text-[11px] text-slate-400 mb-2 font-medium">
          Quick Zone Simulation (Test Geo-Fence & Risk Engine)
        </div>
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <button
            onClick={() => sendPing(25.578, 91.881, 1.3)}
            className="rounded-lg bg-emerald-500/20 text-emerald-300 py-1.5 font-semibold"
          >
            Safe Zone
          </button>
          <button
            onClick={() => sendPing(25.553, 91.902, 1.1)}
            className="rounded-lg bg-amber-500/20 text-amber-300 py-1.5 font-semibold"
          >
            Caution Zone
          </button>
          <button
            onClick={() => sendPing(25.543, 91.845, 0.2)}
            className="rounded-lg bg-rose-500/20 text-rose-300 py-1.5 font-semibold"
          >
            Restricted
          </button>
        </div>
      </div>
    </div>
  );
}
