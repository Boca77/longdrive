"""
Makes `src/render/car/skyline.car` out of the model of a Nissan Skyline GT-R R34 V-Spec by VTDAT23, which is under
CC BY 4.0: https://sketchfab.com/3d-models/nissan-skyline-gtr-r34-v-spec-f9092ec88b334fbcb0f99e1523271aca
    python tools/cars/skyline.py <skyline_r34_vspec.glb>          (needs numpy and pillow, and node for `thin.mjs`)
The model has 433,000 triangles and 32 MB of pictures. What is left has a sixth of those, with colours at its corners in
place of pictures, and is sorted by what the game does with it: paint, glass, lamps, wheels and so on.
"""
import gzip, io, json, os, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '..', 'src', 'render', 'car', 'skyline.car')
# From its middle to where the game has the middle of the car, and how far its tyres float over the ground.
BACK, FLOAT = 0.07, 0.0366
# How fine places are kept, in parts of a metre.
FINE = 8000
# Triangles that each part may have.
MOST = dict(paint=21000, trim=17000, glass=1500, headLamps=2200, brakeLamps=900, right=500, left=500, inside=9500, wheel=5200, brake=1300)
# Bright metal and the dark alloy of the rims, as the game has them; what else has no colour worth taking from a picture.
CHROME, GUN = (0.52, 0.55, 0.58), (0.021, 0.022, 0.024)
PLAIN = {'exhaust': CHROME, 'EXT_Wheel_Lip_Chrome': CHROME, 'EXT_Chrome_Light.001': CHROME, 'tciiicenter': CHROME, 'rotor': (0.4, 0.42, 0.44), 'hub': (0.2, 0.21, 0.22), 'mirror': CHROME,
         'TC-III': GUN, 'tciiicentercap': GUN, 'Endless_calpers': (0.42, 0.012, 0.012), 'EXT_TYRE': (0.011, 0.011, 0.012), 'EXT_THREAD': (0.009, 0.009, 0.01), 'EXT_Carpaint': (1, 1, 1), 'window': (0.035, 0.045, 0.05)}
# Small things nobody sees, pictures without a shape, and panes that are there twice.
NONE = {'glass', 'Material #1', 'TCIIINM1', 'TCIIINM2', 'EXT_METAL_001', 'INT_Windows', 'Glass_Dials', 'INT_Sbrinavetri', 'gforce', 'yellow_led', 'green_led', 'red_led', 'INT_Dials_Alfa', 'dash_text', 'turn_indicators', 'Endless_logo',
        'INT_BANNER', 'INT_DEcals', 'EXT_Badges', 'R_logo', 'EXT_Lights_Alfa', 'EXT_Details', 'INT_Seams', 'sw_logos'}

raw = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; J = json.loads(raw[20:20 + n]); B = raw[28 + n:]
KIND, WIDE = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}, {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def read(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; c = WIDE[a['type']]; d = np.dtype(KIND[a['componentType']])
    return np.ndarray((a['count'], c), d, B, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v.get('byteStride', d.itemsize * c), d.itemsize)).copy()

def place(o):
    if 'matrix' in o: return np.array(o['matrix'], float).reshape(4, 4).T
    m = np.eye(4); x, y, z, w = o.get('rotation', [0, 0, 0, 1]); m[:3, 3] = o.get('translation', [0, 0, 0])
    m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * o.get('scale', [1, 1, 1])
    return m

def walk(i, m, path):
    o = J['nodes'][i]; m = m @ place(o); path += '/' + o.get('name', '')
    for p in J['meshes'][o['mesh']]['primitives'] if 'mesh' in o else (): yield path, J['materials'][p['material']], p, m
    for c in o.get('children', []): yield from walk(c, m, path)

pictures = {}
def dye(mat, p, count):
    """The colour of each corner, as light and not as it is written in pictures."""
    if mat['name'] in PLAIN: return np.tile(PLAIN[mat['name']], (count, 1))
    m = mat.get('pbrMetallicRoughness', {}); c = np.tile(np.array(m.get('baseColorFactor', [1, 1, 1, 1])[:3], float), (count, 1)); t = m.get('baseColorTexture')
    if not t: return c
    k = J['textures'][t['index']]['source']
    if k not in pictures:
        v = J['bufferViews'][J['images'][k]['bufferView']]; im = Image.open(io.BytesIO(B[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB')
        im.thumbnail((256, 256), Image.BOX); a = np.asarray(im) / 255; pictures[k] = np.where(a < 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    im = pictures[k]; x = t.get('extensions', {}).get('KHR_texture_transform', {}); uv = read(p['attributes'][f"TEXCOORD_{x.get('texCoord', t.get('texCoord', 0))}"]).astype(float) * x.get('scale', [1, 1]); r = x.get('rotation', 0)
    uv = uv @ np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]]) + x.get('offset', [0, 0]); h, w = im.shape[:2]
    return c * im[np.minimum((uv[:, 1] % 1 * h).astype(int), h - 1), np.minimum((uv[:, 0] % 1 * w).astype(int), w - 1)]

def part(path, name, q):
    """What the game does with it. Of the wheels one is enough."""
    if '/WHEEL_' in path or '/DISC_' in path or '/SUSP_' in path:
        if not any(k in path for k in ('WHEEL_RF', 'DISC_RF', 'endless_caliper_RF')): return None
        return 'wheel' if 'WHEEL_RF' in path else 'brake'
    if '/COCKPIT_HR' in path: return 'inside'
    if 'Turn_' in path or 'Taillights_Refletor_2' in path: return 'sides'
    if name == 'window': return 'glass'
    # The lamp for reversing would be lit along with those in front.
    if name in ('EXT_Chrome_Light', 'EXT_Lights_Alfa.001') and 'Reverse_Light' not in path: return 'headLamps'
    if name == 'EXT_Lights' or 'Fog_Taillight' in path: return 'brakeLamps'
    return 'paint' if name == 'EXT_Carpaint' else 'trim'

def main():
    have = {k: [] for k in MOST}
    for r in J['scenes'][0]['nodes']:
        for path, mat, p, m in walk(r, np.eye(4), ''):
            name = mat['name']
            if name in NONE or 'Bolts' in path: continue
            q = read(p['attributes']['POSITION']) @ m[:3, :3].T + m[:3, 3]; to = part(path, name, q)
            if to is None: continue
            f = read(p['indices']).reshape(-1, 3).astype(np.int64); s = read(p['attributes']['NORMAL']) @ np.linalg.inv(m[:3, :3]); s /= np.linalg.norm(s, axis=1, keepdims=True) + 1e-9
            if np.linalg.det(m[:3, :3]) < 0: f = f[:, ::-1]
            c = dye(mat, p, len(q)); q, s = (np.stack([a[:, 2], a[:, 1], -a[:, 0]], 1) for a in (q, s)); q -= (BACK, FLOAT, 0); v = np.concatenate([q, s, c], 1)
            # Lamps that blink are told apart by the side they are on.
            for k, on in (('right', q[f].mean(1)[:, 2] > 0), ('left', q[f].mean(1)[:, 2] < 0)) if to == 'sides' else ((to, slice(None)),): have[k].append((v, f[on]))
    axle = None; made = {}
    for k, parts in have.items():
        base = np.cumsum([0] + [len(v) for v, _ in parts]); v = np.concatenate([v for v, _ in parts]); f = np.concatenate([f + b for (_, f), b in zip(parts, base)])
        if k in ('wheel', 'brake'):
            if axle is None: lo, hi = v[:, :3].min(0), v[:, :3].max(0); axle = (lo + hi) / 2; print('wheel: middle', axle.round(4), 'radius', ((hi - lo) / 2).round(4))
            v[:, :3] -= axle
        # Corners that are the same are kept once.
        _, first, same = np.unique(np.concatenate([np.round(v[:, :3] * FINE), np.round(v[:, 3:6] * 24), np.round(np.sqrt(np.clip(v[:, 6:], 0, 1)) * 24)], 1), axis=0, return_index=True, return_inverse=True); v, f = v[first], same.reshape(-1)[f]
        made[k] = v, f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    head, data = {}, []
    with tempfile.TemporaryDirectory() as d:
        for k, (v, f) in made.items(): v.astype('<f4').tofile(f'{d}/{k}.v'); f.astype('<u4').tofile(f'{d}/{k}.i')
        subprocess.run(['node', os.path.join(HERE, 'thin.mjs'), d, json.dumps(MOST)], check=True)
        for k, (v, f) in made.items():
            t = np.fromfile(f'{d}/{k}.o', '<u4'); used, t = np.unique(t, return_inverse=True); v = v[used]; made[k] = v, t.reshape(-1, 3)
            print(f'{k:11}{len(f):7} triangles, kept {len(t) // 3:6}  corners {len(v):6}  from {v[:, :3].min(0).round(2).tolist()} to {v[:, :3].max(0).round(2).tolist()}')
    for k, (v, f) in (made | dict(zip(('stickerRight', 'stickerLeft'), stickers(*made['paint'])))).items():
        head[k] = [len(v), len(f) * 3]; data += [np.round(v[:, :3] * FINE).astype('<i2').tobytes(), np.round(v[:, 3:6] * 127).astype('i1').tobytes(), np.round(np.sqrt(np.clip(v[:, 6:9], 0, 1)) * 255).astype('u1').tobytes(), f.astype('<u2' if len(v) < 65536 else '<u4').tobytes()]
    h = json.dumps(dict(fine=FINE, parts=head)).encode()
    with open(OUT, 'wb') as o: o.write(gzip.compress(struct.pack('<I', len(h)) + h + b''.join(data), 9, mtime=0))
    print(os.path.getsize(OUT) // 1024, 'KB')

def stickers(v, f):
    """Two sheets of 23 by 23 corners that hug the doors, on which stickers are put: what a ray from the side meets first."""
    n = 22; x0, x1, y0, y1 = -0.93, 0.89, 0.3, 0.8; out = []
    for side in (1, -1):
        a, b, c = (v[f[:, k], :3] for k in range(3)); d = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1]); at = np.zeros(((n + 1) ** 2, 3))
        with np.errstate(all='ignore'):
            for i in range(n + 1):
                for j in range(n + 1):
                    x = x0 + (x1 - x0) * (j / n if side > 0 else 1 - j / n); y = y0 + (y1 - y0) * i / n; s = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (y - a[:, 1])) / d; t = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (x - a[:, 0]) * (b[:, 1] - a[:, 1])) / d
                    z = (a + (b - a) * s[:, None] + (c - a) * t[:, None])[:, 2] * side; hit = (s >= -1e-6) & (t >= -1e-6) & (s + t <= 1 + 1e-6) & np.isfinite(z) & (z > 0.6); at[i * (n + 1) + j] = x, y, z[hit].max() if hit.any() else np.nan
        z = at[:, 2].reshape(n + 1, n + 1); z[np.isnan(z)] = np.nanmedian(z)
        # Gaps between door and wing are bridged, and it lies a hair above the paint.
        z = np.max([np.roll(np.pad(z, 1, mode='edge'), k, (0, 1))[1:-1, 1:-1] for k in ((0, 0), (0, 1), (0, -1), (1, 0), (-1, 0))], 0) + 0.004; gy, gx = np.gradient(z, (y1 - y0) / n, (x1 - x0) / n)
        if side < 0: gx = -gx
        s = np.stack([-gx, -gy, np.full_like(z, 1.0)], -1); s /= np.linalg.norm(s, axis=-1, keepdims=True); at[:, 2] = z.ravel() * side; s = s.reshape(-1, 3) * (1, 1, side)
        q = np.array([[i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j] for i in range(n) for j in range(n)]).reshape(-1, 3)
        out.append((np.concatenate([at, s, np.ones((len(at), 3))], 1), q))
    return out

if __name__ == '__main__': main()
