"use client";

import React from "react";
import { Video, Radio, PhoneCall, ShieldAlert, ShieldCheck } from "lucide-react";
import type { GeofenceZone, SafeZone, SurveillanceNode } from "@/lib/types";

interface SurveillanceGridProps {
  nodes: SurveillanceNode[];
  geofences: GeofenceZone[];
  safeZones: SafeZone[];
  onOpenOperator: () => void;
}

export const SurveillanceGrid: React.FC<SurveillanceGridProps> = ({
  nodes,
  geofences,
  safeZones,
  onOpenOperator,
}) => {
  return (
    <>
      {/* Column 2: Smart Surveillance Edge Nodes */}
      <section className="glass-panel aegis-card" style={{ padding: 20, display: "flex", flexDirection: "column", height: 470 }} aria-labelledby="surveillance-heading">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <h2 id="surveillance-heading" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
              Smart Surveillance Nodes
            </h2>
            <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
              Edge CCTV AI, crowd &amp; IoT beacons
            </p>
          </div>
          <button type="button" className="btn-apple" style={{ padding: "6px 11px", fontSize: 11.5 }} onClick={onOpenOperator}>
            <Radio size={12} /> Operator
          </button>
        </div>

        <div className="scroll-area" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10, paddingRight: 4 }}>
          {nodes.map((node) => {
            const densityPct = Math.round(node.crowd_density * 100);
            const pillClass =
              node.status === "alert" ? "pill-critical" : node.status === "offline" ? "pill-caution" : "pill-safe";
            return (
              <div key={node.id} className="glass-subcard" style={{ padding: "12px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <Video size={14} style={{ color: "var(--telemetry)" }} />
                    <span className="tabular-mono" style={{ fontSize: 12, fontWeight: 600 }}>{node.code}</span>
                  </div>
                  <span className={`pill-badge ${pillClass}`} style={{ textTransform: "uppercase", fontSize: 10.5 }}>
                    {node.status}
                  </span>
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 500, marginBottom: 4 }}>{node.name}</div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 10 }}>{node.last_event}</div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5, color: "var(--text-tertiary)", marginBottom: 4 }}>
                  <span>Crowd / Load Density</span>
                  <span className="tabular-mono" style={{ color: "var(--text-primary)" }}>{densityPct}%</span>
                </div>
                <div style={{ height: 5, borderRadius: 99, background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${densityPct}%`,
                      height: "100%",
                      borderRadius: 99,
                      background: densityPct > 75 ? "var(--critical)" : densityPct > 50 ? "var(--caution)" : "var(--safe)",
                      transition: "width 400ms ease",
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Column 3: Geofences & Nearest Emergency Safe Havens */}
      <section className="glass-panel aegis-card" style={{ padding: 20, display: "flex", flexDirection: "column", height: 470 }} aria-labelledby="geofence-heading">
        <div style={{ marginBottom: 14 }}>
          <h2 id="geofence-heading" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
            Geofences &amp; Safe Havens
          </h2>
          <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--text-secondary)" }}>
            Active zones &amp; emergency responders
          </p>
        </div>

        <div className="scroll-area" style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10, paddingRight: 4 }}>
          {geofences.map((gf) => {
            const cls =
              gf.zone_type === "restricted" ? "pill-critical" : gf.zone_type === "caution" ? "pill-caution" : "pill-safe";
            return (
              <div key={gf.id} className="glass-subcard" style={{ padding: "11px 13px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span className={`pill-badge ${cls}`} style={{ textTransform: "uppercase", fontSize: 10.5 }}>
                    {gf.zone_type === "safe" ? <ShieldCheck size={11} /> : <ShieldAlert size={11} />}
                    {gf.zone_type}
                  </span>
                  <span className="tabular-mono" style={{ fontSize: 11, color: gf.is_inside ? "var(--caution)" : "var(--text-tertiary)" }}>
                    {gf.is_inside ? "INSIDE ZONE" : `${gf.distance_km ?? "--"} km`}
                  </span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 3 }}>{gf.name}</div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.4 }}>{gf.advisory}</div>
              </div>
            );
          })}

          <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-tertiary)", textTransform: "uppercase", letterSpacing: "0.06em", marginTop: 6 }}>
            Nearest Emergency Facilities
          </div>
          {safeZones.map((sz) => (
            <div key={sz.id} className="glass-subcard" style={{ padding: "10px 13px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sz.name}</div>
                <div style={{ fontSize: 11.5, color: "var(--text-secondary)", textTransform: "capitalize" }}>
                  {sz.facility_type.replace("_", " ")} · <span className="tabular-mono">{sz.distance_km ?? "--"} km</span>
                </div>
              </div>
              <a
                href={`tel:${sz.phone}`}
                className="btn-apple"
                style={{ padding: "6px 10px", fontSize: 11.5, textDecoration: "none" }}
                aria-label={`Call ${sz.name} at ${sz.phone}`}
              >
                <PhoneCall size={12} /> {sz.phone}
              </a>
            </div>
          ))}
        </div>
      </section>
    </>
  );
};
