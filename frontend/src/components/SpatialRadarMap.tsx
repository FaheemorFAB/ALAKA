"use client";

import React, { useMemo, useState } from "react";
import { Shield, AlertTriangle, Video, HeartPulse } from "lucide-react";
import type { GeofenceZone, Incident, SafeZone, SurveillanceNode } from "@/lib/types";

interface SpatialRadarMapProps {
  centerLat: number;
  centerLon: number;
  city: string;
  incidents: Incident[];
  geofences: GeofenceZone[];
  nodes: SurveillanceNode[];
  safeZones: SafeZone[];
}

interface RadarItem {
  id: string;
  kind: "incident" | "node" | "safe_zone" | "geofence";
  title: string;
  subtitle: string;
  x: number;
  y: number;
  color: string;
  distanceKm: number | null;
}

function projectToRadar(
  lat: number,
  lon: number,
  cLat: number,
  cLon: number,
  maxRadiusKm: number = 35
): { x: number; y: number } {
  const dyKm = (lat - cLat) * 111.0;
  const dxKm = (lon - cLon) * 111.0 * Math.max(0.2, Math.cos((cLat * Math.PI) / 180));
  const dist = Math.hypot(dxKm, dyKm);
  const clamped = Math.min(dist, maxRadiusKm * 0.92);
  const scale = dist > 0.001 ? clamped / dist : 0;
  const normX = (dxKm * scale) / maxRadiusKm;
  const normY = (dyKm * scale) / maxRadiusKm;
  return {
    x: 50 + normX * 44,
    y: 50 - normY * 44,
  };
}

export const SpatialRadarMap: React.FC<SpatialRadarMapProps> = ({
  centerLat,
  centerLon,
  city,
  incidents,
  geofences,
  nodes,
  safeZones,
}) => {
  const [selected, setSelected] = useState<RadarItem | null>(null);

  const items = useMemo<RadarItem[]>(() => {
    const out: RadarItem[] = [];
    incidents.slice(0, 12).forEach((inc) => {
      const { x, y } = projectToRadar(inc.lat, inc.lon, centerLat, centerLon);
      out.push({
        id: `inc-${inc.id}`,
        kind: "incident",
        title: inc.title,
        subtitle: `${inc.category.toUpperCase()} · Severity ${inc.severity}/10 · ${inc.source_name}`,
        x,
        y,
        color: inc.severity >= 7 ? "var(--critical)" : inc.severity >= 4 ? "var(--caution)" : "var(--telemetry)",
        distanceKm: inc.distance_km,
      });
    });
    nodes.forEach((n) => {
      const { x, y } = projectToRadar(n.lat, n.lon, centerLat, centerLon);
      out.push({
        id: `node-${n.id}`,
        kind: "node",
        title: `${n.code} — ${n.name}`,
        subtitle: `${n.status.toUpperCase()} · Crowd ${Math.round(n.crowd_density * 100)}% · ${n.last_event}`,
        x,
        y,
        color: n.status === "alert" ? "var(--elevated)" : "var(--safe)",
        distanceKm: n.distance_km,
      });
    });
    safeZones.forEach((s) => {
      const { x, y } = projectToRadar(s.lat, s.lon, centerLat, centerLon);
      out.push({
        id: `sz-${s.id}`,
        kind: "safe_zone",
        title: s.name,
        subtitle: `${s.facility_type.replace("_", " ").toUpperCase()} · Hotline: ${s.phone}`,
        x,
        y,
        color: "#60a5fa",
        distanceKm: s.distance_km,
      });
    });
    return out;
  }, [incidents, nodes, safeZones, centerLat, centerLon]);

  return (
    <div style={{ position: "relative", width: "100%", height: "360px", overflow: "hidden", borderRadius: "18px", background: "radial-gradient(circle at center, rgba(56, 189, 248, 0.08) 0%, rgba(8, 10, 15, 0.96) 72%)", border: "1px solid var(--border-hairline)" }}>
      {/* Radar SVG Grid & Geofences */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
        aria-hidden="true"
      >
        <circle cx="50" cy="50" r="15" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="0.3" />
        <circle cx="50" cy="50" r="30" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="0.3" />
        <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(56,189,248,0.16)" strokeWidth="0.35" strokeDasharray="1.5 1.5" />
        <line x1="50" y1="4" x2="50" y2="96" stroke="rgba(255,255,255,0.06)" strokeWidth="0.25" />
        <line x1="4" y1="50" x2="96" y2="50" stroke="rgba(255,255,255,0.06)" strokeWidth="0.25" />

        {geofences.map((gf) => {
          const pos = projectToRadar(gf.center_lat, gf.center_lon, centerLat, centerLon);
          const rNorm = Math.min(26, Math.max(5, (gf.radius_km / 35) * 44));
          const stroke =
            gf.zone_type === "restricted"
              ? "rgba(248, 113, 113, 0.55)"
              : gf.zone_type === "caution"
                ? "rgba(251, 191, 36, 0.5)"
                : "rgba(52, 211, 153, 0.45)";
          const fill =
            gf.zone_type === "restricted"
              ? "rgba(248, 113, 113, 0.1)"
              : gf.zone_type === "caution"
                ? "rgba(251, 191, 36, 0.08)"
                : "rgba(52, 211, 153, 0.08)";
          return (
            <circle
              key={gf.id}
              cx={pos.x}
              cy={pos.y}
              r={rNorm}
              fill={fill}
              stroke={stroke}
              strokeWidth="0.45"
              strokeDasharray={gf.zone_type === "safe" ? undefined : "1.6 1"}
            />
          );
        })}

        {/* Tourist Origin Beacon */}
        <circle cx="50" cy="50" r="2.1" fill="#f5f5f7" />
        <circle cx="50" cy="50" r="4.2" fill="none" stroke="#38bdf8" strokeWidth="0.5" opacity="0.7" />
      </svg>

      {/* Interactive Pin Layer */}
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => setSelected(item)}
          aria-label={item.title}
          title={item.title}
          style={{
            position: "absolute",
            left: `${item.x}%`,
            top: `${item.y}%`,
            transform: "translate(-50%, -50%)",
            width: 24,
            height: 24,
            borderRadius: "9999px",
            border: `1.5px solid ${item.color}`,
            background: "rgba(10, 12, 18, 0.86)",
            color: item.color,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            padding: 0,
            boxShadow: `0 0 12px ${item.color}`,
          }}
        >
          {item.kind === "incident" && <AlertTriangle size={11} />}
          {item.kind === "node" && <Video size={11} />}
          {item.kind === "safe_zone" && <HeartPulse size={11} />}
          {item.kind === "geofence" && <Shield size={11} />}
        </button>
      ))}

      {/* Top HUD legend */}
      <div style={{ position: "absolute", top: 12, left: 14, right: 14, display: "flex", justifyContent: "space-between", alignItems: "center", pointerEvents: "none" }}>
        <span className="pill-badge" style={{ background: "rgba(9,11,16,0.82)", border: "1px solid var(--border-hairline)", color: "var(--text-secondary)" }}>
          Radar Center: <strong style={{ color: "var(--text-primary)" }}>{city}</strong> (35 km span)
        </span>
        <div style={{ display: "flex", gap: 6 }}>
          <span className="pill-badge pill-critical">Incident</span>
          <span className="pill-badge pill-safe">CCTV/IoT</span>
          <span className="pill-badge pill-telemetry">Safe Haven</span>
        </div>
      </div>

      {/* Selected pin HUD card */}
      {selected && (
        <div
          className="glass-subcard"
          style={{
            position: "absolute",
            bottom: 12,
            left: 14,
            right: 14,
            padding: "10px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            background: "rgba(12, 14, 20, 0.92)",
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {selected.title}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 2 }}>
              {selected.subtitle}
              {selected.distanceKm !== null ? ` · ${selected.distanceKm} km away` : ""}
            </div>
          </div>
          <button
            type="button"
            className="btn-apple"
            style={{ padding: "5px 10px", fontSize: 11.5 }}
            onClick={() => setSelected(null)}
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};
