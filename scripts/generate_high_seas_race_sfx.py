"""High Seas race: original placeholder ambience (numpy only).

Writes three small mono WAVs to
frontend/assets/sounds/high-seas/race/:
  sea.wav      seamless 6 s loop of wash and hull slap
  rain.wav     seamless 4 s loop of rain on water
  thunder.wav  one 3.5 s rolling thunderclap

Licensed recordings can replace them file for file.
Run from the repo root:  python3 scripts/generate_high_seas_race_sfx.py
"""
import os
import wave

import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), "..", "frontend", "assets", "sounds", "high-seas", "race")
rng = np.random.default_rng(7)


def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y


def loopable(x, fade):
    """Crossfade the tail into the head so the loop has no seam."""
    n = int(fade * SR)
    head, tail = x[:n].copy(), x[-n:].copy()
    w = np.linspace(0, 1, n)
    x = x[:-n].copy()
    x[:n] = head * w + tail * (1 - w)
    return x


def write(name, x, peak=0.8):
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    os.makedirs(OUT, exist_ok=True)
    with wave.open(os.path.join(OUT, name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


def sea():
    d = 6.6
    t = np.arange(int(d * SR)) / SR
    n = rng.standard_normal(len(t))
    body = lowpass(n, 500) * 2.2
    hiss = n - lowpass(n, 1800)
    swell = 0.55 + 0.45 * np.sin(2 * np.pi * t / 3.3) ** 2
    slaps = np.zeros_like(t)
    for s in np.arange(0.4, d - 0.6, 0.55):
        s += rng.uniform(-0.12, 0.12)
        i = int(s * SR)
        k = np.arange(int(0.25 * SR))
        env = np.exp(-k / (0.05 * SR))
        seg = lowpass(rng.standard_normal(len(k)), 900) * env * rng.uniform(0.6, 1.2)
        slaps[i:i + len(k)] += seg[: len(slaps) - i]
    x = body * swell + hiss * 0.18 * swell + slaps * 1.6
    write("sea.wav", loopable(x, 0.6), 0.7)


def rain():
    d = 4.5
    t = np.arange(int(d * SR)) / SR
    n = rng.standard_normal(len(t))
    bed = n - lowpass(n, 1200)
    drops = np.zeros_like(t)
    for _ in range(900):
        i = rng.integers(0, len(t) - 400)
        k = np.arange(300)
        drops[i:i + 300] += np.sin(2 * np.pi * rng.uniform(1800, 4200) * k / SR) * np.exp(-k / 40) * rng.uniform(0.1, 0.5)
    x = bed * 0.5 + drops * 0.35 + lowpass(n, 300) * 0.8
    write("rain.wav", loopable(x, 0.5), 0.6)


def thunder():
    d = 3.6
    t = np.arange(int(d * SR)) / SR
    n = rng.standard_normal(len(t))
    crack = (n - lowpass(n, 2500)) * np.exp(-t / 0.08)
    rumble = lowpass(lowpass(n, 120), 160) * 9
    env = np.minimum(1, t / 0.15) * np.exp(-t / 1.1) * (0.7 + 0.3 * np.sin(2 * np.pi * 2.3 * t) ** 2)
    x = crack * 0.6 + rumble * env
    fade = np.minimum(1, (d - t) / 0.4)
    write("thunder.wav", x * fade, 0.9)


if __name__ == "__main__":
    sea()
    rain()
    thunder()
    print("written to", os.path.abspath(OUT))
