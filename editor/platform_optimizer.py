"""Platform Optimizer - Optimize video untuk TikTok vs Reels vs Shorts algorithm."""

from typing import Any

# Platform-specific optimization rules
PLATFORM_RULES = {
    "tiktok": {
        "algorithm_preference": {
            "pacing": "fast",  # Aggressive cuts, fast transitions
            "hook_duration": (2.0, 2.8),  # Shorter hook
            "avg_cut_duration": (1.5, 2.5),  # Fast cuts
            "music_sync": "critical",  # Must sync to beat
            "text_style": "bold_caps",  # Bold uppercase text
            "transitions": "fast_cuts",  # Quick cuts, minimal transition effects
            "cta_timing": "early_and_end",  # CTA at 10s mark + end
        },
        "optimal_duration": (21, 34),  # 21-34 seconds optimal
        "max_duration": 60,
        "audience": {
            "age_primary": "18-24",
            "behavior": "impulsive, trend-following",
            "attention_span": "very_short",
        },
        "trending_elements": {
            "hook_formats": ["POV:", "WAIT", "Tell me I'm wrong", "Unpopular opinion"],
            "text_effects": ["typewriter", "bounce", "zoom"],
            "must_have": ["trending_music", "hashtag_challenge"],
        },
        "engagement_triggers": {
            "watch_time": "critical",  # Algorithm prioritizes watch time
            "completion_rate": "very_important",
            "shares": "important",
            "comments": "important",
        },
    },
    "reels": {
        "algorithm_preference": {
            "pacing": "medium",  # Slower build-up, emotional arc
            "hook_duration": (2.5, 3.5),  # Slightly longer
            "avg_cut_duration": (2.5, 4.0),  # Medium cuts
            "music_sync": "important",  # Sync to music but less critical
            "text_style": "clean_modern",  # Clean sans-serif
            "transitions": "smooth_blend",  # Smooth transitions
            "cta_timing": "mid_video",  # CTA at 15-20s mark
        },
        "optimal_duration": (15, 30),  # 15-30 seconds optimal
        "max_duration": 90,
        "audience": {
            "age_primary": "25-40",
            "behavior": "thoughtful, quality-seeking",
            "attention_span": "medium",
        },
        "trending_elements": {
            "hook_formats": ["Story-driven", "Aesthetic", "Before-after"],
            "text_effects": ["fade", "slide", "minimal"],
            "must_have": ["high_quality_visual", "emotional_connection"],
        },
        "engagement_triggers": {
            "saves": "critical",  # Algorithm loves saves
            "shares": "very_important",
            "watch_time": "important",
            "comments": "important",
        },
    },
    "shorts": {
        "algorithm_preference": {
            "pacing": "fast",  # Fast but not as aggressive as TikTok
            "hook_duration": (2.2, 3.0),  # Medium hook
            "avg_cut_duration": (2.0, 3.5),  # Medium-fast cuts
            "music_sync": "moderate",  # Music sync helpful but not critical
            "text_style": "readable_bold",  # Bold but readable
            "transitions": "quick_smooth",  # Quick but smooth
            "cta_timing": "end_focused",  # CTA primarily at end
        },
        "optimal_duration": (15, 60),  # 15-60 seconds optimal
        "max_duration": 60,
        "audience": {
            "age_primary": "18-35",
            "behavior": "discovery-focused, mixed intent",
            "attention_span": "short",
        },
        "trending_elements": {
            "hook_formats": ["How-to", "Quick tips", "Trending format"],
            "text_effects": ["clear", "bold", "animated"],
            "must_have": ["clear_value_prop", "searchable_title"],
        },
        "engagement_triggers": {
            "watch_time": "very_important",
            "click_through": "important",  # To full video or channel
            "likes": "important",
            "subscriptions": "moderate",
        },
    },
}

# Cut pacing adjustment multipliers
PACING_MULTIPLIERS = {
    "fast": 0.75,      # 25% shorter cuts
    "medium": 1.0,     # Normal
    "slow": 1.3,       # 30% longer cuts
}


def optimize_for_platform(
    slot: list[dict[str, Any]],
    platform: str = "tiktok",
    kategori_produk: str | None = None,
) -> dict[str, Any]:
    """
    Optimize video plan untuk platform tertentu.

    Args:
        slot: List of narasi slots
        platform: Target platform (tiktok/reels/shorts)
        kategori_produk: Product category

    Returns:
        Optimization recommendations
    """
    platform_key = platform.lower()
    if platform_key not in PLATFORM_RULES:
        platform_key = "tiktok"  # Default

    rules = PLATFORM_RULES[platform_key]

    # Calculate current video stats
    durasi_total = sum(s["akhir"] - s["mulai"] for s in slot)
    jumlah_slot = len(slot)
    avg_cut = durasi_total / jumlah_slot if jumlah_slot > 0 else 0

    # Hook analysis
    hook_slot = slot[0] if slot else None
    hook_dur = (hook_slot["akhir"] - hook_slot["mulai"]) if hook_slot else 0

    recommendations = {
        "platform": platform,
        "current_stats": {
            "total_duration": durasi_total,
            "num_cuts": jumlah_slot,
            "avg_cut_duration": avg_cut,
            "hook_duration": hook_dur,
        },
        "optimizations": [],
        "adjustments": {},
    }

    # 1. Duration check
    opt_min, opt_max = rules["optimal_duration"]
    if durasi_total < opt_min:
        recommendations["optimizations"].append({
            "issue": "video_too_short",
            "current": durasi_total,
            "target": f"{opt_min}-{opt_max}s",
            "action": f"Extend video to at least {opt_min}s untuk optimal platform performance",
            "priority": "high",
        })
    elif durasi_total > rules["max_duration"]:
        recommendations["optimizations"].append({
            "issue": "video_too_long",
            "current": durasi_total,
            "target": f"<{rules['max_duration']}s",
            "action": f"Cut video to under {rules['max_duration']}s (platform limit)",
            "priority": "critical",
        })

    # 2. Hook duration check
    hook_min, hook_max = rules["algorithm_preference"]["hook_duration"]
    if hook_dur < hook_min:
        recommendations["optimizations"].append({
            "issue": "hook_too_short",
            "current": hook_dur,
            "target": f"{hook_min}-{hook_max}s",
            "action": f"Extend hook to {hook_min}s minimal untuk {platform} algorithm",
            "priority": "high",
        })
        recommendations["adjustments"]["hook_duration"] = hook_min
    elif hook_dur > hook_max:
        recommendations["optimizations"].append({
            "issue": "hook_too_long",
            "current": hook_dur,
            "target": f"{hook_min}-{hook_max}s",
            "action": f"Shorten hook to {hook_max}s untuk maintain attention",
            "priority": "medium",
        })
        recommendations["adjustments"]["hook_duration"] = hook_max

    # 3. Pacing adjustment
    pacing = rules["algorithm_preference"]["pacing"]
    target_cut_min, target_cut_max = rules["algorithm_preference"]["avg_cut_duration"]

    if avg_cut < target_cut_min:
        recommendations["optimizations"].append({
            "issue": "cuts_too_fast",
            "current": avg_cut,
            "target": f"{target_cut_min}-{target_cut_max}s",
            "action": f"Slow down pacing untuk {platform} (cuts terlalu cepat bisa overwhelming)",
            "priority": "medium",
        })
    elif avg_cut > target_cut_max:
        recommendations["optimizations"].append({
            "issue": "cuts_too_slow",
            "current": avg_cut,
            "target": f"{target_cut_min}-{target_cut_max}s",
            "action": f"Speed up pacing untuk {platform} algorithm preference",
            "priority": "high" if platform_key == "tiktok" else "medium",
        })
        recommendations["adjustments"]["pacing_multiplier"] = PACING_MULTIPLIERS[pacing]

    # 4. Platform-specific must-haves
    trending = rules["trending_elements"]
    recommendations["must_have_elements"] = {
        "hook_formats": trending["hook_formats"],
        "text_effects": trending["text_effects"],
        "critical_elements": trending["must_have"],
    }

    # 5. Engagement optimization
    engagement = rules["engagement_triggers"]
    recommendations["engagement_focus"] = [
        f"{k}: {v}" for k, v in engagement.items()
    ]

    # 6. CTA timing recommendation
    cta_timing = rules["algorithm_preference"]["cta_timing"]
    recommendations["cta_strategy"] = _build_cta_timing_strategy(
        cta_timing, durasi_total, platform_key
    )

    # Overall quality score
    score = _calculate_platform_fit_score(
        durasi_total, hook_dur, avg_cut, rules
    )
    recommendations["platform_fit_score"] = score

    return recommendations


def _build_cta_timing_strategy(
    timing_type: str,
    durasi_total: float,
    platform: str,
) -> dict[str, Any]:
    """Build CTA timing strategy berdasarkan platform."""
    if timing_type == "early_and_end":
        # TikTok style
        return {
            "strategy": "dual_cta",
            "early_cta": {
                "timing": durasi_total * 0.35,
                "type": "soft",
                "reason": "Capture early engaged viewers",
            },
            "end_cta": {
                "timing": max(durasi_total - 3.5, durasi_total * 0.85),
                "type": "hard",
                "reason": "Final conversion push",
            },
        }
    elif timing_type == "mid_video":
        # Reels style
        return {
            "strategy": "mid_focus",
            "mid_cta": {
                "timing": durasi_total * 0.6,
                "type": "moderate",
                "reason": "Peak engagement moment",
            },
            "end_cta": {
                "timing": durasi_total - 3.0,
                "type": "hard",
                "reason": "Final push",
            },
        }
    else:
        # Shorts style
        return {
            "strategy": "end_focus",
            "end_cta": {
                "timing": max(durasi_total - 4.0, durasi_total * 0.8),
                "type": "hard",
                "reason": "Single strong CTA at end",
            },
        }


def _calculate_platform_fit_score(
    durasi: float,
    hook_dur: float,
    avg_cut: float,
    rules: dict[str, Any],
) -> float:
    """Calculate how well video fits platform algorithm preferences."""
    score = 1.0

    # Duration score
    opt_min, opt_max = rules["optimal_duration"]
    if opt_min <= durasi <= opt_max:
        score *= 1.0
    elif durasi < opt_min:
        score *= 0.85
    elif durasi > rules["max_duration"]:
        score *= 0.5
    else:
        score *= 0.9

    # Hook score
    hook_min, hook_max = rules["algorithm_preference"]["hook_duration"]
    if hook_min <= hook_dur <= hook_max:
        score *= 1.0
    else:
        score *= 0.85

    # Pacing score
    cut_min, cut_max = rules["algorithm_preference"]["avg_cut_duration"]
    if cut_min <= avg_cut <= cut_max:
        score *= 1.0
    else:
        score *= 0.9

    return min(1.0, score)


def generate_platform_variants(
    slot: list[dict[str, Any]],
    kategori_produk: str | None = None,
) -> dict[str, Any]:
    """
    Generate 3 platform-specific variants dari 1 video plan.

    Returns:
        Dict dengan tiktok_version, reels_version, shorts_version
    """
    variants = {}

    for platform in ["tiktok", "reels", "shorts"]:
        optimization = optimize_for_platform(slot, platform, kategori_produk)

        # Apply adjustments to create variant
        adjusted_slot = []
        for s in slot:
            s_copy = s.copy()

            # Adjust hook duration if needed
            if s.get("peran_alur") == "Hook" and "hook_duration" in optimization["adjustments"]:
                target_hook = optimization["adjustments"]["hook_duration"]
                current_hook = s["akhir"] - s["mulai"]
                if current_hook != target_hook:
                    s_copy["akhir"] = s_copy["mulai"] + target_hook

            # Adjust pacing if needed
            if "pacing_multiplier" in optimization["adjustments"]:
                multiplier = optimization["adjustments"]["pacing_multiplier"]
                current_dur = s["akhir"] - s["mulai"]
                new_dur = current_dur * multiplier
                s_copy["akhir"] = s_copy["mulai"] + new_dur

            adjusted_slot.append(s_copy)

        variants[f"{platform}_version"] = {
            "slot": adjusted_slot,
            "optimization": optimization,
            "platform": platform,
        }

    return variants


def recommend_trending_elements(platform: str = "tiktok") -> dict[str, Any]:
    """Get current trending elements untuk platform."""
    rules = PLATFORM_RULES.get(platform.lower(), PLATFORM_RULES["tiktok"])
    trending = rules["trending_elements"]

    return {
        "platform": platform,
        "hook_formats": trending["hook_formats"],
        "text_effects": trending["text_effects"],
        "must_have": trending["must_have"],
        "implementation_tips": {
            "hook": f"Use format: {trending['hook_formats'][0]}",
            "text": f"Apply effect: {trending['text_effects'][0]}",
            "music": "Use trending sounds from platform discover page",
        },
    }


if __name__ == "__main__":
    print("=" * 60)
    print("PLATFORM OPTIMIZER - TEST")
    print("=" * 60)

    # Mock slot data
    mock_slot = [
        {"mulai": 0, "akhir": 2.5, "peran_alur": "Hook", "teks": "PAHA BESAR SUSAH CARI CELANA?"},
        {"mulai": 2.5, "akhir": 5.0, "peran_alur": "Masalah", "teks": "Celana biasa begah..."},
        {"mulai": 5.0, "akhir": 10.0, "peran_alur": "Solusi", "teks": "Riliza celana jumbo..."},
        {"mulai": 10.0, "akhir": 15.0, "peran_alur": "Bukti", "teks": "Bahan melar anti begah..."},
        {"mulai": 15.0, "akhir": 20.0, "peran_alur": "Bukti", "teks": "Jahitan kuat..."},
        {"mulai": 20.0, "akhir": 24.0, "peran_alur": "Keinginan", "teks": "Langsung nyaman..."},
        {"mulai": 24.0, "akhir": 28.0, "peran_alur": "CTA", "teks": "Cek keranjang sekarang"},
    ]

    for platform in ["tiktok", "reels", "shorts"]:
        print(f"\n{'='*60}")
        print(f"Optimizing for {platform.upper()}")
        print('='*60)

        result = optimize_for_platform(mock_slot, platform, "fashion")

        print(f"\nCurrent: {result['current_stats']['total_duration']:.1f}s, "
              f"{result['current_stats']['num_cuts']} cuts, "
              f"hook {result['current_stats']['hook_duration']:.1f}s")
        print(f"Platform fit score: {result['platform_fit_score']:.2%}")

        if result['optimizations']:
            print(f"\nOptimizations needed ({len(result['optimizations'])}):")
            for opt in result['optimizations']:
                print(f"  • [{opt['priority'].upper()}] {opt['issue']}: {opt['action']}")
        else:
            print("\n✓ Video already optimized for this platform!")

        print(f"\nCTA Strategy: {result['cta_strategy']['strategy']}")
