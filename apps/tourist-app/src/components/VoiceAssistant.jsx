import { useState } from "react";
import { Mic, MicOff, Volume2 } from "lucide-react";

const LANG_OPTIONS = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi (हिन्दी)" },
  { code: "bn-IN", label: "Bengali (বাংলা)" },
  { code: "as-IN", label: "Assamese" },
];

export default function VoiceAssistant({ onVoiceSos, onJumpToMap }) {
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("Tap the mic and ask about nearby safe havens, attractions, or say 'Help / SOS'.");

  function speak(text) {
    setReply(text);
    if ("speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang;
      window.speechSynthesis.speak(utter);
    }
  }

  function handleIntent(text) {
    const lower = text.toLowerCase();
    if (lower.includes("sos") || lower.includes("help") || lower.includes("emergency") || lower.includes("bachao")) {
      speak("Emergency SOS detected. Sending your coordinates to the nearest tourist police unit.");
      onVoiceSos?.("VOICE_SOS");
      return;
    }
    if (lower.includes("police") || lower.includes("hospital") || lower.includes("safe")) {
      speak("Opening the safety map. Nearest verified police helpdesk is within 1.2 kilometers in the Safe zone.");
      onJumpToMap?.();
      return;
    }
    speak("Showing your AI safety-checked city itinerary. Stay on blue route lines for verified safe paths.");
  }

  function toggleListen() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      speak("Browser speech recognition unavailable here. Use the SOS or Map tabs directly.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = lang;
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      setTranscript(text);
      handleIntent(text);
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  }

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3 flex items-center justify-between gap-3 mb-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Volume2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="bg-slate-950 text-[11px] rounded px-1.5 py-0.5 border border-slate-800"
          >
            {LANG_OPTIONS.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
        </div>
        <p className="text-[11px] text-slate-300 truncate mt-1">
          {transcript ? `"${transcript}" → ` : ""}{reply}
        </p>
      </div>
      <button
        onClick={toggleListen}
        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
          listening ? "bg-rose-500 animate-pulse" : "bg-sky-500 text-slate-950"
        }`}
        title="Multilingual Voice Assistant"
      >
        {listening ? <MicOff className="w-4 h-4 text-white" /> : <Mic className="w-4 h-4" />}
      </button>
    </div>
  );
}
