import { useState } from "react";
import { ShieldCheck, MessageSquareCode } from "lucide-react";
import { api } from "../lib/api.js";

export default function VerifyAndSms() {
  const [qrInput, setQrInput] = useState('{"dtid_code":"DTID-2026-DEMO01"}');
  const [verifyOut, setVerifyOut] = useState(null);
  const [smsInput, setSmsInput] = useState("");
  const [smsOut, setSmsOut] = useState(null);

  async function handleVerify(e) {
    e.preventDefault();
    try {
      const parsed = JSON.parse(qrInput);
      const { data } = await api.post("/dtid/verify", parsed);
      setVerifyOut(data);
    } catch (err) {
      setVerifyOut({ valid: false, error: err.response?.data?.error || "Invalid JSON or verification failed" });
    }
  }

  async function handleSmsIngest(e) {
    e.preventDefault();
    try {
      const { data } = await api.post("/sos/sms-webhook", { packet: smsInput });
      setSmsOut(data);
    } catch (err) {
      setSmsOut({ error: err.response?.data?.error || "SMS ingestion failed" });
    }
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <form onSubmit={handleVerify} className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
        <h2 className="font-bold text-base flex items-center gap-2 text-emerald-400">
          <ShieldCheck className="w-5 h-5" /> DTID Blockchain Verifier
        </h2>
        <p className="text-xs text-slate-400">
          Paste a Tourist QR JSON payload to validate off-chain expiry and on-chain C_DTID commitment without exposing raw PII.
        </p>
        <textarea
          rows={4}
          value={qrInput}
          onChange={(e) => setQrInput(e.target.value)}
          className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs font-mono"
        />
        <button className="rounded-xl bg-emerald-500 text-slate-950 font-bold px-4 py-2 text-xs">
          Verify DTID Against Registry
        </button>
        {verifyOut && (
          <pre className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-[11px] overflow-x-auto">
            {JSON.stringify(verifyOut, null, 2)}
          </pre>
        )}
      </form>

      <form onSubmit={handleSmsIngest} className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
        <h2 className="font-bold text-base flex items-center gap-2 text-amber-400">
          <MessageSquareCode className="w-5 h-5" /> 85-Byte SMS SOS Gateway Simulator
        </h2>
        <p className="text-xs text-slate-400">
          Paste an offline HMAC-SHA256 SMS SOS packet from the Tourist PWA to test gateway verification and instant dashboard dispatch.
        </p>
        <input
          value={smsInput}
          onChange={(e) => setSmsInput(e.target.value)}
          placeholder="SOS|DTID-2026-DEMO01|1766...|25.57880,91.89330|CRIT|..."
          className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs font-mono"
        />
        <button className="rounded-xl bg-amber-500 text-slate-950 font-bold px-4 py-2 text-xs">
          Ingest Offline SMS Packet
        </button>
        {smsOut && (
          <pre className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-[11px] overflow-x-auto">
            {JSON.stringify(smsOut, null, 2)}
          </pre>
        )}
      </form>
    </div>
  );
}
