"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, Sparkles, X, ExternalLink } from "lucide-react";
import { verifySafetyClaim } from "@/lib/api";
import type { VerifyClaimResponse } from "@/lib/types";

interface AiVerifierDrawerProps {
  open: boolean;
  onClose: () => void;
  city: string;
  lat: number;
  lon: number;
}

export const AiVerifierDrawer: React.FC<AiVerifierDrawerProps> = ({
  open,
  onClose,
  city,
  lat,
  lon,
}) => {
  const [claim, setClaim] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<VerifyClaimResponse | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claim.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await verifySafetyClaim({ claim: claim.trim(), city, lat, lon });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  };

  const verdictBadge = (v: VerifyClaimResponse["verdict"]) => {
    if (v === "VERIFIED") return "pill-safe";
    if (v === "CAUTION") return "pill-caution";
    if (v === "MISLEADING") return "pill-critical";
    return "pill-telemetry";
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="verifier-title" onClick={onClose}>
      <div className="glass-panel" style={{ width: "100%", maxWidth: 560, padding: 24, maxHeight: "88vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Sparkles size={18} style={{ color: "var(--telemetry)" }} />
            <h2 id="verifier-title" style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
              Safety Claim &amp; Rumor Verifier
            </h2>
          </div>
          <button type="button" className="btn-apple" style={{ padding: 8 }} onClick={onClose} aria-label="Close verifier">
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 }}>
          Cross-check any viral travel rumor, road closure claim, or emergency alert for{" "}
          <strong style={{ color: "var(--text-primary)" }}>{city}</strong> against live Google News feeds and AI analysis.
        </p>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label htmlFor="claim-input" style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
            Claim or Safety Question
          </label>
          <textarea
            id="claim-input"
            className="input-apple"
            rows={3}
            value={claim}
            onChange={(e) => setClaim(e.target.value)}
            placeholder="e.g. Is the highway to Gulmarg closed today due to snowfall?"
            required
          />
          <button type="submit" className="btn-apple btn-apple-primary" disabled={loading || claim.trim().length < 4}>
            <ShieldCheck size={15} />
            {loading ? "Verifying against live feeds..." : "Verify Claim"}
          </button>
        </form>

        {error && (
          <div className="pill-badge pill-critical" style={{ marginTop: 14, width: "100%", padding: "10px 12px", borderRadius: 12 }}>
            {error}
          </div>
        )}

        {result && (
          <div className="glass-subcard" style={{ marginTop: 18, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <span className={`pill-badge ${verdictBadge(result.verdict)}`}>{result.verdict}</span>
              <span className="tabular-mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                Confidence {result.confidence}% · {result.provider === "gemini" ? "Gemini AI" : "Rule Engine"}
              </span>
            </div>
            <p style={{ margin: "0 0 10px", fontSize: 13.5, lineHeight: 1.5, color: "var(--text-primary)" }}>
              {result.summary}
            </p>
            <div style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(56, 189, 248, 0.08)", border: "1px solid rgba(56, 189, 248, 0.2)", fontSize: 12.5, color: "var(--telemetry)", marginBottom: 12 }}>
              <strong>Tourist Action:</strong> {result.recommended_action}
            </div>

            {result.evidence.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-tertiary)", textTransform: "uppercase" }}>
                  Corroborating Headlines
                </div>
                {result.evidence.map((ev, idx) => (
                  <a
                    key={idx}
                    href={ev.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="glass-subcard"
                    style={{ padding: "8px 10px", textDecoration: "none", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ev.title}</div>
                      <div style={{ fontSize: 11, color: "var(--text-tertiary)" }}>{ev.source}</div>
                    </div>
                    <ExternalLink size={13} style={{ color: "var(--telemetry)", flexShrink: 0 }} />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
