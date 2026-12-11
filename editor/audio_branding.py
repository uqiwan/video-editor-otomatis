"""Audio Branding Engine - Signature sounds, emotional pacing, SFX psychology."""

import os
from typing import Any

# Emotional audio mapping
EMOTIONAL_STAGES = {
    "hook": {
        "emotion": "excitement",
        "music_style": "upbeat_energetic",
        "tempo_bpm": (120, 140),
        "sfx": ["whoosh", "impact", "rising_tone"],
        "volume_music": 0.3,
        "ducking": 0.6,  # Reduce music 60% during narasi
    },
    "masalah": {
        "emotion": "concerned",
        "music_style": "contemplative",
        "tempo_bpm": (80, 100),
        "sfx": ["subtle_ambient", "questioning_tone"],
        "volume_music": 0.25,
        "ducking": 0.5,
    },
    "solusi": {
        "emotion": "confident",
        "music_style": "building_hopeful",
        "tempo_bpm": (100, 120),
        "sfx": ["positive_chime", "success_tone"],
        "volume_music": 0.28,
        "ducking": 0.55,
    },
    "bukti": {
        "emotion": "trustworthy",
        "music_style": "steady_reliable",
        "tempo_bpm": (90, 110),
        "sfx": ["satisfying_click", "confirmation_ding"],
        "volume_music": 0.26,
        "ducking": 0.5,
    },
    "keinginan": {
        "emotion": "aspirational",
        "music_style": "uplifting_inspiring",
        "tempo_bpm": (110, 130),
        "sfx": ["dreamy_sparkle", "ascending_tones"],
        "volume_music": 0.3,
        "ducking": 0.6,
    },
    "cta": {
        "emotion": "urgent",
        "music_style": "climax_intense",
        "tempo_bpm": (130, 150),
        "sfx": ["alert_urgent", "call_action_bass"],
        "volume_music": 0.35,
        "ducking": 0.7,  # Heavier ducking for CTA emphasis
    },
}

# SFX Psychology Library
SFX_PSYCHOLOGY = {
    # Positive reinforcement sounds (dopamine triggers)
    "positive": {
        "satisfying_click": {
            "file_patterns": ["click", "tap", "pop"],
            "use_case": "Product benefit shown",
            "psychology": "Reward response, positive association",
            "frequency_hz": (1000, 3000),
        },
        "success_ding": {
            "file_patterns": ["ding", "bell", "chime"],
            "use_case": "Feature demonstration complete",
            "psychology": "Achievement signal, dopamine release",
            "frequency_hz": (2000, 4000),
        },
        "sparkle": {
            "file_patterns": ["sparkle", "twinkle", "shimmer"],
            "use_case": "Visual highlight, luxury product",
            "psychology": "Premium feeling, aspiration trigger",
            "frequency_hz": (3000, 8000),
        },
    },

    # Anticipation sounds (priming)
    "anticipation": {
        "rising_tone": {
            "file_patterns": ["rise", "build", "swell"],
            "use_case": "Before reveal, pre-CTA",
            "psychology": "Expectation building, attention focus",
            "frequency_hz": (200, 2000),
        },
        "tension_build": {
            "file_patterns": ["tension", "suspense"],
            "use_case": "Problem amplification",
            "psychology": "Emotional engagement, keeps watching",
            "frequency_hz": (100, 1000),
        },
    },

    # Urgency sounds (action triggers)
    "urgency": {
        "alert_urgent": {
            "file_patterns": ["alert", "notification", "beep"],
            "use_case": "Scarcity mention, time-limited offer",
            "psychology": "FOMO trigger, immediate action",
            "frequency_hz": (1500, 3500),
        },
        "countdown_tick": {
            "file_patterns": ["tick", "clock", "timer"],
            "use_case": "Limited time, deadline approach",
            "psychology": "Time pressure, decision urgency",
            "frequency_hz": (800, 1500),
        },
    },

    # Trust sounds (confidence building)
    "trust": {
        "confirmation_tone": {
            "file_patterns": ["confirm", "check", "ok"],
            "use_case": "Quality proof, testimonial",
            "psychology": "Validation, trust signal",
            "frequency_hz": (500, 1500),
        },
        "deep_bass": {
            "file_patterns": ["bass", "deep", "low"],
            "use_case": "Authority statement, expert voice",
            "psychology": "Confidence, stability",
            "frequency_hz": (60, 250),
        },
    },

    # Transition sounds (flow maintenance)
    "transition": {
        "whoosh": {
            "file_patterns": ["whoosh", "swipe", "sweep"],
            "use_case": "Scene transition",
            "psychology": "Smooth flow, maintains attention",
            "frequency_hz": (500, 4000),
        },
        "subtle_ambient": {
            "file_patterns": ["ambient", "pad", "atmosphere"],
            "use_case": "Background texture",
            "psychology": "Continuity, professional feel",
            "frequency_hz": (100, 500),
        },
    },
}

# Audio branding signature template
AUDIO_SIGNATURE = {
    "opening": {
        "duration": 0.8,
        "composition": ["impact", "whoosh", "sparkle"],
        "purpose": "Brand identity, attention grab",
        "volume": 0.95,
    },
    "closing": {
        "duration": 1.2,
        "composition": ["success_ding", "deep_bass", "fade_out"],
        "purpose": "Completion signal, call-back memory",
        "volume": 0.85,
    },
}


def build_emotional_audio_map(
    slot: list[dict[str, Any]],
    kategori_produk: str | None = None,
) -> dict[str, Any]:
    """
    Build emotional audio mapping untuk setiap narasi segment.

    Returns:
        Audio map dengan music style, SFX placement, volume per segment
    """
    audio_map = []

    for idx, s in enumerate(slot):
        peran = s.get("peran_alur", "").lower()
        durasi = s["akhir"] - s["mulai"]

        # Get emotional stage info
        stage_info = EMOTIONAL_STAGES.get(peran, EMOTIONAL_STAGES["solusi"])

        # Determine SFX placement
        sfx_placement = []

        # Opening SFX (awal segment untuk emphasis)
        if peran in ["hook", "cta"]:
            sfx_placement.append({
                "type": "positive" if peran == "hook" else "urgency",
                "sound": stage_info["sfx"][0],
                "timing": s["mulai"],
                "volume": 0.7,
                "reasoning": f"{peran} opener - grab attention",
            })

        # Mid-segment SFX (highlight key moments)
        if durasi > 3.0:
            mid_point = s["mulai"] + (durasi / 2)
            if peran in ["bukti", "solusi"]:
                sfx_placement.append({
                    "type": "positive",
                    "sound": "satisfying_click",
                    "timing": mid_point,
                    "volume": 0.5,
                    "reasoning": f"{peran} benefit highlight",
                })

        # Transition SFX (antar segment)
        if idx < len(slot) - 1:
            sfx_placement.append({
                "type": "transition",
                "sound": "whoosh",
                "timing": s["akhir"] - 0.08,  # Slightly before cut
                "volume": 0.4,
                "reasoning": "Smooth transition to next segment",
            })

        audio_map.append({
            "slot_idx": idx,
            "peran": peran,
            "mulai": s["mulai"],
            "akhir": s["akhir"],
            "durasi": durasi,
            "emotion": stage_info["emotion"],
            "music_style": stage_info["music_style"],
            "tempo_bpm": stage_info["tempo_bpm"],
            "volume_music": stage_info["volume_music"],
            "ducking": stage_info["ducking"],
            "sfx_placements": sfx_placement,
        })

    return {
        "audio_map": audio_map,
        "signature": AUDIO_SIGNATURE,
        "total_sfx_count": sum(len(a["sfx_placements"]) for a in audio_map),
    }


def generate_audio_signature(
    brand_name: str | None = None,
    style: str = "modern",
) -> dict[str, Any]:
    """
    Generate custom audio signature untuk brand identity.

    Args:
        brand_name: Optional brand name untuk personalization
        style: "modern", "luxury", "friendly", "professional"

    Returns:
        Audio signature specification untuk opening/closing
    """
    styles = {
        "modern": {
            "opening_sfx": ["digital_impact", "tech_whoosh", "bright_chime"],
            "closing_sfx": ["success_ding", "fade_out_smooth"],
            "frequency_profile": "bright",  # 2-8kHz emphasis
        },
        "luxury": {
            "opening_sfx": ["deep_bass", "elegant_chime", "sparkle"],
            "closing_sfx": ["satisfaction_tone", "rich_fade"],
            "frequency_profile": "warm",  # 100-2kHz emphasis
        },
        "friendly": {
            "opening_sfx": ["playful_pop", "happy_bounce", "light_bell"],
            "closing_sfx": ["cheerful_ding", "gentle_fade"],
            "frequency_profile": "balanced",
        },
        "professional": {
            "opening_sfx": ["confident_bass", "clean_impact", "precise_tone"],
            "closing_sfx": ["authoritative_tone", "firm_fade"],
            "frequency_profile": "focused",  # 500-3kHz emphasis
        },
    }

    style_spec = styles.get(style, styles["modern"])

    return {
        "brand_name": brand_name,
        "style": style,
        "opening": {
            "duration": 0.8,
            "sfx_sequence": style_spec["opening_sfx"],
            "frequency_profile": style_spec["frequency_profile"],
            "purpose": "Brand recognition, attention capture",
        },
        "closing": {
            "duration": 1.2,
            "sfx_sequence": style_spec["closing_sfx"],
            "frequency_profile": style_spec["frequency_profile"],
            "purpose": "Memory anchor, brand recall",
        },
        "usage_recommendation": "Use opening at video start + closing at CTA moment",
    }


def optimize_music_ducking(
    audio_map: list[dict[str, Any]],
    narasi_pace: str = "medium",
) -> dict[str, Any]:
    """
    Optimize music ducking strategy berdasarkan narasi pace.

    Args:
        audio_map: Emotional audio map dari build_emotional_audio_map
        narasi_pace: "fast" (>3.5 words/sec), "medium" (2.5-3.5), "slow" (<2.5)

    Returns:
        Ducking strategy dengan timing & depth per segment
    """
    ducking_multiplier = {
        "fast": 1.2,    # Heavy ducking untuk fast narasi
        "medium": 1.0,  # Normal ducking
        "slow": 0.8,    # Light ducking untuk slow narasi
    }

    multiplier = ducking_multiplier.get(narasi_pace, 1.0)

    ducking_strategy = []

    for segment in audio_map:
        base_ducking = segment["ducking"]
        adjusted_ducking = min(0.9, base_ducking * multiplier)

        ducking_strategy.append({
            "slot_idx": segment["slot_idx"],
            "peran": segment["peran"],
            "mulai": segment["mulai"],
            "akhir": segment["akhir"],
            "ducking_depth": adjusted_ducking,
            "fade_in_duration": 0.15,
            "fade_out_duration": 0.15,
            "reasoning": f"{segment['emotion']} emotion, {narasi_pace} pace",
        })

    return {
        "strategy": "adaptive_ducking",
        "narasi_pace": narasi_pace,
        "ducking_map": ducking_strategy,
        "avg_ducking": sum(d["ducking_depth"] for d in ducking_strategy) / len(ducking_strategy),
    }


def recommend_bgm_for_emotion_flow(
    audio_map: list[dict[str, Any]],
    kategori_produk: str | None = None,
) -> dict[str, Any]:
    """
    Recommend BGM yang match dengan emotional flow video.

    Returns:
        BGM recommendations dengan tempo, style, emotional arc
    """
    # Extract emotional arc
    emotions = [seg["emotion"] for seg in audio_map]
    music_styles = [seg["music_style"] for seg in audio_map]

    # Dominant emotion (most frequent)
    dominant_emotion = max(set(emotions), key=emotions.count)

    # Tempo range (from first to last segment)
    tempo_start = audio_map[0]["tempo_bpm"][0] if audio_map else 100
    tempo_end = audio_map[-1]["tempo_bpm"][1] if audio_map else 120

    # Emotional arc type
    if emotions[0] == "excitement" and emotions[-1] == "urgent":
        arc_type = "rising_energy"  # Build excitement throughout
    elif emotions[0] in ["concerned", "contemplative"] and emotions[-1] in ["confident", "urgent"]:
        arc_type = "problem_to_solution"  # Emotional transformation
    else:
        arc_type = "steady_confident"  # Consistent tone

    recommendations = {
        "arc_type": arc_type,
        "dominant_emotion": dominant_emotion,
        "tempo_range": f"{tempo_start}-{tempo_end} BPM",
        "recommended_genres": [],
        "key_characteristics": [],
    }

    # Genre recommendations based on category & emotion
    if kategori_produk == "fashion":
        recommendations["recommended_genres"] = ["upbeat_pop", "electronic_dance", "trendy_hip_hop"]
        recommendations["key_characteristics"] = ["modern", "energetic", "stylish"]
    elif kategori_produk == "skincare":
        recommendations["recommended_genres"] = ["ambient_lounge", "chill_electronic", "soft_pop"]
        recommendations["key_characteristics"] = ["calming", "clean", "aspirational"]
    elif kategori_produk == "elektronik":
        recommendations["recommended_genres"] = ["tech_house", "modern_electronic", "futuristic_beats"]
        recommendations["key_characteristics"] = ["precise", "innovative", "energetic"]
    else:
        recommendations["recommended_genres"] = ["corporate_upbeat", "motivational_pop", "versatile_electronic"]
        recommendations["key_characteristics"] = ["professional", "positive", "engaging"]

    return recommendations


def calculate_audio_branding_score(
    audio_map: dict[str, Any],
    has_signature: bool = False,
    music_matches_emotion: bool = True,
) -> dict[str, float]:
    """
    Calculate audio branding quality score.

    Returns:
        Scores untuk signature, emotional_mapping, sfx_psychology, overall
    """
    scores = {
        "signature_score": 1.0 if has_signature else 0.5,
        "emotional_mapping_score": 0.0,
        "sfx_psychology_score": 0.0,
        "music_sync_score": 1.0 if music_matches_emotion else 0.6,
        "overall_score": 0.0,
    }

    # Emotional mapping score (apakah setiap segment punya emotional strategy)
    if audio_map and "audio_map" in audio_map:
        mapped_segments = len([s for s in audio_map["audio_map"] if s.get("emotion")])
        total_segments = len(audio_map["audio_map"])
        scores["emotional_mapping_score"] = mapped_segments / total_segments if total_segments > 0 else 0

    # SFX psychology score (apakah SFX ditempatkan strategically)
    total_sfx = audio_map.get("total_sfx_count", 0) if audio_map else 0
    expected_sfx = len(audio_map.get("audio_map", [])) * 1.5  # Expect ~1.5 SFX per segment
    scores["sfx_psychology_score"] = min(1.0, total_sfx / expected_sfx if expected_sfx > 0 else 0)

    # Overall score
    scores["overall_score"] = (
        scores["signature_score"] * 0.25 +
        scores["emotional_mapping_score"] * 0.3 +
        scores["sfx_psychology_score"] * 0.25 +
        scores["music_sync_score"] * 0.2
    )

    return scores


if __name__ == "__main__":
    print("=" * 60)
    print("AUDIO BRANDING ENGINE - TEST")
    print("=" * 60)

    # Mock slot data
    mock_slot = [
        {"mulai": 0, "akhir": 2.5, "peran_alur": "Hook"},
        {"mulai": 2.5, "akhir": 5.0, "peran_alur": "Masalah"},
        {"mulai": 5.0, "akhir": 10.0, "peran_alur": "Solusi"},
        {"mulai": 10.0, "akhir": 15.0, "peran_alur": "Bukti"},
        {"mulai": 15.0, "akhir": 20.0, "peran_alur": "Keinginan"},
        {"mulai": 20.0, "akhir": 24.0, "peran_alur": "CTA"},
    ]

    audio_map = build_emotional_audio_map(mock_slot, "fashion")

    print(f"\nEmotional Audio Map: {len(audio_map['audio_map'])} segments")
    print(f"Total SFX placements: {audio_map['total_sfx_count']}")

    for seg in audio_map["audio_map"]:
        print(f"\n{seg['peran'].upper()} ({seg['mulai']:.1f}-{seg['akhir']:.1f}s):")
        print(f"  Emotion: {seg['emotion']}")
        print(f"  Music: {seg['music_style']} @ {seg['tempo_bpm']} BPM")
        print(f"  SFX: {len(seg['sfx_placements'])} placements")

    # Test audio signature
    print("\n" + "=" * 60)
    signature = generate_audio_signature("MyBrand", "luxury")
    print(f"Audio Signature ({signature['style']}):")
    print(f"  Opening: {', '.join(signature['opening']['sfx_sequence'])}")
    print(f"  Closing: {', '.join(signature['closing']['sfx_sequence'])}")

    # Test scoring
    scores = calculate_audio_branding_score(audio_map, has_signature=True)
    print(f"\nAudio Branding Score: {scores['overall_score']:.0%}")
