"""Dynamic CTA Generator - Generate action-oriented CTA dengan urgency & benefit focus."""

import re
from typing import Any

# Action verbs yang proven convert
ACTION_VERBS = {
    "high_urgency": ["GRAB", "SECURE", "CLAIM", "GET", "DAPATKAN", "AMBIL"],
    "medium_urgency": ["SHOP", "BELI", "ORDER", "PESAN", "CHECKOUT"],
    "low_urgency": ["LEARN", "DISCOVER", "EXPLORE", "CEK", "LIHAT"],
}

# Urgency triggers
URGENCY_TRIGGERS = {
    "time": [
        "HARI INI SAJA",
        "SEKARANG JUGA",
        "BERAKHIR TENGAH MALAM",
        "3 JAM LAGI",
        "BESOK HARGA NAIK",
        "FLASH SALE",
    ],
    "scarcity": [
        "STOCK TERBATAS",
        "HANYA TERSISA {} UNIT",
        "SOLD OUT CEPAT",
        "LIMITED EDITION",
        "EXCLUSIVE OFFER",
    ],
    "social": [
        "2000+ ORANG BELI HARI INI",
        "VIRAL SEKARANG",
        "BEST SELLER",
        "TRENDING #1",
    ],
}

# Benefit recap templates
BENEFIT_RECAP = [
    "[BENEFIT] MULAI SEKARANG",
    "SOLUSI [PROBLEM] ADA DI SINI",
    "[BENEFIT] TANPA RIBET",
    "BEBAS [PROBLEM] SELAMANYA",
    "DAPATKAN [BENEFIT] CUMA [PRICE]",
]

# CTA placement strategies
CTA_STRATEGIES = {
    "soft_early": {
        "timing": "early",  # ~10-15s mark
        "tone": "informative",
        "example": "Mau tau lebih lanjut? Swipe up",
        "conversion_goal": "awareness",
    },
    "mid_product": {
        "timing": "mid",  # ~20-25s mark
        "tone": "persuasive",
        "example": "Stock terbatas • Klik link sekarang",
        "conversion_goal": "consideration",
    },
    "hard_final": {
        "timing": "end",  # ~30s+ mark
        "tone": "urgent",
        "example": "GRAB NOW • 50% OFF berakhir hari ini",
        "conversion_goal": "decision",
    },
}

# Platform-specific CTA styles
PLATFORM_CTA = {
    "tiktok": {
        "format": "emoji + action + urgency",
        "max_length": 50,
        "emoji_usage": "high",
        "examples": ["🛒 BELI SEKARANG • DISKON 50% HARI INI"],
    },
    "reels": {
        "format": "action + benefit + link",
        "max_length": 60,
        "emoji_usage": "medium",
        "examples": ["Shop now for glowing skin • Link in bio"],
    },
    "shorts": {
        "format": "action + urgency + visual_cue",
        "max_length": 55,
        "emoji_usage": "medium",
        "examples": ["GRAB NOW ⬇️ Limited stock"],
    },
}


def extract_top_benefit(narasi_text: str) -> str:
    """Extract top benefit dari narasi untuk CTA."""
    patterns = [
        r"(glowing|cerah|halus|putih|kenyal|sehat|bebas)\s+\w+",
        r"langsung\s+(\w+)",
        r"tanpa\s+(\w+\s+\w+)",
        r"hemat\s+([\w\s]+)",
        r"(nyaman|aman|praktis|mudah|cepat)",
    ]

    for p in patterns:
        m = re.search(p, narasi_text.lower())
        if m:
            return m.group(0).strip().upper()

    return "HASIL MAKSIMAL"


def extract_problem(narasi_text: str) -> str:
    """Extract problem dari narasi untuk CTA."""
    patterns = [
        r"susah\s+(\w+\s+\w+)",
        r"gak\s+bisa\s+(\w+)",
        r"masalah\s+(\w+)",
        r"insecure\s+karena\s+(\w+)",
    ]

    for p in patterns:
        m = re.search(p, narasi_text.lower())
        if m:
            return m.group(1).strip().upper()

    return "MASALAH ANDA"


def generate_cta_variants(
    narasi_text: str,
    kategori_produk: str | None = None,
    platform: str = "tiktok",
    harga_range: str | None = None,
    stock_info: dict[str, Any] | None = None,
    jumlah: int = 5,
) -> list[dict[str, Any]]:
    """
    Generate multiple CTA variants dengan action-oriented + urgency + benefit.

    Args:
        narasi_text: Full narasi text
        kategori_produk: Product category
        platform: Target platform (tiktok/reels/shorts)
        harga_range: Price range (optional, e.g., "50K-100K")
        stock_info: Stock information (optional, e.g., {"remaining": 15, "sold_today": 200})
        jumlah: Number of variants to generate

    Returns:
        List of CTA dicts dengan text, type, urgency_level, conversion_score, timing
    """
    benefit = extract_top_benefit(narasi_text)
    problem = extract_problem(narasi_text)

    platform_style = PLATFORM_CTA.get(platform.lower(), PLATFORM_CTA["tiktok"])

    variants = []

    # Strategy 1: Benefit-driven CTA
    for verb in ACTION_VERBS["high_urgency"][:2]:
        for urgency in URGENCY_TRIGGERS["time"][:2]:
            cta_text = f"{verb} {benefit} • {urgency}"

            # Add emoji for TikTok
            if platform.lower() == "tiktok" and platform_style["emoji_usage"] == "high":
                cta_text = "🛒 " + cta_text

            # Truncate if too long
            if len(cta_text) > platform_style["max_length"]:
                cta_text = cta_text[:platform_style["max_length"] - 3] + "..."

            variants.append({
                "text": cta_text,
                "type": "benefit_urgent",
                "urgency_level": "high",
                "conversion_score": 0.88,
                "timing": "end",
                "placement": "hard_final",
                "reasoning": "Benefit + urgency proven convert",
            })

    # Strategy 2: Scarcity-driven CTA
    if stock_info and stock_info.get("remaining"):
        remaining = stock_info["remaining"]
        if remaining < 50:
            for verb in ACTION_VERBS["high_urgency"][:1]:
                scarcity_text = f"STOCK TINGGAL {remaining}"
                cta_text = f"{verb} SEKARANG • {scarcity_text}"

                if platform.lower() == "tiktok":
                    cta_text = "⚠️ " + cta_text

                variants.append({
                    "text": cta_text,
                    "type": "scarcity_urgent",
                    "urgency_level": "very_high",
                    "conversion_score": 0.92,
                    "timing": "end",
                    "placement": "hard_final",
                    "reasoning": "Real scarcity creates FOMO",
                })

    # Strategy 3: Social proof CTA
    if stock_info and stock_info.get("sold_today"):
        sold = stock_info["sold_today"]
        if sold > 100:
            for verb in ACTION_VERBS["medium_urgency"][:1]:
                social_text = f"{sold}+ ORANG BELI HARI INI"
                cta_text = f"{social_text} • {verb} SEKARANG"

                if platform.lower() == "tiktok":
                    cta_text = "🔥 " + cta_text

                variants.append({
                    "text": cta_text,
                    "type": "social_proof",
                    "urgency_level": "medium",
                    "conversion_score": 0.85,
                    "timing": "end",
                    "placement": "hard_final",
                    "reasoning": "Social proof reduces purchase anxiety",
                })

    # Strategy 4: Problem-solution CTA
    for verb in ACTION_VERBS["high_urgency"][:1]:
        cta_text = f"{verb} SOLUSI {problem} • LINK DI BIO"

        if platform.lower() == "tiktok":
            cta_text = "✅ " + cta_text

        if len(cta_text) > platform_style["max_length"]:
            cta_text = f"{verb} SOLUSI {problem}"

        variants.append({
            "text": cta_text,
            "type": "problem_solution",
            "urgency_level": "medium",
            "conversion_score": 0.80,
            "timing": "end",
            "placement": "hard_final",
            "reasoning": "Direct problem resolution appeal",
        })

    # Strategy 5: Price-value CTA (if price available)
    if harga_range:
        for verb in ACTION_VERBS["high_urgency"][:1]:
            cta_text = f"{verb} {benefit} CUMA {harga_range} • DISKON HARI INI"

            if platform.lower() == "tiktok":
                cta_text = "💰 " + cta_text

            if len(cta_text) > platform_style["max_length"]:
                cta_text = f"{verb} CUMA {harga_range} • DISKON HARI INI"

            variants.append({
                "text": cta_text,
                "type": "price_value",
                "urgency_level": "high",
                "conversion_score": 0.86,
                "timing": "end",
                "placement": "hard_final",
                "reasoning": "Price anchor + value perception",
            })

    # Strategy 6: Soft CTA (early placement)
    for verb in ACTION_VERBS["low_urgency"][:2]:
        cta_text = f"{verb} LEBIH LANJUT ⬇️"

        variants.append({
            "text": cta_text,
            "type": "soft_informative",
            "urgency_level": "low",
            "conversion_score": 0.65,
            "timing": "early",
            "placement": "soft_early",
            "reasoning": "Low friction early engagement",
        })

    # Sort by conversion score
    variants.sort(key=lambda x: x["conversion_score"], reverse=True)

    # Return top N unique
    seen = set()
    result = []
    for v in variants:
        if v["text"] not in seen:
            seen.add(v["text"])
            result.append(v)
            if len(result) >= jumlah:
                break

    return result


def build_multi_stage_cta(
    narasi_text: str,
    durasi_total: float,
    kategori_produk: str | None = None,
    platform: str = "tiktok",
) -> dict[str, Any]:
    """
    Build multi-stage CTA strategy (soft → mid → hard).

    Returns:
        Dict dengan soft_cta, mid_cta, hard_cta dengan timing masing-masing
    """
    benefit = extract_top_benefit(narasi_text)

    # Soft CTA (~40% durasi total)
    soft_timing = durasi_total * 0.4
    soft_cta = {
        "text": "Mau tau lebih? Swipe up ⬆️",
        "timing_seconds": soft_timing,
        "duration": 2.5,
        "style": "subtle",
        "animation": "fade_in",
    }

    # Mid CTA (~65% durasi total)
    mid_timing = durasi_total * 0.65
    mid_cta = {
        "text": f"DAPATKAN {benefit} • CEK LINK",
        "timing_seconds": mid_timing,
        "duration": 3.0,
        "style": "moderate",
        "animation": "slide_up",
    }

    # Hard CTA (end)
    hard_timing = max(durasi_total - 4.0, durasi_total * 0.85)
    hard_cta = {
        "text": f"🛒 BELI SEKARANG • DISKON BERAKHIR HARI INI",
        "timing_seconds": hard_timing,
        "duration": 4.0,
        "style": "prominent",
        "animation": "zoom_bounce",
    }

    return {
        "strategy": "multi_stage",
        "soft_cta": soft_cta,
        "mid_cta": mid_cta,
        "hard_cta": hard_cta,
        "total_cta_moments": 3,
        "reasoning": "Progressive urgency build-up maximizes conversion at different viewer commitment levels",
    }


def score_cta_text(cta_text: str) -> dict[str, float]:
    """Score existing CTA text berdasarkan best practices."""
    cta_lower = cta_text.lower()

    scores = {
        "action_oriented": 0.0,
        "urgency": 0.0,
        "benefit_clear": 0.0,
        "length_optimal": 0.0,
        "overall": 0.0,
    }

    # Check action verbs
    all_verbs = [v for verbs in ACTION_VERBS.values() for v in verbs]
    if any(verb.lower() in cta_lower for verb in all_verbs):
        scores["action_oriented"] = 1.0

    # Check urgency triggers
    all_urgency = [u for triggers in URGENCY_TRIGGERS.values() for u in triggers]
    if any(urg.lower() in cta_lower for urg in all_urgency):
        scores["urgency"] = 1.0

    # Check benefit mention
    benefit_words = ["glowing", "cerah", "hemat", "bebas", "nyaman", "cepat", "mudah"]
    if any(bw in cta_lower for bw in benefit_words):
        scores["benefit_clear"] = 1.0

    # Check length (optimal 20-50 chars)
    text_len = len(cta_text)
    if 20 <= text_len <= 50:
        scores["length_optimal"] = 1.0
    elif 15 <= text_len < 20 or 50 < text_len <= 60:
        scores["length_optimal"] = 0.7
    else:
        scores["length_optimal"] = 0.4

    # Overall score
    scores["overall"] = sum(scores.values()) / 4

    return scores


def optimize_cta_timing(
    durasi_video: float,
    peran_alur_slots: list[str],
    platform: str = "tiktok",
) -> dict[str, Any]:
    """
    Optimize CTA timing berdasarkan video duration & narasi flow.

    Returns:
        Recommended CTA timing strategy
    """
    # Find CTA slot index
    cta_idx = None
    for i, peran in enumerate(peran_alur_slots):
        if peran.lower() == "cta":
            cta_idx = i
            break

    # Recommended CTA appearance timing
    if durasi_video <= 20:
        # Short video: single hard CTA at end
        return {
            "strategy": "single_hard",
            "cta_timing": max(durasi_video - 3.5, durasi_video * 0.8),
            "cta_duration": 3.5,
            "reasoning": "Short video needs immediate conversion push",
        }
    elif durasi_video <= 35:
        # Medium video: soft + hard CTA
        return {
            "strategy": "dual_stage",
            "soft_cta_timing": durasi_video * 0.5,
            "hard_cta_timing": durasi_video - 4.0,
            "reasoning": "Medium video benefits from progressive CTAs",
        }
    else:
        # Long video: multi-stage CTA
        return {
            "strategy": "multi_stage",
            "soft_cta_timing": durasi_video * 0.35,
            "mid_cta_timing": durasi_video * 0.65,
            "hard_cta_timing": durasi_video - 4.5,
            "reasoning": "Long video needs multiple engagement points",
        }


if __name__ == "__main__":
    print("=" * 60)
    print("DYNAMIC CTA GENERATOR - TEST")
    print("=" * 60)

    narasi_sample = "Paha besar susah cari celana. Riliza celana jumbo langsung nyaman, bahan melar anti begah. Harga cuma 89ribu."

    variants = generate_cta_variants(
        narasi_sample,
        kategori_produk="fashion",
        platform="tiktok",
        harga_range="89K",
        stock_info={"remaining": 23, "sold_today": 350},
        jumlah=5,
    )

    print(f"\nGenerated {len(variants)} CTA variants:\n")
    for i, v in enumerate(variants, 1):
        print(f"{i}. [{v['type'].upper()}] Score: {v['conversion_score']:.2f}")
        print(f"   Text: {v['text']}")
        print(f"   Urgency: {v['urgency_level']} | Timing: {v['timing']}")
        print(f"   Reasoning: {v['reasoning']}")
        print()

    # Test multi-stage
    print("\n" + "=" * 60)
    print("MULTI-STAGE CTA STRATEGY:")
    print("=" * 60)
    multi = build_multi_stage_cta(narasi_sample, durasi_total=28.0, platform="tiktok")
    print(f"\nStrategy: {multi['strategy']}")
    print(f"Soft CTA (@{multi['soft_cta']['timing_seconds']:.1f}s): {multi['soft_cta']['text']}")
    print(f"Mid CTA  (@{multi['mid_cta']['timing_seconds']:.1f}s): {multi['mid_cta']['text']}")
    print(f"Hard CTA (@{multi['hard_cta']['timing_seconds']:.1f}s): {multi['hard_cta']['text']}")
