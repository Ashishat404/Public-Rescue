import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import { api } from "./api";
import { LanguageToggle, translate } from "./i18n";

const DISTRICT_COUNT = 13;
const DISTRICTS = [
  ["Almora", 29.5971, 79.6591], ["Bageshwar", 29.8383, 79.7716], ["Chamoli", 30.401, 79.321],
  ["Champawat", 29.336, 80.091], ["Dehradun", 30.3165, 78.0322], ["Haridwar", 29.9457, 78.1642],
  ["Nainital", 29.3919, 79.4542], ["Pauri Garhwal", 30.146, 78.779], ["Pithoragarh", 29.5828, 80.2182],
  ["Rudraprayag", 30.2844, 78.9811], ["Tehri Garhwal", 30.378, 78.48], ["Udham Singh Nagar", 28.974, 79.397],
  ["Uttarkashi", 30.7268, 78.4354],
];

function VolunteerArrow() {
  // Looping squiggle-to-arrowhead, same device as the reference nav link:
  // the path stays put, only the arrowhead nudges forward and back.
  return (
    <svg className="volunteer-arrow" width="42" height="24" viewBox="0 0 42 24" fill="none" aria-hidden="true">
      <path d="M1.5 16.5c5.5-8.5 11-13.2 17.2-12.8 6.5.4 9.3 7 5.2 11.6-3.7 4.1-11.7 2.8-12-3.1-.3-5.3 6.6-9.2 13.2-7.9 5.5 1.1 9.4 3.4 14.2 6.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <g className="volunteer-arrow-head">
        <path d="M34.5 6.8 40.5 11l-6 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </g>
    </svg>
  );
}

const WHAT_WE_DO = [
  {
    title: "Citizen reporting",
    body: "Anyone can drop a pin on the map and report a landslide, flood, cloudburst or road blockage in seconds, no login needed.",
  },
  {
    title: "Live sensor network",
    body: "Rainfall, soil-moisture and river-level sensors across hill and rural blocks raise an incident automatically the moment a threshold is crossed, often before a single call comes in.",
  },
  {
    title: "Coordinated response",
    body: "District control rooms see every incident the moment it's raised, assign the nearest response team, and track it through a 6-stage pipeline from Reported to Resolved.",
  },
];

const EMERGENCY_NUMBERS = [
  { label: "National Emergency Number", value: "112" },
  { label: "Uttarakhand State Emergency Operation Centre (toll-free)", value: "1070" },
  { label: "State EOC (landline)", value: "0135-2710334" },
  { label: "District Emergency Operation Centre", value: "1077" },
  { label: "Ambulance", value: "108" },
  { label: "Fire", value: "101" },
  { label: "Police", value: "100" },
];

const FUND_ALLOCATION = [
  { label: "Sensor network & equipment upkeep", pct: 40 },
  { label: "Field team training & rescue gear", pct: 30 },
  { label: "Emergency relief kits for affected families", pct: 20 },
  { label: "Platform & day-to-day operations", pct: 10 },
];

export default function Landing({ onReport, onEnter, onVolunteerAuth, onSignIn, language, onLanguageChange }) {
  const t = (text) => translate(text, language);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [staffRequestOpen, setStaffRequestOpen] = useState(false);
  const [staffRequestBusy, setStaffRequestBusy] = useState(false);
  const [staffRequestError, setStaffRequestError] = useState("");
  const [staffRequestDone, setStaffRequestDone] = useState(false);
  const [staffRequestForm, setStaffRequestForm] = useState({ name: "", email: "", password: "", note: "" });
  const [volunteerOpen, setVolunteerOpen] = useState(false);
  const [volunteerMode, setVolunteerMode] = useState("signup");
  const [volunteerBusy, setVolunteerBusy] = useState(false);
  const [volunteerError, setVolunteerError] = useState("");
  const [volunteerForm, setVolunteerForm] = useState({
    name: "", email: "", password: "", lat: "", lng: "", radius_km: 25,
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!volunteerOpen) return undefined;
    document.body.classList.add("drawer-open");
    return () => document.body.classList.remove("drawer-open");
  }, [volunteerOpen]);

  useEffect(() => {
    if (!staffRequestOpen) return undefined;
    document.body.classList.add("drawer-open");
    return () => document.body.classList.remove("drawer-open");
  }, [staffRequestOpen]);

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setVolunteerError(t("Location access is not supported by this browser."));
      return;
    }
    setVolunteerError("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setVolunteerForm((form) => ({ ...form, lat: coords.latitude, lng: coords.longitude })),
      () => setVolunteerError(t("Location access was denied. Enter a location manually.")),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const base64ToUint8Array = (base64) => {
    const padding = "=".repeat((4 - base64.length % 4) % 4);
    const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
  };

  const enablePush = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return;
      const registration = await navigator.serviceWorker.register("/sw.js");
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        const subscription = existing.toJSON();
        await api.pushSubscription({
          endpoint: subscription.endpoint,
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        });
        return;
      }
      const { publicKey } = await api.vapidPublicKey();
      if (!publicKey) return;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64ToUint8Array(publicKey),
      });
      const data = subscription.toJSON();
      await api.pushSubscription({
        endpoint: data.endpoint,
        p256dh: data.keys.p256dh,
        auth: data.keys.auth,
      });
    } catch (pushError) {
      console.warn("Browser push setup failed:", pushError);
    }
  };

  const submitVolunteer = async (event) => {
    event.preventDefault();
    setVolunteerBusy(true);
    setVolunteerError("");
    try {
      let result;
      if (volunteerMode === "signup") {
        result = await api.volunteerSignup({
          name: volunteerForm.name,
          email: volunteerForm.email,
          password: volunteerForm.password,
          lat: Number(volunteerForm.lat),
          lng: Number(volunteerForm.lng),
          radius_km: Number(volunteerForm.radius_km),
        });
      } else {
        result = await api.login({
          email: volunteerForm.email,
          password: volunteerForm.password,
        });
        if (result.user.role !== "volunteer") throw new Error(t("This account is not a volunteer account."));
      }
      localStorage.setItem("rescue_staff_token", result.token);
      setVolunteerOpen(false);
      onVolunteerAuth(result.user);
      await enablePush();
    } catch (error) {
      setVolunteerError(error.message);
    } finally {
      setVolunteerBusy(false);
    }
  };

  const submitStaffRequest = async (event) => {
    event.preventDefault();
    setStaffRequestBusy(true);
    setStaffRequestError("");
    try {
      await api.requestStaffAccess(staffRequestForm);
      setStaffRequestDone(true);
    } catch (error) {
      setStaffRequestError(error.message);
    } finally {
      setStaffRequestBusy(false);
    }
  };

  const closeStaffRequest = () => {
    setStaffRequestOpen(false);
    setStaffRequestDone(false);
    setStaffRequestError("");
    setStaffRequestForm({ name: "", email: "", password: "", note: "" });
  };

  return (
    <div className="landing" id="home">
      <header className={scrolled ? "landing-nav scrolled" : "landing-nav"}>
        <div className="landing-menu">
          <button
            type="button"
            className={menuOpen ? "hamburger open" : "hamburger"}
            aria-label={t("Open control-room menu")}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
            <span />
            <span />
          </button>
          {menuOpen && (
            <nav className="landing-menu-panel" aria-label={t("Control room features")}>
              <button type="button" onClick={() => { setMenuOpen(false); onEnter("overview"); }}><span>◈</span>{t("Overview")}</button>
              <button type="button" onClick={() => { setMenuOpen(false); onEnter("incidents"); }}><span>!</span>{t("Incidents")}</button>
              <button type="button" onClick={() => { setMenuOpen(false); onEnter("teams"); }}><span>▦</span>{t("Response teams")}</button>
              <button type="button" onClick={() => { setMenuOpen(false); onEnter("sensors"); }}><span>⌁</span>{t("Sensors")}</button>
              <button type="button" onClick={() => { setMenuOpen(false); onEnter("reports"); }}><span>▤</span>{t("Reports")}</button>
              <div className="landing-menu-divider" />
              <button type="button" onClick={() => { setMenuOpen(false); onSignIn(); }}><span>→</span>{t("Sign in")}</button>
              <button type="button" onClick={() => { setMenuOpen(false); setStaffRequestError(""); setStaffRequestOpen(true); }}><span>+</span>{t("Request staff access")}</button>
            </nav>
          )}
        </div>
        <div className="landing-brand"><span>Public Rescue</span></div>
        <button type="button" className="volunteer-link" onClick={() => { setVolunteerError(""); setVolunteerOpen(true); }}>
          <VolunteerArrow />
          {t("Become a volunteer")}
        </button>
        <nav className="landing-links" aria-label={t("Primary")}>
          <a href="#home">{t("Home")}</a>
          <a href="#about">{t("About")}</a>
          <a href="#contact">{t("Contact")}</a>
          <a href="#donate">{t("Donate")}</a>
        </nav>
        <div className="landing-nav-actions">
          <button type="button" className="link-button" onClick={() => { setStaffRequestError(""); setStaffRequestOpen(true); }}>{t("Request access")}</button>
          <button type="button" className="link-button on" onClick={onSignIn}>{t("Sign in")}</button>
          <LanguageToggle language={language} onChange={onLanguageChange} />
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">{t("District response network · Uttarakhand")}</p>
          <h1>{t("When the hills turn dangerous, minutes decide outcomes.")}</h1>
          <p className="hero-sub">
            {t("Public Rescue links citizens, field sensors and district response teams across Uttarakhand's hill and rural blocks, so a landslide, flash flood or cloudburst gets a team moving before it becomes a tragedy.")}
          </p>
          <div className="hero-actions">
            <button type="button" className="hero-cta primary" onClick={onReport}>{t("Report an incident")}</button>
          </div>
          <dl className="hero-stats">
            <div><dt>{DISTRICT_COUNT}</dt><dd>{t("districts monitored")}</dd></div>
            <div><dt>24/7</dt><dd>{t("sensor network")}</dd></div>
            <div><dt>6</dt><dd>{t("response pipeline")}</dd></div>
          </dl>
        </div>
      </section>

      <section className="landing-map-section" id="coverage">
        <div className="landing-map-copy">
          <p className="eyebrow">{t("Statewide coverage")}</p>
          <h2>{t("One view for every district response team.")}</h2>
          <p className="section-sub">{t("Explore the Uttarakhand response network. Public users can report an incident from the map, while control-room teams coordinate the response from the dashboard.")}</p>
          <div className="feature-links" aria-label={t("Public Rescue features")}>
            <a href="#about"><span>01</span><strong>{t("Overview")}</strong><small>{t("How Public Rescue connects people, sensors and teams")}</small></a>
            <a href="#contact"><span>02</span><strong>{t("Incidents")}</strong><small>{t("Report a danger location without creating an account")}</small></a>
            <a href="#coverage"><span>03</span><strong>{t("District network")}</strong><small>{t("View coverage across all 13 Uttarakhand districts")}</small></a>
          </div>
        </div>
        <MapContainer center={[30.15, 79.25]} zoom={7} scrollWheelZoom={false} className="landing-map">
          <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {DISTRICTS.map(([name, lat, lng]) => <CircleMarker key={name} center={[lat, lng]} radius={6} pathOptions={{ color: "#fff", weight: 2, fillColor: "#c8321e", fillOpacity: 0.9 }}><Tooltip>{t(name)} · {t("district response coverage")}</Tooltip></CircleMarker>)}
        </MapContainer>
      </section>

      <section id="about" className="landing-section">
        <div className="landing-section-inner">
          <p className="eyebrow">{t("What we do")}</p>
          <h2>{t("From the first sign of danger to a team on the ground.")}</h2>
          <p className="section-sub">{t("Public Rescue is a disaster-response platform built for Uttarakhand's hill and rural blocks, where a landslide-blocked road or a sudden cloudburst can cut a village off from help in minutes. It connects three things that usually don't talk to each other: the people on the ground, the sensors watching the terrain, and the teams who respond.")}</p>
          <div className="about-grid">
            {WHAT_WE_DO.map((item) => (
              <div className="about-card" key={item.title}>
                <h3>{t(item.title)}</h3>
                <p>{t(item.body)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" className="landing-section landing-section-alt">
        <div className="landing-section-inner">
          <p className="eyebrow">{t("Contact · Emergency numbers")}</p>
          <h2>{t("In an emergency, call first — these numbers reach help fastest..")}</h2>
          <p className="section-sub">{t("This platform supports district response coordination. For an immediate, life-threatening emergency, use the numbers below first.")}</p>
          <ul className="numbers-list">
            {EMERGENCY_NUMBERS.map((n) => (
              <li key={n.label}>
                <span>{t(n.label)}</span>
                <a href={`tel:${n.value.replace(/[^\d]/g, "")}`}>{n.value}</a>
              </li>
            ))}
          </ul>
          <p className="numbers-note">{t("Numbers sourced from the Uttarakhand State Disaster Management Authority. Please verify with your local district office, as helpline numbers can change.")}</p>
        </div>
      </section>

      <section id="donate" className="landing-section">
        <div className="landing-section-inner">
          <p className="eyebrow">{t("Donate")}</p>
          <h2>{t("What a contribution to Public Rescue actually funds.")}</h2>
          <p className="section-sub">{t("We run on a mix of field equipment, trained volunteers and always-on infrastructure. Here's roughly how a typical contribution is put to use.")} <em>{t("(Sample figures — swap in your organisation's real, audited breakdown before this goes live.)")}</em></p>
          <div className="fund-bars">
            {FUND_ALLOCATION.map((f) => (
              <div className="fund-row" key={f.label}>
                <div className="fund-row-top"><span>{t(f.label)}</span><span>{f.pct}%</span></div>
                <div className="fund-bar"><div className="fund-bar-fill" style={{ width: `${f.pct}%` }} /></div>
              </div>
            ))}
          </div>
          <button type="button" className="hero-cta primary" disabled title={t("Payment gateway not connected yet")}>
            {t("Donate now")}
          </button>
          <p className="numbers-note">{t("Online payments aren't connected yet — this button is a placeholder.")}</p>
        </div>
      </section>

      {volunteerOpen && (
        <div className="modal" onClick={() => setVolunteerOpen(false)}>
          <form className="auth-form" onClick={(event) => event.stopPropagation()} onSubmit={submitVolunteer}>
            <p className="eyebrow">{t("Volunteer network")}</p>
            <h2>{t(volunteerMode === "signup" ? "Sign up as a volunteer" : "Volunteer sign in")}</h2>
            {volunteerMode === "signup" && (
              <label>{t("Full name")}<input required value={volunteerForm.name} onChange={(event) => setVolunteerForm({ ...volunteerForm, name: event.target.value })} /></label>
            )}
            <label>{t("Email")}<input required type="email" value={volunteerForm.email} onChange={(event) => setVolunteerForm({ ...volunteerForm, email: event.target.value })} /></label>
            <label>{t("Password")}<input required minLength="8" type="password" value={volunteerForm.password} onChange={(event) => setVolunteerForm({ ...volunteerForm, password: event.target.value })} /></label>
            {volunteerMode === "signup" && (
              <>
                <div className="row"><button type="button" onClick={useCurrentLocation}>{t("Use my current location")}</button></div>
                <label>{t("Latitude")}<input required type="number" step="any" min="-90" max="90" value={volunteerForm.lat} onChange={(event) => setVolunteerForm({ ...volunteerForm, lat: event.target.value })} /></label>
                <label>{t("Longitude")}<input required type="number" step="any" min="-180" max="180" value={volunteerForm.lng} onChange={(event) => setVolunteerForm({ ...volunteerForm, lng: event.target.value })} /></label>
                <label>{t("Alert radius (km)")}<input required type="number" min="1" max="500" value={volunteerForm.radius_km} onChange={(event) => setVolunteerForm({ ...volunteerForm, radius_km: event.target.value })} /></label>
              </>
            )}
            {volunteerError && <p className="auth-error">{t(volunteerError)}</p>}
            <button type="button" className="auth-switch" onClick={() => { setVolunteerError(""); setVolunteerMode(volunteerMode === "signup" ? "login" : "signup"); }}>
              {t(volunteerMode === "signup" ? "Already a volunteer? Sign in" : "New volunteer? Create an account")}
            </button>
            <div className="row"><button type="button" onClick={() => setVolunteerOpen(false)}>{t("Cancel")}</button><button className="on" disabled={volunteerBusy}>{volunteerBusy ? t("Please wait...") : t(volunteerMode === "signup" ? "Sign up" : "Sign in")}</button></div>
          </form>
        </div>
      )}

      {staffRequestOpen && (
        <div className="modal" onClick={closeStaffRequest}>
          <form className="auth-form" onClick={(event) => event.stopPropagation()} onSubmit={submitStaffRequest}>
            <p className="eyebrow">{t("Staff access")}</p>
            <h2>{t("Request control-room access")}</h2>
            {staffRequestDone ? (
              <>
                <p>{t("Thanks — your request has been sent to an administrator for review. You'll be able to sign in once it's approved.")}</p>
                <div className="row"><button type="button" className="on" onClick={closeStaffRequest}>{t("Close")}</button></div>
              </>
            ) : (
              <>
                <label>{t("Full name")}<input required value={staffRequestForm.name} onChange={(event) => setStaffRequestForm({ ...staffRequestForm, name: event.target.value })} /></label>
                <label>{t("Work email")}<input required type="email" value={staffRequestForm.email} onChange={(event) => setStaffRequestForm({ ...staffRequestForm, email: event.target.value })} /></label>
                <label>{t("Password")}<input required minLength="8" type="password" value={staffRequestForm.password} onChange={(event) => setStaffRequestForm({ ...staffRequestForm, password: event.target.value })} /></label>
                <label>{t("District / team (optional)")}<input value={staffRequestForm.note} onChange={(event) => setStaffRequestForm({ ...staffRequestForm, note: event.target.value })} /></label>
                {staffRequestError && <p className="auth-error">{t(staffRequestError)}</p>}
                <div className="row"><button type="button" onClick={closeStaffRequest}>{t("Cancel")}</button><button className="on" disabled={staffRequestBusy}>{staffRequestBusy ? t("Sending...") : t("Send request")}</button></div>
              </>
            )}
          </form>
        </div>
      )}
    </div>
  );
}