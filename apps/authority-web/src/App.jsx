import { useState } from "react";
import { Shield, LogOut } from "lucide-react";
import { api } from "./lib/api.js";
import Dashboard from "./pages/Dashboard.jsx";
import VerifyAndSms from "./pages/VerifyAndSms.jsx";
import GeoFenceAdmin from "./pages/GeoFenceAdmin.jsx";

export default function App() {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem("authority_user");
    return raw ? JSON.parse(raw) : null;
  });
  const [email, setEmail] = useState("authority@demo.com");
  const [password, setPassword] = useState("authority123");
  const [error, setError] = useState("");
  const [tab, setTab] = useState("dashboard");

  async function handleLogin(e) {
    e.preventDefault();
    setError("");
    try {
      const { data } = await api.post("/auth/login", { email, password });
      localStorage.setItem("authority_token", data.token);
      localStorage.setItem("authority_user", JSON.stringify(data.user));
      setUser(data.user);
    } catch (err) {
      setError(err.response?.data?.error || "Login failed");
    }
  }

  function logout() {
    localStorage.removeItem("authority_token");
    localStorage.removeItem("authority_user");
    setUser(null);
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4"
        >
          <h1 className="text-xl font-extrabold text-emerald-400">SafeTour Authority Control</h1>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <button className="w-full rounded-xl bg-emerald-500 text-slate-950 font-bold py-2.5 text-sm">
            Sign In to Command Center
          </button>
          <p className="text-[11px] text-center text-slate-500">
            Demo: authority@demo.com / authority123
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950">
      <header className="border-b border-slate-800 bg-slate-900/70 backdrop-blur px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <span className="font-extrabold text-emerald-400 flex items-center gap-2">
            <Shield className="w-5 h-5" /> SafeTour Authority
          </span>
          <nav className="flex gap-2 text-xs font-semibold">
            {[
              { id: "dashboard", label: "Live Command Map" },
              { id: "verify", label: "DTID & SMS Verifier" },
              { id: "geofences", label: "Geo-Fence & City Admin" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg ${
                  tab === t.id ? "bg-emerald-500/20 text-emerald-300" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
        <button onClick={logout} className="text-xs text-slate-400 flex items-center gap-1.5">
          <span>{user.full_name}</span>
          <LogOut className="w-4 h-4" />
        </button>
      </header>

      <main className="max-w-7xl mx-auto p-6">
        {tab === "dashboard" && <Dashboard />}
        {tab === "verify" && <VerifyAndSms />}
        {tab === "geofences" && <GeoFenceAdmin />}
      </main>
    </div>
  );
}
