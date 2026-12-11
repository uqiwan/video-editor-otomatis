"""Pencatatan log eksekusi ke konsol (via callback) dan file di _log/."""

from datetime import datetime
import os
from typing import Callable

ProgressCallback = Callable[[str], None]


class LoggerSesi:
    """Menyimpan jejak proses ke folder _log/ di dalam folder proyek."""

    def __init__(self, folder_proyek: str, prefix: str = "edit"):
        self.folder_log = os.path.join(folder_proyek, "_log")
        os.makedirs(self.folder_log, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        self.path = os.path.join(self.folder_log, f"{prefix}_{stamp}.log")
        self.baris: list[str] = []

    def catat(self, pesan: str, ke_konsol: bool = True, callback: ProgressCallback | None = None) -> None:
        waktu = datetime.now().strftime("%H:%M:%S")
        self.baris.append(f"[{waktu}] {pesan}")
        if ke_konsol and callback is not None:
            callback(pesan)

    def simpan(self) -> str:
        with open(self.path, "w", encoding="utf-8") as f:
            f.write("\n".join(self.baris) + "\n")
        return self.path
