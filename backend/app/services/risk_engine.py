import re
from typing import Literal
from app.schemas.safety import GeofenceOut, IncidentOut, SurveillanceNodeOut, WeatherSnapshot

CATEGORY_RULES: list[tuple[str, tuple[str, ...], int, str]] = [
    (
        "seismic",
        ("earthquake", "tremor", "seismic", "aftershock", "quake"),
        7,
        "Move away from tall structures and monitor official seismic updates.",
    ),
    (
        "weather",
        ("landslide", "flash flood", "flood", "cyclone", "avalanche", "cloudburst", "storm", "heavy rain", "snowfall"),
        6,
        "Avoid mountain highways, riverbanks, and low-lying tourist zones.",
    ),
    (
        "unrest",
        ("protest", "curfew", "shutdown", "clash", "strike", "bandh", "unrest", "evacuation", "lockdown"),
        7,
        "Avoid public demonstrations and stay inside verified accommodation zones.",
    ),
    (
        "crime",
        ("robbery", "scam", "assault", "theft", "attack", "shooting", "arrest", "fraud", "snatching"),
        6,
        "Keep valuables secured, avoid isolated areas after dark, and use verified transport.",
    ),
    (
        "traffic",
        ("highway closed", "road blocked", "accident", "traffic", "diversion", "jam", "flight cancelled", "closure"),
        4,
        "Expect route delays; verify transit status before departing.",
    ),
    (
        "health",
        ("outbreak", "heatwave", "air quality", "aqi", "contamination", "hospital", "dengue"),
        5,
        "Follow local health advisories, stay hydrated, and carry emergency contacts.",
    ),
]


def classify_headline_deterministic(title: str, summary: str = "") -> tuple[str, int, str]:
    text = f"{title} {summary}".lower()
    for category, keywords, base_sev, action in CATEGORY_RULES:
        hits = sum(1 for kw in keywords if kw in text)
        if hits > 0:
            severity = min(9, base_sev + (hits - 1))
            return category, severity, action
    return "advisory", 2, "Stay aware of local updates and keep emergency numbers accessible."


def compute_safety_score(
    weather: WeatherSnapshot,
    incidents: list[IncidentOut],
    geofences: list[GeofenceOut],
    nodes: list[SurveillanceNodeOut],
    active_sos_count: int,
) -> tuple[int, Literal["Safe", "Caution", "Elevated", "Critical"], str]:
    score = 96.0

    # Weather penalty
    weather_penalty = {"low": 0, "moderate": 6, "high": 14, "severe": 24}.get(weather.hazard_level, 0)
    score -= weather_penalty

    # News & seismic penalty (top 6 highest-severity nearby incidents)
    sorted_inc = sorted(incidents, key=lambda x: x.severity, reverse=True)[:6]
    for idx, inc in enumerate(sorted_inc):
        weight = 1.0 / (1.0 + 0.35 * idx)
        if inc.severity >= 7:
            score -= 7.5 * weight
        elif inc.severity >= 5:
            score -= 4.5 * weight
        elif inc.severity >= 3:
            score -= 2.0 * weight

    # Geofence breach penalty
    for gf in geofences:
        if gf.is_inside and gf.zone_type == "restricted":
            score -= 22
        elif gf.is_inside and gf.zone_type == "caution":
            score -= 10

    # Surveillance anomaly penalty
    alert_nodes = [n for n in nodes if n.status == "alert"]
    score -= min(15, len(alert_nodes) * 5)

    # Active SOS proximity penalty
    score -= min(12, active_sos_count * 4)

    final_score = max(12, min(99, int(round(score))))
    if final_score >= 80:
        level: Literal["Safe", "Caution", "Elevated", "Critical"] = "Safe"
    elif final_score >= 60:
        level = "Caution"
    elif final_score >= 40:
        level = "Elevated"
    else:
        level = "Critical"

    # Build human-readable tactical summary
    highlights: list[str] = []
    if any(gf.is_inside and gf.zone_type == "restricted" for gf in geofences):
        highlights.append("You are inside an active restricted geofence.")
    if weather.hazard_level in ("high", "severe"):
        highlights.append(weather.advisory)
    high_inc = [i for i in sorted_inc if i.severity >= 6]
    if high_inc:
        highlights.append(f"{len(high_inc)} elevated local incident(s) detected nearby.")
    if alert_nodes:
        highlights.append(f"{len(alert_nodes)} surveillance node(s) reporting active anomalies.")
    if not highlights:
        highlights.append("No severe safety anomalies detected in your immediate radius. Normal tourist precautions apply.")

    return final_score, level, " ".join(highlights)


def verify_claim_deterministic(claim: str, headlines: list[dict]) -> dict:
    tokens = {
        w for w in re.findall(r"[a-z0-9]{4,}", claim.lower())
        if w not in {"that", "this", "with", "from", "have", "about", "there", "near", "today", "news"}
    }
    if not headlines:
        return {
            "verdict": "UNVERIFIED",
            "confidence": 38,
            "summary": (
                "No corroborating local headlines were found in recent Google News feeds for this claim. "
                "Unverified viral alerts should not be acted upon without official confirmation."
            ),
            "recommended_action": "Check local police/tourism helplines or wait for multi-source confirmation.",
        }

    best_overlap = 0
    for h in headlines:
        h_tokens = set(re.findall(r"[a-z0-9]{4,}", f"{h['title']} {h.get('summary', '')}".lower()))
        overlap = len(tokens & h_tokens)
        best_overlap = max(best_overlap, overlap)

    if best_overlap >= 3 or (len(tokens) <= 3 and best_overlap >= 2):
        return {
            "verdict": "VERIFIED",
            "confidence": min(92, 65 + best_overlap * 6),
            "summary": (
                f"Corroborated by {len(headlines)} recent regional headline(s) matching key event details. "
                "Local media outlets are actively reporting related developments."
            ),
            "recommended_action": "Follow official route diversions and local authority advisories linked below.",
        }
    return {
        "verdict": "CAUTION",
        "confidence": 54,
        "summary": (
            f"Found {len(headlines)} related regional article(s), but exact claim specifics are only partially matched. "
            "Treat unconfirmed details cautiously."
        ),
        "recommended_action": "Stick to verified transit hubs and re-check official feeds in 15 minutes.",
    }


DEFAULT_WEIGHTS: dict[str, float] = {
    "crowd_congestion": 0.25,
    "weather_hazards": 0.20,
    "road_hazards": 0.15,
    "verified_incidents": 0.25,
    "restricted_area_conditions": 0.15,
}


def evaluate_zone_risk(
    *,
    crowd_density: float,
    weather_hazard_level: str,
    road_status: str,
    active_incident_severity: int,
    is_restricted_zone: bool,
    weights: dict[str, float] | None = None,
) -> tuple[int, Literal["Safe", "Moderate", "High", "Unknown"], dict[str, float], str]:
    """
    Deterministic explainable TravelGuard Risk Formula:
    Rz = sum(w_i * s_i), normalized to [0, 100].
    0-29 -> Safe (Green), 30-59 -> Moderate (Yellow), 60-100 -> High (Red).
    """
    w = weights or DEFAULT_WEIGHTS
    total_w = sum(w.values()) or 1.0

    s_crowd = min(100.0, max(0.0, crowd_density * 100.0))
    s_weather = {"low": 8.0, "moderate": 38.0, "high": 72.0, "severe": 96.0}.get(weather_hazard_level, 15.0)
    s_road = {"open": 5.0, "congested": 48.0, "restricted": 74.0, "closed": 92.0}.get(road_status, 10.0)
    s_inc = min(100.0, max(0.0, active_incident_severity * 10.0))
    s_rest = 78.0 if is_restricted_zone else 8.0

    breakdown = {
        "crowd_congestion": round(s_crowd, 1),
        "weather_hazards": round(s_weather, 1),
        "road_hazards": round(s_road, 1),
        "verified_incidents": round(s_inc, 1),
        "restricted_area_conditions": round(s_rest, 1),
    }
    rz = (
        w.get("crowd_congestion", 0.25) * s_crowd
        + w.get("weather_hazards", 0.20) * s_weather
        + w.get("road_hazards", 0.15) * s_road
        + w.get("verified_incidents", 0.25) * s_inc
        + w.get("restricted_area_conditions", 0.15) * s_rest
    ) / total_w

    score = max(0, min(100, int(round(rz))))
    if score <= 29:
        level: Literal["Safe", "Moderate", "High", "Unknown"] = "Safe"
    elif score <= 59:
        level = "Moderate"
    else:
        level = "High"

    top_factors = sorted(breakdown.items(), key=lambda kv: kv[1], reverse=True)[:2]
    explanation = (
        f"Zone score {score}/100 ({level}) via Rz=Σ(wi·si). "
        f"Primary drivers: {top_factors[0][0].replace('_', ' ')} ({top_factors[0][1]:.0f}), "
        f"{top_factors[1][0].replace('_', ' ')} ({top_factors[1][1]:.0f})."
    )
    return score, level, breakdown, explanation

