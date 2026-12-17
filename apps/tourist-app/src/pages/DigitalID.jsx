import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ShieldCheck, Lock, FileCheck2 } from "lucide-react";
import { api } from "../lib/api.js";

export default function DigitalID({ onDtidLoaded }) {
  const [dtidData, setDtidData] = useState(null);
  const [kycDoc, setKycDoc] = useState("PASS-IND-2026");
  const [permitType, setPermitType] = useState("ILP");
  const [contactName, setContactName] = useState("Priya Sharma");
  const [contactPhone, setContactPhone] = useState("+91-9800011122");
  const [loading, setLoading] = useState(false);

  async function fetchMine() {
    try {
      const { data } = await api.get("/dtid/mine");
      setDtidData(data);
      localStorage.setItem("cached_dtid", JSON.stringify(data));
      onDtidLoaded?.(data);
    } catch {
      const cached = localStorage.getItem("cached_dtid");
      if (cached) {
        const parsed = JSON.parse(cached);
        setDtidData(parsed);
        onDtidLoaded?.(parsed);
      }
    }
  }

  useEffect(() => {
    fetchMine();
  }, []);

  async function handleIssue(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post("/dtid/issue", {
        kyc_doc_type: "PASSPORT",
        kyc_doc_number: kycDoc,
        permit_type: permitType,
        trip_days: 7,
        emergency_contacts: [{ name: contactName, relation: "Family", phone: contactPhone }],
      });
      setDtidData(data);
      localStorage.setItem("cached_dtid", JSON.stringify(data));
      onDtidLoaded?.(data);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 pb-24">
      {dtidData ? (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full">
            <ShieldCheck className="w-4 h-4" /> Zero-PII Blockchain DTID Active
          </div>
          <h2 className="text-xl font-bold tracking-tight">{dtidData.dtid.dtid_code}</h2>

          <div className="bg-white p-4 rounded-2xl inline-block mx-auto">
            <QRCodeSVG value={dtidData.qr_payload} size={180} />
          </div>

          <div className="text-left text-xs space-y-1.5 bg-slate-950 rounded-xl p-3 border border-slate-800">
            <div className="flex justify-between">
              <span className="text-slate-400">Permit</span>
              <span className="font-semibold text-sky-400">{dtidData.dtid.permit_type}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Valid Until</span>
              <span>{new Date(dtidData.dtid.valid_until).toLocaleDateString()}</span>
            </div>
            <div>
              <span className="text-slate-400 block">On-Chain Hash (C_DTID)</span>
              <span className="font-mono text-[10px] break-all text-slate-300">
                {dtidData.dtid.identity_hash}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">TX Reference</span>
              <span className="font-mono text-[10px] break-all text-emerald-400">
                {dtidData.dtid.chain_tx_hash}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
            <Lock className="w-3 h-3" /> Raw KYC & contacts stay AES-256 encrypted off-chain (DPDP Act 2023)
          </p>
        </div>
      ) : (
        <form onSubmit={handleIssue} className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sky-400 font-semibold text-sm">
            <FileCheck2 className="w-4 h-4" /> Issue Digital Tourist ID
          </div>
          <input
            value={kycDoc}
            onChange={(e) => setKycDoc(e.target.value)}
            placeholder="Passport / Aadhaar Reference"
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
          />
          <select
            value={permitType}
            onChange={(e) => setPermitType(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
          >
            <option value="NONE">No Special Permit</option>
            <option value="ILP">Inner Line Permit (ILP)</option>
            <option value="PAP">Protected Area Permit (PAP)</option>
          </select>
          <input
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Emergency Contact Name"
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
          />
          <input
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="Emergency Contact Phone"
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
          />
          <button
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 text-slate-950 font-bold py-2.5 text-sm"
          >
            {loading ? "Anchoring Hash On-Chain..." : "Issue Blockchain DTID"}
          </button>
        </form>
      )}
    </div>
  );
}
