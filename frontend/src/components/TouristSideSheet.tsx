"use client";

import React, { useState } from "react";
import {
  CloudRain,
  ExternalLink,
  Lock,
  PhoneCall,
  ShieldCheck,
  Thermometer,
  Wind,
} from "lucide-react";
import { createManagedIncident } from "@/lib/api";
import type {
  DestinationProfile,
  Incident,
  PrdSafetyZone,
  RoadCondition,
  SafeZone,
  SafetyOverview,
} from "@/lib/types";
import { RiskBand } from "./SafetyScoreRing";

interface TouristSideSheetProps {
  overview: SafetyOverview | null;
  destination: DestinationProfile | null;
  zones: PrdSafetyZone[];
  roads: RoadCondition[];
  safeZones: SafeZone[];
  incidents: Incident[];
  onRefresh: () => void;
}

export const TouristSideSheet: React.FC<TouristSideSheetProps> = ({
  overview,
  destination,
  zones,
  roads,
  safeZones,
  incidents,
  onRefresh,
}) => {
  const [tab, setTab] = useState<"overview" | "alerts" | "report">("overview");
  const [consentShare, setConsentShare] = useState(false);
  const [cat, setCat] = useState("road_accident");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");

  const zoneTone = (lvl: string) => {
    if (lvl === "High") return "var(--critical)";
    if (lvl === "Moderate") return "var(--caution)";
    if (lvl === "Safe") return "var(--safe)";
    return "var(--telemetry)";
  };

  const roadTone = (status: string) => {
    if (status === "open") return "var(--safe)";
    if (status === "congested") return "var(--caution)";
    return "var(--critical)";
  };

  const severityTone = (sev: number) => {
    if (sev >= 7) return "var(--critical)";
    if (sev >= 5) return "var(--elevated)";
    if (sev >= 3) return "var(--caution)";
    return "var(--telemetry)";
  };

  const hazard = overview?.weather.hazard_level ?? "low";
  const hazardPill = hazard === "severe" || hazard === "high" ? "pill-critical" : hazard === "moderate" ? "pill-caution" : "pill-safe";

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination || title.trim().length < 4) return;
    setSubmitting(true);
    setFeedback("");
    try {
      await createManagedIncident({
        destination_id: destination.id,
        zone_id: zones[0]?.id ?? null,
        category: cat,
        title: title.trim(),
        description: desc.trim(),
        reporting_source: "tourist",
        lat: overview?.location.lat ?? destination.center_lat,
        lon: overview?.location.lon ?? destination.center_lon,
        severity: 6,
      });
      setTitle("");
      setDesc("");
      setFeedback("Report sent to the control room. It shows as unverified until a responder confirms it.");
      onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not submit incident.");
    } finally {
      setSubmitting(false);
    }
  };

  const tabLabels = { overview: "Around you", alerts: "Alerts", report: "Report" } as const;

  return (
    <aside aria-label="Tourist safety panel" className="ag-panel">
      <header className="ag-panel-head">
        <div className="ag-place">
          <h1>{overview?.location.city || "Bengaluru"}</h1>
          {destination && <span className="ag-place-meta">{destination.destination_type}</span>}
        </div>
        <p className="ag-brief">
          {overview?.ai_brief || "Checking weather, zones and local reports for this destination."}
        </p>

        <RiskBand score={overview?.safety_score ?? 84} riskLevel={overview?.risk_level ?? "Safe"} />

        <div className="ag-tabs" role="tablist" aria-label="Panel sections">
          {(["overview", "alerts", "report"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {tabLabels[t]}
              {t === "alerts" && incidents.length > 0 && <span className="ag-count">{incidents.length}</span>}
            </button>
          ))}
        </div>
      </header>

      <div className="ag-panel-body scroll-area" role="tabpanel">
        {tab === "overview" && (
          <>
            <dl className="ag-weather" aria-label="Current weather">
              <div>
                <dt><Thermometer size={13} style={{ color: "var(--telemetry)" }} /> Temperature</dt>
                <dd>{overview?.weather.temperature_c ?? "--"}<small>°C</small></dd>
              </div>
              <div>
                <dt><Wind size={13} style={{ color: "var(--telemetry)" }} /> Gusts</dt>
                <dd>{overview?.weather.wind_gusts_kmh ?? "--"}<small>km/h</small></dd>
              </div>
              <div>
                <dt><CloudRain size={13} style={{ color: "var(--telemetry)" }} /> Rain</dt>
                <dd>{overview?.weather.precipitation_mm ?? "--"}<small>mm</small></dd>
              </div>
            </dl>
            {overview?.weather.advisory && (
              <p className="ag-row-text" style={{ marginTop: 10 }}>
                <span className={`pill-badge ${hazardPill}`} style={{ marginRight: 8 }}>
                  {hazard} weather risk
                </span>
                {overview.weather.advisory}
              </p>
            )}

            <h2 className="ag-section">Safety zones</h2>
            <ul className="ag-list">
              {zones.length === 0 && <li className="ag-empty">No zones are mapped for this destination yet.</li>}
              {zones.map((z) => (
                <li key={z.id} className="ag-row" style={{ ["--tone" as string]: zoneTone(z.risk_level) }}>
                  <div className="ag-row-top">
                    <span className="ag-row-title">{z.name}</span>
                    <span className="tabular-mono" style={{ fontSize: 13, fontWeight: 700, color: zoneTone(z.risk_level) }}>
                      {z.risk_level} · {z.risk_score}
                    </span>
                  </div>
                  <p className="ag-row-text">{z.advisory}</p>
                </li>
              ))}
            </ul>

            <h2 className="ag-section">Roads</h2>
            {roads.length === 0 ? (
              <p className="ag-row-text">No closures or delays reported.</p>
            ) : (
              <ul className="ag-list">
                {roads.map((r) => (
                  <li key={r.id} className="ag-row" style={{ ["--tone" as string]: roadTone(r.status) }}>
                    <div className="ag-row-top">
                      <span className="ag-row-title">{r.road_name}</span>
                      <span className="tabular-mono" style={{ fontSize: 13, fontWeight: 700, color: roadTone(r.status), textTransform: "capitalize" }}>
                        {r.status}
                      </span>
                    </div>
                    <p className="ag-row-text">{r.reason}</p>
                  </li>
                ))}
              </ul>
            )}

            <h2 className="ag-section">Help nearby</h2>
            <ul className="ag-list">
              {safeZones.length === 0 && <li className="ag-empty">No hospitals or police posts found within range.</li>}
              {safeZones.map((sz) => (
                <li key={sz.id} className="ag-row" style={{ ["--tone" as string]: "var(--safe)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="ag-row-title" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sz.name}</div>
                    <div className="ag-row-meta" style={{ textTransform: "capitalize" }}>
                      {sz.facility_type.replace("_", " ")}{sz.distance_km !== null && sz.distance_km !== undefined ? `, ${sz.distance_km} km away` : ""}
                    </div>
                  </div>
                  <a href={`tel:${sz.phone}`} className="btn-apple" style={{ textDecoration: "none", flexShrink: 0 }} aria-label={`Call ${sz.name}`}>
                    <PhoneCall size={14} /> Call
                  </a>
                </li>
              ))}
            </ul>
          </>
        )}

        {tab === "alerts" && (
          <>
            {incidents.length === 0 ? (
              <div className="ag-empty">
                <ShieldCheck size={22} style={{ color: "var(--safe)", marginBottom: 8 }} />
                <strong>No active alerts</strong>
                We check news, weather and seismic feeds every few minutes. Anything nearby will show up here.
              </div>
            ) : (
              <ul className="ag-list" style={{ marginTop: 8 }}>
                {incidents.map((inc) => (
                  <li key={inc.id} className="ag-row" style={{ ["--tone" as string]: severityTone(inc.severity) }}>
                    <div className="ag-row-top">
                      <span className="ag-row-meta" style={{ marginTop: 0 }}>{inc.source_name}</span>
                      <span className="tabular-mono" style={{ fontSize: 12.5, fontWeight: 700, color: severityTone(inc.severity) }}>
                        Severity {inc.severity}/10
                      </span>
                    </div>
                    <div className="ag-row-title" style={{ marginTop: 4 }}>{inc.title}</div>
                    <p className="ag-row-text"><strong style={{ color: "var(--bone)", fontWeight: 600 }}>What to do: </strong>{inc.tourist_action}</p>
                    {inc.url && (
                      <div className="ag-row-meta">
                        <a href={inc.url} target="_blank" rel="noopener noreferrer" className="ag-link">
                          Read source <ExternalLink size={12} />
                        </a>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {tab === "report" && (
          <>
            <div className="ag-switch">
              <div>
                <div className="ag-row-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Lock size={14} style={{ color: "var(--safe)" }} /> Share my location with responders
                </div>
                <p>Off by default. Your location is only stored if you turn this on or send an SOS.</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={consentShare}
                aria-label="Share my location with responders"
                className="ag-toggle"
                onClick={() => setConsentShare((v) => !v)}
              />
            </div>

            <form onSubmit={handleReport}>
              <h2 className="ag-section" style={{ marginTop: 20 }}>Report a hazard</h2>
              <div className="ag-field">
                <label htmlFor="rep-cat">What happened</label>
                <select id="rep-cat" className="input-apple" value={cat} onChange={(e) => setCat(e.target.value)}>
                  <option value="road_accident">Road accident or blockage</option>
                  <option value="medical">Medical emergency</option>
                  <option value="crowd_emergency">Overcrowding or stampede risk</option>
                  <option value="natural_hazard">Weather, flooding or landslide</option>
                  <option value="tourist_distress">Tourist in distress</option>
                  <option value="other">Something else</option>
                </select>
              </div>
              <div className="ag-field">
                <label htmlFor="rep-title">Short title</label>
                <input
                  id="rep-title"
                  className="input-apple"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Flooded road near the market"
                  required
                  minLength={4}
                />
              </div>
              <div className="ag-field">
                <label htmlFor="rep-desc">Details (optional)</label>
                <textarea
                  id="rep-desc"
                  className="input-apple"
                  rows={3}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="What did you see, and where exactly?"
                />
              </div>
              <button
                type="submit"
                className="btn-apple btn-apple-primary"
                style={{ width: "100%", marginTop: 16 }}
                disabled={submitting || title.trim().length < 4}
              >
                {submitting ? "Sending…" : "Send report"}
              </button>
              {feedback && (
                <p role="status" className="ag-row-text" style={{ color: "var(--bone)", marginTop: 12 }}>
                  {feedback}
                </p>
              )}
            </form>
          </>
        )}
      </div>
    </aside>
  );
};
