"""Pembungkus tipis untuk menjalankan paket editor dari CLI."""

import sys

from editor.cli import main

if __name__ == "__main__":
    sys.exit(main())
