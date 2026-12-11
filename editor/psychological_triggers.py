"""Psychological Triggers Engine - Implement proven conversion psychology visually."""

from typing import Any

# Psychological triggers library
PSYCHOLOGICAL_TRIGGERS = {
    # FOMO - Fear Of Missing Out
    "fomo": {
        "visual_cues": [
            {"type": "countdown", "text": "BERAKHIR {HOURS} JAM LAGI", "color": "#ef4444", "effect": "flash"},
            {"type": "stock_counter", "text": "HANYA {UNITS} TERSEDIA", "color": "#f59e0b", "effect": "pulse"},
            {"type": "sold_flash", "text": "SELL OUT 48 JAM!", "color": "#ef4444", "effect": "burst"},
        ],
        "text_triggers": [
            "HANYA HARI INI",
            "STOCK TERBATAS",
            "BESOK HARGA NAIK",
            "PROMO BERAKHIR",
            "LIMITED TIME",
            "EXPIRING SOON",
        ],
        "visual_timing": {
            "early": "hidden",  # Revealed at 75% video
            "late": "emphasized",  # Intensify near CTA
        },
    },

    # Social Proof
    "social_proof": {
        "visual_cues": [
            {"type": "rating_stars", "stars": 5, "color": "#fbbf24", "effect": "scale_in"},
            {"type": "review_count", "text": "500+ ULASAN", "color": "#3b82f6", "effect": "slide"},
            {"type": "sold_counter", "text": "2000+ DIBELI", "color": "#22c55e", "effect": "count_up"},
            {"type": "social_proof_bar", "bar": "85% PELANGGAN PUAS", "color": "#10b981", "effect": "fill"},
        ],
        "text_triggers": [
            "SOLD OUT",
            "BEST SELLER",
            "RATING 4.9/5",
            "2000+ ORANG BELI",
            "VERIFIED CUSTOMER",
            "TRUSTED BRAND",
        ],
        "visual_timing": {
            "mid_video": "primary",  # When proof needed
            "near_cta": "reinforce",  # Just before action
        },
    },

    # Authority
    "authority": {
        "visual_cues": [
            {"type": "expert_badge", "icon": "verified", "text": "EXPERT RECOMMENDED", "color": "#3b82f6"},
            {"type": "certification", "icon": "badge_check", "text": "BPOM & HALAL", "color": "#10b981"},
            {"type": "experience_badge", "text": "5 TAHUN PENGALAMAN", "color": "#f59e0b"},
        ],
        "text_triggers": [
            "DOKTER REKOMENDASI",
            "BPOM VERIFIED",
            "EXPERT TESTED",
            "5 TAHUN PENGALAMAN",
            "PROFESSIONAL CHOICE",
        ],
        "visual_timing": {
            "early": "subtle",  # Establish trust early
            "solution": "emphasized",  # When building confidence
        },
    },

    # Scarcity
    "scarcity": {
        "visual_cues": [
            {"type": "limited_tag", "text": "EDISI TERBATAS", "color": "#ef4444", "effect": "shake"},
            {"type": "quantity_indicator", "text": "{QUANTITY} BARANG TERSISA", "color": "#f59e0b", "effect": "pulse"},
            {"type": "time_indicator", "text": "PROMO BERAKHIR", "color": "#ef4444", "effect": "blink"},
        ],
        "text_triggers": [
            "EDISI TERBATAS",
            "HANYA UNTUK PERTAMA",
            "BARANG TERBATAS",
            "PROMO AKHIR",
            "STOCK CEPAT HABIS",
        ],
        "visual_timing": {
            "problem": "introduce",  # When showing problem
            "cta": "dominant",  # Just before conversion
        },
    },

    # Urgency
    "urgency": {
        "visual_cues": [
            {"type": " urgency_strip", "text": "⏳ SEGERA HABIS!", "color": "#ef4444", "effect": "scroll"},
            {"type": "flash_sale", "text": "SALE {PERCENT}%!", "color": "#ef4444", "effect": "flash"},
            {"type": "timer", "text": "{SECONDS} DETIK", "color": "#ef4444", "effect": "countdown"},
        ],
        "text_triggers": [
            "SEGERA HABIS!",
            "AKSI SEKARANG!",
            "BUAT SEKARANG!",
            "GRAB NOW!",
            "DAPATKAN SEKARANG!",
            "JANGAN TUNGGU!",
        ],
        "visual_timing": {
            "mid_video": "build",  # Build urgency
            "cta": "maximum",  # Maximum intensity
        },
    },

    # Reciprocity (Give to get)
    "reciprocity": {
        "visual_cues": [
            {"type": "free_gift", "icon": "gift", "text": "GRATIS KURIR", "color": "#10b981", "effect": "bounce"},
            {"type": "value_add", "text": "BONUS {VALUE}", "color": "#f59e0b", "effect": "pulse"},
            {"type": "guarantee_badge", "icon": "shield", "text": "GARANSI 30 HARI", "color": "#3b82f6", "effect": "scale"},
        ],
        "text_triggers": [
            "GRATIS ONGKOS",
            "BONUS {PRODUCT}",
            "GARANSI UANG KEMBALI",
            "NO RISKO",
            "FREE GIFT",
        ],
        "visual_timing": {
            "solution": "highlight",  # When showing value
            "cta": "emphasize",  # Reinforced value before action
        },
    },
}

# Color psychology for emotional impact
COLOR_PSYCHOLOGY = {
    "red": {
        "emotions": ["urgency", "excitement", "danger"],
        "best_for": ["clearance", "urgent", "attention"],
        "hex": "#ef4444",
    },
    "green": {
        "emotions": ["growth", "success", "safety"],
        "best_for": ["guarantee", "free", "trust"],
        "hex": "#10b981",
    },
    "blue": {
        "emotions": ["trust", "reliability", "professional"],
        "best_for": ["authority", "corporate", "verified"],
        "hex": "#3b82f6",
    },
    "yellow": {
        "emotions": ["attention", "optimism", "warning"],
        "best_for": ["highlights", "alerts", "discounts"],
        "hex": "#fbbf24",
    },
    "orange": {
        "emotions": ["energy", "enthusiasm", "affordable"],
        "best_for": ["discounts", "active", "friendly"],
        "hex": "#f59e0b",
    },
}


def apply_psychological_triggers(
    narasi_text: str,
    platform: str = "tiktok",
    duration: float = 30.0,
) -> dict[str, Any]:
    """
    Apply psychological triggers berdasarkan narasi.

    Args:
        narasi_text: Full narasi text untuk analysis
        platform: Target platform
        duration: Video duration

    Returns:
        Trigger placement recommendations
    """
    triggers_found = []

    # Detect trigger types in narasi
    narasi_lower = narasi_text.lower()

    # FOMO detection
    if any(w in narasi_lower for w in ["tunggu", "limit", "berakhir", "cepat"]):
        triggers_found.append({
            "trigger": "fomo",
            "confidence": 0.85,
            "placement": duration * 0.8,
            "intensity": "high",
            "reasoning": "FOMO triggers in narasi",
        })

    # Social proof detection
    if any(w in narasi_lower for w in ["rating", "ulasan", "banyak", "terkenal"]):
        triggers_found.append({
            "trigger": "social_proof",
            "confidence": 0.75,
            "placement": duration * 0.5,
            "intensity": "medium",
            "reasoning": "Social proof keywords in narasi",
        })

    # Authority detection
    if any(w in narasi_lower for w in ["dokter", "ahli", "profesional", "verified"]):
        triggers_found.append({
            "trigger": "authority",
            "confidence": 0.70,
            "placement": duration * 0.4,
            "intensity": "medium",
            "reasoning": "Authority keywords in narasi",
        })

    # Scarcity detection
    if any(w in narasi_lower for w in ["terbatas", "stock", "hanya", "limit"]):
        triggers_found.append({
            "trigger": "scarcity",
            "confidence": 0.80,
            "placement": duration * 0.85,
            "intensity": "high",
            "reasoning": "Scarcity keywords in narasi",
        })

    # Urgency detection
    if any(w in narasi_lower for w in ["sekarang", "segera", "cepat", "buru"]):
        triggers_found.append({
            "trigger": "urgency",
            "confidence": 0.90,
            "placement": duration * 0.9,
            "intensity": "maximum",
            "reasoning": "Urgency keywords in narasi",
        })

    # Reciprocity detection
    if any(w in narasi_lower for w in ["gratis", "bonus", "gampang", "no risk"]):
        triggers_found.append({
            "trigger": "reciprocity",
            "confidence": 0.75,
            "placement": duration * 0.6,
            "intensity": "medium",
            "reasoning": "Reciprocity keywords in narasi",
        })

    return {
        "detected_triggers": triggers_found,
        "triggers_count": len(triggers_found),
        "coverage_score": min(1.0, len(triggers_found) / 3),  # Max 3 triggers optimal
    }


def generate_visual_trigger_sequence(
    narasi_text: str,
    duration: float,
    platform: str = "tiktok",
) -> list[dict[str, Any]]:
    """
    Generate visual trigger sequence untuk timeline.

    Returns:
        List of visual triggers dengan timing, type, intensity
    """
    triggers = apply_psychological_triggers(narasi_text, platform, duration)

    visual_sequence = []

    # Build sequence based on detected triggers
    for trigger in triggers["detected_triggers"]:
        placement = trigger["placement"]
        intensity = trigger["intensity"]

        # Get visual cue templates
        trigger_data = PSYCHOLOGICAL_TRIGGERS.get(trigger["trigger"], {})
        visual_cues = trigger_data.get("visual_cues", [])

        # Generate visual cue based on intensity
        if intensity in ["high", "maximum"]:
            cue = visual_cues[0] if visual_cues else {"type": "generic", "text": "TRIGGER"}
        else:
            cue = visual_cues[1] if len(visual_cues) > 1 else visual_cues[0]

        visual_sequence.append({
            "type": cue.get("type", "generic"),
            "text": cue.get("text", ""),
            "color": cue.get("color", "#ffffff"),
            "effect": cue.get("effect", "fade"),
            "timing": placement,
            "duration": 2.0 if intensity in ["high", "maximum"] else 3.0,
            "trigger_type": trigger["trigger"],
            "intensity": intensity,
            "reasoning": trigger["reasoning"],
        })

    # Sort by timing
    visual_sequence.sort(key=lambda x: x["timing"])

    return visual_sequence


def create_color_emoji_mapping(
    narasi_text: str,
) -> dict[str, str]:
    """
    Create color + emoji mapping berdasarkan emotional content.

    Returns:
        Dict mapping emoji to colors
    """
    narasi_lower = narasi_text.lower()
    mapping = {}

    if any(w in narasi_lower for w in ["gratis", "bonus", "hemat", "diskon"]):
        mapping["🎉"] = "green"  # Celebration + savings
        mapping["💰"] = "green"

    if any(w in narasi_lower for w in ["baru", "fresh", "clean", "sehat"]):
        mapping["✨"] = "yellow"  # Fresh/clean
        mapping["⚡"] = "yellow"

    if any(w in narasi_lower for w in ["terbatas", "urgent", "cepat"]):
        mapping["⚠️"] = "red"  # Urgency
        mapping["🔥"] = "red"

    if any(w in narasi_lower for w in ["banyak", "populer", "viral"]):
        mapping["🔥"] = "orange"  # Popularity
        mapping[" trending"] = "orange"

    if any(w in narasi_lower for w in ["trust", "verified", "expert"]):
        mapping["✅"] = "blue"  # Trust
        mapping["🛡️"] = "blue"

    # Default mapping
    if not mapping:
        mapping["🛒"] = "blue"  # Default shopping
        mapping["👉"] = "blue"

    return mapping


def optimize_visual_trigger_placement(
    visual_sequence: list[dict[str, Any]],
    slot_timing: list[tuple[float, float]],  # List of (start, end) for each slot
) -> list[dict[str, Any]]:
    """
    Optimize visual trigger placement to avoid overlap with video content.

    Args:
        visual_sequence: Visual triggers to place
        slot_timing: List of (start_time, end_time) for each video slot

    Returns:
        Optimized sequence with adjusted timing
    """
    optimized = []

    for trigger in visual_sequence:
        trigger_time = trigger["timing"]

        # Find if trigger falls within any slot
        trigger_in_slot = False
        for slot_start, slot_end in slot_timing:
            if slot_start <= trigger_time <= slot_end:
                trigger_in_slot = True

                # Adjust timing to avoid slot start/end (cut points)
                safe_zone_start = slot_start + 0.3
                safe_zone_end = slot_end - 0.3

                if trigger_time < safe_zone_start:
                    trigger["timing"] = safe_zone_start
                elif trigger_time > safe_zone_end:
                    trigger["timing"] = safe_zone_end - trigger["duration"]
                break

        if not trigger_in_slot:
            # Place before first slot or after last slot
            if trigger_time < slot_timing[0][0]:
                trigger["timing"] = max(0.5, trigger_time)  # At least 0.5s in
            elif trigger_time > slot_timing[-1][1]:
                trigger["timing"] = slot_timing[-1][1] - trigger["duration"]

        optimized.append(trigger)

    return optimized


def calculate_trigger_effectiveness(
    visual_sequence: list[dict[str, Any]],
    platform: str = "tiktok",
) -> dict[str, Any]:
    """
    Calculate expected effectiveness score for trigger sequence.

    Returns:
        Effectiveness scores & recommendations
    """
    if not visual_sequence:
        return {
            "score": 0,
            "recommendations": ["Add at least 1-2 psychological triggers"],
        }

    scores = {
        "coverage": 0,
        "intensity_balance": 0,
        "timing_optimization": 0,
    }

    # Coverage score (number of different trigger types)
    trigger_types = set(t["trigger_type"] for t in visual_sequence)
    coverage = len(trigger_types) / 3  # Max 3 trigger types optimal
    scores["coverage"] = min(1.0, coverage)

    # Intensity balance (avoid too much or too little)
    max_intensity = max(t["intensity"] in ["high", "maximum"] for t in visual_sequence)
    min_intensity = min(t["intensity"] in ["low", "medium"] for t in visual_sequence)

    if max_intensity and min_intensity:
        scores["intensity_balance"] = 0.85  # Good mix
    elif max_intensity:
        scores["intensity_balance"] = 0.6  # Too intense
    else:
        scores["intensity_balance"] = 0.7  # Too subtle

    # Timing optimization
    if len(visual_sequence) >= 2:
        intervals = [
            visual_sequence[i+1]["timing"] - visual_sequence[i]["timing"]
            for i in range(len(visual_sequence) - 1)
        ]
        avg_interval = sum(intervals) / len(intervals)

        if 5 <= avg_interval <= 15:  # Good spacing
            scores["timing_optimization"] = 0.9
        elif 3 <= avg_interval < 5:  # Too close
            scores["timing_optimization"] = 0.7
        else:
            scores["timing_optimization"] = 0.5  # Too spread
    else:
        scores["timing_optimization"] = 0.6

    # Overall score
    overall = (
        scores["coverage"] * 0.35 +
        scores["intensity_balance"] * 0.35 +
        scores["timing_optimization"] * 0.3
    )

    # Recommendations
    recommendations = []
    if scores["coverage"] < 0.5:
        recommendations.append("Add more trigger types for better coverage")
    if scores["intensity_balance"] < 0.7:
        recommendations.append("Balance high/medium intensity triggers")
    if scores["timing_optimization"] < 0.7:
        recommendations.append("Space triggers more evenly throughout video")

    return {
        "overall_score": round(overall, 2),
        "breakdown": scores,
        "recommendations": recommendations,
    }


if __name__ == "__main__":
    print("=" * 60)
    print("PSYCHOLOGICAL TRIGGERS ENGINE - TEST")
    print("=" * 60)

    narasi_sample = "Paha besar susah cari celana! Tunggu 3 detik, promo berakhir hari ini. Stock terbatas, beli sekarang!"

    triggers = apply_psychological_triggers(narasi_sample, "tiktok", 30.0)
    print(f"\nDetected {triggers['triggers_count']} triggers:")
    for t in triggers["detected_triggers"]:
        print(f"  • {t['trigger'].upper()} @ {t['placement']:.1f}s ({t['intensity']}) - {t['reasoning']}")

    visual_seq = generate_visual_trigger_sequence(narasi_sample, 30.0, "tiktok")
    print(f"\nGenerated {len(visual_seq)} visual triggers:")
    for i, v in enumerate(visual_seq, 1):
        print(f"  {i}. {v['type']} @ {v['timing']:.1f}s ({v['intensity']})")

    effectiveness = calculate_trigger_effectiveness(visual_seq, "tiktok")
    print(f"\nEffectiveness Score: {effectiveness['overall_score']:.0%}")
    for rec in effectiveness['recommendations']:
        print(f"  • {rec}")
