"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, ExternalLink, Newspaper, CloudRain, Activity, Video, CheckCircle2 } from "lucide-react";
import type { Incident } from "@/lib/types";

interface IncidentFeedProps {
  incidents: Incident[];
  loading: boolean;
}

const FILTERS = ["all", "news", "weather", "seismic", "surveillance"] as const;

export const IncidentFeed: React.FC<IncidentFeedProps> = ({ incidents, loading }) => {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");

  const filtered = useMemo(() => {
    if (filter === "all") return incidents;
    return incidents.filter((i) => i.source_type === filter || i.category === filter);
  }, [incidents, filter]);

  const severityBadge = (sev: number) => {
    if (sev >= 7) return "pill-critical";
    if (sev >= 5) return "pill-elevated";
    if (sev >= 3) return "pill-caution";
    return "pill-safe";
  };

  const iconFor = (srcType: string) => {
    if (srcType === "weather") return <CloudRain size={14} />;
    if (srcType === "seismic") return <Activity size={14} />;
    if (srcType === "surveillance") return <Video size={14} />;
    return <Newspaper size={14} />;
  };

  return (
    <section className="glass-panel aegis-card" style={{ padding: 20, display: "flex", flexDirection: "column", height: 470 }} aria-labelledby="incidents-heading">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <h2 id="incidents-heading" style={{ margin: 0, fontSize: 16, fontWeight: 600, letterSpacing: "-0.01em" }}>
            Live Intelligence Feed
          </h2>
          <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
            Geo-correlated news, weather, seismic &amp; edge alerts
          </p>
        </div>
        <span className="pill-badge pill-telemetry tabular-mono">{filtered.length} active</span>
      </div>

      <div role="tablist" aria-label="Filter incident sources" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(f)}
              className="btn-apple"
              style={{
                padding: "6px 12px",
                fontSize: 12,
                textTransform: "capitalize",
                background: active ? "rgba(255,255,255,0.16)" : undefined,
                borderColor: active ? "var(--border-strong)" : undefined,
              }}
            >
              {f}
            </button>
          );
        })}
      </div>

      <div className="scroll-area" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10, paddingRight: 4 }}>
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="glass-subcard" style={{ padding: 14, opacity: 0.5 }}>
              <div style={{ height: 12, width: "45%", background: "rgba(255,255,255,0.1)", borderRadius: 6, marginBottom: 8 }} />
              <div style={{ height: 14, width: "90%", background: "rgba(255,255,255,0.08)", borderRadius: 6 }} />
            </div>
          ))
        ) : filtered.length === 0 ? (
          <div className="glass-subcard" style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)" }}>
            <CheckCircle2 size={22} style={{ color: "var(--safe)", marginBottom: 8 }} />
            <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text-primary)" }}>No incidents in this category</div>
            <div style={{ fontSize: 12.5, marginTop: 4 }}>Conditions appear nominal for this filter.</div>
          </div>
        ) : (
          filtered.map((item) => (
            <article key={item.id} className="glass-subcard" style={{ padding: "12px 14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
                  {iconFor(item.source_type)}
                  <span>{item.source_name}</span>
                  {item.distance_km !== null && (
                    <span className="tabular-mono" style={{ color: "var(--text-tertiary)" }}>· {item.distance_km} km</span>
                  )}
                </div>
                <span className={`pill-badge ${severityBadge(item.severity)} tabular-mono`}>
                  <AlertTriangle size={10} /> Sev {item.severity}/10
                </span>
              </div>

              <h3 style={{ margin: "0 0 6px", fontSize: 13.5, fontWeight: 600, lineHeight: 1.4, color: "var(--text-primary)" }}>
                {item.title}
              </h3>

              <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                {item.tourist_action}
              </p>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5 }}>
                <span style={{ color: "var(--text-tertiary)", textTransform: "capitalize" }}>
                  {item.category} · {item.credibility}
                </span>
                {item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "var(--telemetry)", display: "inline-flex", alignItems: "center", gap: 4, textDecoration: "none", fontWeight: 500 }}
                  >
                    Source <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
};
