import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Search,
  MapPin,
  Droplets,
  Wind,
  Gauge,
  Sunrise,
  Sunset,
  Loader2,
  ChevronDown,
  Eye,
  ThermometerSun,
  AlertCircle,
  History as HistoryIcon,
  X,
  Trash2,
} from "lucide-react";

// NOTE: this key is embedded client-side (same as the file you shared), so it's
// visible to anyone who views the page source. Fine for a demo — for anything
// real, proxy weatherapi.com calls through your own backend instead.
const API_KEY = "c899dc23801a4767a00163246251809";
const BASE = "https://api.weatherapi.com/v1";
const HISTORY_KEY = "weathervane-search-history";

function iconUrl(icon) {
  return icon?.startsWith("//") ? "https:" + icon : icon;
}

function sceneFor(weather) {
  if (!weather) return "scene-clear-night";
  const isDay = weather.current.is_day === 1;
  const t = weather.current.condition.text.toLowerCase();
  if (t.includes("thunder")) return "scene-storm";
  if (t.includes("snow") || t.includes("sleet") || t.includes("ice")) return "scene-snow";
  if (t.includes("rain") || t.includes("drizzle")) return "scene-rain";
  if (t.includes("fog") || t.includes("mist") || t.includes("haze")) return "scene-fog";
  if (t.includes("cloud") || t.includes("overcast")) return isDay ? "scene-cloud" : "scene-cloud-night";
  return isDay ? "scene-sun" : "scene-clear-night";
}

function minutesOf(timeStr) {
  if (!timeStr) return null;
  const [time, period] = timeStr.split(" ");
  let [h, m] = time.split(":").map(Number);
  if (period === "PM" && h !== 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  return h * 60 + m;
}

function timeAgo(ts) {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function DayArc({ weather }) {
  if (!weather) return null;
  const astro = weather.forecast.forecastday[0].astro;
  const sunrise = minutesOf(astro.sunrise);
  const sunset = minutesOf(astro.sunset);
  const now = new Date(weather.location.localtime.replace(" ", "T"));
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const isDay = weather.current.is_day === 1;

  let t = (nowMin - sunrise) / (sunset - sunrise);
  t = Math.max(0, Math.min(1, t));
  const x = 12 + t * 276;
  const y = 96 - Math.sin(t * Math.PI) * 78;

  return (
    <div className="day-arc">
      <div className="day-arc-label">
        <span>Day arc</span>
        <span className="day-arc-now">{now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>
      </div>
      <svg viewBox="0 0 300 110" className="day-arc-svg">
        <path d="M 12 96 Q 150 -20 288 96" className="day-arc-path" />
        {isDay && <circle cx={x} cy={y} r="7" className="day-arc-sun" />}
        <circle cx="12" cy="96" r="2.5" className="day-arc-tick" />
        <circle cx="288" cy="96" r="2.5" className="day-arc-tick" />
      </svg>
      <div className="day-arc-times">
        <span><Sunrise size={14} /> {astro.sunrise}</span>
        <span><Sunset size={14} /> {astro.sunset}</span>
      </div>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="skeleton-wrap">
      <div className="skel skel-title" />
      <div className="skel skel-temp" />
      <div className="skel skel-line" />
      <div className="skel-row">
        <div className="skel skel-chip" />
        <div className="skel skel-chip" />
        <div className="skel skel-chip" />
      </div>
    </div>
  );
}

export default function App() {
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("Karachi");
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [unit, setUnit] = useState("c"); // c | f
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [expandedDay, setExpandedDay] = useState(null);
  const [mounted, setMounted] = useState(false);
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const debounceRef = useRef(null);
  const wrapRef = useRef(null);
  const historyRef = useRef(null);

  // ---------- persistent history (survives across visits) ----------
  useEffect(() => {
    (async () => {
      try {
        const res = await window.storage.get(HISTORY_KEY, false);
        if (res && res.value) {
          const parsed = JSON.parse(res.value);
          if (Array.isArray(parsed)) setHistory(parsed);
        }
      } catch (e) {
        // no history saved yet — that's fine
      } finally {
        setHistoryLoaded(true);
      }
    })();
  }, []);

  const persistHistory = useCallback(async (next) => {
    try {
      await window.storage.set(HISTORY_KEY, JSON.stringify(next), false);
    } catch (e) {
      // storage unavailable — history just won't persist this session
    }
  }, []);

  const pushToHistory = useCallback(
    (data) => {
      const entry = {
        name: data.location.name,
        region: data.location.region,
        country: data.location.country,
        query: `${data.location.lat},${data.location.lon}`,
        temp_c: data.current.temp_c,
        temp_f: data.current.temp_f,
        condition: data.current.condition.text,
        icon: data.current.condition.icon,
        is_day: data.current.is_day,
        timestamp: Date.now(),
      };
      setHistory((prev) => {
        const filtered = prev.filter(
          (h) => !(h.name === entry.name && h.country === entry.country)
        );
        const next = [entry, ...filtered].slice(0, 8);
        persistHistory(next);
        return next;
      });
    },
    [persistHistory]
  );

  const removeHistoryItem = useCallback(
    (idx) => {
      setHistory((prev) => {
        const next = prev.filter((_, i) => i !== idx);
        persistHistory(next);
        return next;
      });
    },
    [persistHistory]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    persistHistory([]);
  }, [persistHistory]);

  // ---------- weather fetching ----------
  const fetchWeather = useCallback(
    async (q) => {
      if (!q) return;
      setLoading(true);
      setError("");
      setShowSuggestions(false);
      setShowHistory(false);
      try {
        const res = await fetch(
          `${BASE}/forecast.json?key=${API_KEY}&q=${encodeURIComponent(q)}&days=10&aqi=yes&alerts=no`
        );
        const data = await res.json();
        if (data.error) {
          setError(data.error.message);
          setLoading(false);
          return;
        }
        setWeather(data);
        setCity(data.location.name);
        setExpandedDay(null);
        setMounted(false);
        pushToHistory(data);
        requestAnimationFrame(() => requestAnimationFrame(() => setMounted(true)));
      } catch (e) {
        setError("Couldn't reach the weather service. Check your connection and try again.");
      } finally {
        setLoading(false);
      }
    },
    [pushToHistory]
  );

  useEffect(() => {
    fetchWeather(city);
  }, []); // eslint-disable-line

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query || query.length < 2) {
      setSuggestions([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE}/search.json?key=${API_KEY}&q=${encodeURIComponent(query)}`);
        const data = await res.json();
        if (Array.isArray(data)) setSuggestions(data.slice(0, 5));
      } catch (e) {
        /* silent */
      }
    }, 300);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  useEffect(() => {
    function onClickOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setShowSuggestions(false);
      if (historyRef.current && !historyRef.current.contains(e.target)) setShowHistory(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  function handleSubmit(e) {
    e.preventDefault();
    if (query.trim()) fetchWeather(query.trim());
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setError("Geolocation isn't available in this browser.");
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => fetchWeather(`${pos.coords.latitude},${pos.coords.longitude}`),
      () => {
        setError("Couldn't get your location — search for a city instead.");
        setLoading(false);
      }
    );
  }

  const temp = (c, f) => (unit === "c" ? Math.round(c) : Math.round(f));
  const scene = sceneFor(weather);

  return (
    <div className={`wx-root ${scene}`}>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,340..700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
      />
      <style>{`
        .wx-root {
          --bg-deep:#0b1220; --bg-deep-2:#0e1730;
          --card:rgba(255,255,255,0.055); --card-strong:rgba(255,255,255,0.09);
          --border:rgba(255,255,255,0.10);
          --gold:#e3a857; --cyan:#6fd3d9; --coral:#e8735f;
          --text:#f2efe6; --muted:#93a0b8; --muted-2:#5f6c85;
          --radius:20px;
          font-family:'Inter',sans-serif;
          position:relative; min-height:100vh; width:100%;
          background:radial-gradient(120% 120% at 15% 0%, var(--bg-deep-2) 0%, var(--bg-deep) 55%);
          color:var(--text); overflow-x:hidden; padding:20px 14px 56px;
          box-sizing:border-box;
        }
        .wx-root *{box-sizing:border-box;}
        @media (min-width:640px){ .wx-root{ padding:28px 24px 64px; } }
        @media (min-width:900px){ .wx-root{ padding:48px 40px 80px; } }

        /* ---------- ambient scene layer ---------- */
        .scene-layer{ position:fixed; inset:0; overflow:hidden; pointer-events:none; z-index:0; }

        .scene-sun .scene-layer{ background:radial-gradient(50% 40% at 80% 8%, rgba(227,168,87,0.28), transparent 70%); }
        .ray{ position:absolute; top:-10%; right:-10%; width:60vmax; height:60vmax; border-radius:50%;
          background:conic-gradient(from 0deg, transparent 0deg, rgba(227,168,87,0.14) 8deg, transparent 16deg,
            transparent 40deg, rgba(227,168,87,0.10) 48deg, transparent 56deg, transparent 90deg,
            rgba(227,168,87,0.12) 98deg, transparent 106deg);
          animation: spin 60s linear infinite; }

        .scene-clear-night .scene-layer, .scene-cloud-night .scene-layer{
          background:radial-gradient(40% 30% at 75% 10%, rgba(111,211,217,0.10), transparent 70%); }
        .star{ position:absolute; width:2px; height:2px; background:#f2efe6; border-radius:50%;
          animation: twinkle 3.2s ease-in-out infinite; }

        .cloud-blob{ position:absolute; border-radius:50%; filter:blur(30px); opacity:0.16; background:#cdd6e6;
          animation: drift linear infinite; }

        .scene-rain .scene-layer, .scene-storm .scene-layer{
          background:linear-gradient(180deg, rgba(111,211,217,0.08), transparent 60%); }
        .drop{ position:absolute; top:-10%; width:1.5px; height:60px; border-radius:2px;
          background:linear-gradient(180deg, transparent, rgba(111,211,217,0.55)); animation: fall linear infinite; }
        .flash{ position:absolute; inset:0; background:#f2efe6; opacity:0; animation: lightning 7s ease-in-out infinite; }

        .scene-snow .scene-layer{ background:radial-gradient(50% 40% at 50% 0%, rgba(242,239,230,0.10), transparent 70%); }
        .flake{ position:absolute; top:-5%; border-radius:50%; background:#f2efe6; opacity:0.75; animation: snowfall linear infinite; }

        .fog-band{ position:absolute; left:-20%; width:140%; height:120px; filter:blur(20px);
          background:linear-gradient(90deg, transparent, rgba(147,160,184,0.18), transparent);
          animation: fogdrift linear infinite; }

        @keyframes spin{ to{ transform:rotate(360deg); } }
        @keyframes twinkle{ 0%,100%{ opacity:0.15; } 50%{ opacity:0.9; } }
        @keyframes drift{ from{ transform:translateX(-10%);} to{ transform:translateX(110vw);} }
        @keyframes fall{ from{ transform:translateY(-10vh);} to{ transform:translateY(110vh);} }
        @keyframes snowfall{ from{ transform:translateY(-10vh) translateX(0);} to{ transform:translateY(110vh) translateX(30px);} }
        @keyframes fogdrift{ from{ transform:translateX(-15%);} to{ transform:translateX(15%);} }
        @keyframes lightning{ 0%,92%,100%{opacity:0;} 93%{opacity:0.5;} 94%{opacity:0;} 95%{opacity:0.35;} 96%{opacity:0;} }

        /* ---------- layout shell ---------- */
        .shell{ position:relative; z-index:1; max-width:1080px; margin:0 auto; }

        .top-row{ display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:22px; flex-wrap:wrap; }
        .brand{ font-family:'Fraunces',serif; font-weight:600; font-size:20px; letter-spacing:0.2px; display:flex; align-items:center; gap:9px; }
        @media (min-width:640px){ .brand{ font-size:22px; } .top-row{ margin-bottom:28px; } }
        .brand-dot{ width:8px; height:8px; border-radius:50%; background:var(--gold); box-shadow:0 0 12px var(--gold); flex-shrink:0; }

        .top-controls{ display:flex; align-items:center; gap:8px; }

        .unit-toggle{ display:flex; border:1px solid var(--border); border-radius:999px; overflow:hidden; flex-shrink:0; }
        .unit-toggle button{ background:transparent; border:none; color:var(--muted); font-family:'JetBrains Mono',monospace;
          font-size:12.5px; padding:8px 12px; cursor:pointer; transition:all .25s ease; }
        @media (min-width:640px){ .unit-toggle button{ font-size:13px; padding:8px 14px; } }
        .unit-toggle button.active{ background:var(--card-strong); color:var(--text); }

        .history-toggle{ position:relative; display:flex; align-items:center; justify-content:center; width:36px; height:36px;
          border-radius:999px; border:1px solid var(--border); background:transparent; color:var(--muted); cursor:pointer;
          transition:all .2s ease; flex-shrink:0; }
        .history-toggle:hover{ color:var(--text); border-color:var(--gold); }
        .history-toggle.active{ color:var(--gold); border-color:rgba(227,168,87,0.5); background:rgba(227,168,87,0.08); }
        .history-badge{ position:absolute; top:-4px; right:-4px; min-width:15px; height:15px; padding:0 3px; border-radius:999px;
          background:var(--gold); color:#1a1206; font-size:9.5px; font-weight:700; display:flex; align-items:center; justify-content:center;
          font-family:'JetBrains Mono',monospace; }

        /* ---------- search ---------- */
        .search-wrap{ position:relative; margin-bottom:18px; }
        .search-form{ display:flex; gap:8px; align-items:center;
          background:var(--card); border:1px solid var(--border); border-radius:16px; padding:6px 6px 6px 14px;
          backdrop-filter:blur(14px); transition:border-color .25s ease, background .25s ease; }
        .search-form:focus-within{ border-color:rgba(227,168,87,0.5); background:var(--card-strong); }
        .search-form input{ flex:1; min-width:0; background:transparent; border:none; outline:none; color:var(--text);
          font-family:'Inter',sans-serif; font-size:14.5px; padding:10px 0; }
        @media (min-width:640px){ .search-form input{ font-size:15px; } }
        .search-form input::placeholder{ color:var(--muted-2); }
        .icon-btn{ display:flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:11px;
          border:1px solid var(--border); background:transparent; color:var(--muted); cursor:pointer; flex-shrink:0;
          transition:all .2s ease; }
        .icon-btn:hover{ color:var(--text); border-color:var(--gold); transform:translateY(-1px); }
        .go-btn{ display:flex; align-items:center; gap:6px; background:var(--gold); color:#1a1206; border:none;
          border-radius:11px; padding:0 12px; height:36px; font-weight:600; font-size:13.5px; cursor:pointer;
          transition:transform .2s ease, box-shadow .2s ease; flex-shrink:0; white-space:nowrap; }
        @media (min-width:520px){ .go-btn{ padding:0 16px; height:38px; font-size:14px; } .icon-btn{ width:38px; height:38px; } }
        .go-btn:hover{ transform:translateY(-1px); box-shadow:0 8px 20px -8px rgba(227,168,87,0.6); }
        .go-btn:disabled{ opacity:0.6; cursor:default; transform:none; box-shadow:none; }
        .go-btn-text{ display:none; }
        @media (min-width:420px){ .go-btn-text{ display:inline; } }

        .suggestions, .history-panel{ position:absolute; top:calc(100% + 8px); left:0; right:0; background:var(--bg-deep-2);
          border:1px solid var(--border); border-radius:14px; overflow:hidden; z-index:20; box-shadow:0 20px 40px -20px rgba(0,0,0,0.6);
          animation: slideDown .18s ease; }
        .suggestions button{ display:flex; align-items:center; gap:8px; width:100%; text-align:left; padding:11px 16px;
          background:transparent; border:none; color:var(--text); font-size:14px; cursor:pointer; transition:background .15s ease; }
        .suggestions button:hover{ background:var(--card-strong); }
        .suggestions button + button{ border-top:1px solid var(--border); }
        @keyframes slideDown{ from{ opacity:0; transform:translateY(-6px);} to{ opacity:1; transform:translateY(0);} }

        /* ---------- history panel ---------- */
        .history-panel{ right:0; left:auto; width:min(340px, 92vw); max-height:min(60vh, 420px); overflow-y:auto; }
        .history-panel-head{ display:flex; align-items:center; justify-content:space-between; padding:12px 14px 10px;
          border-bottom:1px solid var(--border); position:sticky; top:0; background:var(--bg-deep-2); }
        .history-panel-title{ font-size:12px; text-transform:uppercase; letter-spacing:0.08em; color:var(--muted); font-family:'JetBrains Mono',monospace; }
        .history-clear{ display:flex; align-items:center; gap:4px; background:transparent; border:none; color:var(--muted-2);
          font-size:11.5px; cursor:pointer; padding:4px 6px; border-radius:6px; transition:all .15s ease; }
        .history-clear:hover{ color:var(--coral); background:rgba(232,115,95,0.1); }
        .history-empty{ padding:24px 16px; text-align:center; color:var(--muted-2); font-size:13px; }
        .history-item{ display:flex; align-items:center; gap:10px; width:100%; text-align:left; padding:10px 14px;
          background:transparent; border:none; color:var(--text); cursor:pointer; transition:background .15s ease; }
        .history-item:hover{ background:var(--card-strong); }
        .history-item + .history-item{ border-top:1px solid var(--border); }
        .history-item img{ width:26px; height:26px; flex-shrink:0; }
        .history-item-body{ flex:1; min-width:0; }
        .history-item-name{ font-size:13.5px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .history-item-meta{ font-size:11px; color:var(--muted); display:flex; gap:6px; margin-top:1px; }
        .history-item-temp{ font-family:'JetBrains Mono',monospace; font-size:14px; flex-shrink:0; }
        .history-item-remove{ display:flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:7px;
          border:none; background:transparent; color:var(--muted-2); cursor:pointer; flex-shrink:0; transition:all .15s ease; }
        .history-item-remove:hover{ color:var(--coral); background:rgba(232,115,95,0.12); }

        .error-banner{ display:flex; align-items:center; gap:8px; background:rgba(232,115,95,0.12); border:1px solid rgba(232,115,95,0.35);
          color:#f2b8ac; padding:12px 16px; border-radius:12px; font-size:13.5px; margin-bottom:20px; animation:slideDown .2s ease; }

        /* ---------- reveal ---------- */
        .reveal{ opacity:0; transform:translateY(14px); transition:opacity .55s ease, transform .55s ease; }
        .reveal.on{ opacity:1; transform:translateY(0); }
        .d1{ transition-delay:.02s; } .d2{ transition-delay:.09s; } .d3{ transition-delay:.16s; } .d4{ transition-delay:.23s; }

        /* ---------- main grid ---------- */
        .main-grid{ display:grid; grid-template-columns:1fr; gap:16px; }
        @media (min-width:640px){ .main-grid{ gap:20px; } }
        @media (min-width:840px){ .main-grid{ grid-template-columns:1.1fr 0.9fr; align-items:start; } }

        .card{ background:var(--card); border:1px solid var(--border); border-radius:var(--radius); padding:18px;
          backdrop-filter:blur(14px); }
        @media (min-width:640px){ .card{ padding:24px; } }

        .hero-card{ display:flex; flex-direction:column; gap:16px; }
        .hero-top{ display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
        .hero-place{ display:flex; align-items:center; gap:6px; color:var(--muted); font-size:12px; font-family:'JetBrains Mono',monospace; }
        .hero-city{ font-family:'Fraunces',serif; font-size:22px; font-weight:600; margin:2px 0 0; }
        @media (min-width:640px){ .hero-city{ font-size:26px; } .hero-place{ font-size:13px; } }
        .hero-icon{ width:50px; height:50px; filter:drop-shadow(0 6px 16px rgba(0,0,0,0.4)); flex-shrink:0; }
        @media (min-width:640px){ .hero-icon{ width:58px; height:58px; } }

        .hero-temp{ display:flex; align-items:flex-end; gap:12px; flex-wrap:wrap; }
        .hero-temp-num{ font-family:'Fraunces',serif; font-size:clamp(46px,15vw,84px); line-height:0.9; font-weight:340; font-style:italic; }
        .hero-temp-meta{ padding-bottom:8px; }
        .hero-cond{ font-size:14px; color:var(--text); }
        .hero-feels{ font-size:12.5px; color:var(--muted); margin-top:2px; }
        @media (min-width:640px){ .hero-cond{ font-size:15px; } .hero-feels{ font-size:13px; } }

        .stat-row{ display:grid; grid-template-columns:repeat(auto-fit,minmax(78px,1fr)); gap:8px; margin-top:4px; }
        @media (min-width:640px){ .stat-row{ grid-template-columns:repeat(auto-fit,minmax(90px,1fr)); gap:10px; } }
        .stat-chip{ display:flex; flex-direction:column; gap:5px; background:rgba(255,255,255,0.035); border:1px solid var(--border);
          border-radius:12px; padding:9px 10px; transition:transform .2s ease, background .2s ease; }
        .stat-chip:hover{ transform:translateY(-2px); background:rgba(255,255,255,0.07); }
        .stat-chip-label{ display:flex; align-items:center; gap:5px; color:var(--muted); font-size:10px; text-transform:uppercase; letter-spacing:0.05em; }
        .stat-chip-value{ font-family:'JetBrains Mono',monospace; font-size:14px; }
        @media (min-width:640px){ .stat-chip-label{ font-size:11px; } .stat-chip-value{ font-size:15px; } }

        /* ---------- day arc (signature) ---------- */
        .day-arc{ display:flex; flex-direction:column; gap:6px; }
        .day-arc-label{ display:flex; justify-content:space-between; color:var(--muted); font-size:11px; text-transform:uppercase; letter-spacing:0.08em; }
        .day-arc-now{ font-family:'JetBrains Mono',monospace; color:var(--gold); }
        .day-arc-svg{ width:100%; height:auto; overflow:visible; }
        .day-arc-path{ fill:none; stroke:var(--border); stroke-width:2; stroke-dasharray:2 6; stroke-linecap:round; }
        .day-arc-tick{ fill:var(--muted-2); }
        .day-arc-sun{ fill:var(--gold); filter:drop-shadow(0 0 8px rgba(227,168,87,0.9));
          animation:pulse 2.4s ease-in-out infinite; }
        @keyframes pulse{ 0%,100%{ r:7;} 50%{ r:8.5;} }
        .day-arc-times{ display:flex; justify-content:space-between; color:var(--muted); font-size:12px; margin-top:2px; }
        .day-arc-times span{ display:flex; align-items:center; gap:5px; }

        .side-card{ display:flex; flex-direction:column; gap:20px; }

        /* ---------- hourly strip ---------- */
        .section-title{ font-family:'Fraunces',serif; font-size:15px; font-weight:600; margin:0 0 12px; display:flex; align-items:center; gap:8px; }
        @media (min-width:640px){ .section-title{ font-size:16px; } }
        .section-title::before{ content:''; width:4px; height:16px; background:var(--gold); border-radius:2px; }

        .hour-strip{ display:flex; gap:8px; overflow-x:auto; padding-bottom:8px; scroll-snap-type:x proximity; margin:0 -18px; padding-left:18px; padding-right:18px; }
        @media (min-width:640px){ .hour-strip{ gap:10px; margin:0 -24px; padding-left:24px; padding-right:24px; } }
        .hour-strip::-webkit-scrollbar{ height:5px; }
        .hour-strip::-webkit-scrollbar-thumb{ background:var(--border); border-radius:4px; }
        .hour-card{ scroll-snap-align:start; flex:0 0 auto; width:70px; display:flex; flex-direction:column; align-items:center;
          gap:6px; padding:12px 6px; border-radius:14px; border:1px solid transparent; transition:all .2s ease; }
        @media (min-width:640px){ .hour-card{ width:78px; padding:14px 8px; } }
        .hour-card:hover{ background:var(--card-strong); border-color:var(--border); transform:translateY(-3px); }
        .hour-card.now{ background:rgba(227,168,87,0.10); border-color:rgba(227,168,87,0.4); }
        .hour-time{ font-family:'JetBrains Mono',monospace; font-size:10.5px; color:var(--muted); }
        .hour-card.now .hour-time{ color:var(--gold); }
        .hour-card img{ width:30px; height:30px; }
        @media (min-width:640px){ .hour-card img{ width:34px; height:34px; } }
        .hour-temp{ font-size:13.5px; font-weight:600; }
        .now-dot{ width:5px; height:5px; border-radius:50%; background:var(--gold); animation:pulse2 1.6s ease-in-out infinite; }
        @keyframes pulse2{ 0%,100%{ opacity:0.4;} 50%{ opacity:1;} }

        /* ---------- 10 day ---------- */
        .day-list{ display:flex; flex-direction:column; gap:8px; }
        .day-row{ border:1px solid var(--border); border-radius:14px; overflow:hidden; background:rgba(255,255,255,0.02); transition:background .2s ease; }
        .day-row.open{ background:rgba(255,255,255,0.045); }
        .day-row-head{ display:flex; align-items:center; gap:8px; padding:10px 10px; cursor:pointer; width:100%; background:transparent; border:none; color:var(--text); text-align:left; }
        @media (min-width:640px){ .day-row-head{ gap:12px; padding:12px 14px; } }
        .day-row-date{ width:48px; font-size:12px; color:var(--muted); font-family:'JetBrains Mono',monospace; flex-shrink:0; }
        @media (min-width:640px){ .day-row-date{ width:64px; font-size:13px; } }
        .day-row-icon{ width:26px; height:26px; flex-shrink:0; }
        @media (min-width:640px){ .day-row-icon{ width:30px; height:30px; } }
        .day-row-cond{ flex:1; font-size:12.5px; color:var(--text); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        @media (min-width:640px){ .day-row-cond{ font-size:13.5px; } }
        .day-row-temps{ display:flex; gap:6px; font-family:'JetBrains Mono',monospace; font-size:12.5px; flex-shrink:0; }
        @media (min-width:640px){ .day-row-temps{ gap:8px; font-size:13.5px; } }
        .day-row-max{ color:var(--text); } .day-row-min{ color:var(--muted); }
        .chev{ transition:transform .25s ease; color:var(--muted); flex-shrink:0; }
        .chev.open{ transform:rotate(180deg); }

        .day-detail{ max-height:0; overflow:hidden; transition:max-height .3s ease, padding .3s ease; padding:0 10px; }
        .day-detail.open{ max-height:140px; padding:0 10px 12px; }
        @media (min-width:640px){ .day-detail{ padding:0 14px; } .day-detail.open{ padding:0 14px 14px; } }
        .day-detail-grid{ display:grid; grid-template-columns:repeat(auto-fit,minmax(90px,1fr)); gap:8px; border-top:1px solid var(--border); padding-top:12px; }
        @media (min-width:640px){ .day-detail-grid{ grid-template-columns:repeat(auto-fit,minmax(100px,1fr)); gap:10px; } }
        .day-detail-item{ display:flex; flex-direction:column; gap:4px; }
        .day-detail-label{ font-size:10px; text-transform:uppercase; letter-spacing:0.05em; color:var(--muted); }
        .day-detail-value{ font-family:'JetBrains Mono',monospace; font-size:13px; }
        @media (min-width:640px){ .day-detail-label{ font-size:10.5px; } .day-detail-value{ font-size:13.5px; } }

        /* ---------- skeleton ---------- */
        .skeleton-wrap{ display:flex; flex-direction:column; gap:14px; }
        .skel{ background:linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.09) 37%, rgba(255,255,255,0.04) 63%);
          background-size:400% 100%; animation:shimmer 1.4s ease infinite; border-radius:8px; }
        .skel-title{ width:140px; height:14px; }
        .skel-temp{ width:min(220px,60vw); height:56px; }
        .skel-line{ width:180px; height:14px; }
        .skel-row{ display:flex; gap:10px; margin-top:6px; flex-wrap:wrap; }
        .skel-chip{ width:90px; height:50px; border-radius:12px; }
        @keyframes shimmer{ 0%{ background-position:100% 0;} 100%{ background-position:0 0;} }

        .footnote{ text-align:center; color:var(--muted-2); font-size:11.5px; margin-top:32px; font-family:'JetBrains Mono',monospace; }
        @media (min-width:640px){ .footnote{ font-size:12px; margin-top:36px; } }

        @media (prefers-reduced-motion:reduce){
          *{ animation-duration:0.001ms !important; animation-iteration-count:1 !important; transition-duration:0.001ms !important; }
        }
      `}</style>

      {/* ambient background layer, built once per scene */}
      <div className="scene-layer">
        {scene === "scene-sun" && <div className="ray" />}
        {(scene === "scene-clear-night" || scene === "scene-cloud-night") &&
          Array.from({ length: 50 }).map((_, i) => (
            <div
              key={i}
              className="star"
              style={{
                top: `${(i * 37) % 100}%`,
                left: `${(i * 53) % 100}%`,
                animationDelay: `${(i % 10) * 0.3}s`,
              }}
            />
          ))}
        {(scene === "scene-cloud" || scene === "scene-cloud-night") &&
          [0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="cloud-blob"
              style={{
                width: `${220 + i * 60}px`,
                height: `${120 + i * 30}px`,
                top: `${8 + i * 18}%`,
                animationDuration: `${40 + i * 15}s`,
                animationDelay: `-${i * 9}s`,
              }}
            />
          ))}
        {(scene === "scene-rain" || scene === "scene-storm") &&
          Array.from({ length: 45 }).map((_, i) => (
            <div
              key={i}
              className="drop"
              style={{
                left: `${(i * 17) % 100}%`,
                animationDuration: `${0.6 + (i % 5) * 0.15}s`,
                animationDelay: `${(i % 10) * 0.12}s`,
              }}
            />
          ))}
        {scene === "scene-storm" && <div className="flash" />}
        {scene === "scene-snow" &&
          Array.from({ length: 40 }).map((_, i) => (
            <div
              key={i}
              className="flake"
              style={{
                left: `${(i * 23) % 100}%`,
                width: `${3 + (i % 3)}px`,
                height: `${3 + (i % 3)}px`,
                animationDuration: `${6 + (i % 6)}s`,
                animationDelay: `${(i % 10) * 0.4}s`,
              }}
            />
          ))}
        {scene === "scene-fog" &&
          [0, 1, 2].map((i) => (
            <div
              key={i}
              className="fog-band"
              style={{ top: `${20 + i * 30}%`, animationDuration: `${18 + i * 6}s`, animationDelay: `-${i * 4}s` }}
            />
          ))}
      </div>

      <div className="shell">
        <div className="top-row">
          <div className="brand">
            <span className="brand-dot" />
            Weathervane
          </div>
          <div className="top-controls">
            <div className="unit-toggle">
              <button className={unit === "c" ? "active" : ""} onClick={() => setUnit("c")}>°C</button>
              <button className={unit === "f" ? "active" : ""} onClick={() => setUnit("f")}>°F</button>
            </div>
            <div style={{ position: "relative" }} ref={historyRef}>
              <button
                className={`history-toggle ${showHistory ? "active" : ""}`}
                title="Search history"
                onClick={() => setShowHistory((s) => !s)}
              >
                <HistoryIcon size={16} />
                {history.length > 0 && <span className="history-badge">{history.length}</span>}
              </button>
              {showHistory && (
                <div className="history-panel">
                  <div className="history-panel-head">
                    <span className="history-panel-title">Recent searches</span>
                    {history.length > 0 && (
                      <button className="history-clear" onClick={clearHistory}>
                        <Trash2 size={12} /> Clear
                      </button>
                    )}
                  </div>
                  {!historyLoaded ? (
                    <div className="history-empty">Loading…</div>
                  ) : history.length === 0 ? (
                    <div className="history-empty">No searches yet — look up a city to start your history.</div>
                  ) : (
                    history.map((h, i) => (
                      <div key={`${h.name}-${h.country}-${i}`} className="history-item">
                        <button
                          style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0, background: "transparent", border: "none", cursor: "pointer", padding: 0, color: "inherit", textAlign: "left" }}
                          onClick={() => fetchWeather(h.query)}
                        >
                          <img src={iconUrl(h.icon)} alt={h.condition} />
                          <span className="history-item-body">
                            <span className="history-item-name">{h.name}{h.country ? `, ${h.country}` : ""}</span>
                            <span className="history-item-meta">
                              <span>{h.condition}</span>
                              <span>·</span>
                              <span>{timeAgo(h.timestamp)}</span>
                            </span>
                          </span>
                          <span className="history-item-temp">{temp(h.temp_c, h.temp_f)}°</span>
                        </button>
                        <button
                          className="history-item-remove"
                          title="Remove"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeHistoryItem(i);
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="search-wrap" ref={wrapRef}>
          <form className="search-form" onSubmit={handleSubmit}>
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              type="text"
              placeholder="Search a city…"
            />
            <button type="button" className="icon-btn" title="Use my location" onClick={useMyLocation}>
              <MapPin size={16} />
            </button>
            <button className="go-btn" type="submit" disabled={loading}>
              {loading ? <Loader2 size={15} style={{ animation: "spin 0.9s linear infinite" }} /> : <Search size={15} />}
              <span className="go-btn-text">Search</span>
            </button>
          </form>
          {showSuggestions && suggestions.length > 0 && (
            <div className="suggestions">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setQuery(s.name);
                    fetchWeather(`${s.lat},${s.lon}`);
                  }}
                >
                  <MapPin size={13} /> {s.name}{s.region ? `, ${s.region}` : ""}, {s.country}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="error-banner">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        {loading && !weather && (
          <div className="card"><SkeletonCard /></div>
        )}

        {weather && (
          <div className="main-grid">
            <div className={`card hero-card reveal d1 ${mounted ? "on" : ""}`}>
              <div className="hero-top">
                <div>
                  <div className="hero-place">
                    <MapPin size={13} /> {weather.location.region ? `${weather.location.region}, ` : ""}
                    {weather.location.country}
                  </div>
                  <h1 className="hero-city">{weather.location.name}</h1>
                </div>
                <img className="hero-icon" src={iconUrl(weather.current.condition.icon)} alt={weather.current.condition.text} />
              </div>

              <div className="hero-temp">
                <div className="hero-temp-num">
                  {temp(weather.current.temp_c, weather.current.temp_f)}°
                </div>
                <div className="hero-temp-meta">
                  <div className="hero-cond">{weather.current.condition.text}</div>
                  <div className="hero-feels">
                    Feels like {temp(weather.current.feelslike_c, weather.current.feelslike_f)}°
                  </div>
                </div>
              </div>

              <div className="stat-row">
                <div className="stat-chip">
                  <span className="stat-chip-label"><Droplets size={12} /> Humidity</span>
                  <span className="stat-chip-value">{weather.current.humidity}%</span>
                </div>
                <div className="stat-chip">
                  <span className="stat-chip-label"><Wind size={12} /> Wind</span>
                  <span className="stat-chip-value">{Math.round(weather.current.wind_kph)} kph</span>
                </div>
                <div className="stat-chip">
                  <span className="stat-chip-label"><Gauge size={12} /> Pressure</span>
                  <span className="stat-chip-value">{weather.current.pressure_mb} mb</span>
                </div>
                <div className="stat-chip">
                  <span className="stat-chip-label"><Eye size={12} /> Visibility</span>
                  <span className="stat-chip-value">{weather.current.vis_km} km</span>
                </div>
                <div className="stat-chip">
                  <span className="stat-chip-label"><ThermometerSun size={12} /> UV</span>
                  <span className="stat-chip-value">{weather.current.uv}</span>
                </div>
                {weather.current.air_quality && (
                  <div className="stat-chip">
                    <span className="stat-chip-label">AQI (US)</span>
                    <span className="stat-chip-value">{Math.round(weather.current.air_quality["us-epa-index"])}</span>
                  </div>
                )}
              </div>
            </div>

            <div className={`card side-card reveal d2 ${mounted ? "on" : ""}`}>
              <DayArc weather={weather} />
              <div>
                <div className="section-title">Local time</div>
                <div style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 14, color: "var(--muted)" }}>
                  {weather.location.localtime}
                </div>
              </div>
            </div>

            <div className={`card reveal d3 ${mounted ? "on" : ""}`} style={{ gridColumn: "1 / -1" }}>
              <div className="section-title">24-hour forecast</div>
              <div className="hour-strip">
                {weather.forecast.forecastday[0].hour.map((hour, i) => {
                  const hourDate = new Date(hour.time.replace(" ", "T"));
                  const now = new Date(weather.location.localtime.replace(" ", "T"));
                  const isNow = hourDate.getHours() === now.getHours();
                  return (
                    <div key={i} className={`hour-card ${isNow ? "now" : ""}`}>
                      <span className="hour-time">
                        {isNow ? "Now" : hourDate.toLocaleTimeString("en-US", { hour: "numeric", hour12: true })}
                      </span>
                      <img src={iconUrl(hour.condition.icon)} alt={hour.condition.text} />
                      <span className="hour-temp">{temp(hour.temp_c, hour.temp_f)}°</span>
                      {isNow && <span className="now-dot" />}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={`card reveal d4 ${mounted ? "on" : ""}`} style={{ gridColumn: "1 / -1" }}>
              <div className="section-title">10-day forecast</div>
              <div className="day-list">
                {weather.forecast.forecastday.map((day, i) => {
                  const isOpen = expandedDay === i;
                  const d = new Date(day.date + "T00:00:00");
                  return (
                    <div key={day.date} className={`day-row ${isOpen ? "open" : ""}`}>
                      <button className="day-row-head" onClick={() => setExpandedDay(isOpen ? null : i)}>
                        <span className="day-row-date">
                          {i === 0 ? "Today" : d.toLocaleDateString("en-US", { weekday: "short" })}
                        </span>
                        <img className="day-row-icon" src={iconUrl(day.day.condition.icon)} alt={day.day.condition.text} />
                        <span className="day-row-cond">{day.day.condition.text}</span>
                        <span className="day-row-temps">
                          <span className="day-row-max">{temp(day.day.maxtemp_c, day.day.maxtemp_f)}°</span>
                          <span className="day-row-min">{temp(day.day.mintemp_c, day.day.mintemp_f)}°</span>
                        </span>
                        <ChevronDown size={16} className={`chev ${isOpen ? "open" : ""}`} />
                      </button>
                      <div className={`day-detail ${isOpen ? "open" : ""}`}>
                        <div className="day-detail-grid">
                          <div className="day-detail-item">
                            <span className="day-detail-label">Rain chance</span>
                            <span className="day-detail-value">{day.day.daily_chance_of_rain}%</span>
                          </div>
                          <div className="day-detail-item">
                            <span className="day-detail-label">Humidity</span>
                            <span className="day-detail-value">{day.day.avghumidity}%</span>
                          </div>
                          <div className="day-detail-item">
                            <span className="day-detail-label">Max wind</span>
                            <span className="day-detail-value">{Math.round(day.day.maxwind_kph)} kph</span>
                          </div>
                          <div className="day-detail-item">
                            <span className="day-detail-label">UV index</span>
                            <span className="day-detail-value">{day.day.uv}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="footnote">weathervane · data via weatherapi.com</div>
      </div>
    </div>
  );
}