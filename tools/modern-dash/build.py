#!/usr/bin/env python3
"""Builds the lowered modern dashboard frames.

The modern dashboard is 70 px lower than in the 2013 remake, to show more of the maze. This
script makes Images/ui/dash-overlay-blue-lowered.png and Images/ui/dash-overlay-red-lowered.png
from the 2013 frames (dash-overlay-blue.a0eec6cb.png and dash-overlay-red.4b734fec.png):

- The rows above CUT do not change (the top of the window and its upper sides).
- The rows from CUT down move down by SHIFT px. The rows that go past the bottom are cut off.
- The gap of SHIFT rows at CUT gets a copy of the SHIFT rows above CUT. At CUT, the frame has
  only the straight sides of the window, thus the copy continues them.

css/game.css (".modern #frame") uses the new pictures. Change SHIFT together with
"EXTRA_BOTTOM" in src/game/04-ai-and-input.js and the "bottom" of ".modern #dash-bottom".

Usage (from the repository root): python3 tools/modern-dash/build.py
Requires: Pillow.
"""
import os

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
UI = os.path.join(ROOT, "Images", "ui")
FRAMES = {
    "dash-overlay-blue.a0eec6cb.png": "dash-overlay-blue-lowered.png",
    "dash-overlay-red.4b734fec.png": "dash-overlay-red-lowered.png",
}
CUT = 640  # a row of the frame picture above the dashboard, where only the window sides show
SHIFT = 70  # the px that the dashboard moves down


def lower(source, target):
    """Writes `target`: the frame `source` with its rows from CUT down moved SHIFT px lower."""
    frame = Image.open(source).convert("RGBA")
    width, height = frame.size
    out = frame.copy()
    out.paste(frame.crop((0, CUT, width, height - SHIFT)), (0, CUT + SHIFT))
    out.paste(frame.crop((0, CUT - SHIFT, width, CUT)), (0, CUT))
    out.save(target, optimize=True)


def main():
    """Makes the lowered frame for each team colour."""
    for source, target in FRAMES.items():
        lower(os.path.join(UI, source), os.path.join(UI, target))
        print("wrote", os.path.relpath(os.path.join(UI, target), ROOT))


if __name__ == "__main__":
    main()
