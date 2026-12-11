"""Revenue Attribution Engine - Track video performance to actual revenue."""

import json
import os
from datetime import datetime, timedelta
from typing import Any
from dataclasses import dataclass, asdict

# Industry benchmarks untuk affiliate marketing
INDUSTRY_BENCHMARKS = {
    "conversion_rates": {
        "fashion": 0.025,      # 2.5%
        "skincare": 0.035,     # 3.5%
        "elektronik": 0.015,   # 1.5%
        "rumah_tangga": 0.020, # 2.0%
    },
    "avg_order_value": {
        "fashion": 150000,     # Rp 150K
        "skincare": 200000,    # Rp 200K
        "elektronik": 500000,  # Rp 500K
        "rumah_tangga": 100000,# Rp 100K
    },
    "commission_rates": {
        "fashion": 0.08,       # 8%
        "skincare": 0.10,      # 10%
        "elektronik": 0.05,    # 5%
        "rumah_tangga": 0.07,  # 7%
    },
    "click_through_rates": {
        "organic": 0.03,       # 3% (organic reach)
        "paid": 0.06,          # 6% (boosted)
        "influencer": 0.08,    # 8% (influencer collab)
    },
}


@dataclass
class RevenueMetrics:
    """Revenue attribution metrics untuk satu video."""
    video_id: str
    project_name: str
    platform: str

    # Funnel metrics
    views: int = 0
    watch_time_seconds: float = 0.0
    completion_rate: float = 0.0

    # Engagement
    likes: int = 0
    comments: int = 0
    shares: int = 0
    saves: int = 0

    # Conversion funnel
    profile_clicks: int = 0
    link_clicks: int = 0
    add_to_cart: int = 0
    purchases: int = 0

    # Revenue
    gross_revenue: float = 0.0
    commission_earned: float = 0.0
    estimated_roi: float = 0.0

    # Calculated rates
    ctr: float = 0.0          # Click-through rate
    cvr: float = 0.0          # Conversion rate
    epc: float = 0.0          # Earnings per click

    # Metadata
    recorded_at: str = ""
    data_source: str = "manual"  # "manual", "tiktok_shop", "shopee_affiliate", "api"


class RevenueTracker:
    """Track dan calculate revenue attribution per video."""

    def __init__(self, storage_path: str):
        self.storage_path = storage_path
        self.metrics_file = os.path.join(storage_path, "revenue_metrics.json")
        self.history_file = os.path.join(storage_path, "revenue_history.json")
        os.makedirs(storage_path, exist_ok=True)
        self._load_existing()

    def _load_existing(self):
        """Load existing metrics dari file."""
        self.metrics = {}
        if os.path.exists(self.metrics_file):
            try:
                with open(self.metrics_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    for k, v in data.items():
                        self.metrics[k] = RevenueMetrics(**v)
            except:
                self.metrics = {}

    def _save(self):
        """Save metrics ke file."""
        data = {k: asdict(v) for k, v in self.metrics.items()}
        with open(self.metrics_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def record_metrics(self, metrics: RevenueMetrics):
        """Record atau update metrics untuk video."""
        metrics.recorded_at = datetime.now().isoformat()
        metrics.ctr = metrics.link_clicks / max(1, metrics.views)
        metrics.cvr = metrics.purchases / max(1, metrics.link_clicks)
        metrics.epc = metrics.commission_earned / max(1, metrics.link_clicks)

        # Calculate estimated ROI (simplified)
        # Assume production cost ~Rp 50K per video
        production_cost = 50000
        metrics.estimated_roi = (metrics.commission_earned - production_cost) / max(1, production_cost) * 100

        self.metrics[metrics.video_id] = metrics
        self._save()

        # Add to history
        self._add_to_history(metrics)

    def _add_to_history(self, metrics: RevenueMetrics):
        history = []
        if os.path.exists(self.history_file):
            try:
                with open(self.history_file, 'r', encoding='utf-8') as f:
                    history = json.load(f)
            except:
                history = []

        history.append(asdict(metrics))
        # Keep last 1000 entries
        history = history[-1000:]

        with open(self.history_file, 'w', encoding='utf-8') as f:
            json.dump(history, f, indent=2, ensure_ascii=False)

    def get_video_metrics(self, video_id: str) -> RevenueMetrics | None:
        return self.metrics.get(video_id)

    def get_all_metrics(self) -> list[RevenueMetrics]:
        return list(self.metrics.values())

    def get_performance_summary(self, days: int = 30) -> dict[str, Any]:
        """Get performance summary untuk N hari terakhir."""
        cutoff = datetime.now() - timedelta(days=days)
        recent = [
            m for m in self.metrics.values()
            if datetime.fromisoformat(m.recorded_at.replace('Z', '+00:00')) > cutoff
        ]

        if not recent:
            return {"message": "No data in period"}

        total_views = sum(m.views for m in recent)
        total_clicks = sum(m.link_clicks for m in recent)
        total_purchases = sum(m.purchases for m in recent)
        total_revenue = sum(m.gross_revenue for m in recent)
        total_commission = sum(m.commission_earned for m in recent)

        avg_ctr = total_clicks / max(1, total_views)
        avg_cvr = total_purchases / max(1, total_clicks)
        avg_roi = sum(m.estimated_roi for m in recent) / len(recent)

        # Top performers
        top_by_revenue = sorted(recent, key=lambda x: x.commission_earned, reverse=True)[:5]
        top_by_cvr = sorted(recent, key=lambda x: x.cvr, reverse=True)[:5]

        return {
            "period_days": days,
            "videos_count": len(recent),
            "totals": {
                "views": total_views,
                "clicks": total_clicks,
                "purchases": total_purchases,
                "gross_revenue": total_revenue,
                "commission_earned": total_commission,
            },
            "averages": {
                "ctr": avg_ctr,
                "cvr": avg_cvr,
                "roi_percent": avg_roi,
            },
            "top_performers": {
                "by_revenue": [
                    {"video_id": m.video_id, "project": m.project_name, "commission": m.commission_earned}
                    for m in top_by_revenue
                ],
                "by_cvr": [
                    {"video_id": m.video_id, "project": m.project_name, "cvr": m.cvr}
                    for m in top_by_cvr
                ],
            },
        }

    def project_revenue_from_metrics(
        self,
        views: int,
        category: str,
        platform: str = "organic",
    ) -> dict[str, float]:
        """Project revenue berdasarkan industry benchmarks."""
        benchmarks = INDUSTRY_BENCHMARKS

        ctr = benchmarks["click_through_rates"].get(platform, 0.03)
        cvr = benchmarks["conversion_rates"].get(category, 0.02)
        aov = benchmarks["avg_order_value"].get(category, 150000)
        commission = benchmarks["commission_rates"].get(category, 0.08)

        estimated_clicks = int(views * ctr)
        estimated_purchases = int(estimated_clicks * cvr)
        estimated_revenue = estimated_purchases * aov
        estimated_commission = estimated_revenue * commission

        return {
            "estimated_clicks": estimated_clicks,
            "estimated_purchases": estimated_purchases,
            "estimated_gross_revenue": estimated_revenue,
            "estimated_commission": estimated_commission,
            "ctr_assumption": ctr,
            "cvr_assumption": cvr,
            "aov_assumption": aov,
            "commission_rate_assumption": commission,
        }

    def compare_with_benchmark(self, metrics: RevenueMetrics, category: str) -> dict[str, Any]:
        """Compare actual metrics dengan industry benchmark."""
        benchmark_cvr = INDUSTRY_BENCHMARKS["conversion_rates"].get(category, 0.02)
        benchmark_ctr = INDUSTRY_BENCHMARKS["click_through_rates"]["organic"]

        cvr_vs_benchmark = (metrics.cvr - benchmark_cvr) / benchmark_cvr * 100 if benchmark_cvr > 0 else 0
        ctr_vs_benchmark = (metrics.ctr - benchmark_ctr) / benchmark_ctr * 100 if benchmark_ctr > 0 else 0

        return {
            "cvr": {
                "actual": metrics.cvr,
                "benchmark": benchmark_cvr,
                "difference_percent": cvr_vs_benchmark,
                "status": "above" if cvr_vs_benchmark > 0 else "below",
            },
            "ctr": {
                "actual": metrics.ctr,
                "benchmark": benchmark_ctr,
                "difference_percent": ctr_vs_benchmark,
                "status": "above" if ctr_vs_benchmark > 0 else "below",
            },
            "roi": {
                "actual_percent": metrics.estimated_roi,
                "industry_avg_percent": 150,  # Typical affiliate ROI
                "status": "above" if metrics.estimated_roi > 150 else "below",
            },
        }

    def get_product_performance(self, category: str) -> dict[str, Any]:
        """Get aggregated performance by product category."""
        category_videos = [m for m in self.metrics.values() if m.project_name]

        if not category_videos:
            return {"message": "No data for category"}

        # This would need project-to-category mapping
        # Simplified version:
        return {
            "category": category,
            "videos_count": len(category_videos),
            "avg_commission": sum(m.commission_earned for m in category_videos) / len(category_videos),
            "avg_cvr": sum(m.cvr for m in category_videos) / len(category_videos),
        }

    def export_for_bi(self, output_path: str):
        """Export data untuk BI tools (CSV/JSON)."""
        data = [asdict(m) for m in self.metrics.values()]

        if output_path.endswith('.json'):
            with open(output_path, 'w', encoding='utf-8') as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
        elif output_path.endswith('.csv'):
            import csv
            if data:
                with open(output_path, 'w', newline='', encoding='utf-8') as f:
                    writer = csv.DictWriter(f, fieldnames=data[0].keys())
                    writer.writeheader()
                    writer.writerows(data)


def create_revenue_dashboard_html(
    tracker: RevenueTracker,
    output_path: str,
) -> str:
    """Generate HTML revenue dashboard."""
    summary = tracker.get_performance_summary(30)

    html = f"""
    <!DOCTYPE html>
    <html lang="id">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Revenue Attribution Dashboard</title>
        <style>
            * {{ margin: 0; padding: 0; box-sizing: border-box; }}
            body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f5f7fa; color: #333; }}
            .container {{ max-width: 1200px; margin: 0 auto; padding: 20px; }}
            .header {{ background: linear-gradient(135deg, #27ae60, #2ecc71); color: white; padding: 30px; border-radius: 12px; margin-bottom: 30px; }}
            .header h1 {{ font-size: 28px; margin-bottom: 10px; }}
            .header p {{ opacity: 0.9; }}
            .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; margin-bottom: 30px; }}
            .metric-card {{ background: white; padding: 25px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }}
            .metric-value {{ font-size: 36px; font-weight: 700; color: #27ae60; }}
            .metric-label {{ font-size: 14px; color: #7f8c8d; margin-top: 5px; text-transform: uppercase; letter-spacing: 0.5px; }}
            .metric-change {{ font-size: 12px; margin-top: 8px; }}
            .metric-change.positive {{ color: #27ae60; }}
            .metric-change.negative {{ color: #e74c3c; }}
            .section {{ background: white; padding: 25px; border-radius: 12px; margin-bottom: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }}
            .section-title {{ font-size: 20px; font-weight: 700; color: #2c3e50; margin-bottom: 20px; border-bottom: 2px solid #27ae60; padding-bottom: 10px; }}
            table {{ width: 100%; border-collapse: collapse; }}
            th, td {{ padding: 12px; text-align: left; border-bottom: 1px solid #ecf0f1; }}
            th {{ background: #f5f7fa; font-weight: 600; color: #2c3e50; }}
            .badge {{ display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: 600; }}
            .badge-success {{ background: #d5f4e6; color: #27ae60; }}
            .badge-warning {{ background: #fef5e7; color: #f39c12; }}
            .badge-danger {{ background: #fadbd8; color: #e74c3c; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>💰 Revenue Attribution Dashboard</h1>
                <p>Track video performance → actual revenue</p>
            </div>

            <div class="grid">
                <div class="metric-card">
                    <div class="metric-value">{summary.get('totals', {}).get('views', 0):,}</div>
                    <div class="metric-label">Total Views (30d)</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value">{summary.get('totals', {}).get('clicks', 0):,}</div>
                    <div class="metric-label">Link Clicks</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value">{summary.get('totals', {}).get('purchases', 0):,}</div>
                    <div class="metric-label">Purchases</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value">Rp {summary.get('totals', {}).get('commission_earned', 0):,.0f}</div>
                    <div class="metric-label">Commission Earned</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value">{summary.get('averages', {}).get('ctr', 0):.2%}</div>
                    <div class="metric-label">Avg CTR</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value">{summary.get('averages', {}).get('cvr', 0):.2%}</div>
                    <div class="metric-label">Avg CVR</div>
                </div>
                <div class="metric-card">
                    <div class="metric-value">{summary.get('averages', {}).get('roi_percent', 0):.0f}%</div>
                    <div class="metric-label">Avg ROI</div>
                </div>
            </div>

            <div class="section">
                <div class="section-title">🏆 Top Performers by Revenue</div>
                <table>
                    <thead>
                        <tr><th>Video ID</th><th>Project</th><th>Commission</th></tr>
                    </thead>
                    <tbody>
    """

    for tp in summary.get('top_performers', {}).get('by_revenue', []):
        html += f"""
                        <tr>
                            <td>{tp.get('video_id', 'N/A')}</td>
                            <td>{tp.get('project', 'N/A')}</td>
                            <td>Rp {tp.get('commission', 0):,.0f}</td>
                        </tr>
        """

    html += """
                    </tbody>
                </table>
            </div>

            <div class="section">
                <div class="section-title">📊 Top Performers by CVR</div>
                <table>
                    <thead>
                        <tr><th>Video ID</th><th>Project</th><th>Conversion Rate</th></tr>
                    </thead>
                    <tbody>
    """

    for tp in summary.get('top_performers', {}).get('by_cvr', []):
        html += f"""
                        <tr>
                            <td>{tp.get('video_id', 'N/A')}</td>
                            <td>{tp.get('project', 'N/A')}</td>
                            <td>{tp.get('cvr', 0):.2%}</td>
                        </tr>
        """

    html += """
                    </tbody>
                </table>
            </div>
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
    print("REVENUE TRACKER - TEST")
    print("=" * 60)

    # Test tracker
    tracker = RevenueTracker("/tmp/revenue_test")

    # Record test metrics
    test_metrics = RevenueMetrics(
        video_id="test_001",
        project_name="projek_001_fashion",
        platform="tiktok",
        views=50000,
        watch_time_seconds=2500000,
        completion_rate=0.35,
        likes=2500,
        comments=180,
        shares=320,
        saves=450,
        profile_clicks=1200,
        link_clicks=800,
        add_to_cart=150,
        purchases=32,
        gross_revenue=6400000,
        commission_earned=512000,
    )

    tracker.record_metrics(test_metrics)

    # Get summary
    summary = tracker.get_performance_summary(30)
    print(f"\nPerformance Summary:")
    print(f"  Videos: {summary.get('videos_count', 0)}")
    print(f"  Total Commission: Rp {summary.get('totals', {}).get('commission_earned', 0):,.0f}")
    print(f"  Avg CTR: {summary.get('averages', {}).get('ctr', 0):.2%}")
    print(f"  Avg CVR: {summary.get('averages', {}).get('cvr', 0):.2%}")
    print(f"  Avg ROI: {summary.get('averages', {}).get('roi_percent', 0):.0f}%")

    # Project revenue
    projection = tracker.project_revenue_from_metrics(100000, "fashion", "organic")
    print(f"\nProjection for 100K views (fashion):")
    print(f"  Clicks: {projection['estimated_clicks']:,}")
    print(f"  Purchases: {projection['estimated_purchases']:,}")
    print(f"  Revenue: Rp {projection['estimated_gross_revenue']:,.0f}")
    print(f"  Commission: Rp {projection['estimated_commission']:,.0f}")

    # Compare with benchmark
    comparison = tracker.compare_with_benchmark(test_metrics, "fashion")
    print(f"\nBenchmark Comparison:")
    print(f"  CVR: {comparison['cvr']['difference_percent']:+.1f}% vs benchmark ({comparison['cvr']['status']})")
    print(f"  CTR: {comparison['ctr']['difference_percent']:+.1f}% vs benchmark ({comparison['ctr']['status']})")
