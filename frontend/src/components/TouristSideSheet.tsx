"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CloudRain,
  Navigation,
  PhoneCall,
  ShieldCheck,
  Thermometer,
  Wind,
  Lock,
  ExternalLink,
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
import { SafetyScoreRing } from "./SafetyScoreRing";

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

  const zonePill = (lvl: string) => {
    if (lvl === "High") return "pill-critical";
    if (lvl === "Moderate") return "pill-caution";
    if (lvl === "Safe") return "pill-safe";
    return "pill-telemetry";
  };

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
      setFeedback("Report submitted to Authority Control Room for verification.");
      onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not submit incident.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside
      aria-label="Tourist safety side panel"
      className="gm-floating-dark"
      style={{
        width: "100%",
        height: "100%",
        borderRadius: 20,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* Header Summary */}
      <div style={{ padding: "16px 18px 12px", borderBottom: "1px solid var(--border-hairline)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <SafetyScoreRing
            score={overview?.safety_score ?? 84}
            riskLevel={overview?.risk_level ?? "Safe"}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
              <span style={{ fontSize: 16, fontWeight: 700 }}>{overview?.location.city || "Bengaluru"}</span>
              {destination && (
                <span className="pill-badge pill-telemetry" style={{ textTransform: "capitalize", fontSize: 10.5 }}>
                  {destination.destination_type}
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
              {overview?.ai_brief || "Evaluating real-time zones, weather, and regional feeds..."}
            </p>
          </div>
        </div>

        {/* Sub-tabs */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, marginTop: 12 }}>
          {(["overview", "alerts", "report"] as const).map((t) => {
            const active = tab === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className="btn-apple"
                style={{
                  padding: "7px 8px",
                  fontSize: 12,
                  textTransform: "capitalize",
                  background: active ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.04)",
                  borderColor: active ? "var(--border-strong)" : "var(--border-hairline)",
                }}
              >
                {t === "overview" ? "Zones & Routes" : t === "alerts" ? `Alerts (${incidents.length})` : "Report & Privacy"}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="scroll-area" style={{ flex: 1, padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        {tab === "overview" && (
          <>
            {/* Weather Strip */}
            <div className="glass-subcard" style={{ padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>Open-Meteo Weather</span>
                <span className={`pill-badge ${overview?.weather.hazard_level === "high" || overview?.weather.hazard_level === "severe" ? "pill-critical" : "pill-safe"}`} style={{ fontSize: 10.5, textTransform: "uppercase" }}>
                  {overview?.weather.hazard_level ?? "low"} risk
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Thermometer size={13} style={{ color: "var(--telemetry)" }} />
                  <span className="tabular-mono">{overview?.weather.temperature_c ?? "--"}°C</span>
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Wind size={13} style={{ color: "var(--safe)" }} />
                  <span className="tabular-mono">{overview?.weather.wind_gusts_kmh ?? "--"} km/h</span>
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <CloudRain size={13} style={{ color: "var(--caution)" }} />
                  <span className="tabular-mono">{overview?.weather.precipitation_mm ?? "--"} mm</span>
                </span>
              </div>
            </div>

            {/* Geographical Zones (0-29 Safe, 30-59 Moderate, 60-100 High) */}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Destination Safety Zones
            </div>
            {zones.map((z) => (
              <div key={z.id} className="glass-subcard" style={{ padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{z.name}</span>
                  <span className={`pill-badge ${zonePill(z.risk_level)} tabular-mono`} style={{ fontSize: 10.5 }}>
                    {z.risk_level} ({z.risk_score})
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.4 }}>{z.advisory}</div>
              </div>
            ))}

            {/* Road & Safer Route Guidance */}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 4 }}>
              Road Conditions &amp; Route Advisories
            </div>
            {roads.length === 0 ? (
              <div className="glass-subcard" style={{ padding: 11, fontSize: 12, color: "var(--text-secondary)" }}>
                No road closures reported in this destination.
              </div>
            ) : (
              roads.map((r) => (
                <div key={r.id} className="glass-subcard" style={{ padding: 11 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <Navigation size={12} style={{ color: "var(--telemetry)" }} /> {r.road_name}
                    </span>
                    <span className={`pill-badge ${r.status === "open" ? "pill-safe" : r.status === "congested" ? "pill-caution" : "pill-critical"}`} style={{ fontSize: 10, textTransform: "uppercase" }}>
                      {r.status}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>{r.reason}</div>
                </div>
              ))
            )}

            {/* Nearest Emergency Safe Havens */}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 4 }}>
              Emergency Safe Havens
            </div>
            {safeZones.map((sz) => (
              <div key={sz.id} className="glass-subcard" style={{ padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sz.name}</div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", textTransform: "capitalize" }}>
                    {sz.facility_type.replace("_", " ")} · {sz.distance_km ?? "--"} km
                  </div>
                </div>
                <a href={`tel:${sz.phone}`} className="btn-apple" style={{ padding: "5px 10px", fontSize: 11.5, textDecoration: "none" }}>
                  <PhoneCall size={11} /> {sz.phone}
                </a>
              </div>
            ))}
          </>
        )}

        {tab === "alerts" && (
          <>
            {incidents.length === 0 ? (
              <div className="glass-subcard" style={{ padding: 20, textAlign: "center", color: "var(--text-secondary)" }}>
                <ShieldCheck size={20} style={{ color: "var(--safe)", marginBottom: 6 }} />
                <div>No active regional hazard alerts.</div>
              </div>
            ) : (
              incidents.map((inc) => (
                <article key={inc.id} className="glass-subcard" style={{ padding: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                    <span style={{ fontSize: 11, color: "var(--text-tertiary)" }}>{inc.source_name}</span>
                    <span className={`pill-badge ${inc.severity >= 7 ? "pill-critical" : inc.severity >= 5 ? "pill-caution" : "pill-telemetry"} tabular-mono`} style={{ fontSize: 10.5 }}>
                      <AlertTriangle size={10} /> Sev {inc.severity}/10
                    </span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.35, marginBottom: 5 }}>{inc.title}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 6 }}>{inc.tourist_action}</div>
                  {inc.url && (
                    <a href={inc.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11.5, color: "var(--telemetry)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      View Source <ExternalLink size={11} />
                    </a>
                  )}
                </article>
              ))
            )}
          </>
        )}

        {tab === "report" && (
          <>
            <div className="glass-subcard" style={{ padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Lock size={13} style={{ color: "var(--safe)" }} /> Voluntary Location Sharing
                </span>
                <button
                  type="button"
                  onClick={() => setConsentShare((v) => !v)}
                  className="btn-apple"
                  style={{
                    padding: "4px 10px",
                    fontSize: 11.5,
                    background: consentShare ? "var(--safe-soft)" : undefined,
                    color: consentShare ? "var(--safe)" : undefined,
                  }}
                >
                  {consentShare ? "Enabled" : "Off"}
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                Location is never persisted continuously without explicit opt-in or an active SOS request.
              </p>
            </div>

            <form onSubmit={handleReport} className="glass-subcard" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Report an Incident or Hazard</div>
              <select className="input-apple" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Incident category">
                <option value="road_accident">Road Accident / Blockage</option>
                <option value="medical">Medical Emergency</option>
                <option value="crowd_emergency">Overcrowding / Stampede Risk</option>
                <option value="natural_hazard">Weather / Flooding / Landslide</option>
                <option value="tourist_distress">Tourist Distress</option>
                <option value="other">Other Safety Issue</option>
              </select>
              <input
                className="input-apple"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Brief title (e.g. Waterlogging near Brigade Road)"
                required
              />
              <textarea
                className="input-apple"
                rows={3}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Describe what you observed..."
              />
              <button type="submit" className="btn-apple btn-apple-primary" disabled={submitting || title.trim().length < 4}>
                {submitting ? "Submitting..." : "Submit Unverified Report"}
              </button>
              {feedback && <div style={{ fontSize: 12, color: "var(--safe)" }}>{feedback}</div>}
            </form>
          </>
        )}
      </div>
    </aside>
  );
};
