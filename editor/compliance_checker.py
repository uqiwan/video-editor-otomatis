"""Compliance Checker - FTC, Platform Policy, Health Claims, Disclosure validation."""

import re
from typing import Any

# FTC/Indonesian consumer protection compliance rules
COMPLIANCE_RULES = {
    # Disclosure requirements
    "disclosure": {
        "required_keywords": [
            "sponsor", "sponsored", "iklan", "ad", "promosi",
            "affiliate", "affiliation", "paid partnership",
            "komisi", "komisi afiliasi", "referral"
        ],
        "acceptable_formats": [
            "AD", "Sponsored", "Paid Partnership", "Iklan",
            "Affiliate link", "Link afiliasi", "#ad", "#sponsored",
            "#iklan", "#affiliate", "komisi dari link ini"
        ],
        "placement_rules": {
            "caption": "Must be in first 3 lines of caption",
            "video_text": "Must appear within first 5 seconds",
            "hashtag": "Must include #ad or #sponsored or #iklan",
        },
        "severity": "critical",
    },

    # Health/medical claims (high risk)
    "health_claims": {
        "prohibited_terms": [
            "mengobati", "menyembuhkan", "obat", "terapi",
            "klinis terbukti", "dokter merekomendasikan",
            "fda approved", "bom approved", "mujarob",
            "ampuh 100%", "jaminan sembuh", "tanpa efek samping",
            "anti kanker", "menurunkan kolesterol", "menormalkan gula darah",
            "mengurangi tumor", "mencegah diabetes", "obat herbal",
        ],
        "restricted_terms": [
            "sehat", "wellness", "nutrisi", "vitamin",
            "suplemen", "herbal", "alami", "organik",
            "detox", "bersihkan", "memperbaiki",
        ],
        "required_disclaimer": "Produk ini bukan obat dan tidak bertujuan untuk mendiagnosis, mengobati, menyembuhkan, atau mencegah penyakit apapun. Konsultasikan dengan dokter sebelum konsumsi.",
        "severity": "critical",
    },

    # Financial/income claims
    "financial_claims": {
        "prohibited_terms": [
            "jaminan untung", "profit pasti", "uang cepat",
            "kaya dalam", "passive income", "auto profit",
            "sistem auto", "bot trading", "signal profit",
        ],
        "restricted_terms": [
            "penghasilan tambahan", "side income", "bisnis online",
            "modal kecil", "untung besar", "ROI tinggi",
        ],
        "required_disclaimer": "Hasil bervariasi per individu. Tidak ada jaminan hasil finansial. Investasi mengandung risiko.",
        "severity": "high",
    },

    # Weight loss / body transformation
    "body_claims": {
        "prohibited_terms": [
            "kurus 10kg seminggu", "perut datar 3 hari",
            "bakar lemak instan", "tanpa olahraga",
            "makan bebas tetap kurus", "pil kurus aman",
            "obat pelangsing", "fat burner aman",
        ],
        "restricted_terms": [
            "diet sehat", "program penurunan berat badan",
            "olahraga", "kalori deficit", "metabolisme",
        ],
        "required_disclaimer": "Hasil bervariasi per individu. Program diet/olahraga harus dikonsultasikan dengan ahli gizi/dokter.",
        "severity": "high",
    },

    # Exaggerated/false claims
    "exaggerated_claims": {
        "prohibited_patterns": [
            r"\d+x\s*(lebih|kali)\s*(cepat|efektif|kuat|ampuh)",
            r"nomor\s*1\s*(di\s*indonesia|terbaik)",
            r"terbaik\s*se-\w+",
            r"paling\s*(ampuh|efektif|cepat|laris)",
            r"jutaan\s*orang\s*(sudah|telah|menggunakan)",
            r"rating\s*5\.\d\s*dari\s*ribuan",
        ],
        "restricted_terms": [
            "terbaik", "paling", "nomor 1", "juara",
            "bestseller", "terlaris", "viral",
        ],
        "severity": "medium",
    },

    # Copyright/IP
    "copyright": {
        "checks": [
            "background_music_licensed",
            "footage_licensed_or_original",
            "images_licensed_or_original",
            "brand_logos_permission",
        ],
        "severity": "high",
    },

    # Platform-specific (TikTok/IG/YouTube)
    "platform_policy": {
        "tiktok": {
            "prohibited": [
                "clickbait_title", "misleading_thumbnail",
                "artificial_engagement", "spam_hashtags",
                "underage_in_content", "dangerous_challenges",
            ],
            "restricted": [
                "before_after_medical", "guaranteed_results",
                "get_rich_quick", "weight_loss_pills",
            ],
            "required": [
                "community_guidelines_compliance",
                "age_appropriate_content",
            ],
        },
        "instagram_reels": {
            "prohibited": [
                "buy_followers", "engagement_pods",
                "misleading_cta", "hidden_affiliate",
            ],
            "required": [
                "paid_partnership_tag_if_applicable",
                "community_guidelines",
            ],
        },
    },
}


def scan_text_for_violations(
    text: str,
    category: str | None = None,
) -> dict[str, Any]:
    """
    Scan text untuk compliance violations.

    Returns:
        Dict dengan violations, warnings, required_disclaimers
    """
    text_lower = text.lower()
    violations = []
    warnings = []
    required_disclaimers = []

    # 1. Check disclosure
    disclosure_rule = COMPLIANCE_RULES["disclosure"]
    has_disclosure = any(
        kw in text_lower
        for kw in disclosure_rule["acceptable_formats"]
    )
    if not has_disclosure:
        violations.append({
            "rule": "disclosure",
            "type": "missing_disclosure",
            "severity": "critical",
            "message": "Missing affiliate/sponsored disclosure. Must include: AD, Sponsored, #ad, #iklan, or similar.",
            "fix": "Add disclosure in caption (first 3 lines) and/or video text (first 5 seconds).",
        })
    else:
        # Check placement if we have more context
        pass

    # 2. Check health claims
    health_rule = COMPLIANCE_RULES["health_claims"]
    for term in health_rule["prohibited_terms"]:
        if term in text_lower:
            violations.append({
                "rule": "health_claims",
                "type": "prohibited_health_claim",
                "severity": "critical",
                "message": f"Prohibited health claim detected: '{term}'",
                "fix": f"Remove or rephrase. Required disclaimer: {health_rule['required_disclaimer']}",
            })
            required_disclaimers.append(health_rule["required_disclaimer"])

    for term in health_rule["restricted_terms"]:
        if term in text_lower:
            warnings.append({
                "rule": "health_claims",
                "type": "restricted_health_term",
                "severity": "warning",
                "message": f"Restricted health term: '{term}' - ensure proper disclaimer",
                "fix": f"Add disclaimer: {health_rule['required_disclaimer']}",
            })
            required_disclaimers.append(health_rule["required_disclaimer"])

    # 3. Check financial claims
    fin_rule = COMPLIANCE_RULES["financial_claims"]
    for term in fin_rule["prohibited_terms"]:
        if term in text_lower:
            violations.append({
                "rule": "financial_claims",
                "type": "prohibited_financial_claim",
                "severity": "high",
                "message": f"Prohibited financial claim: '{term}'",
                "fix": f"Remove guarantee language. Add disclaimer: {fin_rule['required_disclaimer']}",
            })
            required_disclaimers.append(fin_rule["required_disclaimer"])

    # 4. Check body/weight claims
    body_rule = COMPLIANCE_RULES["body_claims"]
    for term in body_rule["prohibited_terms"]:
        if term in text_lower:
            violations.append({
                "rule": "body_claims",
                "type": "prohibited_body_claim",
                "severity": "high",
                "message": f"Prohibited weight loss claim: '{term}'",
                "fix": f"Remove unrealistic claims. Add disclaimer: {body_rule['required_disclaimer']}",
            })
            required_disclaimers.append(body_rule["required_disclaimer"])

    # 5. Check exaggerated claims (regex patterns)
    exaggeration_rule = COMPLIANCE_RULES["exaggerated_claims"]
    for pattern in exaggeration_rule["prohibited_patterns"]:
        if re.search(pattern, text_lower):
            violations.append({
                "rule": "exaggerated_claims",
                "type": "exaggerated_claim",
                "severity": "medium",
                "message": f"Potentially exaggerated claim detected (pattern: {pattern})",
                "fix": "Tone down superlatives. Use 'one of the best' instead of 'the best'.",
            })

    for term in exaggeration_rule["restricted_terms"]:
        if term in text_lower:
            warnings.append({
                "rule": "exaggerated_claims",
                "type": "superlative_usage",
                "severity": "low",
                "message": f"Superlative term used: '{term}' - verify substantiation",
                "fix": "Ensure you have evidence to back this claim.",
            })

    # 6. Category-specific checks
    if category:
        category = category.lower()
        if category in ["skincare", "health", "supplement"]:
            # Extra strict for health categories
            if not any(d in text_lower for d in ["konsultasikan dengan dokter", "bukan obat", "disclaimer"]):
                warnings.append({
                    "rule": "category_specific",
                    "type": "health_category_missing_disclaimer",
                    "severity": "high",
                    "message": f"Category '{category}' requires health disclaimer",
                    "fix": "Add: 'Produk ini bukan obat. Konsultasikan dengan dokter sebelum penggunaan.'",
                })
                required_disclaimers.append("Produk ini bukan obat dan tidak bertujuan untuk mendiagnosis, mengobati, menyembuhkan, atau mencegah penyakit apapun. Konsultasikan dengan dokter sebelum konsumsi.")

    # Deduplicate disclaimers
    required_disclaimers = list(set(required_disclaimers))

    return {
        "violations": violations,
        "warnings": warnings,
        "required_disclaimers": required_disclaimers,
        "passed": len(violations) == 0,
        "compliance_score": _calculate_compliance_score(violations, warnings),
    }


def _calculate_compliance_score(violations: list, warnings: list) -> float:
    """Calculate compliance score 0-100."""
    score = 100.0

    for v in violations:
        if v["severity"] == "critical":
            score -= 25
        elif v["severity"] == "high":
            score -= 15
        elif v["severity"] == "medium":
            score -= 8
        else:
            score -= 3

    for w in warnings:
        if w["severity"] == "high":
            score -= 5
        elif w["severity"] == "medium":
            score -= 3
        else:
            score -= 1

    return max(0, min(100, score))


def check_video_compliance(
    narration_text: str,
    caption_text: str = "",
    hook_text: str = "",
    cta_text: str = "",
    category: str | None = None,
    platform: str = "tiktok",
) -> dict[str, Any]:
    """
    Comprehensive compliance check untuk video.

    Returns:
        Full compliance report
    """
    all_text = " ".join([
        narration_text, caption_text, hook_text, cta_text
    ])

    # Scan all text
    result = scan_text_for_violations(all_text, category)

    # Platform-specific checks
    platform_rule = COMPLIANCE_RULES["platform_policy"].get(platform, {})
    platform_warnings = []

    # Check for common TikTok violations
    if platform == "tiktok":
        # Check for clickbait patterns
        clickbait_patterns = [
            r"kamu tidak akan percaya",
            r"shocking",
            r"unbelievable",
            r"omg",
            r"wait for it",
            r"endingnya bikin nangis",
        ]
        for pattern in clickbait_patterns:
            if re.search(pattern, all_text.lower()):
                platform_warnings.append({
                    "rule": "platform_policy",
                    "type": "potential_clickbait",
                    "severity": "low",
                    "message": f"Potential clickbait pattern: '{pattern}'",
                    "fix": "Ensure content delivers on promise. Avoid misleading hooks.",
                })

    # Combine results
    result["platform_warnings"] = platform_warnings
    result["warnings"].extend(platform_warnings)
    result["compliance_score"] = _calculate_compliance_score(
        result["violations"], result["warnings"]
    )
    result["passed"] = len(result["violations"]) == 0

    # Summary
    result["summary"] = {
        "critical_violations": len([v for v in result["violations"] if v["severity"] == "critical"]),
        "high_violations": len([v for v in result["violations"] if v["severity"] == "high"]),
        "medium_violations": len([v for v in result["violations"] if v["severity"] == "medium"]),
        "warnings_count": len(result["warnings"]),
        "disclaimers_needed": len(result["required_disclaimers"]),
    }

    return result


def generate_compliance_report_html(
    compliance_result: dict[str, Any],
    output_path: str,
) -> str:
    """Generate HTML compliance report."""

    violations = compliance_result.get("violations", [])
    warnings = compliance_result.get("warnings", [])
    disclaimers = compliance_result.get("required_disclaimers", [])
    score = compliance_result.get("compliance_score", 0)

    html = f"""
    <!DOCTYPE html>
    <html lang="id">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Compliance Check Report</title>
        <style>
            * {{ margin: 0; padding: 0; box-sizing: border-box; }}
            body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f5f7fa; color: #333; }}
            .container {{ max-width: 900px; margin: 0 auto; padding: 20px; }}
            .header {{
                background: {'linear-gradient(135deg, #27ae60, #2ecc71)' if score >= 80 else 'linear-gradient(135deg, #f39c12, #e67e22)' if score >= 50 else 'linear-gradient(135deg, #e74c3c, #c0392b)'};
                color: white; padding: 30px; border-radius: 12px; margin-bottom: 30px; text-align: center;
            }}
            .score-circle {{
                width: 120px; height: 120px; border-radius: 50%;
                background: white; color: {'#27ae60' if score >= 80 else '#f39c12' if score >= 50 else '#e74c3c'};
                display: flex; align-items: center; justify-content: center;
                font-size: 36px; font-weight: 700; margin: 0 auto 15px;
                box-shadow: 0 4px 20px rgba(0,0,0,0.2);
            }}
            .section {{ background: white; padding: 25px; border-radius: 12px; margin-bottom: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }}
            .section-title {{ font-size: 18px; font-weight: 700; color: #2c3e50; margin-bottom: 15px; display: flex; align-items: center; gap: 10px; }}
            .violation-card {{
                background: #fef5e7; border-left: 4px solid #f39c12; padding: 15px; border-radius: 8px; margin: 10px 0;
            }}
            .violation-card.critical {{ background: #fadbd8; border-left-color: #e74c3c; }}
            .violation-card.high {{ background: #fef5e7; border-left-color: #f39c12; }}
            .violation-header {{ display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }}
            .violation-type {{ font-weight: 600; color: #2c3e50; }}
            .severity-badge {{ padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 600; }}
            .severity-critical {{ background: #e74c3c; color: white; }}
            .severity-high {{ background: #f39c12; color: white; }}
            .severity-medium {{ background: #f39c12; color: white; }}
            .severity-low {{ background: #3498db; color: white; }}
            .severity-warning {{ background: #95a5a6; color: white; }}
            .violation-message {{ color: #555; margin: 8px 0; }}
            .violation-fix {{ background: #d5f4e6; padding: 10px; border-radius: 6px; color: #27ae60; font-size: 13px; }}
            .disclaimer-box {{ background: #e8f6ff; border: 1px solid #3498db; border-radius: 8px; padding: 15px; margin: 10px 0; }}
            .disclaimer-text {{ font-family: monospace; white-space: pre-wrap; font-size: 13px; }}
            .summary-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin-bottom: 20px; }}
            .summary-card {{ background: white; padding: 20px; border-radius: 10px; text-align: center; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }}
            .summary-value {{ font-size: 28px; font-weight: 700; }}
            .summary-value.critical {{ color: #e74c3c; }}
            .summary-value.high {{ color: #f39c12; }}
            .summary-value.medium {{ color: #3498db; }}
            .summary-value.low {{ color: #95a5a6; }}
            .summary-label {{ font-size: 12px; color: #7f8c8d; text-transform: uppercase; margin-top: 5px; }}
            .passed-badge {{ background: #27ae60; color: white; padding: 8px 20px; border-radius: 20px; font-weight: 600; }}
            .failed-badge {{ background: #e74c3c; color: white; padding: 8px 20px; border-radius: 20px; font-weight: 600; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <div class="score-circle">{score:.0f}</div>
                <h1>Compliance Check Report</h1>
                <p>FTC / Platform Policy / Health Claims Validation</p>
                <div style="margin-top: 15px;">
                    <span class="{'passed-badge' if compliance_result.get('passed') else 'failed-badge'}">
                        {'PASSED ✓' if compliance_result.get('passed') else 'ISSUES FOUND ✗'}
                    </span>
                </div>
            </div>

            <div class="summary-grid">
                <div class="summary-card">
                    <div class="summary-value critical">{compliance_result.get('summary', {}).get('critical_violations', 0)}</div>
                    <div class="summary-label">Critical Violations</div>
                </div>
                <div class="summary-card">
                    <div class="summary-value high">{compliance_result.get('summary', {}).get('high_violations', 0)}</div>
                    <div class="summary-label">High Violations</div>
                </div>
                <div class="summary-card">
                    <div class="summary-value medium">{compliance_result.get('summary', {}).get('medium_violations', 0)}</div>
                    <div class="summary-label">Medium Violations</div>
                </div>
                <div class="summary-card">
                    <div class="summary-value low">{compliance_result.get('summary', {}).get('warnings_count', 0)}</div>
                    <div class="summary-label">Warnings</div>
                </div>
            </div>
    """

    if violations:
        html += """
            <div class="section">
                <div class="section-title">🚨 Violations (Must Fix)</div>
        """

        for v in violations:
            severity = v.get("severity", "medium")
            html += f"""
                <div class="violation-card {severity}">
                    <div class="violation-header">
                        <span class="violation-type">{v.get('type', 'Unknown').replace('_', ' ').title()}</span>
                        <span class="severity-badge severity-{severity}">{severity.upper()}</span>
                    </div>
                    <div class="violation-message">{v.get('message', '')}</div>
                    <div class="violation-fix">💡 Fix: {v.get('fix', 'No fix suggested')}</div>
                </div>
            """

        html += "</div>"

    if warnings:
        html += """
            <div class="section">
                <div class="section-title">⚠️ Warnings (Review Recommended)</div>
        """

        for w in warnings:
            severity = w.get("severity", "low")
            html += f"""
                <div class="violation-card" style="border-left-color: #3498db; background: #e8f6ff;">
                    <div class="violation-header">
                        <span class="violation-type">{w.get('type', 'Unknown').replace('_', ' ').title()}</span>
                        <span class="severity-badge severity-{severity}">{severity.upper()}</span>
                    </div>
                    <div class="violation-message">{w.get('message', '')}</div>
                    <div class="violation-fix">💡 Fix: {w.get('fix', 'No fix suggested')}</div>
                </div>
            """

        html += "</div>"

    if disclaimers:
        html += """
            <div class="section">
                <div class="section-title">📋 Required Disclaimers</div>
        """

        for d in disclaimers:
            html += f"""
                <div class="disclaimer-box">
                    <div class="disclaimer-text">{d}</div>
                </div>
            """

        html += "</div>"

    html += """
        </div>
    </body>
    </html>
    """

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, 'w', encoding='utf-8') as f:
        f.write(html)

    return output_path


if __name__ == "__main__":
    print("=" * 60)
    print("COMPLIANCE CHECKER - TEST")
    print("=" * 60)

    # Test 1: Clean content
    clean_text = "Produk skincare ini bikin kulit glowing. Link afiliasi di bio. #ad #skincare"
    result = check_video_compliance(clean_text, category="skincare")
    print(f"\nTest 1 - Clean: Score {result['compliance_score']:.0f}, Passed: {result['passed']}")

    # Test 2: Health claim violation
    bad_text = "Obat ini mengobati diabetes dan menurunkan kolesterol 100% ampuh! Jaminan sembuh!"
    result = check_video_compliance(bad_text, category="health")
    print(f"\nTest 2 - Health Claims: Score {result['compliance_score']:.0f}")
    print(f"  Violations: {len(result['violations'])}")
    for v in result['violations']:
        print(f"  • {v['type']}: {v['message'][:80]}")

    # Test 3: Financial claim
    fin_text = "Investasi ini jaminan untung 10x lipat! Passive income otomatis tanpa risiko!"
    result = check_video_compliance(fin_text, category="finance")
    print(f"\nTest 3 - Financial: Score {result['compliance_score']:.0f}")
    for v in result['violations']:
        print(f"  • {v['type']}: {v['message'][:80]}")

    # Test 4: Weight loss
    body_text = "Kurus 10kg seminggu tanpa olahraga! Makan bebas tetap kurus!"
    result = check_video_compliance(body_text, category="diet")
    print(f"\nTest 4 - Body Claims: Score {result['compliance_score']:.0f}")
    for v in result['violations']:
        print(f"  • {v['type']}: {v['message'][:80]}")

    # Test 5: Missing disclosure
    no_disclosure = "Produk ini keren banget! Beli sekarang link di bio!"
    result = check_video_compliance(no_disclosure, category="fashion")
    print(f"\nTest 5 - No Disclosure: Score {result['compliance_score']:.0f}")
    for v in result['violations']:
        print(f"  • {v['type']}: {v['message'][:80]}")
