"""Template Manager - Save, load, version winning formats for batch reuse."""

import json
import os
from datetime import datetime
from typing import Any
from dataclasses import dataclass, asdict, field


@dataclass
class Template:
    template_id: str
    name: str
    description: str = ""
    category: str = "umum"  # fashion, skincare, electronics, etc.

    # Core template data
    hook_template: dict[str, Any] = field(default_factory=dict)
    demo_sequence: dict[str, Any] = field(default_factory=dict)
    cta_template: dict[str, Any] = field(default_factory=dict)
    audio_branding: dict[str, Any] = field(default_factory=dict)
    platform_settings: dict[str, Any] = field(default_factory=dict)
    psychological_triggers: dict[str, Any] = field(default_factory=dict)

    # Performance metadata
    performance_metrics: dict[str, float] = field(default_factory=dict)
    usage_count: int = 0
    success_rate: float = 0.0  # 0-1

    # Version control
    version: int = 1
    parent_template_id: str | None = None
    changelog: str = ""

    # Ownership
    created_by: str = ""
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.now().isoformat())
    is_public: bool = False  # Share with team

    # Tags
    tags: list[str] = field(default_factory=list)


class TemplateManager:
    """Manage video templates for batch reuse and optimization."""

    def __init__(self, storage_path: str):
        self.storage_path = storage_path
        self.templates_file = os.path.join(storage_path, "templates.json")
        self.analytics_file = os.path.join(storage_path, "template_analytics.json")
        os.makedirs(storage_path, exist_ok=True)
        self._load_templates()

    def _load_templates(self):
        self.templates: dict[str, Template] = {}
        if os.path.exists(self.templates_file):
            try:
                with open(self.templates_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    for k, v in data.items():
                        self.templates[k] = Template(**v)
            except Exception as e:
                print(f"Error loading templates: {e}")
                self.templates = {}

        # Load analytics
        self.analytics: dict[str, dict] = {}
        if os.path.exists(self.analytics_file):
            try:
                with open(self.analytics_file, 'r', encoding='utf-8') as f:
                    self.analytics = json.load(f)
            except:
                self.analytics = {}

    def _save_templates(self):
        data = {k: asdict(v) for k, v in self.templates.items()}
        with open(self.templates_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def _save_analytics(self):
        with open(self.analytics_file, 'w', encoding='utf-8') as f:
            json.dump(self.analytics, f, indent=2, ensure_ascii=False)

    # ==================== Template CRUD ====================

    def create_template(
        self,
        template_id: str,
        name: str,
        created_by: str,
        category: str = "umum",
        description: str = "",
        hook_template: dict | None = None,
        demo_sequence: dict | None = None,
        cta_template: dict | None = None,
        audio_branding: dict | None = None,
        platform_settings: dict | None = None,
        psychological_triggers: dict | None = None,
        tags: list[str] | None = None,
    ) -> Template:
        """Create new template."""
        template = Template(
            template_id=template_id,
            name=name,
            description=description,
            category=category,
            hook_template=hook_template or {},
            demo_sequence=demo_sequence or {},
            cta_template=cta_template or {},
            audio_branding=audio_branding or {},
            platform_settings=platform_settings or {},
            psychological_triggers=psychological_triggers or {},
            created_by=created_by,
            tags=tags or [],
        )
        self.templates[template_id] = template
        self._save_templates()
        return template

    def create_template_from_rencana(
        self,
        template_id: str,
        name: str,
        rencana: dict[str, Any],
        created_by: str,
        category: str = "umum",
        performance_metrics: dict[str, float] | None = None,
    ) -> Template:
        """Create template from existing rencana.json (winning format)."""

        # Extract enhancement data
        enhancement = rencana.get("enhancement", {})

        template = Template(
            template_id=template_id,
            name=name,
            category=category,
            hook_template={
                "recommended_hook": enhancement.get("recommended_hook", {}),
                "hook_variants": enhancement.get("hook_optimization", {}).get("variants", []),
            },
            demo_sequence={
                "sequence_plan": enhancement.get("demo_sequence", {}).get("sequence_plan", []),
                "quality_score": enhancement.get("demo_quality", {}).get("quality_score", 0),
            },
            cta_template={
                "recommended_cta": enhancement.get("recommended_cta", {}),
                "multi_stage_cta": enhancement.get("multi_stage_cta", {}),
                "cta_variants": enhancement.get("cta_optimization", {}).get("variants", []),
            },
            audio_branding=enhancement.get("audio_branding", {}),
            platform_settings={
                "platform_fit": enhancement.get("platform_fit", {}),
                "trend_integration": enhancement.get("trend_integration", {}),
            },
            psychological_triggers=enhancement.get("psychological_triggers", {}),
            performance_metrics=performance_metrics or {},
            created_by=created_by,
            tags=[category, "auto-generated"],
        )

        self.templates[template_id] = template
        self._save_templates()
        return template

    def get_template(self, template_id: str) -> Template | None:
        return self.templates.get(template_id)

    def list_templates(
        self,
        category: str | None = None,
        created_by: str | None = None,
        is_public: bool | None = None,
        sort_by: str = "updated_at",  # "updated_at", "usage_count", "success_rate"
    ) -> list[Template]:
        templates = list(self.templates.values())

        if category:
            templates = [t for t in templates if t.category == category]
        if created_by:
            templates = [t for t in templates if t.created_by == created_by]
        if is_public is not None:
            templates = [t for t in templates if t.is_public == is_public]

        # Sort
        if sort_by == "usage_count":
            templates.sort(key=lambda t: t.usage_count, reverse=True)
        elif sort_by == "success_rate":
            templates.sort(key=lambda t: t.success_rate, reverse=True)
        else:
            templates.sort(key=lambda t: t.updated_at, reverse=True)

        return templates

    def update_template(
        self,
        template_id: str,
        **kwargs,
    ) -> Template | None:
        if template_id not in self.templates:
            return None

        template = self.templates[template_id]

        for key, value in kwargs.items():
            if hasattr(template, key):
                setattr(template, key, value)

        template.updated_at = datetime.now().isoformat()
        template.version += 1
        self._save_templates()

        return template

    def create_version(
        self,
        template_id: str,
        updated_by: str,
        changelog: str,
        **updates,
    ) -> Template | None:
        """Create new version of template."""
        if template_id not in self.templates:
            return None

        parent = self.templates[template_id]
        new_id = f"{template_id}_v{parent.version + 1}"

        # Create new template based on parent
        new_data = asdict(parent)
        new_data.update({
            "template_id": new_id,
            "version": parent.version + 1,
            "parent_template_id": template_id,
            "changelog": changelog,
            "created_by": updated_by,
            "created_at": datetime.now().isoformat(),
            "updated_at": datetime.now().isoformat(),
            "usage_count": 0,
            "success_rate": 0.0,
        })
        new_data.update(updates)

        new_template = Template(**new_data)
        self.templates[new_id] = new_template
        self._save_templates()

        return new_template

    def delete_template(self, template_id: str) -> bool:
        if template_id in self.templates:
            del self.templates[template_id]
            self._save_templates()
            return True
        return False

    # ==================== Template Application ====================

    def apply_template_to_rencana(
        self,
        template_id: str,
        base_rencana: dict[str, Any],
    ) -> dict[str, Any]:
        """Apply template to a base rencana, merging configurations."""
        template = self.get_template(template_id)
        if not template:
            return base_rencana

        applied = base_rencana.copy()

        # Apply hook template
        if template.hook_template:
            if "enhancement" not in applied:
                applied["enhancement"] = {}
            applied["enhancement"]["recommended_hook"] = template.hook_template.get("recommended_hook", {})

        # Apply demo sequence
        if template.demo_sequence:
            if "enhancement" not in applied:
                applied["enhancement"] = {}
            applied["enhancement"]["demo_sequence"] = template.demo_sequence.get("sequence_plan", [])

        # Apply CTA template
        if template.cta_template:
            if "enhancement" not in applied:
                applied["enhancement"] = {}
            applied["enhancement"]["recommended_cta"] = template.cta_template.get("recommended_cta", {})
            applied["enhancement"]["multi_stage_cta"] = template.cta_template.get("multi_stage_cta", {})

        # Apply audio branding
        if template.audio_branding:
            if "enhancement" not in applied:
                applied["enhancement"] = {}
            applied["enhancement"]["audio_branding"] = template.audio_branding

        # Apply platform settings
        if template.platform_settings:
            if "enhancement" not in applied:
                applied["enhancement"] = {}
            applied["enhancement"]["platform_fit"] = template.platform_settings.get("platform_fit", {})
            applied["enhancement"]["trend_integration"] = template.platform_settings.get("trend_integration", {})

        # Apply psychological triggers
        if template.psychological_triggers:
            if "enhancement" not in applied:
                applied["enhancement"] = {}
            applied["enhancement"]["psychological_triggers"] = template.psychological_triggers

        # Track usage
        template.usage_count += 1
        template.updated_at = datetime.now().isoformat()
        self._save_templates()

        return applied

    def batch_apply_template(
        self,
        template_id: str,
        rencana_list: list[dict[str, Any]],
    ) -> list[dict[str, Any]]:
        """Apply template to multiple rencana."""
        return [self.apply_template_to_rencana(template_id, r) for r in rencana_list]

    # ==================== Analytics & Performance ====================

    def record_template_performance(
        self,
        template_id: str,
        video_id: str,
        metrics: dict[str, float],
    ):
        """Record performance of video created from template."""
        if template_id not in self.analytics:
            self.analytics[template_id] = {
                "total_uses": 0,
                "total_views": 0,
                "total_commission": 0.0,
                "videos": [],
            }

        analytics = self.analytics[template_id]
        analytics["total_uses"] += 1
        analytics["total_views"] += metrics.get("views", 0)
        analytics["total_commission"] += metrics.get("commission", 0.0)
        analytics["videos"].append({
            "video_id": video_id,
            "metrics": metrics,
            "recorded_at": datetime.now().isoformat(),
        })

        # Update template success rate
        if template_id in self.templates:
            template = self.templates[template_id]
            # Simple success rate: % of videos with CVR > 1%
            successful = sum(1 for v in analytics["videos"] if v["metrics"].get("cvr", 0) > 0.01)
            template.success_rate = successful / max(1, analytics["total_uses"])
            self._save_templates()

        self._save_analytics()

    def get_template_analytics(self, template_id: str) -> dict[str, Any]:
        """Get analytics for a template."""
        if template_id not in self.analytics:
            return {"message": "No analytics data"}

        analytics = self.analytics[template_id]

        # Calculate averages
        if analytics["videos"]:
            avg_views = analytics["total_views"] / analytics["total_uses"]
            avg_commission = analytics["total_commission"] / analytics["total_uses"]
            avg_cvr = sum(v["metrics"].get("cvr", 0) for v in analytics["videos"]) / len(analytics["videos"])
        else:
            avg_views = avg_commission = avg_cvr = 0

        return {
            "template_id": template_id,
            "total_uses": analytics["total_uses"],
            "avg_views": avg_views,
            "avg_commission": avg_commission,
            "avg_cvr": avg_cvr,
            "recent_videos": analytics["videos"][-10:],
        }

    def get_top_templates(self, limit: int = 10, metric: str = "usage_count") -> list[Template]:
        """Get top performing templates."""
        templates = list(self.templates.values())

        if metric == "usage_count":
            templates.sort(key=lambda t: t.usage_count, reverse=True)
        elif metric == "success_rate":
            templates.sort(key=lambda t: t.success_rate, reverse=True)
        elif metric == "performance":
            # Combined score
            for t in templates:
                t.performance_score = (
                    t.usage_count * 0.3 +
                    t.success_rate * 100 * 0.7
                )
            templates.sort(key=lambda t: t.performance_score, reverse=True)

        return templates[:limit]

    def export_template(self, template_id: str, output_path: str) -> bool:
        """Export template to JSON file for sharing."""
        template = self.get_template(template_id)
        if not template:
            return False

        data = asdict(template)
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        return True

    def import_template(self, input_path: str, new_creator: str) -> Template | None:
        """Import template from JSON file."""
        try:
            with open(input_path, 'r', encoding='utf-8') as f:
                data = json.load(f)

            # Generate new ID
            new_id = f"imported_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
            data["template_id"] = new_id
            data["created_by"] = new_creator
            data["created_at"] = datetime.now().isoformat()
            data["updated_at"] = datetime.now().isoformat()
            data["version"] = 1
            data["usage_count"] = 0
            data["success_rate"] = 0.0
            data["parent_template_id"] = None

            template = Template(**data)
            self.templates[new_id] = template
            self._save_templates()
            return template
        except Exception as e:
            print(f"Import error: {e}")
            return None


def generate_template_library_html(
    manager: TemplateManager,
    output_path: str,
) -> str:
    """Generate HTML template library page."""

    templates = manager.list_templates(sort_by="performance")

    html = """
    <!DOCTYPE html>
    <html lang="id">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Template Library</title>
        <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f5f7fa; color: #333; }
            .container { max-width: 1200px; margin: 0 auto; padding: 20px; }
            .header { background: linear-gradient(135deg, #8e44ad, #9b59b6); color: white; padding: 30px; border-radius: 12px; margin-bottom: 30px; }
            .header h1 { font-size: 28px; margin-bottom: 10px; }
            .filters { display: flex; gap: 15px; margin-bottom: 20px; flex-wrap: wrap; }
            .filter-btn { background: white; border: 1px solid #ddd; padding: 8px 16px; border-radius: 20px; cursor: pointer; }
            .filter-btn.active { background: #8e44ad; color: white; border-color: #8e44ad; }
            .template-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(350px, 1fr)); gap: 20px; }
            .template-card { background: white; border-radius: 12px; padding: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); transition: transform 0.2s; }
            .template-card:hover { transform: translateY(-4px); box-shadow: 0 8px 24px rgba(0,0,0,0.12); }
            .template-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 15px; }
            .template-name { font-size: 18px; font-weight: 700; color: #2c3e50; }
            .template-category { background: #8e44ad; color: white; padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 600; }
            .template-meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 15px 0; padding: 15px; background: #f5f7fa; border-radius: 8px; }
            .meta-item { text-align: center; }
            .meta-value { font-size: 20px; font-weight: 700; color: #8e44ad; }
            .meta-label { font-size: 11px; color: #7f8c8d; text-transform: uppercase; }
            .template-description { color: #555; font-size: 13px; margin-bottom: 15px; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
            .template-tags { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 15px; }
            .tag { background: #ecf0f1; color: #2c3e50; padding: 3px 8px; border-radius: 4px; font-size: 11px; }
            .template-actions { display: flex; gap: 10px; }
            .btn { padding: 8px 16px; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer; border: none; }
            .btn-primary { background: #8e44ad; color: white; }
            .btn-secondary { background: #ecf0f1; color: #2c3e50; }
            .version-badge { background: #3498db; color: white; padding: 2px 8px; border-radius: 4px; font-size: 10px; }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>📚 Template Library</h1>
                <p>Winning formats untuk batch production</p>
            </div>

            <div class="filters">
                <button class="filter-btn active" data-filter="all">Semua</button>
                <button class="filter-btn" data-filter="fashion">Fashion</button>
                <button class="filter-btn" data-filter="skincare">Skincare</button>
                <button class="filter-btn" data-filter="electronics">Electronics</button>
                <button class="filter-btn" data-filter="home">Rumah Tangga</button>
            </div>

            <div class="template-grid" id="templateGrid">
    """

    if not templates:
        html += """
                <div style="grid-column: 1/-1; text-align: center; padding: 60px; color: #95a5a6;">
                    <p>Belum ada template. Buat dari rencana yang performa bagus!</p>
                </div>
        """
    else:
        for template in templates:
            html += f"""
                <div class="template-card" data-category="{template.category}">
                    <div class="template-header">
                        <div>
                            <div class="template-name">{template.name}</div>
                            <span class="version-badge">v{template.version}</span>
                        </div>
                        <span class="template-category">{template.category}</span>
                    </div>

                    <div class="template-description">{template.description or 'Tidak ada deskripsi'}</div>

                    <div class="template-tags">
                        {''.join(f'<span class="tag">{tag}</span>' for tag in template.tags[:5])}
                    </div>

                    <div class="template-meta">
                        <div class="meta-item">
                            <div class="meta-value">{template.usage_count}</div>
                            <div class="meta-label">Digunakan</div>
                        </div>
                        <div class="meta-item">
                            <div class="meta-value">{template.success_rate:.0%}</div>
                            <div class="meta-label">Success Rate</div>
                        </div>
                        <div class="meta-item">
                            <div class="meta-value">{template.performance_metrics.get('avg_cvr', 0):.1%}</div>
                            <div class="meta-label">Avg CVR</div>
                        </div>
                    </div>

                    <div class="template-actions">
                        <button class="btn btn-primary" onclick="applyTemplate('{template.template_id}')">Apply</button>
                        <button class="btn btn-secondary" onclick="viewTemplate('{template.template_id}')">Detail</button>
                    </div>
                </div>
            """

    html += """
            </div>
        </div>

        <script>
            document.querySelectorAll('.filter-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    const filter = btn.dataset.filter;
                    document.querySelectorAll('.template-card').forEach(card => {
                        if (filter === 'all' || card.dataset.category === filter) {
                            card.style.display = 'block';
                        } else {
                            card.style.display = 'none';
                        }
                    });
                });
            });

            function applyTemplate(id) {
                alert('Apply template: ' + id);
            }
            function viewTemplate(id) {
                alert('View template: ' + id);
            }
        </script>
    </body>
    </html>
    """

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, 'w', encoding='utf-8') as f:
        f.write(html)

    return output_path


if __name__ == "__main__":
    print("=" * 60)
    print("TEMPLATE MANAGER - TEST")
    print("=" * 60)

    manager = TemplateManager("/tmp/template_test")

    # Create template from mock rencana
    mock_rencana = {
        "enhancement": {
            "recommended_hook": {"text": "TUNGGU 3 DETIK!", "score": 0.95},
            "demo_sequence": {"quality_score": 0.88},
            "recommended_cta": {"text": "BELI SEKARANG!", "score": 0.92},
        }
    }

    template = manager.create_template_from_rencana(
        template_id="tmpl_fashion_001",
        name="Fashion Viral Template",
        rencana=mock_rencana,
        created_by="user_001",
        category="fashion",
        performance_metrics={"avg_cvr": 0.035, "avg_commission": 500000},
    )

    print(f"Created template: {template.name} ({template.template_id})")

    # Record performance
    manager.record_template_performance("tmpl_fashion_001", "vid_001", {"views": 50000, "cvr": 0.04, "commission": 600000})
    manager.record_template_performance("tmpl_fashion_001", "vid_002", {"views": 30000, "cvr": 0.025, "commission": 300000})

    # Get analytics
    analytics = manager.get_template_analytics("tmpl_fashion_001")
    print(f"\nAnalytics: {analytics}")

    # Get top templates
    top = manager.get_top_templates(5)
    print(f"\nTop templates: {len(top)}")
    for t in top:
        print(f"  {t.name}: usage={t.usage_count}, success={t.success_rate:.0%}")
