import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { ShieldAlert, CheckCircle2, Radio, Navigation } from "lucide-react";
import { api, API_BASE } from "../lib/api.js";
import { io } from "socket.io-client";

const ZONE_COLORS = {
  SAFE: "#10b981",
  CAUTION: "#f59e0b",
  RESTRICTED: "#ef4444",
};

export default function Dashboard() {
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const [incidents, setIncidents] = useState([]);
  const [geoFences, setGeoFences] = useState([]);
  const [selected, setSelected] = useState(null);
  const [verifyResult, setVerifyResult] = useState(null);
  const [riskFeed, setRiskFeed] = useState([]);

  async function loadAll() {
    const [incRes, gfRes] = await Promise.all([api.get("/incidents"), api.get("/geofences")]);
    setIncidents(incRes.data.incidents || []);
    setGeoFences(gfRes.data.geo_fences || []);
  }

  useEffect(() => {
    loadAll();
    const socket = io(API_BASE);
    socket.emit("join:authority");
    socket.on("incident:new", (inc) => {
      setIncidents((prev) => [inc, ...prev]);
    });
    socket.on("tourist:risk", (evt) => {
      setRiskFeed((prev) => [evt, ...prev].slice(0, 10));
    });
    return () => socket.disconnect();
  }, []);

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;
    const map = L.map(mapRef.current).setView([25.5788, 91.8933], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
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
    const group = L.layerGroup().addTo(map);

    for (const gf of geoFences) {
      if (!gf.geojson) continue;
      L.geoJSON(gf.geojson, {
        style: { color: ZONE_COLORS[gf.zone_type] || "#94a3b8", weight: 2, fillOpacity: 0.2 },
      })
        .bindPopup(`<b>${gf.name}</b> (${gf.zone_type})`)
        .addTo(group);
    }

    for (const inc of incidents) {
      if (!inc.lat || !inc.lon) continue;
      L.circleMarker([inc.lat, inc.lon], {
        radius: 9,
        color: inc.status === "RESOLVED" ? "#10b981" : "#f43f5e",
        fillColor: inc.status === "RESOLVED" ? "#10b981" : "#e11d48",
        fillOpacity: 0.85,
      })
        .bindPopup(`<b>${inc.tourist_name || "Tourist"}</b><br/>${inc.trigger_type} · ${inc.status}`)
        .on("click", () => {
          setSelected(inc);
          setVerifyResult(null);
        })
        .addTo(group);
    }

    const rescueRoute = selected?.snapshot_json?.rescue_route || selected?.rescue_route;
    if (rescueRoute?.coordinates?.length >= 2) {
      L.geoJSON(rescueRoute, { style: { color: "#38bdf8", weight: 4, dashArray: "6,6" } }).addTo(group);
    }

    return () => group.remove();
  }, [geoFences, incidents, selected]);

  async function dispatchUnit(id) {
    await api.post(`/incidents/${id}/dispatch`);
    loadAll();
  }

  async function resolveIncident(id) {
    await api.post(`/incidents/${id}/resolve`);
    loadAll();
  }

  async function verifyChain(id) {
    const { data } = await api.get(`/incidents/${id}/verify-chain`);
    setVerifyResult(data);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 space-y-4">
        <div className="rounded-2xl overflow-hidden border border-slate-800 h-[440px]">
          <div ref={mapRef} className="w-full h-full" />
        </div>

        {selected && (
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">
                  Incident Triage: {selected.tourist_name || selected.dtid_code}
                </h3>
                <p className="text-xs text-slate-400">
                  DTID: {selected.dtid_code} · Trigger: {selected.trigger_type} · Status: {selected.status}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => dispatchUnit(selected.id || selected.incident_id)}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 text-slate-950 text-xs font-bold flex items-center gap-1"
                >
                  <Navigation className="w-3.5 h-3.5" /> Dispatch
                </button>
                <button
                  onClick={() => resolveIncident(selected.id || selected.incident_id)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold"
                >
                  Resolve
                </button>
                <button
                  onClick={() => verifyChain(selected.id || selected.incident_id)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-semibold"
                >
                  Verify On-Chain
                </button>
              </div>
            </div>

            {verifyResult && (
              <div className="rounded-xl bg-emerald-950/40 border border-emerald-700/50 p-3 text-xs space-y-1">
                <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Tamper-Evident Verified: {verifyResult.tamper_evident_verified ? "YES" : "NO"}
                </div>
                <div className="font-mono text-[10px] break-all text-slate-300">
                  Stored Hash: {verifyResult.stored_hash}
                </div>
                <div className="font-mono text-[10px] break-all text-emerald-400">
                  Chain TX: {verifyResult.chain_tx_hash}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
          <h3 className="text-sm font-bold flex items-center gap-2 text-rose-400 mb-3">
            <ShieldAlert className="w-4 h-4" /> Active SOS Incidents ({incidents.length})
          </h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {incidents.map((inc) => (
              <button
                key={inc.id || inc.incident_id}
                onClick={() => {
                  setSelected(inc);
                  setVerifyResult(null);
                }}
                className="w-full text-left rounded-xl bg-slate-950 border border-slate-800 hover:border-rose-500/60 p-3 text-xs"
              >
                <div className="flex justify-between font-bold">
                  <span>{inc.tourist_name || inc.dtid_code}</span>
                  <span className={inc.status === "RESOLVED" ? "text-emerald-400" : "text-rose-400"}>
                    {inc.status}
                  </span>
                </div>
                <div className="text-slate-400 mt-1">
                  {inc.trigger_type} · {inc.assigned_unit_name || inc.nearest_unit?.unit_name || "Pending Unit"}
                </div>
              </button>
            ))}
            {incidents.length === 0 && (
              <p className="text-xs text-slate-500">No SOS alerts yet. Trigger SOS from Tourist PWA or Simulator.</p>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
          <h3 className="text-sm font-bold flex items-center gap-2 text-amber-400 mb-2">
            <Radio className="w-4 h-4" /> Live Risk Anomaly Stream
          </h3>
          <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
            {riskFeed.map((r, i) => (
              <div key={i} className="rounded-lg bg-slate-950 border border-slate-800 p-2.5">
                <div className="font-semibold text-amber-300">
                  {r.tourist_name} · {r.escalation_tier} (Score {r.safety_score})
                </div>
                <div className="text-slate-400 text-[11px]">{(r.reasons || []).join(" · ")}</div>
              </div>
            ))}
            {riskFeed.length === 0 && (
              <p className="text-xs text-slate-500">Listening for Tier 1–3 telemetry alerts...</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
