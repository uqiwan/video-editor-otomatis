"""A/B Testing Framework - Statistical testing & winner declaration."""

import math
from datetime import datetime
from typing import Any

# A/B testing dimensions
TEST_DIMENSIONS = {
    "hook": {
        "variable": "hook_text",
        "description": "Test different hook psychology triggers",
        "primary_metric": "view_through_rate",  # 3-second retention
        "sample_size_needed": 1000,  # Views per variant
        "test_duration_days": 3,
    },
    "cta": {
        "variable": "cta_text",
        "description": "Test action-oriented vs urgency CTA",
        "primary_metric": "click_through_rate",  # Profile/link clicks
        "sample_size_needed": 1500,
        "test_duration_days": 4,
    },
    "pacing": {
        "variable": "cut_duration",
        "description": "Test fast cuts vs medium cuts",
        "primary_metric": "completion_rate",  # Full watch
        "sample_size_needed": 2000,
        "test_duration_days": 5,
    },
    "music": {
        "variable": "bgm_style",
        "description": "Test trending music vs timeless music",
        "primary_metric": "engagement_rate",  # Likes + shares
        "sample_size_needed": 1200,
        "test_duration_days": 3,
    },
    "demo_flow": {
        "variable": "sequence_order",
        "description": "Test feature-first vs problem-first",
        "primary_metric": "conversion_rate",  # Purchases
        "sample_size_needed": 3000,
        "test_duration_days": 7,
    },
}

# Industry benchmark conversion rates
INDUSTRY_BENCHMARKS = {
    "view_through_rate": 0.65,      # 65% watch past 3 seconds
    "completion_rate": 0.25,        # 25% watch full video
    "engagement_rate": 0.08,        # 8% like/share/comment
    "click_through_rate": 0.03,     # 3% click link/profile
    "conversion_rate": 0.015,       # 1.5% purchase rate
}


def build_ab_test_plan(
    dimension: str = "hook",
    product_category: str | None = None,
    estimated_views_daily: int = 500,
) -> dict[str, Any]:
    """
    Build structured A/B test plan.

    Args:
        dimension: "hook", "cta", "pacing", "music", "demo_flow"
        product_category: Product category
        estimated_views_daily: Estimated daily views to calculate duration

    Returns:
        Structured test plan
    """
    dim_info = TEST_DIMENSIONS.get(dimension, TEST_DIMENSIONS["hook"])

    # Calculate test duration based on views
    sample_needed = dim_info["sample_size_needed"] * 2  # Total for 2 variants
    days_needed = math.ceil(sample_needed / max(100, estimated_views_daily))

    test_plan = {
        "test_id": f"test_{dimension}_{datetime.now().strftime('%Y%m%d')}",
        "dimension": dimension,
        "description": dim_info["description"],
        "variable": dim_info["variable"],
        "primary_metric": dim_info["primary_metric"],
        "benchmark_rate": INDUSTRY_BENCHMARKS.get(dim_info["primary_metric"], 0.05),
        "sample_size": {
            "per_variant": dim_info["sample_size_needed"],
            "total_needed": sample_needed,
        },
        "duration": {
            "estimated_days": days_needed,
            "daily_views_assumed": estimated_views_daily,
        },
        "variant_a": {
            "name": "Control / Variant A",
            "hypothesis": "Current baseline performance",
        },
        "variant_b": {
            "name": "Challenger / Variant B",
            "hypothesis": f"Alternative {dimension} will improve {dim_info['primary_metric']} by at least 15%",
        },
        "success_criteria": {
            "minimum_detectable_effect": 0.15,  # 15% improvement
            "confidence_level": 0.95,  # 95% statistical confidence
            "p_value_threshold": 0.05,
        },
        "tracking_instructions": [
            f"1. Post Variant A on Day 1-2 at peak time",
            f"2. Post Variant B on Day 3-4 at same peak time",
            f"3. Do not change caption, hashtags, or thumbnail",
            f"4. Record {dim_info['primary_metric']} after {days_needed} days",
            f"5. Input results into calculator to determine winner",
        ],
    }

    return test_plan


def generate_ab_variants(
    slot: list[dict[str, Any]],
    dimension: str = "hook",
    hook_variants: list[str] | None = None,
    cta_variants: list[str] | None = None,
) -> dict[str, Any]:
    """
    Generate 2 test variants (A and B) based on test dimension.

    Returns:
        Dict with variant_a and variant_b slot configurations
    """
    variant_a_slot = [s.copy() for s in slot]
    variant_b_slot = [s.copy() for s in slot]

    changes = []

    if dimension == "hook":
        # Test different hook text
        if hook_variants and len(hook_variants) >= 2:
            hook_a = hook_variants[0]
            hook_b = hook_variants[1]
        else:
            hook_a = "PAHA BESAR SUSAH CARI CELANA?"
            hook_b = "TUNGGU 3 DETIK! CELANA JUMBO VIRAL DI TIKTOK"

        variant_a_slot[0]["hook_text_override"] = hook_a
        variant_b_slot[0]["hook_text_override"] = hook_b

        changes = [
            f"Variant A Hook: '{hook_a}' (Curiosity gap)",
            f"Variant B Hook: '{hook_b}' (Social proof + stop scroll)",
        ]

    elif dimension == "cta":
        # Test different CTA text
        if cta_variants and len(cta_variants) >= 2:
            cta_a = cta_variants[0]
            cta_b = cta_variants[1]
        else:
            cta_a = "Cek keranjang kiri bawah!"
            cta_b = "🛒 BELI SEKARANG • DISKON 50% HARI INI SAJA!"

        cta_idx = len(slot) - 1
        variant_a_slot[cta_idx]["cta_text_override"] = cta_a
        variant_b_slot[cta_idx]["cta_text_override"] = cta_b

        changes = [
            f"Variant A CTA: '{cta_a}' (Standard/soft)",
            f"Variant B CTA: '{cta_b}' (Action-oriented + urgency)",
        ]

    elif dimension == "pacing":
        # Test fast vs medium pacing
        # Variant B has 25% faster cuts
        for s in variant_b_slot:
            dur = s["akhir"] - s["mulai"]
            new_dur = dur * 0.75  # 25% faster
            s["akhir"] = s["mulai"] + new_dur

        changes = [
            "Variant A: Standard pacing (3.0s avg cut)",
            "Variant B: Fast pacing (2.2s avg cut, 25% faster)",
        ]

    return {
        "dimension": dimension,
        "variant_a": {
            "name": f"variant_a_{dimension}",
            "slot": variant_a_slot,
        },
        "variant_b": {
            "name": f"variant_b_{dimension}",
            "slot": variant_b_slot,
        },
        "changes_summary": changes,
    }


def calculate_statistical_significance(
    variant_a_results: dict[str, Any],
    variant_b_results: dict[str, Any],
    metric: str = "conversion_rate",
) -> dict[str, Any]:
    """
    Calculate statistical significance between A and B test results.
    Uses two-proportion z-test.

    Args:
        variant_a_results: {"views": 1500, "conversions": 30}
        variant_b_results: {"views": 1500, "conversions": 48}
        metric: Metric name being evaluated

    Returns:
        Statistical analysis with winner declaration
    """
    n_a = variant_a_results.get("views", 0)
    x_a = variant_a_results.get("conversions", 0)

    n_b = variant_b_results.get("views", 0)
    x_b = variant_b_results.get("conversions", 0)

    if n_a == 0 or n_b == 0:
        return {"error": "Insufficient sample size (0 views)"}

    # Proportions
    p_a = x_a / n_a
    p_b = x_b / n_b

    # Relative improvement
    rel_improvement = ((p_b - p_a) / p_a) if p_a > 0 else 0

    # Pooled proportion
    p_pooled = (x_a + x_b) / (n_a + n_b)

    # Standard error
    se = math.sqrt(p_pooled * (1 - p_pooled) * (1/n_a + 1/n_b))

    # Z-score
    if se > 0:
        z_score = (p_b - p_a) / se
    else:
        z_score = 0

    # Two-tailed p-value approximation
    # Using standard normal cumulative distribution
    p_value = 2 * (1 - _standard_normal_cdf(abs(z_score)))

    # Confidence level
    confidence = (1 - p_value) * 100

    # Significance check (p < 0.05 = 95% confidence)
    is_significant = p_value < 0.05

    # Winner declaration
    if is_significant:
        if p_b > p_a:
            winner = "Variant B"
            recommendation = f"Switch to Variant B! Confirmed {rel_improvement:.1%} improvement with {confidence:.1f}% confidence."
        else:
            winner = "Variant A"
            recommendation = f"Keep Variant A! Variant B was worse by {abs(rel_improvement):.1%}."
    else:
        winner = "Inconclusive (No clear winner)"
        if abs(rel_improvement) > 0.1:
            recommendation = f"Result shows {rel_improvement:+.1%} difference but need more data to confirm (currently {confidence:.1f}% confidence, need 95%). Continue testing."
        else:
            recommendation = "Both variants perform essentially the same. Use whichever is easier to produce."

    return {
        "metric": metric,
        "variant_a": {
            "views": n_a,
            "conversions": x_a,
            "rate": p_a,
        },
        "variant_b": {
            "views": n_b,
            "conversions": x_b,
            "rate": p_b,
        },
        "relative_improvement": rel_improvement,
        "z_score": round(z_score, 3),
        "p_value": round(p_value, 4),
        "confidence_level": round(confidence, 1),
        "is_significant": is_significant,
        "winner": winner,
        "recommendation": recommendation,
    }


def _standard_normal_cdf(x: float) -> float:
    """Approximation of standard normal cumulative distribution function."""
    return (1.0 + math.erf(x / math.sqrt(2.0))) / 2.0


def recommend_next_experiment(
    past_test_results: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Recommend what to test next based on past experiment results.

    Returns:
        Next recommended test dimension and hypothesis
    """
    tested_dimensions = set(t.get("dimension") for t in past_test_results)

    # Priority order of testing
    priority_order = ["hook", "cta", "pacing", "music", "demo_flow"]

    # Find next untested dimension
    next_dim = None
    for dim in priority_order:
        if dim not in tested_dimensions:
            next_dim = dim
            break

    if not next_dim:
        # All tested, re-test the one with highest potential
        next_dim = "hook"  # Hooks always have highest leverage
        reason = "All dimensions tested! Re-testing Hook offers highest potential ROI."
    else:
        reason = f"Testing {next_dim.upper()} is next in the optimization sequence."

    dim_info = TEST_DIMENSIONS[next_dim]

    return {
        "recommended_dimension": next_dim,
        "reason": reason,
        "expected_impact": "High (15-25% improvement)" if next_dim in ["hook", "cta"] else "Medium (10-15%)",
        "test_plan": build_ab_test_plan(next_dim),
    }


def generate_experiment_log(
    test_id: str,
    dimension: str,
    hypothesis: str,
    results: dict[str, Any],
) -> dict[str, Any]:
    """
    Document completed experiment for organizational learning.

    Returns:
        Experiment log entry
    """
    return {
        "test_id": test_id,
        "date_completed": datetime.now().isoformat(),
        "dimension": dimension,
        "hypothesis": hypothesis,
        "winner": results.get("winner"),
        "improvement": results.get("relative_improvement"),
        "confidence": results.get("confidence_level"),
        "statistical_significance": results.get("is_significant"),
        "key_learning": results.get("recommendation"),
        "implemented": True if results.get("is_significant") and "Variant B" in str(results.get("winner")) else False,
    }


if __name__ == "__main__":
    print("=" * 60)
    print("A/B TESTING FRAMEWORK - TEST")
    print("=" * 60)

    # Test 1: Build test plan
    plan = build_ab_test_plan("hook", "fashion", estimated_views_daily=500)
    print(f"\nTest Plan: {plan['test_id']}")
    print(f"Dimension: {plan['dimension']} ({plan['description']})")
    print(f"Primary Metric: {plan['primary_metric']} (Benchmark: {plan['benchmark_rate']:.1%})")
    print(f"Sample Size: {plan['sample_size']['total_needed']:,} total ({plan['duration']['estimated_days']} days)")

    # Test 2: Calculate significance (significant win)
    print("\n" + "=" * 60)
    print("SCENARIO 1: Significant Winner")
    print("=" * 60)
    res_a = {"views": 1500, "conversions": 30}  # 2.0%
    res_b = {"views": 1500, "conversions": 48}  # 3.2% (+60%)

    stats = calculate_statistical_significance(res_a, res_b, "conversion_rate")
    print(f"Variant A: {stats['variant_a']['rate']:.2%} ({stats['variant_a']['conversions']}/{stats['variant_a']['views']})")
    print(f"Variant B: {stats['variant_b']['rate']:.2%} ({stats['variant_b']['conversions']}/{stats['variant_b']['views']})")
    print(f"Improvement: {stats['relative_improvement']:+.1%}")
    print(f"Confidence: {stats['confidence_level']:.1f}% (p = {stats['p_value']:.4f})")
    print(f"Winner: {stats['winner']}")
    print(f"Recommendation: {stats['recommendation']}")

    # Test 3: Calculate significance (inconclusive)
    print("\n" + "=" * 60)
    print("SCENARIO 2: Inconclusive Result")
    print("=" * 60)
    res_a2 = {"views": 500, "conversions": 10}  # 2.0%
    res_b2 = {"views": 500, "conversions": 12}  # 2.4% (+20%, but small sample)

    stats2 = calculate_statistical_significance(res_a2, res_b2, "conversion_rate")
    print(f"Variant A: {stats2['variant_a']['rate']:.2%}")
    print(f"Variant B: {stats2['variant_b']['rate']:.2%}")
    print(f"Improvement: {stats2['relative_improvement']:+.1%}")
    print(f"Confidence: {stats2['confidence_level']:.1f}%")
    print(f"Winner: {stats2['winner']}")
    print(f"Recommendation: {stats2['recommendation']}")
