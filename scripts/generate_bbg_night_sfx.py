#!/usr/bin/env python3
"""
Baby Basha Germ (night house) - procedural placeholder sounds.

Synthesises every loop and cue the new console mixes (see
frontend/src/games/bonus/night/bbg-sound.ts) with plain NumPy, no
network. Licensed recordings can replace them file for file.

    python3 scripts/generate_bbg_night_sfx.py

Writes 22.05 kHz mono WAVs to frontend/assets/sounds/bonus/night/.
The three older Baby Basha sounds (rattle-squeak, giggle,
cleanse-chime) are reused as they are.
"""

from pathlib import Path
import wave

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend" / "assets" / "sounds" / "bonus" / "night"
OUT.mkdir(parents=True, exist_ok=True)
SR = 22050
rng = np.random.default_rng(7)


def t_(dur):
    return np.arange(int(SR * dur)) / SR


def write(name, x, peak=0.9):
    x = np.asarray(x, dtype=np.float64)
    m = np.max(np.abs(x)) or 1.0
    x = x / m * peak
    data = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data)
    print(f"  {name:18s} {len(x) / SR:5.2f}s")


def env(n, a=0.005, d=0.2, shape=4.0):
    t = np.arange(n) / SR
    e = np.minimum(1.0, t / max(a, 1e-4)) * np.exp(-t / max(d, 1e-4) * shape / 4)
    return e


def lowpass(x, k):
    """One-pole low-pass; k 0..1 (smaller = darker)."""
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc += k * (v - acc)
        y[i] = acc
    return y


def note(freq, dur, kind="box", vol=1.0):
    t = t_(dur)
    if kind == "box":  # music-box tine: bright partials, fast decay
        x = (np.sin(2 * np.pi * freq * t) + 0.45 * np.sin(2 * np.pi * freq * 3.01 * t) * np.exp(-t * 9)
             + 0.2 * np.sin(2 * np.pi * freq * 5.4 * t) * np.exp(-t * 16))
        return x * np.exp(-t * 3.2) * np.minimum(1, t / 0.002) * vol
    if kind == "xylo":
        x = np.sin(2 * np.pi * freq * t) + 0.3 * np.sin(2 * np.pi * freq * 4 * t) * np.exp(-t * 20)
        return x * np.exp(-t * 7) * np.minimum(1, t / 0.002) * vol
    if kind == "bell":
        x = sum(a * np.sin(2 * np.pi * freq * r * t) * np.exp(-t * dcy)
                for r, a, dcy in [(1, 1, 1.2), (2.76, .5, 2.4), (5.4, .25, 4), (8.9, .12, 6)])
        return x * np.minimum(1, t / 0.003) * vol
    return np.sin(2 * np.pi * freq * t) * env(len(t), 0.005, dur) * vol


def mix_into(buf, x, at):
    i = int(at * SR)
    j = min(len(buf), i + len(x))
    buf[i:j] += x[: j - i]


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


# ------------------------------------------------------------ loops
def lullaby(tempo=1.0, name="musicbox.wav", sparkle=False):
    # An original 8-bar lullaby in F major, 3/4, music-box voice.
    beat = 0.42 / tempo
    mel = [(72, 1), (69, 1), (70, 1), (72, 2), (77, 1), (76, 2), (74, 1), (72, 3),
           (70, 1), (69, 1), (67, 1), (69, 2), (72, 1), (70, 2), (67, 1), (65, 3)]
    bass = [53, 60, 58, 60, 55, 60, 53, 53]
    total = sum(d for _, d in mel) * beat
    buf = np.zeros(int(SR * (total + 0.01)))
    at = 0.0
    for n, d in mel:
        mix_into(buf, note(midi(n), min(2.4, d * beat + 1.2), "box", 0.8), at)
        if sparkle:
            mix_into(buf, note(midi(n + 12), 0.6, "box", 0.25), at + beat * 0.5)
        at += d * beat
    for i, n in enumerate(bass):
        mix_into(buf, note(midi(n), 2.0, "box", 0.35), i * 3 * beat)
        mix_into(buf, note(midi(n + 7), 1.2, "box", 0.18), i * 3 * beat + beat)
        mix_into(buf, note(midi(n + 12), 1.2, "box", 0.15), i * 3 * beat + 2 * beat)
    # wrap the tail into the start so the loop is seamless
    n = int(SR * total)
    tail = buf[n:]
    out = buf[:n].copy()
    out[: len(tail)] += tail
    write(name, out, 0.6)


def snore():
    dur = 5.0
    t = t_(dur)
    noise = rng.standard_normal(len(t))
    # inhale: rattly low buzz; exhale: soft breath
    breath = lowpass(noise, 0.06)
    rattle = np.sin(2 * np.pi * 38 * t + 2 * np.sin(2 * np.pi * 3 * t)) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 31 * t)))
    phase = (t % dur) / dur
    inhale = np.clip(np.sin(np.pi * np.clip(phase / 0.45, 0, 1)), 0, 1)
    exhale = np.clip(np.sin(np.pi * np.clip((phase - 0.5) / 0.4, 0, 1)), 0, 1)
    x = inhale ** 1.5 * (0.5 * lowpass(rattle * (0.5 + 0.5 * breath), 0.15) + 0.3 * breath) + exhale * 0.35 * breath
    write("snore.wav", x, 0.5)


def fridge():
    dur = 4.0
    t = t_(dur)
    hum = sum(a * np.sin(2 * np.pi * 50 * k * t) for k, a in [(1, 1), (2, .5), (3, .3), (6, .08)])
    hiss = lowpass(rng.standard_normal(len(t)), 0.03) * 0.4
    x = hum * (0.9 + 0.1 * np.sin(2 * np.pi * 0.5 * t)) + hiss
    # a kitchen clock tick each second
    for s in range(4):
        mix_into(x, note(2400, 0.03, "sine", 0.6), s + 0.02)
    write("fridge.wav", x, 0.45)


def drip():
    dur = 4.0
    buf = np.zeros(int(SR * dur))
    for at in [0.3, 1.45, 2.5, 3.35]:
        t = t_(0.18)
        f = 900 * np.exp(-t * 6) + 500
        plip = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 28)
        for k, g in enumerate([1, .4, .18, .08]):  # tile echo
            mix_into(buf, plip * g, (at + k * 0.11) % (dur - 0.2))
    buf += lowpass(rng.standard_normal(len(buf)), 0.01) * 0.06
    write("drip.wav", buf, 0.5)


def crickets():
    dur = 4.0
    t = t_(dur)
    buf = np.zeros(len(t))
    for c, (f, rate, off) in enumerate([(4200, 1.3, 0), (4700, 1.7, .4), (3900, 1.1, .9)]):
        gate = (np.sin(2 * np.pi * rate * t + off) > 0.55) * (np.sin(2 * np.pi * 30 * t) > 0)
        buf += np.sin(2 * np.pi * f * t) * gate * 0.3
    buf = lowpass(buf, 0.6)
    buf += lowpass(rng.standard_normal(len(t)), 0.02) * 0.05
    write("crickets.wav", buf, 0.4)


def birds():
    dur = 6.0
    buf = np.zeros(int(SR * dur))
    for i in range(9):
        at = rng.uniform(0, dur - 0.6)
        base = rng.uniform(2500, 4200)
        for j in range(rng.integers(2, 5)):
            t = t_(0.09)
            f = base + 900 * np.sin(np.pi * t / 0.09)
            chirp = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * t / 0.09)
            mix_into(buf, chirp * 0.5, at + j * 0.12)
    write("birds.wav", buf, 0.4)


# ------------------------------------------------------------ cues
def click(f=3000, dur=0.025):
    t = t_(dur)
    return (rng.standard_normal(len(t)) * 0.5 + np.sin(2 * np.pi * f * t)) * np.exp(-t * 300)


def cues():
    write("tick.wav", click(2600))
    write("notch.wav", note(1568, 0.5, "bell", 1))
    # Big bash: plush thump
    t = t_(0.28)
    thump = np.sin(2 * np.pi * (140 * np.exp(-t * 9) + 60) * t) * np.exp(-t * 14) + lowpass(rng.standard_normal(len(t)), 0.2) * np.exp(-t * 30) * 0.5
    write("thump.wav", thump)
    # Mega bash: whoomp + shimmer
    t = t_(0.9)
    whoomp = np.sin(2 * np.pi * np.cumsum(90 + 140 * np.exp(-t * 5)) / SR) * np.exp(-t * 5)
    shimmer = sum(note(midi(n), 0.9, "bell", 0.18) for n in [84, 88, 91])
    write("whoomp.wav", whoomp + shimmer[: len(whoomp)])
    # bubble pop
    t = t_(0.12)
    f = 500 + 1800 * t / 0.12
    write("pop.wav", np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 40))
    # uh-oh (two sung vowels)
    def vowel(f0, dur):
        t = t_(dur)
        src = sum(np.sin(2 * np.pi * f0 * k * t) / k for k in range(1, 12))
        shaped = src * (1 + 0.8 * np.sin(2 * np.pi * 700 * t))
        return lowpass(shaped, 0.25) * np.sin(np.pi * t / dur) ** 0.6
    write("uhoh.wav", np.concatenate([vowel(520, 0.16), np.zeros(int(SR * 0.04)), vowel(390, 0.24)]))
    # boing
    t = t_(0.5)
    f = 220 + 160 * np.sin(2 * np.pi * 9 * t) * np.exp(-t * 4)
    write("boing.wav", np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 5))
    # footsteps: soft pat (foam, carpet), tile tap, wet slap
    t = t_(0.07)
    write("step.wav", lowpass(rng.standard_normal(len(t)), 0.15) * np.exp(-t * 60))
    write("step-tile.wav", (lowpass(rng.standard_normal(len(t)), 0.5) * 0.6 + np.sin(2 * np.pi * 900 * t) * 0.4) * np.exp(-t * 80))
    t = t_(0.35)
    write("splash.wav", lowpass(rng.standard_normal(len(t)), 0.35) * np.exp(-t * 10) * (1 + np.sin(2 * np.pi * 30 * t) * 0.3))
    # light switch, door creak, slipper steps
    sw = np.concatenate([click(1800, 0.02), np.zeros(int(SR * 0.05)), click(1200, 0.03)])
    write("switch.wav", sw)
    t = t_(1.1)
    f = 300 + 180 * np.sin(2 * np.pi * 0.7 * t) + 40 * np.sin(2 * np.pi * 7 * t)
    creak = lowpass(np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * (0.5 + 0.5 * rng.standard_normal(len(t)) * 0.3), 0.3)
    write("creak.wav", creak * np.sin(np.pi * t / 1.1))
    buf = np.zeros(int(SR * 1.4))
    for i in range(3):
        tt = t_(0.18)
        mix_into(buf, lowpass(rng.standard_normal(len(tt)), 0.05) * np.exp(-tt * 18) * (0.6 + i * 0.2), 0.1 + i * 0.42)
    write("slippers.wav", buf)
    # safe: soft rising two-note; caught: low sting
    write("safe.wav", np.concatenate([note(midi(76), 0.25, "xylo"), note(midi(84), 0.6, "xylo")]))
    t = t_(0.9)
    write("caught.wav", sum(note(midi(n), 0.9, "bell", 1) for n in [50, 53, 56])[: len(t)] * np.exp(-t * 2))
    # star sticker, combo note, rush glissando
    write("star.wav", note(midi(91), 0.35, "bell") + np.concatenate([np.zeros(int(SR * 0.06)), note(midi(96), 0.29, "bell", .6)]))
    write("combo.wav", note(midi(84), 0.4, "xylo"))
    buf = np.zeros(int(SR * 1.1))
    for i, n in enumerate([72, 76, 79, 84, 88, 91, 96]):
        mix_into(buf, note(midi(n), 0.5, "box", 0.7), i * 0.07)
    write("rush.wav", buf)
    # sneeze: "ah..." then "CHOO"
    t1 = t_(0.35)
    ah = lowpass(rng.standard_normal(len(t1)), 0.1) * np.linspace(0.1, 0.6, len(t1))
    t2 = t_(0.3)
    choo = lowpass(rng.standard_normal(len(t2)), 0.6) * np.exp(-t2 * 9)
    write("sneeze.wav", np.concatenate([ah, choo]))
    t = t_(0.4)
    write("poof.wav", lowpass(rng.standard_normal(len(t)), 0.05) * np.sin(np.pi * t / 0.4))
    t = t_(0.6)
    write("clang.wav", sum(np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, d in [(620, 6), (1310, 8), (2210, 10), (3100, 14)]))
    # hall clock chime, alarm, sand crumble, count beep, inhale
    buf = np.zeros(int(SR * 2.6))
    for i, n in enumerate([64, 60, 62, 55]):
        mix_into(buf, note(midi(n), 1.8, "bell", 0.8), i * 0.5)
    write("chime.wav", buf)
    buf = np.zeros(int(SR * 1.6))
    for i in range(4):
        tt = t_(0.14)
        mix_into(buf, np.sign(np.sin(2 * np.pi * 1800 * tt)) * 0.4, i * 0.36)
        mix_into(buf, np.sign(np.sin(2 * np.pi * 1800 * tt)) * 0.4, i * 0.36 + 0.17)
    write("alarm.wav", lowpass(buf, 0.5))
    t = t_(0.6)
    write("crumble.wav", lowpass(rng.standard_normal(len(t)) * (rng.random(len(t)) > 0.7), 0.3) * np.exp(-t * 4))
    write("beep.wav", note(880, 0.18, "sine"))
    write("go.wav", note(1320, 0.4, "sine"))
    t = t_(1.6)
    write("inhale.wav", lowpass(rng.standard_normal(len(t)), 0.08) * np.linspace(0.1, 1, len(t)) ** 2)


if __name__ == "__main__":
    print("Baby Basha Germ night sounds ->", OUT)
    lullaby()
    lullaby(1.45, "musicbox-rush.wav", sparkle=True)
    snore()
    fridge()
    drip()
    crickets()
    birds()
    cues()
