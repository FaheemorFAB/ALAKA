"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import gsap from "gsap";
import {
  AlertTriangle,
  Camera,
  ChevronLeft,
  ChevronRight,
  Globe,
  HeartPulse,
  Map as MapIcon,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { fetchLiveMapBundle, fetchSafetyOverview, getWsUrl } from "@/lib/api";
import type { LiveAlertMessage, LiveMapBundle, SafetyOverview } from "@/lib/types";
import type { MapLayerFilters } from "@/components/GoogleStyleMap";
import { HeroGlobe } from "@/components/HeroGlobe";
import { TouristSideSheet } from "@/components/TouristSideSheet";
import { AuthorityPanel } from "@/components/AuthorityPanel";
import { AiVerifierDrawer } from "@/components/AiVerifierDrawer";
import { SosBeaconModal } from "@/components/SosBeaconModal";

const GoogleStyleMap = dynamic(
  () => import("@/components/GoogleStyleMap").then((m) => m.GoogleStyleMap),
  {
    ssr: false,
    loading: () => (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0b0e14", color: "#9ca3af", fontSize: 14 }}>
        Loading interactive map tiles...
      </div>
    ),
  }
);

const PILOT_HUBS = ["Bengaluru", "Srinagar", "Goa", "Manali", "Varanasi"];

export default function TravelGuardPage() {
  const [roleMode, setRoleMode] = useState<"tourist" | "authority">("tourist");
  const [spatialMode, setSpatialMode] = useState<"map" | "globe">("map");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [searchCity, setSearchCity] = useState("Bengaluru");
  const [overview, setOverview] = useState<SafetyOverview | null>(null);
  const [bundle, setBundle] = useState<LiveMapBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [wsConnected, setWsConnected] = useState(false);
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const [verifierOpen, setVerifierOpen] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [filters, setFilters] = useState<MapLayerFilters>({
    zones: true,
    cameras: true,
    roads: true,
    incidents: true,
    safeZones: true,
  });

  const lastQueryRef = useRef<{ city?: string; lat?: number; lon?: number }>({ city: "Bengaluru" });
  const drawerRef = useRef<HTMLDivElement>(null);

  const loadDestination = useCallback(
    async (params: { city?: string; lat?: number; lon?: number; refresh?: boolean }) => {
      setLoading(true);
      setError("");
      try {
        lastQueryRef.current = { city: params.city, lat: params.lat, lon: params.lon };
        const ov = await fetchSafetyOverview({ ...params, radius_km: 45 });
        setOverview(ov);
        setSearchCity(ov.location.city);
        const mapData = await fetchLiveMapBundle(ov.location.city);
        setBundle(mapData);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load destination safety data.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    loadDestination({ city: "Bengaluru" });
  }, [loadDestination]);

  // GSAP subtle entrance for floating drawer
  useEffect(() => {
    if (drawerRef.current && drawerOpen) {
      gsap.fromTo(
        drawerRef.current,
        { x: -16, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.45, ease: "power3.out", clearProps: "transform" }
      );
    }
  }, [roleMode, drawerOpen]);

  // WebSocket /ws/monitoring real-time updates
  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let alive = true;

    const connect = () => {
      try {
        ws = new WebSocket(getWsUrl());
        ws.onopen = () => setWsConnected(true);
        ws.onclose = () => {
          setWsConnected(false);
          if (alive) timer = setTimeout(connect, 4000);
        };
        ws.onerror = () => setWsConnected(false);
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data) as LiveAlertMessage;
            if (msg.type === "sos") {
              setLiveToast(`SOS Alert in ${String(msg.payload.city || "")}: ${String(msg.payload.message || "")}`);
            } else if (msg.type === "camera_status") {
              setLiveToast(`Camera ${String(msg.payload.code || "")}: ${String(msg.payload.last_event || "")}`);
            } else if (msg.type === "risk_update") {
              setLiveToast(`Zone risk updated: ${String(msg.payload.name || "")} -> ${String(msg.payload.risk_level || "")}`);
            } else if (msg.type === "road_update") {
              setLiveToast(`Road ${String(msg.payload.road_name || "")}: ${String(msg.payload.status || "")}`);
            } else if (msg.type === "incident_update" || msg.type === "incident") {
              setLiveToast(`New incident update received.`);
            }
            loadDestination({ ...lastQueryRef.current, refresh: false });
          } catch {
            // ignore non-JSON frame
          }
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      ws?.close();
    };
  }, [loadDestination]);

  useEffect(() => {
    if (!liveToast) return;
    const t = setTimeout(() => setLiveToast(null), 6000);
    return () => clearTimeout(t);
  }, [liveToast]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setError("Geolocation is unavailable on this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => loadDestination({ lat: pos.coords.latitude, lon: pos.coords.longitude, refresh: true }),
      () => setError("GPS permission denied. Search any destination manually."),
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchCity.trim()) return;
    loadDestination({ city: searchCity.trim(), refresh: false });
  };

  const toggleFilter = (key: keyof MapLayerFilters) => {
    setFilters((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeLat = overview?.location.lat ?? 12.9716;
  const activeLon = overview?.location.lon ?? 77.5946;
  const activeCity = overview?.location.city ?? searchCity;

  return (
    <div style={{ position: "relative", width: "100vw", height: "100vh", overflow: "hidden", background: "#090b10" }}>
      {/* Primary Map or 3D Globe Full-Bleed Canvas */}
      <main style={{ position: "absolute", inset: 0 }}>
        {spatialMode === "map" ? (
          <GoogleStyleMap
            centerLat={activeLat}
            centerLon={activeLon}
            city={activeCity}
            zones={bundle?.zones ?? []}
            cameras={bundle?.cameras ?? []}
            roads={bundle?.road_conditions ?? []}
            incidents={overview?.incidents ?? []}
            managedIncidents={bundle?.managed_incidents ?? []}
            safeZones={overview?.safe_zones ?? []}
            filters={filters}
            showCameras={roleMode === "authority" || filters.cameras}
            onLocateMe={handleLocateMe}
          />
        ) : (
          <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", paddingTop: 72, background: "radial-gradient(circle at center, #0f172a 0%, #05070c 75%)" }}>
            <div style={{ width: "100%", maxWidth: 860, padding: 24 }}>
              <HeroGlobe
                lat={activeLat}
                lon={activeLon}
                city={activeCity}
                riskLevel={overview?.risk_level ?? "Safe"}
                incidents={overview?.incidents ?? []}
                nodes={overview?.surveillance_nodes ?? []}
              />
            </div>
          </div>
        )}
      </main>

      {/* Top Floating Google Maps Chrome */}
      <header
        style={{
          position: "absolute",
          top: 14,
          left: 14,
          right: 14,
          zIndex: 1000,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
          pointerEvents: "none",
        }}
      >
        {/* Left: Google Maps Search Capsule + Filter Chips */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", pointerEvents: "auto" }}>
          <form
            onSubmit={handleSearch}
            className="gm-floating-card"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 10px 6px 12px",
              borderRadius: 9999,
              width: "min(390px, calc(100vw - 28px))",
            }}
          >
            <Shield size={18} style={{ color: "#1a73e8", flexShrink: 0 }} />
            <span style={{ fontWeight: 700, fontSize: 13.5, letterSpacing: "-0.02em", color: "#111827", marginRight: 2 }}>
              TravelGuard
            </span>
            <input
              aria-label="Search destination"
              value={searchCity}
              onChange={(e) => setSearchCity(e.target.value)}
              placeholder="Search Bengaluru, Goa, Srinagar..."
              style={{
                flex: 1,
                minWidth: 0,
                border: "none",
                outline: "none",
                background: "transparent",
                fontSize: 13.5,
                color: "#111827",
              }}
            />
            <button
              type="submit"
              aria-label="Search"
              disabled={loading}
              style={{
                border: "none",
                background: "#1a73e8",
                color: "#ffffff",
                width: 30,
                height: 30,
                borderRadius: 9999,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <Search size={14} />
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              aria-label={drawerOpen ? "Collapse side panel" : "Expand side panel"}
              style={{
                border: "none",
                background: "rgba(15,23,42,0.06)",
                color: "#374151",
                width: 30,
                height: 30,
                borderRadius: 9999,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              {drawerOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
            </button>
          </form>

          {/* Horizontal Google Maps Layer Chips */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" className={`gm-chip ${filters.zones ? "gm-chip-active" : ""}`} onClick={() => toggleFilter("zones")}>
              <Shield size={13} /> Zones
            </button>
            <button type="button" className={`gm-chip ${filters.cameras ? "gm-chip-active" : ""}`} onClick={() => toggleFilter("cameras")}>
              <Camera size={13} /> Cameras
            </button>
            <button type="button" className={`gm-chip ${filters.roads ? "gm-chip-active" : ""}`} onClick={() => toggleFilter("roads")}>
              <Navigation size={13} /> Roads
            </button>
            <button type="button" className={`gm-chip ${filters.incidents ? "gm-chip-active" : ""}`} onClick={() => toggleFilter("incidents")}>
              <AlertTriangle size={13} /> Alerts
            </button>
            <button type="button" className={`gm-chip ${filters.safeZones ? "gm-chip-active" : ""}`} onClick={() => toggleFilter("safeZones")}>
              <HeartPulse size={13} /> Safe Havens
            </button>
          </div>
        </div>

        {/* Right: Role Mode + Spatial View + Verify + SOS */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", pointerEvents: "auto" }}>
          <div className="gm-floating-card" style={{ borderRadius: 9999, padding: 3, display: "flex", gap: 2 }}>
            <button
              type="button"
              onClick={() => { setRoleMode("tourist"); setDrawerOpen(true); }}
              style={{
                border: "none",
                borderRadius: 9999,
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                background: roleMode === "tourist" ? "#111827" : "transparent",
                color: roleMode === "tourist" ? "#ffffff" : "#374151",
              }}
            >
              Tourist App
            </button>
            <button
              type="button"
              onClick={() => { setRoleMode("authority"); setDrawerOpen(true); }}
              style={{
                border: "none",
                borderRadius: 9999,
                padding: "6px 12px",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                background: roleMode === "authority" ? "#1a73e8" : "transparent",
                color: roleMode === "authority" ? "#ffffff" : "#374151",
              }}
            >
              Authority Dashboard
            </button>
          </div>

          <button
            type="button"
            className="gm-chip"
            onClick={() => setSpatialMode((m) => (m === "map" ? "globe" : "map"))}
            title="Switch between Google-style Street/Satellite Map and 3D Globe"
          >
            {spatialMode === "map" ? <Globe size={14} style={{ color: "#1a73e8" }} /> : <MapIcon size={14} style={{ color: "#1a73e8" }} />}
            {spatialMode === "map" ? "3D Globe" : "Street Map"}
          </button>

          <button type="button" className="gm-chip" onClick={() => setVerifierOpen(true)}>
            <Sparkles size={14} style={{ color: "#1a73e8" }} /> Verify Claim
          </button>

          <button
            type="button"
            className="gm-chip"
            onClick={() => loadDestination({ ...lastQueryRef.current, refresh: true })}
            aria-label="Refresh external feeds"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            <span className="live-dot" style={{ background: wsConnected ? "#10b981" : "#f59e0b" }} />
          </button>

          <button
            type="button"
            onClick={() => setSosOpen(true)}
            className="btn-apple btn-apple-sos"
            style={{ padding: "8px 15px" }}
          >
            <ShieldAlert size={15} />
            SOS {overview && overview.active_sos_count > 0 ? `(${overview.active_sos_count})` : ""}
          </button>
        </div>
      </header>

      {/* Quick Destination Switcher Pills (Top-Center/Right below header) */}
      <div
        style={{
          position: "absolute",
          top: 66,
          right: 16,
          zIndex: 950,
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
        }}
      >
        {PILOT_HUBS.map((hub) => {
          const active = activeCity.toLowerCase() === hub.toLowerCase();
          return (
            <button
              key={hub}
              type="button"
              onClick={() => loadDestination({ city: hub })}
              className="gm-chip"
              style={{
                padding: "5px 11px",
                fontSize: 11.5,
                background: active ? "#111827" : "rgba(255,255,255,0.9)",
                color: active ? "#ffffff" : "#1f2937",
              }}
            >
              {hub}
            </button>
          );
        })}
      </div>

      {/* Live Toast & Error Banners */}
      {(liveToast || error) && (
        <div
          style={{
            position: "absolute",
            top: 108,
            right: 16,
            zIndex: 1050,
            maxWidth: 380,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {liveToast && (
            <div role="status" className="gm-floating-dark" style={{ borderRadius: 14, padding: "10px 14px", fontSize: 12.5, display: "flex", alignItems: "center", gap: 8 }}>
              <Radio size={14} style={{ color: "var(--telemetry)", flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{liveToast}</span>
              <button type="button" className="btn-apple" style={{ padding: "3px 8px", fontSize: 11 }} onClick={() => setLiveToast(null)}>
                OK
              </button>
            </div>
          )}
          {error && (
            <div role="alert" className="pill-badge pill-critical" style={{ borderRadius: 14, padding: "10px 14px", background: "rgba(25,10,12,0.94)" }}>
              {error}
            </div>
          )}
        </div>
      )}

      {/* Left Floating Side Drawer (Tourist App OR Authority Dashboard) */}
      {drawerOpen && (
        <div
          ref={drawerRef}
          style={{
            position: "absolute",
            top: 72,
            left: 14,
            bottom: 72,
            width: "min(395px, calc(100vw - 28px))",
            zIndex: 960,
          }}
        >
          {roleMode === "tourist" ? (
            <TouristSideSheet
              overview={overview}
              destination={bundle?.destination ?? null}
              zones={bundle?.zones ?? []}
              roads={bundle?.road_conditions ?? []}
              safeZones={overview?.safe_zones ?? []}
              incidents={overview?.incidents ?? []}
              onRefresh={() => loadDestination({ ...lastQueryRef.current, refresh: false })}
            />
          ) : (
            <AuthorityPanel
              destination={bundle?.destination ?? null}
              zones={bundle?.zones ?? []}
              cameras={bundle?.cameras ?? []}
              managedIncidents={bundle?.managed_incidents ?? []}
              onRefresh={() => loadDestination({ ...lastQueryRef.current, refresh: false })}
            />
          )}
        </div>
      )}

      {/* Collapse Tab Handle when drawer is hidden */}
      {!drawerOpen && (
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="gm-floating-card"
          aria-label="Open safety panel"
          style={{
            position: "absolute",
            top: 84,
            left: 14,
            zIndex: 960,
            borderRadius: 12,
            padding: "8px 12px",
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12.5,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          <ChevronRight size={15} /> {roleMode === "tourist" ? "Safety Panel" : "Control Room"}
        </button>
      )}
      {drawerOpen && (
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Hide safety panel"
          className="gm-floating-card"
          style={{
            position: "absolute",
            top: "50%",
            left: "min(415px, calc(100vw - 20px))",
            transform: "translateY(-50%)",
            zIndex: 960,
            width: 24,
            height: 44,
            borderRadius: 10,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            padding: 0,
          }}
        >
          <ChevronLeft size={14} />
        </button>
      )}

      <AiVerifierDrawer
        open={verifierOpen}
        onClose={() => setVerifierOpen(false)}
        city={activeCity}
        lat={activeLat}
        lon={activeLon}
      />

      <SosBeaconModal
        open={sosOpen}
        initialTab={roleMode === "authority" ? "operator" : "sos"}
        onClose={() => setSosOpen(false)}
        city={activeCity}
        lat={activeLat}
        lon={activeLon}
        nodes={overview?.surveillance_nodes ?? []}
        onDataUpdated={() => loadDestination({ ...lastQueryRef.current, refresh: false })}
      />
    </div>
  );
}
