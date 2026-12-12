import { useCallback, useEffect, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMapEvents } from "react-leaflet";
import { api } from "./api";
import Landing from "./Landing.jsx";
import { LanguageToggle, translate } from "./i18n";

const STATUSES = ["Reported", "Assigned", "In Progress", "Rescued", "Resolved", "Closed"];
const TYPES = ["Landslide", "Flash Flood", "Road Accident", "Cloudburst", "Avalanche", "Earthquake", "Other"];
const COLOR = { Reported: "#c8321e", Assigned: "#d98a00", "In Progress": "#1f6fb2", Rescued: "#2f8f5b", Resolved: "#2f8f5b", Closed: "#7b8794" };
const CENTER = [30.15, 79.25];

function logTimestamp(time) {
  return `${time.slice(0, 10)} · ${time.slice(11, 16)} UTC`;
}

function getTimeGreeting(hour = new Date().getHours()) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function base64ToUint8Array(base64) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
}

function MapClicks({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng) });
  return null;
}


function IncidentDetail({ incident, free, teams, assign, setStatus, user, onLogin, onActorClick, onDelete, language }) {
  const t = (text) => translate(text, language);
  return <section className="detail-card"><div className="card-heading"><div><p className="eyebrow">{t("Selected incident")}</p><h2>#{incident.id} {t(incident.type)}</h2></div><div className="detail-heading-actions"><span className="status-pill">{t(incident.status)}</span>{user?.role === "admin" && <button type="button" className="delete-account-button" onClick={() => onDelete(incident.id)}>{t("Delete")}</button>}</div></div>
    <p>{incident.description || t("No description.")}</p><p><small>{incident.lat.toFixed(4)}, {incident.lng.toFixed(4)}{incident.district && ` · ${t(incident.district)} ${t("district")} (≈${incident.district_distance_km} ${t("km away")})`} · {t("Contact:")} {incident.contact || "n/a"}</small></p>
    {incident.status === "Reported" && user && <label>{t("Assign team")}<select defaultValue="" onChange={(e) => assign(incident.id, +e.target.value)}><option value="" disabled>{t("Choose available team")}</option>{free.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>}
    {incident.status === "Reported" && !user && <p className="staff-note">{t("Staff login is required to assign teams.")} <button type="button" onClick={onLogin}>{t("Sign in")}</button></p>}
    {incident.team_id && <p>{t("Team:")} <b>{teams.find((team) => team.id === incident.team_id)?.name}</b></p>}
    {incident.status !== "Reported" && user && <div className="steps">{STATUSES.slice(2).map((status) => <button key={status} disabled={incident.status === status} onClick={() => setStatus(incident.id, status)}>{t(status)}</button>)}</div>}
    <ol className="log">{incident.log.map((entry, index) => <li key={index}>{t(entry.status)} <small>{logTimestamp(entry.time)}</small>{entry.actor_name && (entry.actor_user_id ? <button type="button" className="log-actor" onClick={() => onActorClick(entry.actor_user_id, entry.actor_name)}>{entry.actor_name}</button> : <span className="log-actor">{entry.actor_name}</span>)}</li>)}</ol>
  </section>;
}

function AuthModal({ form, setForm, onSubmit, onClose, busy, error, language }) {
  const t = (text) => translate(text, language);
  return <div className="modal" onClick={onClose}><form className="auth-form" onClick={(event) => event.stopPropagation()} onSubmit={onSubmit}>
    <p className="eyebrow">{t("Staff access")}</p><h2>{t("Sign in to control room")}</h2>
    <label>{t("Email")}<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
    <label>{t("Password")}<input required minLength="8" type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
    {error && <p className="auth-error">{t(error)}</p>}
    <div className="row"><button type="button" onClick={onClose}>{t("Cancel")}</button><button className="on" disabled={busy}>{busy ? t("Please wait...") : t("Sign in")}</button></div>
  </form></div>;
}

export default function App() {
  const [publicView, setPublicView] = useState(() => !localStorage.getItem("rescue_staff_token"));
  const [language, setLanguage] = useState(() => localStorage.getItem("rescue_language") === "hi" ? "hi" : "en");
  const t = (text) => translate(text, language);
  const [incidents, setIncidents] = useState([]);
  const [teams, setTeams] = useState([]);
  const [sensors, setSensors] = useState([]);
  const [selId, setSelId] = useState(null);
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState("overview");
  const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [volunteerAlerts, setVolunteerAlerts] = useState([]);
  const [volunteerLocation, setVolunteerLocation] = useState({ lat: "", lng: "", radius_km: 25 });
  const [pushStatus, setPushStatus] = useState("");
  const [locationBusy, setLocationBusy] = useState(false);
  const [staffAccounts, setStaffAccounts] = useState([]);
  const [staffForm, setStaffForm] = useState({ name: "", email: "", password: "", department: "", designation: "" });
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffRequests, setStaffRequests] = useState([]);
  const [staffRequestDecisionId, setStaffRequestDecisionId] = useState(null);
  const [staffProfile, setStaffProfile] = useState(null);
  const [staffProfileLoading, setStaffProfileLoading] = useState(false);
  const [staffProfileError, setStaffProfileError] = useState("");

  const changeLanguage = (nextLanguage) => {
    setLanguage(nextLanguage);
    localStorage.setItem("rescue_language", nextLanguage);
    document.documentElement.lang = nextLanguage === "hi" ? "hi" : "en";
  };

  useEffect(() => {
    document.documentElement.lang = language === "hi" ? "hi" : "en";
  }, [language]);

  const load = useCallback(async () => {
    try {
      const [i, t, s] = await Promise.all([api.incidents(), api.teams(), api.sensors()]);
      setIncidents(i); setTeams(t); setSensors(s); setError("");
    } catch { setError(t("Cannot reach the API. Start FastAPI on port 8000.")); }
  }, [language]);

  useEffect(() => { load(); const id = setInterval(load, 5000); return () => clearInterval(id); }, [load]);
  useEffect(() => {
    if (!localStorage.getItem("rescue_staff_token")) return;
    api.me()
      .then((restoredUser) => { setUser(restoredUser); setPublicView(false); })
      .catch(() => { localStorage.removeItem("rescue_staff_token"); setPublicView(true); });
  }, []);
  useEffect(() => {
    if (user?.role !== "admin") return undefined;
    api.staffUsers().then(setStaffAccounts).catch((accountError) => setError(accountError.message));
    api.staffRequests("pending").then(setStaffRequests).catch((requestError) => setError(requestError.message));
  }, [user]);
  useEffect(() => {
    if (user?.role !== "volunteer") return undefined;
    setVolunteerLocation({
      lat: user.lat ?? "",
      lng: user.lng ?? "",
      radius_km: user.radius_km ?? 25,
    });
    const loadAlerts = async () => {
      try {
        setVolunteerAlerts(await api.volunteerAlerts());
      } catch (alertError) {
        setError(alertError.message);
      }
    };
    loadAlerts();
    const interval = setInterval(loadAlerts, 10000);
    return () => clearInterval(interval);
  }, [user]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);
  useEffect(() => {
    if (!(menuOpen || authOpen || draft || staffProfile)) return undefined;
    document.body.classList.add("drawer-open");
    return () => document.body.classList.remove("drawer-open");
  }, [menuOpen, authOpen, draft, staffProfile]);

  const act = (fn) => async (...a) => { try { await fn(...a); await load(); } catch (e) { setError(e.message); } };
  const assign = act(api.assign), setStatus = act(api.setStatus);
  const submit = act(async (e) => { e.preventDefault(); await api.report(draft); setDraft(null); });
  const deleteIncident = async (incidentId) => {
    if (!window.confirm(`${t("Delete incident?")} #${incidentId}? ${t("This cannot be undone.")}`)) return;
    try {
      await api.deleteIncident(incidentId);
      if (selId === incidentId) setSelId(null);
      await load();
      setError("");
    } catch (deleteError) {
      setError(deleteError.message);
    }
  };

  const sel = incidents.find((i) => i.id === selId);
  const active = incidents.filter((i) => !["Resolved", "Closed"].includes(i.status));
  const free = teams.filter((t) => t.available);
  const highPriority = incidents.filter((i) => i.severity === "High" && !["Resolved", "Closed"].includes(i.status));
  const navigate = (nextView) => { setView(nextView); setMenuOpen(false); };
  const openAuth = () => { setAuthError(""); setAuthOpen(true); };
  const submitAuth = async (event) => {
    event.preventDefault(); setAuthBusy(true); setAuthError("");
    try {
      const result = await api.login({ email: authForm.email, password: authForm.password });
      localStorage.setItem("rescue_staff_token", result.token); setUser(result.user); setAuthOpen(false); setAuthForm({ name: "", email: "", password: "" }); setPublicView(false);
    } catch (authRequestError) { setAuthError(authRequestError.message); } finally { setAuthBusy(false); }
  };
  const signOut = () => { localStorage.removeItem("rescue_staff_token"); setUser(null); };
  const useVolunteerLocation = () => {
    if (!navigator.geolocation) {
      setError(t("Location access is not supported by this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setVolunteerLocation((location) => ({ ...location, lat: coords.latitude, lng: coords.longitude })),
      () => setError(t("Location access was denied.")),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };
  const updateVolunteerLocation = async (event) => {
    event.preventDefault();
    setLocationBusy(true);
    try {
      const saved = await api.volunteerLocation({
        lat: Number(volunteerLocation.lat),
        lng: Number(volunteerLocation.lng),
        radius_km: Number(volunteerLocation.radius_km),
      });
      setUser((current) => ({ ...current, ...saved }));
      setVolunteerLocation(saved);
      setError("");
      await enableAlerts();
    } catch (locationError) {
      setError(locationError.message);
    } finally {
      setLocationBusy(false);
    }
  };
  const enableAlerts = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushStatus(t("This browser doesn't support alerts."));
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushStatus(t("Browser notifications were not allowed, so alerts can't be delivered."));
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js");
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        const subscription = existing.toJSON();
        await api.pushSubscription({ endpoint: subscription.endpoint, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth });
      } else {
        const { publicKey } = await api.vapidPublicKey();
        if (!publicKey) {
          setPushStatus(t("Push alerts aren't configured on this server yet."));
          return;
        }
        const newSubscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64ToUint8Array(publicKey),
        });
        const data = newSubscription.toJSON();
        await api.pushSubscription({ endpoint: data.endpoint, p256dh: data.keys.p256dh, auth: data.keys.auth });
      }
      setPushStatus(t("Alerts are on for this browser."));
    } catch (pushError) {
      setPushStatus(t("Couldn't turn on browser alerts:") + " " + pushError.message);
    }
  };
  const reloadStaffAccounts = async () => {
    try {
      setStaffAccounts(await api.staffUsers());
    } catch (accountError) {
      setError(accountError.message);
    }
  };
  const createStaffAccount = async (event) => {
    event.preventDefault();
    setStaffBusy(true);
    try {
      await api.signup(staffForm);
      setStaffForm({ name: "", email: "", password: "", department: "", designation: "" });
      await reloadStaffAccounts();
      setError("");
    } catch (accountError) {
      setError(accountError.message);
    } finally {
      setStaffBusy(false);
    }
  };
  const deleteStaffAccount = async (account) => {
    if (!window.confirm(`${t("Delete staff account?")} ${account.email}?`)) return;
    try {
      await api.deleteStaffUser(account.id);
      await reloadStaffAccounts();
      setError("");
    } catch (accountError) {
      setError(accountError.message);
    }
  };
  const openStaffProfile = async (userId, fallbackName) => {
    setStaffProfileError("");
    setStaffProfileLoading(true);
    setStaffProfile({ name: fallbackName });
    try {
      setStaffProfile(await api.staffProfile(userId));
    } catch (profileError) {
      setStaffProfileError(profileError.message);
    } finally {
      setStaffProfileLoading(false);
    }
  };
  const closeStaffProfile = () => {
    setStaffProfile(null);
    setStaffProfileError("");
  };
  const reloadStaffRequests = async () => {
    try {
      setStaffRequests(await api.staffRequests("pending"));
    } catch (requestError) {
      setError(requestError.message);
    }
  };
  const approveStaffRequest = async (request) => {
    setStaffRequestDecisionId(request.id);
    try {
      await api.approveStaffRequest(request.id, "staff");
      await Promise.all([reloadStaffRequests(), reloadStaffAccounts()]);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setStaffRequestDecisionId(null);
    }
  };
  const rejectStaffRequest = async (request) => {
    if (!window.confirm(`${t("Reject access request from")} ${request.email}?`)) return;
    setStaffRequestDecisionId(request.id);
    try {
      await api.rejectStaffRequest(request.id);
      await reloadStaffRequests();
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setStaffRequestDecisionId(null);
    }
  };
  const navItems = [
    ["overview", "◈", t("Overview")],
    ["incidents", "!", t("Incidents")],
    ["teams", "+", t("Response teams")],
    ["sensors", "⌁", t("Sensors")],
    ["reports", "▤", t("Reports")],
    ...(user?.role === "admin" ? [["staff-accounts", "◎", t("Staff accounts")]] : []),
    ...(user ? [["volunteer-alerts", "⌖", t("Nearby requests")], ["volunteer-location", "◎", t("My location & alerts")]] : []),
  ];

  if (publicView) {
    return (
      <>
        <Landing
          onReport={() => { setPublicView(false); setPicking(true); }}
          onEnter={(nextView = "overview") => { setView(nextView); setPublicView(false); }}
          onVolunteerAuth={(volunteer) => {
            setUser(volunteer);
            setView("volunteer-alerts");
            setPublicView(false);
          }}
          onSignIn={openAuth}
          language={language}
          onLanguageChange={changeLanguage}
        />
        {authOpen && <AuthModal form={authForm} setForm={setAuthForm} onSubmit={submitAuth} onClose={() => setAuthOpen(false)} busy={authBusy} error={authError} language={language} />}
      </>
    );
  }

  return (
    <div className="app">
      {menuOpen && <button type="button" className="sidebar-backdrop" aria-label={t("Close control-room menu")} onClick={() => setMenuOpen(false)} />}
      <aside className={menuOpen ? "sidebar open" : "sidebar"}>
        <button type="button" className="brand" onClick={() => setPublicView(true)}><span>Public Rescue</span></button>
        <nav aria-label={t("Main navigation")}>
          {navItems.map(([key, icon, label]) => <button key={key} className={view === key ? "nav-item active" : "nav-item"} onClick={() => navigate(key)}><span>{icon}</span> {label}{key === "incidents" && <b>{active.length}</b>}</button>)}
        </nav>
        <div className="sidebar-foot"><small>{t("Control room")}</small><strong>{t("Live monitoring")}</strong></div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <button className={menuOpen ? "menu-button open" : "menu-button"} aria-label={t("Toggle navigation")} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><span /><span /><span /></button>
          <div>
            {user && ["staff", "admin"].includes(user.role) && <p className="welcome-note">{t(getTimeGreeting())}, {user.name}</p>}
            <p className="eyebrow">{t("District response network")}</p><h1>{t("Rescue Control Room")}</h1>
          </div>
          <LanguageToggle language={language} onChange={changeLanguage} />
          <button className={picking ? "report-button on" : "report-button"} onClick={() => { setView("overview"); setPicking(!picking); }}>
            <span>+</span>{picking ? t("Place report on map") : t("Report incident")}
          </button>
        </header>

        {error && <p className="error">{t(error)}</p>}

        {view === "overview" ? <section className="bento" aria-label={t("Rescue dashboard")}>
          <article className="metric metric-alert"><span>{t("Active incidents")}</span><strong>{active.length}</strong><small>{t("Needs attention now")}</small></article>
          <article className="metric"><span>{t("High priority")}</span><strong>{highPriority.length}</strong><small>{t("Across monitored zones")}</small></article>
          <article className="metric metric-team"><span>{t("Teams available")}</span><strong>{free.length}<em> / {teams.length}</em></strong><small>{t("Ready to deploy")}</small></article>
          <article className="map-card"><div className="card-heading"><div><p className="eyebrow">{t("Uttarakhand coverage")}</p><h2>{t("Incident map")}</h2></div><span className="live"><i /> {t("Live")}</span></div><MapContainer center={CENTER} zoom={7} className={picking ? "map picking" : "map"}>
        <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <MapClicks onPick={(p) => { if (picking) { setDraft({ type: "Landslide", description: "", contact: "", severity: "Medium", lat: p.lat, lng: p.lng }); setPicking(false); } }} />
        {incidents.map((i) => (
          <CircleMarker key={i.id} center={[i.lat, i.lng]} radius={i.id === selId ? 13 : 9}
            pathOptions={{ color: "#fff", weight: 2, fillColor: COLOR[i.status], fillOpacity: 0.95 }}
            eventHandlers={{ click: () => setSelId(i.id) }}>
            <Tooltip>{t(i.type)} · {t(i.status)}</Tooltip>
          </CircleMarker>
        ))}
        {teams.map((team) => (
        <CircleMarker key={"t" + team.id} center={[team.lat, team.lng]} radius={6}
          pathOptions={{ color: team.available ? "#2f8f5b" : "#7b8794", weight: 2, fillOpacity: 0 }}>
          <Tooltip>{team.name} ({t(team.available ? "free" : "busy")})</Tooltip>
          </CircleMarker>
        ))}
          </MapContainer></article>

          <section className="incidents-card"><div className="card-heading"><div><p className="eyebrow">{t("Response queue")}</p><h2>{t("Recent incidents")}</h2></div><span className="count-label">{incidents.length} {t("total")}</span></div>
            <ul className="list">
              {incidents.length === 0 && <li className="empty">{t("No incidents yet. Reports and sensor alerts appear here.")}</li>}
              {incidents.map((i) => <li key={i.id} className={i.id === selId ? "sel" : ""} onClick={() => setSelId(i.id)}><span className="dot" style={{ background: COLOR[i.status] }} /><div><b>{t(i.type)}</b> <small>{t(i.severity)}</small><br /><small>{t(i.status)} · {t(i.source)}</small></div><span className="arrow">›</span></li>)}
            </ul>
          </section>

          {sel && <section className="detail-card"><div className="card-heading"><div><p className="eyebrow">{t("Selected incident")}</p><h2>#{sel.id} {t(sel.type)}</h2></div><div className="detail-heading-actions"><span className="status-pill">{t(sel.status)}</span>{user?.role === "admin" && <button type="button" className="delete-account-button" onClick={() => deleteIncident(sel.id)}>{t("Delete")}</button>}</div></div>
            <p>{sel.description || "No description."}</p><p><small>{sel.lat.toFixed(4)}, {sel.lng.toFixed(4)}{sel.district && ` · ${sel.district} district (≈${sel.district_distance_km} km away)`} · Contact: {sel.contact || "n/a"}</small></p>
            {sel.status === "Reported" && user && <label>{t("Assign team")}<select defaultValue="" onChange={(e) => assign(sel.id, +e.target.value)}><option value="" disabled>{t("Choose available team")}</option>{free.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>}
            {sel.status === "Reported" && !user && <p className="staff-note">{t("Staff login is required to assign teams.")} <button type="button" onClick={() => openAuth()}>{t("Sign in")}</button></p>}
            {sel.team_id && <p>{t("Team:")} <b>{teams.find((team) => team.id === sel.team_id)?.name}</b></p>}
            {sel.status !== "Reported" && user && <div className="steps">{STATUSES.slice(2).map((status) => <button key={status} disabled={sel.status === status} onClick={() => setStatus(sel.id, status)}>{t(status)}</button>)}</div>}
            <ol className="log">{sel.log.map((entry, index) => <li key={index}>{t(entry.status)} <small>{logTimestamp(entry.time)}</small>{entry.actor_name && (entry.actor_user_id ? <button type="button" className="log-actor" onClick={() => openStaffProfile(entry.actor_user_id, entry.actor_name)}>{entry.actor_name}</button> : <span className="log-actor">{entry.actor_name}</span>)}</li>)}</ol>
          </section>}
        </section> : <section className="data-view" aria-label={`${view} ${t("view")}`}>
          <div className="view-heading"><div><p className="eyebrow">{t("Control room")}</p><h2>{navItems.find(([key]) => key === view)?.[2]}</h2></div><span className="count-label">{t("Updated live")}</span></div>
          {view === "incidents" && <div className="view-grid"><div className="data-card"><div className="card-heading"><div><p className="eyebrow">{t("All alerts")}</p><h2>{t("Incident queue")}</h2></div><span className="count-label">{incidents.length} {t("total")}</span></div><ul className="list">{incidents.map((i) => <li key={i.id} className={i.id === selId ? "sel" : ""} onClick={() => setSelId(i.id)}><span className="dot" style={{ background: COLOR[i.status] }} /><div><b>{t(i.type)}</b> <small>{t(i.severity)}</small><br /><small>{t(i.status)} · {t(i.source)}</small></div><span className="arrow">›</span></li>)}</ul></div>{sel && <IncidentDetail incident={sel} free={free} teams={teams} assign={assign} setStatus={setStatus} user={user} onLogin={() => openAuth()} onActorClick={openStaffProfile} onDelete={deleteIncident} language={language} />}</div>}
          {view === "teams" && <div className="data-card"><div className="card-heading"><div><p className="eyebrow">{t("Statewide planning roster")}</p><h2>{t("Response teams")}</h2></div><span className="count-label">{free.length} {t("available")}</span></div><p className="empty-copy">{t("Two demo response teams are listed per district. Published SDRF totals are statewide and vary by deployment; this is not an official district station roster.")}</p><div className="team-grid">{teams.map((team) => <div className="team-row" key={team.id}><span className={team.available ? "team-dot ready" : "team-dot busy"} /><div><b>{team.name}</b><small>{team.district} · {t(team.available ? "Ready to deploy" : "Currently assigned")}</small></div><span className="status-pill">{t(team.available ? "Available" : "Busy")}</span></div>)}</div></div>}
          {view === "sensors" && <div className="data-card"><div className="card-heading"><div><p className="eyebrow">{t("Statewide field monitoring")}</p><h2>{t("Connected sensors")}</h2></div><span className="count-label">{sensors.length} {t("online")}</span></div>{sensors.length === 0 ? <p className="empty-copy">{t("No sensor readings have been received yet.")}</p> : <div className="sensor-grid">{sensors.map((sensor) => <div className="sensor-row" key={sensor.sensor_id}><div><b>{sensor.sensor_id}</b><small>{sensor.district ? t(sensor.district) : t("Unassigned")} · {sensor.lat.toFixed(3)}, {sensor.lng.toFixed(3)}</small></div><span>{t("Rain")} {sensor.rainfall_mm} {t("mm")}</span><span>{t("Soil")} {sensor.soil_moisture}%</span><span className={sensor.breached ? "sensor-alert" : "sensor-ok"}>{t(sensor.breached ? "Alert" : "Normal")}</span></div>)}</div>}</div>}
          {view === "reports" && <div className="report-grid"><div className="report-stat"><span>{t("Total incidents")}</span><strong>{incidents.length}</strong><small>{t("All reported events")}</small></div><div className="report-stat"><span>{t("Resolved")}</span><strong>{incidents.filter((i) => ["Resolved", "Closed"].includes(i.status)).length}</strong><small>{t("Completed response cases")}</small></div><div className="report-stat"><span>{t("Sensor alerts")}</span><strong>{incidents.filter((i) => i.source === "sensor").length}</strong><small>{t("Automatically detected")}</small></div></div>}
          {view === "staff-accounts" && user?.role === "admin" && (
            <div className="staff-admin-grid">
              <div className="data-card">
                <div className="card-heading">
                  <div><p className="eyebrow">{t("Awaiting review")}</p><h2>{t("Pending access requests")}</h2></div>
                  <span className="count-label">{staffRequests.length} {t("pending")}</span>
                </div>
                {staffRequests.length === 0 ? (
                  <p className="empty-copy">{t('No pending requests. New "Request access" submissions from the landing page will appear here.')}</p>
                ) : (
                  <div className="staff-account-list">
                    {staffRequests.map((request) => (
                      <div className="staff-account-row" key={request.id}>
                        <div><b>{request.name}</b><small>{request.email}{request.note ? ` · ${request.note}` : ""}</small></div>
                        <span className="status-pill">{t(request.status)}</span>
                        <div className="staff-request-actions">
                          <button type="button" className="reject-button" onClick={() => rejectStaffRequest(request)} disabled={staffRequestDecisionId === request.id}>{t("Reject")}</button>
                          <button type="button" className="approve-button" onClick={() => approveStaffRequest(request)} disabled={staffRequestDecisionId === request.id}>{staffRequestDecisionId === request.id ? t("Working...") : t("Approve")}</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <form className="data-card staff-account-form" onSubmit={createStaffAccount}>
                <div className="card-heading">
                  <div><p className="eyebrow">{t("Administrator")}</p><h2>{t("Add staff account")}</h2></div>
                </div>
                <div className="staff-account-fields">
                  <label>{t("Full name")}<input required value={staffForm.name} onChange={(event) => setStaffForm({ ...staffForm, name: event.target.value })} /></label>
                  <label>{t("Email")}<input required type="email" value={staffForm.email} onChange={(event) => setStaffForm({ ...staffForm, email: event.target.value })} /></label>
                  <label>{t("Password")}<input required minLength="8" type="password" value={staffForm.password} onChange={(event) => setStaffForm({ ...staffForm, password: event.target.value })} /></label>
                  <label>{t("Department")}<input value={staffForm.department} onChange={(event) => setStaffForm({ ...staffForm, department: event.target.value })} placeholder={t("e.g. SDRF Pithoragarh")} /></label>
                  <label>{t("Designation")}<input value={staffForm.designation} onChange={(event) => setStaffForm({ ...staffForm, designation: event.target.value })} placeholder={t("e.g. Field Operator")} /></label>
                  <div className="row"><button className="on" disabled={staffBusy}>{staffBusy ? t("Creating...") : t("Create staff account")}</button></div>
                </div>
              </form>
              <div className="data-card">
                <div className="card-heading">
                  <div><p className="eyebrow">{t("Account directory")}</p><h2>{t("Staff accounts")}</h2></div>
                  <span className="count-label">{staffAccounts.filter((account) => account.role === "staff").length} {t("staff")}</span>
                </div>
                {staffAccounts.length === 0 ? (
                  <p className="empty-copy">{t("No accounts found.")}</p>
                ) : (
                  <div className="staff-account-list">
                    {staffAccounts.map((account) => (
                      <div className="staff-account-row" key={account.id}>
                        <div><b>{account.name}</b><small>{account.email}</small>{(account.department || account.designation) && <small>{[account.designation, account.department].filter(Boolean).join(" · ")}</small>}</div>
                        <span className="status-pill">{t(account.role)}</span>
                        {account.role === "staff" && (
                          <button type="button" className="delete-account-button" onClick={() => deleteStaffAccount(account)}>{t("Delete")}</button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          {view === "volunteer-alerts" && <div className="view-grid"><div className="data-card"><div className="card-heading"><div><p className="eyebrow">{t("Your active radius")}</p><h2>{t("Nearby incident requests")}</h2></div><span className="count-label">{volunteerAlerts.length} {t("nearby")}</span></div>{volunteerAlerts.length === 0 ? <p className="empty-copy">{t("No active incidents are currently inside your alert radius.")}</p> : <ul className="list">{volunteerAlerts.map((alert) => <li key={alert.id}><span className="dot" style={{ background: COLOR[alert.status] }} /><div><b>#{alert.id} {t(alert.type)}</b><small> · {t(alert.severity)} · {alert.distance_km} {t("km away")}</small><br /><small>{t(alert.status)} · {alert.description || t("No description")}</small></div></li>)}</ul>}</div></div>}
          {view === "volunteer-location" && <form className="data-card volunteer-location-form" onSubmit={updateVolunteerLocation}><div className="card-heading"><div><p className="eyebrow">{t("Alert settings")}</p><h2>{t("My location & alerts")}</h2></div></div><p className="empty-copy">{t("Anyone on this screen — staff, admin, or volunteer — gets a browser alert the moment a new incident is reported inside their radius.")}</p><div className="volunteer-location-fields"><button type="button" className="location-button" onClick={useVolunteerLocation}>{t("Use my current location")}</button><label>{t("Latitude")}<input required type="number" step="any" min="-90" max="90" value={volunteerLocation.lat} onChange={(event) => setVolunteerLocation({ ...volunteerLocation, lat: event.target.value })} /></label><label>{t("Longitude")}<input required type="number" step="any" min="-180" max="180" value={volunteerLocation.lng} onChange={(event) => setVolunteerLocation({ ...volunteerLocation, lng: event.target.value })} /></label><label>{t("Alert radius (km)")}<input required type="number" min="1" max="500" value={volunteerLocation.radius_km} onChange={(event) => setVolunteerLocation({ ...volunteerLocation, radius_km: event.target.value })} /></label>{pushStatus && <p className="empty-copy">{t(pushStatus)}</p>}<div className="row"><button type="button" onClick={enableAlerts}>{t("Enable browser alerts")}</button><button className="on" disabled={locationBusy}>{locationBusy ? t("Saving...") : t("Save location")}</button></div></div></form>}
        </section>}
      </main>

      {authOpen && <AuthModal form={authForm} setForm={setAuthForm} onSubmit={submitAuth} onClose={() => setAuthOpen(false)} busy={authBusy} error={authError} language={language} />}

      {staffProfile && (
        <div className="modal" onClick={closeStaffProfile}>
          <div className="auth-form staff-profile-card" onClick={(event) => event.stopPropagation()}>
            <p className="eyebrow">{t("Staff member")}</p>
            <h2>{staffProfile.name}</h2>
            {staffProfileLoading && <p className="empty-copy">{t("Loading profile...")}</p>}
            {staffProfileError && <p className="auth-error">{staffProfileError}</p>}
            {!staffProfileLoading && !staffProfileError && (
              <dl className="staff-profile-fields">
                <div><dt>{t("Role")}</dt><dd>{t(staffProfile.role || "—")}</dd></div>
                <div><dt>{t("Designation")}</dt><dd>{staffProfile.designation || t("Not set")}</dd></div>
                <div><dt>{t("Department")}</dt><dd>{staffProfile.department || t("Not set")}</dd></div>
                {staffProfile.email && <div><dt>{t("Email")}</dt><dd>{staffProfile.email}</dd></div>}
              </dl>
            )}
            <div className="row"><button type="button" className="on" onClick={closeStaffProfile}>{t("Close")}</button></div>
          </div>
        </div>
      )}

      {draft && (
        <div className="modal" onClick={() => setDraft(null)}>
          <form onClick={(e) => e.stopPropagation()} onSubmit={submit}>
            <h2>{t("Report incident")}</h2>
            <label>{t("Type")}<select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>{TYPES.map((type) => <option key={type} value={type}>{t(type)}</option>)}</select></label>
            <label>{t("Severity")}<select value={draft.severity} onChange={(e) => setDraft({ ...draft, severity: e.target.value })}>{["Low", "Medium", "High"].map((severity) => <option key={severity} value={severity}>{t(severity)}</option>)}</select></label>
            <label>{t("What happened")}<textarea rows="3" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            <label>{t("Contact number")}<input value={draft.contact} onChange={(e) => setDraft({ ...draft, contact: e.target.value })} /></label>
            <small>{t("Location:")} {draft.lat.toFixed(4)}, {draft.lng.toFixed(4)}</small>
            <div className="row"><button type="button" onClick={() => setDraft(null)}>{t("Cancel")}</button><button className="on">{t("Send report")}</button></div>
          </form>
        </div>
      )}
    </div>
  );
}