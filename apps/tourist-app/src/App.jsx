import { useEffect, useState } from "react";
import { Compass, Map, QrCode, AlertOctagon, LogOut } from "lucide-react";
import { io } from "socket.io-client";
import { api, API_BASE } from "./lib/api.js";
import Explore from "./pages/Explore.jsx";
import SafetyMap from "./pages/SafetyMap.jsx";
import DigitalID from "./pages/DigitalID.jsx";
import SOS from "./pages/SOS.jsx";
import VoiceAssistant from "./components/VoiceAssistant.jsx";

export default function App() {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem("tourist_user");
    return raw ? JSON.parse(raw) : null;
  });
  const [email, setEmail] = useState("tourist@demo.com");
  const [password, setPassword] = useState("tourist123");
  const [authError, setAuthError] = useState("");
  const [tab, setTab] = useState("map");
  const [activeTrip, setActiveTrip] = useState(null);
  const [dtidData, setDtidData] = useState(null);
  const [riskState, setRiskState] = useState(null);
  const [lastCoords, setLastCoords] = useState({ lat: 25.5788, lon: 91.8933 });

  useEffect(() => {
    if (!user) return;
    const socket = io(API_BASE);
    socket.emit("join:tourist", user.id);
    socket.on("safety:alert", (payload) => setRiskState(payload));
    return () => socket.disconnect();
  }, [user]);

  async function handleLogin(e) {
    e.preventDefault();
    setAuthError("");
    try {
      const { data } = await api.post("/auth/login", { email, password });
      localStorage.setItem("tourist_token", data.token);
      localStorage.setItem("tourist_user", JSON.stringify(data.user));
      setUser(data.user);
    } catch (err) {
      setAuthError(err.response?.data?.error || "Login failed");
    }
  }

  function logout() {
    localStorage.removeItem("tourist_token");
    localStorage.removeItem("tourist_user");
    setUser(null);
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center p-5 bg-slate-950">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-800 p-6 space-y-4 shadow-2xl"
        >
          <div className="text-center">
            <h1 className="text-2xl font-extrabold text-sky-400">SafeTour</h1>
            <p className="text-xs text-slate-400 mt-1">
              Smart Tourist Safety & City Exploration PWA
            </p>
          </div>
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm"
          />
          {authError && <p className="text-xs text-rose-400">{authError}</p>}
          <button className="w-full rounded-xl bg-sky-500 text-slate-950 font-bold py-2.5 text-sm">
            Sign In as Tourist
          </button>
          <p className="text-[11px] text-center text-slate-500">
            Demo: tourist@demo.com / tourist123
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex justify-center">
      <div className="w-full max-w-md min-h-screen flex flex-col px-4 pt-3">
        <header className="flex items-center justify-between mb-3">
          <div>
            <h1 className="text-base font-extrabold text-sky-400">SafeTour</h1>
            <p className="text-[11px] text-slate-400">Hi, {user.full_name}</p>
          </div>
          <button onClick={logout} className="p-2 rounded-lg bg-slate-900 text-slate-400">
            <LogOut className="w-4 h-4" />
          </button>
        </header>

        <VoiceAssistant
          onVoiceSos={() => setTab("sos")}
          onJumpToMap={() => setTab("map")}
        />

        <main className="flex-1">
          {tab === "explore" && (
            <Explore activeTrip={activeTrip} onTripReady={(t) => { setActiveTrip(t); }} />
          )}
          {tab === "map" && (
            <SafetyMap
              activeTrip={activeTrip}
              riskState={riskState}
              onRiskUpdate={(r) => {
                setRiskState(r);
                if (r.lat && r.lon) setLastCoords({ lat: r.lat, lon: r.lon });
              }}
              onOpenSos={(c) => { setLastCoords(c); setTab("sos"); }}
            />
          )}
          {tab === "id" && <DigitalID onDtidLoaded={setDtidData} />}
          {tab === "sos" && (
            <SOS dtidData={dtidData} activeTrip={activeTrip} lastCoords={lastCoords} />
          )}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-slate-900/95 backdrop-blur border-t border-slate-800 grid grid-cols-4 py-2 z-50">
          {[
            { id: "explore", label: "Explore", icon: Compass },
            { id: "map", label: "Safety Map", icon: Map },
            { id: "id", label: "Digital ID", icon: QrCode },
            { id: "sos", label: "SOS", icon: AlertOctagon },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex flex-col items-center gap-0.5 text-[11px] font-semibold ${
                tab === id
                  ? id === "sos"
                    ? "text-rose-400"
                    : "text-sky-400"
                  : "text-slate-400"
              }`}
            >
              <Icon className="w-5 h-5" />
              {label}
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
