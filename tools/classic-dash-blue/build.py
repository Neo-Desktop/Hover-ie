#!/usr/bin/env python3
"""
Builds the blue-team versions of the classic-mode dashboard images.

Inputs (the 1995 colours):
    Images/ui/dash_top.394b406c.png
    Images/ui/dash_bottom.4001cfcc.png
Outputs (blue team):
    Images/ui/dash_top_blue.png
    Images/ui/dash_bottom_blue.png

The script makes these changes:
    - The red trim and the craft in the centre of the right panel change to blue.
    - The gold bezels (the frames of the panels, the radar and the top displays, and the
      "HOVER 950" plate) change to silver.
    - The small rectangle that joins the trim in the middle changes from silver to gold.
It keeps the shading of each pixel. It does not change these items:
    - the cork and the marble,
    - the pickup icons (spring, brick wall, cloak),
    - the shield icon,
    - the engine lights.
css/game.css (".retro.team-blue #dash_top" and "#dash_bottom") reads the outputs.

How the script finds the red trim and the gold bezels:
    1. It finds groups of "strong" pixels: pixels with a clear hue that are bright enough. It keeps
       only the large groups, so the small specks in the cork do not change.
    2. It grows the kept groups into touching "loose" pixels for some steps: the highlights and
       the dark edges of the marking. The step limit stops the growth before the cork.

Usage (from the repository root): python3 tools/classic-dash-blue/build.py
Requires: Pillow.
"""
import colorsys
import os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
UI = os.path.join(ROOT, "Images", "ui")

# For each image: the source, the output, the boxes (left, top, right, bottom) that the script
# does not change, the box of the joining rectangle (gold) and the boxes with no cork (see
# SPECK_RULES), and the boxes where every red pixel is part of the trim.
JOBS = [
    {
        "source": "dash_top.394b406c.png",
        "target": "dash_top_blue.png",
        "keep_boxes": [],
        "joint_box": (332, 98, 368, 115),
        "no_cork_boxes": [],
        "trim_boxes": [],
    },
    {
        "source": "dash_bottom.4001cfcc.png",
        "target": "dash_bottom_blue.png",
        # The spring, brick-wall and cloak icons, the shield icon and the engine lights.
        "keep_boxes": [(44, 78, 88, 124), (108, 78, 152, 124), (172, 78, 216, 124),
                       (576, 76, 598, 106), (578, 106, 592, 140)],
        "joint_box": (332, 0, 368, 20),
        "no_cork_boxes": [(250, 20, 450, 166)],
        # A short red line of the trim behind the top-left corner of the right panel. It is too
        # small for a seed group.
        "trim_boxes": [(462, 26, 480, 31)],
    },
]

# Red markings. The cork is orange (near 20 degrees), so the strong red hue limit is small.
RED = {
    "strong": lambda h, s, v: (h <= 10 / 360.0 or h >= 350 / 360.0) and s >= 0.55 and v >= 0.30,
    "loose": lambda h, s, v: (h <= 36 / 360.0 or h >= 320 / 360.0) and s >= 0.30 and v >= 0.20,
    "min_group": 40,
    "grow_steps": 2,
}

# Gold bezels. The dark edges of a bezel have the same hue but a low value.
GOLD = {
    "strong": lambda h, s, v: 38 / 360.0 <= h <= 64 / 360.0 and s >= 0.35 and v >= 0.33,
    "loose": lambda h, s, v: 25 / 360.0 <= h <= 70 / 360.0 and s >= 0.15 and v >= 0.03,
    "min_group": 25,
    "grow_steps": 6,
}

# Edge of a bezel: grown pixels up to FULL_STEPS get all of the silver colour. The next
# FADE_STEPS steps fade into the original colour. A grown pixel with fewer than
# SPUR_MIN_NEIGHBOURS marked neighbours sticks out, and the script does not change it.
FULL_STEPS = 3
FADE_STEPS = 3
SPUR_MIN_NEIGHBOURS = 4
# The dark shadow at the inner edge of a bezel touches the cork. A grown pixel darker than
# DARK_FULL_VALUE keeps some of its warm colour (down to DARK_MIN_WEIGHT of silver at value 0),
# so the shadow fades into the cork as it does on the red dashboard.
DARK_FULL_VALUE = 0.50
DARK_MIN_WEIGHT = 0.35
# The cork is orange. A grown pixel at the edge of a bezel (EDGE_MIN_OUTSIDE or more of its 8
# neighbours are not bezel pixels) with a hue below WARM_FULL_HUE gets less silver, down to none
# at WARM_ZERO_HUE, so the line between the bezel shadow and the cork stays soft. Orange pixels in
# the bezel (reflections) are not at the edge, so they change to silver.
WARM_ZERO_HUE = 28 / 360.0
WARM_FULL_HUE = 44 / 360.0
EDGE_MIN_OUTSIDE = 3

# Specks in a bezel. Each rule gives the speck colour and the minimum number of bezel pixels in
# its 8 neighbours (outside and inside the job's "no_cork_boxes"). The checks run SPECK_PASSES times.
#   - Orange and red reflections need 5 bezel neighbours, so the cork at the edge of a bezel
#     (also orange) does not change. In a job's "no_cork_boxes" (the radar bezel, which does not
#     touch the cork) they need only 3.
#   - Yellow specks at the outer edge of a bezel need only 1 bezel neighbour.
SPECK_RULES = [
    (lambda h, s, v: (h <= 80 / 360.0 or h >= 330 / 360.0) and s >= 0.20, 5, 3),
    (lambda h, s, v: 38 / 360.0 <= h <= 80 / 360.0 and s >= 0.30 and v >= 0.40, 1, 1),
]
SPECK_PASSES = 3

# The blue of the blue-team craft texture (3d/Textures/Hover_A_BLUE.jpg).
BLUE_HUE = 222 / 360.0
# Silver: a cool grey with a small blue tint.
SILVER_HUE = 215 / 360.0
SILVER_SATURATION = 0.08
SILVER_VALUE = 1.0
# Gold: the grey rectangle gets the hue of the gold bezels of the red dashboard. Only grey pixels (saturation below
# JOINT_MAX_SATURATION) change.
JOINT_HUE = 48 / 360.0
JOINT_SATURATION = 0.65
JOINT_VALUE = 1.0
JOINT_MAX_SATURATION = 0.35


def in_boxes(x, y, boxes):
    """Returns True when the point (x, y) is in one of the boxes."""
    return any(left <= x < right and top <= y < bottom for left, top, right, bottom in boxes)


def neighbours(x, y, width, height):
    """Yields the 8 neighbours of (x, y) that are in the image."""
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            nx, ny = x + dx, y + dy
            if (dx or dy) and 0 <= nx < width and 0 <= ny < height:
                yield nx, ny


def find_marking(hsv, width, height, keep_boxes, rule):
    """Returns the pixels in the markings that the rule finds, as a dictionary.

    Step 1 finds groups of strong pixels and keeps the groups with rule["min_group"] pixels or
    more. Step 2 grows the kept groups into touching loose pixels, rule["grow_steps"] times.
    The value of each pixel is its growth step: 0 for a strong pixel, 1 or more for a grown pixel.
    """
    allowed = {xy: value for xy, value in hsv.items() if not in_boxes(xy[0], xy[1], keep_boxes)}
    strong = {xy for xy, value in allowed.items() if rule["strong"](*value)}
    loose = {xy for xy, value in allowed.items() if rule["loose"](*value)}
    marked = {}
    seen = set()
    for start in strong:
        if start in seen:
            continue
        group = [start]
        seen.add(start)
        index = 0
        while index < len(group):
            for xy in neighbours(*group[index], width, height):
                if xy in strong and xy not in seen:
                    seen.add(xy)
                    group.append(xy)
            index += 1
        if len(group) >= rule["min_group"]:
            marked.update(dict.fromkeys(group, 0))
    for step in range(1, rule["grow_steps"] + 1):
        added = {near for xy in marked for near in neighbours(*xy, width, height)
                 if near in loose and near not in marked}
        marked.update(dict.fromkeys(added, step))
    return marked


def remove_spurs(marked, width, height):
    """Removes the grown pixels that stick out from a marking, so its edge is smooth.

    A grown pixel with fewer than SPUR_MIN_NEIGHBOURS marked neighbours is a spur. The check runs
    until no spur is left.
    """
    while True:
        spurs = [xy for xy, step in marked.items() if step > 0 and
                 sum(1 for near in neighbours(*xy, width, height) if near in marked)
                 < SPUR_MIN_NEIGHBOURS]
        if not spurs:
            return marked
        for xy in spurs:
            del marked[xy]


def blend_weight(step, hue, value, at_edge):
    """Returns how much of the new colour a pixel gets (0 to 1).

    Pixels near the strong core get all of the new colour. The outer grown pixels get less, so
    the edge of a marking fades into the cork and the marble. Dark grown pixels, and orange
    (cork-coloured) grown pixels at the edge of the marking, also get less.
    """
    if step == 0:
        return 1.0
    weight = 1.0
    if step > FULL_STEPS:
        weight = max(0.0, 1.0 - (step - FULL_STEPS) / float(FADE_STEPS + 1))
    if value < DARK_FULL_VALUE:
        dark = DARK_MIN_WEIGHT + (1.0 - DARK_MIN_WEIGHT) * value / DARK_FULL_VALUE
        weight = min(weight, dark)
    if at_edge and hue < WARM_FULL_HUE:
        warm = max(0.0, (hue - WARM_ZERO_HUE) / (WARM_FULL_HUE - WARM_ZERO_HUE))
        weight = min(weight, warm)
    return weight


def add_specks(marked, hsv, width, height, keep_boxes, no_cork_boxes):
    """Adds to the bezel pixels the warm specks that bezel pixels surround (growth step 0)."""
    for _ in range(SPECK_PASSES):
        added = set()
        for xy in {near for xy in marked for near in neighbours(*xy, width, height)}:
            if xy in marked or xy not in hsv or in_boxes(xy[0], xy[1], keep_boxes):
                continue
            count = sum(1 for near in neighbours(*xy, width, height) if near in marked)
            no_cork = in_boxes(xy[0], xy[1], no_cork_boxes)
            if any(rule(*hsv[xy]) and count >= (minimum_no_cork if no_cork else minimum)
                   for rule, minimum, minimum_no_cork in SPECK_RULES):
                added.add(xy)
        marked.update(dict.fromkeys(added, 0))
    return marked


def hue_offset(h):
    """Returns the signed distance of the hue h from red (0), in the range -0.5 to 0.5."""
    return h if h < 0.5 else h - 1.0


def to_blue(h, s, v):
    """Returns the blue HSV colour for a red pixel. It keeps the small hue offset of the pixel."""
    return (BLUE_HUE + hue_offset(h)) % 1.0, s, v


def to_silver(h, s, v):
    """Returns the silver HSV colour for a gold bezel pixel."""
    return SILVER_HUE, s * SILVER_SATURATION, v * SILVER_VALUE


def to_gold(h, s, v):
    """Returns the gold HSV colour for a grey pixel of the joining rectangle."""
    return JOINT_HUE, JOINT_SATURATION, min(1.0, v * JOINT_VALUE)


def build(job):
    """Writes the blue-team copy of one dashboard image."""
    image = Image.open(os.path.join(UI, job["source"])).convert("RGBA")
    pixels = image.load()
    width, height = image.size
    hsv = {}
    for y in range(height):
        for x in range(width):
            r, g, b, a = pixels[x, y]
            if a:
                hsv[(x, y)] = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    # Each change is (new HSV colour, weight of the new colour).
    changes = {}
    bezels = remove_spurs(find_marking(hsv, width, height, job["keep_boxes"], GOLD), width, height)
    bezels = add_specks(bezels, hsv, width, height, job["keep_boxes"], job["no_cork_boxes"])
    for xy, step in bezels.items():
        outside = sum(1 for near in neighbours(*xy, width, height) if near not in bezels)
        weight = blend_weight(step, hsv[xy][0], hsv[xy][2], outside >= EDGE_MIN_OUTSIDE)
        changes[xy] = (to_silver(*hsv[xy]), weight)
    for xy in find_marking(hsv, width, height, job["keep_boxes"], RED):
        changes[xy] = (to_blue(*hsv[xy]), 1.0)
    for xy, value in hsv.items():
        if in_boxes(xy[0], xy[1], job["trim_boxes"]) and RED["loose"](*value):
            changes[xy] = (to_blue(*value), 1.0)
    for xy, (h, s, v) in hsv.items():
        if in_boxes(xy[0], xy[1], [job["joint_box"]]) and s < JOINT_MAX_SATURATION:
            changes[xy] = (to_gold(h, s, v), 1.0)
    for (x, y), ((h, s, v), weight) in changes.items():
        new = colorsys.hsv_to_rgb(h, s, v)
        old = pixels[x, y]
        mixed = [round((weight * n * 255) + (1.0 - weight) * o) for n, o in zip(new, old[:3])]
        pixels[x, y] = (mixed[0], mixed[1], mixed[2], old[3])
    image.save(os.path.join(UI, job["target"]), optimize=True)
    print("wrote", os.path.relpath(os.path.join(UI, job["target"]), ROOT))


def main():
    """Builds every blue dashboard image."""
    for job in JOBS:
        build(job)


if __name__ == "__main__":
    main()
