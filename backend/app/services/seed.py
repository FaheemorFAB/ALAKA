from datetime import datetime, timezone
import json
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.models import (
    CameraFeed,
    Destination,
    GeofenceZone,
    ManagedIncident,
    RoadCondition,
    SafeZone,
    SafetyZone,
    SurveillanceNode,
)
from app.services.risk_engine import DEFAULT_WEIGHTS, evaluate_zone_risk

INITIAL_HUBS = [
    {
        "city": "Bengaluru",
        "destination_type": "urban",
        "lat": 12.9716,
        "lon": 77.5946,
        "contacts": {"police": "112", "tourist_helpline": "1800-425-4321", "ambulance": "108"},
        "geofences": [
            ("Cubbon Park & Vidhana Soudha Safe Zone", "safe", 12.9763, 77.5929, 1.3, "Well-lit heritage zone with tourist police patrol and active CCTV."),
            ("MG Road & Brigade Road Promenade", "caution", 12.9756, 77.6066, 1.0, "High evening pedestrian density; follow crowd lane guidance."),
            ("KR Market & Kalasipalya Transit Hub", "caution", 12.9634, 77.5762, 0.9, "Dense market footfall and peak traffic congestion."),
            ("Bellandur Lake Perimeter Restricted Edge", "restricted", 12.9362, 77.6647, 1.1, "Restricted shoreline embankment; waterlogging & low lighting after dusk."),
        ],
        "zones": [
            {
                "name": "Cubbon Park & Vidhana Soudha",
                "zone_type": "safe",
                "lat": 12.9763,
                "lon": 77.5929,
                "radius_km": 1.2,
                "boundary": [[12.9825, 77.5865], [12.9825, 77.5995], [12.9702, 77.5995], [12.9702, 77.5865]],
                "crowd": 0.24,
                "road": "open",
                "inc_sev": 1,
                "advisory": "Safe green corridor with 24/7 patrol kiosks and shaded walking paths.",
            },
            {
                "name": "MG Road & Brigade Road Metro Belt",
                "zone_type": "moderate",
                "lat": 12.9756,
                "lon": 77.6066,
                "radius_km": 0.95,
                "boundary": [[12.9800, 77.5998], [12.9800, 77.6145], [12.9695, 77.6145], [12.9695, 77.5998]],
                "crowd": 0.64,
                "road": "congested",
                "inc_sev": 3,
                "advisory": "Moderate crowd density near MG Road Metro and Church Street.",
            },
            {
                "name": "KR Market & Majestic Transit Sector",
                "zone_type": "moderate",
                "lat": 12.9665,
                "lon": 77.5750,
                "radius_km": 1.1,
                "boundary": [[12.9760, 77.5675], [12.9760, 77.5830], [12.9585, 77.5830], [12.9585, 77.5675]],
                "crowd": 0.78,
                "road": "congested",
                "inc_sev": 4,
                "advisory": "Peak commuter & market density; secure belongings and use marked crossings.",
            },
            {
                "name": "Bellandur Lake Embankment Zone",
                "zone_type": "restricted",
                "lat": 12.9362,
                "lon": 77.6647,
                "radius_km": 1.1,
                "boundary": [[12.9435, 77.6540], [12.9435, 77.6765], [12.9280, 77.6765], [12.9280, 77.6540]],
                "crowd": 0.18,
                "road": "restricted",
                "inc_sev": 6,
                "advisory": "Restricted buffer zone: avoid shoreline construction and flooded service lanes.",
            },
        ],
        "nodes": [
            ("BLR-CAM-01", "MG Road Metro Plaza AI Cam", "cctv_ai", 12.9756, 77.6066, "online", 0.62, "YOLO/ByteTrack: 52 pedestrians tracked · nominal flow"),
            ("BLR-CAM-02", "Cubbon Park Bandstand Cam", "cctv_ai", 12.9766, 77.5929, "online", 0.24, "Low crowd density · Safe green status"),
            ("BLR-CAM-03", "KR Market North Gate Crowd Cam", "crowd_sensor", 12.9639, 77.5765, "alert", 0.81, "Elevated market density approaching threshold"),
            ("BLR-RD-04", "Outer Ring Bellandur Beacon", "road_beacon", 12.9348, 77.6752, "online", 0.45, "Waterlogging sensor nominal; service road restricted"),
        ],
        "roads": [
            ("MG Road — Church Street Corridor", "congested", "Evening tourist & metro rush", "Bengaluru Traffic Police", [[12.9758, 77.6005], [12.9754, 77.6115]]),
            ("Bellandur Lake Service Road", "restricted", "Stormwater drain maintenance & restricted access", "BBMP / Traffic Police", [[12.9395, 77.6565], [12.9335, 77.6710]]),
            ("Kasturba Road Heritage Stretch", "open", "Clear traffic flow", "Traffic Control", [[12.9785, 77.5930], [12.9710, 77.5955]]),
        ],
        "safe_zones": [
            ("St. Martha's Hospital Emergency", "hospital", 12.9722, 77.5861, "080-22275081"),
            ("Cubbon Park Police Station", "police", 12.9779, 77.5975, "112"),
            ("Karnataka Tourism Help Desk (MG Road)", "tourist_desk", 12.9752, 77.6041, "1800-425-4321"),
            ("Victoria Hospital Trauma Center", "hospital", 12.9636, 77.5742, "080-26701150"),
        ],
    },
    {
        "city": "Srinagar",
        "destination_type": "mountain",
        "lat": 34.0837,
        "lon": 74.7973,
        "contacts": {"police": "112", "tourist_helpline": "1800-180-7049", "ambulance": "108"},
        "geofences": [
            ("Dal Lake Boulevard Safe Corridor", "safe", 34.1085, 74.8425, 2.2, "High-visibility tourist police patrol and active CCTV coverage."),
            ("NH-44 Ramban-Banihal Slide Watch", "caution", 33.8900, 75.1500, 8.0, "Monitor weather and highway clearance advisories before intercity travel."),
        ],
        "zones": [
            {
                "name": "Dal Lake Boulevard & Shikara Ghat",
                "zone_type": "safe",
                "lat": 34.1085,
                "lon": 74.8425,
                "radius_km": 2.0,
                "boundary": [[34.118, 74.828], [34.118, 74.855], [34.095, 74.855], [34.095, 74.828]],
                "crowd": 0.35,
                "road": "open",
                "inc_sev": 2,
                "advisory": "Active tourist police patrols along Boulevard Road.",
            },
            {
                "name": "Lal Chowk Commercial Core",
                "zone_type": "moderate",
                "lat": 34.0725,
                "lon": 74.8085,
                "radius_km": 1.2,
                "boundary": [[34.080, 74.798], [34.080, 74.819], [34.065, 74.819], [34.065, 74.798]],
                "crowd": 0.58,
                "road": "congested",
                "inc_sev": 3,
                "advisory": "Moderate market congestion during peak shopping hours.",
            },
        ],
        "nodes": [
            ("SRN-CAM-01", "Boulevard Gate AI Camera", "cctv_ai", 34.0952, 74.8364, "online", 0.34, "Normal pedestrian & shikara dock flow"),
            ("SRN-IOT-02", "Lal Chowk Crowd & Air Sensor", "crowd_sensor", 34.0725, 74.8085, "online", 0.58, "Moderate evening market density"),
        ],
        "roads": [
            ("Boulevard Lakefront Drive", "open", "Clear tourist corridor", "J&K Traffic", [[34.086, 74.829], [34.115, 74.848]]),
        ],
        "safe_zones": [
            ("SMHS Hospital Emergency", "hospital", 34.0698, 74.7925, "0194-2504114"),
            ("Tourist Police Station TRC", "police", 34.0752, 74.8195, "112"),
        ],
    },
    {
        "city": "Goa",
        "destination_type": "coastal",
        "lat": 15.4909,
        "lon": 73.8278,
        "contacts": {"police": "112", "coastal_guard": "1554", "ambulance": "108"},
        "geofences": [
            ("Miramar & Panaji Riverfront Safe Zone", "safe", 15.4820, 73.8090, 1.8, "Lifeguard stations & tourist police active."),
            ("Calangute-Baga Rip Tide Watch", "caution", 15.5494, 73.7535, 1.6, "Follow red-flag lifeguard warnings during high tide."),
        ],
        "zones": [
            {
                "name": "Panaji Heritage & Miramar Coast",
                "zone_type": "safe",
                "lat": 15.4909,
                "lon": 73.8278,
                "radius_km": 1.6,
                "boundary": [[15.502, 73.805], [15.502, 73.838], [15.478, 73.838], [15.478, 73.805]],
                "crowd": 0.30,
                "road": "open",
                "inc_sev": 1,
                "advisory": "Safe coastal promenade and heritage quarter.",
            }
        ],
        "nodes": [
            ("GOA-CAM-01", "Calangute Beach Watch Cam", "cctv_ai", 15.5440, 73.7550, "online", 0.52, "Coastal crowd flow nominal"),
        ],
        "roads": [
            ("DB Bandodkar Coastal Road", "open", "Smooth coastal transit", "Goa Traffic", [[15.481, 73.807], [15.499, 73.829]]),
        ],
        "safe_zones": [
            ("Goa Medical College Hospital", "hospital", 15.4623, 73.8576, "0832-2458724"),
            ("Panaji Tourist Police Desk", "police", 15.4989, 73.8278, "112"),
        ],
    },
    {
        "city": "Manali",
        "destination_type": "mountain",
        "lat": 32.2432,
        "lon": 77.1892,
        "contacts": {"police": "112", "mountain_rescue": "1077"},
        "geofences": [
            ("Mall Road Safe Hub", "safe", 32.2432, 77.1892, 1.2, "Pedestrian hub with winter emergency support."),
        ],
        "zones": [
            {
                "name": "Mall Road & Old Manali",
                "zone_type": "safe",
                "lat": 32.2432,
                "lon": 77.1892,
                "radius_km": 1.4,
                "boundary": [[32.254, 77.178], [32.254, 77.199], [32.234, 77.199], [32.234, 77.178]],
                "crowd": 0.42,
                "road": "open",
                "inc_sev": 2,
                "advisory": "Check Atal Tunnel & Rohtang weather advisories before mountain ascents.",
            }
        ],
        "nodes": [
            ("MNL-IOT-01", "Mall Road Weather & Snow Beacon", "weather_iot", 32.2432, 77.1892, "online", 0.40, "Mountain weather telemetry nominal"),
        ],
        "roads": [],
        "safe_zones": [
            ("Mission Hospital Manali", "hospital", 32.2448, 77.1882, "01902-252379"),
        ],
    },
    {
        "city": "Varanasi",
        "destination_type": "pilgrimage",
        "lat": 25.3176,
        "lon": 82.9739,
        "contacts": {"police": "112", "river_patrol": "1090"},
        "geofences": [
            ("Dashashwamedh Ghat Crowd Zone", "caution", 25.3069, 83.0104, 1.1, "Dense evening Aarti crowds; use marked entry/exit corridors."),
        ],
        "zones": [
            {
                "name": "Kashi Vishwanath & Dashashwamedh Ghat",
                "zone_type": "moderate",
                "lat": 25.3088,
                "lon": 83.0102,
                "radius_km": 1.1,
                "boundary": [[25.316, 83.004], [25.316, 83.016], [25.301, 83.016], [25.301, 83.004]],
                "crowd": 0.72,
                "road": "congested",
                "inc_sev": 3,
                "advisory": "High pilgrimage footfall near riverfront ghats.",
            }
        ],
        "nodes": [
            ("VNS-CAM-01", "Dashashwamedh Ghat Crowd AI Cam", "crowd_sensor", 25.3069, 83.0104, "online", 0.72, "Evening pilgrimage crowd monitoring active"),
        ],
        "roads": [],
        "safe_zones": [
            ("BHU Trauma Center", "hospital", 25.2740, 82.9990, "0542-2369044"),
        ],
    },
]


async def seed_initial_data(db: AsyncSession) -> None:
    existing_dest = (await db.execute(select(Destination.id).limit(1))).scalar_one_or_none()
    if existing_dest:
        return

    now = datetime.now(timezone.utc)
    for hub in INITIAL_HUBS:
        city = hub["city"]
        dest = Destination(
            name=city,
            country="India",
            country_code="IN",
            destination_type=hub["destination_type"],
            center_lat=hub["lat"],
            center_lon=hub["lon"],
            emergency_contacts_json=json.dumps(hub["contacts"]),
            risk_weights_json=json.dumps(DEFAULT_WEIGHTS),
            enabled_modules_json=json.dumps(["weather", "cv_crowd", "geofence", "roads", "sos"]),
        )
        db.add(dest)
        await db.flush()

        first_zone_id = None
        for idx, z in enumerate(hub.get("zones", [])):
            score, level, breakdown, explanation = evaluate_zone_risk(
                crowd_density=z["crowd"],
                weather_hazard_level="low",
                road_status=z["road"],
                active_incident_severity=z["inc_sev"],
                is_restricted_zone=(z["zone_type"] == "restricted"),
            )
            zone = SafetyZone(
                destination_id=dest.id,
                name=z["name"],
                zone_type=z["zone_type"],
                center_lat=z["lat"],
                center_lon=z["lon"],
                radius_km=z["radius_km"],
                boundary_geojson=json.dumps(z["boundary"]),
                risk_score=score,
                risk_level=level,
                explanation=explanation,
                factor_breakdown_json=json.dumps(breakdown),
                advisory=z["advisory"],
                active=True,
                updated_at=now,
            )
            db.add(zone)
            await db.flush()
            if idx == 0:
                first_zone_id = zone.id

        for name, z_type, lat, lon, rad, adv in hub["geofences"]:
            db.add(
                GeofenceZone(
                    name=name,
                    city=city,
                    zone_type=z_type,
                    center_lat=lat,
                    center_lon=lon,
                    radius_km=rad,
                    advisory=adv,
                    active=True,
                )
            )

        for code, name, n_type, lat, lon, status, density, event in hub["nodes"]:
            db.add(
                SurveillanceNode(
                    code=code,
                    name=name,
                    node_type=n_type,
                    city=city,
                    lat=lat,
                    lon=lon,
                    status=status,
                    crowd_density=density,
                    last_event=event,
                    updated_at=now,
                )
            )
            if first_zone_id:
                db.add(
                    CameraFeed(
                        destination_id=dest.id,
                        zone_id=first_zone_id,
                        code=code,
                        name=name,
                        mode="recorded_video",
                        stream_uri_reference=f"sample://{city.lower()}_{code.lower()}.mp4",
                        lat=lat,
                        lon=lon,
                        status=status,
                        people_count=int(density * 95),
                        crowd_density=density,
                        crowd_threshold=75,
                        last_event=event,
                        last_heartbeat=now,
                    )
                )

        for r_name, r_status, r_reason, r_src, r_path in hub.get("roads", []):
            db.add(
                RoadCondition(
                    destination_id=dest.id,
                    zone_id=first_zone_id,
                    road_name=r_name,
                    status=r_status,
                    reason=r_reason,
                    source=r_src,
                    path_geojson=json.dumps(r_path),
                    updated_at=now,
                )
            )

        for name, f_type, lat, lon, phone in hub["safe_zones"]:
            db.add(
                SafeZone(
                    name=name,
                    facility_type=f_type,
                    city=city,
                    lat=lat,
                    lon=lon,
                    phone=phone,
                )
            )

        if city == "Bengaluru":
            db.add(
                ManagedIncident(
                    destination_id=dest.id,
                    zone_id=first_zone_id,
                    category="crowd_emergency",
                    title="Peak evening footfall near KR Market North Gate",
                    description="Edge camera BLR-CAM-03 detected crowd density reaching 81% near market entry.",
                    reporting_source="cv_yolo",
                    lat=12.9639,
                    lon=77.5765,
                    severity=6,
                    verification_status="under_review",
                    status="under_review",
                    assigned_responder="Bengaluru Central Patrol Unit 4",
                    created_at=now,
                    updated_at=now,
                )
            )

    await db.commit()


async def ensure_city_infrastructure(db: AsyncSession, city: str, lat: float, lon: float) -> None:
    """Provision baseline surveillance nodes & safe zone if user explores an unseeded region."""
    from app.repositories.safety_repo import list_nearby_nodes

    nearby = await list_nearby_nodes(db, lat, lon, radius_km=35.0)
    if nearby:
        return

    slug = "".join(ch for ch in city.upper() if ch.isalnum())[:4] or "REG"
    now = datetime.now(timezone.utc)
    node_code = f"{slug}-CAM-{abs(hash((round(lat, 2), round(lon, 2)))) % 900 + 100}"
    existing_code = (
        await db.execute(select(SurveillanceNode.id).where(SurveillanceNode.code == node_code))
    ).scalar_one_or_none()
    if not existing_code:
        db.add(
            SurveillanceNode(
                code=node_code,
                name=f"{city} Central Smart Sentinel",
                node_type="cctv_ai",
                city=city,
                lat=lat + 0.008,
                lon=lon + 0.006,
                status="online",
                crowd_density=0.32,
                last_event="Automated regional telemetry initialized",
                updated_at=now,
            )
        )
        db.add(
            SafeZone(
                name=f"{city} Central Emergency & Tourist Desk",
                facility_type="tourist_desk",
                city=city,
                lat=lat - 0.006,
                lon=lon + 0.005,
                phone="112",
            )
        )
        db.add(
            GeofenceZone(
                name=f"{city} Core Transit Safe Corridor",
                city=city,
                zone_type="safe",
                center_lat=lat,
                center_lon=lon,
                radius_km=2.0,
                advisory="Primary urban transit and emergency response coverage.",
                active=True,
            )
        )
        await db.commit()
