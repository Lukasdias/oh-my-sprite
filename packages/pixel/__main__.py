import argparse
import json
import sys
from pathlib import Path

from PIL import Image

from . import export


def main():
    parser = argparse.ArgumentParser(description="Fit a PNG or JPEG to a sprite canvas.")
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path, help="New .png file in an existing folder")
    parser.add_argument("--width", type=int, default=64)
    parser.add_argument("--height", type=int, default=96)
    parser.add_argument("--colors", type=int, default=32)
    parser.add_argument("--alpha-cutoff", type=int, default=128)
    parser.add_argument("--crop", type=int, nargs=4, metavar=("X", "Y", "W", "H"))
    try:
        report = export(**vars(parser.parse_args()))
    except (OSError, ValueError, Image.DecompressionBombError, SyntaxError) as exc:
        parser.error(str(exc))
    if report["opaque_source"]:
        print("Opaque input. Background retained.", file=sys.stderr)
    print(json.dumps(report))


if __name__ == "__main__":
    main()
