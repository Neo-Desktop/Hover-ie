#!/usr/bin/env python3
"""
Builds Images/ui/retro-desktop-links.png, the sprite of the classic-mode desktop link icons.

The sprite has four 80x80 cells in one row:
    0: syd.yt, normal     1: syd.yt, selected
    2: GitHub, normal     3: GitHub, selected
css/game.css (".view-retro #header #retroSydyt" and "#retroGithub") reads these positions.

Each cell has a 32x32 icon at (24, 22) and a label under it. The label glyphs copy the pixel font
of the original desktop labels in Images/ui/retro.5d65d76a.png. A selected cell has the
Windows 95 selection look: a navy dither on the icon and a navy box behind the label.

Usage (from the repository root): python3 tools/desktop-icons/build.py
Requires: Pillow.
"""
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "Images", "ui", "retro-desktop-links.png")

CELL = 80
ICON_AT = (24, 22)
LABEL_TOP = 61
NAVY = (0, 16, 126, 255)
WHITE = (255, 255, 255, 255)

# Glyphs in the pixel font of the original labels. Row 0 is sprite row 61; row 8 is the baseline.
GLYPHS = {
    "s": ["....", "....", "....", ".###", "#...", "##..", "..##", "...#", "###.", "....", "...."],
    "y": [".....", ".....", ".....", "#...#", "#...#", ".#.#.", ".#.#.", "..#..", "..#..", ".#...", ".#..."],
    "d": ["....#", "....#", "....#", ".####", "#...#", "#...#", "#...#", "#...#", ".####", ".....", "....."],
    ".": [".", ".", ".", ".", ".", ".", ".", "#", "#", ".", "."],
    "t": ["...", "#..", "#..", "###", "#..", "#..", "#..", "#..", ".##", "...", "..."],
    "G": ["......", ".####.", "#....#", "#.....", "#.....", "#..###", "#....#", "#....#", ".####.", "......", "......"],
    "i": [".", "#", ".", "#", "#", "#", "#", "#", "#", ".", "."],
    "H": ["......", "#....#", "#....#", "#....#", "######", "#....#", "#....#", "#....#", "#....#", "......", "......"],
    "u": [".....", ".....", ".....", "#...#", "#...#", "#...#", "#...#", "#...#", ".####", ".....", "....."],
    "b": ["#....", "#....", "#....", "####.", "#...#", "#...#", "#...#", "#...#", "####.", ".....", "....."],
}

# (icon file in icons/, label), in sprite order.
LINKS = [
    ("syd-yt.png", "syd.yt"),
    ("github.png", "GitHub"),
]


def label_width(text):
    """Returns the width of a label in pixels, with a 1-pixel gap between glyphs."""
    return sum(len(GLYPHS[c][0]) for c in text) + len(text) - 1


def draw_label(cell, text, selected):
    """Draws the label centred near the bottom of the cell, on a navy box when selected."""
    width = label_width(text)
    x0 = (CELL - width) // 2
    if selected:
        for y in range(LABEL_TOP - 1, LABEL_TOP + 11):
            for x in range(x0 - 1, x0 + width + 1):
                cell.putpixel((x, y), NAVY)
    x = x0
    for c in text:
        for row_index, row in enumerate(GLYPHS[c]):
            for col, mark in enumerate(row):
                if mark == "#":
                    cell.putpixel((x + col, LABEL_TOP + row_index), WHITE)
        x += len(GLYPHS[c][0]) + 1


def make_cell(icon, text, selected):
    """Returns one 80x80 cell with the icon and its label; a selected icon gets a navy dither."""
    cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    art = icon.convert("RGBA").copy()
    if selected:
        pixels = art.load()
        for y in range(art.height):
            for x in range(art.width):
                if pixels[x, y][3] > 0 and (x + y) % 2 == 0:
                    pixels[x, y] = NAVY
    cell.alpha_composite(art, ICON_AT)
    draw_label(cell, text, selected)
    return cell


def main():
    """Builds the sprite from the icons in icons/ and writes it to Images/ui/."""
    sprite = Image.new("RGBA", (CELL * 2 * len(LINKS), CELL), (0, 0, 0, 0))
    for index, (file_name, text) in enumerate(LINKS):
        icon = Image.open(os.path.join(HERE, "icons", file_name))
        sprite.alpha_composite(make_cell(icon, text, False), (index * 2 * CELL, 0))
        sprite.alpha_composite(make_cell(icon, text, True), ((index * 2 + 1) * CELL, 0))
    sprite.save(OUT, optimize=True)
    print("wrote", os.path.relpath(OUT, ROOT))


if __name__ == "__main__":
    main()
