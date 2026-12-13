"use client";

import React, { useEffect, useRef } from "react";
import gsap from "gsap";
import type { RiskLevel } from "@/lib/types";

interface SafetyScoreRingProps {
  score: number;
  riskLevel: RiskLevel;
}

const COLOR_MAP: Record<RiskLevel, string> = {
  Safe: "#34d399",
  Caution: "#fbbf24",
  Elevated: "#fb923c",
  Critical: "#f87171",
};

export const SafetyScoreRing: React.FC<SafetyScoreRingProps> = ({ score, riskLevel }) => {
  const circleRef = useRef<SVGCircleElement>(null);
  const numRef = useRef<HTMLSpanElement>(null);
  const radius = 50;
  const circumference = 2 * Math.PI * radius;

  useEffect(() => {
    const targetOffset = circumference * (1 - Math.max(0, Math.min(100, score)) / 100);
    if (circleRef.current) {
      gsap.to(circleRef.current, {
        strokeDashoffset: targetOffset,
        duration: 1.0,
        ease: "power3.out",
      });
    }
    if (numRef.current) {
      const obj = { val: Number(numRef.current.textContent || 0) };
      gsap.to(obj, {
        val: score,
        duration: 0.9,
        ease: "power2.out",
        onUpdate: () => {
          if (numRef.current) {
            numRef.current.textContent = String(Math.round(obj.val));
          }
        },
      });
    }
  }, [score, circumference]);

  const strokeColor = COLOR_MAP[riskLevel];

  return (
    <div style={{ position: "relative", width: 124, height: 124, flexShrink: 0 }}>
      <svg width="124" height="124" viewBox="0 0 124 124" aria-label={`Safety score ${score} out of 100 (${riskLevel})`}>
        <circle
          cx="62"
          cy="62"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="9"
        />
        <circle
          ref={circleRef}
          cx="62"
          cy="62"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference}
          transform="rotate(-90 62 62)"
          style={{ filter: `drop-shadow(0 0 10px ${strokeColor}66)` }}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <span ref={numRef} className="tabular-mono" style={{ fontSize: 30, fontWeight: 700, lineHeight: 1 }}>
          {score}
        </span>
        <span style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)", marginTop: 4 }}>
          Safety Index
        </span>
      </div>
    </div>
  );
};
