"""Creator Benchmark - Anonymous industry benchmarks, performance percentile."""

import json
import os
from datetime import datetime, timedelta
from typing import Any
from dataclasses import dataclass, asdict, field


@dataclass
class BenchmarkData:
    """Anonymous aggregated benchmark data."""
    category: str
    platform: str
    period_days: int
    sample_size: int  # Number of creators in sample

    # Video metrics
    avg_views_per_video: float
    median_views_per_video: float
    p25_views: float
    p75_views: float
    p90_views: float

    # Engagement metrics
    avg_engagement_rate: float
    median_engagement_rate: float
    p25_engagement: float
    p75_engagement: float
    p90_engagement: float

    # Conversion metrics
    avg_ctr: float
    median_ctr: float
    p25_ctr: float
    p75_ctr: float
    p90_ctr: float

    avg_cvr: float
    median_cvr: float
    p25_cvr: float
    p75_cvr: float
    p90_cvr: float

    # Revenue
    avg_commission_per_video: float
    median_commission: float
    p25_commission: float
    p75_commission: float
    p90_commission: float

    # Production metrics
    avg_video_duration: float
    avg_production_time_hours: float
    avg_cuts_per_video: float

    # Trends
    trending_hooks: list[str] = field(default_factory=list)
    trending_formats: list[str] = field(default_factory=list)
    trending_sounds: list[str] = field(default_factory=list)

    calculated_at: str = field(default_factory=lambda: datetime.now().isoformat())


class CreatorBenchmark:
    """Anonymous industry benchmarking for creator performance."""

    def __init__(self, storage_path: str):
        self.storage_path = storage_path
        self.benchmarks_file = os.path.join(storage_path, "benchmarks.json")
        self.submissions_file = os.path.join(storage_path, "submissions.json")
        os.makedirs(storage_path, exist_ok=True)
        self._load_benchmarks()
        self._init_default_benchmarks()

    def _load_benchmarks(self):
        self.benchmarks: dict[str, BenchmarkData] = {}
        if os.path.exists(self.benchmarks_file):
            try:
                with open(self.benchmarks_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    for k, v in data.items():
                        self.benchmarks[k] = BenchmarkData(**v)
            except:
                self.benchmarks = {}

        self.submissions: list[dict] = []
        if os.path.exists(self.submissions_file):
            try:
                with open(self.submissions_file, 'r', encoding='utf-8') as f:
                    self.submissions = json.load(f)
            except:
                self.submissions = []

    def _save_benchmarks(self):
        data = {k: asdict(v) for k, v in self.benchmarks.items()}
        with open(self.benchmarks_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def _save_submissions(self):
        with open(self.submissions_file, 'w', encoding='utf-8') as f:
            json.dump(self.submissions, f, indent=2, ensure_ascii=False)

    def _init_default_benchmarks(self):
        """Initialize with industry default benchmarks if empty."""
        if not self.benchmarks:
            # Default benchmarks based on industry data
            defaults = {
                "fashion_tiktok": BenchmarkData(
                    category="fashion",
                    platform="tiktok",
                    period_days=30,
                    sample_size=2500,
                    avg_views_per_video=45000,
                    median_views_per_video=18000,
                    p25_views=5000,
                    p75_views=50000,
                    p90_views=150000,
                    avg_engagement_rate=0.085,
                    median_engagement_rate=0.065,
                    p25_engagement=0.035,
                    p75_engagement=0.11,
                    p90_engagement=0.18,
                    avg_ctr=0.032,
                    median_ctr=0.025,
                    p25_ctr=0.012,
                    p75_ctr=0.045,
                    p90_ctr=0.07,
                    avg_cvr=0.028,
                    median_cvr=0.018,
                    p25_cvr=0.008,
                    p75_cvr=0.04,
                    p90_cvr=0.065,
                    avg_commission_per_video=280000,
                    median_commission=120000,
                    p25_commission=25000,
                    p75_commission=400000,
                    p90_commission=850000,
                    avg_video_duration=28.5,
                    avg_production_time_hours=3.2,
                    avg_cuts_per_video=8.5,
                    trending_hooks=["POV:", "Wait for it", "Tell me I'm wrong"],
                    trending_formats=["GRWM", "OOTD", "Try on haul"],
                    trending_sounds=["Original sound - trending", "Viral dance track"],
                ),
                "skincare_tiktok": BenchmarkData(
                    category="skincare",
                    platform="tiktok",
                    period_days=30,
                    sample_size=1800,
                    avg_views_per_video=62000,
                    median_views_per_video=25000,
                    p25_views=8000,
                    p75_views=70000,
                    p90_views=200000,
                    avg_engagement_rate=0.095,
                    median_engagement_rate=0.075,
                    p25_engagement=0.04,
                    p75_engagement=0.13,
                    p90_engagement=0.22,
                    avg_ctr=0.042,
                    median_ctr=0.032,
                    p25_ctr=0.015,
                    p75_ctr=0.058,
                    p90_ctr=0.09,
                    avg_cvr=0.038,
                    median_cvr=0.025,
                    p25_cvr=0.012,
                    p75_cvr=0.055,
                    p90_cvr=0.085,
                    avg_commission_per_video=420000,
                    median_commission=200000,
                    p25_commission=45000,
                    p75_commission=600000,
                    p90_commission=1200000,
                    avg_video_duration=32.0,
                    avg_production_time_hours=4.5,
                    avg_cuts_per_video=10.2,
                    trending_hooks=["Before/After", "My routine", "Don't buy until"],
                    trending_formats=["GRWM", "Product demo", "Ingredient breakdown"],
                    trending_sounds=["Aesthetic vibes", "Soft ambient"],
                ),
                "electronics_tiktok": BenchmarkData(
                    category="elektronik",
                    platform="tiktok",
                    period_days=30,
                    sample_size=800,
                    avg_views_per_video=38000,
                    median_views_per_video=15000,
                    p25_views=4000,
                    p75_views=40000,
                    p90_views=120000,
                    avg_engagement_rate=0.072,
                    median_engagement_rate=0.055,
                    p25_engagement=0.028,
                    p75_engagement=0.095,
                    p90_engagement=0.16,
                    avg_ctr=0.025,
                    median_ctr=0.018,
                    p25_ctr=0.008,
                    p75_ctr=0.035,
                    p90_ctr=0.055,
                    avg_cvr=0.018,
                    median_cvr=0.012,
                    p25_cvr=0.005,
                    p75_cvr=0.028,
                    p90_cvr=0.045,
                    avg_commission_per_video=180000,
                    median_commission=85000,
                    p25_commission=15000,
                    p75_commission=280000,
                    p90_commission=600000,
                    avg_video_duration=35.0,
                    avg_production_time_hours=5.0,
                    avg_cuts_per_video=12.0,
                    trending_hooks=["Unboxing", "Real test", "Worth it?"],
                    trending_formats=["Unboxing", "Stress test", "Comparison"],
                    trending_sounds=["Tech beats", "Futuristic"],
                ),
                "fashion_reels": BenchmarkData(
                    category="fashion",
                    platform="reels",
                    period_days=30,
                    sample_size=3200,
                    avg_views_per_video=38000,
                    median_views_per_video=12000,
                    p25_views=3500,
                    p75_views=42000,
                    p90_views=130000,
                    avg_engagement_rate=0.068,
                    median_engagement_rate=0.048,
                    p25_engagement=0.025,
                    p75_engagement=0.09,
                    p90_engagement=0.15,
                    avg_ctr=0.028,
                    median_ctr=0.02,
                    p25_ctr=0.01,
                    p75_ctr=0.04,
                    p90_ctr=0.06,
                    avg_cvr=0.022,
                    median_cvr=0.014,
                    p25_cvr=0.006,
                    p75_cvr=0.032,
                    p90_cvr=0.05,
                    avg_commission_per_video=220000,
                    median_commission=95000,
                    p25_commission=20000,
                    p75_commission=320000,
                    p90_commission=700000,
                    avg_video_duration=26.0,
                    avg_production_time_hours=2.8,
                    avg_cuts_per_video=7.5,
                    trending_hooks=["Aesthetic", "My style", "Outfit inspo"],
                    trending_formats=["Transition", "Flat lay", "Try on"],
                    trending_sounds=["Trending reels audio", "Aesthetic"],
                ),
            }

            for k, v in defaults.items():
                self.benchmarks[k] = v
            self._save_benchmarks()

    def get_benchmark(
        self,
        category: str,
        platform: str = "tiktok",
    ) -> BenchmarkData | None:
        key = f"{category.lower()}_{platform.lower()}"
        return self.benchmarks.get(key)

    def get_all_benchmarks(self) -> list[BenchmarkData]:
        return list(self.benchmarks.values())

    def submit_creator_data(
        self,
        creator_id: str,  # Anonymized
        category: str,
        platform: str,
        metrics: dict[str, Any],
    ) -> bool:
        """Submit creator performance data (anonymized)."""
        key = f"{category.lower()}_{platform.lower()}"

        submission = {
            "creator_hash": creator_id[:8],  # First 8 chars only
            "category": category,
            "platform": platform,
            "metrics": metrics,
            "submitted_at": datetime.now().isoformat(),
        }

        self.submissions.append(submission)

        # Recalculate benchmark if enough submissions
        category_subs = [s for s in self.submissions if s["category"] == category and s["platform"] == platform]
        if len(category_subs) >= 10:
            self._recalculate_benchmark(category, platform)

        self._save_submissions()
        return True

    def _recalculate_benchmark(self, category: str, platform: str):
        """Recalculate benchmark from submissions."""
        key = f"{category.lower()}_{platform.lower()}"
        category_subs = [
            s["metrics"] for s in self.submissions
            if s["category"] == category and s["platform"] == platform
        ]

        if len(category_subs) < 10:
            return

        # Calculate percentiles
        def percentile(data, p):
            if not data:
                return 0
            sorted_data = sorted(data)
            idx = int(len(sorted_data) * p / 100)
            return sorted_data[min(idx, len(sorted_data) - 1)]

        views = [m.get("views", 0) for m in category_subs]
        engagement = [m.get("engagement_rate", 0) for m in category_subs]
        ctr = [m.get("ctr", 0) for m in category_subs]
        cvr = [m.get("cvr", 0) for m in category_subs]
        commission = [m.get("commission", 0) for m in category_subs]
        duration = [m.get("duration", 28) for m in category_subs]
        cuts = [m.get("cuts", 8) for m in category_subs]

        benchmark = BenchmarkData(
            category=category,
            platform=platform,
            period_days=30,
            sample_size=len(category_subs),
            avg_views_per_video=sum(views) / len(views),
            median_views_per_video=percentile(views, 50),
            p25_views=percentile(views, 25),
            p75_views=percentile(views, 75),
            p90_views=percentile(views, 90),
            avg_engagement_rate=sum(engagement) / len(engagement),
            median_engagement_rate=percentile(engagement, 50),
            p25_engagement=percentile(engagement, 25),
            p75_engagement=percentile(engagement, 75),
            p90_engagement=percentile(engagement, 90),
            avg_ctr=sum(ctr) / len(ctr),
            median_ctr=percentile(ctr, 50),
            p25_ctr=percentile(ctr, 25),
            p75_ctr=percentile(ctr, 75),
            p90_ctr=percentile(ctr, 90),
            avg_cvr=sum(cvr) / len(cvr),
            median_cvr=percentile(cvr, 50),
            p25_cvr=percentile(cvr, 25),
            p75_cvr=percentile(cvr, 75),
            p90_cvr=percentile(cvr, 90),
            avg_commission_per_video=sum(commission) / len(commission),
            median_commission=percentile(commission, 50),
            p25_commission=percentile(commission, 25),
            p75_commission=percentile(commission, 75),
            p90_commission=percentile(commission, 90),
            avg_video_duration=sum(duration) / len(duration),
            avg_production_time_hours=0,  # Not submitted
            avg_cuts_per_video=sum(cuts) / len(cuts),
        )

        self.benchmarks[key] = benchmark
        self._save_benchmarks()

    def calculate_percentile_rank(
        self,
        category: str,
        platform: str,
        metric: str,
        value: float,
    ) -> float:
        """Calculate what percentile a value falls into."""
        benchmark = self.get_benchmark(category, platform)
        if not benchmark:
            return 50.0

        # Map metric to benchmark fields
        metric_map = {
            "views": "avg_views_per_video",
            "engagement_rate": "avg_engagement_rate",
            "ctr": "avg_ctr",
            "cvr": "avg_cvr",
            "commission": "avg_commission_per_video",
        }

        bench_field = metric_map.get(metric)
        if not bench_field:
            return 50.0

        bench_value = getattr(benchmark, bench_field, 0)
        if bench_value == 0:
            return 50.0

        # Simple percentile estimation (assuming normal-ish distribution)
        ratio = value / bench_value
        if ratio >= 2.0:
            return 95.0
        elif ratio >= 1.5:
            return 85.0
        elif ratio >= 1.2:
            return 70.0
        elif ratio >= 1.0:
            return 55.0
        elif ratio >= 0.8:
            return 40.0
        elif ratio >= 0.6:
            return 25.0
        elif ratio >= 0.4:
            return 15.0
        else:
            return 5.0

    def get_performance_report(
        self,
        creator_metrics: dict[str, Any],
        category: str,
        platform: str,
    ) -> dict[str, Any]:
        """Generate performance report comparing creator to benchmark."""
        benchmark = self.get_benchmark(category, platform)
        if not benchmark:
            return {"error": "No benchmark available"}

        metrics_to_compare = {
            "views": ("Views per Video", creator_metrics.get("views", 0), benchmark.avg_views_per_video, "higher_better"),
            "engagement_rate": ("Engagement Rate", creator_metrics.get("engagement_rate", 0), benchmark.avg_engagement_rate, "higher_better"),
            "ctr": ("Click-Through Rate", creator_metrics.get("ctr", 0), benchmark.avg_ctr, "higher_better"),
            "cvr": ("Conversion Rate", creator_metrics.get("cvr", 0), benchmark.avg_cvr, "higher_better"),
            "commission": ("Commission per Video", creator_metrics.get("commission", 0), benchmark.avg_commission_per_video, "higher_better"),
            "video_duration": ("Video Duration", creator_metrics.get("duration", 28), benchmark.avg_video_duration, "neutral"),
            "cuts_per_video": ("Cuts per Video", creator_metrics.get("cuts", 8), benchmark.avg_cuts_per_video, "neutral"),
        }

        report = {
            "category": category,
            "platform": platform,
            "benchmark_sample_size": benchmark.sample_size,
            "benchmark_period_days": benchmark.period_days,
            "comparisons": {},
            "overall_percentile": 0,
            "strengths": [],
            "improvement_areas": [],
        }

        percentiles = []

        for metric_key, (label, creator_val, bench_val, direction) in metrics_to_compare.items():
            if bench_val == 0:
                continue

            ratio = creator_val / bench_val
            pct = self.calculate_percentile_rank(category, platform, metric_key, creator_val)
            percentiles.append(pct)

            if direction == "higher_better":
                status = "above" if ratio >= 1.0 else "below"
            else:
                status = "optimal" if 0.8 <= ratio <= 1.2 else ("above" if ratio > 1.2 else "below")

            report["comparisons"][metric_key] = {
                "label": label,
                "your_value": creator_val,
                "benchmark_avg": bench_val,
                "ratio": round(ratio, 2),
                "percentile": round(pct, 1),
                "status": status,
            }

            if status == "above":
                report["strengths"].append(f"{label}: {pct:.0f}th percentile")
            elif status == "below" and ratio < 0.7:
                report["improvement_areas"].append(f"{label}: only {ratio:.0%} of benchmark")

        if percentiles:
            report["overall_percentile"] = round(sum(percentiles) / len(percentiles), 1)

        # Add trending insights
        report["trending_insights"] = {
            "hooks": benchmark.trending_hooks[:3],
            "formats": benchmark.trending_formats[:3],
            "sounds": benchmark.trending_sounds[:3],
        }

        return report

    def get_category_leaderboard(
        self,
        category: str,
        platform: str,
        metric: str = "views",
        top_n: int = 10,
    ) -> list[dict[str, Any]]:
        """Get leaderboard based on submissions (anonymized)."""
        category_subs = [
            s for s in self.submissions
            if s["category"] == category and s["platform"] == platform
        ]

        metric_map = {
            "views": "views",
            "engagement": "engagement_rate",
            "ctr": "ctr",
            "cvr": "cvr",
            "commission": "commission",
        }

        metric_key = metric_map.get(metric, "views")

        sorted_subs = sorted(
            category_subs,
            key=lambda x: x["metrics"].get(metric_key, 0),
            reverse=True,
        )

        leaderboard = []
        for i, sub in enumerate(sorted_subs[:top_n]):
            leaderboard.append({
                "rank": i + 1,
                "creator_hash": sub["creator_hash"],
                metric_key: sub["metrics"].get(metric_key, 0),
            })

        return leaderboard


def generate_benchmark_dashboard_html(
    benchmark_tool: CreatorBenchmark,
    creator_report: dict[str, Any],
    output_path: str,
) -> str:
    """Generate HTML benchmark dashboard."""

    html = f"""
    <!DOCTYPE html>
    <html lang="id">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Creator Benchmark Dashboard</title>
        <style>
            * {{ margin: 0; padding: 0; box-sizing: border-box; }}
            body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f5f7fa; color: #333; }}
            .container {{ max-width: 1000px; margin: 0 auto; padding: 20px; }}
            .header {{ background: linear-gradient(135deg, #1a1a2e, #16213e); color: white; padding: 30px; border-radius: 12px; margin-bottom: 30px; text-align: center; }}
            .header h1 {{ font-size: 28px; margin-bottom: 10px; }}
            .overall-badge {{
                display: inline-block; background: #e94560; color: white;
                padding: 12px 24px; border-radius: 30px; font-size: 24px; font-weight: 700; margin-top: 15px;
            }}
            .section {{ background: white; padding: 25px; border-radius: 12px; margin-bottom: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }}
            .section-title {{ font-size: 20px; font-weight: 700; color: #1a1a2e; margin-bottom: 20px; display: flex; align-items: center; gap: 10px; }}
            .comparison-grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 20px; }}
            .comparison-card {{
                background: #f8f9fa; border-radius: 10px; padding: 20px;
                border-left: 4px solid #3498db;
            }}
            .comparison-card.strength {{ border-left-color: #27ae60; }}
            .comparison-card.improvement {{ border-left-color: #e74c3c; }}
            .metric-label {{ font-size: 13px; color: #7f8c8d; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }}
            .metric-values {{ display: flex; justify-content: space-between; align-items: center; }}
            .your-value {{ font-size: 28px; font-weight: 700; color: #1a1a2e; }}
            .benchmark-value {{ font-size: 14px; color: #7f8c8d; }}
            .ratio-badge {{
                padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600;
                background: #d5f4e6; color: #27ae60;
            }}
            .ratio-badge.below {{ background: #fadbd8; color: #e74c3c; }}
            .ratio-badge.neutral {{ background: #e8f6ff; color: #3498db; }}
            .percentile {{ font-size: 12px; color: #7f8c8d; margin-top: 5px; }}
            .trending-grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }}
            .trending-card {{ background: #f8f9fa; padding: 20px; border-radius: 10px; text-align: center; }}
            .trending-card h4 {{ color: #1a1a2e; margin-bottom: 15px; font-size: 16px; }}
            .trending-item {{ background: white; padding: 8px 12px; border-radius: 6px; margin: 5px; display: inline-block; font-size: 13px; color: #2c3e50; }}
            .insights-list {{ list-style: none; }}
            .insights-list li {{ padding: 12px; background: #f8f9fa; margin: 8px 0; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; }}
            .insight-badge {{ padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: 600; }}
            .insight-badge.strength {{ background: #d5f4e6; color: #27ae60; }}
            .insight-badge.improvement {{ background: #fadbd8; color: #e74c3c; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>📊 Creator Benchmark Dashboard</h1>
                <p>{creator_report.get('category', 'N/A').title()} • {creator_report.get('platform', 'N/A').upper()}</p>
                <div class="overall-badge">{creator_report.get('overall_percentile', 0):.0f}th Percentile</div>
                <p style="margin-top: 10px; opacity: 0.8;">vs {creator_report.get('benchmark_sample_size', 0):,} creators • {creator_report.get('benchmark_period_days', 30)}d</p>
            </div>

            <div class="section">
                <div class="section-title">📈 Performance vs Industry Benchmark</div>
                <div class="comparison-grid">
    """

    for metric_key, data in creator_report.get("comparisons", {}).items():
        status_class = "strength" if data["status"] == "above" else ("improvement" if data["status"] == "below" else "")

        html += f"""
                <div class="comparison-card {status_class}">
                    <div class="metric-label">{data['label']}</div>
                    <div class="metric-values">
                        <span class="your-value">{data['your_value']:,.1f}</span>
                        <span class="benchmark-value">Benchmark: {data['benchmark_avg']:,.1f}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px;">
                        <span class="ratio-badge {data['status'] if data['status'] != 'above' else ''}">
                            {data['ratio']:.1%} of benchmark
                        </span>
                        <span class="percentile">{data['percentile']:.0f}th percentile</span>
                    </div>
                </div>
        """

    html += """
                </div>
            </div>
    """

    # Strengths & Improvements
    if creator_report.get("strengths") or creator_report.get("improvement_areas"):
        html += """
            <div class="section">
                <div class="section-title">💡 Insights</div>
        """

        if creator_report.get("strengths"):
            html += """
                <h4 style="color: #27ae60; margin-bottom: 10px;">✅ Strengths</h4>
                <ul class="insights-list">
            """
            for s in creator_report["strengths"]:
                html += f'<li><span>{s}</span><span class="insight-badge strength">STRENGTH</span></li>'
            html += "</ul>"

        if creator_report.get("improvement_areas"):
            html += """
                <h4 style="color: #e74c3c; margin: 20px 0 10px;">🎯 Improvement Areas</h4>
                <ul class="insights-list">
            """
            for imp in creator_report["improvement_areas"]:
                html += f'<li><span>{imp}</span><span class="insight-badge improvement">IMPROVE</span></li>'
            html += "</ul>"

        html += "</div>"

    # Trending Insights
    trending = creator_report.get("trending_insights", {})
    if trending:
        html += f"""
            <div class="section">
                <div class="section-title">🔥 Trending in Your Category</div>
                <div class="trending-grid">
                    <div class="trending-card">
                        <h4>🎯 Hook Formats</h4>
                        {''.join(f'<span class="trending-item">{h}</span>' for h in trending.get("hooks", []))}
                    </div>
                    <div class="trending-card">
                        <h4>🎬 Video Formats</h4>
                        {''.join(f'<span class="trending-item">{f}</span>' for f in trending.get("formats", []))}
                    </div>
                    <div class="trending-card">
                        <h4>🎵 Sounds</h4>
                        {''.join(f'<span class="trending-item">{s}</span>' for s in trending.get("sounds", []))}
                    </div>
                </div>
            </div>
        """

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
    print("CREATOR BENCHMARK - TEST")
    print("=" * 60)

    benchmark = CreatorBenchmark("/tmp/benchmark_test")

    # Test benchmark retrieval
    bm = benchmark.get_benchmark("fashion", "tiktok")
    print(f"\nFashion TikTok Benchmark:")
    print(f"  Avg Views: {bm.avg_views_per_video:,.0f}")
    print(f"  Avg Engagement: {bm.avg_engagement_rate:.1%}")
    print(f"  Avg CTR: {bm.avg_ctr:.2%}")
    print(f"  Avg CVR: {bm.avg_cvr:.2%}")
    print(f"  Avg Commission: Rp {bm.avg_commission_per_video:,.0f}")
    print(f"  Sample Size: {bm.sample_size:,}")

    # Test percentile calculation
    creator_metrics = {
        "views": 85000,
        "engagement_rate": 0.12,
        "ctr": 0.045,
        "cvr": 0.04,
        "commission": 500000,
        "duration": 28,
        "cuts": 9,
    }

    report = benchmark.get_performance_report(creator_metrics, "fashion", "tiktok")
    print(f"\nCreator Report:")
    print(f"  Overall Percentile: {report['overall_percentile']:.0f}")
    print(f"  Strengths: {len(report['strengths'])}")
    print(f"  Improvements: {len(report['improvement_areas'])}")

    for metric, data in report["comparisons"].items():
        print(f"  {data['label']}: {data['ratio']:.1%} ({data['percentile']:.0f}th) [{data['status']}]")

    print(f"\nTrending Hooks: {report['trending_insights']['hooks']}")
    print(f"Trending Formats: {report['trending_insights']['formats']}")
