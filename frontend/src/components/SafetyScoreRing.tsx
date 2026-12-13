"use client";

import React from "react";
import type { RiskLevel } from "@/lib/types";

interface RiskBandProps {
  score: number;
  riskLevel: RiskLevel;
}

/* Thresholds mirror backend/app/services/risk_engine.py:
   0-39 Critical, 40-59 Elevated, 60-79 Caution, 80-100 Safe */
const LEVELS: { key: RiskLevel; label: string; color: string }[] = [
  { key: "Critical", label: "Critical", color: "var(--critical)" },
  { key: "Elevated", label: "Elevated", color: "var(--elevated)" },
  { key: "Caution", label: "Caution", color: "var(--caution)" },
  { key: "Safe", label: "Safe", color: "var(--safe)" },
];

export const RiskBand: React.FC<RiskBandProps> = ({ score, riskLevel }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const active = LEVELS.find((l) => l.key === riskLevel) ?? LEVELS[3];

  return (
    <div className="ag-band" role="img" aria-label={`Safety index ${clamped} out of 100, ${riskLevel}`}>
      <div className="ag-band-read">
        <span className="ag-band-score">{clamped}</span>
        <span className="ag-band-level" style={{ color: active.color }}>
          {active.label}
        </span>
        <span className="ag-band-label">Safety index, out of 100</span>
      </div>
      <div className="ag-band-track">
        {LEVELS.map((l) => (
          <i key={l.key} className={l.key === active.key ? "is-on" : ""} style={{ background: l.color }} />
        ))}
        <span className="ag-band-marker" style={{ left: `${clamped}%` }} />
      </div>
      <div className="ag-band-scale" aria-hidden="true">
        <span>Critical</span>
        <span>Elevated</span>
        <span>Caution</span>
        <span>Safe</span>
      </div>
    </div>
  );
};

/* Kept so existing imports continue to work */
export const SafetyScoreRing = RiskBand;
