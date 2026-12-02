#!/usr/bin/env python3
"""Embed the Python-rendered SFX MP3s as base64 JS chunks so the game
runs anywhere (including hosts where assets/ is not uploaded)."""
import base64, os, math

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SFX_DIR = os.path.join(ROOT, 'assets', 'sfx')
OUT_DIR = os.path.join(ROOT, 'js')
CHUNKS = 5  # split so no single file is huge

names = sorted(f[:-4] for f in os.listdir(SFX_DIR) if f.endswith('.mp3'))
data = {}
for n in names:
    with open(os.path.join(SFX_DIR, n + '.mp3'), 'rb') as fh:
        data[n] = base64.b64encode(fh.read()).decode('ascii')

# greedy pack: biggest sounds first, cap ~200 KB per chunk
items = sorted(data.items(), key=lambda kv: -len(kv[1]))
buckets = []
for n, b in items:
    for bucket in buckets:
        if sum(len(x[1]) for x in bucket) + len(b) <= 200_000:
            bucket.append((n, b)); break
    else:
        buckets.append([(n, b)])
buckets.sort(key=lambda b: sum(len(x[1]) for x in b), reverse=True)
CHUNKS = len(buckets)
header = 'window.LS = window.LS || {}; window.LS.SFX_B64 = window.LS.SFX_B64 || {};\n'
for c in range(CHUNKS):
    part = buckets[c]
    lines = [header]
    for n, b in part:
        lines.append('window.LS.SFX_B64[%r] = %r;\n' % (n, b))
    out = os.path.join(OUT_DIR, 'sfx_data_%s.js' % chr(ord('a') + c))
    with open(out, 'w') as fh:
        fh.write(''.join(lines))
    print('%s: %d sounds, %.1f KB' % (os.path.basename(out), len(part), os.path.getsize(out) / 1024))
print('total sounds:', len(items))
