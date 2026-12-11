"""Professional Enhancement Pipeline - Tier 1 + Tier 2 + Tier 3 Integration."""

import json
import os
from typing import Any

from .ab_testing import build_ab_test_plan, generate_ab_variants
from .audio_branding import (
    build_emotional_audio_map,
    calculate_audio_branding_score,
    generate_audio_signature,
    recommend_bgm_for_emotion_flow,
)
from .audience_targeting import build_demographic_profile, optimize_video_for_demographic
from .compliance_checker import check_video_compliance
from .creator_benchmark import CreatorBenchmark
from .cta_generator import (
    build_multi_stage_cta,
    generate_cta_variants,
    optimize_cta_timing,
)
from .demo_optimizer import build_demo_sequence, optimize_slot_assignments
from .hook_engine import generate_hook_variants, recommend_hook_timing, score_existing_hook
from .konfigurasi import FOLDER_UTAMA, Konfigurasi
from .log import ProgressCallback
from .platform_optimizer import generate_platform_variants, optimize_for_platform
from .psychological_triggers import (
    apply_psychological_triggers,
    calculate_trigger_effectiveness,
    generate_visual_trigger_sequence,
)
from .revenue_tracker import RevenueTracker
from .team_collab import TeamCollaborationManager
from .template_manager import TemplateManager
from .trend_integration import recommend_trending_integration


def enhance_pipeline_with_professional_features(
    slot: list[dict[str, Any]],
    units: list[dict[str, Any]],
    pemahaman: dict[str, Any],
    pilihan: list[dict[str, Any]],
    info_proyek: Any,
    cfg: Konfigurasi,
    durasi_audio: float,
    progress: ProgressCallback | None = None,
) -> dict[str, Any]:
    """
    Enhanced pipeline dengan professional features:
    TIER 1:
    - Hook psychology optimization
    - Demo sequence optimization
    - Dynamic CTA generation
    - Platform-specific optimization
    TIER 2:
    - Audio branding & emotional pacing
    - Trend integration
    - Psychological triggers
    - Audience targeting
    - A/B testing framework

    Returns:
        Dict dengan enhanced recommendations & optimized choices
    """

    def lapor(msg: str) -> None:
        if progress:
            progress(msg)

    lapor("🎯 Tahap Professional Enhancement - Tier 1 & Tier 2")

    # ========== TIER 1 ==========
    # ========== 1. HOOK OPTIMIZATION ==========
    lapor("1/8 Mengoptimasi hook psychology...")

    # Extract narasi text untuk hook analysis
    narasi_teks = " ".join(s.get("teks", "") for s in slot[:3])  # First 3 slots
    full_narasi = " ".join(s.get("teks", "") for s in slot)

    hook_variants = generate_hook_variants(
        narasi_text=narasi_teks,
        kategori_produk=info_proyek.kategori_produk or info_proyek.preset,
        platform="tiktok",
        jumlah=5,
    )

    # Score existing hook jika ada
    existing_hook = slot[0].get("teks", "") if slot else ""
    existing_hook_score = score_existing_hook(existing_hook) if existing_hook else None

    # Recommend hook timing
    hook_timing_rec = None
    if hook_variants:
        best_hook = hook_variants[0]
        hook_timing_rec = recommend_hook_timing(
            best_hook,
            platform="tiktok",
            kategori=info_proyek.kategori_produk,
        )

    lapor(f"   ✓ Generated {len(hook_variants)} hook variants")
    if existing_hook_score:
        lapor(f"   ✓ Existing hook score: {existing_hook_score['overall']:.0%}")
    if hook_variants:
        lapor(f"   ✓ Top hook: {hook_variants[0]['text'][:50]}...")

    # ========== 2. DEMO SEQUENCE OPTIMIZATION ==========
    lapor("2/8 Mengoptimasi demo sequence...")

    demo_sequence = build_demo_sequence(
        slot=slot,
        units=units,
        pemahaman=pemahaman,
        kategori_produk=info_proyek.kategori_produk or info_proyek.preset,
    )

    # Optimize slot assignments berdasarkan demo sequence
    optimized_pilihan = optimize_slot_assignments(
        sequence_plan=demo_sequence["sequence_plan"],
        pilihan_awal=pilihan,
    )

    lapor(f"   ✓ Demo sequence quality: {demo_sequence['overall_quality_score']:.0%}")
    lapor(f"   ✓ Target benefit/feature/proof ratio: "
          f"{demo_sequence['target_ratio']['benefit']:.0%} / "
          f"{demo_sequence['target_ratio']['feature']:.0%} / "
          f"{demo_sequence['target_ratio']['social_proof']:.0%}")

    if demo_sequence["optimization_suggestions"]:
        for sugg in demo_sequence["optimization_suggestions"]:
            lapor(f"   ⚠️  {sugg}")

    # ========== 3. DYNAMIC CTA GENERATION ==========
    lapor("3/8 Menghasilkan CTA yang conversion-optimized...")

    cta_variants = generate_cta_variants(
        narasi_text=full_narasi,
        kategori_produk=info_proyek.kategori_produk,
        platform="tiktok",
        harga_range=None,
        stock_info=None,
        jumlah=5,
    )

    # Build multi-stage CTA strategy
    multi_stage_cta = build_multi_stage_cta(
        narasi_text=full_narasi,
        durasi_total=durasi_audio,
        kategori_produk=info_proyek.kategori_produk,
        platform="tiktok",
    )

    # Optimize CTA timing berdasarkan durasi video
    peran_alur = [s.get("peran_alur", "") for s in slot]
    cta_timing_rec = optimize_cta_timing(
        durasi_video=durasi_audio,
        peran_alur_slots=peran_alur,
        platform="tiktok",
    )

    lapor(f"   ✓ Generated {len(cta_variants)} CTA variants")
    if cta_variants:
        lapor(f"   ✓ Top CTA: {cta_variants[0]['text'][:50]}...")
        lapor(f"   ✓ Top CTA conversion score: {cta_variants[0]['conversion_score']:.0%}")
    lapor(f"   ✓ CTA strategy: {cta_timing_rec['strategy']}")

    # ========== 4. PLATFORM OPTIMIZATION ==========
    lapor("4/8 Mengoptimasi untuk platform algorithm...")

    platform_optimizations = {}
    for platform in ["tiktok", "reels", "shorts"]:
        plat_opt = optimize_for_platform(
            slot=slot,
            platform=platform,
            kategori_produk=info_proyek.kategori_produk,
        )
        platform_optimizations[platform] = plat_opt

        fit_score = plat_opt["platform_fit_score"]
        lapor(f"   • {platform.upper()}: {fit_score:.0%} fit score")

        if plat_opt["optimizations"]:
            for opt in plat_opt["optimizations"]:
                if opt.get("priority") == "critical":
                    lapor(f"     ⚠️  CRITICAL: {opt['action']}")

    # ========== TIER 2 ==========
    # ========== 5. AUDIO BRANDING & EMOTIONAL PACING ==========
    lapor("5/8 Audio branding & emotional pacing...")

    audio_map = build_emotional_audio_map(
        slot=slot,
        kategori_produk=info_proyek.kategori_produk,
    )

    # Generate audio signature
    audio_signature = generate_audio_signature(
        brand_name=info_proyek.nama_produk,
        style="modern",
    )

    # Recommend BGM for emotional flow
    bgm_recommendation = recommend_bgm_for_emotion_flow(
        audio_map=audio_map["audio_map"],
        kategori_produk=info_proyek.kategori_produk,
    )

    # Audio branding score
    audio_branding_score = calculate_audio_branding_score(
        audio_map,
        has_signature=True,
    )

    lapor(f"   ✓ Emotional audio map: {len(audio_map['audio_map'])} segments")
    lapor(f"   ✓ Audio branding score: {audio_branding_score['overall_score']:.0%}")
    lapor(f"   ✓ BGM recommendation: {bgm_recommendation['arc_type']}")

    # ========== 6. TREND INTEGRATION ==========
    lapor("6/8 Trend integration...")

    trend_recommendations = recommend_trending_integration(
        info_proyek=info_proyek,
        platform="tiktok",
    )

    lapor(f"   ✓ Trending sounds: {len(trend_recommendations['trending_sounds'])}")
    lapor(f"   ✓ Trending formats: {len(trend_recommendations['trending_formats'])}")
    lapor(f"   ✓ Trending hashtags: {len(trend_recommendations['trending_hashtags'])}")

    if trend_recommendations["urgency_alerts"]:
        for alert in trend_recommendations["urgency_alerts"]:
            lapor(f"   ⚠️  {alert['message']}")

    # ========== 7. PSYCHOLOGICAL TRIGGERS ==========
    lapor("7/8 Psychological triggers...")

    triggers = apply_psychological_triggers(
        narasi_text=full_narasi,
        platform="tiktok",
        duration=durasi_audio,
    )

    visual_triggers = generate_visual_trigger_sequence(
        narasi_text=full_narasi,
        duration=durasi_audio,
        platform="tiktok",
    )

    trigger_effectiveness = calculate_trigger_effectiveness(
        visual_triggers,
        platform="tiktok",
    )

    lapor(f"   ✓ Detected triggers: {triggers['triggers_count']}")
    lapor(f"   ✓ Visual triggers: {len(visual_triggers)}")
    lapor(f"   ✓ Trigger effectiveness: {trigger_effectiveness['overall_score']:.0%}")

    # ========== 8. AUDIENCE TARGETING ==========
    lapor("8/8 Audience targeting...")

    demographic_profile = build_demographic_profile(
        target_age=25,
        target_income="middle_income",
        target_pain_point="result_driven",
    )

    demographic_optimization = optimize_video_for_demographic(
        slot=slot,
        demographic_profile=demographic_profile,
    )

    lapor(f"   ✓ Target demographic: {demographic_profile['age_demographic']['label']}")
    lapor(f"   ✓ Pacing recommendation: {demographic_optimization['pacing']['recommendation']}")
    lapor(f"   ✓ Primary triggers: {', '.join(demographic_profile['age_demographic']['psychological_triggers'])}")

    # ========== A/B TESTING PLAN ==========
    ab_test_plan = build_ab_test_plan(
        dimension="hook",
        product_category=info_proyek.kategori_produk,
        estimated_views_daily=500,
    )

    # ========== BUILD COMPREHENSIVE ENHANCEMENT REPORT ==========
    enhancement_report = {
        # Tier 1
        "hook_optimization": {
            "variants": [
                {
                    "text": v["text"],
                    "type": v["type"],
                    "score": v["score"],
                    "duration_recommend": v["duration_recommend"],
                    "reasoning": v["reasoning"],
                }
                for v in hook_variants
            ],
            "existing_hook_score": existing_hook_score,
            "recommended_timing": hook_timing_rec,
        },
        "demo_sequence": {
            "sequence_plan": [
                {
                    "slot_idx": s["slot_idx"],
                    "stage": s["stage"],
                    "goal": s["stage_goal"],
                    "recommended_units": s["recommended_units"][:1] if s["recommended_units"] else [],
                }
                for s in demo_sequence["sequence_plan"]
            ],
            "quality_score": demo_sequence["overall_quality_score"],
            "target_ratio": demo_sequence["target_ratio"],
            "actual_ratio": demo_sequence["actual_ratio"],
            "optimization_suggestions": demo_sequence["optimization_suggestions"],
        },
        "cta_optimization": {
            "variants": [
                {
                    "text": v["text"],
                    "type": v["type"],
                    "urgency_level": v["urgency_level"],
                    "conversion_score": v["conversion_score"],
                    "timing": v["timing"],
                    "reasoning": v["reasoning"],
                }
                for v in cta_variants
            ],
            "multi_stage_strategy": multi_stage_cta,
            "timing_recommendation": cta_timing_rec,
        },
        "platform_optimization": platform_optimizations,
        # Tier 2
        "audio_branding": {
            "emotional_map": audio_map["audio_map"],
            "signature": audio_signature,
            "bgm_recommendation": bgm_recommendation,
            "branding_score": audio_branding_score,
        },
        "trend_integration": trend_recommendations,
        "psychological_triggers": {
            "detected": triggers["detected_triggers"],
            "visual_sequence": visual_triggers,
            "effectiveness": trigger_effectiveness,
        },
        "audience_targeting": {
            "profile": demographic_profile,
            "optimization": demographic_optimization,
        },
        "ab_testing": {
            "plan": ab_test_plan,
        },
        "optimized_pilihan": optimized_pilihan,
    }

    return enhancement_report


def apply_enhancements_to_rencana(
    rencana: dict[str, Any],
    enhancement_report: dict[str, Any],
    cfg: Konfigurasi,
) -> dict[str, Any]:
    """
    Apply professional enhancements ke rencana.json.
    """
    enhanced_rencana = rencana.copy()

    # Add enhancement metadata
    if "enhancement" not in enhanced_rencana:
        enhanced_rencana["enhancement"] = {}

    # Store top recommendations
    enhancement = enhanced_rencana["enhancement"]

    # Best hook recommendation
    if enhancement_report["hook_optimization"]["variants"]:
        best_hook = enhancement_report["hook_optimization"]["variants"][0]
        enhancement["recommended_hook"] = {
            "text": best_hook["text"],
            "type": best_hook["type"],
            "score": best_hook["score"],
            "duration": best_hook["duration_recommend"],
        }

    # Best CTA recommendation
    if enhancement_report["cta_optimization"]["variants"]:
        best_cta = enhancement_report["cta_optimization"]["variants"][0]
        enhancement["recommended_cta"] = {
            "text": best_cta["text"],
            "type": best_cta["type"],
            "urgency": best_cta["urgency_level"],
            "score": best_cta["conversion_score"],
            "timing": best_cta["timing"],
        }

    # Multi-stage CTA strategy
    enhancement["multi_stage_cta"] = enhancement_report["cta_optimization"]["multi_stage_strategy"]

    # Platform fit scores
    enhancement["platform_fit"] = {
        platform: opt["platform_fit_score"]
        for platform, opt in enhancement_report["platform_optimization"].items()
    }

    # Demo sequence quality
    demo_data = enhancement_report["demo_sequence"]
    enhancement["demo_quality"] = {
        "quality_score": demo_data["quality_score"],
        "target_ratio": demo_data["target_ratio"],
        "actual_ratio": demo_data["actual_ratio"],
    }

    # Tier 2 enhancements
    enhancement["audio_branding"] = enhancement_report.get("audio_branding", {})
    enhancement["trend_integration"] = enhancement_report.get("trend_integration", {})
    enhancement["psychological_triggers"] = enhancement_report.get("psychological_triggers", {})
    enhancement["audience_targeting"] = enhancement_report.get("audience_targeting", {})
    enhancement["ab_testing"] = enhancement_report.get("ab_testing", {})

    # Update slot dengan optimization suggestions
    if "slot" in enhanced_rencana:
        for idx, slot_data in enumerate(enhanced_rencana["slot"]):
            if idx < len(enhancement_report["optimized_pilihan"]):
                opt_data = enhancement_report["optimized_pilihan"][idx]
                if "demo_stage" in opt_data:
                    slot_data["demo_stage"] = opt_data["demo_stage"]

    return enhanced_rencana


def generate_enhancement_report_html(
    enhancement_report: dict[str, Any],
    output_path: str,
) -> str:
    """Generate HTML report dari enhancement recommendations."""
    html = """
    <!DOCTYPE html>
    <html lang="id">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Professional Enhancement Report</title>
        <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f5f7fa; color: #333; }
            .container { max-width: 1200px; margin: 0 auto; padding: 20px; }
            .header { background: #2c3e50; color: white; padding: 30px; border-radius: 8px; margin-bottom: 30px; }
            .section { background: white; padding: 25px; border-radius: 8px; margin-bottom: 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
            .section-title { font-size: 20px; font-weight: 700; color: #2c3e50; margin-bottom: 15px; border-bottom: 3px solid #3498db; padding-bottom: 10px; }
            .variant-card { background: #ecf0f1; padding: 15px; border-radius: 6px; margin: 10px 0; border-left: 4px solid #3498db; }
            .variant-title { font-weight: 600; color: #2c3e50; }
            .variant-meta { font-size: 12px; color: #7f8c8d; margin-top: 5px; }
            .score { display: inline-block; background: #2ecc71; color: white; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: 600; margin: 5px 0; }
            .score.medium { background: #f39c12; }
            .score.low { background: #e74c3c; }
            .platform-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-top: 15px; }
            .platform-card { background: #ecf0f1; padding: 15px; border-radius: 6px; text-align: center; }
            .platform-name { font-weight: 600; margin-bottom: 10px; }
            .platform-score { font-size: 32px; font-weight: 700; color: #3498db; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th, td { padding: 10px; text-align: left; border-bottom: 1px solid #ecf0f1; }
            th { background: #f5f7fa; font-weight: 600; color: #2c3e50; }
            .recommendation { background: #d5f4e6; padding: 12px; border-radius: 6px; margin: 10px 0; border-left: 4px solid #27ae60; }
            .tier-badge { display: inline-block; background: #9b59b6; color: white; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 600; margin-left: 10px; }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>🎬 Professional Enhancement Report</h1>
                <p>AI-powered recommendations untuk maximize conversion & engagement</p>
            </div>
    """

    # ========== TIER 1 SECTIONS ==========
    # Hook Optimization Section
    html += """
            <div class="section">
                <div class="section-title">🎯 Hook Psychology Optimization <span class="tier-badge">TIER 1</span></div>
    """

    for i, hook in enumerate(enhancement_report.get("hook_optimization", {}).get("variants", [])[:3], 1):
        score_class = "score"
        if hook["score"] >= 0.8:
            score_class = "score"
        elif hook["score"] >= 0.6:
            score_class = "score medium"
        else:
            score_class = "score low"

        html += f"""
                <div class="variant-card">
                    <div class="variant-title">Hook #{i}: {hook['type'].replace('_', ' ').title()}</div>
                    <div>"{hook['text']}"</div>
                    <div class="variant-meta">
                        <span class="{score_class}">{hook['score']:.0%} Psychology Score</span><br>
                        Duration: {hook['duration_recommend']:.1f}s | {hook['reasoning']}
                    </div>
                </div>
        """

    html += "</div>"

    # Demo Sequence Section
    html += """
            <div class="section">
                <div class="section-title">🎬 Demo Sequence Quality <span class="tier-badge">TIER 1</span></div>
    """

    demo = enhancement_report.get("demo_sequence", {})
    html += f"""
                <div class="recommendation">
                    <strong>Quality Score: {demo.get('quality_score', 0):.0%}</strong><br>
                    Benefit/Feature/Proof Ratio: {demo.get('target_ratio', {}).get('benefit', 0):.0%} / {demo.get('target_ratio', {}).get('feature', 0):.0%} / {demo.get('target_ratio', {}).get('social_proof', 0):.0%}
                </div>
    """

    if demo.get("optimization_suggestions"):
        html += "<h4>Suggestions:</h4><ul>"
        for sugg in demo["optimization_suggestions"]:
            html += f"<li>{sugg}</li>"
        html += "</ul>"

    html += "</div>"

    # CTA Optimization Section
    html += """
            <div class="section">
                <div class="section-title">📱 CTA Optimization <span class="tier-badge">TIER 1</span></div>
    """

    for i, cta in enumerate(enhancement_report.get("cta_optimization", {}).get("variants", [])[:3], 1):
        score_class = "score"
        if cta["conversion_score"] >= 0.85:
            score_class = "score"
        elif cta["conversion_score"] >= 0.7:
            score_class = "score medium"
        else:
            score_class = "score low"

        html += f"""
                <div class="variant-card">
                    <div class="variant-title">CTA #{i}: {cta['type'].replace('_', ' ').title()}</div>
                    <div>"{cta['text']}"</div>
                    <div class="variant-meta">
                        <span class="{score_class}">{cta['conversion_score']:.0%} Conversion Potential</span><br>
                        Urgency: {cta['urgency_level']} | Timing: {cta['timing']} | {cta['reasoning']}
                    </div>
                </div>
        """

    html += "</div>"

    # Platform Optimization Section
    html += """
            <div class="section">
                <div class="section-title">🎞️ Platform Fit Analysis <span class="tier-badge">TIER 1</span></div>
                <div class="platform-grid">
    """

    for platform, opt in enhancement_report.get("platform_optimization", {}).items():
        fit_score = opt.get("platform_fit_score", 0)
        html += f"""
                    <div class="platform-card">
                        <div class="platform-name">{platform.upper()}</div>
                        <div class="platform-score">{fit_score:.0%}</div>
                        <div style="font-size: 12px; color: #7f8c8d; margin-top: 10px;">
                            Optimal: {opt.get('current_stats', {}).get('total_duration', 0):.1f}s duration
                        </div>
                    </div>
        """

    html += """
                </div>
            </div>
    """

    # ========== TIER 2 SECTIONS ==========
    # Audio Branding Section
    audio = enhancement_report.get("audio_branding", {})
    if audio:
        html += """
            <div class="section">
                <div class="section-title">🎵 Audio Branding & Emotional Pacing <span class="tier-badge">TIER 2</span></div>
        """

        branding_score = audio.get("branding_score", {}).get("overall_score", 0)
        bgm_rec = audio.get("bgm_recommendation", {})

        html += f"""
                <div class="recommendation">
                    <strong>Audio Branding Score: {branding_score:.0%}</strong><br>
                    Emotional Arc: {bgm_rec.get('arc_type', 'N/A')}<br>
                    Dominant Emotion: {bgm_rec.get('dominant_emotion', 'N/A')}<br>
                    Tempo Range: {bgm_rec.get('tempo_range', 'N/A')}
                </div>
        """

        # Signature info
        sig = audio.get("signature", {})
        if sig:
            html += f"""
                <h4>Audio Signature:</h4>
                <ul>
                    <li>Opening: {', '.join(sig.get('opening', {}).get('sfx_sequence', []))}</li>
                    <li>Closing: {', '.join(sig.get('closing', {}).get('sfx_sequence', []))}</li>
                    <li>Style: {sig.get('style', 'N/A')}</li>
                </ul>
            """

        html += "</div>"

    # Trend Integration Section
    trends = enhancement_report.get("trend_integration", {})
    if trends:
        html += """
            <div class="section">
                <div class="section-title">📈 Trend Integration <span class="tier-badge">TIER 2</span></div>
        """

        sounds = trends.get("trending_sounds", [])
        formats = trends.get("trending_formats", [])
        hashtags = trends.get("trending_hashtags", [])

        html += f"""
                <div class="recommendation">
                    <strong>Trending Elements Available:</strong><br>
                    Sounds: {len(sounds)} | Formats: {len(formats)} | Hashtags: {len(hashtags)}
                </div>
        """

        if sounds:
            html += "<h4>Top Trending Sounds:</h4><ul>"
            for s in sounds[:3]:
                html += f"<li>{s.get('name', 'Unknown')} - Score: {s.get('trend_score', 0):.0%} - {s.get('days_until_expires', '?')} days left</li>"
            html += "</ul>"

        if trends.get("urgency_alerts"):
            html += "<h4 style='color: #e74c3c;'>⚠️ Urgency Alerts:</h4><ul>"
            for alert in trends["urgency_alerts"]:
                html += f"<li style='color: #e74c3c;'>{alert['message']}</li>"
            html += "</ul>"

        html += "</div>"

    # Psychological Triggers Section
    psych = enhancement_report.get("psychological_triggers", {})
    if psych:
        html += """
            <div class="section">
                <div class="section-title">🧠 Psychological Triggers <span class="tier-badge">TIER 2</span></div>
        """

        effectiveness = psych.get("effectiveness", {})
        visual_seq = psych.get("visual_sequence", [])

        html += f"""
                <div class="recommendation">
                    <strong>Trigger Effectiveness: {effectiveness.get('overall_score', 0):.0%}</strong><br>
                    Visual Triggers Generated: {len(visual_seq)}<br>
                    Coverage: {effectiveness.get('breakdown', {}).get('coverage', 0):.0%}
                </div>
        """

        if effectiveness.get("recommendations"):
            html += "<h4>Recommendations:</h4><ul>"
            for rec in effectiveness["recommendations"]:
                html += f"<li>{rec}</li>"
            html += "</ul>"

        if visual_seq:
            html += "<h4>Visual Trigger Sequence:</h4><ul>"
            for v in visual_seq[:5]:
                html += f"<li>@{v.get('timing', 0):.1f}s: {v.get('type', 'generic')} ({v.get('intensity', 'medium')}) - {v.get('text', '')[:50]}</li>"
            html += "</ul>"

        html += "</div>"

    # Audience Targeting Section
    aud = enhancement_report.get("audience_targeting", {})
    if aud:
        html += """
            <div class="section">
                <div class="section-title">👥 Audience Targeting <span class="tier-badge">TIER 2</span></div>
        """

        profile = aud.get("profile", {})
        optimization = aud.get("optimization", {})

        age_demo = profile.get("age_demographic", {})

        html += f"""
                <div class="recommendation">
                    <strong>Target: {age_demo.get('label', 'Unknown')}</strong><br>
                    Pacing: {optimization.get('pacing', {}).get('recommendation', 'N/A')}<br>
                    Triggers: {', '.join(age_demo.get('psychological_triggers', []))}<br>
                    CTA Style: {age_demo.get('cta_style', 'N/A')}
                </div>
        """

        html += "</div>"

    # A/B Testing Section
    ab = enhancement_report.get("ab_testing", {})
    if ab:
        html += """
            <div class="section">
                <div class="section-title">🧪 A/B Testing Plan <span class="tier-badge">TIER 2</span></div>
        """

        plan = ab.get("plan", {})

        html += f"""
                <div class="recommendation">
                    <strong>Next Test: {plan.get('dimension', 'hook').upper()}</strong><br>
                    Primary Metric: {plan.get('primary_metric', 'N/A')} (Benchmark: {plan.get('benchmark_rate', 0):.1%})<br>
                    Sample Needed: {plan.get('sample_size', {}).get('total_needed', 0):,} total<br>
                    Estimated Duration: {plan.get('duration', {}).get('estimated_days', 0)} days
                </div>
        """

        html += "</div>"

    html += """
        </div>
    </body>
    </html>
    """

    # Write to file
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        f.write(html)

    return output_path