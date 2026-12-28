"""Packs photographs of real surfaces and leaves into the small pictures in src/render/skins.

All of them come from Poly Haven (https://polyhaven.com) and are in the public domain (CC0).

    python tools/skins/build.py <folder for the downloads> [names of the pictures to make, or all]

Needs `numpy scipy pillow`.
"""

import json
import math
import random
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

CACHE = Path(sys.argv[1])
ONLY = set(sys.argv[2:])
OUT = Path(__file__).resolve().parents[2] / "src" / "render" / "skins"
SIZE = 1024

# Name of the layer, the photograph, how much of its contrast to keep, how strong its bumps are,
# and the two ends of the way its colour varies: what is subtracted from what.
LAYERS = [
    ("tar", "asphalt_04", 1.0, 1.0),
    ("wall", "painted_plaster_wall", 1.6, 1.0),
    ("turf", "forrest_ground_01", 0.85, 0.8),
    ("soil", "brown_mud_dry", 0.8, 0.9),
    ("concrete", "concrete_wall_008", 1.5, 1.0),
    ("rock", "cliff_side", 0.85, 1.0),
    ("bark", "pine_bark", 0.8, 0.9),
    ("gravel", "gravel_floor_02", 0.8, 1.0),
]


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"})
    with urllib.request.urlopen(request, timeout=60) as answer:
        return answer.read()


def picture(asset: str, part: str) -> Image.Image:
    """One map of an asset, from the downloads if it is there already."""
    path = CACHE / f"{asset}__{part}.png"
    if not path.exists():
        files = json.loads(fetch(f"https://api.polyhaven.com/files/{asset}"))
        kinds = files[part]["1k"]
        path.write_bytes(fetch((kinds.get("png") or kinds["jpg"])["url"]))
    return Image.open(BytesIO(path.read_bytes()))


def linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def level(a: np.ndarray, sigma: float, keep: float) -> np.ndarray:
    """Takes out most of what is lighter or darker over a wide area, which would be seen to repeat."""
    broad = ndimage.gaussian_filter(a, sigma, mode="wrap")
    return a - (broad - broad.mean()) * (1 - keep)


def surface(name: str, asset: str, contrast: float, bumps: float) -> None:
    """Four grey pictures side by side and one above the other: the lean both ways, tone and tint."""
    rgb = linear(np.asarray(picture(asset, "Diffuse").convert("RGB").resize((SIZE, SIZE)), float) / 255)
    lean = np.asarray(picture(asset, "nor_gl").convert("RGB").resize((SIZE, SIZE)), float) / 255
    tone = level(rgb @ [0.2126, 0.7152, 0.0722], 90, 0.45)
    tone = 0.5 + (tone / tone.mean() - 1) * 0.5 * contrast
    # Of the colours only which way they vary the most: from green to brown in grass, say.
    ratio = np.log(np.maximum(rgb, 1e-3)) - np.log(np.maximum(rgb, 1e-3)).mean(axis=2, keepdims=True)
    flat = (ratio - ratio.mean(axis=(0, 1))).reshape(-1, 3)
    axis = np.linalg.eigh(flat.T @ flat)[1][:, -1]
    axis *= np.sign(axis[0] - axis[2]) or 1
    along = flat @ axis
    spread = along.std()
    tint = 0.5 + np.clip(along.reshape(SIZE, SIZE) / (spread * 6), -0.5, 0.5)
    print(f"  {name}: {asset}, tint {', '.join(f'{v * spread * 6:.3f}' for v in axis)}")
    parts = [0.5 + (lean[..., 0] - 0.5) * bumps, 0.5 + (lean[..., 1] - 0.5) * bumps, tone, tint]
    # Upside down, as walls count from the ground up.
    grey = [np.clip(p[::-1] * 255 + 0.5, 0, 255).astype(np.uint8) for p in parts]
    whole = np.vstack([np.hstack(grey[:2]), np.hstack(grey[2:])])
    full = Image.fromarray(whole, "L")
    full.convert("RGB").save(OUT / f"{name}.webp", quality=80, method=6)
    # Phones have no use for all of it.
    full.resize((SIZE, SIZE), Image.Resampling.BOX).convert("RGB").save(OUT / f"{name}-small.webp", quality=80, method=6)


# --- Leaves -------------------------------------------------------------------------------------

CELL = 512
GRID = (4, 2)
ORDER = ["solid", "broad", "needle", "narrow", "small", "frond", "big", "tuft"]
# Drawn at twice the size, so that edges come out clean.
FINE = 2


def cuttings(asset: str, diffuse: str, alpha: str, box: tuple[int, ...], thin: int, least: int) -> list[Image.Image]:
    """The separate leaves or twigs within part of a sheet, each pointing up from its stalk."""
    color = picture(asset, diffuse).convert("RGB").crop(box)
    raw = np.asarray(picture(asset, alpha))
    mask = (raw if raw.ndim == 2 else raw[..., 0]).astype(float)
    mask = (mask / mask.max())[box[1] : box[3], box[0] : box[2]]
    solid = mask > 0.5
    if thin:
        # Slivers between the leaves belong to nothing.
        solid = ndimage.binary_opening(solid, iterations=thin)
    labels, count = ndimage.label(solid, structure=np.ones((3, 3)))
    out = []
    for i, where in enumerate(ndimage.find_objects(labels), 1):
        own = labels[where] == i
        touching = where[0].start == 0 or where[1].start == 0 or where[0].stop == solid.shape[0] or where[1].stop == solid.shape[1]
        if own.sum() < least or touching:
            continue
        area = (where[1].start, where[0].start, where[1].stop, where[0].stop)
        leaf = color.crop(area).convert("RGBA")
        leaf.putalpha(Image.fromarray((own * mask[where] * 255).astype(np.uint8), "L"))
        out.append(leaf)
    print(f"  {asset}: {len(out)} of {count}")
    return out


def even(leaves: list[Image.Image], toward: tuple[float, float, float], keep: float) -> list[Image.Image]:
    """Brings leaves of different plants to one colour, keeping some of what sets each apart."""
    out = []
    for leaf in leaves:
        a = np.asarray(leaf, float) / 255
        rgb = linear(a[..., :3])
        mean = (rgb * a[..., 3:]).sum(axis=(0, 1)) / max(a[..., 3].sum(), 1)
        want = np.array(toward) * (mean / np.array(toward)) ** keep
        done = np.dstack([np.clip(rgb * want / np.maximum(mean, 1e-3), 0, 1), a[..., 3]])
        out.append(Image.fromarray((done * 255 + 0.5).astype(np.uint8), "RGBA"))
    return out


class Sheet:
    """One spray of leaves. Colours are linear, and about as light as 0.62 on average."""

    def __init__(self, seed: int) -> None:
        self.im = Image.new("RGBA", (CELL * FINE, CELL * FINE))
        self.rng = random.Random(seed)

    def stem(self, points: list[tuple[float, float]], wide: float) -> None:
        line = [(x * FINE, y * FINE) for x, y in points]
        ImageDraw.Draw(self.im).line(line, fill=(78, 60, 42, 255), width=max(1, round(wide * FINE)), joint="curve")

    def put(self, leaf: Image.Image, x: float, y: float, angle: float, long: float, light: float) -> None:
        """Puts the stalk at a spot, with the tip pointing along `angle`, clockwise from the right."""
        k = long * FINE / leaf.height
        # Some are seen more from the side.
        wide = max(2, round(leaf.width * k * self.rng.uniform(0.55, 1)))
        part = leaf.resize((wide, max(2, round(long * FINE))), Image.LANCZOS)
        if self.rng.random() < 0.5:
            part = part.transpose(Image.FLIP_LEFT_RIGHT)
        rgb = part.convert("RGB").point(lambda v: min(255, int(v * light)))
        rgb.putalpha(part.getchannel("A"))
        turned = rgb.rotate(-math.degrees(angle) - 90, expand=True, resample=Image.BICUBIC)
        cx = x * FINE + math.cos(angle) * long * FINE / 2 - turned.width / 2
        cy = y * FINE + math.sin(angle) * long * FINE / 2 - turned.height / 2
        self.im.alpha_composite(self.trim(turned, cx, cy), (max(0, round(cx)), max(0, round(cy))))

    def trim(self, im: Image.Image, x: float, y: float) -> Image.Image:
        side = CELL * FINE
        return im.crop((max(0, -round(x)), max(0, -round(y)), min(im.width, side - round(x)), min(im.height, side - round(y))))

    def bough(self, leaves: list[Image.Image], x: float, y: float, angle: float, reach: float, long: float, light: float, gap: float, wide: float = 2.4) -> None:
        """A twig that bends a little, with leaves on either side and one at its end."""
        r = self.rng
        bend = r.uniform(-0.5, 0.5)
        spots = []
        steps = max(3, round(reach / gap))
        px, py = x, y
        for i in range(steps + 1):
            a = angle + bend * i / steps
            spots.append((px, py, a))
            px += math.cos(a) * reach / steps
            py += math.sin(a) * reach / steps
        self.stem([(sx, sy) for sx, sy, _ in spots], wide)
        for i, (sx, sy, a) in enumerate(spots[1:], 1):
            size = long * (1.08 - 0.35 * i / steps)
            for side in (-1, 1):
                if r.random() < 0.1:
                    continue
                self.put(r.choice(leaves), sx, sy, a + side * r.uniform(0.55, 1.15), size * r.uniform(0.75, 1.15), light * r.uniform(0.78, 1.2))
        self.put(r.choice(leaves), spots[-1][0], spots[-1][1], spots[-1][2], long * 0.85, light * 1.1)

    def spray(self, leaves: list[Image.Image], long: float, gap: float, boughs: int, reach: float) -> None:
        """Twigs out of the middle every which way, those at the back in the shade of the rest."""
        r = self.rng
        m = CELL / 2
        for layer in range(3):
            for i in range(boughs):
                a = (i + r.uniform(-0.35, 0.35)) / boughs * math.tau + layer * 0.7
                start = r.uniform(0, 26) + layer * 4
                far = min(reach * r.uniform(0.72, 1.05) * (1 - 0.17 * layer), m - long - 6 - start)
                x, y = m + math.cos(a) * start, m + math.sin(a) * start
                self.bough(leaves, x, y, a, far, long, 0.6 + 0.24 * layer, gap)
                if layer < 2:
                    t = r.uniform(0.35, 0.6)
                    self.bough(leaves, x + math.cos(a) * far * t, y + math.sin(a) * far * t, a + r.choice((-1, 1)) * r.uniform(0.5, 0.9), far * 0.45, long, 0.62 + 0.24 * layer, gap, 1.6)

    def done(self) -> Image.Image:
        return self.im.resize((CELL, CELL), Image.LANCZOS)


def frond(seed: int) -> Image.Image:
    """Half of a feather leaf: the rib along the top edge, blades hanging off it."""
    r = random.Random(seed)
    k = 2
    im = Image.new("RGBA", (CELL * k, CELL * k))
    d = ImageDraw.Draw(im)
    for i in range(86):
        x = (i + 0.5) / 86 * CELL * k
        far = CELL * k * r.uniform(0.8, 0.97)
        lean = r.uniform(24, 62) * k
        half = r.uniform(3.0, 4.6) * k
        v = r.uniform(0.6, 1.1)
        dry = r.random() < 0.12
        base = np.array([0.7, 0.62, 0.44] if dry else [0.6, 0.63, 0.52]) * v
        for side, light in ((-1, 0.8), (1, 1.12)):
            edge = [(x, 0)]
            for t in np.linspace(0, 1, 12):
                w = half * math.sin(math.pi * min(1, 0.22 + 0.78 * t)) ** 0.8
                edge.append((x + lean * t * t + side * w, far * t))
            for t in np.linspace(1, 0, 8):
                edge.append((x + lean * t * t, far * t))
            d.polygon(edge, fill=tuple(int(min(1, c * light) * 255) for c in base) + (255,))
    d.rectangle((0, 0, CELL * k, 11 * k), fill=(168, 156, 120, 255))
    return im.resize((CELL, CELL), Image.LANCZOS)


def leaves() -> None:
    # Nearly grey, as each kind of tree brings a green of its own.
    green = (0.6, 0.62, 0.52)
    oval = even(cuttings("island_tree_01", "leaves_diff", "leaves_alpha", (0, 0, 1024, 1024), 7, 9000), green, 0.35)
    round_ = even(cuttings("searsia_lucida", "Diffuse", "Alpha", (0, 0, 640, 430), 3, 3000), green, 0.3)
    slim = even(cuttings("shrub_02", "Diffuse", "Alpha", (150, 0, 1024, 940), 6, 5000), (0.6, 0.61, 0.57), 0.25)
    fir = even(cuttings("fir_tree_01", "twig_diff", "twig_alpha", (170, 40, 1010, 900), 0, 4000), (0.59, 0.62, 0.55), 0.2)
    pine = even(cuttings("pine_tree_01", "twig_diff", "twig_alpha", (5, 20, 250, 455), 0, 4000), (0.6, 0.61, 0.54), 0.2)
    # Searsia leaves lie at a slant on their sheet.
    round_ = [upright(leaf) for leaf in round_]

    cells: dict[str, Image.Image] = {"solid": Image.new("RGBA", (CELL, CELL), (219, 219, 219, 255)), "frond": frond(5)}
    for name, stock, long, gap, boughs, reach in [
        ("broad", oval, 42, 21, 9, 205),
        ("small", round_, 30, 16, 10, 215),
        ("big", oval + round_, 70, 34, 7, 195),
        ("narrow", slim, 46, 13, 10, 200),
    ]:
        s = Sheet(ORDER.index(name) + 41)
        s.spray(stock, long, gap, boughs, reach)
        cells[name] = s.done()
    s = Sheet(3)
    for layer in range(3):
        for i in range(11):
            a = (i + s.rng.uniform(-0.3, 0.3)) / 11 * math.tau + layer * 0.4
            start = [70, 38, 4][layer] * s.rng.uniform(0.7, 1.1)
            s.put(s.rng.choice(pine), CELL / 2 + math.cos(a) * start, CELL / 2 + math.sin(a) * start, a, s.rng.uniform(140, 172), 0.68 + 0.26 * layer)
    cells["needle"] = s.done()
    # Upright and close together, the stalks at the foot.
    s = Sheet(7)
    for i in range(46):
        t = i / 46
        x = CELL / 2 + s.rng.uniform(-1, 1) * 165 * (1 - 0.3 * t)
        y = CELL - 14 - (1 - t) * 260 * s.rng.uniform(0.6, 1)
        a = -math.pi / 2 + (x - CELL / 2) / CELL * 1.5 + s.rng.uniform(-0.3, 0.3)
        s.put(s.rng.choice(fir), x, y, a, s.rng.uniform(150, 200), 0.62 + 0.5 * t)
    cells["tuft"] = s.done()

    whole = Image.new("RGBA", (CELL * GRID[0], CELL * GRID[1]))
    for i, name in enumerate(ORDER):
        whole.paste(cells[name], (i % GRID[0] * CELL, i // GRID[0] * CELL))
    a = np.asarray(whole).copy()
    # What is see-through takes on the colour of the leaf beside it, or dark seams would show.
    _, (iy, ix) = ndimage.distance_transform_edt(a[..., 3] < 200, return_indices=True)
    a[..., :3] = a[iy, ix, :3]
    for i in range(1, len(ORDER)):
        # Each of them as light as the next, on average.
        part = a[i // GRID[0] * CELL :, i % GRID[0] * CELL :][:CELL, :CELL]
        on = part[..., 3] > 128
        by = 0.6 * 255 / (part[on][:, :3] @ [0.2126, 0.7152, 0.0722]).mean()
        part[..., :3] = np.clip(part[..., :3] * by, 0, 255)
    Image.fromarray(a, "RGBA").save(OUT / "leaves.webp", quality=84, method=6, exact=True)
    for i, name in enumerate(ORDER):
        part = a[i // GRID[0] * CELL :, i % GRID[0] * CELL :][:CELL, :CELL] / 255
        on = part[..., 3] > 0.5
        print(f"  {name}: covers {on.mean():.2f}, mean {part[on][:, :3].mean(axis=0).round(2)}")


def upright(leaf: Image.Image) -> Image.Image:
    a = np.asarray(leaf)[..., 3] > 128
    y, x = np.nonzero(a)
    angle = 0.5 * math.atan2(2 * np.cov(x, y)[0, 1], np.var(x) - np.var(y))
    turned = leaf.rotate(math.degrees(angle) + 90, expand=True, resample=Image.BICUBIC)
    return turned.crop(turned.getchannel("A").getbbox())


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    layers = [layer for layer in LAYERS if not ONLY or layer[0] in ONLY]
    wanted = [(asset, part) for _, asset, *_ in layers for part in ("Diffuse", "nor_gl")]
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda w: picture(*w), wanted))
        list(pool.map(lambda layer: surface(*layer), layers))
    if not ONLY or "leaves" in ONLY:
        leaves()
