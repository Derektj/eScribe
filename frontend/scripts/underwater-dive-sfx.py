#!/usr/bin/env python3
"""Placeholder sounds for the Underwater dive (numpy only).

Writes assets/sounds/underwater/dive/:
  ambience.wav  deep-water room tone with slow swells (loop)
  winch.wav     A-frame winch and hydraulics (one-shot, ~4.5 s)
  release.wav   shackle clunk as the lift line lets go
  ping.wav      soft sonar ping

Licensed recordings can replace them file for file.
"""
import os
import wave

import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "sounds", "underwater", "dive")
rng = np.random.default_rng(7)


def save(name, x):
    x = np.clip(x / (np.max(np.abs(x)) + 1e-9) * 0.85, -1, 1)
    with wave.open(os.path.join(OUT, name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


def lowpass(x, a):
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a * (x[i] - acc)
        y[i] = acc
    return y


def loopable(x, fade=0.4):
    n = int(fade * SR)
    head, tail = x[:n], x[-n:]
    k = np.linspace(0, 1, n)
    x = x[:-n].copy()
    x[:n] = tail * (1 - k) + head * k
    return x


def ambience():
    d = 8.4
    t = np.arange(int(SR * d)) / SR
    n = rng.standard_normal(len(t))
    rum = lowpass(lowpass(n, 0.004), 0.01) * 18
    hiss = lowpass(n, 0.06) * 0.25
    swell = 0.65 + 0.35 * np.sin(2 * np.pi * t / d * 2)
    tone = 0.08 * np.sin(2 * np.pi * 41 * t) + 0.05 * np.sin(2 * np.pi * 62 * t + 1)
    return loopable((rum + hiss) * swell + tone)


def winch():
    d = 4.6
    t = np.arange(int(SR * d)) / SR
    env = np.minimum(1, t / 0.35) * np.minimum(1, (d - t) / 0.5)
    f = 92 + 30 * np.minimum(1, t / 1.2)
    ph = 2 * np.pi * np.cumsum(f) / SR
    motor = np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.3 * np.sign(np.sin(3 * ph)) * 0.4
    gear = 0.25 * np.sin(2 * np.pi * np.cumsum(f * 7.3) / SR) * (0.6 + 0.4 * np.sin(2 * np.pi * 9 * t))
    hyd = lowpass(rng.standard_normal(len(t)), 0.12) * 0.6
    clicks = np.zeros(len(t))
    for c in np.arange(0.2, d - 0.3, 0.19):
        i = int(c * SR)
        clicks[i:i + 300] += np.exp(-np.arange(300) / 40) * 0.6
    return (motor * 0.5 + gear + hyd + clicks) * env


def release():
    d = 1.2
    t = np.arange(int(SR * d)) / SR
    clunk = np.sin(2 * np.pi * 180 * t) * np.exp(-t * 18) + 0.6 * np.sin(2 * np.pi * 410 * t) * np.exp(-t * 26)
    ring = 0.25 * np.sin(2 * np.pi * 1260 * t) * np.exp(-t * 6)
    noise = lowpass(rng.standard_normal(len(t)), 0.3) * np.exp(-t * 30)
    return clunk + ring + noise


def ping():
    d = 2.2
    t = np.arange(int(SR * d)) / SR
    p = np.sin(2 * np.pi * 1480 * t) * np.exp(-t * 3.2) * np.minimum(1, t / 0.004)
    echo = 0.3 * np.sin(2 * np.pi * 1480 * t) * np.exp(-(t - 0.6).clip(0) * 4) * (t > 0.6)
    return p + echo


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    save("ambience.wav", ambience())
    save("winch.wav", winch())
    save("release.wav", release())
    save("ping.wav", ping())
    print("wrote", OUT)
