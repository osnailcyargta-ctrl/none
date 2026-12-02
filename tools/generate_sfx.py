#!/usr/bin/env python3
"""
LIVIN SHIT — procedural sound effect generator.
=================================================
Every sound in this game is grown here, from pure numpy DSP:
filtered noise bands, shaped envelopes, formant sweeps, crackle
impulses. No synth keyboards, no AI generation, no external
samples, no libraries beyond numpy. Rendered to WAV then encoded
to MP3 with ffmpeg.

Run:  python3 tools/generate_sfx.py
Out:  assets/sfx/*.mp3
"""
import numpy as np
import wave
import os
import subprocess
import sys
import tempfile

SR = 44100
rng = np.random.default_rng(20261201)
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sfx')

# ---------------------------------------------------------------- helpers

def noise(n):
    return rng.standard_normal(n).astype(np.float64)

def bandpass(sig, lo, hi, soft=0.4):
    """FFT band filtering with soft gaussian edges (organic, not brick-wall)."""
    S = np.fft.rfft(sig)
    f = np.fft.rfftfreq(len(sig), 1.0 / SR)
    mask = np.ones_like(f)
    lo = max(lo, 20.0)
    hi = min(hi, SR / 2 - 100)
    below = f < lo
    above = f > hi
    mask[below] = np.exp(-(((lo - f[below]) / (lo * soft)) ** 2))
    mask[above] = np.exp(-(((f[above] - hi) / (hi * soft)) ** 2))
    return np.fft.irfft(S * mask, n=len(sig))

def lowpass(sig, hi, soft=0.4):
    return bandpass(sig, 15, hi, soft)

def highpass(sig, lo, soft=0.4):
    return bandpass(sig, lo, SR / 2 - 100, soft)

def env_exp(n, tau, attack=0.004):
    """Fast attack, exponential body."""
    t = np.arange(n) / SR
    e = np.exp(-t / tau)
    a = int(attack * SR)
    if a > 0 and a < n:
        ramp = np.linspace(0, 1, a)
        e[:a] *= ramp
    return e

def env_ar(n, attack, release, curve=2.6):
    t = np.linspace(0, 1, n)
    a = np.clip(t / max(attack, 1e-5), 0, 1)
    r = np.clip((t - (1 - release)) / max(release, 1e-5), 0, 1)
    return (a * (1 - r)) ** curve

def sweep(n, f0, f1, kind='lin'):
    t = np.arange(n) / SR
    if kind == 'lin':
        f = np.linspace(f0, f1, n)
    else:
        f = np.exp(np.linspace(np.log(f0), np.log(f1), n))
    ph = np.cumsum(2 * np.pi * f / SR)
    return ph

def burst(n):
    """A single transient click impulse."""
    d = max(3, int(n))
    s = noise(d) * np.exp(-np.arange(d) / max(1.0, d / 4))
    return s

def place(dst, src, at, gain=1.0):
    i = int(at * SR)
    j = min(len(dst), i + len(src))
    if i < len(dst):
        dst[i:j] += src[: j - i] * gain
    return dst

def normalize(sig, peak=0.72):
    m = np.max(np.abs(sig)) or 1.0
    return sig / m * peak

def fade_edges(sig, ms=6):
    n = int(ms / 1000 * SR)
    if n * 2 < len(sig):
        ramp = np.linspace(0, 1, n)
        sig[:n] *= ramp
        sig[-n:] *= ramp[::-1]
    return sig

def make_loop(sig, cross_s=0.8):
    """Seamless loop: crossfade the tail into the head."""
    n = int(cross_s * SR)
    body = sig[:-n].copy()
    tail = sig[-n:]
    ramp = np.linspace(0, 1, n)
    body[:n] = body[:n] * ramp + tail * (1 - ramp)
    return body

def write_wav(path, sig, peak=0.72):
    sig = normalize(sig, peak)
    sig = fade_edges(sig)
    data = (np.clip(sig, -1, 1) * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())

def to_mp3(wav_path, mp3_path, kbps=96):
    subprocess.run(
        ['ffmpeg', '-y', '-loglevel', 'error', '-i', wav_path,
         '-codec:a', 'libmp3lame', '-b:a', f'{kbps}k', mp3_path],
        check=True)
    os.remove(wav_path)

# ---------------------------------------------------------------- sfx

def sfx_click():
    n = int(0.14 * SR)
    s = np.zeros(n)
    # stone tap: tight mid band + low body
    s = place(s, bandpass(burst(int(0.03 * SR)), 1100, 2400) * env_exp(int(0.03 * SR), 0.008), 0)
    s = place(s, lowpass(burst(int(0.05 * SR)), 300) * env_exp(int(0.05 * SR), 0.02), 0, 1.4)
    return s

def sfx_hover():
    n = int(0.09 * SR)
    s = highpass(burst(int(0.05 * SR)), 2600) * env_exp(int(0.05 * SR), 0.012)
    out = np.zeros(n)
    out[:len(s)] += s * 0.5
    return out

def sfx_back():
    n = int(0.22 * SR)
    ph = sweep(n, 2200, 500, 'exp')
    carrier = noise(n)
    # noise shaped by a moving resonant band (manual tracking)
    out = np.zeros(n)
    seg = 256
    for i in range(0, n - seg, seg):
        f = ph[i] / (2 * np.pi)
        chunk = bandpass(carrier[i:i + seg], max(80, f * 0.7), min(SR / 2 - 200, f * 1.6))
        out[i:i + seg] += chunk
    out *= env_ar(n, 0.06, 0.5)
    return out * 0.8

def sfx_start():
    n = int(1.5 * SR)
    s = np.zeros(n)
    # deep earth drum: two low band hits
    for at, f0, g in [(0.0, 95, 1.6), (0.22, 70, 1.2)]:
        ln = int(0.55 * SR)
        body = lowpass(noise(ln), f0 * 2.2) * env_exp(ln, 0.16)
        s = place(s, body, at, g)
    # earth crack: dry snapping grains
    for i in range(7):
        at = 0.05 + i * 0.055 + rng.uniform(0, 0.02)
        ln = int(0.05 * SR)
        s = place(s, bandpass(burst(ln), 1400, 3600) * env_exp(ln, 0.01), at, 0.5)
    # low rumble tail
    ln = int(1.1 * SR)
    s = place(s, lowpass(noise(ln), 120) * env_exp(ln, 0.45), 0.28, 0.8)
    return s

def sfx_evolve():
    n = int(2.0 * SR)
    s = np.zeros(n)
    # rising whoosh — noise with rising band
    carrier = noise(n)
    ph = sweep(n, 180, 2600, 'exp')
    seg = 512
    for i in range(0, n - seg, seg):
        f = ph[i] / (2 * np.pi)
        s[i:i + seg] += bandpass(carrier[i:i + seg], f * 0.6, f * 1.8) * (0.5 + 0.5 * i / n)
    s *= env_ar(n, 0.5, 0.25)
    # shimmer: high twinkles near the end
    for i in range(9):
        at = 1.0 + i * 0.08 + rng.uniform(0, 0.03)
        ln = int(0.09 * SR)
        s = place(s, bandpass(burst(ln), 3200, 6400) * env_exp(ln, 0.03), at, 0.4)
    # sub boom landing
    ln = int(0.7 * SR)
    s = place(s, lowpass(noise(ln), 110) * env_exp(ln, 0.2), 1.32, 1.7)
    return s

def sfx_flip():
    n = int(0.3 * SR)
    s = np.zeros(n)
    # leather snap: two quick band bursts
    ln = int(0.06 * SR)
    s = place(s, bandpass(burst(ln), 700, 1800) * env_exp(ln, 0.015), 0, 1.2)
    s = place(s, bandpass(burst(ln), 400, 1200) * env_exp(ln, 0.02), 0.07, 0.9)
    # cloth settle
    ln = int(0.16 * SR)
    s = place(s, lowpass(noise(ln), 900) * env_ar(ln, 0.02, 0.7), 0.12, 0.5)
    return s

def sfx_eat():
    n = int(0.42 * SR)
    s = np.zeros(n)
    # three wet crunches: lowpassed grain + tiny moist highpass
    for i, at in enumerate([0.0, 0.13, 0.26]):
        ln = int(0.11 * SR)
        crunch = lowpass(burst(ln), 1500) * env_exp(ln, 0.022)
        moist = highpass(burst(ln), 2400) * env_exp(ln, 0.012) * 0.4
        s = place(s, crunch + moist, at, 1.0 - i * 0.15)
    return s

def sfx_bite():
    n = int(0.28 * SR)
    s = np.zeros(n)
    ln = int(0.07 * SR)
    # gnash: hard snap + lower jaw close
    s = place(s, bandpass(burst(ln), 1800, 4200) * env_exp(ln, 0.008), 0, 1.2)
    s = place(s, lowpass(burst(ln), 500) * env_exp(ln, 0.03), 0.05, 1.3)
    s = place(s, bandpass(burst(ln), 900, 2200) * env_exp(ln, 0.014), 0.11, 0.7)
    return s

def sfx_hurt():
    n = int(0.4 * SR)
    # thud + a throat-ish formant fall (formant = two narrow bands on noise)
    thud_n = int(0.16 * SR)
    s = lowpass(burst(thud_n), 260) * env_exp(thud_n, 0.05)
    out = np.zeros(n)
    out[:len(s)] += s * 1.4
    voice_n = int(0.3 * SR)
    ph = sweep(voice_n, 340, 130, 'exp')
    v = np.zeros(voice_n)
    seg = 256
    carrier = noise(voice_n)
    for i in range(0, voice_n - seg, seg):
        f = ph[i] / (2 * np.pi)
        v[i:i + seg] += bandpass(carrier[i:i + seg], f * 0.8, f * 2.4)
    v *= env_ar(voice_n, 0.03, 0.6)
    out[int(0.04 * SR):int(0.04 * SR) + len(v)] += v * 0.8
    return out

def sfx_death():
    n = int(1.3 * SR)
    out = np.zeros(n)
    # descending groan
    voice_n = int(0.85 * SR)
    ph = sweep(voice_n, 260, 70, 'exp')
    v = np.zeros(voice_n)
    seg = 256
    carrier = noise(voice_n)
    for i in range(0, voice_n - seg, seg):
        f = ph[i] / (2 * np.pi)
        v[i:i + seg] += bandpass(carrier[i:i + seg], f * 0.7, f * 2.0)
    v *= env_ar(voice_n, 0.08, 0.5)
    out[:len(v)] += v * 0.9
    # body fall
    ln = int(0.3 * SR)
    out = place(out, lowpass(burst(ln), 220) * env_exp(ln, 0.08), 0.62, 1.5)
    return out

def sfx_pop():
    n = int(0.18 * SR)
    # soft bubbly blip: resonant noise ping
    ln = int(0.08 * SR)
    s = bandpass(burst(ln), 500, 1100) * env_exp(ln, 0.02)
    out = np.zeros(n)
    out[:len(s)] += s
    ln2 = int(0.05 * SR)
    s2 = bandpass(burst(ln2), 900, 1600) * env_exp(ln2, 0.012)
    out = place(out, s2, 0.06, 0.6)
    return out

def sfx_hazard():
    n = int(0.5 * SR)
    s = np.zeros(n)
    # brittle crack series (thorn / ice)
    for i in range(5):
        at = i * 0.06 + rng.uniform(0, 0.02)
        ln = int(0.06 * SR)
        s = place(s, bandpass(burst(ln), 1600, 4600) * env_exp(ln, 0.01), at, 1.0 - i * 0.12)
    return s

def sfx_sizzle():
    n = int(0.9 * SR)
    s = np.zeros(n)
    # geiger-ish crackle train
    tpos = 0.0
    while tpos < 0.85:
        ln = int(rng.uniform(0.004, 0.018) * SR)
        s = place(s, highpass(burst(ln), 2800) * env_exp(ln, 0.004), tpos, rng.uniform(0.4, 1.0))
        tpos += rng.uniform(0.015, 0.06)
    # electric tail
    ln = int(0.4 * SR)
    s = place(s, bandpass(noise(ln), 2200, 5200) * env_ar(ln, 0.02, 0.8), 0.45, 0.5)
    return s

def sfx_heart():
    n = int(0.8 * SR)
    out = np.zeros(n)
    for at, g in [(0.0, 1.0), (0.24, 0.7)]:
        ln = int(0.18 * SR)
        beat = lowpass(burst(ln), 140) * env_exp(ln, 0.07)
        out = place(out, beat, at, g)
    return out

# ---------------------------------------------------------------- ambients

def ambient_layer(n, lo, hi, lfo_f, lfo_depth, base_gain=1.0):
    """Wind bed: filtered noise with slow amplitude LFO."""
    s = bandpass(noise(n), lo, hi, soft=0.5)
    t = np.arange(n) / SR
    lfo = 1.0 - lfo_depth * 0.5 * (1 + np.sin(2 * np.pi * lfo_f * t + rng.uniform(0, 6)))
    s2 = s * lfo * base_gain
    s3 = np.zeros_like(s)
    seg = 1024
    for i in range(0, n - seg, seg):
        f = lfo_f
        s3[i:i + seg] += s2[i:i + seg]
    return s3 if np.max(np.abs(s3)) > 0 else s2

def ambient_forest():
    n = int(14.0 * SR)
    s = ambient_layer(n, 300, 1400, 0.13, 0.5, 0.8)
    s += ambient_layer(n, 1500, 4200, 0.21, 0.6, 0.22)
    # sparse soft chirps: quick resonant noise trills
    tpos = 1.0
    while tpos < 13.0:
        ln = int(rng.uniform(0.08, 0.2) * SR)
        f0 = rng.uniform(1800, 3400)
        ph = sweep(ln, f0, f0 * rng.uniform(1.1, 1.5))
        trill = np.zeros(ln)
        seg = 256
        carrier = noise(ln)
        for i in range(0, ln - seg, seg):
            f = ph[i] / (2 * np.pi)
            trill[i:i + seg] += bandpass(carrier[i:i + seg], f * 0.8, f * 1.3)
        trill *= env_ar(ln, 0.15, 0.3) * rng.uniform(0.1, 0.2)
        s = place(s, trill, tpos)
        tpos += rng.uniform(1.2, 3.4)
    return s * 0.5

def ambient_desert():
    n = int(14.0 * SR)
    s = ambient_layer(n, 120, 700, 0.09, 0.7, 0.9)
    s += ambient_layer(n, 800, 2400, 0.17, 0.5, 0.15)
    # gusts: slow swells
    gust = lowpass(noise(n), 400) * env_ar(n, 0.45, 0.4) * 0.4
    s += gust * (0.3 + 0.7 * (1 + np.sin(np.arange(n) / SR * 2 * np.pi * 0.07)) / 2)
    return s * 0.5

def ambient_tundra():
    n = int(14.0 * SR)
    s = ambient_layer(n, 400, 2600, 0.11, 0.65, 0.75)
    # cold whistle: narrow band that drifts
    seg = 1024
    drift = noise(n)
    f = 900
    for i in range(0, n - seg, seg):
        f = np.clip(f + rng.uniform(-90, 95), 500, 2200)
        s[i:i + seg] += bandpass(drift[i:i + seg], f * 0.92, f * 1.1) * 0.3
    s += ambient_layer(n, 60, 300, 0.07, 0.6, 0.5)
    return s * 0.5

def ambient_nuclear():
    n = int(14.0 * SR)
    s = ambient_layer(n, 40, 220, 0.05, 0.5, 1.0)
    # geiger crackle train
    tpos = 0.3
    while tpos < 13.5:
        ln = int(rng.uniform(0.003, 0.012) * SR)
        s = place(s, highpass(burst(ln), 3200) * env_exp(ln, 0.003), tpos, rng.uniform(0.15, 0.4))
        tpos += rng.uniform(0.05, 0.4)
    # deep breathing rumble
    breath = lowpass(noise(n), 100) * (0.5 + 0.5 * np.sin(np.arange(n) / SR * 2 * np.pi * 0.09))
    s += breath * 0.5
    return s * 0.55

# ---------------------------------------------------------------- main

def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = [
        ('click', sfx_click, 0.5),
        ('hover', sfx_hover, 0.3),
        ('back', sfx_back, 0.5),
        ('start', sfx_start, 0.75),
        ('evolve', sfx_evolve, 0.75),
        ('flip', sfx_flip, 0.6),
        ('eat', sfx_eat, 0.55),
        ('bite', sfx_bite, 0.6),
        ('hurt', sfx_hurt, 0.65),
        ('death', sfx_death, 0.7),
        ('pop', sfx_pop, 0.55),
        ('hazard', sfx_hazard, 0.6),
        ('sizzle', sfx_sizzle, 0.6),
        ('heart', sfx_heart, 0.6),
        ('amb_forest', ambient_forest, 0.5),
        ('amb_desert', ambient_desert, 0.5),
        ('amb_tundra', ambient_tundra, 0.5),
        ('amb_nuclear', ambient_nuclear, 0.5),
    ]
    tmp = tempfile.mkdtemp()
    total = 0
    for name, fn, peak in jobs:
        sig = fn()
        if 'amb_' in name:
            sig = make_loop(sig)
            kbps = 80
        else:
            kbps = 96
        wav = os.path.join(tmp, name + '.wav')
        mp3 = os.path.join(OUT, name + '.mp3')
        write_wav(wav, sig, peak)
        to_mp3(wav, mp3, kbps)
        kb = os.path.getsize(mp3) / 1024
        total += kb
        dur = len(sig) / SR
        print(f'  {name:14s} {dur:6.2f}s  {kb:7.1f} KB')
    print(f'done — {len(jobs)} files, {total / 1024:.2f} MB total')

if __name__ == '__main__':
    main()
