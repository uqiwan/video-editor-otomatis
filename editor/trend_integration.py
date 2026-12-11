"""Trend Integration Engine - Auto-detect & integrate trending elements."""

import json
import re
from datetime import datetime, timedelta
from typing import Any

# Mock trending data (dalam production, ini dari API TikTok/Reels/Shorts)
# Struktur ini simulate hasil dari trending API scan
TRENDING_DATABASE = {
    "last_updated": "2026-12-11T00:00:00Z",
    "tiktok": {
        "sounds": [
            {
                "id": "7234567890",
                "name": "Original Sound - Trending Creator",
                "usage_count": 2500000,
                "trend_score": 0.95,
                "category": ["fashion", "lifestyle"],
                "expires_estimate": "2026-12-18",
                "characteristics": "upbeat, energetic, 120 BPM",
            },
            {
                "id": "7234567891",
                "name": "Viral Dance Track 2026",
                "usage_count": 1800000,
                "trend_score": 0.88,
                "category": ["beauty", "skincare"],
                "expires_estimate": "2026-12-15",
                "characteristics": "chill, aesthetic, 95 BPM",
            },
        ],
        "hashtags": [
            {"tag": "#TikTokMadeMeBuyIt", "usage_count": 50000000, "trend_score": 0.98, "category": ["shopping", "affiliate"]},
            {"tag": "#OOTD", "usage_count": 30000000, "trend_score": 0.92, "category": ["fashion"]},
            {"tag": "#SkincareRoutine", "usage_count": 25000000, "trend_score": 0.90, "category": ["skincare", "beauty"]},
            {"tag": "#AffiliateFinds", "usage_count": 8000000, "trend_score": 0.85, "category": ["shopping"]},
        ],
        "formats": [
            {
                "name": "POV: You just discovered...",
                "usage_count": 5000000,
                "trend_score": 0.93,
                "template": "POV: You just discovered [PRODUCT_BENEFIT]",
                "best_for": ["fashion", "beauty", "lifestyle"],
            },
            {
                "name": "Wait for the end reveal",
                "usage_count": 4500000,
                "trend_score": 0.90,
                "template": "Wait for the end... [BUILD_UP] [REVEAL]",
                "best_for": ["transformation", "before_after"],
            },
            {
                "name": "Tell me I'm wrong but...",
                "usage_count": 3800000,
                "trend_score": 0.87,
                "template": "Tell me I'm wrong but [CONTROVERSIAL_OPINION]",
                "best_for": ["controversial", "engagement_bait"],
            },
        ],
        "effects": [
            {"name": "Green Screen", "trend_score": 0.88, "use_case": "product_showcase"},
            {"name": "Zoom Transition", "trend_score": 0.85, "use_case": "attention_grab"},
            {"name": "Text Pop Animation", "trend_score": 0.92, "use_case": "hook_text"},
        ],
    },
    "reels": {
        "sounds": [
            {
                "id": "reels_123456",
                "name": "Aesthetic Vibes - Trending",
                "usage_count": 1200000,
                "trend_score": 0.90,
                "category": ["lifestyle", "aesthetic"],
                "expires_estimate": "2026-12-20",
                "characteristics": "dreamy, smooth, 100 BPM",
            },
        ],
        "hashtags": [
            {"tag": "#ReelsOfInstagram", "usage_count": 80000000, "trend_score": 0.95, "category": ["general"]},
            {"tag": "#AffiliateMarketing", "usage_count": 15000000, "trend_score": 0.88, "category": ["shopping"]},
            {"tag": "#ProductReview", "usage_count": 12000000, "trend_score": 0.86, "category": ["shopping", "review"]},
        ],
        "formats": [
            {
                "name": "Day in the life using...",
                "usage_count": 2000000,
                "trend_score": 0.88,
                "template": "Day in the life using [PRODUCT]",
                "best_for": ["lifestyle", "authentic_review"],
            },
        ],
    },
    "shorts": {
        "sounds": [
            {
                "id": "shorts_789",
                "name": "Shorts Viral Sound",
                "usage_count": 800000,
                "trend_score": 0.85,
                "category": ["how_to", "tutorial"],
                "expires_estimate": "2026-12-16",
                "characteristics": "clear, simple, 110 BPM",
            },
        ],
        "hashtags": [
            {"tag": "#Shorts", "usage_count": 100000000, "trend_score": 0.98, "category": ["general"]},
            {"tag": "#ProductHack", "usage_count": 10000000, "trend_score": 0.87, "category": ["how_to"]},
        ],
        "formats": [
            {
                "name": "Quick tips format",
                "usage_count": 1500000,
                "trend_score": 0.86,
                "template": "[NUMBER] tips for [PROBLEM]",
                "best_for": ["educational", "how_to"],
            },
        ],
    },
}


def get_trending_sounds(
    platform: str = "tiktok",
    kategori_produk: str | None = None,
    top_n: int = 5,
) -> list[dict[str, Any]]:
    """
    Get trending sounds untuk platform & category.

    Args:
        platform: "tiktok", "reels", "shorts"
        kategori_produk: Product category untuk filter
        top_n: Number of results

    Returns:
        List of trending sounds dengan metadata
    """
    platform_data = TRENDING_DATABASE.get(platform.lower(), TRENDING_DATABASE["tiktok"])
    sounds = platform_data.get("sounds", [])

    # Filter by category if provided
    if kategori_produk:
        sounds = [
            s for s in sounds
            if not s.get("category") or kategori_produk.lower() in [c.lower() for c in s.get("category", [])]
        ]

    # Sort by trend score
    sounds.sort(key=lambda x: x.get("trend_score", 0), reverse=True)

    # Add expiry warning
    for sound in sounds[:top_n]:
        expires = sound.get("expires_estimate", "")
        if expires:
            try:
                expire_date = datetime.fromisoformat(expires.replace("Z", "+00:00"))
                days_left = (expire_date - datetime.now()).days
                sound["days_until_expires"] = days_left
                sound["urgency"] = "high" if days_left <= 3 else ("medium" if days_left <= 7 else "low")
            except:
                sound["days_until_expires"] = None
                sound["urgency"] = "unknown"

    return sounds[:top_n]


def get_trending_hashtags(
    platform: str = "tiktok",
    kategori_produk: str | None = None,
    top_n: int = 10,
) -> list[dict[str, Any]]:
    """
    Get trending hashtags untuk platform & category.

    Returns:
        List of trending hashtags dengan usage stats
    """
    platform_data = TRENDING_DATABASE.get(platform.lower(), TRENDING_DATABASE["tiktok"])
    hashtags = platform_data.get("hashtags", [])

    # Filter by category
    if kategori_produk:
        hashtags = [
            h for h in hashtags
            if not h.get("category") or kategori_produk.lower() in [c.lower() for c in h.get("category", [])]
        ]

    # Sort by trend score
    hashtags.sort(key=lambda x: x.get("trend_score", 0), reverse=True)

    return hashtags[:top_n]


def get_trending_formats(
    platform: str = "tiktok",
    kategori_produk: str | None = None,
    top_n: int = 5,
) -> list[dict[str, Any]]:
    """
    Get trending video formats/templates.

    Returns:
        List of trending formats dengan templates
    """
    platform_data = TRENDING_DATABASE.get(platform.lower(), TRENDING_DATABASE["tiktok"])
    formats = platform_data.get("formats", [])

    # Filter by category
    if kategori_produk:
        formats = [
            f for f in formats
            if not f.get("best_for") or kategori_produk.lower() in [c.lower() for c in f.get("best_for", [])]
        ]

    # Sort by trend score
    formats.sort(key=lambda x: x.get("trend_score", 0), reverse=True)

    return formats[:top_n]


def apply_trending_format_to_hook(
    hook_text: str,
    format_template: dict[str, Any],
    product_name: str | None = None,
) -> str:
    """
    Apply trending format template ke hook text.

    Args:
        hook_text: Original hook text
        format_template: Trending format dari get_trending_formats
        product_name: Product name untuk replacement

    Returns:
        Hook text dengan trending format applied
    """
    template = format_template.get("template", "")

    # Extract benefit dari hook text
    benefit_match = re.search(r"(GLOWING|CERAH|HALUS|HEMAT|NYAMAN|CEPAT|MUDAH)", hook_text, re.IGNORECASE)
    benefit = benefit_match.group(1) if benefit_match else "HASIL MAKSIMAL"

    # Extract problem dari hook text
    problem_match = re.search(r"(SUSAH|GAK BISA|MASALAH|INSECURE)", hook_text, re.IGNORECASE)
    problem = problem_match.group(0) if problem_match else "MASALAH ANDA"

    # Apply template
    result = template
    result = result.replace("[PRODUCT_BENEFIT]", benefit)
    result = result.replace("[PROBLEM]", problem)
    result = result.replace("[PRODUCT]", product_name or "PRODUK INI")
    result = result.replace("[CONTROVERSIAL_OPINION]", hook_text[:50])

    return result.upper()


def generate_trending_caption(
    narasi_text: str,
    platform: str = "tiktok",
    kategori_produk: str | None = None,
    include_hashtags: bool = True,
    include_cta: bool = True,
) -> dict[str, Any]:
    """
    Generate caption dengan trending hashtags & format.

    Returns:
        Dict dengan caption, hashtags, cta
    """
    # Get top trending hashtags
    hashtags = get_trending_hashtags(platform, kategori_produk, top_n=5)

    # Build caption
    caption_parts = []

    # Extract hook dari narasi (first sentence)
    sentences = narasi_text.split(".")
    hook = sentences[0].strip() if sentences else narasi_text[:100]
    caption_parts.append(hook)

    # Add trending format hint
    formats = get_trending_formats(platform, kategori_produk, top_n=1)
    if formats:
        format_name = formats[0].get("name", "")
        if format_name:
            caption_parts.append(f"\n\n{format_name}")

    # Add CTA
    if include_cta:
        caption_parts.append("\n\n🛒 Link di bio • Promo terbatas")

    # Add hashtags
    hashtag_text = ""
    if include_hashtags and hashtags:
        tags = [h["tag"] for h in hashtags[:5]]
        hashtag_text = " ".join(tags)
        caption_parts.append(f"\n\n{hashtag_text}")

    caption = "".join(caption_parts)

    return {
        "caption": caption,
        "hashtags": [h["tag"] for h in hashtags[:5]],
        "hashtag_reach_potential": sum(h.get("usage_count", 0) for h in hashtags[:5]),
        "character_count": len(caption),
        "platform_limit": 2200 if platform == "tiktok" else 2200,  # TikTok & IG both 2200
        "within_limit": len(caption) <= 2200,
    }


def recommend_trending_integration(
    info_proyek: Any,
    platform: str = "tiktok",
) -> dict[str, Any]:
    """
    Comprehensive trending recommendations untuk video.

    Returns:
        Full trending integration plan
    """
    kategori = info_proyek.kategori_produk or info_proyek.preset or "umum"

    # Get trending elements
    sounds = get_trending_sounds(platform, kategori, top_n=3)
    hashtags = get_trending_hashtags(platform, kategori, top_n=5)
    formats = get_trending_formats(platform, kategori, top_n=3)

    # Calculate trend expiry urgency
    urgent_sounds = [s for s in sounds if s.get("urgency") == "high"]

    recommendations = {
        "platform": platform,
        "category": kategori,
        "trending_sounds": sounds,
        "trending_hashtags": hashtags,
        "trending_formats": formats,
        "integration_priority": [],
        "urgency_alerts": [],
    }

    # Priority recommendations
    if sounds:
        recommendations["integration_priority"].append({
            "type": "sound",
            "item": sounds[0],
            "action": f"Use sound: {sounds[0]['name']}",
            "impact": "High - algorithm boost",
        })

    if formats:
        recommendations["integration_priority"].append({
            "type": "format",
            "item": formats[0],
            "action": f"Apply format: {formats[0]['name']}",
            "impact": "High - engagement boost",
        })

    if hashtags:
        recommendations["integration_priority"].append({
            "type": "hashtag",
            "item": hashtags[:3],
            "action": f"Add hashtags: {', '.join([h['tag'] for h in hashtags[:3]])}",
            "impact": "Medium - discoverability boost",
        })

    # Urgency alerts
    if urgent_sounds:
        for sound in urgent_sounds:
            recommendations["urgency_alerts"].append({
                "type": "sound_expiring",
                "message": f"⚠️ Sound '{sound['name']}' expires in {sound['days_until_expires']} days!",
                "action": "Use immediately for maximum trend benefit",
            })

    return recommendations


def track_trend_performance(
    trend_id: str,
    platform: str,
    actual_views: int,
    actual_engagement: float,
) -> dict[str, Any]:
    """
    Track performance dari trending element yang dipakai.
    (Untuk learning & future optimization)

    Returns:
        Performance analysis
    """
    # This would store to database in production
    return {
        "trend_id": trend_id,
        "platform": platform,
        "actual_views": actual_views,
        "actual_engagement": actual_engagement,
        "tracked_at": datetime.now().isoformat(),
        "status": "tracked",
    }


def calculate_trend_freshness_score(
    trend_item: dict[str, Any],
) -> float:
    """
    Calculate freshness score (0-1) untuk trending item.
    Semakin fresh, semakin tinggi score.
    """
    # Based on days until expires
    days_left = trend_item.get("days_until_expires")
    if days_left is None:
        return 0.7  # Unknown expiry, assume moderate freshness

    if days_left <= 2:
        return 0.95  # Very fresh, use immediately
    elif days_left <= 5:
        return 0.85  # Fresh
    elif days_left <= 10:
        return 0.70  # Still good
    else:
        return 0.50  # Getting old


if __name__ == "__main__":
    print("=" * 60)
    print("TREND INTEGRATION ENGINE - TEST")
    print("=" * 60)

    # Test trending sounds
    print("\nTrending Sounds (TikTok - Fashion):")
    sounds = get_trending_sounds("tiktok", "fashion", top_n=3)
    for i, s in enumerate(sounds, 1):
        print(f"{i}. {s['name']}")
        print(f"   Trend Score: {s['trend_score']:.0%} | Usage: {s['usage_count']:,}")
        print(f"   Expires in: {s.get('days_until_expires', '?')} days | Urgency: {s.get('urgency', '?')}")

    # Test trending hashtags
    print("\nTrending Hashtags (TikTok - Fashion):")
    hashtags = get_trending_hashtags("tiktok", "fashion", top_n=5)
    for i, h in enumerate(hashtags, 1):
        print(f"{i}. {h['tag']} - {h['trend_score']:.0%} | {h['usage_count']:,} uses")

    # Test trending formats
    print("\nTrending Formats (TikTok - Fashion):")
    formats = get_trending_formats("tiktok", "fashion", top_n=3)
    for i, f in enumerate(formats, 1):
        print(f"{i}. {f['name']} - {f['trend_score']:.0%}")
        print(f"   Template: {f['template']}")

    # Test caption generation
    print("\n" + "=" * 60)
    print("CAPTION GENERATION TEST")
    print("=" * 60)
    narasi_sample = "Paha besar susah cari celana. Riliza celana jumbo langsung nyaman."
    caption_result = generate_trending_caption(narasi_sample, "tiktok", "fashion")
    print(f"\nGenerated Caption ({caption_result['character_count']} chars):")
    print(caption_result['caption'])
    print(f"\nHashtag Reach Potential: {caption_result['hashtag_reach_potential']:,}")
