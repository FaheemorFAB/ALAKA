"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import gsap from "gsap";
import {
  Globe,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  X,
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
      <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", background: "var(--ink-0)", color: "var(--bone-3)", fontSize: 14 }}>
        Loading map…
      </div>
    ),
  }
);

const LAYERS: { key: keyof MapLayerFilters; label: string; color: string }[] = [
  { key: "zones", label: "Zones", color: "var(--caution)" },
  { key: "cameras", label: "Cameras", color: "var(--telemetry)" },
  { key: "roads", label: "Roads", color: "var(--elevated)" },
  { key: "incidents", label: "Alerts", color: "var(--critical)" },
  { key: "safeZones", label: "Help points", color: "var(--safe)" },
];

const PILOT_HUBS = ["Bengaluru", "Srinagar", "Goa", "Manali", "Varanasi"];

export default function AegisAtlasPage() {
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
        setError(err instanceof Error ? err.message : "Couldn't load safety data. Check your connection and refresh.");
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
              setLiveToast(`SOS in ${String(msg.payload.city || "")}: ${String(msg.payload.message || "")}`);
            } else if (msg.type === "camera_status") {
              setLiveToast(`Camera ${String(msg.payload.code || "")}: ${String(msg.payload.last_event || "")}`);
            } else if (msg.type === "risk_update") {
              setLiveToast(`${String(msg.payload.name || "A zone")} is now ${String(msg.payload.risk_level || "")} risk`);
            } else if (msg.type === "road_update") {
              setLiveToast(`Road ${String(msg.payload.road_name || "")}: ${String(msg.payload.status || "")}`);
            } else if (msg.type === "incident_update" || msg.type === "incident") {
              setLiveToast("An incident was updated nearby.");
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
      setError("This browser can't share your location. Search for a destination instead.");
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
    <div className="ag-app">
      <header className="ag-bar">
        <div className="ag-brand">
          <span className="ag-brand-mark" aria-hidden="true"><Shield size={16} strokeWidth={2.4} /></span>
          <span className="ag-brand-name">Aegis Atlas</span>
        </div>

        <form className="ag-search" onSubmit={handleSearch} role="search">
          <Search size={16} style={{ color: "var(--bone-3)", flexShrink: 0 }} aria-hidden="true" />
          <input
            aria-label="Search destination"
            value={searchCity}
            onChange={(e) => setSearchCity(e.target.value)}
            placeholder="Search a city or place"
          />
          <button type="submit" className="ag-icon-btn is-solid" aria-label="Search" disabled={loading}>
            <Search size={14} />
          </button>
        </form>

        <button
          type="button"
          className="ag-icon-btn"
          onClick={() => setDrawerOpen((o) => !o)}
          aria-label={drawerOpen ? "Hide side panel" : "Show side panel"}
          aria-pressed={drawerOpen}
        >
          {drawerOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
        </button>

        <div className="ag-bar-end">
          <div className="ag-segment ag-float" role="group" aria-label="View as">
            <button type="button" aria-pressed={roleMode === "tourist"} onClick={() => { setRoleMode("tourist"); setDrawerOpen(true); }}>
              Traveller
            </button>
            <button type="button" aria-pressed={roleMode === "authority"} onClick={() => { setRoleMode("authority"); setDrawerOpen(true); }}>
              Control room
            </button>
          </div>

          <button
            type="button"
            className="ag-sync"
            data-live={wsConnected}
            onClick={() => loadDestination({ ...lastQueryRef.current, refresh: true })}
            aria-label={wsConnected ? "Live. Refresh data" : "Reconnecting. Refresh data"}
          >
            <span className="live-dot" aria-hidden="true" />
            <RefreshCw size={14} className={loading ? "is-spinning" : ""} aria-hidden="true" />
            <span className="ag-btn-label">{wsConnected ? "Live" : "Reconnecting"}</span>
          </button>

          <button
            type="button"
            className="ag-sync"
            onClick={() => setSpatialMode((m) => (m === "map" ? "globe" : "map"))}
            aria-label={spatialMode === "map" ? "Switch to 3D globe" : "Switch to street map"}
          >
            {spatialMode === "map" ? <Globe size={15} /> : <MapIcon size={15} />}
            <span className="ag-btn-label">{spatialMode === "map" ? "Globe" : "Map"}</span>
          </button>

          <button type="button" className="ag-sync" onClick={() => setVerifierOpen(true)} aria-label="Check a news claim">
            <Sparkles size={15} />
            <span className="ag-btn-label">Check a claim</span>
          </button>

          <button type="button" onClick={() => setSosOpen(true)} className="btn-apple btn-apple-sos">
            <ShieldAlert size={16} />
            SOS{overview && overview.active_sos_count > 0 ? ` (${overview.active_sos_count})` : ""}
          </button>
        </div>
      </header>

      <div className="ag-stage">
        {drawerOpen && (
          <div className="ag-side" ref={drawerRef}>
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

        <main className="ag-main">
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
            <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", background: "radial-gradient(circle at center, #12242e 0%, var(--ink-0) 72%)", overflow: "auto" }}>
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

          <div className="ag-map-top">
            <div className="ag-float ag-segment ag-destinations" role="group" aria-label="Pilot destinations">
              {PILOT_HUBS.map((hub) => (
                <button
                  key={hub}
                  type="button"
                  aria-pressed={activeCity.toLowerCase() === hub.toLowerCase()}
                  onClick={() => loadDestination({ city: hub })}
                >
                  {hub}
                </button>
              ))}
            </div>

            {spatialMode === "map" && (
              <div className="ag-layers" role="group" aria-label="Map layers">
                {LAYERS.map((l) => (
                  <button
                    key={l.key}
                    type="button"
                    className="ag-chip"
                    style={{ ["--dot" as string]: l.color }}
                    aria-pressed={filters[l.key]}
                    onClick={() => toggleFilter(l.key)}
                  >
                    <span className="ag-dot" aria-hidden="true" />
                    {l.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {(liveToast || error) && (
            <div className="ag-toast-stack">
              {liveToast && (
                <div role="status" className="ag-float ag-toast">
                  <Radio size={15} style={{ color: "var(--telemetry)", flexShrink: 0 }} />
                  <span>{liveToast}</span>
                  <button type="button" className="ag-icon-btn" style={{ width: 28, height: 28 }} onClick={() => setLiveToast(null)} aria-label="Dismiss">
                    <X size={14} />
                  </button>
                </div>
              )}
              {error && (
                <div role="alert" className="ag-float ag-toast is-error">
                  <span>{error}</span>
                  <button type="button" className="ag-icon-btn" style={{ width: 28, height: 28 }} onClick={() => setError("")} aria-label="Dismiss">
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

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
