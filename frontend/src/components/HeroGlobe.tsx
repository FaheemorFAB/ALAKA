"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";
import type { Incident, RiskLevel, SurveillanceNode } from "@/lib/types";

interface HeroGlobeProps {
  lat: number;
  lon: number;
  city: string;
  riskLevel: RiskLevel;
  incidents: Incident[];
  nodes: SurveillanceNode[];
}

function latLonToVec3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  const x = -(radius * Math.sin(phi) * Math.cos(theta));
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

const RISK_HEX: Record<RiskLevel, number> = {
  Safe: 0x34d399,
  Caution: 0xfbbf24,
  Elevated: 0xfb923c,
  Critical: 0xf87171,
};

export const HeroGlobe: React.FC<HeroGlobeProps> = ({
  lat,
  lon,
  city,
  riskLevel,
  incidents,
  nodes,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const globeGroupRef = useRef<THREE.Group | null>(null);
  const targetMarkerRef = useRef<THREE.Mesh | null>(null);
  const ringRef = useRef<THREE.Mesh | null>(null);
  const pinGroupRef = useRef<THREE.Group | null>(null);
  const rotTarget = useRef({ y: 0, x: 0 });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      return;
    }

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 380;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.35, 5.4);

    // Subtle Apple-style studio lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.65);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    keyLight.position.set(4, 3, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x34d399, 0.7);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);

    const globeGroup = new THREE.Group();
    globeGroupRef.current = globeGroup;
    scene.add(globeGroup);

    const R = 1.68;

    // Core obsidian sphere
    const coreGeo = new THREE.SphereGeometry(R * 0.985, 48, 48);
    const coreMat = new THREE.MeshPhongMaterial({
      color: 0x0b101b,
      emissive: 0x050912,
      specular: 0x1e293b,
      shininess: 22,
    });
    globeGroup.add(new THREE.Mesh(coreGeo, coreMat));

    // Precision latitude/longitude wireframe
    const wireGeo = new THREE.SphereGeometry(R, 28, 18);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.08,
    });
    globeGroup.add(new THREE.Mesh(wireGeo, wireMat));

    // Fibonacci sphere dotted surface
    const dotCount = 1400;
    const dotPos = new Float32Array(dotCount * 3);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < dotCount; i++) {
      const y = 1 - (i / (dotCount - 1)) * 2;
      const rAtY = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      dotPos[i * 3] = Math.cos(theta) * rAtY * (R + 0.006);
      dotPos[i * 3 + 1] = y * (R + 0.006);
      dotPos[i * 3 + 2] = Math.sin(theta) * rAtY * (R + 0.006);
    }
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute("position", new THREE.BufferAttribute(dotPos, 3));
    const dotMat = new THREE.PointsMaterial({
      color: 0x94a3b8,
      size: 0.022,
      transparent: true,
      opacity: 0.52,
    });
    globeGroup.add(new THREE.Points(dotGeo, dotMat));

    // Orbital smart surveillance satellite rings
    const orbit1Geo = new THREE.TorusGeometry(R + 0.34, 0.004, 8, 120);
    const orbit1Mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25 });
    const orbit1 = new THREE.Mesh(orbit1Geo, orbit1Mat);
    orbit1.rotation.set(Math.PI / 3, Math.PI / 6, 0);
    scene.add(orbit1);

    const orbit2Geo = new THREE.TorusGeometry(R + 0.5, 0.003, 8, 120);
    const orbit2Mat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.16 });
    const orbit2 = new THREE.Mesh(orbit2Geo, orbit2Mat);
    orbit2.rotation.set(-Math.PI / 3.4, -Math.PI / 5, 0.3);
    scene.add(orbit2);

    // Target beacon & pulse ring
    const markerGeo = new THREE.SphereGeometry(0.048, 16, 16);
    const markerMat = new THREE.MeshBasicMaterial({ color: RISK_HEX.Safe });
    const marker = new THREE.Mesh(markerGeo, markerMat);
    targetMarkerRef.current = marker;
    globeGroup.add(marker);

    const ringGeo = new THREE.RingGeometry(0.065, 0.095, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: RISK_HEX.Safe,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ringRef.current = ring;
    globeGroup.add(ring);

    const pinGroup = new THREE.Group();
    pinGroupRef.current = pinGroup;
    globeGroup.add(pinGroup);

    // Pointer drag controls
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;
      rotTarget.current.y += dx * 0.007;
      rotTarget.current.x = Math.max(-0.85, Math.min(0.85, rotTarget.current.x + dy * 0.005));
    };
    const onPointerUp = () => {
      isDragging = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const resizeObs = new ResizeObserver(() => {
      if (!container || !renderer) return;
      const w = container.clientWidth || 600;
      const h = container.clientHeight || 380;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObs.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      if (!isDragging) {
        rotTarget.current.y += 0.0014;
      }
      globeGroup.rotation.y += (rotTarget.current.y - globeGroup.rotation.y) * 0.08;
      globeGroup.rotation.x += (rotTarget.current.x - globeGroup.rotation.x) * 0.08;

      orbit1.rotation.z = t * 0.08;
      orbit2.rotation.z = -t * 0.06;

      if (ringRef.current) {
        const s = 1 + ((t * 1.1) % 1.4);
        ringRef.current.scale.set(s, s, 1);
        (ringRef.current.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - (s - 1) * 0.65);
      }
      renderer?.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      renderer?.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  // Fly-to & update markers when lat/lon/incidents/riskLevel change
  useEffect(() => {
    const R = 1.68;
    const marker = targetMarkerRef.current;
    const ring = ringRef.current;
    const pinGroup = pinGroupRef.current;
    if (marker && ring) {
      const pos = latLonToVec3(lat, lon, R + 0.025);
      marker.position.copy(pos);
      ring.position.copy(pos);
      ring.lookAt(pos.clone().multiplyScalar(2));
      (marker.material as THREE.MeshBasicMaterial).color.setHex(RISK_HEX[riskLevel]);
      (ring.material as THREE.MeshBasicMaterial).color.setHex(RISK_HEX[riskLevel]);
    }

    // GSAP smooth rotation to face target city
    const targetLonRad = -((lon + 90) * (Math.PI / 180));
    const targetLatRad = Math.max(-0.7, Math.min(0.7, (lat * Math.PI) / 180 * 0.65));
    gsap.to(rotTarget.current, {
      y: targetLonRad,
      x: targetLatRad,
      duration: 1.35,
      ease: "power3.out",
    });

    if (pinGroup) {
      while (pinGroup.children.length > 0) {
        const c = pinGroup.children[0] as THREE.Mesh;
        c.geometry?.dispose();
        pinGroup.remove(c);
      }
      incidents.slice(0, 14).forEach((inc) => {
        const p = latLonToVec3(inc.lat, inc.lon, R + 0.02);
        const geo = new THREE.SphereGeometry(0.022, 8, 8);
        const color = inc.severity >= 7 ? 0xf87171 : inc.severity >= 4 ? 0xfbbf24 : 0x38bdf8;
        const mat = new THREE.MeshBasicMaterial({ color });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(p);
        pinGroup.add(mesh);
      });
      nodes.slice(0, 10).forEach((n) => {
        const p = latLonToVec3(n.lat, n.lon, R + 0.02);
        const geo = new THREE.BoxGeometry(0.026, 0.026, 0.026);
        const color = n.status === "alert" ? 0xfb923c : 0x34d399;
        const mat = new THREE.MeshBasicMaterial({ color });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.copy(p);
        pinGroup.add(mesh);
      });
    }
  }, [lat, lon, riskLevel, incidents, nodes]);

  return (
    <div style={{ position: "relative", width: "100%", height: "360px" }}>
      <div
        ref={mountRef}
        aria-label={`Interactive 3D surveillance globe centered on ${city}`}
        style={{ width: "100%", height: "100%", cursor: "grab" }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 12,
          left: 14,
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          pointerEvents: "none",
        }}
      >
        <span className="pill-badge pill-telemetry tabular-mono">
          {lat.toFixed(4)}° N, {lon.toFixed(4)}° E
        </span>
        <span className="pill-badge" style={{ background: "rgba(9,11,16,0.75)", color: "var(--text-secondary)", border: "1px solid var(--border-hairline)" }}>
          Drag to orbit · Live Telemetry
        </span>
      </div>
    </div>
  );
};
