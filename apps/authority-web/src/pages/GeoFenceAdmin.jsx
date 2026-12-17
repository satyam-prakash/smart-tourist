import { useState } from "react";
import { MapPinPlus, Globe } from "lucide-react";
import { api } from "../lib/api.js";

export default function GeoFenceAdmin() {
  const [cityName, setCityName] = useState("Shillong");
  const [zoneName, setZoneName] = useState("Temporary Landslide Detour");
  const [zoneType, setZoneType] = useState("CAUTION");
  const [coordsText, setCoordsText] = useState(
    "[[91.88,25.565],[91.895,25.565],[91.895,25.575],[91.88,25.575],[91.88,25.565]]"
  );
  const [statusMsg, setStatusMsg] = useState("");

  async function switchCity(e) {
    e.preventDefault();
    try {
      const { data } = await api.post("/cities/configure", { city_name: cityName });
      setStatusMsg(`Active city switched to ${data.city.city_name}`);
    } catch (err) {
      setStatusMsg(err.response?.data?.error || "City switch failed");
    }
  }

  async function createFence(e) {
    e.preventDefault();
    try {
      const coordinates = JSON.parse(coordsText);
      const { data } = await api.post("/geofences", {
        city_name: cityName,
        name: zoneName,
        zone_type: zoneType,
        coordinates,
      });
      setStatusMsg(`Created ${data.geo_fence.zone_type} geo-fence: ${data.geo_fence.name}`);
    } catch (err) {
      setStatusMsg(err.response?.data?.error || "Invalid polygon JSON");
    }
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <form onSubmit={switchCity} className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
        <h2 className="font-bold text-base flex items-center gap-2 text-sky-400">
          <Globe className="w-5 h-5" /> Active City Configuration
        </h2>
        <p className="text-xs text-slate-400">
          Switch the pilot city via OpenStreetMap Nominatim so your team can test live GPS locally.
        </p>
        <input
          value={cityName}
          onChange={(e) => setCityName(e.target.value)}
          className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
        />
        <button className="rounded-xl bg-sky-500 text-slate-950 font-bold px-4 py-2 text-xs">
          Resolve & Activate City
        </button>
      </form>

      <form onSubmit={createFence} className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
        <h2 className="font-bold text-base flex items-center gap-2 text-amber-400">
          <MapPinPlus className="w-5 h-5" /> Publish New Geo-Fence Zone
        </h2>
        <input
          value={zoneName}
          onChange={(e) => setZoneName(e.target.value)}
          className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
        />
        <select
          value={zoneType}
          onChange={(e) => setZoneType(e.target.value)}
          className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
        >
          <option value="SAFE">SAFE (z = 0.0)</option>
          <option value="CAUTION">CAUTION (z = 0.5)</option>
          <option value="RESTRICTED">RESTRICTED (z = 1.0)</option>
        </select>
        <textarea
          rows={3}
          value={coordsText}
          onChange={(e) => setCoordsText(e.target.value)}
          className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs font-mono"
        />
        <button className="rounded-xl bg-amber-500 text-slate-950 font-bold px-4 py-2 text-xs">
          Save Geo-Fence Polygon
        </button>
        {statusMsg && <p className="text-xs text-emerald-400">{statusMsg}</p>}
      </form>
    </div>
  );
}
