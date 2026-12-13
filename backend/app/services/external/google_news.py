from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import unescape
import logging
from urllib.parse import urlencode
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
import httpx
from app.core.config import get_settings

logger = logging.getLogger(__name__)

GOOGLE_NEWS_RSS_URL = "https://news.google.com/rss/search"
SAFETY_KEYWORDS = (
    'alert OR advisory OR traffic OR landslide OR flood OR storm OR protest OR closure OR '
    'emergency OR security OR safety OR police OR weather OR tourist'
)


def _clean_summary(raw_desc: str) -> str:
    if not raw_desc:
        return ""
    try:
        text = BeautifulSoup(unescape(raw_desc), "html.parser").get_text(separator=" ", strip=True)
        return text[:360] + ("..." if len(text) > 360 else "")
    except Exception:
        return raw_desc[:300]


def _parse_pubdate(raw: str) -> datetime:
    if not raw:
        return datetime.now(timezone.utc)
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return datetime.now(timezone.utc)


async def fetch_local_safety_news(
    city: str,
    country_code: str = "IN",
    when: str = "2d",
    limit: int = 12,
    safety_focused: bool = True,
    raw_query: str = "",
) -> list[dict]:
    settings = get_settings()
    if raw_query.strip():
        q = f"{raw_query.strip()} when:{when}"
    else:
        clean_city = city.replace('"', " ").strip()
        if not clean_city:
            return []
        city_expr = f'"{clean_city}"' if " " in clean_city else clean_city
        q = f"{city_expr} ({SAFETY_KEYWORDS}) when:{when}" if safety_focused else f"{city_expr} when:{when}"
    gl = country_code if len(country_code) == 2 else "US"
    url = f"{GOOGLE_NEWS_RSS_URL}?{urlencode({'q': q, 'hl': 'en', 'gl': gl, 'ceid': f'{gl}:en'})}"
    headers = {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36"
    }
    try:
        async with httpx.AsyncClient(timeout=settings.http_timeout_seconds, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)
            resp.raise_for_status()
        root = ET.fromstring(resp.text)
    except Exception as exc:
        logger.warning("Google News RSS fetch failed for %r: %s", city, exc)
        return []

    items: list[dict] = []
    for item in root.findall(".//item"):
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        if not title or not link:
            continue
        source_el = item.find("source")
        source_name = (source_el.text or "").strip() if source_el is not None else "Google News"
        summary = _clean_summary(item.findtext("description") or "")
        pub_dt = _parse_pubdate(item.findtext("pubDate") or "")
        items.append(
            {
                "title": title[:310],
                "summary": summary or title,
                "url": link[:590],
                "source_name": source_name or "Regional Media",
                "published_at": pub_dt,
            }
        )
        if len(items) >= limit:
            break
    return items
