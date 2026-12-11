#!/usr/bin/env python3
"""Pintasan peluncur aplikasi web lokal Preview & Kontrol (Tahap 7)."""

import argparse
import os
import sys

AKAR = os.path.dirname(os.path.abspath(__file__))
if AKAR not in sys.path:
    sys.path.insert(0, AKAR)

from editor.konfigurasi import (  # noqa: E402
    resolusi_output_default,
    resolusi_workspace_default,
)
from editor.proyek import pastikan_proyek_awal  # noqa: E402
from editor.web import jalankan_server_web  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description="Aplikasi Web Preview & Kontrol (rencana.json)")
    ap.add_argument("proyek", nargs="?", help="Nama proyek awal (opsional, default projek_001)")
    ap.add_argument("--workspace", help="Folder workspace proyek (opsional)")
    ap.add_argument("--output-dir", help="Folder output terpusat (opsional)")
    ap.add_argument("--port", type=int, default=8765, help="Port HTTP lokal (default: 8765)")
    args = ap.parse_args()
    ws = os.path.abspath(os.path.expanduser(args.workspace)) if args.workspace else resolusi_workspace_default()
    out_dir = os.path.abspath(os.path.expanduser(args.output_dir)) if args.output_dir else resolusi_output_default()
    awal = args.proyek or pastikan_proyek_awal(ws)
    jalankan_server_web(folder_utama=ws, folder_output=out_dir, proyek_awal=awal, port=args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
