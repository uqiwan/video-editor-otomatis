"""Daftar exception khusus untuk paket editor."""


class EditorError(Exception):
    """Base exception untuk semua kesalahan pada proses editing."""


class ProyekError(EditorError):
    """Kesalahan terkait folder proyek, konfigurasi proyek, atau struktur berkas."""


class MediaError(EditorError):
    """Kesalahan terkait file audio atau video sumber."""


class AudioAmbiguError(MediaError):
    """Ditemukan lebih dari satu file audio dan tidak ada pilihan eksplisit."""


class FfmpegError(EditorError):
    """Kegagalan saat menjalankan perintah ffmpeg atau ffprobe."""


class RencanaError(EditorError):
    """Kesalahan saat membaca, memvalidasi, atau menulis rencana.json."""
