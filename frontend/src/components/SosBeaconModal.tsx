"use client";

import React, { useEffect, useState } from "react";
import { Radio, ShieldAlert, X, CheckCircle2 } from "lucide-react";
import { fetchSosList, pushTelemetryEvent, triggerSosBeacon, updateSosStatus } from "@/lib/api";
import type { SosEvent, SurveillanceNode } from "@/lib/types";

interface SosBeaconModalProps {
  open: boolean;
  initialTab?: "sos" | "operator";
  onClose: () => void;
  city: string;
  lat: number;
  lon: number;
  nodes: SurveillanceNode[];
  onDataUpdated: () => void;
}

export const SosBeaconModal: React.FC<SosBeaconModalProps> = ({
  open,
  initialTab = "sos",
  onClose,
  city,
  lat,
  lon,
  nodes,
  onDataUpdated,
}) => {
  const [tab, setTab] = useState<"sos" | "operator">(initialTab);
  const [alias, setAlias] = useState("Tourist Traveler");
  const [message, setMessage] = useState("");
  const [sosResult, setSosResult] = useState<SosEvent | null>(null);
  const [sosLoading, setSosLoading] = useState(false);

  // Operator state
  const [adminKey, setAdminKey] = useState("");
  const [sosList, setSosList] = useState<SosEvent[]>([]);
  const [nodeCode, setNodeCode] = useState(nodes[0]?.code || "SRN-CAM-01");
  const [telEvent, setTelEvent] = useState("Crowd bottleneck / abnormal motion detected");
  const [telDensity, setTelDensity] = useState(0.85);
  const [opFeedback, setOpFeedback] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (nodes[0]?.code) setNodeCode(nodes[0].code);
  }, [nodes]);

  useEffect(() => {
    if (!open) return;
    fetchSosList(lat, lon).then(setSosList).catch(() => {});
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, lat, lon, onClose]);

  if (!open) return null;

  const handleSosSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSosLoading(true);
    setError("");
    try {
      const created = await triggerSosBeacon({
        tourist_alias: alias.trim() || "Tourist",
        city,
        lat,
        lon,
        message: message.trim(),
      });
      setSosResult(created);
      setMessage("");
      onDataUpdated();
      const updated = await fetchSosList(lat, lon);
      setSosList(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send SOS");
    } finally {
      setSosLoading(false);
    }
  };

  const handleTelemetrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setOpFeedback("");
    const targetNode = nodes.find((n) => n.code === nodeCode);
    try {
      await pushTelemetryEvent(
        {
          code: nodeCode,
          name: targetNode?.name,
          node_type: "cctv_ai",
          city,
          lat: targetNode?.lat ?? lat,
          lon: targetNode?.lon ?? lon,
          status: telDensity >= 0.75 ? "alert" : "online",
          crowd_density: telDensity,
          last_event: telEvent,
          create_incident: telDensity >= 0.75,
          incident_severity: telDensity >= 0.85 ? 8 : 6,
        },
        adminKey.trim()
      );
      setOpFeedback(`Telemetry synced for ${nodeCode} and broadcast via WebSocket.`);
      onDataUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Telemetry rejected (check Admin API Key)");
    }
  };

  const handleDispatch = async (id: string, status: "dispatched" | "resolved") => {
    setError("");
    try {
      await updateSosStatus(id, status, adminKey.trim());
      setSosList(await fetchSosList(lat, lon));
      onDataUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update SOS (check Admin API Key)");
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sos-modal-title" onClick={onClose}>
      <div className="glass-panel" style={{ width: "100%", maxWidth: 600, padding: 24, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn-apple"
              style={{ background: tab === "sos" ? "var(--critical-soft)" : undefined, color: tab === "sos" ? "var(--critical)" : undefined }}
              onClick={() => { setTab("sos"); setError(""); }}
            >
              <ShieldAlert size={14} /> Tourist SOS Beacon
            </button>
            <button
              type="button"
              className="btn-apple"
              style={{ background: tab === "operator" ? "var(--telemetry-soft)" : undefined, color: tab === "operator" ? "var(--telemetry)" : undefined }}
              onClick={() => { setTab("operator"); setError(""); }}
            >
              <Radio size={14} /> Authority Command
            </button>
          </div>
          <button type="button" className="btn-apple" style={{ padding: 8 }} onClick={onClose} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>

        <h2 id="sos-modal-title" style={{ margin: "0 0 6px", fontSize: 18, fontWeight: 600 }}>
          {tab === "sos" ? "Broadcast Emergency SOS" : "Smart Surveillance & SOS Dispatch"}
        </h2>
        <p style={{ margin: "0 0 16px", fontSize: 12.5, color: "var(--text-secondary)" }}>
          Coordinates locked: <span className="tabular-mono">{lat.toFixed(4)}, {lon.toFixed(4)}</span> ({city})
        </p>

        {error && (
          <div className="pill-badge pill-critical" style={{ width: "100%", padding: "10px 12px", borderRadius: 12, marginBottom: 14 }}>
            {error}
          </div>
        )}

        {tab === "sos" ? (
          <>
            <form onSubmit={handleSosSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label htmlFor="sos-alias" style={{ display: "block", fontSize: 12, color: "var(--text-secondary)", marginBottom: 6 }}>
                  Traveler Name / Alias
                </label>
                <input id="sos-alias" className="input-apple" value={alias} onChange={(e) => setAlias(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="sos-msg" style={{ display: "block", fontSize: 12, color: "var(--text-secondary)", marginBottom: 6 }}>
                  Situation Details
                </label>
                <textarea
                  id="sos-msg"
                  className="input-apple"
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe emergency, landmarks, or medical/transport assistance needed..."
                  required
                />
              </div>
              <button type="submit" className="btn-apple btn-apple-sos" disabled={sosLoading || message.trim().length < 3}>
                <ShieldAlert size={15} />
                {sosLoading ? "Transmitting SOS..." : "Transmit Live SOS Beacon"}
              </button>
            </form>

            {sosResult && (
              <div className="glass-subcard" style={{ marginTop: 16, padding: 14, borderColor: "rgba(52, 211, 153, 0.35)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--safe)", fontWeight: 600, fontSize: 13.5 }}>
                  <CheckCircle2 size={16} /> SOS Beacon Active (ID: {sosResult.id.slice(0, 8)})
                </div>
                <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4 }}>
                  Broadcasted live to Authority Command. Stay near your nearest Safe Haven if possible.
                </div>
              </div>
            )}
          </>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label htmlFor="admin-key-input" style={{ display: "block", fontSize: 12, color: "var(--text-secondary)", marginBottom: 6 }}>
                Admin Bearer Key (<code>ADMIN_API_KEY</code>)
              </label>
              <input
                id="admin-key-input"
                type="password"
                className="input-apple"
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                placeholder="Enter backend ADMIN_API_KEY to authorize telemetry & dispatch"
              />
            </div>

            <form onSubmit={handleTelemetrySubmit} className="glass-subcard" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Push Edge CCTV / Sensor Telemetry</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input className="input-apple" value={nodeCode} onChange={(e) => setNodeCode(e.target.value)} placeholder="Node Code" required />
                <input
                  className="input-apple tabular-mono"
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={telDensity}
                  onChange={(e) => setTelDensity(Number(e.target.value))}
                />
              </div>
              <input className="input-apple" value={telEvent} onChange={(e) => setTelEvent(e.target.value)} placeholder="Telemetry Event Description" required />
              <button type="submit" className="btn-apple btn-apple-primary" disabled={!adminKey.trim()}>
                Publish Telemetry Event
              </button>
              {opFeedback && <div style={{ fontSize: 12, color: "var(--safe)" }}>{opFeedback}</div>}
            </form>

            <div className="glass-subcard" style={{ padding: 14 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 10 }}>Active &amp; Recent SOS Beacons ({sosList.length})</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 200, overflowY: "auto" }}>
                {sosList.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>No SOS events recorded yet.</div>
                ) : (
                  sosList.map((s) => (
                    <div key={s.id} style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,0.03)", border: "1px solid var(--border-hairline)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                          {s.tourist_alias} · <span className="tabular-mono">{s.status.toUpperCase()}</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.message}</div>
                      </div>
                      {s.status !== "resolved" && (
                        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                          {s.status === "active" && (
                            <button type="button" className="btn-apple" style={{ padding: "4px 9px", fontSize: 11 }} disabled={!adminKey.trim()} onClick={() => handleDispatch(s.id, "dispatched")}>
                              Dispatch
                            </button>
                          )}
                          <button type="button" className="btn-apple" style={{ padding: "4px 9px", fontSize: 11 }} disabled={!adminKey.trim()} onClick={() => handleDispatch(s.id, "resolved")}>
                            Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
