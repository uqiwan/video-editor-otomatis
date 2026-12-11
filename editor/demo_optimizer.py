"""Demo Sequence Optimizer - Optimize product demonstration flow untuk maximize conversion."""

from typing import Any

# Demo sequence stages dengan priority & timing
DEMO_STAGES = {
    "hero_shot": {
        "priority": 1,
        "duration_target": (2.0, 3.5),
        "placement": "early",  # 0-5 seconds
        "goal": "Visual impact, eye-catching, product terlihat premium",
        "clip_requirements": {
            "jenis_bidikan": ["close-up", "medium"],
            "kejelasan": "min_0.7",
            "daya_tarik": "min_0.6",
        },
    },
    "problem_show": {
        "priority": 2,
        "duration_target": (2.5, 4.0),
        "placement": "early",  # 3-8 seconds
        "goal": "Tunjukkan masalah yang relatable, amplify pain point",
        "clip_requirements": {
            "jenis_bidikan": ["wide", "medium"],
            "narasi": "min_0.6",
        },
    },
    "solution_demo": {
        "priority": 3,
        "duration_target": (3.0, 5.0),
        "placement": "mid",  # 8-15 seconds
        "goal": "Demonstrate how product solve problem",
        "clip_requirements": {
            "bukti": "min_0.5",
            "kejelasan": "min_0.65",
            "informasi": "min_0.5",
        },
    },
    "feature_showcase": {
        "priority": 4,
        "duration_target": (2.5, 4.5),
        "placement": "mid",  # 12-18 seconds
        "goal": "Detail produk: texture, material, durability, unique feature",
        "clip_requirements": {
            "jenis_bidikan": ["close-up"],
            "informasi": "min_0.6",
            "bukti": "min_0.4",
        },
    },
    "real_world_usage": {
        "priority": 5,
        "duration_target": (3.0, 5.0),
        "placement": "mid",  # 15-22 seconds
        "goal": "Lifestyle context, product dipakai sehari-hari",
        "clip_requirements": {
            "jenis_bidikan": ["wide", "action"],
            "isi_utama": "dikenakan_model",
        },
    },
    "social_proof": {
        "priority": 6,
        "duration_target": (2.0, 3.5),
        "placement": "late",  # 20-25 seconds
        "goal": "Testimonial, review, sold count, rating",
        "clip_requirements": {
            "bukti": "min_0.5",
        },
    },
    "cta_moment": {
        "priority": 7,
        "duration_target": (2.5, 4.0),
        "placement": "end",  # 25-30+ seconds
        "goal": "Strong call-to-action, urgency, benefit recap",
        "clip_requirements": {
            "bukti": "min_0.6",
            "kejelasan": "min_0.7",
        },
    },
}

# Benefit-to-feature ratio strategy
BENEFIT_FOCUS_RATIO = {
    "fashion": {"benefit": 0.6, "feature": 0.3, "social_proof": 0.1},
    "skincare": {"benefit": 0.7, "feature": 0.2, "social_proof": 0.1},
    "elektronik": {"benefit": 0.5, "feature": 0.4, "social_proof": 0.1},
    "rumah_tangga": {"benefit": 0.6, "feature": 0.3, "social_proof": 0.1},
    "food": {"benefit": 0.7, "feature": 0.15, "social_proof": 0.15},
}


def build_demo_sequence(
    slot: list[dict[str, Any]],
    units: list[dict[str, Any]],
    pemahaman: dict[str, Any],
    kategori_produk: str | None = None,
) -> dict[str, Any]:
    """
    Build optimal demo sequence berdasarkan narasi slots & footage understanding.

    Args:
        slot: List of narasi slots dengan peran_alur
        units: List of footage units dengan classifications
        pemahaman: Footage understanding (dari analisis_pemahaman_footage)
        kategori_produk: Product category

    Returns:
        Dict dengan recommended sequence, slot assignments, dan reasoning
    """
    kategori = kategori_produk or "umum"
    ratio = BENEFIT_FOCUS_RATIO.get(kategori, BENEFIT_FOCUS_RATIO["fashion"])

    # Map narasi slots ke demo stages
    slot_stage_map = []
    for idx, s in enumerate(slot):
        peran = s.get("peran_alur", "").lower()

        # Determine which demo stage this slot belongs to
        if peran == "hook":
            stage = "hero_shot"
        elif peran == "masalah":
            stage = "problem_show"
        elif peran == "solusi":
            stage = "solution_demo"
        elif peran == "bukti":
            # Bukti bisa feature showcase atau social proof
            # Prioritas feature showcase dulu (lebih detail)
            stage = "feature_showcase" if idx < len(slot) * 0.6 else "social_proof"
        elif peran == "keinginan":
            stage = "real_world_usage"
        elif peran == "cta":
            stage = "cta_moment"
        else:
            stage = "solution_demo"  # default

        slot_stage_map.append({
            "slot_idx": idx,
            "stage": stage,
            "peran": peran,
            "durasi": s["akhir"] - s["mulai"],
            "teks": s.get("teks", ""),
        })

    # Build sequence recommendation
    sequence_plan = []
    for item in slot_stage_map:
        stage_info = DEMO_STAGES.get(item["stage"], DEMO_STAGES["solution_demo"])

        # Find best unit candidates untuk stage ini
        candidates = _find_best_units_for_stage(
            stage=item["stage"],
            stage_info=stage_info,
            units=units,
            pemahaman=pemahaman,
            slot_duration=item["durasi"],
        )

        sequence_plan.append({
            "slot_idx": item["slot_idx"],
            "stage": item["stage"],
            "stage_goal": stage_info["goal"],
            "peran_alur": item["peran"],
            "duration": item["durasi"],
            "text_narasi": item["teks"][:50] + "..." if len(item["teks"]) > 50 else item["teks"],
            "recommended_units": candidates[:3],  # Top 3 candidates
            "requirements": stage_info["clip_requirements"],
        })

    # Calculate benefit/feature/social_proof distribution
    actual_distribution = _calculate_distribution(sequence_plan)
    target_distribution = ratio

    # Optimization suggestions
    suggestions = []
    if actual_distribution["benefit"] < target_distribution["benefit"] - 0.1:
        suggestions.append(f"Tambah benefit demonstration (target {target_distribution['benefit']*100:.0f}%, actual {actual_distribution['benefit']*100:.0f}%)")
    if actual_distribution["feature"] > target_distribution["feature"] + 0.15:
        suggestions.append(f"Kurangi feature detail, fokus ke benefit (feature {actual_distribution['feature']*100:.0f}% terlalu tinggi)")
    if actual_distribution["social_proof"] < 0.08:
        suggestions.append("Tambah social proof (review, testimonial, sold count)")

    return {
        "sequence_plan": sequence_plan,
        "category": kategori,
        "target_ratio": target_distribution,
        "actual_ratio": actual_distribution,
        "optimization_suggestions": suggestions,
        "overall_quality_score": _calculate_sequence_quality(sequence_plan, pemahaman),
    }


def _find_best_units_for_stage(
    stage: str,
    stage_info: dict[str, Any],
    units: list[dict[str, Any]],
    pemahaman: dict[str, Any],
    slot_duration: float,
) -> list[dict[str, Any]]:
    """Find best unit candidates untuk demo stage tertentu."""
    requirements = stage_info["clip_requirements"]
    candidates = []

    for unit in units:
        unit_id = unit.get("unit_id")
        if not unit_id:
            continue

        # Get pemahaman data untuk unit ini
        pemahaman_unit = None
        for pu in pemahaman.get("units", []):
            if pu.get("unit_id") == unit_id:
                pemahaman_unit = pu
                break

        if not pemahaman_unit:
            continue

        # Check requirements
        score = 0.0
        match_count = 0
        total_checks = 0

        # Check jenis_bidikan
        if "jenis_bidikan" in requirements:
            total_checks += 1
            unit_bidikan = pemahaman_unit.get("jenis_bidikan", "")
            if unit_bidikan in requirements["jenis_bidikan"]:
                score += 1.0
                match_count += 1

        # Check isi_utama
        if "isi_utama" in requirements:
            total_checks += 1
            unit_isi = pemahaman_unit.get("isi_utama", "")
            if unit_isi == requirements["isi_utama"]:
                score += 1.0
                match_count += 1

        # Check min scores
        for criterion in ["kejelasan", "daya_tarik", "bukti", "narasi", "informasi"]:
            if criterion in requirements:
                total_checks += 1
                req_val = requirements[criterion]
                if req_val.startswith("min_"):
                    threshold = float(req_val.split("_")[1])
                    unit_val = pemahaman_unit.get(f"skor_{criterion}", 0.0)
                    if unit_val >= threshold:
                        score += 1.0
                        match_count += 1

        if total_checks > 0:
            match_rate = match_count / total_checks
            if match_rate >= 0.5:  # At least 50% requirements met
                candidates.append({
                    "unit_id": unit_id,
                    "video_id": unit.get("video_id"),
                    "mulai": unit.get("mulai"),
                    "akhir": unit.get("akhir"),
                    "match_score": match_rate,
                    "jenis_bidikan": pemahaman_unit.get("jenis_bidikan"),
                    "isi_utama": pemahaman_unit.get("isi_utama"),
                    "reasoning": f"Match {match_count}/{total_checks} requirements",
                })

    # Sort by match score
    candidates.sort(key=lambda x: x["match_score"], reverse=True)
    return candidates


def _calculate_distribution(sequence_plan: list[dict[str, Any]]) -> dict[str, float]:
    """Calculate actual benefit/feature/social_proof distribution."""
    total_duration = sum(s["duration"] for s in sequence_plan)
    if total_duration == 0:
        return {"benefit": 0.0, "feature": 0.0, "social_proof": 0.0}

    benefit_dur = 0.0
    feature_dur = 0.0
    social_dur = 0.0

    for s in sequence_plan:
        stage = s["stage"]
        dur = s["duration"]

        if stage in ["hero_shot", "problem_show", "solution_demo", "real_world_usage"]:
            benefit_dur += dur
        elif stage in ["feature_showcase"]:
            feature_dur += dur
        elif stage in ["social_proof"]:
            social_dur += dur
        # cta_moment tidak masuk hitungan

    actual_total = benefit_dur + feature_dur + social_dur
    if actual_total == 0:
        return {"benefit": 0.0, "feature": 0.0, "social_proof": 0.0}

    return {
        "benefit": benefit_dur / actual_total,
        "feature": feature_dur / actual_total,
        "social_proof": social_dur / actual_total,
    }


def _calculate_sequence_quality(
    sequence_plan: list[dict[str, Any]],
    pemahaman: dict[str, Any],
) -> float:
    """Calculate overall sequence quality score."""
    if not sequence_plan:
        return 0.0

    # Check progression (hook → problem → solution → proof → cta)
    stage_order = [s["stage"] for s in sequence_plan]
    ideal_order = ["hero_shot", "problem_show", "solution_demo", "feature_showcase", "social_proof", "cta_moment"]

    progression_score = 0.0
    for i, stage in enumerate(stage_order):
        if stage in ideal_order:
            ideal_pos = ideal_order.index(stage)
            # Check if stage muncul di posisi yang reasonable
            if abs(i - ideal_pos) <= 2:  # Allow some flexibility
                progression_score += 1.0

    progression_score /= len(stage_order)

    # Check unit match quality
    match_scores = []
    for s in sequence_plan:
        if s["recommended_units"]:
            match_scores.append(s["recommended_units"][0]["match_score"])

    avg_match = sum(match_scores) / len(match_scores) if match_scores else 0.5

    # Overall quality
    quality = (progression_score * 0.6) + (avg_match * 0.4)
    return quality


def optimize_slot_assignments(
    sequence_plan: list[dict[str, Any]],
    pilihan_awal: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Optimize slot assignments berdasarkan demo sequence recommendations.

    Args:
        sequence_plan: Output dari build_demo_sequence
        pilihan_awal: Pilihan slot dari pemilihan engine lama

    Returns:
        Optimized pilihan dengan better unit assignments
    """
    optimized = []

    for idx, slot_plan in enumerate(sequence_plan):
        slot_idx = slot_plan["slot_idx"]

        # Get original choice
        if slot_idx < len(pilihan_awal):
            original = pilihan_awal[slot_idx].copy()
        else:
            continue

        # Check if recommended units better than original
        recommended = slot_plan.get("recommended_units", [])
        if recommended and recommended[0]["match_score"] > 0.7:
            # Use recommended unit
            best = recommended[0]
            original["video"] = best["video_id"]
            original["mulai"] = best["mulai"]
            original["panjang"] = min(best["akhir"] - best["mulai"], slot_plan["duration"])
            original["jenis_bidikan"] = best.get("jenis_bidikan", "")
            original["alasan"] = f"Demo stage: {slot_plan['stage_goal']} (match {best['match_score']:.0%})"
            original["demo_stage"] = slot_plan["stage"]

        optimized.append(original)

    return optimized


if __name__ == "__main__":
    print("=" * 60)
    print("DEMO SEQUENCE OPTIMIZER - TEST")
    print("=" * 60)
    print("\nDemo stages available:")
    for stage, info in DEMO_STAGES.items():
        print(f"  {stage}: {info['goal']}")
