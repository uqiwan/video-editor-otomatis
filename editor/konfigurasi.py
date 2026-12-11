"""Konfigurasi default dan pemuatan override pengaturan proyek."""

from dataclasses import asdict, dataclass, field
import os
from typing import Any

FOLDER_UTAMA = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOLDER_MEDIA_DEFAULT = os.path.expanduser("~/Documents/AffiliateMedia")
FOLDER_BANK_FOOTAGE_DEFAULT = os.path.join(FOLDER_MEDIA_DEFAULT, "01 Bank Footage")
FOLDER_WORKSPACE_DEFAULT = os.path.join(FOLDER_MEDIA_DEFAULT, "02 Workspace Proyek")
FOLDER_OUTPUT_DEFAULT = os.path.join(FOLDER_MEDIA_DEFAULT, "03 Siap Upload")
FOLDER_LAPORAN_BATCH_DEFAULT = os.path.join(FOLDER_MEDIA_DEFAULT, "04 laporan batch")
FOLDER_SFX_DEFAULT = os.path.join(FOLDER_MEDIA_DEFAULT, "media/SFX")
FOLDER_BGM_DEFAULT = os.path.join(FOLDER_MEDIA_DEFAULT, "media/BGM")


def _folder_dapat_ditulis(path: str) -> bool:
    return bool(path) and os.path.isdir(path) and os.access(path, os.W_OK)


def resolusi_workspace_default() -> str:
    env_ws = os.environ.get("EDITOR_WORKSPACE", "").strip()
    if env_ws:
        return os.path.abspath(os.path.expanduser(env_ws))
    if _folder_dapat_ditulis(FOLDER_WORKSPACE_DEFAULT):
        return FOLDER_WORKSPACE_DEFAULT
    return FOLDER_UTAMA


def resolusi_output_default() -> str | None:
    env_out = os.environ.get("EDITOR_OUTPUT_DIR", "").strip()
    if env_out:
        return os.path.abspath(os.path.expanduser(env_out))
    if _folder_dapat_ditulis(FOLDER_OUTPUT_DEFAULT):
        return FOLDER_OUTPUT_DEFAULT
    return None


def resolusi_laporan_batch_default(folder_utama: str | None = None) -> str:
    env_lap = os.environ.get("EDITOR_BATCH_REPORT_DIR", "").strip()
    if env_lap:
        return os.path.abspath(os.path.expanduser(env_lap))
    if _folder_dapat_ditulis(FOLDER_LAPORAN_BATCH_DEFAULT) and (
        folder_utama is None
        or os.path.abspath(folder_utama) == os.path.abspath(FOLDER_WORKSPACE_DEFAULT)
    ):
        return FOLDER_LAPORAN_BATCH_DEFAULT
    return os.path.join(
        os.path.abspath(folder_utama or resolusi_workspace_default()),
        "_laporan_batch",
    )

EKSTENSI_AUDIO = (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac")
EKSTENSI_VIDEO = (".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v")

VERSI_SKEMA_RENCANA = 2
VERSI_CACHE_TRANSKRIP = 2
VERSI_CACHE_ADEGAN = 1
VERSI_CACHE_FRAME = 1
VERSI_CACHE_FITUR = 1
VERSI_CACHE_CLIP = 1
VERSI_CACHE_PEMAHAMAN = 5
VERSI_CACHE_POTONGAN = 1

PROMPT_PRODUK = [
    "a close-up photo of a product",
    "a hand holding a product up to the camera",
    "a product being used or demonstrated",
    "a product package on a table, the product is the main subject",
    "a clear detailed shot of the product showing its features",
]
PROMPT_BUKAN_PRODUK = [
    "a person's face talking to the camera with no product",
    "a blurry frame",
    "a black screen or a white screen",
    "an empty room or landscape with no product",
    "text on a plain background",
    "a blurry transition between two scenes",
]
PROMPT_KEJUT = [
    "an amazing dramatic shocking moment",
    "a dramatic before and after transformation result",
    "an extreme close-up with vivid colors and impressive detail",
    "an eye-catching product demonstration with splash, sparks or fast motion",
    "hands actively demonstrating or testing a product feature with clear movement",
    "a satisfying wow moment that makes people stop scrolling",
]
PROMPT_BIASA = [
    "a boring plain static scene",
    "a dull empty background",
    "a dark blurry frame",
    "a person standing still talking",
]

PROMPT_JENIS_BIDIKAN = {
    "wide": "a full-body wide angle photo showing a person standing in a room from head to toe",
    "medium": "a medium upper-body or tabletop shot showing an item clearly in frame",
    "close-up": "a close-up photo of hands touching fabric, pocket, zipper, stitching, or product detail",
    "action": "an active motion shot of hands opening, pulling, stretching, or moving something fast",
}

PROMPT_ISI_ADEGAN = {
    "produk_dikenakan_model": "a person wearing or modeling the clothing or product on their body",
    "produk_tanpa_orang": "a product displayed alone on a hanger, table, or rack with no person wearing it",
    "detail_bahan_jahitan": "a close-up view of fabric weave, material texture, seam, or stitching detail",
    "ukuran_pengukuran": "showing garment size, waist stretch, measuring tape, or size fit on body",
    "tampak_keseluruhan": "a complete overall outfit view showing how the full product looks neatly styled",
}

PROMPT_BUKTI_GENERIK = {
    "bahan": "a close-up showing fabric material texture, softness, drape, or thickness",
    "jahitan": "a close-up showing neat strong garment stitching and seam durability",
    "ukuran": "showing product size variation, fit on body, or roomy sizing",
    "lebar_pinggang": "showing waistband stretch, waist width, or comfortable waist fit",
    "dikenakan_model": "a model wearing the product while moving, squatting, or walking comfortably",
    "detail_produk": "a detailed shot of product pockets, zipper, buttons, or construction features",
    "tampilan_keseluruhan": "a full neat appearance showing stylish formal silhouette",
    "ajakan_pembelian": "a clear attractive product hero shot suitable for call to action",
    "brand_kemasan": "a product in branded packaging with printed brand text, logo, hangtag, or nametag clearly visible",
}

PROMPT_BRAND_KEMASAN = [
    "a product in branded packaging with visible brand logo and printed text",
    "a product with a clearly visible brand hangtag, nametag, or woven brand label",
    "branded plastic bag or box packaging showing the product brand name",
]

PROMPT_SARING_KUALITAS = {
    "jelas": "a sharp clear well-lit photo with the product clearly visible as the main subject",
    "informatif": "an informative demonstration clearly showing product quality, texture, fit, or function",
    "wajah_tanpa_produk": "a person's face talking closely to the camera without showing any product",
    "kosong": "an empty plain wall, floor, blank background, or black frame with no product",
    "buram": "a very blurry out-of-focus motion-smeared frame",
}


PRESET_KATEGORI_PRODUK: dict[str, dict[str, Any]] = {
    "umum": {
        "kategori_produk": "Umum",
        "daftar_bukti": ["tampilan_keseluruhan", "detail_produk", "bahan", "ajakan_pembelian", "brand_kemasan"],
    },
    "fashion": {
        "kategori_produk": "Fashion & Pakaian",
        "daftar_bukti": [
            "tampilan_keseluruhan", "dikenakan_model", "bahan",
            "jahitan", "ukuran", "lebar_pinggang", "brand_kemasan",
        ],
    },
    "skincare": {
        "kategori_produk": "Skincare & Kecantikan",
        "daftar_bukti": [
            "brand_kemasan", "detail_produk", "bahan",
            "dikenakan_model", "tampilan_keseluruhan", "ajakan_pembelian",
        ],
    },
    "elektronik": {
        "kategori_produk": "Elektronik & Gadget",
        "daftar_bukti": [
            "tampilan_keseluruhan", "detail_produk", "brand_kemasan",
            "dikenakan_model", "ajakan_pembelian",
        ],
    },
    "rumah_tangga": {
        "kategori_produk": "Rumah Tangga",
        "daftar_bukti": [
            "tampilan_keseluruhan", "detail_produk", "bahan",
            "ukuran", "brand_kemasan", "ajakan_pembelian",
        ],
    },
}


BOBOT_KRITERIA_PERAN = {
    "Hook": {
        "daya_tarik": 0.34,
        "gerakan": 0.28,
        "kejelasan": 0.18,
        "narasi": 0.10,
        "bukti": 0.06,
        "informasi": 0.04,
        "penalti_ulang": 0.45,
    },
    "Masalah": {
        "narasi": 0.26,
        "kejelasan": 0.20,
        "daya_tarik": 0.18,
        "gerakan": 0.14,
        "informasi": 0.12,
        "bukti": 0.10,
        "penalti_ulang": 0.45,
    },
    "Solusi": {
        "kejelasan": 0.24,
        "bukti": 0.22,
        "daya_tarik": 0.18,
        "narasi": 0.18,
        "informasi": 0.10,
        "gerakan": 0.08,
        "penalti_ulang": 0.45,
    },
    "Bukti": {
        "bukti": 0.32,
        "informasi": 0.20,
        "kejelasan": 0.20,
        "narasi": 0.15,
        "daya_tarik": 0.08,
        "gerakan": 0.05,
        "penalti_ulang": 0.45,
    },
    "Keinginan": {
        "daya_tarik": 0.24,
        "kejelasan": 0.22,
        "narasi": 0.20,
        "bukti": 0.16,
        "gerakan": 0.10,
        "informasi": 0.08,
        "penalti_ulang": 0.45,
    },
    "CTA": {
        "kejelasan": 0.30,
        "bukti": 0.28,
        "daya_tarik": 0.20,
        "narasi": 0.12,
        "informasi": 0.06,
        "gerakan": 0.04,
        "penalti_ulang": 0.45,
    },
}


@dataclass
class Konfigurasi:
    """Pengaturan utama pipeline editor (default identik dengan edit_legacy.py)."""

    # Dimensi output
    lebar: int = 1080
    tinggi: int = 1920
    fps: int = 30

    # Ritme potongan (batas & fallback, plus parameter segmentasi dinamis Tahap 2)
    durasi_normal: float = 3.0
    durasi_maks: float = 5.0
    durasi_padat: float = 2.5
    ambang_padat: float = 3.0
    durasi_min: float = 1.5
    rentang_slot_min: float = 1.2
    rentang_slot_maks: float = 5.0
    durasi_hook_min: float = 1.0
    durasi_hook_maks: float = 3.0
    jeda_klausa_min: float = 0.22

    # Narasi & model AI
    bahasa: str = "id"
    terjemahkan: bool = True
    model_whisper: str = "small"
    whisper_backend: str = "openai-whisper"
    model_clip: str = "openai/clip-vit-base-patch32"
    path_kata_kunci: str = field(default_factory=lambda: os.path.join(FOLDER_UTAMA, "kata_kunci.json"))
    gunakan_llm: bool = False
    llm_api_key_env: str = "OPENAI_API_KEY"
    llm_model: str = "gpt-4o-mini"

    # Efek suara
    volume_sfx_awal: float = 0.9
    volume_sfx_transisi: float = 0.5
    sfx_maju: float = 0.08

    # Zoom
    zoom_maks: float = 0.15
    zoom_hook: float = 0.22

    # Pemilihan adegan (legacy + Tahap 4)
    step_sampel: float = 0.5
    margin_transisi: float = 0.5
    batas_adegan_panjang: float = 8.0
    slowmo_maks: float = 1.35
    bobot_produk: float = 0.45
    bobot_kualitas: float = 0.25
    bobot_narasi: float = 0.30
    penalti_rata: float = 0.15
    ambang_produk_rel: float = 0.6
    ambang_penalti_embedding: float = 0.85
    penalti_closeup_berturut: float = 0.25
    penalti_bidikan_berturut: float = 0.35
    penalti_hook_closeup_lambat: float = 0.22
    ambang_gerak_hook_min: float = 0.40
    penalti_hook_statis: float = 0.35
    bonus_hook_atraktif: float = 0.12
    ambang_bukti_terpenuhi: float = 0.42
    jumlah_kandidat_alternatif: int = 3

    # Pemahaman footage (Tahap 3)
    ambang_mirip_embedding: float = 0.95
    ambang_wajah_tanpa_produk: float = 0.55
    ambang_kosong_clip: float = 0.45
    ambang_bukti_menonjol: float = 0.45
    bobot_ref_produk: float = 0.35

    # Overlay teks & CTA ikon (Tahap 5)
    hook_text_aktif: bool = True
    hook_text_durasi_maks: float = 3.0
    hook_text_kata_maks: int = 8
    hook_warna_tekanan: str = "kuning"  # "kuning" | "merah"
    hook_ketik_durasi: float = 1.05
    hook_ketik_interval_sfx: float = 0.055
    cta_aktif: bool = True
    cta_durasi_min: float = 2.5
    cta_text_default: str = "Cek keranjang kiri bawah sekarang!"
    cta_ikon_y_bawah: int = 1480
    subtitle_aktif: bool = False
    subtitle_margin_bawah: int = 430
    subtitle_ukuran_font: int = 58
    subtitle_maks_kata_baris: int = 4
    font_overlay: str = ""

    # Audio BGM & loudness (Tahap 5)
    bgm_aktif: bool = True
    bgm_folder: str = field(default_factory=lambda: FOLDER_BGM_DEFAULT if os.path.isdir(FOLDER_BGM_DEFAULT) else os.path.join(FOLDER_UTAMA, "bgm"))
    bgm_volume: float = 0.22
    bgm_fade_in: float = 0.5
    bgm_fade_out: float = 1.2
    target_lufs: float = -14.0
    sfx_padat_interval: int = 2
    sfx_padat_skala_volume: float = 0.55
    volume_sfx_ketik: float = 0.24
    volume_sfx_ting: float = 0.36

    # Kualitas render, bingkai & akselerasi paralel (Tahap 6)
    mode_bingkai: str = "crop"  # "crop" | "blur" | "crop_produk"
    hdr_ke_sdr: bool = True
    zoom_halus: bool = True
    skala_supersample_zoom: float = 1.25
    mode_slowmo: str = "duplikat"  # "duplikat" | "interpolasi" | "hold"
    jumlah_worker_render: int = 4
    cache_potongan: bool = True

    # Deteksi adegan & ekstraksi frame
    ambang_adegan: float = 27.0
    tinggi_frame_sampel: int = 384
    kualitas_frame_sampel: int = 3
    ukuran_batch_clip: int = 48

    # Mode eksekusi & folder kerja terpisah
    algoritma: str = "baru"
    gunakan_cache: bool = True
    workspace_proyek: str | None = None
    folder_output: str | None = None

    # Prompt CLIP & bobot 7 kriteria per peran
    prompt_produk: list[str] = field(default_factory=lambda: list(PROMPT_PRODUK))
    prompt_bukan_produk: list[str] = field(default_factory=lambda: list(PROMPT_BUKAN_PRODUK))
    prompt_kejut: list[str] = field(default_factory=lambda: list(PROMPT_KEJUT))
    prompt_biasa: list[str] = field(default_factory=lambda: list(PROMPT_BIASA))
    bobot_peran: dict[str, dict[str, float]] = field(
        default_factory=lambda: {k: dict(v) for k, v in BOBOT_KRITERIA_PERAN.items()}
    )

    def snap(self, t: float) -> float:
        """Bulatkan waktu ke kelipatan 1 frame supaya video dan audio tidak bergeser."""
        return round(t * self.fps) / self.fps

    def ke_dict(self) -> dict[str, Any]:
        """Ekspor pengaturan numerik/teks utama (untuk rencana.json dan log)."""
        data = asdict(self)
        for kunci in ("prompt_produk", "prompt_bukan_produk", "prompt_kejut", "prompt_biasa"):
            data.pop(kunci, None)
        return data

    def terapkan_override(self, overrides: dict[str, Any] | None) -> list[str]:
        """Terapkan override dari proyek.json atau CLI. Mengembalikan daftar key tak dikenal."""
        if not overrides:
            return []
        tidak_dikenal = []
        for k, v in overrides.items():
            k_norm = k.lower()
            if hasattr(self, k_norm) and v is not None:
                setattr(self, k_norm, v)
            else:
                tidak_dikenal.append(k)
        return tidak_dikenal
