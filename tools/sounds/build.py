"""Cuts the engines, the horns and the tyres out of recordings from Freesound (all CC0) for `src/game/sounds`.

    python tools/sounds/build.py <folder for the downloads>

Needs numpy, and ffmpeg on the path. Engines come out as loops of an even speed without a seam: a steady stretch
is taken apart into grains, brought to one pitch, and laid end to end where the waves of both agree.
"""

import json
import pathlib
import subprocess
import sys
import urllib.request

import numpy as np

RATE = 32000
OUT = pathlib.Path(__file__).resolve().parents[2] / 'src/game/sounds'
# Number of the sound, and of who recorded it.
SOURCES = {
    'ranger': (779214, 6921828),
    'renault': (141240, 581937),
    'fiesta': (732545, 9898393),
    'truck': (570603, 754558),
    'klaxon': (719876, 13999124),
    'bell': (467297, 9895957),
    'bulb': (725098, 15738531),
    'ship': (636075, 3320549),
    'volvo': (76804, 995351),
}
# Where it comes from, from when to when, and about how many times a second a cylinder fires there.
ENGINES = [('ranger', 40, 52, 28), ('ranger', 80, 92, 69), ('ranger', 150, 162, 98), ('renault', 37.9, 38.45, 161), ('renault', 43.0, 43.5, 200)]
LOOP = 3.0
# So much of a loop is heard again at either end, as decoders add a little silence to files like these.
SPARE = 0.12
HORNS = {
    'fiesta': (2.0, 2.98),
    'truck': (1.35, 2.6),
    'klaxon': (0.0, 1.29),
    'bell': (0.75, 3.4),
    'bulb': (0.0, 0.98),
    'ship': (0.0, 5.3),
}


def fetch(name, cache):
    number, who = SOURCES[name]
    file = cache / f'{name}.mp3'
    if not file.exists():
        url = f'https://cdn.freesound.org/previews/{number // 1000}/{number}_{who}-hq.mp3'
        ask = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
        file.write_bytes(urllib.request.urlopen(ask, timeout=60).read())
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', str(file), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-'],
        capture_output=True, check=True,
    ).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def pitch(x, near):
    """How many times a second a stretch of sound repeats, close to what is expected."""
    x = (x - x.mean()) * np.hanning(len(x))
    power = np.abs(np.fft.rfft(x, 4 * len(x))) ** 2
    same = np.fft.irfft(power)[: len(x)]
    lo, hi = int(RATE / (near * 1.16)), int(RATE / (near * 0.86))
    k = lo + int(np.argmax(same[lo:hi]))
    a, b, c = same[k - 1 : k + 2]
    return RATE / (k + 0.5 * (a - c) / (a - 2 * b + c))


def steady(x, near):
    """Brings a stretch in which the engine speeds up or slows down to one speed. Returns that as well."""
    size, step = int(RATE * max(0.09, 5 / near)), int(RATE * 0.02)
    at = np.arange(0, len(x) - size, step)
    found = np.array([pitch(x[i : i + size], near) for i in at])
    t = (at + size / 2) / RATE
    fit = np.poly1d(np.polyfit(t, found, 2 if len(t) > 8 else 1))
    for _ in range(3):
        good = np.abs(found - fit(t)) < 0.04 * near
        fit = np.poly1d(np.polyfit(t[good], found[good], 2 if good.sum() > 8 else 1))
    speed = np.clip(fit(np.arange(len(x)) / RATE), near * 0.85, near * 1.15)
    even = float(np.median(speed))
    turned = np.cumsum(speed / even)
    return np.interp(np.arange(0, turned[-1]), turned, x), even


def loop(x, firing, rng):
    """Lays grains end to end, each where it goes on from the last one, and closes the ring."""
    fade = int(RATE * 0.05)
    grain = min(int(RATE * 0.9), int(len(x) * 0.62))
    turn = RATE / firing * 4
    total = int(round(LOOP * RATE / turn) * turn)
    ease = np.sin(np.linspace(0, np.pi / 2, fade)) ** 2
    out = x[:grain].copy()

    def join(tail, lo, hi):
        """Where in the recording the sound is most like the tail."""
        spots = np.arange(lo, hi, 2)
        alike = [np.dot(tail, x[s : s + fade]) / (np.linalg.norm(x[s : s + fade]) + 1e-9) for s in spots]
        return int(spots[int(np.argmax(alike))])

    while len(out) < total + fade:
        start = int(rng.integers(0, max(1, len(x) - grain - int(turn) - 2)))
        s = join(out[-fade:], start, start + int(turn) + 2)
        piece = x[s : s + grain]
        out[-fade:] = out[-fade:] * (1 - ease) + piece[:fade] * ease
        out = np.concatenate([out, piece[fade:]])
    out = out[: total + fade]
    out[:fade] = out[:fade] * ease + out[total : total + fade] * (1 - ease)
    return out[:total]


def save(name, x):
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-']
        + ['-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '80k', str(OUT / f'{name}.mp3')],
        input=x.astype(np.float32).tobytes(), check=True,
    )


def ringed(name, x, level):
    """Saves a loop with some of itself before and after, and says where to go round."""
    x = x * level / np.sqrt((x**2).mean())
    x = np.tanh(x * 0.9) / 0.9
    spare = int(SPARE * RATE)
    save(name, np.concatenate([x[-spare:], x, x[:spare], x[:spare]]))
    return round(len(x) / RATE, 5)


def main():
    cache = pathlib.Path(sys.argv[1])
    cache.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(7)
    loops = []
    for i, (name, a, b, near) in enumerate(ENGINES):
        x = fetch(name, cache)[int(a * RATE) : int(b * RATE)]
        x, firing = steady(x, near)
        made = loop(x, firing, rng)
        long = ringed(f'engine{i}', made, 0.16)
        # Four cylinders fire twice a turn.
        loops.append({'rpm': round(firing * 30), 'long': long})
        print(name, a, f'{firing:.1f} a second, {firing * 30:.0f} rpm, {long} s')
    volvo = fetch('volvo', cache)[int(7.75 * RATE) : int(8.95 * RATE)]
    squeal = {'long': ringed('squeal', loop(volvo, 60, rng), 0.16)}
    for name, (a, b) in HORNS.items():
        x = fetch(name, cache)[int(a * RATE) : int(b * RATE)]
        # What is before it sounds, and a soft end.
        loud = np.abs(x) > 0.06 * np.abs(x).max()
        x = x[max(0, int(np.argmax(loud)) - 60) :].copy()
        tail = min(len(x) // 5, int(RATE * 0.12))
        x[-tail:] *= np.linspace(1, 0, tail) ** 1.5
        save(name, x * 0.7 / np.abs(x).max())
        print(name, round(len(x) / RATE, 2), 's')
    (OUT / 'loops.json').write_text(json.dumps({'spare': SPARE, 'engine': loops, 'squeal': squeal}, indent=2) + '\n', newline='\n')


main()
