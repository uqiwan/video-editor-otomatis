"""Hook Psychology Engine - Generate & score hook variants berbasis proven psychology triggers."""

import os
import re
from typing import Any

# Psychology-based hook templates
HOOK_TEMPLATES = {
    "curiosity_gap": [
        "TUNGGU 3 DETIK INI AKAN MENGUBAH HIDUP ANDA",
        "RAHASIA YANG TIDAK DIBERITAHU SIAPA PUN",
        "INI YANG TERJADI JIKA ANDA [PROBLEM]",
        "KENAPA TIDAK ADA YANG BILANG INI?",
        "TERNYATA INI PENYEBABNYA SELAMA INI",
    ],
    "stop_scroll": [
        "BELI SEKARANG TAPI GRATIS ONGKOS",
        "WAIT JANGAN SCROLL DULU",
        "POV: ANDA PUNYA [PROBLEM] INI",
        "TERAKHIR KALI PROMO SEPERTI INI",
        "INI YANG VIRAL DI TIKTOK KEMARIN",
    ],
    "social_proof": [
        "2000+ ORANG BELI KEMARIN SAJA",
        "SOLD OUT DALAM 48 JAM TERAKHIR",
        "RATING 4.9 DARI 5000+ REVIEW",
        "VIRAL DI TIKTOK 10 JUTA VIEWS",
        "INFLUENCER REKOMEN INI SEMUA",
    ],
    "urgency": [
        "HANYA HARI INI DISKON 70%",
        "STOCK TINGGAL 15 LAGI",
        "PROMO BERAKHIR 3 JAM LAGI",
        "BESOK HARGA NAIK 2X LIPAT",
        "FLASH SALE BERAKHIR TENGAH MALAM",
    ],
    "benefit_driven": [
        "KULIT GLOWING DALAM 7 HARI",
        "HEMAT 500RB SETIAP BULAN",
        "BEBAS [PROBLEM] SELAMANYA",
        "LANGSUNG TERASA HASILNYA",
        "TANPA RIBET DAN MAHAL",
    ],
    "pattern_interrupt": [
        "JANGAN BELI INI KALAU [CONDITION]",
        "UNPOPULAR OPINION TENTANG [PRODUCT]",
        "TELL ME I'M WRONG TAPI INI FACTS",
        "GAPERCAYA SAMPAI COBA SENDIRI",
        "TERNYATA INI LEBIH BAGUS DARI [COMPETITOR]",
    ],
    "authority": [
        "SEBAGAI [EXPERT] SAYA SARANKAN INI",
        "SUDAH 5 TAHUN PAKAI PRODUK INI",
        "DOKTER REKOMENDASI INI UNTUK [PROBLEM]",
        "TESTED OLEH 10,000+ CUSTOMERS",
        "VERIFIED BPOM DAN HALAL MUI",
    ],
    "emotional": [
        "DULU SAYA JUGA INSECURE KARENA [PROBLEM]",
        "RASANYA BEBAS DARI [PROBLEM] INI LUAR BIASA",
        "PERTAMA KALI COBA LANGSUNG NANGIS",
        "AKHIRNYA BISA PERCAYA DIRI LAGI",
        "BAHAGIA LIAT HASILNYA CEPET BANGET",
    ],
}

# Hook scoring weights
HOOK_SCORE_WEIGHTS = {
    "curiosity_gap": {"stop_scroll": 0.9, "retention": 0.85, "conversion": 0.6},
    "stop_scroll": {"stop_scroll": 0.95, "retention": 0.7, "conversion": 0.65},
    "social_proof": {"stop_scroll": 0.75, "retention": 0.8, "conversion": 0.9},
    "urgency": {"stop_scroll": 0.8, "retention": 0.65, "conversion": 0.95},
    "benefit_driven": {"stop_scroll": 0.7, "retention": 0.75, "conversion": 0.85},
    "pattern_interrupt": {"stop_scroll": 0.85, "retention": 0.8, "conversion": 0.7},
    "authority": {"stop_scroll": 0.65, "retention": 0.85, "conversion": 0.88},
    "emotional": {"stop_scroll": 0.75, "retention": 0.9, "conversion": 0.82},
}

# Platform-specific preferences
PLATFORM_PREFERENCES = {
    "tiktok": {
        "top_hooks": ["stop_scroll", "pattern_interrupt", "curiosity_gap"],
        "optimal_duration": (2.0, 2.8),
        "pacing": "fast",
    },
    "reels": {
        "top_hooks": ["emotional", "benefit_driven", "social_proof"],
        "optimal_duration": (2.5, 3.5),
        "pacing": "medium",
    },
    "shorts": {
        "top_hooks": ["stop_scroll", "urgency", "social_proof"],
        "optimal_duration": (2.2, 3.0),
        "pacing": "fast",
    },
}

# Category-specific hook preferences
CATEGORY_PREFERENCES = {
    "fashion": ["benefit_driven", "social_proof", "pattern_interrupt"],
    "skincare": ["benefit_driven", "emotional", "authority"],
    "elektronik": ["benefit_driven", "social_proof", "urgency"],
    "rumah_tangga": ["benefit_driven", "curiosity_gap", "urgency"],
    "food": ["emotional", "stop_scroll", "curiosity_gap"],
}


def extract_problem_from_narasi(narasi_text: str) -> str | None:
    """Extract masalah/pain point dari narasi."""
    keywords_problem = [
        r"susah\s+(\w+)",
        r"gak\s+bisa\s+(\w+)",
        r"nggak\s+bisa\s+(\w+)",
        r"masalah\s+(\w+)",
        r"keluhan\s+(\w+)",
        r"sering\s+(\w+)",
        r"insecure\s+karena\s+(\w+)",
    ]
    for pattern in keywords_problem:
        m = re.search(pattern, narasi_text.lower())
        if m:
            return m.group(1) if m.lastindex else m.group(0)
    return None


def extract_benefit_from_narasi(narasi_text: str) -> str | None:
    """Extract benefit/hasil dari narasi."""
    keywords_benefit = [
        r"(glowing|cerah|halus|lembut|kenyal|sehat)\s+dalam",
        r"langsung\s+(\w+)",
        r"bebas\s+(\w+)",
        r"hemat\s+(\w+)",
        r"tanpa\s+(\w+)",
        r"bisa\s+(\w+)\s+dengan",
    ]
    for pattern in keywords_benefit:
        m = re.search(pattern, narasi_text.lower())
        if m:
            return m.group(1) if m.lastindex else m.group(0)
    return None


def generate_hook_variants(
    narasi_text: str,
    kategori_produk: str | None = None,
    platform: str = "tiktok",
    jumlah: int = 10,
) -> list[dict[str, Any]]:
    """
    Generate multiple hook variants berbasis psychology + narasi analysis.

    Returns:
        List of dicts dengan keys: text, type, score, duration_recommend, reasoning
    """
    problem = extract_problem_from_narasi(narasi_text)
    benefit = extract_benefit_from_narasi(narasi_text)

    # Determine preferred hook types berdasarkan category & platform
    platform_prefs = PLATFORM_PREFERENCES.get(platform.lower(), PLATFORM_PREFERENCES["tiktok"])
    category_prefs = CATEGORY_PREFERENCES.get(kategori_produk or "umum", ["benefit_driven", "social_proof", "urgency"])

    # Combine preferences
    preferred_types = list(set(platform_prefs["top_hooks"] + category_prefs[:2]))
    all_types = list(HOOK_TEMPLATES.keys())

    # Build hook candidates
    variants = []

    for hook_type in preferred_types + all_types:
        if hook_type not in HOOK_TEMPLATES:
            continue

        templates = HOOK_TEMPLATES[hook_type]
        for template in templates[:2]:  # 2 template per type
            hook_text = template

            # Inject extracted problem/benefit
            if "[PROBLEM]" in hook_text and problem:
                hook_text = hook_text.replace("[PROBLEM]", problem.upper())
            elif "[PROBLEM]" in hook_text:
                hook_text = hook_text.replace("[PROBLEM]", "MASALAH INI")

            if "[PRODUCT]" in hook_text:
                hook_text = hook_text.replace("[PRODUCT]", "PRODUK")

            if "[BENEFIT]" in hook_text and benefit:
                hook_text = hook_text.replace("[BENEFIT]", benefit.upper())

            # Calculate score
            weights = HOOK_SCORE_WEIGHTS.get(hook_type, {"stop_scroll": 0.5, "retention": 0.5, "conversion": 0.5})
            overall_score = (
                weights["stop_scroll"] * 0.4 +
                weights["retention"] * 0.3 +
                weights["conversion"] * 0.3
            )

            # Platform bonus
            if hook_type in platform_prefs["top_hooks"]:
                overall_score += 0.1

            # Category bonus
            if hook_type in category_prefs:
                overall_score += 0.08

            # Duration recommendation
            dur_range = platform_prefs["optimal_duration"]
            duration_rec = (dur_range[0] + dur_range[1]) / 2

            variants.append({
                "text": hook_text,
                "type": hook_type,
                "score": min(1.0, overall_score),
                "duration_recommend": duration_rec,
                "reasoning": f"{hook_type.replace('_', ' ').title()} - Optimal untuk {platform.title()}",
                "stop_scroll_score": weights["stop_scroll"],
                "retention_score": weights["retention"],
                "conversion_score": weights["conversion"],
            })

    # Sort by score descending
    variants.sort(key=lambda x: x["score"], reverse=True)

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


def score_existing_hook(hook_text: str, platform: str = "tiktok") -> dict[str, Any]:
    """Score hook text yang sudah ada berdasarkan psychology principles."""
    hook_lower = hook_text.lower()

    scores = {
        "stop_scroll": 0.5,
        "retention": 0.5,
        "conversion": 0.5,
        "overall": 0.5,
    }

    # Check trigger words
    if any(w in hook_lower for w in ["tunggu", "wait", "jangan scroll", "pov:"]):
        scores["stop_scroll"] += 0.2

    if any(w in hook_lower for w in ["rahasia", "ternyata", "kenapa", "gapercaya"]):
        scores["retention"] += 0.15

    if any(w in hook_lower for w in ["beli", "promo", "diskon", "gratis", "stock"]):
        scores["conversion"] += 0.2

    if any(w in hook_lower for w in ["sold out", "viral", "rating", "review"]):
        scores["conversion"] += 0.15

    # Check urgency
    if any(w in hook_lower for w in ["hari ini", "sekarang", "tinggal", "terakhir", "berakhir"]):
        scores["conversion"] += 0.1
        scores["stop_scroll"] += 0.1

    # Check length (optimal 30-60 chars)
    text_len = len(hook_text)
    if 30 <= text_len <= 60:
        scores["stop_scroll"] += 0.05
    elif text_len > 80:
        scores["stop_scroll"] -= 0.1

    # Check all caps (good for attention)
    if hook_text.isupper():
        scores["stop_scroll"] += 0.1

    # Calculate overall
    scores["overall"] = (
        scores["stop_scroll"] * 0.4 +
        scores["retention"] * 0.3 +
        scores["conversion"] * 0.3
    )

    # Cap at 1.0
    for k in scores:
        scores[k] = min(1.0, max(0.0, scores[k]))

    return scores


def recommend_hook_timing(
    hook_score: dict[str, Any],
    platform: str = "tiktok",
    kategori: str | None = None,
) -> dict[str, Any]:
    """Recommend optimal hook duration & placement berdasarkan score & platform."""
    platform_prefs = PLATFORM_PREFERENCES.get(platform.lower(), PLATFORM_PREFERENCES["tiktok"])

    # Base duration dari platform
    base_min, base_max = platform_prefs["optimal_duration"]

    # Adjust berdasarkan stop_scroll score (semakin tinggi, bisa lebih pendek)
    if hook_score["stop_scroll"] >= 0.8:
        recommended_dur = base_min
    elif hook_score["stop_scroll"] >= 0.6:
        recommended_dur = (base_min + base_max) / 2
    else:
        recommended_dur = base_max

    return {
        "duration_seconds": round(recommended_dur, 1),
        "placement": "opening",  # Always opening for hook
        "fade_out_at": "solusi",  # Hook text hilang saat masuk tahap solusi
        "animation_style": "typewriter" if hook_score["stop_scroll"] >= 0.7 else "fade_in",
        "emphasis_words": _extract_emphasis_words(hook_score),
    }


def _extract_emphasis_words(hook_score: dict[str, Any]) -> list[str]:
    """Extract kata-kata yang perlu emphasis (warna berbeda)."""
    # Kata-kata trigger yang perlu highlight
    trigger_words = [
        "GRATIS", "DISKON", "VIRAL", "SOLD OUT", "WAIT", "TUNGGU",
        "RAHASIA", "TERNYATA", "JANGAN", "POV", "UNPOPULAR",
        "STOCK", "PROMO", "FLASH SALE", "TERBATAS", "EKSKLUSIF",
    ]
    return trigger_words


if __name__ == "__main__":
    # Test hook generation
    narasi_sample = "Paha besar susah cari celana yang pas. Riliza celana jumbo melar anti begah langsung nyaman."

    print("=" * 60)
    print("HOOK PSYCHOLOGY ENGINE - TEST")
    print("=" * 60)

    variants = generate_hook_variants(narasi_sample, kategori_produk="fashion", platform="tiktok", jumlah=10)

    print(f"\nGenerated {len(variants)} hook variants:\n")
    for i, v in enumerate(variants, 1):
        print(f"{i}. [{v['type'].upper()}] Score: {v['score']:.2f}")
        print(f"   Text: {v['text']}")
        print(f"   Duration: {v['duration_recommend']:.1f}s")
        print(f"   Reasoning: {v['reasoning']}")
        print(f"   Scores → Stop: {v['stop_scroll_score']:.2f} | Retention: {v['retention_score']:.2f} | Conversion: {v['conversion_score']:.2f}")
        print()
