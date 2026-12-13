import json
import logging
from typing import Optional
import httpx
from app.core.config import get_settings

logger = logging.getLogger(__name__)


async def classify_news_with_gemini(city: str, articles: list[dict]) -> Optional[list[dict]]:
    """Classify news headlines into structured tourist safety categories via Gemini."""
    settings = get_settings()
    if not settings.gemini_api_key or not articles:
        return None

    compact = [
        {"idx": i, "title": a["title"], "summary": a.get("summary", "")[:220]}
        for i, a in enumerate(articles[:10])
    ]
    prompt = (
        f"You are a tourist safety analyst for {city}. Classify each news item into JSON array items "
        f"with keys: idx (int), category (one of: weather, seismic, unrest, crime, traffic, health, advisory), "
        f"severity (int 1-10 where 1-3 is low/routine, 4-6 is caution, 7-10 is critical danger to tourists), "
        f"tourist_action (short <=120 char actionable advice). Return ONLY valid JSON array.\n\n"
        f"Items:\n{json.dumps(compact)}"
    )
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.15,
            "responseMimeType": "application/json",
        },
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                url,
                headers={"x-goog-api-key": settings.gemini_api_key, "Content-Type": "application/json"},
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return parsed
    except Exception as exc:
        logger.warning("Gemini batch classification failed (using deterministic fallback): %s", exc)
    return None


async def verify_claim_with_gemini(claim: str, city: str, headlines: list[dict]) -> Optional[dict]:
    """Verify a tourist safety claim/rumor against fetched Google News headlines."""
    settings = get_settings()
    if not settings.gemini_api_key:
        return None

    context = "\n".join(
        f"- [{h.get('source_name', 'Media')}] {h['title']}" for h in headlines[:10]
    ) or "No matching local news headlines found."
    prompt = (
        f"Analyze this tourist safety claim for location '{city or 'unspecified'}'.\n"
        f"Claim: {claim}\n\nRecent Google News headlines:\n{context}\n\n"
        "Respond ONLY as a JSON object with keys:\n"
        'verdict: one of "VERIFIED", "CAUTION", "UNVERIFIED", "MISLEADING"\n'
        "confidence: integer 0-100\n"
        "summary: 2 concise sentences explaining what news evidence confirms or contradicts.\n"
        "recommended_action: 1 concise sentence advising a tourist what to do right now."
    )
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                url,
                headers={"x-goog-api-key": settings.gemini_api_key, "Content-Type": "application/json"},
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        if isinstance(parsed, dict) and parsed.get("verdict") in {"VERIFIED", "CAUTION", "UNVERIFIED", "MISLEADING"}:
            return parsed
    except Exception as exc:
        logger.warning("Gemini claim verification failed (using deterministic fallback): %s", exc)
    return None
