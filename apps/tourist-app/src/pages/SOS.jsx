import { useState } from "react";
import { AlertOctagon, MessageSquareWarning, CheckCircle2 } from "lucide-react";
import { api } from "../lib/api.js";
import { buildOfflineSmsPacket } from "../offline/localGeoFence.js";
import { queueOfflineSos } from "../offline/db.js";

export default function SOS({ dtidData, activeTrip, lastCoords }) {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [smsPacket, setSmsPacket] = useState("");

  async function triggerSos(triggerType = "MANUAL_SOS") {
    setSending(true);
    const lat = lastCoords?.lat || 25.5788;
    const lon = lastCoords?.lon || 91.8933;

    try {
      const { data } = await api.post("/sos/trigger", {
        lat,
        lon,
        trigger_type: triggerType,
        severity: "CRITICAL",
        trip_id: activeTrip?.trip?.id,
        notes: "Triggered from Tourist Mobile PWA",
      });
      setResult(data);
    } catch {
      await queueOfflineSos({ lat, lon, triggerType });
      const packet = await buildOfflineSmsPacket({
        dtidCode: dtidData?.dtid?.dtid_code || "DTID-2026-DEMO01",
        lat,
        lon,
        riskCode: "CRIT",
        hmacKeyHex: dtidData?.device_hmac_key,
      });
      setSmsPacket(packet);
    } finally {
      setSending(false);
    }
  }

  async function prepareSmsFallback() {
    const lat = lastCoords?.lat || 25.5788;
    const lon = lastCoords?.lon || 91.8933;
    const packet = await buildOfflineSmsPacket({
      dtidCode: dtidData?.dtid?.dtid_code || "DTID-2026-DEMO01",
      lat,
      lon,
      riskCode: "CRIT",
      hmacKeyHex: dtidData?.device_hmac_key,
    });
    setSmsPacket(packet);
  }

  return (
    <div className="space-y-4 pb-24">
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 text-center space-y-4">
        <h2 className="text-lg font-bold text-rose-400">Emergency SOS & Rescue Dispatch</h2>
        <p className="text-xs text-slate-400">
          Sends your WGS-84 coordinates, Digital Tourist ID, and anchors an immutable SOS hash to the blockchain.
        </p>

        <button
          disabled={sending}
          onClick={() => triggerSos("MANUAL_SOS")}
          className="w-44 h-44 mx-auto rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 transition shadow-[0_0_40px_rgba(225,29,72,0.5)] flex flex-col items-center justify-center gap-2 border-4 border-rose-300/40"
        >
          <AlertOctagon className="w-12 h-12 text-white" />
          <span className="text-xl font-black text-white">
            {sending ? "SENDING..." : "TAP SOS"}
          </span>
        </button>

        <button
          onClick={prepareSmsFallback}
          className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 py-2.5 text-xs font-semibold flex items-center justify-center gap-2"
        >
          <MessageSquareWarning className="w-4 h-4 text-amber-400" />
          Generate Offline 85-Byte SMS SOS Packet
        </button>
      </div>

      {smsPacket && (
        <div className="rounded-2xl bg-amber-950/40 border border-amber-700/60 p-4 space-y-2">
          <div className="text-xs font-bold text-amber-300">
            Offline SMS Packet Ready ({new Blob([smsPacket]).size} bytes — fits 1× GSM SMS)
          </div>
          <code className="block text-[11px] font-mono bg-slate-950 p-2 rounded-lg break-all text-amber-200">
            {smsPacket}
          </code>
          <a
            href={`sms:+91112?body=${encodeURIComponent(smsPacket)}`}
            className="block text-center rounded-xl bg-amber-500 text-slate-950 font-bold py-2 text-xs"
          >
            Open Phone SMS App (1-Tap Send)
          </a>
        </div>
      )}

      {result && (
        <div className="rounded-2xl bg-emerald-950/40 border border-emerald-700/50 p-4 space-y-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
            <CheckCircle2 className="w-4 h-4" /> SOS Dispatched to Authority Dashboard
          </div>
          <div>Nearest Unit: <b>{result.nearest_unit?.unit_name || "Dispatching"}</b></div>
          <div>ETA: <b>{Math.round((result.nearest_unit?.eta_seconds || 300) / 60)} mins</b></div>
          <div className="font-mono text-[10px] break-all text-slate-300">
            Incident Hash: {result.incident_hash}
          </div>
          <div className="font-mono text-[10px] break-all text-emerald-400">
            Chain TX: {result.chain_tx_hash}
          </div>
        </div>
      )}
    </div>
  );
}
