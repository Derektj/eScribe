#!/usr/bin/env python3
"""Air (SaliHub) - procedural cloud sprites.

Renders soft, sun-lit cumulus sprites with real volume (a short light
march through a density field), wispy fractal edges and a flat,
shaded base, so the Air sky reads as weather and not cotton balls.

    python3 scripts/air-clouds.py frontend/assets/images/air/clouds

Writes, for the "day" and "night" palettes:
    bank-{1,2,3}-{pal}.png   tall fair-weather cumulus for the sky
    deck-{1,2}-{pal}.png     flat stratocumulus tops for the cloud sea
    wisp-{1,2}-{pal}.png     vapour puffs that rush past the canopy
Needs numpy and Pillow. Seeds are fixed, so output is reproducible.
"""

import os
import sys

import numpy as np
from PIL import Image

PALETTES = {
    # lit top, shadowed core, flat base, rim light
    "day": dict(lit=(255, 255, 255), shade=(190, 204, 226), base=(146, 162, 190), ambient=(200, 220, 244)),
    "night": dict(lit=(132, 140, 200), shade=(50, 54, 100), base=(32, 34, 70), ambient=(70, 76, 130)),
}


def value_noise(h, w, cell, rng):
    gh, gw = h // cell + 3, w // cell + 3
    g = rng.random((gh, gw))
    ys = np.arange(h) / cell
    xs = np.arange(w) / cell
    y0 = ys.astype(int)
    x0 = xs.astype(int)
    fy = ys - y0
    fx = xs - x0
    fy = fy * fy * (3 - 2 * fy)
    fx = fx * fx * (3 - 2 * fx)
    a = g[y0][:, x0]
    b = g[y0][:, x0 + 1]
    c = g[y0 + 1][:, x0]
    d = g[y0 + 1][:, x0 + 1]
    top = a + (b - a) * fx[None, :]
    bot = c + (d - c) * fx[None, :]
    return top + (bot - top) * fy[:, None]


def fbm(h, w, base_cell, octaves, rng):
    out = np.zeros((h, w))
    amp, tot, cell = 1.0, 0.0, base_cell
    for _ in range(octaves):
        out += value_noise(h, w, max(2, int(cell)), rng) * amp
        tot += amp
        amp *= 0.5
        cell /= 2
    return out / tot


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def shift(a, dy, dx):
    """a sampled at (y+dy, x+dx), zero outside."""
    h, w = a.shape
    out = np.zeros_like(a)
    ys = slice(max(0, -dy), min(h, h - dy))
    yd = slice(max(0, dy), min(h, h + dy))
    xs = slice(max(0, -dx), min(w, w - dx))
    xd = slice(max(0, dx), min(w, w + dx))
    out[ys, xs] = a[yd, xd]
    return out


def box_blur(a, r):
    if r < 1:
        return a
    k = 2 * r + 1
    p = np.pad(a, r, mode="edge")
    c = np.cumsum(p, axis=0)
    c = np.vstack([np.zeros((1, c.shape[1])), c])
    v = (c[k:] - c[:-k]) / k
    c = np.cumsum(v, axis=1)
    c = np.hstack([np.zeros((c.shape[0], 1)), c])
    return (c[:, k:] - c[:, :-k]) / k


def spheres_field(h, w, spheres):
    """Height field and coverage of a heap of spheres (x, y, r, z)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    hf = np.full((h, w), -1e9)
    for (cx, cy, r, z) in spheres:
        q = r * r - (xx - cx) ** 2 - (yy - cy) ** 2
        top = np.where(q > 0, z + np.sqrt(np.clip(q, 0, None)), -1e9)
        hf = np.maximum(hf, top)
    cov = (hf > -1e8).astype(float)
    hf = np.where(cov > 0, hf, 0)
    # Close holes: anything below covered cloud in a column is cloud.
    filled = np.maximum.accumulate(cov, axis=0)
    holes = (filled > 0) & (cov == 0)
    if holes.any():
        below = np.maximum.accumulate(cov[::-1], axis=0)[::-1]
        holes &= below > 0
        hf = np.where(holes, box_blur(hf, 8), hf)
        cov = np.where(holes, 1.0, cov)
    return hf, cov


def render(h, w, spheres, pal, seed, base_y=None, sun=(0.6, -0.65, 0.45),
           wisp=False, max_alpha=1.0, fray=0.5, fade_base=0.0):
    rng = np.random.default_rng(seed)
    hf, cov = spheres_field(h, w, spheres)
    n = fbm(h, w, 18, 4, rng)
    n2 = fbm(h, w, 6, 2, rng)
    # Soft, frayed edge: blur the coverage, then let noise eat the rim.
    soft = box_blur(cov, max(3, h // 48))
    edge = soft - (1 - soft) * 0 - (n - 0.5) * fray * (1 - soft) * 2.2
    alpha = smoothstep(0.25, 0.85, edge) * smoothstep(0.02, 0.2, soft)
    if wisp:
        alpha = smoothstep(0.05, 0.95, box_blur(cov, h // 18)) * (0.55 + 0.45 * n)
    if base_y is not None:
        yy = np.arange(h)[:, None].astype(float)
        alpha = alpha * (1 - smoothstep(base_y - h * 0.05, base_y + h * 0.02 + n * 8, yy))
        if fade_base > 0:
            # Seen from above: the lower part melts into the deck.
            alpha = alpha * (1 - smoothstep(base_y - h * fade_base, base_y, yy))
    alpha = alpha * max_alpha

    # Smooth the heap so neighbouring billows melt into each other,
    # then add a touch of fine texture.
    H = box_blur(hf, max(3, h // 60)) + (n2 - 0.5) * h * 0.004
    gy, gx = np.gradient(H)
    nx, ny, nz = -gx, -gy, np.ones_like(gx)
    inv = 1 / np.sqrt(nx * nx + ny * ny + nz * nz)
    sx, sy, sz = sun
    sl = np.sqrt(sx * sx + sy * sy + sz * sz)
    ndl = (nx * sx + ny * sy + nz * sz) * inv / sl
    lam = np.clip((ndl + 0.45) / 1.45, 0, 1)  # wrap light: clouds scatter
    # Ambient occlusion in the creases between billows.
    ao = np.clip(1 - (box_blur(H, h // 22) - H) / (h * 0.05), 0.45, 1)
    light = lam * (0.55 + 0.45 * ao)
    if base_y is not None:
        yy = np.arange(h)[:, None].astype(float)
        under = smoothstep(base_y - h * 0.3, base_y, yy)
    else:
        under = np.zeros((h, w))
    light = light * (1 - under * 0.35)

    lit = np.array(pal["lit"], float)
    shade = np.array(pal["shade"], float)
    base = np.array(pal["base"], float)
    amb = np.array(pal["ambient"], float)
    L = np.clip(light, 0, 1)[..., None]
    col = shade + (lit - shade) * np.clip(L * 1.25, 0, 1)
    u = under[..., None] * 0.45
    col = col * (1 - u) + base * u
    col = col + (amb - col) * (0.2 * (1 - L))
    # Silver lining where the cloud is thin.
    rim = smoothstep(0.0, 0.6, alpha / max(max_alpha, 1e-3)) * (1 - smoothstep(0.6, 1.0, alpha / max(max_alpha, 1e-3)))
    col = col + (lit - col) * rim[..., None] * 0.55
    rgba = np.dstack([np.clip(col, 0, 255), np.clip(alpha * 255, 0, 255)]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def heap(w, h, rng, base_y, prof, count, rmin, rmax, foot=True):
    """Pile spheres under a height profile prof(t) in 0..1."""
    sph = []
    for _ in range(count):
        t = rng.uniform(0.06, 0.94)
        top = base_y - prof(t) * h
        y = rng.uniform(top, base_y)
        k = (base_y - y) / max(1.0, base_y - top)
        r = h * rng.uniform(rmin, rmax) * (0.7 + 0.5 * (1 - abs(k - 0.6)))
        r = min(r, (base_y - top) * 0.55 + h * 0.03)
        y = max(y, top + r * 0.8)
        sph.append((t * w, y, r, (y - base_y) * -0.15 + r * 0.2))
    if foot:
        for i in range(10):
            t = 0.08 + 0.84 * i / 9
            r = h * rng.uniform(0.07, 0.1)
            sph.append((t * w, base_y - r * 0.6, r, 0))
    return sph


def main(out):
    os.makedirs(out, exist_ok=True)
    for pal_name, pal in PALETTES.items():
        for k, (towers, seed) in enumerate([(3, 11), (4, 23), (2, 37)], start=1):
            rng = np.random.default_rng(seed)
            w, h = 512, 288
            base_y = h * 0.82
            cs = sorted(rng.uniform(0.25, 0.75, towers))
            hs = rng.uniform(0.35, 0.62, towers)

            def prof(t, cs=cs, hs=hs):
                v = 0.14 * np.sin(np.pi * t) ** 0.5
                for c, hh in zip(cs, hs):
                    v = max(v, hh * max(0.0, 1 - ((t - c) / 0.27) ** 2) ** 0.6)
                return v

            sph = heap(w, h, rng, base_y, prof, 120, 0.07, 0.12)
            img = render(h, w, sph, pal, seed + 100, base_y=base_y)
            img.save(os.path.join(out, f"bank-{k}-{pal_name}.png"), optimize=True)
        for k, seed in enumerate([51, 67], start=1):
            rng = np.random.default_rng(seed)
            w, h = 512, 176
            base_y = h * 0.86

            def dprof(t):
                return 0.2 + 0.32 * np.sin(np.pi * t) ** 0.7

            sph = heap(w, h, rng, base_y, dprof, 60, 0.09, 0.16)
            img = render(h, w, sph, pal, seed + 100, base_y=base_y, sun=(0.3, -0.85, 0.5), fade_base=0.45)
            img.save(os.path.join(out, f"deck-{k}-{pal_name}.png"), optimize=True)
        for k, seed in enumerate([71, 89], start=1):
            rng = np.random.default_rng(seed)
            w, h = 320, 256
            sph = []
            for _ in range(16):
                a = rng.uniform(0, 2 * np.pi)
                rr = rng.uniform(0, 0.2)
                sph.append((w * (0.5 + np.cos(a) * rr), h * (0.5 + np.sin(a) * rr * 0.8),
                            h * rng.uniform(0.12, 0.2), 0))
            img = render(h, w, sph, pal, seed + 100, sun=(0.4, -0.6, 0.7), wisp=True, max_alpha=0.75)
            img.save(os.path.join(out, f"wisp-{k}-{pal_name}.png"), optimize=True)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "frontend/assets/images/air/clouds")
