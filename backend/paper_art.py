"""Paper art for the monogram papers (Botanical, Deco, Quill, Ribbon, Swoosh).

One source of truth for each paper:

* `paper_svg(theme, variant)` returns a full-page SVG (816 x 1056, letter
  at 96 dpi). The app draws it natively (react-native-svg) for the Drive
  paper tiles and the page previews, so what writers pick is exactly what
  they get.
* `paper_html(theme, variant)` wraps the same SVG in the `<section
  class="mee-cover mee-monogram">` block the editor inserts into a new
  document.

The art keeps to the margins so text on top stays readable: the writing
area (roughly x 96-720, y 130-930) only ever gets very faint touches.
Only SVG features react-native-svg draws are used: paths, circles,
ellipses, lines, groups with transforms, linear and radial gradients.
"""

from __future__ import annotations

import math
import re
from typing import Callable

W, H = 816, 1056

# Colour stories. `deep` draws lines, `mid` fills, `soft` washes,
# `paper` is the sheet. Kept gentle so ink on top stays the hero.
PALETTES: list[dict[str, str]] = [
    {"name": "Ivory & Gold", "paper": "#FFFDF8", "deep": "#7A5C3E", "mid": "#B8925A", "soft": "#EFE3CC"},
    {"name": "Sage", "paper": "#FAFCF7", "deep": "#46634A", "mid": "#7F9B78", "soft": "#DCE8D6"},
    {"name": "Lagoon", "paper": "#F7FBFA", "deep": "#1F5E5B", "mid": "#3F8A84", "soft": "#D3E8E4"},
    {"name": "Terracotta", "paper": "#FFFAF6", "deep": "#8A3C17", "mid": "#D2642D", "soft": "#F6D9C8"},
    {"name": "Navy & Silver", "paper": "#F8F9FC", "deep": "#223A63", "mid": "#5D7BAA", "soft": "#DCE4F1"},
    {"name": "Plum", "paper": "#FCF8FB", "deep": "#5B2B4E", "mid": "#9A5B87", "soft": "#EEDDE9"},
    {"name": "Charcoal", "paper": "#FBFBFA", "deep": "#2F2F2D", "mid": "#6E6C66", "soft": "#E4E2DD"},
    {"name": "Rose", "paper": "#FFF8F8", "deep": "#8E3B4A", "mid": "#D07A88", "soft": "#F7DDE1"},
]

# Each theme starts on a different colour so v1 papers don't all match.
THEME_PALETTE_START = {"botanical": 1, "deco": 0, "quill": 3, "ribbon": 2, "swoosh": 2}


def palette_for(theme: str, variant: int) -> dict[str, str]:
    start = THEME_PALETTE_START.get(theme, 0)
    return PALETTES[(start + variant - 1) % len(PALETTES)]


def _f(x: float) -> str:
    return f"{x:.1f}".rstrip("0").rstrip(".")


# ── geometry helpers ────────────────────────────────────────────────────


def _bez(p0, p1, p2, p3, t):
    u = 1 - t
    x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
    y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
    dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0])
    dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1])
    return x, y, math.degrees(math.atan2(dy, dx))


def _leaf(x, y, angle, length, width, fill, vein, opacity):
    """Almond leaf whose base sits at (x, y), pointing along `angle`."""
    l, w = length, width
    d = f"M0 0 C {_f(l*0.3)} {_f(-w)}, {_f(l*0.75)} {_f(-w*0.9)}, {_f(l)} 0 C {_f(l*0.75)} {_f(w*0.9)}, {_f(l*0.3)} {_f(w)}, 0 0 Z"
    return (
        f'<g transform="translate({_f(x)} {_f(y)}) rotate({_f(angle)})" opacity="{opacity}">'
        f'<path d="{d}" fill="{fill}"/>'
        f'<path d="M0 0 Q {_f(l*0.5)} {_f(-w*0.12)}, {_f(l*0.92)} 0" stroke="{vein}" stroke-width="1.1" fill="none" opacity="0.55"/>'
        "</g>"
    )


def _defs(p, extra: str = "") -> str:
    return (
        "<defs>"
        f'<radialGradient id="vg" cx="50%" cy="45%" r="75%">'
        f'<stop offset="0.7" stop-color="{p["paper"]}" stop-opacity="0"/>'
        f'<stop offset="1" stop-color="{p["soft"]}" stop-opacity="0.55"/>'
        "</radialGradient>"
        f'<linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{p["mid"]}"/><stop offset="1" stop-color="{p["deep"]}"/>'
        "</linearGradient>"
        f"{extra}</defs>"
    )


def _sheet(p) -> str:
    return f'<rect x="0" y="0" width="{W}" height="{H}" fill="{p["paper"]}"/><rect x="0" y="0" width="{W}" height="{H}" fill="url(#vg)"/>'


# ── Botanical ───────────────────────────────────────────────────────────


def _branch(p0, p1, p2, p3, p, leaves=16, size=34, berries=True, seed=0):
    out = [
        f'<path d="M{_f(p0[0])} {_f(p0[1])} C {_f(p1[0])} {_f(p1[1])}, {_f(p2[0])} {_f(p2[1])}, {_f(p3[0])} {_f(p3[1])}" '
        f'stroke="{p["deep"]}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity="0.7"/>'
    ]
    for i in range(leaves):
        t = 0.06 + 0.9 * i / max(1, leaves - 1)
        x, y, a = _bez(p0, p1, p2, p3, t)
        side = 1 if (i + seed) % 2 == 0 else -1
        taper = 0.55 + 0.45 * math.sin(math.pi * min(1.0, t * 1.1))
        ln = size * taper
        out.append(_leaf(x, y, a + side * 48, ln, ln * 0.34, "url(#leaf)", p["paper"], "0.82" if i % 3 else "0.62"))
    if berries:
        for i in range(0, leaves, 4):
            t = 0.12 + 0.85 * i / max(1, leaves - 1)
            x, y, a = _bez(p0, p1, p2, p3, t)
            r = math.radians(a - 90 if i % 8 else a + 90)
            bx, by = x + math.cos(r) * 16, y + math.sin(r) * 16
            out.append(f'<circle cx="{_f(bx)}" cy="{_f(by)}" r="4.2" fill="{p["mid"]}" opacity="0.85"/>')
            out.append(f'<circle cx="{_f(bx + 7)}" cy="{_f(by + 3)}" r="3.2" fill="{p["deep"]}" opacity="0.6"/>')
    return "".join(out)


def botanical(variant: int, p) -> str:
    layout = (variant - 1) % 4
    parts = []
    if layout == 0:  # opposite corners
        parts.append(_branch((-10, 230), (40, 120), (140, 40), (360, 30), p, 15, 36))
        parts.append(_branch((826, 820), (770, 940), (660, 1020), (440, 1030), p, 15, 36, seed=1))
    elif layout == 1:  # wreath frame along all sides, light
        parts.append(_branch((40, 980), (20, 700), (20, 380), (60, 60), p, 22, 24))
        parts.append(_branch((776, 60), (800, 380), (800, 700), (760, 990), p, 22, 24, seed=1))
        parts.append(_branch((120, 36), (300, 10), (520, 10), (700, 40), p, 12, 22, berries=False))
        parts.append(_branch((700, 1022), (520, 1046), (300, 1046), (120, 1020), p, 12, 22, berries=False, seed=1))
    elif layout == 2:  # one tall stem down the right margin
        parts.append(_branch((790, 1060), (720, 760), (820, 360), (744, 40), p, 26, 40))
        parts.append(_branch((760, 640), (700, 600), (680, 520), (700, 450), p, 6, 26, berries=False))
    else:  # garland across the top + sprig bottom-left
        parts.append(_branch((-10, 70), (220, 150), (600, 150), (826, 60), p, 22, 30))
        parts.append(_branch((-10, 1000), (60, 960), (150, 980), (230, 1040), p, 8, 30, seed=1))
    return _defs(p) + _sheet(p) + "".join(parts)


# ── Deco ────────────────────────────────────────────────────────────────


def _fan(cx, cy, r, rays, p, flip=False, rings=4):
    s = -1 if flip else 1
    out = [f'<g transform="translate({_f(cx)} {_f(cy)}) scale(1 {s})">']
    for k in range(rings):
        rr = r - k * (r / (rings + 1.4))
        out.append(f'<path d="M{_f(-rr)} 0 A {_f(rr)} {_f(rr)} 0 0 1 {_f(rr)} 0" stroke="{p["mid"]}" stroke-width="{2.2 if k == 0 else 1.3}" fill="none" opacity="{0.9 - k*0.15:.2f}"/>')
    for i in range(rays + 1):
        a = math.pi + math.pi * i / rays
        x1, y1 = math.cos(a) * r * 0.22, math.sin(a) * r * 0.22
        x2, y2 = math.cos(a) * r * 0.92, math.sin(a) * r * 0.92
        out.append(f'<line x1="{_f(x1)}" y1="{_f(y1)}" x2="{_f(x2)}" y2="{_f(y2)}" stroke="{p["mid"]}" stroke-width="1.2" opacity="0.6"/>')
    out.insert(1, f'<path d="M{_f(-r)} 0 A {_f(r)} {_f(r)} 0 0 1 {_f(r)} 0 Z" fill="{p["soft"]}" opacity="0.45"/>')
    out.append(f'<path d="M{_f(-r*0.2)} 0 A {_f(r*0.2)} {_f(r*0.2)} 0 0 1 {_f(r*0.2)} 0 Z" fill="url(#gold)" opacity="0.9"/>')
    out.append("</g>")
    return "".join(out)


def _deco_frame(inset, p, step=22, width=1.4, opacity=0.85):
    i, s = inset, step
    x0, y0, x1, y1 = i, i, W - i, H - i
    d = (
        f"M{x0+s} {y0} L{x1-s} {y0} L{x1-s} {y0+s} L{x1} {y0+s} L{x1} {y1-s} L{x1-s} {y1-s} L{x1-s} {y1} "
        f"L{x0+s} {y1} L{x0+s} {y1-s} L{x0} {y1-s} L{x0} {y0+s} L{x0+s} {y0+s} Z"
    )
    return f'<path d="{d}" stroke="{p["mid"]}" stroke-width="{width}" fill="none" opacity="{opacity}"/>'


def deco(variant: int, p) -> str:
    layout = (variant - 1) % 4
    gold = (
        f'<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{p["mid"]}"/><stop offset="1" stop-color="{p["deep"]}"/></linearGradient>'
    )
    parts = [_deco_frame(30, p, 24, 2.4), _deco_frame(44, p, 18, 1.1, 0.65)]
    if layout in (0, 2):
        parts.append(_fan(W / 2, 128, 118, 20, p))
        parts.append(_fan(W / 2, H - 128, 118, 20, p, flip=True))
    if layout in (1, 2):
        for cx, cy, sx, sy in ((42, 42, 1, 1), (W - 42, 42, -1, 1), (42, H - 42, 1, -1), (W - 42, H - 42, -1, -1)):
            parts.append(f'<g transform="translate({_f(cx)} {_f(cy)}) scale({sx} {sy})">')
            for k in range(5):
                rr = 30 + k * 16
                parts.append(f'<path d="M{rr} 0 A {rr} {rr} 0 0 1 0 {rr}" stroke="{p["mid"]}" stroke-width="1" fill="none" opacity="{0.75 - k*0.11:.2f}"/>')
            parts.append(f'<path d="M0 0 L22 0 L0 22 Z" fill="url(#gold)" opacity="0.9"/></g>')
    if layout == 3:
        # Skyline columns rising from the bottom, sun fan at top.
        parts.append(_fan(W / 2, 130, 110, 24, p))
        for k, h in enumerate((70, 110, 150, 110, 70)):
            x = W / 2 - 150 + k * 60
            parts.append(f'<rect x="{_f(x + 12)}" y="{_f(H - 42 - h)}" width="36" height="{h}" fill="none" stroke="{p["mid"]}" stroke-width="1" opacity="0.7"/>')
            parts.append(f'<line x1="{_f(x + 30)}" y1="{_f(H - 42 - h + 10)}" x2="{_f(x + 30)}" y2="{_f(H - 52)}" stroke="{p["mid"]}" stroke-width="0.8" opacity="0.5"/>')
    # Diamonds at the side midpoints.
    for cx, cy in ((30, H / 2), (W - 30, H / 2), (W / 2, 30), (W / 2, H - 30)):
        parts.append(f'<path d="M{_f(cx)} {_f(cy-9)} L{_f(cx+9)} {_f(cy)} L{_f(cx)} {_f(cy+9)} L{_f(cx-9)} {_f(cy)} Z" fill="{p["paper"]}" stroke="{p["mid"]}" stroke-width="1.2"/>')
        parts.append(f'<circle cx="{_f(cx)}" cy="{_f(cy)}" r="2.6" fill="{p["deep"]}"/>')
    return _defs(p, gold) + _sheet(p) + "".join(parts)


# ── Quill ───────────────────────────────────────────────────────────────


def _feather(x, y, angle, length, p, opacity=0.85):
    """Feather with its nib at (x, y), pointing up-left along `angle`."""
    out = [f'<g transform="translate({_f(x)} {_f(y)}) rotate({_f(angle)})" opacity="{opacity}">']
    vane = []
    n = 46
    for i in range(n):
        t = i / (n - 1)
        sx = length * (0.18 + 0.82 * t)
        reach = length * 0.16 * math.sin(math.pi * min(1, (t * 1.05))) ** 0.8
        if reach < 2:
            continue
        for side in (1, -1):
            r = reach * (1 if side > 0 else 0.82)
            # Gaps in the vane, like a real feather.
            if (i % 11 == 7 and side > 0) or (i % 13 == 5 and side < 0):
                continue
            vane.append(
                f'<path d="M{_f(sx)} 0 Q {_f(sx + r*0.35)} {_f(side*r*0.55)}, {_f(sx + r*0.75)} {_f(side*r)}" '
                f'stroke="url(#vane)" stroke-width="1.5" fill="none" stroke-linecap="round"/>'
            )
    out.append(f'<path d="M{_f(length*0.18)} 0 C {_f(length*0.5)} {_f(-length*0.13)}, {_f(length*0.9)} {_f(-length*0.12)}, {_f(length*1.02)} 0 C {_f(length*0.9)} {_f(length*0.1)}, {_f(length*0.5)} {_f(length*0.11)}, {_f(length*0.18)} 0 Z" fill="{p["soft"]}" opacity="0.7"/>')
    out.extend(vane)
    out.append(f'<path d="M0 0 L{_f(length*1.04)} 0" stroke="{p["deep"]}" stroke-width="2.6" stroke-linecap="round"/>')
    out.append(f'<path d="M-14 0 L0 -3.5 L0 3.5 Z" fill="{p["deep"]}"/>')
    out.append("</g>")
    return "".join(out)


def _swash(x, y, w, p, flip=False, opacity=0.75):
    """A calligraphic swash with thick-thin stroke, as a filled shape."""
    s = -1 if flip else 1
    d = (
        f"M0 0 C {_f(w*0.18)} {_f(-28*s)}, {_f(w*0.38)} {_f(26*s)}, {_f(w*0.56)} {_f(-4*s)} "
        f"C {_f(w*0.7)} {_f(-26*s)}, {_f(w*0.86)} {_f(-10*s)}, {_f(w)} {_f(-22*s)} "
        f"C {_f(w*0.86)} {_f(-4*s)}, {_f(w*0.7)} {_f(-18*s)}, {_f(w*0.56)} {_f(4*s)} "
        f"C {_f(w*0.38)} {_f(34*s)}, {_f(w*0.18)} {_f(-18*s)}, 0 0 Z"
    )
    return f'<g transform="translate({_f(x)} {_f(y)})" opacity="{opacity}"><path d="{d}" fill="url(#ink)"/></g>'


def quill(variant: int, p) -> str:
    layout = (variant - 1) % 4
    grads = (
        f'<linearGradient id="vane" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{p["deep"]}" stop-opacity="0.9"/>'
        f'<stop offset="1" stop-color="{p["mid"]}" stop-opacity="0.55"/></linearGradient>'
        f'<linearGradient id="ink" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{p["deep"]}"/>'
        f'<stop offset="1" stop-color="{p["mid"]}"/></linearGradient>'
    )
    parts = []
    dots = []
    if layout == 0:
        parts.append(_feather(470, 1012, -50, 390, p))
        parts.append(_swash(96, 78, 300, p))
        dots = [(452, 1024, 5), (432, 1032, 3), (480, 1036, 2.5), (418, 1016, 2)]
    elif layout == 1:
        parts.append(_feather(330, 330, -132, 330, p))
        parts.append(_swash(W - 96 - 320, H - 70, 320, p, flip=True))
        dots = [(342, 344, 4), (358, 352, 2.5), (322, 352, 2)]
    elif layout == 2:
        parts.append(_feather(W - 70, 470, -96, 420, p, 0.75))
        parts.append(_swash(96, 70, 260, p))
        parts.append(_swash(96, H - 64, 260, p, flip=True))
    else:
        parts.append(_feather(80, 1010, -62, 330, p))
        parts.append(_feather(W - 80, 1010, -118, 330, p))
        parts.append(_swash(W / 2 - 170, 76, 340, p))
        dots = [(76, 1022, 4), (W - 76, 1022, 4)]
    for x, y, r in dots:
        parts.append(f'<circle cx="{_f(x)}" cy="{_f(y)}" r="{r}" fill="{p["deep"]}" opacity="0.7"/>')
    # Hairline rule under the header area.
    parts.append(f'<line x1="96" y1="118" x2="{W-96}" y2="118" stroke="{p["mid"]}" stroke-width="0.8" opacity="0.35"/>')
    return _defs(p, grads) + _sheet(p) + "".join(parts)


# ── Ribbon ──────────────────────────────────────────────────────────────


def _ribbon_path(x, top, bottom, amp, width, waves, horizontal=False):
    pts_l, pts_r = [], []
    n = 80
    for i in range(n + 1):
        t = i / n
        y = top + (bottom - top) * t
        cx = x + amp * math.sin(t * math.pi * waves)
        # Ribbons look twisted where the curve turns: narrow there.
        tw = width * (0.55 + 0.45 * abs(math.cos(t * math.pi * waves)))
        pts_l.append((cx - tw / 2, y))
        pts_r.append((cx + tw / 2, y))
    poly = pts_l + list(reversed(pts_r))
    if horizontal:
        poly = [(py, px) for px, py in poly]
    return "M" + " L".join(f"{_f(a)} {_f(b)}" for a, b in poly) + " Z"


def ribbon(variant: int, p) -> str:
    layout = (variant - 1) % 4
    grads = (
        f'<linearGradient id="silk" x1="0" y1="0" x2="1" y2="0">'
        f'<stop offset="0" stop-color="{p["deep"]}"/><stop offset="0.45" stop-color="{p["mid"]}"/>'
        f'<stop offset="0.6" stop-color="{p["soft"]}"/><stop offset="1" stop-color="{p["mid"]}"/></linearGradient>'
        f'<linearGradient id="silkH" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0" stop-color="{p["deep"]}"/><stop offset="0.45" stop-color="{p["mid"]}"/>'
        f'<stop offset="0.6" stop-color="{p["soft"]}"/><stop offset="1" stop-color="{p["mid"]}"/></linearGradient>'
    )
    parts = []

    def vertical(x, flip=False):
        d = _ribbon_path(x, -10, H - 120, 14, 34, 3.5)
        g = f'<g transform="translate({W} 0) scale(-1 1)">' if flip else "<g>"
        tail_y = H - 120
        tail = (
            f'<path d="M{x-17} {tail_y-4} L{x+17} {tail_y-4} L{x+20} {tail_y+90} L{x} {tail_y+62} L{x-20} {tail_y+90} Z" fill="url(#silk)" opacity="0.9"/>'
        )
        hair = f'<path d="M{x+34} 0 L{x+34} {H}" stroke="{p["mid"]}" stroke-width="0.8" opacity="0.4"/>'
        return g + f'<path d="{d}" fill="url(#silk)" opacity="0.9"/>' + tail + hair + "</g>"

    if layout == 0:
        parts.append(vertical(46))
    elif layout == 1:
        parts.append(vertical(46, flip=True))
    elif layout == 2:
        parts.append(vertical(40))
        parts.append(vertical(40, flip=True))
    else:
        d = _ribbon_path(54, -10, W + 10, 12, 30, 3, horizontal=True)
        parts.append(f'<path d="{d}" fill="url(#silkH)" opacity="0.9"/>')
        parts.append(f'<path d="M0 92 L{W} 92" stroke="{p["mid"]}" stroke-width="0.8" opacity="0.4"/>')
        # A small bow where the ribbon crosses the middle.
        cx, cy = W / 2, 54
        parts.append(f'<path d="M{cx} {cy} C {cx-60} {cy-46}, {cx-74} {cy+40}, {cx} {cy} Z" fill="url(#silk)" opacity="0.95"/>')
        parts.append(f'<path d="M{cx} {cy} C {cx+60} {cy-46}, {cx+74} {cy+40}, {cx} {cy} Z" fill="url(#silk)" opacity="0.95"/>')
        parts.append(f'<path d="M{cx-6} {cy} L{cx-30} {cy+80} L{cx-16} {cy+70} L{cx-8} {cy+86} Z" fill="url(#silk)" opacity="0.9"/>')
        parts.append(f'<path d="M{cx+6} {cy} L{cx+30} {cy+80} L{cx+16} {cy+70} L{cx+8} {cy+86} Z" fill="url(#silk)" opacity="0.9"/>')
        parts.append(f'<circle cx="{cx}" cy="{cy}" r="9" fill="{p["deep"]}"/>')
    return _defs(p, grads) + _sheet(p) + "".join(parts)


# ── Swoosh ──────────────────────────────────────────────────────────────


def _waves(p, top=True, depth=150, seed=0):
    out = []
    layers = [(1.0, 0.22, "url(#wa)"), (0.78, 0.35, "url(#wb)"), (0.55, 0.85, "url(#wc)")]
    for k, (scale, op, fill) in enumerate(layers):
        dep = depth * scale
        ph = (k + seed) * 0.9
        pts = []
        for i in range(0, 41):
            x = W * i / 40
            y = dep * (0.62 + 0.38 * math.sin(x / W * math.pi * 2.2 + ph))
            pts.append((x, y))
        d = "M0 0 L" + " L".join(f"{_f(x)} {_f(y)}" for x, y in pts) + f" L{W} 0 Z"
        line = "M" + " L".join(f"{_f(x)} {_f(y)}" for x, y in pts)
        g = "<g>" if top else f'<g transform="translate({W} {H}) rotate(180)">'
        out.append(g + f'<path d="{d}" fill="{fill}" opacity="{op}"/>')
        if k == 2:
            out.append(f'<path d="{line}" stroke="{p["deep"]}" stroke-width="1.2" fill="none" opacity="0.5"/>')
        out.append("</g>")
    return "".join(out)


def swoosh(variant: int, p) -> str:
    layout = (variant - 1) % 4
    grads = (
        f'<linearGradient id="wa" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{p["soft"]}"/><stop offset="1" stop-color="{p["mid"]}"/></linearGradient>'
        f'<linearGradient id="wb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{p["mid"]}"/><stop offset="1" stop-color="{p["soft"]}"/></linearGradient>'
        f'<linearGradient id="wc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{p["mid"]}"/><stop offset="1" stop-color="{p["deep"]}"/></linearGradient>'
    )
    parts = []
    if layout == 0:
        parts.append(_waves(p, True, 150))
        parts.append(_waves(p, False, 120, seed=2))
    elif layout == 1:
        parts.append(_waves(p, False, 190, seed=1))
    elif layout == 2:
        parts.append(_waves(p, True, 200, seed=3))
    else:
        parts.append(_waves(p, True, 110, seed=1))
        parts.append(_waves(p, False, 110, seed=1))
        # A single sweeping line through the margin.
        parts.append(f'<path d="M-10 {H*0.62} C {W*0.2} {H*0.5}, {W*0.1} {H*0.85}, 70 {H+10}" stroke="url(#wc)" stroke-width="3" fill="none" opacity="0.45"/>')
    return _defs(p, grads) + _sheet(p) + "".join(parts)


THEMES: dict[str, Callable[[int, dict], str]] = {
    "botanical": botanical,
    "deco": deco,
    "quill": quill,
    "ribbon": ribbon,
    "swoosh": swoosh,
}


def paper_svg(theme: str, variant: int) -> str:
    fn = THEMES[theme]
    p = palette_for(theme, variant)
    body = fn(variant, p)
    # Unique gradient ids, so two papers on one screen never share them.
    pre = f"{theme[:3]}{variant}"
    body = re.sub(r'id="([a-zA-Z]+)"', lambda m: f'id="{pre}{m.group(1)}"', body)
    body = re.sub(r"url\(#([a-zA-Z]+)\)", lambda m: f"url(#{pre}{m.group(1)})", body)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" '
        f'preserveAspectRatio="xMidYMid slice">{body}</svg>'
    )


def paper_html(theme: str, variant: int) -> str:
    """The block the editor inserts. The SVG fills the page behind any
    text; it is marked aria-hidden so the editor treats it as art."""
    svg = paper_svg(theme, variant).replace(
        "<svg ",
        '<svg aria-hidden="true" style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;" ',
        1,
    )
    p = palette_for(theme, variant)
    return (
        '<section class="mee-cover mee-monogram" style="'
        f"--mee-bg:{p['paper']};--mee-ink:#1C1C1A;--mee-accent:{p['mid']};--mee-muted:{p['deep']};"
        f"background:{p['paper']};color:#1C1C1A;"
        'padding:56px;page-break-after:always;min-height:100vh;position:relative;overflow:hidden;">'
        + svg
        + "</section>"
    )


def parse_paper_id(template_id: str) -> tuple[str, int] | None:
    """monogram_deco -> ("deco", 1); monogram_deco_v3 -> ("deco", 3)."""
    if not template_id.startswith("monogram_"):
        return None
    rest = template_id[len("monogram_"):]
    variant = 1
    if "_v" in rest:
        rest, _, v = rest.rpartition("_v")
        if not v.isdigit():
            return None
        variant = int(v)
    if rest not in THEMES:
        return None
    return rest, variant


def apply_paper_art(templates: list[dict]) -> None:
    """Swap every monogram paper's HTML for the new art, in place."""
    for t in templates:
        if t.get("type") != "monogram_paper":
            continue
        parsed = parse_paper_id(t["id"])
        if not parsed:
            continue
        theme, variant = parsed
        t["html"] = paper_html(theme, variant)
        t["palette"] = palette_for(theme, variant)["name"]
