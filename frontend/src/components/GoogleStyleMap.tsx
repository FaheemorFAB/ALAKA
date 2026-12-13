"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { Layers, LocateFixed, Minus, Plus } from "lucide-react";
import type {
  CameraFeed,
  Incident,
  ManagedIncident,
  PrdSafetyZone,
  RoadCondition,
  SafeZone,
} from "@/lib/types";

export interface MapLayerFilters {
  zones: boolean;
  cameras: boolean;
  roads: boolean;
  incidents: boolean;
  safeZones: boolean;
}

interface GoogleStyleMapProps {
  centerLat: number;
  centerLon: number;
  city: string;
  zones: PrdSafetyZone[];
  cameras: CameraFeed[];
  roads: RoadCondition[];
  incidents: Incident[];
  managedIncidents: ManagedIncident[];
  safeZones: SafeZone[];
  filters: MapLayerFilters;
  showCameras: boolean;
  onSelectZone?: (zone: PrdSafetyZone) => void;
  onSelectCamera?: (cam: CameraFeed) => void;
  onLocateMe?: () => void;
}

type BaseMapStyle = "street" | "satellite" | "night";

const TILE_LAYERS: Record<BaseMapStyle, { url: string; attribution: string; label: string }> = {
  street: {
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    attribution: "&copy; OpenStreetMap &copy; CARTO",
    label: "Map",
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
    label: "Satellite",
  },
  night: {
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution: "&copy; OpenStreetMap &copy; CARTO",
    label: "Dark",
  },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function makeTeardropPin(color: string, innerLabel: string): L.DivIcon {
  return L.divIcon({
    className: "gm-pin-wrapper",
    iconSize: [30, 40],
    iconAnchor: [15, 38],
    popupAnchor: [0, -34],
    html: `
      <div style="position:relative;width:30px;height:40px;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.38));">
        <svg viewBox="0 0 30 40" width="30" height="40" xmlns="http://www.w3.org/2000/svg">
          <path d="M15 1C7.82 1 2 6.82 2 14c0 9.65 13 24.5 13 24.5S28 23.65 28 14C28 6.82 22.18 1 15 1z" fill="${color}" stroke="#ffffff" stroke-width="2"/>
          <circle cx="15" cy="14" r="6.8" fill="#ffffff" fill-opacity="0.96"/>
        </svg>
        <div style="position:absolute;top:7px;left:0;width:30px;text-align:center;font-size:10px;font-weight:800;color:${color};font-family:Inter,sans-serif;">
          ${innerLabel}
        </div>
      </div>
    `,
  });
}

function makeCameraPin(isAlert: boolean): L.DivIcon {
  const ring = isAlert ? "#ef4444" : "#10b981";
  const bg = isAlert ? "#7f1d1d" : "#0f172a";
  return L.divIcon({
    className: "gm-pin-wrapper",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
    html: `
      <div style="width:28px;height:28px;border-radius:9999px;background:${bg};border:2.5px solid ${ring};box-shadow:0 3px 10px rgba(0,0,0,0.42);display:flex;align-items:center;justify-content:center;color:#ffffff;">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/>
        </svg>
      </div>
    `,
  });
}

function makeSafeHavenPin(facilityType: string): L.DivIcon {
  const symbol = facilityType === "hospital" ? "H" : facilityType === "police" ? "P" : "i";
  const bg = facilityType === "hospital" ? "#dc2626" : facilityType === "police" ? "#1d4ed8" : "#0284c7";
  return L.divIcon({
    className: "gm-pin-wrapper",
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -12],
    html: `
      <div style="width:26px;height:26px;border-radius:8px;background:${bg};border:2px solid #ffffff;box-shadow:0 3px 9px rgba(0,0,0,0.34);display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:800;font-size:12px;font-family:Inter,sans-serif;">
        ${symbol}
      </div>
    `,
  });
}

export const GoogleStyleMap: React.FC<GoogleStyleMapProps> = ({
  centerLat,
  centerLon,
  city,
  zones,
  cameras,
  roads,
  incidents,
  managedIncidents,
  safeZones,
  filters,
  showCameras,
  onSelectZone,
  onSelectCamera,
  onLocateMe,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const [baseStyle, setBaseStyle] = useState<BaseMapStyle>("street");

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLon],
      zoom: 13,
      zoomControl: false,
      attributionControl: true,
    });
    mapRef.current = map;

    const tile = L.tileLayer(TILE_LAYERS.street.url, {
      attribution: TILE_LAYERS.street.attribution,
      maxZoom: 19,
    }).addTo(map);
    tileRef.current = tile;

    const group = L.layerGroup().addTo(map);
    overlayGroupRef.current = group;

    // The side panel docks beside the map, so the map's width changes when it opens or closes.
    const resizeObs = new ResizeObserver(() => map.invalidateSize());
    resizeObs.observe(containerRef.current);

    return () => {
      resizeObs.disconnect();
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      overlayGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch base tile layer cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }
    const cfg = TILE_LAYERS[baseStyle];
    tileRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);
    tileRef.current.bringToBack();
  }, [baseStyle]);

  // Smooth flyTo when destination center changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo([centerLat, centerLon], 13, { duration: 1.15 });
  }, [centerLat, centerLon]);

  // Render Safety Zones, Roads, Cameras, Incidents, Safe Havens, and Blue GPS Dot
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // 1. Safety Zones (Polygons or Radius Circles)
    if (filters.zones) {
      zones.forEach((z) => {
        const color =
          z.risk_level === "High" || z.zone_type === "restricted"
            ? "#ef4444"
            : z.risk_level === "Moderate" || z.zone_type === "moderate"
              ? "#f59e0b"
              : "#10b981";
        const popupHtml = `
          <div style="min-width:210px;padding:4px 2px;">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:4px;">${escapeHtml(z.name)}</div>
            <div style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${color}22;color:${color};margin-bottom:6px;">
              ${escapeHtml(z.risk_level)} · Risk ${z.risk_score}/100
            </div>
            <div style="font-size:12px;color:#374151;line-height:1.4;margin-bottom:4px;">${escapeHtml(z.advisory)}</div>
            <div style="font-size:11px;color:#6b7280;">${escapeHtml(z.explanation)}</div>
          </div>
        `;
        if (z.boundary && z.boundary.length >= 3) {
          const poly = L.polygon(z.boundary as [number, number][], {
            color,
            weight: 2,
            dashArray: z.zone_type === "safe" ? undefined : "6 4",
            fillColor: color,
            fillOpacity: 0.18,
          }).bindPopup(popupHtml, { className: "gm-popup" });
          poly.on("click", () => onSelectZone?.(z));
          poly.addTo(group);
        } else {
          const circ = L.circle([z.center_lat, z.center_lon], {
            radius: z.radius_km * 1000,
            color,
            weight: 2,
            fillColor: color,
            fillOpacity: 0.16,
          }).bindPopup(popupHtml, { className: "gm-popup" });
          circ.on("click", () => onSelectZone?.(z));
          circ.addTo(group);
        }
      });
    }

    // 2. Road Conditions (Google Maps traffic-style polylines)
    if (filters.roads) {
      roads.forEach((r) => {
        if (!r.path || r.path.length < 2) return;
        const color =
          r.status === "closed" || r.status === "restricted"
            ? "#dc2626"
            : r.status === "congested"
              ? "#f59e0b"
              : "#10b981";
        L.polyline(r.path as [number, number][], {
          color,
          weight: 5,
          opacity: 0.88,
          dashArray: r.status === "closed" || r.status === "restricted" ? "8 6" : undefined,
        })
          .bindPopup(
            `<div style="min-width:190px;padding:3px;">
              <div style="font-weight:700;font-size:13px;">${escapeHtml(r.road_name)}</div>
              <div style="font-size:11px;font-weight:700;color:${color};text-transform:uppercase;margin:3px 0;">${escapeHtml(r.status)}</div>
              <div style="font-size:12px;color:#374151;">${escapeHtml(r.reason)}</div>
              <div style="font-size:10.5px;color:#6b7280;margin-top:4px;">Source: ${escapeHtml(r.source)}</div>
            </div>`,
            { className: "gm-popup" }
          )
          .addTo(group);
      });
    }

    // 3. Cameras (Visible in Authority mode or when toggled)
    if (filters.cameras && showCameras) {
      cameras.forEach((c) => {
        const marker = L.marker([c.lat, c.lon], {
          icon: makeCameraPin(c.status === "alert"),
        }).bindPopup(
          `<div style="min-width:210px;padding:3px;">
            <div style="font-weight:700;font-size:13px;">${escapeHtml(c.code)} — ${escapeHtml(c.name)}</div>
            <div style="font-size:11.5px;color:#4b5563;margin:4px 0;">
              Mode: <strong>${escapeHtml(c.mode)}</strong> · People: <strong>${c.people_count}/${c.crowd_threshold}</strong>
            </div>
            <div style="font-size:12px;color:#111827;">${escapeHtml(c.last_event)}</div>
          </div>`,
          { className: "gm-popup" }
        );
        marker.on("click", () => onSelectCamera?.(c));
        marker.addTo(group);
      });
    }

    // 4. Incidents (External News/Seismic/Weather + Managed Incidents)
    if (filters.incidents) {
      managedIncidents.forEach((mi) => {
        if (mi.status === "resolved") return;
        const col = mi.severity >= 7 ? "#dc2626" : mi.severity >= 4 ? "#d97706" : "#2563eb";
        L.marker([mi.lat, mi.lon], {
          icon: makeTeardropPin(col, "!"),
        })
          .bindPopup(
            `<div style="min-width:210px;padding:3px;">
              <div style="font-weight:700;font-size:13px;">${escapeHtml(mi.title)}</div>
              <div style="font-size:11px;font-weight:600;color:${col};margin:3px 0;">
                ${escapeHtml(mi.status.toUpperCase())} · Sev ${mi.severity}/10 · ${escapeHtml(mi.reporting_source)}
              </div>
              <div style="font-size:12px;color:#374151;">${escapeHtml(mi.description)}</div>
            </div>`,
            { className: "gm-popup" }
          )
          .addTo(group);
      });

      incidents.slice(0, 10).forEach((inc) => {
        const col = inc.severity >= 7 ? "#ef4444" : inc.severity >= 5 ? "#f59e0b" : "#1a73e8";
        const tag = inc.source_type === "weather" ? "W" : inc.source_type === "seismic" ? "S" : "N";
        L.marker([inc.lat, inc.lon], {
          icon: makeTeardropPin(col, tag),
        })
          .bindPopup(
            `<div style="min-width:220px;padding:3px;">
              <div style="font-weight:700;font-size:13px;line-height:1.35;">${escapeHtml(inc.title)}</div>
              <div style="font-size:11px;color:#6b7280;margin:4px 0;">${escapeHtml(inc.source_name)} · Sev ${inc.severity}/10</div>
              <div style="font-size:12px;color:#1f2937;margin-bottom:6px;">${escapeHtml(inc.tourist_action)}</div>
              ${inc.url ? `<a href="${escapeHtml(inc.url)}" target="_blank" rel="noopener noreferrer" style="font-size:11.5px;color:#1a73e8;font-weight:600;">Read Source →</a>` : ""}
            </div>`,
            { className: "gm-popup" }
          )
          .addTo(group);
      });
    }

    // 5. Emergency Safe Havens
    if (filters.safeZones) {
      safeZones.forEach((s) => {
        L.marker([s.lat, s.lon], {
          icon: makeSafeHavenPin(s.facility_type),
        })
          .bindPopup(
            `<div style="min-width:185px;padding:3px;">
              <div style="font-weight:700;font-size:13px;">${escapeHtml(s.name)}</div>
              <div style="font-size:11.5px;color:#4b5563;text-transform:capitalize;margin:3px 0;">${escapeHtml(s.facility_type.replace("_", " "))}</div>
              <div style="font-size:12px;font-weight:600;color:#1a73e8;">Emergency: ${escapeHtml(s.phone)}</div>
            </div>`,
            { className: "gm-popup" }
          )
          .addTo(group);
      });
    }

    // 6. Signature Google Maps Blue GPS Dot + Accuracy Halo
    L.circle([centerLat, centerLon], {
      radius: 180,
      color: "#1a73e8",
      weight: 1,
      opacity: 0.35,
      fillColor: "#4285f4",
      fillOpacity: 0.14,
    }).addTo(group);

    L.circleMarker([centerLat, centerLon], {
      radius: 7,
      color: "#ffffff",
      weight: 2.5,
      fillColor: "#1a73e8",
      fillOpacity: 1,
    })
      .bindPopup(`<div style="font-size:12.5px;font-weight:600;">${escapeHtml(city)} Focus Point</div>`, {
        className: "gm-popup",
      })
      .addTo(group);
  }, [
    centerLat,
    centerLon,
    city,
    zones,
    cameras,
    roads,
    incidents,
    managedIncidents,
    safeZones,
    filters,
    showCameras,
    onSelectZone,
    onSelectCamera,
  ]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div
        ref={containerRef}
        aria-label={`Interactive safety map for ${city}`}
        style={{ width: "100%", height: "100%" }}
      />

      {/* Google Maps-style Bottom-Left Layer Switcher */}
      <div
        className="gm-floating-card"
        style={{
          position: "absolute",
          bottom: 24,
          left: 12,
          zIndex: 900,
          borderRadius: 10,
          padding: 4,
          display: "flex",
          alignItems: "center",
          gap: 4,
        }}
      >
        <span style={{ padding: "0 6px", display: "inline-flex", alignItems: "center", color: "var(--bone-3)" }}>
          <Layers size={14} />
        </span>
        {(["street", "satellite", "night"] as BaseMapStyle[]).map((styleKey) => {
          const active = baseStyle === styleKey;
          return (
            <button
              key={styleKey}
              type="button"
              onClick={() => setBaseStyle(styleKey)}
              style={{
                border: "none",
                borderRadius: 7,
                padding: "6px 11px",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                background: active ? "var(--bone)" : "transparent",
                color: active ? "var(--ink-0)" : "var(--bone-2)",
              }}
            >
              {TILE_LAYERS[styleKey].label}
            </button>
          );
        })}
      </div>

      {/* Google Maps-style Bottom-Right Zoom & Locate Controls */}
      <div
        style={{
          position: "absolute",
          bottom: 24,
          right: 12,
          zIndex: 900,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        {onLocateMe && (
          <button
            type="button"
            onClick={onLocateMe}
            aria-label="Center on my location"
            className="gm-floating-card"
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "var(--bone)",
            }}
          >
            <LocateFixed size={18} />
          </button>
        )}
        <div
          className="gm-floating-card"
          style={{
            borderRadius: 12,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => mapRef.current?.zoomIn()}
            style={{
              width: 40,
              height: 36,
              border: "none",
              borderBottom: "1px solid var(--line)",
              background: "transparent",
              color: "var(--bone)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => mapRef.current?.zoomOut()}
            style={{
              width: 40,
              height: 36,
              border: "none",
              background: "transparent",
              color: "var(--bone)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <Minus size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};
