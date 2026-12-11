"""Audience Targeting Engine - Demographic-specific video optimization."""

from typing import Any

# Demographic profiles dengan psychology & messaging preferences
DEMOGRAPHIC_PROFILES = {
    "gen_z": {  # 18-24
        "label": "Gen Z (18-24)",
        "characteristics": {
            "attention_span": "very_short",  # 1-3 seconds
            "decision_making": "impulse_driven",
            "trust_sources": ["friends", "influencers", "trends"],
            "value_priorities": ["authenticity", "social_proof", "trend"],
            "shopping_behavior": "quick_decision",
        },
        "messaging_strategy": {
            "hook_style": "trend_following",
            "hook_examples": [
                "POV: Gen Z when they discover [PRODUCT]",
                "Tell me I'm wrong but [OPINION]",
                "WAIT FOR THE END",
                "No cap this [BENEFIT]",
            ],
            "language": "casual_slang",
            "emojis": "heavy_usage",
            "music_preference": "trending_fast_paced",
            "pacing": "extremely_fast",  # 1.5-2s cuts
        },
        "psychological_triggers": ["fomo", "social_proof", "urgency"],
        "cta_style": "casual_urgent",
        "cta_examples": [
            "Grab ASAP 🔥",
            "Link in bio bestie",
            "Don't sleep on this",
        ],
    },

    "millennial": {  # 25-40
        "label": "Millennial (25-40)",
        "characteristics": {
            "attention_span": "medium",  # 3-5 seconds
            "decision_making": "value_conscious",
            "trust_sources": ["reviews", "recommendations", "quality_proof"],
            "value_priorities": ["quality", "value_for_money", "authenticity"],
            "shopping_behavior": "considered_decision",
        },
        "messaging_strategy": {
            "hook_style": "benefit_focused",
            "hook_examples": [
                "Finally found [BENEFIT]",
                "Save [SAVINGS] monthly with [PRODUCT]",
                "Before & after [PROBLEM]",
                "This [FEATURE] changed my life",
            ],
            "language": "professional_casual",
            "emojis": "moderate_usage",
            "music_preference": "balanced_quality",
            "pacing": "medium_fast",  # 2.5-3.5s cuts
        },
        "psychological_triggers": ["authority", "social_proof", "reciprocity"],
        "cta_style": "informative_action",
        "cta_examples": [
            "Shop smart, link in bio",
            "Get {DISCOUNT}% off today",
            "Learn more + exclusive offer",
        ],
    },

    "gen_x": {  # 41-56
        "label": "Gen X (41-56)",
        "characteristics": {
            "attention_span": "long",  # 5-8 seconds
            "decision_making": "quality_focused",
            "trust_sources": ["expertise", "durability_proof", "established_brands"],
            "value_priorities": ["quality", "longevity", "trust"],
            "shopping_behavior": "research_based",
        },
        "messaging_strategy": {
            "hook_style": "quality_proof",
            "hook_examples": [
                "Invest in quality [PRODUCT]",
                "Built to last [DURABILITY]",
                "Expert-approved [BENEFIT]",
                "Tested & trusted by {USERS}",
            ],
            "language": "professional",
            "emojis": "minimal_usage",
            "music_preference": "classic_quality",
            "pacing": "moderate",  # 3-4s cuts
        },
        "psychological_triggers": ["authority", "reciprocity", "scarcity"],
        "cta_style": "professional_action",
        "cta_examples": [
            "Invest now, guaranteed quality",
            "30-day satisfaction guarantee",
            "Expert recommendation inside",
        ],
    },
}

# Income level targeting
INCOME_LEVEL_PROFILES = {
    "budget_conscious": {
        "label": "Budget Conscious (<$30K/year)",
        "messaging": {
            "focus": "value_for_money",
            "value_prop": "affordability + quality",
            "triggers": ["scarcity", "urgency", "reciprocity"],
            "cta_emphasis": "savings",
        },
        "language": "practical_benefits",
        "examples": [
            "Hemat sampai 70%",
            "Murah tapi berkualitas",
            "Harga terjangkau untuk semua",
        ],
    },

    "middle_income": {
        "label": "Middle Income ($30K-$75K/year)",
        "messaging": {
            "focus": "quality + affordability",
            "value_prop": "best_value",
            "triggers": ["social_proof", "authority", "reciprocity"],
            "cta_emphasis": "smart_buy",
        },
        "language": "quality_conscious",
        "examples": [
            "Kualitas premium, harga terjangkau",
            "Smart buy untuk keluarga",
            "Best value in market",
        ],
    },

    "high_income": {
        "label": "High Income (>$75K/year)",
        "messaging": {
            "focus": "quality + luxury",
            "value_prop": "premium_experience",
            "triggers": ["authority", "exclusivity", "quality"],
            "cta_emphasis": "exclusivity",
        },
        "language": "premium_aspirational",
        "examples": [
            "Premium quality untuk Anda",
            "Luxury experience affordable",
            "Exclusive limited edition",
        ],
    },
}

# Problem-pain point targeting
PAIN_POINT_PROFILES = {
    "time_poor": {
        "label": "Time Poor (Busy professionals)",
        "pain_point": "No time for solution",
        "messaging": "Quick, effortless, time-saving",
        "hook_angle": "Save time instantly",
        "examples": [
            "Selesai dalam 1 menit",
            "Praktis untuk rutinitas sibuk",
            "No hassle, just results",
        ],
    },

    "quality_seeking": {
        "label": "Quality Seekers",
        "pain_point": "Worried about quality/durability",
        "messaging": "Proven quality, guaranteed durability",
        "hook_angle": "Built to last",
        "examples": [
            "Tahan lama, anti begah",
            "Kualitas terjamin BPOM",
            "5 tahun garansi",
        ],
    },

    "result_driven": {
        "label": "Result Driven",
        "pain_point": "Skeptical about claims",
        "messaging": "Proven results, before/after proof",
        "hook_angle": "See the difference",
        "examples": [
            "Hasil nyata dalam 7 hari",
            "Before & after real users",
            "4.9★ rating 5000+ reviews",
        ],
    },

    "budget_conscious_pain": {
        "label": "Budget Limited",
        "pain_point": "Can't afford premium",
        "messaging": "Premium quality, budget price",
        "hook_angle": "Great value not compromise",
        "examples": [
            "Kualitas premium cuma 89K",
            "Hemat tanpa korban kualitas",
            "Luxury affordable untuk semua",
        ],
    },
}


def build_demographic_profile(
    target_age: int | None = None,
    target_income: str | None = None,
    target_pain_point: str | None = None,
) -> dict[str, Any]:
    """
    Build comprehensive demographic targeting profile.

    Args:
        target_age: Age of target audience
        target_income: "budget_conscious", "middle_income", "high_income"
        target_pain_point: Primary pain point

    Returns:
        Combined demographic profile
    """
    # Determine age demographic
    if target_age:
        if target_age < 25:
            age_profile = DEMOGRAPHIC_PROFILES["gen_z"]
        elif target_age < 41:
            age_profile = DEMOGRAPHIC_PROFILES["millennial"]
        else:
            age_profile = DEMOGRAPHIC_PROFILES["gen_x"]
    else:
        age_profile = DEMOGRAPHIC_PROFILES["millennial"]  # Default

    # Get income profile
    income_profile = INCOME_LEVEL_PROFILES.get(
        target_income or "middle_income",
        INCOME_LEVEL_PROFILES["middle_income"]
    )

    # Get pain point profile
    pain_profile = PAIN_POINT_PROFILES.get(
        target_pain_point or "result_driven",
        PAIN_POINT_PROFILES["result_driven"]
    )

    return {
        "age_demographic": age_profile,
        "income_level": income_profile,
        "pain_point": pain_profile,
        "combined_strategy": {
            "messaging": f"{age_profile['messaging_strategy']['hook_style']} + {income_profile['messaging']['focus']}",
            "tone": age_profile["messaging_strategy"]["language"],
            "pacing": age_profile["messaging_strategy"]["pacing"],
            "primary_triggers": age_profile["psychological_triggers"],
            "cta_style": age_profile["cta_style"],
        },
    }


def optimize_video_for_demographic(
    slot: list[dict[str, Any]],
    demographic_profile: dict[str, Any],
) -> dict[str, Any]:
    """
    Optimize video parameters untuk specific demographic.

    Returns:
        Optimization recommendations
    """
    age_prof = demographic_profile["age_demographic"]

    optimizations = {
        "hook": {
            "style": age_prof["messaging_strategy"]["hook_style"],
            "examples": age_prof["messaging_strategy"]["hook_examples"][:2],
            "duration": {
                "gen_z": 2.0,
                "millennial": 2.5,
                "gen_x": 3.5,
            },
        },
        "pacing": {
            "recommendation": age_prof["messaging_strategy"]["pacing"],
            "avg_cut_duration": {
                "extremely_fast": 1.5,
                "medium_fast": 2.5,
                "moderate": 3.5,
            },
        },
        "music": {
            "preference": age_prof["messaging_strategy"]["music_preference"],
            "tempo_bpm": {
                "trending_fast_paced": (130, 150),
                "balanced_quality": (100, 120),
                "classic_quality": (90, 110),
            },
        },
        "text_style": {
            "emoji_usage": age_prof["messaging_strategy"]["emojis"],
            "language": age_prof["messaging_strategy"]["language"],
        },
        "cta": {
            "style": age_prof["cta_style"],
            "examples": age_prof["cta_examples"][:2],
        },
        "triggers": age_prof["psychological_triggers"],
    }

    return optimizations


def generate_demographic_messaging_map(
    narasi_text: str,
    demographic_profile: dict[str, Any],
) -> dict[str, Any]:
    """
    Generate messaging variations untuk different demographics.

    Returns:
        Messaging map dengan variations per demographic
    """
    age_prof = demographic_profile["age_demographic"]
    income_prof = demographic_profile["income_level"]
    pain_prof = demographic_profile["pain_point"]

    # Extract key benefit & problem
    benefit = "HASIL MAKSIMAL"  # Would extract from narasi
    problem = "MASALAH ANDA"    # Would extract from narasi

    messaging_map = {
        "hook": {
            "hook_style": age_prof["messaging_strategy"]["hook_style"],
            "tone": age_prof["messaging_strategy"]["language"],
            "example_template": age_prof["messaging_strategy"]["hook_examples"][0],
            "income_angle": income_prof["messaging"]["focus"],
            "pain_angle": pain_prof["hook_angle"],
        },
        "demo": {
            "focus": "quality" if income_prof["messaging"]["focus"] in ["quality", "quality + luxury"] else "affordability",
            "messaging": f"{income_prof['messaging']['value_prop']} + {pain_prof['messaging']}",
        },
        "cta": {
            "primary_message": f"{age_prof['cta_style']}: {age_prof['cta_examples'][0]}",
            "income_emphasis": income_prof["messaging"]["cta_emphasis"],
        },
    }

    return messaging_map


def calculate_demographic_fit_score(
    video_params: dict[str, Any],
    demographic_profile: dict[str, Any],
) -> float:
    """
    Calculate how well video parameters fit demographic.

    Returns:
        Fit score 0-1
    """
    age_prof = demographic_profile["age_demographic"]

    score = 0.0
    checks = 0

    # Hook duration check
    if "hook_duration" in video_params:
        target_dur = {
            "gen_z": 2.0,
            "millennial": 2.5,
            "gen_x": 3.5,
        }
        actual = video_params["hook_duration"]
        profile_key = list(age_prof.keys())[0]  # Get profile type

        if profile_key in target_dur:
            diff = abs(actual - target_dur[profile_key])
            score += max(0, 1.0 - (diff / target_dur[profile_key]))
            checks += 1

    # Pacing check
    if "avg_cut_duration" in video_params:
        pacing_map = {
            "extremely_fast": (1.5, 1.8),
            "medium_fast": (2.3, 2.7),
            "moderate": (3.0, 4.0),
        }
        pacing_type = age_prof["messaging_strategy"]["pacing"]
        actual = video_params["avg_cut_duration"]

        if pacing_type in pacing_map:
            min_dur, max_dur = pacing_map[pacing_type]
            if min_dur <= actual <= max_dur:
                score += 1.0
            else:
                score += max(0, 1.0 - (abs(actual - (min_dur + max_dur) / 2) / max_dur))
            checks += 1

    # Psychological triggers check
    if "triggers" in video_params:
        profile_triggers = set(age_prof["psychological_triggers"])
        video_triggers = set(video_params["triggers"])
        overlap = len(profile_triggers & video_triggers)
        score += (overlap / len(profile_triggers)) if profile_triggers else 0
        checks += 1

    return score / checks if checks > 0 else 0.5


if __name__ == "__main__":
    print("=" * 60)
    print("AUDIENCE TARGETING ENGINE - TEST")
    print("=" * 60)

    # Test demographic profiles
    profiles = [
        {"age": 20, "income": "budget_conscious", "pain": "time_poor"},
        {"age": 35, "income": "middle_income", "pain": "result_driven"},
        {"age": 50, "income": "high_income", "pain": "quality_seeking"},
    ]

    for p in profiles:
        profile = build_demographic_profile(p["age"], p["income"], p["pain"])
        age_prof = profile["age_demographic"]
        income_prof = profile["income_level"]
        pain_prof = profile["pain_point"]

        print(f"\nDemographic: {age_prof['label']} | {income_prof['label']} | {pain_prof['label']}")
        print(f"  Hook Style: {age_prof['messaging_strategy']['hook_style']}")
        print(f"  Pacing: {age_prof['messaging_strategy']['pacing']}")
        print(f"  Triggers: {', '.join(age_prof['psychological_triggers'])}")
        print(f"  CTA: {age_prof['cta_examples'][0]}")
