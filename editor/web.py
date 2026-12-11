"""Aplikasi web lokal Tahap 7 (tata letak satu layar 100vh: Media | Kontrol & Skrip | Preview 9:16 + Timeline horizontal)."""

from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
import re
import threading
import urllib.parse
from typing import Any

from .edl import (
    ambil_thumbnail_slot,
    daftar_kandidat_slot,
    ekspor_final,
    ekspor_preview_cepat,
    ganti_klip_slot,
    hapus_slot,
    kunci_slot,
    perbarui_overlay_rencana,
    pindah_slot,
    ubah_mulai_dan_durasi_slot,
    validasi_sinkron_dan_alur,
)
from .exceptions import EditorError
from .konfigurasi import (
    EKSTENSI_AUDIO,
    EKSTENSI_VIDEO,
    FOLDER_UTAMA,
    Konfigurasi,
    resolusi_output_default,
    resolusi_workspace_default,
)
from .pipeline import jalankan_pipeline
from .produksi import buat_laporan_proyek, ekspor_varian_ab, jalankan_batch
from .proyek import (
    baca_skrip_narasi,
    cari_file_media,
    daftar_folder_proyek,
    durasi_file,
    muat_rencana,
    nama_proyek_berikutnya,
    pastikan_proyek_awal,
    path_output_proyek,
    selesaikan_folder_proyek,
    simpan_rencana,
)

_EKSTENSI_SKRIP = (".txt", ".srt", ".md")

_HTML_UI = r"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Affiliate Video Editor — Studio</title>
<style>
  :root {
    /* Light Mode (Default) - Meja Kerja Profesional */
    --bg: #F9FAFB;
    --bg-secondary: #F3F4F6;
    --panel: #FFFFFF;
    --card: #FFFFFF;
    --border: #E5E7EB;
    --text: #1F2937;
    --text-secondary: #6B7280;
    --text-muted: #9CA3AF;
    --text-white: #FFFFFF;

    --accent: #4F46E5;
    --accent-hover: #4338CA;
    --accent-light: rgba(79, 70, 229, 0.05);
    --success: #10B981;
    --success-light: rgba(16, 185, 129, 0.1);
    --warning: #F59E0B;
    --warning-light: rgba(245, 158, 11, 0.1);
    --danger: #EF4444;
    --danger-light: rgba(239, 68, 68, 0.1);
    --info: #3B82F6;
    --blue: #3b82f6;
    --green: #22c55e;
    --red: #ef4444;
    --amber: #f59e0b;

    /* Role Colors */
    --role-hook: #DC2626;
    --role-hook-light: rgba(220, 38, 38, 0.1);
    --role-masalah: #D97706;
    --role-masalah-light: rgba(217, 119, 6, 0.1);
    --role-solusi: #059669;
    --role-solusi-light: rgba(5, 150, 105, 0.1);
    --role-bukti: #2563EB;
    --role-bukti-light: rgba(37, 99, 235, 0.1);
    --role-keinginan: #7C3AED;
    --role-keinginan-light: rgba(124, 58, 237, 0.1);
    --role-cta: #BE185D;
    --role-cta-light: rgba(190, 24, 93, 0.1);

    /* Spacing (8px system) */
    --space-xs: 4px;
    --space-sm: 8px;
    --space-md: 16px;
    --space-lg: 24px;
    --space-xl: 32px;

    /* Shadows */
    --shadow-sm: 0 1px 2px 0 rgba(0,0,0,0.05);
    --shadow-md: 0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06);
    --shadow-lg: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05);

    /* Muted for compat */
    --muted: #9CA3AF;
  }

  /* Dark Mode Override */
  [data-theme="dark"] {
    --bg: #0F172A;
    --bg-secondary: #1E293B;
    --panel: #1E293B;
    --card: #334155;
    --border: #374151;
    --text: #F9FAFB;
    --text-secondary: #D1D5DB;
    --text-muted: #9CA3AF;
    --text-white: #FFFFFF;
    --accent: #6366F1;
    --accent-hover: #818CF8;
    --accent-light: rgba(99, 102, 241, 0.05);
    --success: #10B981;
    --warning: #F59E0B;
    --danger: #EF4444;
    --muted: #9CA3AF;
  }
  * { box-sizing: border-box; }
  html, body {
    height: 100%; margin: 0; overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg); color: var(--text); font-size: 14px;
    line-height: 1.5;
  }
  .app-shell { display: flex; flex-direction: column; height: 100vh; width: 100vw; }

  header {
    height: 50px; flex: 0 0 50px;
    background: var(--panel); border-bottom: 1px solid var(--border);
    padding: 0 14px;
    display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px;
    box-shadow: var(--shadow-sm); z-index: 100;
  }
  .h-left { display: flex; align-items: center; gap: 6px; min-width: 0; justify-self: start; }
  .h-center { display: flex; align-items: center; justify-content: center; gap: 6px; min-width: 0; justify-self: center; }
  .h-right { display: flex; align-items: center; gap: 6px; min-width: 0; justify-self: end; }
  .brand { font-weight: 700; font-size: 14px; white-space: nowrap; display: flex; align-items: center; gap: 6px; }
  .pill {
    font-size: 11px; padding: 3px 9px; border-radius: 999px; font-weight: 600;
    background: var(--bg-secondary); border: 1px solid var(--border); white-space: nowrap;
  }
  .pill.ok { background: var(--success-light); color: var(--success); border-color: var(--success); }
  .pill.warn { background: var(--warning-light); color: var(--warning); border-color: var(--warning); }
  .pill.error { background: var(--danger-light); color: var(--danger); border-color: var(--danger); }
  .pill.blue { background: var(--info); color: #fff; border-color: var(--info); }

  select, input[type=text], input[type=number], textarea {
    background: var(--bg); color: var(--text); border: 1px solid var(--border);
    border-radius: 7px; padding: 5px 8px; font-size: 12px; font-family: inherit;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  select:focus, input:focus, textarea:focus {
    outline: none; border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-light);
  }
  textarea { resize: none; line-height: 1.4; }

  .lbl {
    display: block; font-size: 10px; font-weight: 600; color: var(--text-muted);
    margin-bottom: 2px; text-transform: uppercase; letter-spacing: 0.04em;
  }
  .inline-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .inline-checkbox { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; cursor: pointer; }
  input[type=checkbox] { width: 14px; height: 14px; cursor: pointer; accent-color: var(--accent); }

  button {
    border: 1px solid var(--border); background: var(--bg-secondary); color: var(--text);
    border-radius: 7px; padding: 5px 10px; font-size: 12px; font-weight: 600;
    cursor: pointer; white-space: nowrap; transition: all 0.15s ease; font-family: inherit;
  }
  button:hover:not(:disabled) { border-color: var(--accent); }
  button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  button:disabled { opacity: 0.5; cursor: not-allowed; }

  button.primary { background: var(--accent); color: var(--text-white); border-color: var(--accent); }
  button.primary:hover:not(:disabled) { background: var(--accent-hover); border-color: var(--accent-hover); }
  button.success, button.green { background: var(--success); color: var(--text-white); border-color: var(--success); }
  button.blue { background: var(--info); color: var(--text-white); border-color: var(--info); }
  button.danger { background: var(--danger-light); color: var(--danger); border-color: var(--danger); }
  button.danger:hover:not(:disabled) { background: var(--danger); color: var(--text-white); }
  button.locked { background: var(--warning-light); color: var(--warning); border-color: var(--warning); }
  button.mini { padding: 4px 8px; font-size: 11px; }
  button.mini.icon { width: 28px; height: 28px; padding: 4px; display: inline-flex; align-items: center; justify-content: center; }

  /* ============================================================
     LAYOUT UTAMA - 2 Kolom: Kiri (Area Kerja ~72%) | Kanan (Preview ~28%)
     Kiri dibagi 2 baris: Atas (2 kolom: Media + Kontrol), Bawah (Timeline penuh)
     ============================================================ */
  .studio-grid {
    flex: 1 1 auto; min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 2.5fr) minmax(280px, 1fr); /* ~72% | ~28% */
    grid-template-rows: 1fr;
    gap: 12px; padding: 12px;
  }

  /* Kolom Kiri (Area Kerja) - 2 Baris */
  .left-column {
    grid-column: 1;
    display: grid;
    grid-template-rows: minmax(0, 1fr) minmax(500px, 0.8fr); /* Atas fleksibel, Bawah timeline TINGGI 500px+ */
    gap: 12px;
    min-height: 0;
  }

  /* Baris Atas Kiri - 2 Kolom: Media (Kiri) + Kontrol (Kanan) */
  .top-row {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); /* Media lebih lebar */
    gap: 12px;
    min-height: 0;
  }

  /* Panel Preview Kanan - Penuh Tinggi */
  .p-preview {
    grid-column: 2;
    grid-row: 1;
    display: flex; flex-direction: column;
    gap: 12px; min-height: 0;
  }

  /* Panel Media - Kolom Kiri Atas */
  .p-media { grid-column: 1; grid-row: 1; }

  /* Panel Kontrol - Kolom Kanan Atas */
  .p-kontrol { grid-column: 2; grid-row: 1; }

  /* Timeline - Baris Bawah, membentang penuh lebar kolom kiri */
  .p-timeline {
    grid-column: 1 / -1; /* membentang 2 kolom */
    grid-row: 2;
    min-height: 520px; /* Tinggi 520px untuk muat kartu 480px + header + gap */
    overflow: visible; /* Pastikan tidak memotong konten */
  }

  /* Panel base */
  .panel {
    background: var(--panel); border: 1px solid var(--border); border-radius: 10px;
    padding: 10px 12px; display: flex; flex-direction: column; min-height: 0; min-width: 0;
    box-shadow: var(--shadow-sm);
  }

  /* Media panel: Import+ di atas, teks petunjuk kecil di tengah, 3 kotak Audio/Video/Text di bawah */
  .media-dropzone {
    flex: 1 1 auto; min-height: 0; position: relative;
    border: 1.5px dashed var(--border); border-radius: 10px;
    background: var(--bg-secondary); display: flex; flex-direction: column;
    overflow: hidden; transition: border-color .15s, background .15s;
  }
  .media-dropzone:hover, .media-dropzone.drag-over {
    border-color: var(--accent); background: var(--accent-light);
  }
  .media-empty {
    flex: 1 1 auto; display: flex; flex-direction: column;
    align-items: center; justify-content: center; text-align: center;
    padding: 12px; gap: 6px; cursor: pointer;
  }
  .media-empty-title {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    font-size: 16px; font-weight: 700; color: var(--text);
  }
  .media-empty-plus {
    display: inline-flex; align-items: center; justify-content: center;
    width: 24px; height: 24px; border-radius: 6px;
    border: 1.5px solid var(--text-muted); font-size: 16px; line-height: 1; color: var(--accent);
  }
  .media-empty-sub { font-size: 11px; color: var(--text-muted); max-width: 230px; line-height: 1.35; }
  .import-actions { display: flex; gap: 6px; margin-top: 2px; }
  .import-pick-btn {
    background: var(--panel); border: 1px solid var(--border); border-radius: 6px;
    padding: 4px 10px; font-size: 11px; font-weight: 600; color: var(--accent); cursor: pointer;
  }
  .import-pick-btn:hover { background: var(--accent); border-color: var(--accent); color: var(--text-white); }

  .media-explorer { flex: 1 1 auto; min-height: 0; display: none; flex-direction: column; padding: 6px; gap: 6px; }
  .media-explorer-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    font-size: 10px; color: var(--accent); background: var(--accent-light);
    border: 1px solid var(--border); border-radius: 6px; padding: 4px 8px; flex-shrink: 0;
  }
  .explorer-actions { display: flex; align-items: center; gap: 4px; }
  .media-list { flex: 1 1 auto; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; padding-right: 2px; }
  .media-item {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    background: var(--panel); border: 1px solid var(--border); border-radius: 6px;
    padding: 4px 8px; font-size: 11px;
  }
  .media-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
  .media-tag { font-size: 10px; padding: 1px 5px; border-radius: 4px; background: var(--accent-light); color: var(--accent); font-weight: 700; }

  .media-hint-mid {
    font-size: 10px; color: var(--text-muted); text-align: center;
    margin: 5px 0 4px; flex-shrink: 0; line-height: 1.2;
  }
  .cat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; flex-shrink: 0; }
  .cat-tile {
    display: flex; flex-direction: column; justify-content: space-between;
    background: var(--bg-secondary); border: 1px solid var(--border); border-radius: 8px;
    padding: 6px 7px; gap: 4px; transition: border-color .15s, background .15s;
  }
  .cat-tile:hover { border-color: var(--accent); background: var(--accent-light); }
  .cat-top { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
  .cat-label { font-size: 11px; font-weight: 700; color: var(--text); }
  .cat-badge { font-size: 10px; color: var(--text-muted); font-weight: 600; }
  .cat-actions { display: flex; gap: 4px; }
  .cat-btn {
    flex: 1; display: inline-flex; align-items: center; justify-content: center;
    background: var(--panel); border: 1px solid var(--border); border-radius: 5px;
    padding: 3px 4px; font-size: 10px; font-weight: 600; color: var(--accent); cursor: pointer; white-space: nowrap;
  }
  .cat-btn:hover { background: var(--accent); border-color: var(--accent); color: var(--text-white); }

  /* Kontrol + Skrip panel (Kolom Tengah) */
  .kontrol-form { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 8px; margin-bottom: 6px; flex-shrink: 0; }
  .full-span { grid-column: 1 / 3; }
  .skrip-box { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; border-top: 1px solid var(--border); padding-top: 6px; }
  .skrip-area { flex: 1 1 auto; min-height: 48px; width: 100%; }
  .kontrol-bottom-note {
    font-size: 10px; color: var(--text-muted); text-align: center;
    margin-top: 5px; padding-top: 4px; border-top: 1px dashed var(--border); flex-shrink: 0;
  }

  /* Preview Sisi Kanan Full Height (~33% lebar layar) */
  .p-preview { display: flex; flex-direction: column; gap: 12px; min-height: 0; }

  .preview-top-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    flex-shrink: 0;
  }

  .preview-status-badge {
    position: absolute; top: 12px; right: 12px; z-index: 10;
    font-size: 11px; padding: 6px 12px; border-radius: 999px;
    background: rgba(0,0,0,0.6); color: #fff; backdrop-filter: blur(4px);
    animation: fadeIn 0.3s ease-out;
  }
  @keyframes fadeIn { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: translateY(0); } }

  .preview-stage {
    flex: 1 1 auto; min-height: 0;
    display: flex; align-items: center; justify-content: center;
    padding: 5px; background: transparent; border: none;
    overflow: hidden; position: relative;
  }

  /* Video container - Full layar, responsive 9:16, mepet tepi */
  .video-container {
    position: relative;
    width: 100%;
    height: 100%;
    max-width: none;
    aspect-ratio: 9 / 16;
    padding: 5px; /* Padding 5px di semua sisi */
    background: #000;
    border: none;
    border-radius: 14px; /* Border radius 14px seperti HP */
    box-shadow: none;
    display: flex; align-items: center; justify-content: center;
    overflow: hidden;
    container-type: size;
  }

  .video-inner {
    width: 100%;
    height: 100%;
    aspect-ratio: 9 / 16;
    border-radius: 0; /* Radius ada di .video-container */
    overflow: hidden;
    background: #000;
    border: 1px solid #333;
  }

  video#player {
    width: 100%; height: 100%;
    display: block;
    object-fit: cover;
    background: #000;
  }

  .preview-bottom-bar {
    display: flex; flex-direction: column; gap: 8px;
    flex-shrink: 0;
  }
  .preview-bottom-bar button {
    width: 100%; padding: 10px 16px; font-size: 14px;
  }
  .status-line {
    font-size: 13px; color: var(--text-muted); line-height: 1.5;
    min-height: 24px; animation: slideIn 0.3s ease-out;
  }
  @keyframes slideIn { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: translateX(0); } }

  /* Timeline horizontal bawah membentang penuh di bawah Kolom Kiri + Tengah */
  .timeline-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; flex-shrink: 0; }
  .timeline-title { font-size: 11px; font-weight: 700; color: var(--text-secondary); display: flex; align-items: center; gap: 8px; text-transform: uppercase; letter-spacing: 0.04em; }
  .slot-count { font-size: 11px; color: var(--text-muted); font-weight: 500; margin-left: auto; }
  .sync-warning {
    background: var(--warning-light); border: 1px solid var(--warning);
    color: var(--warning); border-radius: 6px; padding: 4px 10px;
    font-size: 11px; margin-bottom: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 0;
  }
  .timeline-track {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: row;
    gap: 12px;
    overflow-x: auto;
    overflow-y: hidden;
    align-items: stretch;
    padding-bottom: 8px;
    scroll-behavior: smooth;
  }
  .timeline-track::-webkit-scrollbar { height: 6px; }
  .timeline-track::-webkit-scrollbar-track { background: transparent; }
  .timeline-track::-webkit-scrollbar-thumb { background: var(--border); border-radius: 999px; }

  .slot-card {
    flex: 0 0 190px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    background: var(--card);
    border: 1.5px solid var(--border);
    border-radius: 10px;
    cursor: grab;
    user-select: none;
    transition: all 0.15s ease;
    height: 480px; margin-bottom: 50px;
    flex-shrink: 0;
    flex-grow: 0;
  }
  .slot-card:active { cursor: grabbing; }
  .slot-card:hover { border-color: var(--accent); box-shadow: 0 4px 12px rgba(0,0,0,0.15); }
  .slot-card.is-locked { border-color: var(--warning); }
  .slot-card.drag-over { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-light); }

  .slot-header { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-shrink: 0; }
  .slot-index { font-size: 12px; font-weight: 700; color: var(--text); }
  .slot-role {
    display: inline-flex; align-items: center; font-size: 10px; font-weight: 700;
    padding: 2px 6px; border-radius: 999px; background: var(--bg-secondary); color: var(--text);
  }
  .slot-role.hook { background: var(--role-hook-light); color: var(--role-hook); }
  .slot-role.masalah { background: var(--role-masalah-light); color: var(--role-masalah); }
  .slot-role.solusi { background: var(--role-solusi-light); color: var(--role-solusi); }
  .slot-role.bukti { background: var(--role-bukti-light); color: var(--role-bukti); }
  .slot-role.keinginan { background: var(--role-keinginan-light); color: var(--role-keinginan); }
  .slot-role.cta { background: var(--role-cta-light); color: var(--role-cta); }
  .slot-duration { font-size: 10px; color: var(--text-muted); font-weight: 600; flex-shrink: 0; }

  /* Thumbnail 9:16 vertikal - tanpa latar hitam */
  .slot-thumbnail {
    width: 100%;
    aspect-ratio: 9 / 16;
    position: relative;
    border-radius: 6px;
    overflow: hidden;
    background: transparent;
    border: 1px solid var(--border);
    cursor: pointer;
    flex-shrink: 0;
  }
  .slot-thumbnail img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .slot-thumbnail-overlay {
    position: absolute;
    bottom: 4px;
    left: 4px;
    right: 4px;
    background: rgba(0,0,0,0.75);
    border-radius: 4px;
    padding: 2px 5px;
    font-size: 9px;
    color: #fff;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  /* Narasi overlay DI ATAS thumbnail (bukan di bawah) */
  .slot-narasi-overlay {
    position: absolute;
    top: 4px;
    left: 4px;
    right: 4px;
    background: rgba(0,0,0,0.7);
    border-radius: 4px;
    padding: 4px 6px;
    font-size: 10px;
    line-height: 1.3;
    color: #fff;
    max-height: 40px;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    pointer-events: none;
  }

  /* Tombol aksi - GRID 3 KOLOM x 2 BARIS (3x2 = 6 tombol) - Susun: Geser Kiri, Ganti Klip, Geser Kanan / Atur Waktu, Lock, Hapus */
  .slot-controls {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(2, auto);
    gap: 5px;
    flex-shrink: 0;
    margin-top: 4px;
  }
  .slot-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 7px 5px;
    font-size: 10px;
    font-weight: 600;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    cursor: pointer;
    transition: all 0.15s ease;
    white-space: nowrap;
    min-width: 0;
  }
  .slot-btn svg { width: 14px; height: 14px; }
  .slot-btn:hover:not(:disabled) { background: var(--accent); color: var(--text-white); border-color: var(--accent); }
  .slot-btn.danger { color: var(--danger); border-color: var(--danger); }
  .slot-btn.danger:hover:not(:disabled) { background: var(--danger-light); border-color: var(--danger); color: var(--danger); }
  .slot-btn.locked { background: var(--warning-light); border-color: var(--warning); color: var(--warning); }
  .slot-btn:disabled { opacity: 0.4; cursor: not-allowed; }

  /* Modal kandidat & modal atur durasi */
  .modal-bg {
    position: fixed; inset: 0; background: rgba(0,0,0,0.74); display: none;
    align-items: center; justify-content: center; z-index: 60; padding: 16px;
  }
  .modal-bg.open { display: flex; }
  .modal {
    background: var(--panel); border: 1px solid var(--border); border-radius: 12px;
    width: min(940px, 100%); max-height: 86vh; display: flex; flex-direction: column; overflow: hidden;
  }
  .modal.sm { width: min(380px, 100%); }
  .modal-head { padding: 12px 16px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; }
  .modal-tabs { padding: 8px 16px; border-bottom: 1px solid var(--border); display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .modal-body { padding: 14px 16px; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 10px; }
  .modal-form { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
  .cand-card { background: var(--card); border: 1px solid var(--border); border-radius: 8px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
  .cand-card img { width: 100%; aspect-ratio: 9 / 16; object-fit: cover; border-radius: 5px; background: #090c11; }
  .cand-info { font-size: 11px; color: var(--muted); line-height: 1.3; }

  @media (max-width: 940px) {
    html, body { overflow: auto; }
    .app-shell { height: auto; }
    .studio-grid { grid-template-columns: 1fr; grid-template-rows: auto; }
    .p-media, .p-kontrol, .p-preview, .p-timeline { grid-column: 1; grid-row: auto; }
    .p-preview { min-height: 420px; }
    .p-timeline { min-height: 520px; }
  }

  /* Modals */
  .modal-bg {
    position: fixed; inset: 0; background: rgba(0,0,0,0.6);
    backdrop-filter: blur(4px); display: none;
    align-items: center; justify-content: center; z-index: 200;
    padding: var(--space-lg);
  }
  .modal-bg.open { display: flex; }
  .modal { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; width: min(940px, 100%); max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: var(--shadow-xl); }
  .modal.sm { width: min(380px, 100%); }
  .modal-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-lg); padding: var(--space-lg) var(--space-xl); border-bottom: 1px solid var(--border); flex-shrink: 0; }
  .modal-head strong { font-size: 16px; font-weight: 700; }
  .modal-body { padding: var(--space-xl); overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: var(--space-lg); }
  .modal-form { padding: var(--space-xl); display: flex; flex-direction: column; gap: var(--space-lg); }

  /* Toast */
  .toast { position: fixed; bottom: 24px; right: 24px; padding: 12px 16px; border-radius: 8px; background: var(--panel); color: var(--text); border: 1px solid var(--border); box-shadow: var(--shadow-lg); font-size: 13px; font-weight: 500; z-index: 300; animation: slideInUp 0.3s ease-out; }
  .toast.success { background: var(--success-light); color: var(--success); border-color: var(--success); }
  .toast.error { background: var(--danger-light); color: var(--danger); border-color: var(--danger); }
  .toast.warning { background: var(--warning-light); color: var(--warning); border-color: var(--warning); }
  @keyframes slideInUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }

  /* Accessibility */
  @media (prefers-reduced-motion: reduce) { * { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  button:focus-visible { outline: var(--focus-ring); }
  .skip-to-main { position: absolute; left: -9999px; z-index: 999; padding: 10px 20px; background: var(--accent); color: white; text-decoration: none; border-radius: 8px; }
  .skip-to-main:focus { left: 50%; top: 50%; transform: translate(-50%, -50%); }
</style>
</head>
<body>
<a href="#main-content" class="skip-to-main">Skip to main content</a>
<div class="app-shell">
  <header>
    <div class="h-left">
      <select id="proyek-select" aria-label="Pilih Proyek"></select>
      <button class="mini" onclick="buatProyekBaru()">+ Proyek</button>
      <span id="sync-badge" class="pill">Memuat...</span>
      <span id="dur-badge" class="pill">-</span>
    </div>
    <div class="h-center">
      <span class="brand">🎬 AI Affiliate Studio · <span id="hdr-proyek-nama">projek_001</span></span>
    </div>
    <div class="h-right">
      <button class="mini" id="btn-laporan" onclick="bukaAlatLaporan()">📑 Laporan</button>
      <button class="mini" id="btn-varian" onclick="bukaAlatVarian()">⚡ Varian A/B</button>
      <button class="mini" id="btn-batch" onclick="bukaAlatBatch()">📦 Batch</button>
      <button class="primary" id="btn-analisis" onclick="jalankanAnalisis()">🚀 Generate Video</button>
      <button class="mini icon" id="theme-toggle" onclick="toggleTheme()" aria-label="Ganti Tema" title="Ganti Tema Terang/Gelap">
        <svg id="icon-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:none"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
        <svg id="icon-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
      </button>
    </div>
  </header>

  <div class="studio-grid">
    <!-- KOLOM KIRI: AREA KERJA (2 BARIS) -->
    <div class="left-column">
      <!-- BARIS ATAS: MEDIA (KIRI) + KONTROL (KANAN) -->
      <div class="top-row">
        <!-- AREA KERJA KIRI — ATAS KIRI: MEDIA SUMBER -->
        <section class="panel p-media">
          <div class="panel-title">
            <span>📂 Media Sumber</span>
            <span id="media-count" class="panel-title-count">0 file</span>
          </div>

          <input type="file" id="up-any" multiple accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.mp4,.mov,.mkv,.avi,.webm,.m4v,.txt,.srt,.md" hidden onchange="uploadMixedFiles(this.files); this.value='';">
          <input type="file" id="up-any-dir" webkitdirectory directory multiple hidden onchange="uploadMixedFiles(this.files); this.value='';">
          <div id="media-dropzone" class="media-dropzone">
            <div id="media-empty" class="media-empty" onclick="klikImportUtama(event)">
              <div class="media-empty-title">Import <span class="media-empty-plus">+</span></div>
              <div class="media-empty-sub">Seret dan lepas video, foto/teks, dan file audio (atau folder) di sini</div>
              <div class="import-actions" onclick="event.stopPropagation()">
                <button type="button" class="import-pick-btn" id="btn-import-file" onclick="document.getElementById('up-any').click()">📄 Pilih File</button>
                <button type="button" class="import-pick-btn" id="btn-import-folder" onclick="document.getElementById('up-any-dir').click()">📂 Pilih Folder</button>
              </div>
            </div>
            <div id="media-explorer" class="media-explorer">
              <div class="media-explorer-bar">
                <span>📂 Explorer Proyek</span>
                <div class="explorer-actions">
                  <button type="button" class="mini" onclick="document.getElementById('up-any').click()">+ File</button>
                  <button type="button" class="mini" onclick="document.getElementById('up-any-dir').click()">+ Folder</button>
                </div>
              </div>
              <div id="media-list" class="media-list"></div>
            </div>
          </div>
          <div class="media-hint-mid">Belum ada media? Tambah lewat kotak Import atau pilih kategori di bawah</div>
          <div id="cat-grid" class="cat-grid">
            <div class="cat-tile">
              <div class="cat-top">
                <span class="cat-label">🎙️ Audio</span>
                <span id="badge-audio" class="cat-badge">0</span>
              </div>
              <div class="cat-actions">
                <label class="cat-btn" title="Pilih File Audio">File
                  <input type="file" id="up-audio" multiple accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac" hidden onchange="uploadFiles(this.files, 'audio'); this.value='';">
                </label>
                <label class="cat-btn" title="Pilih Folder Audio">Folder
                  <input type="file" id="up-audio-dir" webkitdirectory directory multiple hidden onchange="uploadFiles(this.files, 'audio'); this.value='';">
                </label>
              </div>
            </div>
            <div class="cat-tile">
              <div class="cat-top">
                <span class="cat-label">🎞️ Video</span>
                <span id="badge-video" class="cat-badge">0</span>
              </div>
              <div class="cat-actions">
                <label class="cat-btn" title="Pilih File Video">File
                  <input type="file" id="up-video" multiple accept="video/*,.mp4,.mov,.mkv,.avi,.webm,.m4v" hidden onchange="uploadFiles(this.files, 'video'); this.value='';">
                </label>
                <label class="cat-btn" title="Pilih Folder Video">Folder
                  <input type="file" id="up-folder" webkitdirectory directory multiple hidden onchange="uploadFiles(this.files, 'video'); this.value='';">
                </label>
              </div>
            </div>
            <div class="cat-tile">
              <div class="cat-top">
                <span class="cat-label">📄 Text</span>
                <span id="badge-skrip" class="cat-badge">0</span>
              </div>
              <div class="cat-actions">
                <label class="cat-btn" title="Pilih File Skrip Teks">File
                  <input type="file" id="up-skrip" accept=".txt,.srt,.md" hidden onchange="uploadFiles(this.files, 'skrip'); this.value='';">
                </label>
                <label class="cat-btn" title="Pilih Folder Skrip Teks">Folder
                  <input type="file" id="up-skrip-dir" webkitdirectory directory multiple hidden onchange="uploadFiles(this.files, 'skrip'); this.value='';">
                </label>
              </div>
            </div>
          </div>
        </section>

        <!-- AREA KERJA KIRI — ATAS TENGAH: KONTROL HOOK TEKS, CTA & BINGKAI + SKRIP NARASI -->
        <section class="panel p-kontrol">
          <div class="panel-title">
            <span>Kontrol Hook Teks, CTA &amp; Bingkai</span>
            <button class="primary mini" onclick="simpanOverlay()">💾 Simpan Overlay</button>
          </div>
          <div class="kontrol-form">
            <div class="full-span">
              <span class="lbl">Hook Teks (HURUF KAPITAL, maks 2 baris, tampil hingga Solusi)</span>
              <div class="inline-row">
                <input type="text" id="in-hook" style="flex:1;min-width:120px;" placeholder="Otomatis dari narasi">
                <select id="sel-hook-warna">
                  <option value="kuning">Kuning</option>
                  <option value="merah">Merah</option>
                </select>
                <label class="inline-checkbox"><input type="checkbox" id="chk-hook-aktif" checked> Aktif</label>
              </div>
            </div>
            <div>
              <span class="lbl">Ikon CTA Akhir</span>
              <div class="inline-row">
                <select id="sel-cta-jenis" style="flex:1;">
                  <option value="keranjang">🛒 Keranjang</option>
                  <option value="follow">➕ Follow Akun</option>
                </select>
                <label class="inline-checkbox"><input type="checkbox" id="chk-cta-aktif" checked> Aktif</label>
              </div>
              <input type="hidden" id="in-cta">
            </div>
            <div>
              <span class="lbl">Mode Bingkai 9:16 &amp; Subtitle</span>
              <div class="inline-row">
                <select id="sel-bingkai" style="flex:1;">
                  <option value="crop">Crop Tengah</option>
                  <option value="blur">Utuh + Blur</option>
                  <option value="crop_produk">Ikuti Produk</option>
                </select>
                <label class="inline-checkbox"><input type="checkbox" id="chk-sub-aktif"> Sub</label>
              </div>
            </div>
          </div>

          <div class="skrip-box">
            <div class="panel-title" style="margin-bottom:4px;">
              <span>Skrip Narasi <span id="skrip-file-lbl" style="font-weight:400;color:var(--text-muted);text-transform:none;"></span></span>
              <button class="mini" onclick="simpanSkrip()">💾 Simpan Skrip</button>
            </div>
            <textarea id="in-skrip" class="skrip-area" placeholder="Tempel atau unggah dokumen skrip narasi (.txt) opsional di sini..."></textarea>
          </div>
          <div class="kontrol-bottom-note">Lapisan &amp; slot adegan dapat disusun ulang pada timeline di bawah</div>
        </section>
      </div>

      <!-- AREA KERJA KIRI — BARIS BAWAH MEMBENTANG PENUH: TIMELINE HORIZONTAL -->
      <section class="panel p-timeline" id="main-content">
        <div class="timeline-header">
          <div class="timeline-title">
            🎞️ Timeline Adegan
            <span style="font-size: 11px; font-weight: 500; text-transform: none; opacity: 0.75;">(Scroll Kanan ↔ Kiri · Tarik kartu untuk geser urutan)</span>
          </div>
          <span class="slot-count" id="slot-summary">0 slot</span>
        </div>

        <div id="warn-box" class="sync-warning" style="display: none;"></div>

        <div id="timeline-track" class="timeline-track"></div>
      </section>
    </div>

    <!-- PANEL PRATINJAU SISI KANAN (~33% LEBAR, PENUH ATAS-BAWAH): BINGKAI 9:16 PORTRAIT -->
    <section class="panel p-preview">
      <div class="preview-top-bar">
        <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--text-secondary);">Preview Video (9:16)</span>
        <div style="display:flex;gap:4px;align-items:center;">
          <button class="mini blue" id="btn-preview" onclick="jalankanPreview()">🔄 Preview Ulang</button>
          <button class="mini" id="btn-src-prev" onclick="putarVideo('preview')">Preview</button>
          <button class="mini" id="btn-src-final" onclick="putarVideo('final')">▶ Final</button>
        </div>
      </div>

      <div class="preview-stage">
        <span class="preview-status-badge" id="preview-status-badge">Siap preview</span>
        <div class="video-container">
          <div class="video-inner">
            <video id="player" controls playsinline></video>
          </div>
        </div>
      </div>

      <div class="preview-bottom-bar">
        <button class="primary" id="btn-ekspor" onclick="jalankanEkspor()">✏️ Revisi Video (Timpa Hasil Proyek)</button>
        <div id="render-status" class="status-line">Klik <b>Generate Video</b> untuk membuat video, atau ubah timeline lalu klik <b>Preview Ulang</b> / <b>Revisi Video</b>.</div>
      </div>
    </section>
  </div>
</div>

<!-- MODAL GANTI KLIP (3 ALTERNATIF + SEMUA KANDIDAT) -->
<div id="modal-bg" class="modal-bg">
  <div class="modal">
    <div class="modal-head">
      <strong id="modal-title">Pilih Klip Pengganti</strong>
      <button onclick="tutupModal()">Tutup ✕</button>
    </div>
    <div class="modal-tabs">
      <button id="tab-alt" class="primary" onclick="ubahTabModal('alt')">3 Alternatif Terbaik</button>
      <button id="tab-all" onclick="ubahTabModal('all')">Semua Kandidat</button>
      <select id="filter-vid" onchange="renderIsiModal()">
        <option value="ALL">Semua Video Sumber</option>
      </select>
    </div>
    <div id="modal-body" class="modal-body"></div>
  </div>
</div>

<!-- MODAL ATUR MULAI, DURASI & ZOOM -->
<div id="modal-waktu-bg" class="modal-bg">
  <div class="modal sm">
    <div class="modal-head">
      <strong id="waktu-title">Atur Titik Mulai &amp; Durasi</strong>
      <button onclick="tutupModalWaktu()">✕</button>
    </div>
    <div class="modal-form">
      <div>
        <span class="lbl">Titik Mulai di Video Sumber (detik)</span>
        <input id="mw-mulai" type="number" step="0.2" min="0" style="width:100%">
      </div>
      <div>
        <span class="lbl">Durasi Slot (detik — diserap slot tetangga agar sinkron)</span>
        <input id="mw-durasi" type="number" step="0.2" min="0.6" style="width:100%">
      </div>
      <div>
        <span class="lbl">Arah Zoom</span>
        <select id="mw-zoom" style="width:100%">
          <option value="in">Zoom In</option>
          <option value="out">Zoom Out</option>
        </select>
      </div>
      <button class="primary" onclick="terapkanWaktu()">Terapkan Perubahan</button>
    </div>
  </div>
</div>

<!-- MODAL ALAT TAHAP 8 (LAPORAN / VARIAN A/B / BATCH) -->
<div id="modal-alat-bg" class="modal-bg">
  <div class="modal">
    <div class="modal-head">
      <strong id="alat-title">Alat Produksi</strong>
      <button onclick="tutupModalAlat()">Tutup ✕</button>
    </div>
    <div id="alat-body" style="overflow-y:auto;display:flex;flex-direction:column;gap:10px;font-size:12px;"></div>
  </div>
</div>

<script>
let proyekAktif = "";
let rekomendasiNama = "projek_001";
let stateSaatIni = null;
let kandidatCache = null;
let modalSlotIdx = 0;
let modalTab = "alt";
let waktuSlotIdx = 0;
let dragDariIdx = null;

/* Theme Toggle */
function initTheme() {
  const saved = localStorage.getItem('theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = saved ? saved === 'dark' : prefersDark;
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  updateThemeIcons(isDark);
}

function toggleTheme() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  const next = isDark ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('theme', next);
  updateThemeIcons(!isDark);
}

function updateThemeIcons(isDark) {
  document.getElementById('icon-sun').style.display = isDark ? 'block' : 'none';
  document.getElementById('icon-moon').style.display = isDark ? 'none' : 'block';
}

/* Toast Notification */
function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 200);
  }, 3000);
}

function klikImportUtama(ev) {
  if (ev && ev.shiftKey) {
    document.getElementById("up-any-dir").click();
  } else {
    document.getElementById("up-any").click();
  }
}

async function api(url, opts) {
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Permintaan gagal");
  return data;
}

function esc(s) {
  return String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

async function muatDaftarProyek() {
  const d = await api("/api/proyek");
  const sel = document.getElementById("proyek-select");
  sel.innerHTML = "";
  for (const p of d.proyek_list) {
    const opt = document.createElement("option");
    opt.value = p; opt.textContent = p;
    sel.appendChild(opt);
  }
  rekomendasiNama = d.rekomendasi_nama || "projek_001";
  proyekAktif = d.proyek_aktif || (d.proyek_list[0] || "");
  sel.value = proyekAktif;
  const hdrNama = document.getElementById("hdr-proyek-nama");
  if (hdrNama) hdrNama.textContent = proyekAktif || "-";
  sel.onchange = () => {
    proyekAktif = sel.value;
    if (hdrNama) hdrNama.textContent = proyekAktif || "-";
    muatRencana();
  };
  if (proyekAktif) await muatRencana();
}

async function buatProyekBaru() {
  const dList = await api("/api/proyek");
  const saran = dList.rekomendasi_nama || rekomendasiNama || "projek_002";
  const nama = prompt("Nama folder proyek baru (isi custom atau pakai nama otomatis):", saran);
  if (!nama || !nama.trim()) return;
  const d = await api("/api/proyek/baru", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ nama: nama.trim() }),
  });
  proyekAktif = d.proyek;
  await muatDaftarProyek();
}

async function muatRencana() {
  const d = await api(`/api/rencana?proyek=${encodeURIComponent(proyekAktif)}`);
  stateSaatIni = d;
  renderMediaPanel(d.media || { audio: [], video: [], skrip: {} });

  const badge = document.getElementById("sync-badge");
  const durBadge = document.getElementById("dur-badge");
  const warnBox = document.getElementById("warn-box");

  if (!d.has_rencana) {
    badge.textContent = "⏳ Belum Dianalisis";
    badge.className = "pill warn";
    durBadge.textContent = "0.00s";
    warnBox.style.display = "block";
    warnBox.textContent = "Unggah Audio Voice Over + Video Footage lalu klik 'Generate Video'.";
    document.getElementById("timeline-track").innerHTML = "";
    document.getElementById("slot-summary").textContent = "0 slot";
    return;
  }

  const rencana = d.rencana;
  const val = d.validasi;
  badge.textContent = val.sinkron ? "✅ Sinkron" : "⚠️ Belum Sinkron";
  badge.className = "pill " + (val.sinkron ? "ok" : "warn");
  durBadge.textContent = `${val.durasi_audio.toFixed(2)}s` + (val.outro_detik > 0 ? ` +${val.outro_detik.toFixed(1)}s outro` : "");

  if (val.peringatan_alur && val.peringatan_alur.length > 0) {
    warnBox.style.display = "block";
    warnBox.title = val.peringatan_alur.join(" | ");
    warnBox.textContent = "⚠️ " + val.peringatan_alur.join(" | ");
  } else {
    warnBox.style.display = "none";
  }

  const ov = rencana.overlay || {};
  const prod = rencana.produk || {};
  const peng = rencana.pengaturan || {};
  document.getElementById("in-hook").value = prod.hook_text || ov.hook_text || "";
  document.getElementById("chk-hook-aktif").checked = ov.hook_aktif !== false;
  document.getElementById("sel-hook-warna").value = ov.hook_warna_tekanan || "kuning";
  document.getElementById("sel-cta-jenis").value = ov.cta_jenis || "keranjang";
  document.getElementById("in-cta").value = prod.cta_text || ov.cta_text || "";
  document.getElementById("chk-cta-aktif").checked = ov.cta_aktif !== false;
  document.getElementById("chk-sub-aktif").checked = Boolean(ov.subtitle_aktif);
  document.getElementById("sel-bingkai").value = peng.mode_bingkai || "crop";

  // Jika belum ada skrip.txt tersimpan, tampilkan transkrip narasi slot sebagai referensi mudah dibaca
  const sk = (d.media && d.media.skrip) || {};
  document.getElementById("skrip-file-lbl").textContent = sk.file ? `(${sk.file})` : "(dari transkrip / tulis manual)";
  if (sk.teks) {
    document.getElementById("in-skrip").value = sk.teks;
  } else {
    document.getElementById("in-skrip").value = (rencana.slot || [])
      .map((s, idx) => `[${idx+1} ${s.peran_alur || "-"}] ${s.teks_asli || s.teks_terjemahan || ""}`)
      .join("\n");
  }

  const slots = rencana.slot || [];
  document.getElementById("slot-summary").textContent = `${slots.length} slot adegan`;
  renderTimeline(slots);
}

function renderMediaPanel(media) {
  const list = document.getElementById("media-list");
  list.innerHTML = "";
  const audioList = media.audio || [];
  const videoList = media.video || [];
  const sk = media.skrip || {};
  const skCount = sk.file ? 1 : 0;
  const total = audioList.length + videoList.length + skCount;

  document.getElementById("media-count").textContent = `${total} file (${audioList.length} audio · ${videoList.length} video)`;
  document.getElementById("badge-audio").textContent = String(audioList.length);
  document.getElementById("badge-video").textContent = String(videoList.length);
  document.getElementById("badge-skrip").textContent = String(skCount);

  document.getElementById("media-empty").style.display = total === 0 ? "flex" : "none";
  document.getElementById("media-explorer").style.display = total > 0 ? "flex" : "none";

  for (const a of audioList) {
    list.appendChild(_buatBarisMedia("VO", a.file, a.durasi ? `${Number(a.durasi).toFixed(1)}s` : "", "audio"));
  }
  for (const v of videoList) {
    list.appendChild(_buatBarisMedia("VID", v.file, v.durasi ? `${Number(v.durasi).toFixed(1)}s` : "", "video"));
  }
  if (sk.file) {
    list.appendChild(_buatBarisMedia("TXT", sk.file, "", "skrip"));
  }
}

function _buatBarisMedia(tag, nama, info, jenis) {
  const div = document.createElement("div");
  div.className = "media-item";
  div.innerHTML = `
    <span class="media-tag">${esc(tag)}</span>
    <span class="media-name" title="${esc(nama)}">${esc(nama)}</span>
    <span style="color:var(--muted);">${esc(info)}</span>
    <button class="mini danger" onclick="hapusMedia('${esc(nama)}')" title="Hapus file">✕</button>
  `;
  return div;
}

function _tebakJenisFile(nama) {
  const low = (nama || "").toLowerCase();
  if (/\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(low)) return "audio";
  if (/\.(mp4|mov|mkv|avi|webm|m4v)$/i.test(low)) return "video";
  if (/\.(txt|srt|md)$/i.test(low)) return "skrip";
  return null;
}

async function _unggahPasangan(pasangan) {
  const statusEl = document.getElementById("render-status");
  if (!pasangan.length) {
    statusEl.textContent = "Tidak ada file audio, video, atau teks yang cocok untuk diunggah.";
    return;
  }
  let sukses = 0;
  for (let i = 0; i < pasangan.length; i++) {
    const item = pasangan[i];
    statusEl.textContent = `Mengunggah ${i + 1}/${pasangan.length}: ${item.file.name}...`;
    try {
      const res = await fetch(
        `/api/media/upload?proyek=${encodeURIComponent(proyekAktif)}&jenis=${encodeURIComponent(item.jenis)}&nama=${encodeURIComponent(item.file.name)}`,
        { method: "POST", body: item.file }
      );
      if (res.ok) sukses++;
    } catch (e) { /* lanjut file berikutnya */ }
  }
  statusEl.textContent = `Unggah selesai: ${sukses}/${pasangan.length} berkas masuk ke '${proyekAktif}'.`;
  await muatRencana();
}

async function uploadFiles(fileList, jenis) {
  const files = Array.from(fileList || []).filter(f => f.name && !f.name.startsWith("."));
  const cocok = files.filter(f => {
    const t = _tebakJenisFile(f.name);
    return t === jenis;
  });
  const target = cocok.length ? cocok : files.filter(f => !jenis || _tebakJenisFile(f.name) === jenis);
  await _unggahPasangan(target.map(f => ({ file: f, jenis: jenis })));
}

async function uploadMixedFiles(fileList) {
  const files = Array.from(fileList || []).filter(f => f.name && !f.name.startsWith("."));
  const pasangan = [];
  for (const f of files) {
    const jenis = _tebakJenisFile(f.name);
    if (jenis) pasangan.push({ file: f, jenis: jenis });
  }
  await _unggahPasangan(pasangan);
}

function _bacaEntryRekursif(entry) {
  return new Promise(resolve => {
    if (!entry) return resolve([]);
    if (entry.isFile) {
      entry.file(f => resolve([f]), () => resolve([]));
      return;
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const semua = [];
      const bacaBatch = () => {
        reader.readEntries(async entries => {
          if (!entries || !entries.length) {
            resolve(semua);
            return;
          }
          for (const sub of entries) {
            const hasil = await _bacaEntryRekursif(sub);
            for (const x of hasil) semua.push(x);
          }
          bacaBatch();
        }, () => resolve(semua));
      };
      bacaBatch();
      return;
    }
    resolve([]);
  });
}

async function _kumpulkanFileDrop(dataTransfer) {
  const items = Array.from((dataTransfer && dataTransfer.items) || []);
  const adaEntry = items.some(it => typeof it.webkitGetAsEntry === "function");
  if (!adaEntry) {
    return Array.from((dataTransfer && dataTransfer.files) || []);
  }
  const hasil = [];
  for (const it of items) {
    if (it.kind !== "file") continue;
    const entry = it.webkitGetAsEntry();
    if (entry) {
      const berkas = await _bacaEntryRekursif(entry);
      for (const f of berkas) hasil.push(f);
    } else {
      const f = it.getAsFile();
      if (f) hasil.push(f);
    }
  }
  return hasil;
}

function _inisialisasiDropzone() {
  const dz = document.getElementById("media-dropzone");
  if (!dz) return;
  let dragDepth = 0;

  window.addEventListener("dragover", e => e.preventDefault());
  window.addEventListener("drop", e => e.preventDefault());

  dz.addEventListener("dragenter", e => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth++;
    dz.classList.add("drag-over");
  });
  dz.addEventListener("dragover", e => {
    e.preventDefault();
    e.stopPropagation();
    dz.classList.add("drag-over");
  });
  dz.addEventListener("dragleave", e => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dz.classList.remove("drag-over");
  });
  dz.addEventListener("drop", async e => {
    e.preventDefault();
    e.stopPropagation();
    dragDepth = 0;
    dz.classList.remove("drag-over");
    const files = await _kumpulkanFileDrop(e.dataTransfer);
    await uploadMixedFiles(files);
  });
}

async function hapusMedia(nama) {
  if (!confirm(`Hapus berkas media '${nama}' dari proyek ini?`)) return;
  await api("/api/media/hapus", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ proyek: proyekAktif, nama: nama }),
  });
  await muatRencana();
}

async function simpanSkrip() {
  const teks = document.getElementById("in-skrip").value;
  await api("/api/skrip", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ proyek: proyekAktif, teks: teks }),
  });
  document.getElementById("render-status").textContent = "Skrip narasi disimpan ke skrip.txt.";
  await muatRencana();
}

function renderTimeline(slots) {
  const track = document.getElementById("timeline-track");
  track.innerHTML = "";
  slots.forEach((s, idx) => {
    const card = document.createElement("div");
    card.className = "slot-card" + (s.terkunci ? " is-locked" : "");
    card.draggable = true;
    card.dataset.idx = String(idx);

    card.ondragstart = (ev) => { dragDariIdx = idx; ev.dataTransfer.effectAllowed = "move"; };
    card.ondragover = (ev) => { ev.preventDefault(); card.classList.add("drag-over"); };
    card.ondragleave = () => card.classList.remove("drag-over");
    card.ondrop = async (ev) => {
      ev.preventDefault();
      card.classList.remove("drag-over");
      if (dragDariIdx !== null && dragDariIdx !== idx) {
        const dari = dragDariIdx;
        dragDariIdx = null;
        await geser(dari, idx);
      }
    };

    const tThumb = Math.max(0, Number(s.sumber_mulai || 0) + Number(s.sumber_durasi || 1) * 0.5).toFixed(2);
    const thumbUrl = `/api/thumb?proyek=${encodeURIComponent(proyekAktif)}&video_id=${s.video_id}&t=${tThumb}`;
    const sk = s.skor || {};
    const nar = s.teks_asli || s.teks_terjemahan || "-";
    const lockIcon = s.terkunci ? "🔒" : "🔓";
    const lockCls = s.terkunci ? "mini locked" : "mini";

    /* Role-based class mapping */
    const roleMap = {
      'hook': 'hook',
      'masalah': 'masalah',
      'solusi': 'solusi',
      'bukti': 'bukti',
      'keinginan': 'keinginan',
      'cta': 'cta'
    };
    const roleClass = roleMap[s.peran_alur?.toLowerCase()] || '';

    card.innerHTML = `
      <div class="slot-header">
        <div>
          <span class="slot-index">#${idx + 1}</span>
          <span class="slot-role ${roleClass}">${esc(s.peran_alur || "-")}</span>
        </div>
        <span class="slot-duration">${Number(s.durasi).toFixed(1)}s</span>
      </div>
      <div class="slot-thumbnail" onclick="bukaModal(${idx})" title="Klik untuk ganti klip">
        <img src="${thumbUrl}" loading="lazy" alt="slot ${idx+1}">
        <div class="slot-thumbnail-overlay">
          <span>${Number(s.sumber_mulai).toFixed(1)}s</span>
          <span>★ ${Number(sk.total ?? 0).toFixed(2)}</span>
        </div>
        <div class="slot-narasi-overlay" title="${esc(nar)}">${esc(nar)}</div>
      </div>
      <div class="slot-controls">
        <!-- Row 1: Geser Kiri, Ganti Klip, Geser Kanan -->
        <button class="slot-btn" onclick="geser(${idx}, ${idx - 1})" ${idx === 0 ? "disabled" : ""} title="Geser kiri">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <button class="slot-btn" onclick="bukaModal(${idx})" title="Ganti klip">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 3a10.9 10.9 0 0 1-3.14 1.53 4.48 4.48 0 0 0-7.86 3v1A10.66 10.66 0 0 1 3 4s-4 5 5 7 5-7 5-7a10.66 10.66 0 0 1 3.14 1.53 4.48 4.48 0 0 0 7.86 3v1"/></svg>
        </button>
        <button class="slot-btn" onclick="geser(${idx}, ${idx + 1})" ${idx === slots.length - 1 ? "disabled" : ""} title="Geser kanan">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
        </button>
        <!-- Row 2: Atur Waktu, Lock, Hapus -->
        <button class="slot-btn" onclick="bukaModalWaktu(${idx})" title="Atur mulai & durasi">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        </button>
        <button class="slot-btn ${lockCls}" onclick="toggleKunci(${idx}, ${!s.terkunci})" title="Kunci slot">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        </button>
        <button class="slot-btn danger" onclick="hapus(${idx})" ${slots.length <= 1 ? "disabled" : ""} title="Hapus slot">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    `;
    track.appendChild(card);
  });
}

async function toggleKunci(idx, val) {
  await api("/api/slot/kunci", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ proyek: proyekAktif, slot_indeks: idx, terkunci: val }),
  });
  await muatRencana();
}

async function geser(dari, ke) {
  await api("/api/slot/pindah", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ proyek: proyekAktif, dari_indeks: dari, ke_indeks: ke }),
  });
  await muatRencana();
}

async function hapus(idx) {
  if (!confirm(`Hapus Slot #${idx + 1}? Durasinya diserap tetangga agar tetap sinkron.`)) return;
  await api("/api/slot/hapus", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({ proyek: proyekAktif, slot_indeks: idx }),
  });
  await muatRencana();
}

function bukaModalWaktu(idx) {
  waktuSlotIdx = idx;
  const s = (stateSaatIni.rencana.slot || [])[idx];
  document.getElementById("waktu-title").textContent = `Atur Slot #${idx + 1} (${s.peran_alur || "-"})`;
  document.getElementById("mw-mulai").value = Number(s.sumber_mulai || 0).toFixed(2);
  document.getElementById("mw-durasi").value = Number(s.durasi || 1).toFixed(2);
  document.getElementById("mw-zoom").value = s.arah_zoom || "in";
  document.getElementById("modal-waktu-bg").classList.add("open");
}

function tutupModalWaktu() {
  document.getElementById("modal-waktu-bg").classList.remove("open");
}

async function terapkanWaktu() {
  await api("/api/slot/waktu", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({
      proyek: proyekAktif,
      slot_indeks: waktuSlotIdx,
      sumber_mulai: parseFloat(document.getElementById("mw-mulai").value),
      durasi: parseFloat(document.getElementById("mw-durasi").value),
      arah_zoom: document.getElementById("mw-zoom").value,
    }),
  });
  tutupModalWaktu();
  await muatRencana();
}

async function simpanOverlay() {
  await api("/api/overlay", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({
      proyek: proyekAktif,
      hook_text: document.getElementById("in-hook").value,
      hook_aktif: document.getElementById("chk-hook-aktif").checked,
      hook_warna_tekanan: document.getElementById("sel-hook-warna").value,
      cta_jenis: document.getElementById("sel-cta-jenis").value,
      cta_text: document.getElementById("in-cta").value,
      cta_aktif: document.getElementById("chk-cta-aktif").checked,
      subtitle_aktif: document.getElementById("chk-sub-aktif").checked,
      mode_bingkai: document.getElementById("sel-bingkai").value,
    }),
  });
  document.getElementById("render-status").textContent = "Pengaturan Hook, CTA & Bingkai disimpan.";
  await muatRencana();
}

async function bukaModal(idx) {
  modalSlotIdx = idx;
  kandidatCache = await api(`/api/kandidat?proyek=${encodeURIComponent(proyekAktif)}&slot=${idx}`);
  document.getElementById("modal-title").textContent = `Ganti Klip Slot #${idx + 1}`;
  const fSel = document.getElementById("filter-vid");
  fSel.innerHTML = `<option value="ALL">Semua Video Sumber</option>`;
  for (const v of (kandidatCache.peta_video || [])) {
    const opt = document.createElement("option");
    opt.value = String(v.id); opt.textContent = v.file;
    fSel.appendChild(opt);
  }
  ubahTabModal("alt");
  document.getElementById("modal-bg").classList.add("open");
}

function tutupModal() {
  document.getElementById("modal-bg").classList.remove("open");
}

function ubahTabModal(tab) {
  modalTab = tab;
  document.getElementById("tab-alt").className = tab === "alt" ? "primary" : "";
  document.getElementById("tab-all").className = tab === "all" ? "primary" : "";
  renderIsiModal();
}

function renderIsiModal() {
  if (!kandidatCache) return;
  const fVid = document.getElementById("filter-vid").value;
  let items = modalTab === "alt" ? (kandidatCache.alternatif || []) : (kandidatCache.semua_kandidat || []);
  if (fVid !== "ALL") items = items.filter(x => String(x.video_id) === fVid);

  const body = document.getElementById("modal-body");
  body.innerHTML = "";
  if (!items.length) {
    body.innerHTML = `<div style="color:var(--muted)">Belum ada kandidat untuk filter ini.</div>`;
    return;
  }
  for (const it of items) {
    const t = Math.max(0, Number(it.sumber_mulai || 0) + Number(it.sumber_durasi || 1) * 0.5).toFixed(2);
    const th = `/api/thumb?proyek=${encodeURIComponent(proyekAktif)}&video_id=${it.video_id}&t=${t}`;
    const div = document.createElement("div");
    div.className = "cand-card";
    div.innerHTML = `
      <img src="${th}" loading="lazy">
      <div class="cand-info">
        <strong>${esc(it.video_file)} @ ${Number(it.sumber_mulai).toFixed(1)}s</strong><br>
        ${esc(it.alasan || it.isi_utama || "")}
      </div>
      <button class="blue" onclick="pilihKandidat(${it.video_id}, ${it.sumber_mulai}, ${it.sumber_durasi || 2.0}, '${esc(it.alasan || "")}')">Pilih Klip</button>
    `;
    body.appendChild(div);
  }
}

async function pilihKandidat(vid, mulai, dur, alasan) {
  await api("/api/slot/ganti", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({
      proyek: proyekAktif, slot_indeks: modalSlotIdx,
      video_id: vid, sumber_mulai: mulai, sumber_durasi: dur, alasan: alasan,
    }),
  });
  tutupModal();
  await muatRencana();
}

function putarVideo(jenis) {
  const player = document.getElementById("player");
  const badge = document.getElementById("preview-status-badge");
  if (badge) badge.textContent = jenis === "final" ? "Video Final" : "Preview Cepat";
  player.src = `/api/video?proyek=${encodeURIComponent(proyekAktif)}&jenis=${jenis}&ts=${Date.now()}`;
  player.play().catch(() => {});
}

function _setBusy(busy) {
  document.getElementById("btn-analisis").disabled = busy;
  document.getElementById("btn-preview").disabled = busy;
  document.getElementById("btn-ekspor").disabled = busy;
  document.getElementById("btn-laporan").disabled = busy;
  document.getElementById("btn-varian").disabled = busy;
  document.getElementById("btn-batch").disabled = busy;
}

async function jalankanAnalisis() {
  _setBusy(true);
  document.getElementById("render-status").textContent = "Menganalisis audio/footage & men-generate video final otomatis...";
  try {
    const d = await api("/api/analisis", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({ proyek: proyekAktif, ekspor_otomatis: true }),
    });
    const outNama = d.output_file ? ` -> ${d.output_file}` : "";
    document.getElementById("render-status").textContent = `Generate Video selesai (${d.waktu_detik}s${outNama}).`;
    await muatRencana();
    if (d.output_path) putarVideo("final");
  } catch (err) {
    document.getElementById("render-status").textContent = "Gagal generate video: " + err.message;
  } finally {
    _setBusy(false);
  }
}

async function jalankanPreview() {
  _setBusy(true);
  document.getElementById("render-status").textContent = "Merender Preview Ulang 360x640 dari timeline...";
  try {
    const d = await api("/api/preview", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({ proyek: proyekAktif }),
    });
    document.getElementById("render-status").textContent =
      `Preview Ulang selesai ${d.waktu_detik}s (${d.resolusi}, cache ${d.cache_hit}/${d.total_potongan}).`;
    putarVideo("preview");
  } catch (err) {
    document.getElementById("render-status").textContent = "Gagal preview ulang: " + err.message;
  } finally {
    _setBusy(false);
  }
}

async function jalankanEkspor() {
  _setBusy(true);
  document.getElementById("render-status").textContent = "Merevisi & menimpa video final proyek (1080x1920)...";
  try {
    const d = await api("/api/ekspor", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({ proyek: proyekAktif }),
    });
    const loud = d.loudness && d.loudness.integrated_lufs != null ? ` | ${d.loudness.integrated_lufs.toFixed(1)} LUFS` : "";
    document.getElementById("render-status").textContent =
      `Revisi Video selesai ${d.waktu_detik}s (${d.resolusi}, cache ${d.cache_hit}/${d.total_potongan}${loud}).`;
    putarVideo("final");
  } catch (err) {
    document.getElementById("render-status").textContent = "Gagal revisi video: " + err.message;
  } finally {
    _setBusy(false);
  }
}

function tutupModalAlat() {
  document.getElementById("modal-alat-bg").classList.remove("open");
}

function putarFileVarian(namaFile) {
  const player = document.getElementById("player");
  player.src = `/api/video?proyek=${encodeURIComponent(proyekAktif)}&jenis=file&file=${encodeURIComponent(namaFile)}&ts=${Date.now()}`;
  player.play().catch(() => {});
  tutupModalAlat();
  document.getElementById("render-status").textContent = `Memutar varian: ${namaFile}`;
}

async function bukaAlatLaporan() {
  const title = document.getElementById("alat-title");
  const body = document.getElementById("alat-body");
  title.textContent = `Laporan Proyek — ${proyekAktif}`;
  body.innerHTML = `<div style="color:var(--muted)">Memuat laporan...</div>`;
  document.getElementById("modal-alat-bg").classList.add("open");
  try {
    const lap = await api(`/api/laporan?proyek=${encodeURIComponent(proyekAktif)}`);
    const r = lap.ringkasan || {};
    const warn = (lap.peringatan || []).length
      ? (lap.peringatan || []).map(w => `<li>⚠️ ${esc(w)}</li>`).join("")
      : "<li>✅ Tidak ada peringatan. Alur &amp; bukti lengkap.</li>";
    const loud = lap.loudness && lap.loudness.integrated_lufs != null
      ? `${lap.loudness.integrated_lufs.toFixed(1)} LUFS`
      : "Belum diukur";
    body.innerHTML = `
      <div style="background:#172030;padding:10px;border-radius:8px;border:1px solid var(--border);">
        <strong>Ringkasan</strong><br>
        Produk: <b>${esc((lap.produk || {}).nama_produk || "-")}</b> (${esc((lap.produk || {}).kategori_produk || "-")})<br>
        Durasi: ${r.durasi_audio}s + ${r.outro_detik}s outro = <b>${r.durasi_video_total}s</b> | Slot: ${r.jumlah_slot} | Sinkron: ${r.sinkron ? "✅ Ya" : "⚠️ Tidak"}<br>
        Distribusi Bidikan: <code>${esc(JSON.stringify(lap.distribusi_bidikan || {}))}</code><br>
        Rata-rata Skor: <code>${esc(JSON.stringify(lap.rata_rata_skor || {}))}</code> | Loudness: ${esc(loud)}
      </div>
      <div style="background:#172030;padding:10px;border-radius:8px;border:1px solid var(--border);">
        <strong>Peringatan &amp; Evaluasi</strong>
        <ul style="margin:6px 0 0 18px;padding:0;">${warn}</ul>
      </div>
      <div style="color:var(--muted);font-size:11px;">File laporan tersimpan di <code>${esc(lap.html_path || "")}</code></div>
    `;
  } catch (err) {
    body.innerHTML = `<div style="color:#fca5a5">Gagal memuat laporan: ${esc(err.message)}</div>`;
  }
}

function bukaAlatVarian() {
  document.getElementById("alat-title").textContent = `Buat Varian A/B — ${proyekAktif}`;
  document.getElementById("alat-body").innerHTML = `
    <div style="color:var(--muted)">Menghasilkan beberapa versi (<b>hasil_${esc(proyekAktif)}_v1.mp4</b>, <b>_v2.mp4</b>, ...) dengan variasi klip hook, urutan/klip bukti, warna penekanan, &amp; musik latar di <code>bgm/</code>.</div>
    <div style="display:flex;align-items:center;gap:8px;">
      <label>Jumlah Varian:
        <select id="var-jumlah">
          <option value="2" selected>2 Varian (A/B)</option>
          <option value="3">3 Varian (A/B/C)</option>
        </select>
      </label>
      <button class="primary" onclick="jalankanVarianWeb()">⚡ Render Varian A/B</button>
    </div>
    <div id="var-hasil" style="display:flex;flex-direction:column;gap:6px;"></div>
  `;
  document.getElementById("modal-alat-bg").classList.add("open");
}

async function jalankanVarianWeb() {
  const jml = Number(document.getElementById("var-jumlah").value || 2);
  const outEl = document.getElementById("var-hasil");
  outEl.innerHTML = `<div style="color:#93c5fd">Merender ${jml} varian A/B (v1..v${jml})... harap tunggu.</div>`;
  _setBusy(true);
  try {
    const d = await api("/api/varian", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({ proyek: proyekAktif, jumlah: jml }),
    });
    outEl.innerHTML = (d.varian || []).map(v => `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#172030;padding:8px;border-radius:8px;border:1px solid var(--border);">
        <div>
          <strong>${esc(v.versi)}: ${esc(v.file)}</strong><br>
          <span style="color:var(--muted);font-size:11px;">${esc(v.ringkasan_perubahan || "")}</span>
        </div>
        <button class="blue" onclick="putarFileVarian('${esc(v.file)}')">▶ Putar</button>
      </div>
    `).join("");
    document.getElementById("render-status").textContent = `Varian A/B selesai (${d.jumlah_varian} versi, ${d.waktu_detik}s).`;
  } catch (err) {
    outEl.innerHTML = `<div style="color:#fca5a5">Gagal membuat varian: ${esc(err.message)}</div>`;
  } finally {
    _setBusy(false);
  }
}

async function bukaAlatBatch() {
  document.getElementById("alat-title").textContent = "Antrean Batch Multi-Proyek";
  const body = document.getElementById("alat-body");
  const d = await api("/api/proyek");
  const checks = (d.proyek_list || []).map(p => `
    <label style="display:inline-flex;align-items:center;gap:5px;background:#172030;padding:5px 9px;border-radius:6px;border:1px solid var(--border);">
      <input type="checkbox" class="batch-chk" value="${esc(p)}" checked> ${esc(p)}
    </label>
  `).join("");
  body.innerHTML = `
    <div style="color:var(--muted)">Pilih folder proyek untuk diproses berurutan secara otomatis.</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;">${checks}</div>
    <div style="display:flex;align-items:center;gap:8px;">
      <label>Varian per proyek:
        <select id="batch-var">
          <option value="1" selected>1 (Utama)</option>
          <option value="2">2 (A/B)</option>
        </select>
      </label>
      <button class="green" onclick="jalankanBatchWeb()">📦 Jalankan Antrean Batch</button>
    </div>
    <div id="batch-hasil" style="display:flex;flex-direction:column;gap:6px;"></div>
  `;
  document.getElementById("modal-alat-bg").classList.add("open");
}

async function jalankanBatchWeb() {
  const dipilih = Array.from(document.querySelectorAll(".batch-chk:checked")).map(el => el.value);
  const jmlVar = Number(document.getElementById("batch-var").value || 1);
  const outEl = document.getElementById("batch-hasil");
  if (!dipilih.length) {
    outEl.innerHTML = `<div style="color:#fde68a">Pilih minimal 1 proyek.</div>`;
    return;
  }
  outEl.innerHTML = `<div style="color:#93c5fd">Memproses batch ${dipilih.length} proyek...</div>`;
  _setBusy(true);
  try {
    const d = await api("/api/batch", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({ proyek_list: dipilih, jumlah_varian: jmlVar }),
    });
    outEl.innerHTML = `
      <div><b>Selesai:</b> ${d.sukses}/${d.total} sukses (${d.waktu_detik}s)</div>
      ${(d.proyek || []).map(x => `
        <div style="background:#172030;padding:6px 9px;border-radius:6px;border:1px solid var(--border);">
          <b>${esc(x.proyek)}</b> — ${esc(x.status)} (${x.waktu_detik}s)
          ${x.error ? `<span style="color:#fca5a5"> | ${esc(x.error)}</span>` : ""}
        </div>
      `).join("")}
    `;
  } catch (err) {
    outEl.innerHTML = `<div style="color:#fca5a5">Gagal batch: ${esc(err.message)}</div>`;
  } finally {
    _setBusy(false);
  }
}

/* Initialize on page load */
initTheme();
_inisialisasiDropzone();
muatDaftarProyek();
</script>
</body>
</html>
"""


def _bersihkan_nama_file(nama: str, fallback: str) -> str:
    dasar = os.path.basename(nama.strip().replace("\\", "/"))
    dasar = re.sub(r"[^A-Za-z0-9._ -]", "_", dasar).strip(" .")
    return dasar or fallback


class AplikasiWebEditor:
    """State, cache durasi ringan, dan thread-safety untuk server web lokal."""

    def __init__(
        self,
        folder_utama: str | None = None,
        proyek_awal: str | None = None,
        folder_output: str | None = None,
    ):
        self.folder_utama = os.path.abspath(folder_utama or resolusi_workspace_default())
        self.folder_output = (
            os.path.abspath(folder_output) if folder_output else resolusi_output_default()
        )
        self.proyek_awal = proyek_awal
        self.lock = threading.Lock()
        self._durasi_cache: dict[tuple[str, int, int], float | None] = {}

    def _durasi_cached(self, path_file: str) -> float | None:
        try:
            st = os.stat(path_file)
            kunci = (os.path.abspath(path_file), int(st.st_size), int(st.st_mtime_ns))
        except OSError:
            return None
        if kunci in self._durasi_cache:
            return self._durasi_cache[kunci]
        try:
            val = round(durasi_file(path_file), 2)
        except Exception:
            val = None
        self._durasi_cache[kunci] = val
        return val

    def selesaikan_proyek(self, nama_atau_path: str | None) -> tuple[str, str]:
        target = nama_atau_path or self.proyek_awal
        if not target:
            target = pastikan_proyek_awal(self.folder_utama)
            self.proyek_awal = target
        folder = selesaikan_folder_proyek(target, self.folder_utama)
        return os.path.basename(folder), folder

    def muat_proyek_rencana(self, nama_atau_path: str | None) -> tuple[str, str, str, dict[str, Any]]:
        nama, folder = self.selesaikan_proyek(nama_atau_path)
        rencana_path = os.path.join(folder, "rencana.json")
        rencana = muat_rencana(rencana_path)
        return nama, folder, rencana_path, rencana

    def ringkasan_media_proyek(self, folder: str) -> dict[str, Any]:
        audio_files, video_files = cari_file_media(folder)
        audio_info = [{"file": os.path.basename(a), "durasi": self._durasi_cached(a)} for a in audio_files]
        video_info = [{"file": os.path.basename(v), "durasi": self._durasi_cached(v)} for v in video_files]

        skrip_p, skrip_teks = baca_skrip_narasi(folder)
        return {
            "audio": audio_info,
            "video": video_info,
            "skrip": {
                "file": os.path.basename(skrip_p) if skrip_p else None,
                "teks": skrip_teks,
            },
        }


def _buat_handler(app: AplikasiWebEditor) -> type[BaseHTTPRequestHandler]:
    class HandlerWeb(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return

        def _kirim_json(self, status: int, payload: dict[str, Any]) -> None:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def _baca_json(self) -> dict[str, Any]:
            pjg = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(pjg) if pjg > 0 else b"{}"
            return json.loads(body.decode("utf-8"))

        def _kirim_file_media(self, path_file: str) -> None:
            if not os.path.exists(path_file):
                self._kirim_json(HTTPStatus.NOT_FOUND, {"error": "File media belum tersedia."})
                return
            ukuran = os.path.getsize(path_file)
            ctype = mimetypes.guess_type(path_file)[0] or "application/octet-stream"
            rng = self.headers.get("Range")
            if rng:
                m = re.match(r"bytes=(\d+)-(\d*)", rng.strip())
                if m:
                    start = int(m.group(1))
                    end = int(m.group(2)) if m.group(2) else ukuran - 1
                    end = min(end, ukuran - 1)
                    if start <= end < ukuran:
                        panjang = end - start + 1
                        self.send_response(HTTPStatus.PARTIAL_CONTENT)
                        self.send_header("Content-Type", ctype)
                        self.send_header("Accept-Ranges", "bytes")
                        self.send_header("Content-Range", f"bytes {start}-{end}/{ukuran}")
                        self.send_header("Content-Length", str(panjang))
                        self.end_headers()
                        with open(path_file, "rb") as f:
                            f.seek(start)
                            self.wfile.write(f.read(panjang))
                        return
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", ctype)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(ukuran))
            self.end_headers()
            with open(path_file, "rb") as f:
                while chunk := f.read(65536):
                    self.wfile.write(chunk)

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            proyek_q = (qs.get("proyek") or [None])[0]
            try:
                if parsed.path == "/":
                    raw = _HTML_UI.encode("utf-8")
                    self.send_response(HTTPStatus.OK)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(raw)))
                    self.end_headers()
                    self.wfile.write(raw)
                    return

                if parsed.path == "/api/proyek":
                    with app.lock:
                        aktif_awal = pastikan_proyek_awal(app.folder_utama, app.proyek_awal)
                        app.proyek_awal = aktif_awal
                        semua = daftar_folder_proyek(app.folder_utama)
                        saran = nama_proyek_berikutnya(app.folder_utama)
                    self._kirim_json(HTTPStatus.OK, {
                        "proyek_list": semua,
                        "proyek_aktif": aktif_awal,
                        "rekomendasi_nama": saran,
                        "folder_workspace": app.folder_utama,
                        "folder_output": app.folder_output,
                    })
                    return

                if parsed.path == "/api/rencana":
                    with app.lock:
                        nama, folder = app.selesaikan_proyek(proyek_q)
                        media = app.ringkasan_media_proyek(folder)
                        rencana_path = os.path.join(folder, "rencana.json")
                        if not os.path.exists(rencana_path):
                            self._kirim_json(HTTPStatus.OK, {
                                "proyek": nama,
                                "has_rencana": False,
                                "media": media,
                                "rencana": None,
                                "validasi": None,
                            })
                            return
                        rencana = muat_rencana(rencana_path)
                    self._kirim_json(HTTPStatus.OK, {
                        "proyek": nama,
                        "has_rencana": True,
                        "media": media,
                        "rencana": rencana,
                        "validasi": validasi_sinkron_dan_alur(rencana),
                    })
                    return

                if parsed.path == "/api/kandidat":
                    slot_i = int((qs.get("slot") or ["0"])[0])
                    with app.lock:
                        _, folder, _, rencana = app.muat_proyek_rencana(proyek_q)
                        res = daftar_kandidat_slot(rencana, folder, slot_i)
                    self._kirim_json(HTTPStatus.OK, res)
                    return

                if parsed.path == "/api/thumb":
                    vid_id = int((qs.get("video_id") or ["0"])[0])
                    t_dtk = float((qs.get("t") or ["0"])[0])
                    with app.lock:
                        _, folder, _, rencana = app.muat_proyek_rencana(proyek_q)
                    sumber = next(
                        (v for v in (rencana.get("video_sumber") or []) if int(v["id"]) == vid_id),
                        None,
                    )
                    if not sumber:
                        self._kirim_json(HTTPStatus.NOT_FOUND, {"error": "Video tidak ditemukan"})
                        return
                    jpg = ambil_thumbnail_slot(sumber["path"], t_dtk, folder)
                    self._kirim_file_media(jpg)
                    return

                if parsed.path == "/api/laporan":
                    with app.lock:
                        nama, folder, _, rencana = app.muat_proyek_rencana(proyek_q)
                    lap_json = os.path.join(folder, "_laporan", f"laporan_{nama}.json")
                    if os.path.exists(lap_json):
                        with open(lap_json, encoding="utf-8") as fj:
                            lap = json.load(fj)
                        lap.setdefault("json_path", lap_json)
                        lap.setdefault("html_path", os.path.join(folder, "_laporan", f"laporan_{nama}.html"))
                    else:
                        lap = buat_laporan_proyek(rencana, folder)
                    self._kirim_json(HTTPStatus.OK, lap)
                    return

                if parsed.path == "/api/video":
                    jenis = (qs.get("jenis") or ["preview"])[0]
                    with app.lock:
                        nama, folder, _, rencana = app.muat_proyek_rencana(proyek_q)
                    if jenis == "preview":
                        p_vid = os.path.join(folder, "_laporan", "preview_cepat.mp4")
                    elif jenis == "final":
                        p_out = path_output_proyek(nama, folder, output_dir=app.folder_output)
                        p_lokal = os.path.join(folder, f"hasil_{nama}.mp4")
                        p_vid = p_out if os.path.exists(p_out) else p_lokal
                    elif jenis == "file":
                        nama_file = _bersihkan_nama_file((qs.get("file") or [""])[0], "")
                        if not nama_file:
                            self._kirim_json(HTTPStatus.BAD_REQUEST, {"error": "Parameter file kosong"})
                            return
                        kandidat_out = os.path.join(app.folder_output, nama_file) if app.folder_output else ""
                        kandidat_lokal = os.path.join(folder, nama_file)
                        p_vid = kandidat_out if (kandidat_out and os.path.exists(kandidat_out)) else kandidat_lokal
                    else:
                        vid_id = int((qs.get("video_id") or ["0"])[0])
                        sumber = next(
                            (v for v in (rencana.get("video_sumber") or []) if int(v["id"]) == vid_id),
                            None,
                        )
                        if not sumber:
                            self._kirim_json(HTTPStatus.NOT_FOUND, {"error": "Video sumber tidak ada"})
                            return
                        p_vid = sumber["path"]
                    self._kirim_file_media(p_vid)
                    return

                self._kirim_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint tidak ditemukan"})
            except (EditorError, ValueError, OSError) as exc:
                self._kirim_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            try:
                if parsed.path == "/api/media/upload":
                    proyek_q = (qs.get("proyek") or [None])[0]
                    jenis = (qs.get("jenis") or ["video"])[0].lower()
                    nama_raw = (qs.get("nama") or ["upload.bin"])[0]
                    nama_aman = _bersihkan_nama_file(nama_raw, "upload.bin")
                    ext = os.path.splitext(nama_aman.lower())[1]
                    if jenis == "audio" and ext not in EKSTENSI_AUDIO:
                        raise EditorError(f"Ekstensi audio tidak didukung: {ext}")
                    if jenis == "video" and ext not in EKSTENSI_VIDEO:
                        raise EditorError(f"Ekstensi video tidak didukung: {ext}")
                    if jenis == "skrip":
                        if ext not in _EKSTENSI_SKRIP:
                            raise EditorError(f"Ekstensi skrip tidak didukung: {ext}")
                        nama_aman = "skrip.txt" if ext == ".txt" else nama_aman

                    _, folder = app.selesaikan_proyek(proyek_q)
                    pjg = int(self.headers.get("Content-Length") or 0)
                    data = self.rfile.read(pjg) if pjg > 0 else b""
                    if not data:
                        raise EditorError("Berkas unggahan kosong.")
                    tujuan = os.path.join(folder, nama_aman)
                    with app.lock:
                        with open(tujuan, "wb") as f_out:
                            f_out.write(data)
                    self._kirim_json(HTTPStatus.OK, {"ok": True, "file": nama_aman, "ukuran": len(data)})
                    return

                body = self._baca_json()
                proyek_q = body.get("proyek")

                if parsed.path == "/api/proyek/baru":
                    nama_baru = re.sub(r"[^A-Za-z0-9._-]", "_", str(body.get("nama") or "").strip())
                    if not nama_baru or nama_baru.startswith((".", "_")):
                        raise EditorError("Nama proyek tidak valid.")
                    tujuan = os.path.join(app.folder_utama, nama_baru)
                    os.makedirs(tujuan, exist_ok=True)
                    app.proyek_awal = nama_baru
                    self._kirim_json(HTTPStatus.OK, {"ok": True, "proyek": nama_baru})
                    return

                if parsed.path == "/api/media/hapus":
                    with app.lock:
                        _, folder = app.selesaikan_proyek(proyek_q)
                        nama_file = _bersihkan_nama_file(str(body.get("nama") or ""), "")
                        target = os.path.join(folder, nama_file)
                        if nama_file and os.path.isfile(target):
                            os.remove(target)
                    self._kirim_json(HTTPStatus.OK, {"ok": True})
                    return

                if parsed.path == "/api/skrip":
                    with app.lock:
                        _, folder = app.selesaikan_proyek(proyek_q)
                        teks = str(body.get("teks") or "")
                        with open(os.path.join(folder, "skrip.txt"), "w", encoding="utf-8") as f_sk:
                            f_sk.write(teks)
                    self._kirim_json(HTTPStatus.OK, {"ok": True})
                    return

                if parsed.path == "/api/analisis":
                    nama, folder = app.selesaikan_proyek(proyek_q)
                    ekspor_otomatis = body.get("ekspor_otomatis", True)
                    cli_ov = {"workspace_proyek": app.folder_utama}
                    if app.folder_output:
                        cli_ov["folder_output"] = app.folder_output
                    hasil = jalankan_pipeline(
                        folder_proyek=folder,
                        cfg=Konfigurasi(),
                        cli_overrides=cli_ov,
                        hanya_rencana=not bool(ekspor_otomatis),
                    )
                    out_p = hasil.get("output_path")
                    self._kirim_json(HTTPStatus.OK, {
                        "ok": True,
                        "waktu_detik": hasil.get("waktu_detik", 0),
                        "output_path": out_p,
                        "output_file": os.path.basename(out_p) if out_p else None,
                    })
                    return

                if parsed.path == "/api/slot/ganti":
                    with app.lock:
                        _, _, rencana_path, rencana = app.muat_proyek_rencana(proyek_q)
                        ganti_klip_slot(
                            rencana,
                            slot_idx=int(body["slot_indeks"]),
                            video_id=int(body["video_id"]),
                            sumber_mulai=float(body["sumber_mulai"]),
                            sumber_durasi=(float(body["sumber_durasi"]) if body.get("sumber_durasi") is not None else None),
                            alasan=body.get("alasan"),
                        )
                        simpan_rencana(rencana, rencana_path)
                    self._kirim_json(HTTPStatus.OK, {"ok": True, "validasi": validasi_sinkron_dan_alur(rencana)})
                    return

                if parsed.path == "/api/slot/waktu":
                    with app.lock:
                        _, _, rencana_path, rencana = app.muat_proyek_rencana(proyek_q)
                        ubah_mulai_dan_durasi_slot(
                            rencana,
                            slot_idx=int(body["slot_indeks"]),
                            sumber_mulai=(float(body["sumber_mulai"]) if body.get("sumber_mulai") is not None else None),
                            durasi_slot=(float(body["durasi"]) if body.get("durasi") is not None else None),
                            arah_zoom=body.get("arah_zoom"),
                        )
                        simpan_rencana(rencana, rencana_path)
                    self._kirim_json(HTTPStatus.OK, {"ok": True, "validasi": validasi_sinkron_dan_alur(rencana)})
                    return

                if parsed.path == "/api/slot/pindah":
                    with app.lock:
                        _, _, rencana_path, rencana = app.muat_proyek_rencana(proyek_q)
                        pindah_slot(
                            rencana,
                            dari_idx=int(body["dari_indeks"]),
                            ke_idx=int(body["ke_indeks"]),
                        )
                        simpan_rencana(rencana, rencana_path)
                    self._kirim_json(HTTPStatus.OK, {"ok": True, "validasi": validasi_sinkron_dan_alur(rencana)})
                    return

                if parsed.path == "/api/slot/hapus":
                    with app.lock:
                        _, _, rencana_path, rencana = app.muat_proyek_rencana(proyek_q)
                        hapus_slot(rencana, slot_idx=int(body["slot_indeks"]))
                        simpan_rencana(rencana, rencana_path)
                    self._kirim_json(HTTPStatus.OK, {"ok": True, "validasi": validasi_sinkron_dan_alur(rencana)})
                    return

                if parsed.path == "/api/slot/kunci":
                    with app.lock:
                        _, _, rencana_path, rencana = app.muat_proyek_rencana(proyek_q)
                        kunci_slot(rencana, slot_idx=int(body["slot_indeks"]), terkunci=bool(body.get("terkunci", True)))
                        simpan_rencana(rencana, rencana_path)
                    self._kirim_json(HTTPStatus.OK, {"ok": True})
                    return

                if parsed.path == "/api/overlay":
                    with app.lock:
                        _, _, rencana_path, rencana = app.muat_proyek_rencana(proyek_q)
                        perbarui_overlay_rencana(
                            rencana,
                            hook_text=body.get("hook_text"),
                            cta_text=body.get("cta_text"),
                            cta_jenis=body.get("cta_jenis"),
                            hook_aktif=body.get("hook_aktif"),
                            cta_aktif=body.get("cta_aktif"),
                            subtitle_aktif=body.get("subtitle_aktif"),
                            hook_warna_tekanan=body.get("hook_warna_tekanan"),
                            mode_bingkai=body.get("mode_bingkai"),
                        )
                        simpan_rencana(rencana, rencana_path)
                    self._kirim_json(HTTPStatus.OK, {"ok": True, "validasi": validasi_sinkron_dan_alur(rencana)})
                    return

                if parsed.path == "/api/preview":
                    with app.lock:
                        _, folder, _, rencana = app.muat_proyek_rencana(proyek_q)
                    hasil = ekspor_preview_cepat(rencana, folder)
                    self._kirim_json(HTTPStatus.OK, hasil)
                    return

                if parsed.path == "/api/ekspor":
                    with app.lock:
                        nama, folder, rencana_path, rencana = app.muat_proyek_rencana(proyek_q)
                    out_target = path_output_proyek(nama, folder, output_dir=app.folder_output)
                    hasil = ekspor_final(rencana, folder, rencana_path=rencana_path, output=out_target)
                    self._kirim_json(HTTPStatus.OK, hasil)
                    return

                if parsed.path == "/api/varian":
                    _, folder = app.selesaikan_proyek(proyek_q)
                    jumlah = int(body.get("jumlah") or 2)
                    cli_ov = {"folder_output": app.folder_output} if app.folder_output else None
                    hasil = ekspor_varian_ab(folder, jumlah_varian=jumlah, cli_overrides=cli_ov)
                    self._kirim_json(HTTPStatus.OK, hasil)
                    return

                if parsed.path == "/api/batch":
                    proyek_list = body.get("proyek_list")
                    jumlah_varian = int(body.get("jumlah_varian") or 1)
                    cli_ov = {"folder_output": app.folder_output} if app.folder_output else None
                    hasil = jalankan_batch(
                        daftar_proyek=proyek_list if isinstance(proyek_list, list) and proyek_list else None,
                        folder_utama=app.folder_utama,
                        jumlah_varian=jumlah_varian,
                        cli_overrides=cli_ov,
                    )
                    self._kirim_json(HTTPStatus.OK, hasil)
                    return

                self._kirim_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint POST tidak ditemukan"})
            except (EditorError, KeyError, ValueError, TypeError, json.JSONDecodeError) as exc:
                self._kirim_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})

    return HandlerWeb


def buat_server_web(
    folder_utama: str | None = None,
    proyek_awal: str | None = None,
    host: str = "127.0.0.1",
    port: int = 8765,
    folder_output: str | None = None,
) -> ThreadingHTTPServer:
    """Buat instance ThreadingHTTPServer aplikasi web lokal (port=0 untuk uji otomatis)."""
    app = AplikasiWebEditor(
        folder_utama=folder_utama,
        proyek_awal=proyek_awal,
        folder_output=folder_output,
    )
    return ThreadingHTTPServer((host, int(port)), _buat_handler(app))


def jalankan_server_web(
    folder_utama: str | None = None,
    proyek_awal: str | None = None,
    host: str = "127.0.0.1",
    port: int = 8765,
    folder_output: str | None = None,
) -> None:
    """Jalankan aplikasi web lokal sampai dihentikan dengan Ctrl+C."""
    srv = buat_server_web(
        folder_utama=folder_utama,
        proyek_awal=proyek_awal,
        host=host,
        port=port,
        folder_output=folder_output,
    )
    ws_tampil = os.path.abspath(folder_utama or resolusi_workspace_default())
    out_tampil = os.path.abspath(folder_output) if folder_output else resolusi_output_default()
    url = f"http://{host}:{srv.server_address[1]}"
    print(f"Aplikasi Web Editor berjalan di: {url}")
    print(f"Workspace Proyek : {ws_tampil}")
    if out_tampil:
        print(f"Folder Output    : {out_tampil}")
    print("Tekan Ctrl+C untuk berhenti.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nServer web dihentikan.")
    finally:
        srv.server_close()
