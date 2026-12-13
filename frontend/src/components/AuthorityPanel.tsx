"use client";

import React, { useState } from "react";
import { Activity, Camera, CheckCircle2, ClipboardList, KeyRound, Route, ShieldAlert } from "lucide-react";
import {
  analyzeCameraBatch,
  createRoadCondition,
  fetchAuditLogs,
  overrideZoneRisk,
  updateManagedIncident,
} from "@/lib/api";
import type {
  AuditLogItem,
  CameraFeed,
  DestinationProfile,
  IncidentLifecycle,
  ManagedIncident,
  PrdSafetyZone,
} from "@/lib/types";

interface AuthorityPanelProps {
  destination: DestinationProfile | null;
  zones: PrdSafetyZone[];
  cameras: CameraFeed[];
  managedIncidents: ManagedIncident[];
  onRefresh: () => void;
}

export const AuthorityPanel: React.FC<AuthorityPanelProps> = ({
  destination,
  zones,
  cameras,
  managedIncidents,
  onRefresh,
}) => {
  const [tab, setTab] = useState<"zones" | "cameras" | "incidents" | "audit">("zones");
  const [adminKey, setAdminKey] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Mode A CV simulation state
  const [selectedCamId, setSelectedCamId] = useState(cameras[0]?.id || "");
  const [peopleCount, setPeopleCount] = useState(88);
  const [intrusion, setIntrusion] = useState(false);

  // Zone manual override state
  const [selectedZoneId, setSelectedZoneId] = useState(zones[0]?.id || "");
  const [overrideLevel, setOverrideLevel] = useState<"Safe" | "Moderate" | "High">("Moderate");
  const [overrideScore, setOverrideScore] = useState(48);
  const [overrideReason, setOverrideReason] = useState("Field patrol inspection adjustment");

  // Road closure state
  const [roadName, setRoadName] = useState("MG Road — Trinity Circle");
  const [roadStatus, setRoadStatus] = useState<"closed" | "congested" | "restricted" | "open">("closed");
  const [roadReason, setRoadReason] = useState("Waterlogging & traffic diversion");

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const activeCamId = selectedCamId || cameras[0]?.id || "";
  const activeZoneId = selectedZoneId || zones[0]?.id || "";

  const handleCvAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCamId) return;
    setErrorMsg("");
    setStatusMsg("");
    try {
      const updated = await analyzeCameraBatch(
        activeCamId,
        {
          people_count: peopleCount,
          restricted_intrusion: intrusion,
          confidence: 0.91,
          sample_label: "Mode A Recorded MP4 Frame Batch",
        },
        adminKey.trim()
      );
      setStatusMsg(`Camera ${updated.code} processed (${updated.people_count} persons, status: ${updated.status}).`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Authorization or CV processing failed.");
    }
  };

  const handleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeZoneId) return;
    setErrorMsg("");
    setStatusMsg("");
    try {
      const z = await overrideZoneRisk(
        activeZoneId,
        { risk_level: overrideLevel, risk_score: overrideScore, reason: overrideReason },
        adminKey.trim()
      );
      setStatusMsg(`Zone "${z.name}" overridden to ${z.risk_level} (${z.risk_score}/100).`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Override failed.");
    }
  };

  const handleLifecycle = async (id: string, nextStatus: IncidentLifecycle) => {
    setErrorMsg("");
    setStatusMsg("");
    try {
      await updateManagedIncident(id, { status: nextStatus, assigned_responder: "Bengaluru Quick Response Team" }, adminKey.trim());
      setStatusMsg(`Incident moved to "${nextStatus}".`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update incident.");
    }
  };

  const handleRoadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination) return;
    setErrorMsg("");
    setStatusMsg("");
    try {
      await createRoadCondition(
        {
          destination_id: destination.id,
          zone_id: activeZoneId || null,
          road_name: roadName,
          status: roadStatus,
          reason: roadReason,
          source: "Authority Traffic Desk",
          path: [
            [destination.center_lat + 0.004, destination.center_lon - 0.005],
            [destination.center_lat - 0.003, destination.center_lon + 0.008],
          ],
        },
        adminKey.trim()
      );
      setStatusMsg(`Road condition published for ${roadName}.`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Road report failed.");
    }
  };

  const loadAudit = async () => {
    setErrorMsg("");
    try {
      setAuditLogs(await fetchAuditLogs(adminKey.trim()));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Enter valid ADMIN_API_KEY to view audit logs.");
    }
  };

  return (
    <aside
      aria-label="Authority monitoring dashboard"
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
      <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border-hairline)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Authority Control Room</div>
            <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
              Pilot: {destination?.name || "Bengaluru"} · RBAC Operator Console
            </div>
          </div>
          <span className="pill-badge pill-telemetry" style={{ fontSize: 10.5 }}>PRD v1.0</span>
        </div>

        {/* Admin Bearer Key Input */}
        <div style={{ position: "relative", marginBottom: 10 }}>
          <KeyRound size={13} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "var(--text-tertiary)" }} />
          <input
            type="password"
            aria-label="Admin API Key"
            className="input-apple"
            style={{ paddingLeft: 32, fontSize: 12 }}
            value={adminKey}
            onChange={(e) => setAdminKey(e.target.value)}
            placeholder="Enter ADMIN_API_KEY for operator mutations..."
          />
        </div>

        {/* Tabs */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 5 }}>
          {(
            [
              ["zones", "Zones (Rz)"],
              ["cameras", "Cameras"],
              ["incidents", "Incidents"],
              ["audit", "Audit"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setTab(k);
                if (k === "audit" && adminKey.trim()) loadAudit();
              }}
              className="btn-apple"
              style={{
                padding: "6px 6px",
                fontSize: 11.5,
                background: tab === k ? "rgba(56,189,248,0.2)" : "rgba(255,255,255,0.04)",
                borderColor: tab === k ? "var(--telemetry)" : "var(--border-hairline)",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="scroll-area" style={{ flex: 1, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        {errorMsg && <div className="pill-badge pill-critical" style={{ borderRadius: 10, padding: "8px 10px" }}>{errorMsg}</div>}
        {statusMsg && (
          <div className="pill-badge pill-safe" style={{ borderRadius: 10, padding: "8px 10px" }}>
            <CheckCircle2 size={13} /> {statusMsg}
          </div>
        )}

        {tab === "zones" && (
          <>
            {zones.map((z) => (
              <div key={z.id} className="glass-subcard" style={{ padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <strong style={{ fontSize: 13 }}>{z.name}</strong>
                  <span className={`pill-badge ${z.risk_level === "High" ? "pill-critical" : z.risk_level === "Moderate" ? "pill-caution" : "pill-safe"} tabular-mono`}>
                    {z.risk_level} · {z.risk_score}/100
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 6 }}>{z.explanation}</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {Object.entries(z.factor_breakdown || {}).map(([k, v]) => (
                    <span key={k} className="tabular-mono" style={{ fontSize: 10.5, padding: "2px 7px", borderRadius: 6, background: "rgba(255,255,255,0.05)", color: "var(--text-tertiary)" }}>
                      {k.replace("_", " ")}: {v}
                    </span>
                  ))}
                </div>
              </div>
            ))}

            <form onSubmit={handleOverride} className="glass-subcard" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                <Activity size={13} style={{ color: "var(--telemetry)" }} /> Manual Risk Classification Override
              </div>
              <select className="input-apple" value={activeZoneId} onChange={(e) => setSelectedZoneId(e.target.value)} aria-label="Target zone">
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
              </select>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <select className="input-apple" value={overrideLevel} onChange={(e) => setOverrideLevel(e.target.value as "Safe" | "Moderate" | "High")}>
                  <option value="Safe">Safe (0-29)</option>
                  <option value="Moderate">Moderate (30-59)</option>
                  <option value="High">High (60-100)</option>
                </select>
                <input className="input-apple tabular-mono" type="number" min={0} max={100} value={overrideScore} onChange={(e) => setOverrideScore(Number(e.target.value))} />
              </div>
              <input className="input-apple" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="Override justification..." required />
              <button type="submit" className="btn-apple btn-apple-primary" disabled={!adminKey.trim()}>
                Apply Override
              </button>
            </form>
          </>
        )}

        {tab === "cameras" && (
          <>
            {cameras.map((c) => (
              <div key={c.id} className="glass-subcard" style={{ padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <span className="tabular-mono" style={{ fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Camera size={13} style={{ color: "var(--telemetry)" }} /> {c.code}
                  </span>
                  <span className={`pill-badge ${c.status === "alert" ? "pill-critical" : "pill-safe"}`} style={{ fontSize: 10.5, textTransform: "uppercase" }}>
                    {c.status}
                  </span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{c.name}</div>
                <div style={{ fontSize: 11.5, color: "var(--text-secondary)", margin: "4px 0" }}>
                  People: <strong className="tabular-mono">{c.people_count}</strong> / {c.crowd_threshold} · Mode: {c.mode}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-tertiary)" }}>{c.last_event}</div>
              </div>
            ))}

            <form onSubmit={handleCvAnalyze} className="glass-subcard" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>Mode A Video / YOLO Crowd Pipeline Test</div>
              <select className="input-apple" value={activeCamId} onChange={(e) => setSelectedCamId(e.target.value)}>
                {cameras.map((c) => (
                  <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                ))}
              </select>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, alignItems: "center" }}>
                <input className="input-apple tabular-mono" type="number" min={0} max={500} value={peopleCount} onChange={(e) => setPeopleCount(Number(e.target.value))} />
                <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                  <input type="checkbox" checked={intrusion} onChange={(e) => setIntrusion(e.target.checked)} />
                  Zone Intrusion
                </label>
              </div>
              <button type="submit" className="btn-apple btn-apple-primary" disabled={!adminKey.trim()}>
                Run CV Detection &amp; Re-score Zone
              </button>
            </form>
          </>
        )}

        {tab === "incidents" && (
          <>
            {managedIncidents.map((mi) => (
              <div key={mi.id} className="glass-subcard" style={{ padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <span className="pill-badge pill-caution" style={{ fontSize: 10.5, textTransform: "uppercase" }}>
                    <ShieldAlert size={11} /> {mi.status.replace("_", " ")}
                  </span>
                  <span className="tabular-mono" style={{ fontSize: 11, color: "var(--text-tertiary)" }}>Sev {mi.severity}/10</span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 3 }}>{mi.title}</div>
                <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 8 }}>{mi.description}</div>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {(["verified", "responding", "resolved"] as IncidentLifecycle[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className="btn-apple"
                      style={{ padding: "4px 9px", fontSize: 11, textTransform: "capitalize" }}
                      disabled={!adminKey.trim() || mi.status === st}
                      onClick={() => handleLifecycle(mi.id, st)}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <form onSubmit={handleRoadSubmit} className="glass-subcard" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                <Route size={13} style={{ color: "var(--caution)" }} /> Submit Road Closure / Restriction
              </div>
              <input className="input-apple" value={roadName} onChange={(e) => setRoadName(e.target.value)} required />
              <select className="input-apple" value={roadStatus} onChange={(e) => setRoadStatus(e.target.value as "open" | "congested" | "closed" | "restricted")}>
                <option value="closed">Closed</option>
                <option value="restricted">Restricted</option>
                <option value="congested">Congested</option>
                <option value="open">Open</option>
              </select>
              <input className="input-apple" value={roadReason} onChange={(e) => setRoadReason(e.target.value)} required />
              <button type="submit" className="btn-apple btn-apple-primary" disabled={!adminKey.trim()}>
                Publish Road Update
              </button>
            </form>
          </>
        )}

        {tab === "audit" && (
          <>
            <button type="button" className="btn-apple" onClick={loadAudit} disabled={!adminKey.trim()}>
              <ClipboardList size={13} /> Refresh Audit Trail
            </button>
            {auditLogs.map((a) => (
              <div key={a.id} className="glass-subcard" style={{ padding: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 600 }}>
                  <span>{a.action}</span>
                  <span className="tabular-mono" style={{ color: "var(--text-tertiary)" }}>{a.actor_role}</span>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 3 }}>{a.details_json}</div>
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  );
};
