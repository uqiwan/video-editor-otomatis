"""UI/UX Design System for "Meja Kerja Profesional" - Calming, Minimalist, Professional."""

# Color Palette - Calming Professional
DESIGN_SYSTEM = {
    "colors": {
        # Backgrounds (Light Mode)
        "bg": "#F9FAFB",
        "bg-secondary": "#F3F4F6",
        "panel": "#FFFFFF",
        "card": "#FFFFFF",
        "card-hover": "#F8FAFC",

        # Dark Mode
        "bg-dark": "#0F172A",
        "bg-secondary-dark": "#1E293B",
        "panel-dark": "#1E293B",
        "card-dark": "#334155",

        # Text
        "text-primary": "#1F2937",
        "text-secondary": "#6B7280",
        "text-muted": "#9CA3AF",
        "text-white": "#FFFFFF",

        # Dark Mode Text
        "text-primary-dark": "#F9FAFB",
        "text-secondary-dark": "#D1D5DB",
        "text-muted-dark": "#9CA3AF",

        # Accents
        "primary": "#4F46E5",
        "primary-hover": "#4338CA",
        "success": "#10B981",
        "success-hover": "#059669",
        "warning": "#F59E0B",
        "warning-hover": "#D97706",
        "danger": "#EF4444",
        "danger-hover": "#DC2626",
        "info": "#3B82F6",

        # Interactive
        "border": "#E5E7EB",
        "border-dark": "#374151",
        "focus-ring": "#6366F1",

        # Status
        "status-sync": "#10B981",
        "status-warning": "#F59E0B",
        "status-error": "#EF4444",
    },
    "typography": {
        "font-family": "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        "h1": {"size": 24, "weight": 700, "line": 32},
        "h2": {"size": 20, "weight": 600, "line": 28},
        "h3": {"size": 18, "weight": 600, "line": 24},
        "body": {"size": 15, "weight": 400, "line": 24},
        "small": {"size": 13, "weight": 400, "line": 20},
        "xsmall": {"size": 11, "weight": 400, "line": 16},
        "mono": {"size": 12, "weight": 400, "line": 18, "family": "Monaco, Consolas, monospace"},
    },
    "spacing": {
        "xs": 4,
        "sm": 8,
        "md": 16,
        "lg": 24,
        "xl": 32,
        "xxl": 48,
    },
    "radii": {
        "sm": 6,
        "md": 8,
        "lg": 12,
        "xl": 16,
        "full": 9999,
    },
    "shadows": {
        "sm": "0 1px 2px 0 rgba(0,0,0,0.05)",
        "md": "0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06)",
        "lg": "0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)",
        "xl": "0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)",
    },
    "animations": {
        "ease": "cubic-bezier(0.4, 0, 0.2, 1)",
        "fast": "0.15s",
        "normal": "0.2s",
        "slow": "0.3s",
    },
}

# Layout Specifications
LAYOUT_SPEC = {
    "header": {
        "height": 64,
        "padding": "0 24px",
        "background": "transparent",
        "shadow": "none",
    },
    "panels": {
        "media_width": "35%",
        "preview_width": "55%",
        "timeline_height": "45%",
        "gap": 24,
    },
    "media_panel": {
        "background": "var(--bg)",
        "padding": "24px",
    },
    "preview_panel": {
        "background": "var(--bg)",
        "padding": "24px",
        "position": "relative",
    },
    "timeline_panel": {
        "background": "var(--bg)",
        "padding": "24px",
    },
}

# Component Specifications
COMPONENTS = {
    "button": {
        "padding": "10px 20px",
        "border_radius": "8px",
        "font_size": "15px",
        "font_weight": 600,
        "transition": "all 0.2s ease",
        "variants": {
            "primary": {
                "bg": "var(--primary)",
                "color": "var(--text-white)",
                "hover": "var(--primary-hover)",
            },
            "secondary": {
                "bg": "var(--bg-secondary)",
                "color": "var(--text-primary)",
                "border": "1px solid var(--border)",
                "hover": "var(--bg)",
            },
            "outline": {
                "bg": "transparent",
                "color": "var(--primary)",
                "border": "2px solid var(--primary)",
                "hover": "rgba(79, 70, 229, 0.1)",
            },
            "danger": {
                "bg": "var(--danger)",
                "color": "var(--text-white)",
                "hover": "var(--danger-hover)",
            },
        },
    },
    "input": {
        "padding": "10px 14px",
        "border_radius": "8px",
        "font_size": "15px",
        "border_width": "1px",
        "transition": "all 0.2s ease",
    },
    "card": {
        "background": "var(--card)",
        "border_radius": "12px",
        "border": "1px solid var(--border)",
        "shadow": "var(--shadows-md)",
        "padding": "20px",
        "transition": "transform 0.2s ease, box-shadow 0.2s ease",
        "hover": {
            "transform": "translateY(-2px)",
            "shadow": "var(--shadows-lg)",
        },
    },
    "dropzone": {
        "border_style": "dashed 2px var(--border)",
        "border_radius": "12px",
        "min_height": 200,
        "hover_border": "2px solid var(--primary)",
        "hover_bg": "rgba(79, 70, 229, 0.05)",
        "transition": "all 0.2s ease",
    },
    "badge": {
        "padding": "4px 10px",
        "border_radius": "9999px",
        "font_size": "11px",
        "font_weight": 600,
        "variants": {
            "success": "rgba(16, 185, 129, 0.1)",
            "warning": "rgba(245, 158, 11, 0.1)",
            "danger": "rgba(239, 68, 68, 0.1)",
            "info": "rgba(59, 130, 246, 0.1)",
        },
    },
}
