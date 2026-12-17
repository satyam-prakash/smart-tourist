import { useState, useEffect } from "react";
import { Compass, ShieldCheck, Calendar, MapPin, Sparkles } from "lucide-react";
import { api } from "../lib/api.js";
import { saveOfflineTrip, loadOfflineTrip } from "../offline/db.js";

export default function Explore({ activeTrip, onTripReady }) {
  const [cityName, setCityName] = useState("Shillong");
  const [startDate, setStartDate] = useState("2026-12-20");
  const [endDate, setEndDate] = useState("2026-12-21");
  const [interests, setInterests] = useState(["attraction", "park", "museum"]);
  const [avoidNight, setAvoidNight] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadOfflineTrip().then((cached) => {
      if (cached && !activeTrip) onTripReady(cached);
    });
  }, []);

  async function handlePlan(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const { data } = await api.post("/trips/plan", {
        city_name: cityName,
        start_date: startDate,
        end_date: endDate,
        interests,
        avoid_caution_after_dark: avoidNight,
      });
      await saveOfflineTrip(data);
      onTripReady(data);
    } catch (err) {
      setError(err.response?.data?.error || "Could not generate trip (check login/API)");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 pb-24">
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 shadow-lg">
        <div className="flex items-center gap-2 text-sky-400 text-sm font-semibold mb-1">
          <Sparkles className="w-4 h-4" /> AI Safety-Constrained Planner (SIH25137)
        </div>
        <h2 className="text-lg font-bold">Plan a Safe City Exploration</h2>
        <p className="text-xs text-slate-400 mt-1">
          Pulls live OpenStreetMap POIs, avoids Restricted zones, and optimizes routes with OSRM.
        </p>

        <form onSubmit={handlePlan} className="mt-4 space-y-3">
          <div>
            <label className="text-xs text-slate-400 block mb-1">City</label>
            <input
              value={cityName}
              onChange={(e) => setCityName(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm focus:outline-none focus:border-sky-500"
              placeholder="e.g. Shillong, Bengaluru, Jaipur"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-slate-400 block mb-1">Start</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">End</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={avoidNight}
              onChange={(e) => setAvoidNight(e.target.checked)}
              className="accent-emerald-500"
            />
            Avoid Caution zones after dusk (21:00)
          </label>

          {error && <p className="text-xs text-rose-400">{error}</p>}

          <button
            disabled={loading}
            className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold py-2.5 text-sm transition disabled:opacity-50"
          >
            {loading ? "Optimizing Safe Route..." : "Generate Safety-Aware Itinerary"}
          </button>
        </form>
      </div>

      {activeTrip && (
        <div className="space-y-3">
          <div className="rounded-xl bg-emerald-950/40 border border-emerald-800/50 p-3 text-xs text-emerald-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>{activeTrip.ai_summary}</span>
          </div>

          {(activeTrip.days || []).map((day) => (
            <div key={day.day_number} className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-bold flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-sky-400" /> Day {day.day_number}
                </span>
                <span className="text-[11px] text-slate-400">
                  {((day.route?.distance_m || 0) / 1000).toFixed(1)} km route
                </span>
              </div>
              <div className="space-y-2.5">
                {day.items.map((stop) => (
                  <div
                    key={stop.order_index}
                    className="flex items-start justify-between rounded-xl bg-slate-950/80 border border-slate-800/80 p-3"
                  >
                    <div>
                      <div className="text-sm font-semibold flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-sky-400" />
                        {stop.order_index}. {stop.poi_name}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{stop.notes}</p>
                    </div>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        stop.safety_tier === "SAFE"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {stop.safety_tier}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
