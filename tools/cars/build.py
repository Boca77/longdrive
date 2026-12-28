"""
Makes `src/render/car/<car>.car` out of a model that somebody made. Who made which, and on what terms, is in README.md.
    python tools/cars/build.py <car> <model.glb>          (needs numpy and pillow, and node for `thin.mjs`)
A model that comes as .fbx goes through `fbx.mjs` first; its pictures are then looked for beside the .glb, in `in`.
The models have up to 900,000 triangles and tens of MB of pictures. What is left has a tenth of those, with colours at
its corners in place of pictures, and is sorted by what the game does with it: paint, glass, lamps, wheels and so on.
"""
import gzip, io, json, os, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); CAR = sys.argv[1]; OUT = os.path.join(HERE, '..', '..', 'src', 'render', 'car', f'{CAR}.car')
# How fine places are kept, in parts of a metre.
FINE = 8000
# Metal is told from plastic by being a touch blue, see `METAL_GLSL` in materials.ts.
CHROME, GUN, BLACK, RUBBER, WHITE = (0.52, 0.55, 0.58), (0.021, 0.022, 0.024), (0.013, 0.012, 0.012), (0.011, 0.011, 0.012), (1, 1, 1)
PANE, RED = (0.035, 0.045, 0.05), (0.42, 0.012, 0.012)
# Triangles that each group may have. What is not a part of the game by that name belongs to the one after the colon.
MOST = {'paint': 21000, 'trim': 17000, 'glass': 1500, 'headLamps': 2200, 'brakeLamps': 900, 'right': 500, 'left': 500, 'inside': 9500, 'wheel': 5200, 'brake': 1300}

class Skyline:
    # How large it is, from its middle to where the game has the middle of the car, and how far its tyres are over the ground.
    scale, back, float, most = 1, 0.07, 0.0366, MOST
    # Bright metal and the dark alloy of the rims, as the game has them; what else has no colour worth taking from a picture.
    plain = {'exhaust': CHROME, 'EXT_Wheel_Lip_Chrome': CHROME, 'EXT_Chrome_Light.001': CHROME, 'tciiicenter': CHROME, 'rotor': (0.4, 0.42, 0.44), 'hub': (0.2, 0.21, 0.22), 'mirror': CHROME,
             'TC-III': GUN, 'tciiicentercap': GUN, 'Endless_calpers': RED, 'EXT_TYRE': RUBBER, 'EXT_THREAD': (0.009, 0.009, 0.01), 'EXT_Carpaint': WHITE, 'window': PANE}
    # Small things nobody sees, pictures without a shape, and panes that are there twice.
    none = {'glass', 'Material #1', 'TCIIINM1', 'TCIIINM2', 'EXT_METAL_001', 'INT_Windows', 'Glass_Dials', 'INT_Sbrinavetri', 'gforce', 'yellow_led', 'green_led', 'red_led', 'INT_Dials_Alfa', 'dash_text', 'turn_indicators', 'Endless_logo',
            'INT_BANNER', 'INT_DEcals', 'EXT_Badges', 'R_logo', 'EXT_Lights_Alfa', 'EXT_Details', 'INT_Seams', 'sw_logos'}
    # The doors, for stickers, and where the plate goes behind: how far back and how high.
    doors, plate = (-0.93, 0.89, 0.3, 0.8), (-2.347, 0.42)
    @staticmethod
    def part(path, name, at):
        if 'Bolts' in path: return None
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

class Rondine:
    """A Mustang of 1969 as John Bowe raced it. Without its pictures it has the colour one chooses."""
    scale, back, float = 0.01018, 0.05, 0
    most = {**MOST, 'chrome:trim': 9500, 'trim': 9000, 'headLamps': 1600, 'inside': 7000, 'wheelRear': 5200}
    plain = {'carpaint': WHITE, 'chrome': CHROME, 'material_15': CHROME, 'tire': RUBBER, 'brakedisk': (0.4, 0.42, 0.44), 'windowglass': PANE, 'mirror': CHROME, 'black': BLACK, 'interior': (0.032, 0.031, 0.03), 'clearglass': (0.8, 0.82, 0.85)}
    none = {'LicPlate_black', 'LicPlate_white', 'LicPlate_yellow', 'LicPlate_blue'}
    doors, plate = (-0.72, 0.72, 0.3, 0.78), (-2.35, 0.4)
    @staticmethod
    def part(path, name, at):
        k = path.rsplit('_', 1)[-1]
        if name in ('material_15', 'tire') or k == '37': return 'wheel'
        if name == 'clearglass': return [('headLamps', (at[:, 0] > 1.95) & (at[:, 1] > 0.46))]
        # The backs of the lamps behind, thousands of triangles that nobody sees.
        if k in ('42', '41'): return None
        # Its headlamps have amber foil over them, which would have them all blink.
        if name == 'orangeglass': return [('sides', at[:, 1] < 0.45)]
        return {'carpaint': 'paint', 'windowglass': 'glass', 'interior': 'inside', 'brakedisk': 'brake', 'redglass': 'brakeLamps', 'chrome': 'chrome:trim'}.get(name, 'trim')

class Cicala:
    """An Abarth 695 for the track. Its lamps are pictures behind glass, so the glass is what shines."""
    scale, back, float, most = 1, 0.0, 0, {**MOST, 'paint': 14000}
    X, B = '_695_Asseto_Corse_Evoluzione_', '695_Assetto_Corse_Evoluzione_'
    plain = {'_phong2SG1': WHITE, '_phong1SG1': WHITE, X + 'Ext_Body_Glass_LOD0SG1': PANE, X + 'W_FL_Rotor_LOD0_TireSG1': RUBBER, X + 'Int_Cockpit_LOD0_CarbonSG1': BLACK, X + 'Int_Cockpit_LOD0_ChromeSG1': (0.16, 0.17, 0.18), X + 'Int_Cockpit_LOD0_FabricSG1': RED,
             X + 'Int_Cockpit_LOD0_BlackPlastSG1': BLACK, X + 'Int_Steer_LOD0_AlcantaraSG1': BLACK, X + 'Int_Cockpit_LOD0_DashboardSG1': BLACK, X + 'Ext_Body_LOD0_MirrorLSG1': CHROME, X + 'Ext_Body_LOD0_PaintSG1': (0.3, 0.31, 0.33), X + 'Ext_Body_LOD0_GridSG1': BLACK}
    pictures = {X + 'Ext_Body_LOD0_DetailsSG1': B + 'Ext_Details.jpg', X + 'Ext_Body_LOD0_DetailsMetSG1': B + 'Ext_Details.jpg', X + 'W_FL_Rotor_LOD0_RimSG1': B + 'W_Details.png', X + 'Int_Cockpit_LOD0_DetailsMetalicSG1': B + 'Int_Details.jpg'}
    none = set()
    doors, plate = (-0.62, 0.78, 0.36, 0.86), (-1.72, 0.76)
    @staticmethod
    def part(path, name, at):
        x, y, z = at.T; n = name.replace(Cicala.X, '')
        if n == '_phong2SG1': return 'paint'
        # The ends of the wing are painted, and so is the cage within.
        if n == 'Ext_Body_LOD0_PaintSG1': wing = (x < -1.3) & (y > 1.3); return [('paint', wing), ('inside', ~wing)]
        if n == '_phong1SG1': return [('brakeLamps', (x < -1.2) & (y < 0.85)), ('sides', (x < -1.2) & (y >= 0.85) | (x > 1.35) & (y < 0.62))]
        if n == 'Ext_Lights_Brake_LOD0SG1': return 'brakeLamps'
        if n == 'Ext_Body_LOD0_DetailsMetSG1': return [('headLamps', (x > 1.35) & (np.abs(z) > 0.38) & (y > 0.45)), ('trim', ~((x > 1.35) & (np.abs(z) > 0.38) & (y > 0.45)))]
        if n.endswith('TireSG1'): return 'wheel'
        # The callipers are of one piece with the rims, a hand's breadth before the middle of the wheel.
        if n.endswith('RimSG1'): off = np.abs(x) - 1.16; still = (np.abs(z) < 0.72) & (off > 0.09) & (off < 0.19) & (y > 0.2) & (y < 0.44); return [('brake', still), ('wheel', ~still)]
        return 'glass' if 'Glass' in n else 'inside' if n.startswith('Int_') else 'trim'

class Saetta:
    """An Aventador with its roof on. Its tyres are larger behind; here all have the radius between the two."""
    scale, back, float, tyre = 1, 0.1, 0, 0.335
    most = {**MOST, 'trim': 14000, 'engine:trim': 4000, 'inside': 10000, 'wheelRear': 5200}
    plain = {'car_paint': WHITE, 'glass': PANE, 'rim': GUN, 'tyre_side': RUBBER, 'tyre_main': RUBBER, 'wheel_black': BLACK, 'caliper_color': RED, 'f_light_int': (0.7, 0.72, 0.75), 'light_metal': CHROME, 'f_bulb': WHITE, 'roof': BLACK, 'intake': BLACK, 'mirror': CHROME}
    none = {'wind_int', 'light_glass', 'f_light_out', 'r_light_reverse', 'r_light_fog', 'shikuodeng', 'light_int_chrome', 'wing_glass', 'glass_engine', 'disc_logo', 'plate', 'mark', 'lp_7004', 'airbag', 'airbag2', 'gird_2', 'GRID', 'gird_engine', 'lambo',
            'paiqi_hole', 'engine_mark1', 'engine_mark2', 'plate_light', 'screen', 'key_hole', 'f_turn_glass', 'caliper', 'sanre'}
    doors, plate = (-0.42, 0.86, 0.32, 0.7), (-2.24, 0.615)
    @staticmethod
    def part(path, name, at):
        if name in ('rim', 'wheel_black', 'tyre_side', 'tyre_main', 'logo'): return 'wheel'
        if name.startswith(('disc_', 'caliper')): return 'brake'
        if name in ('f_light_int', 'light_metal', 'f_bulb'): return 'headLamps'
        if name in ('r_red_glass', 'wing_bulb'): return 'brakeLamps'
        if name in ('f_turn_light', 'f_turn_bulb', 'r_turn_light'): return 'sides'
        if name.startswith('engine_') or name == 'intake': return 'engine:trim'
        if name.startswith(('int_', 'seat_', 'steer_', 'dash', 'fengxian')) or name in ('xuanniu', 'hard_leather', 'stereo', 'anquandai', 'M_Interior_SetSVJ_Max'): return 'inside'
        return {'car_paint': 'paint', 'glass': 'glass'}.get(name, 'trim')

class Colosso:
    """An F-150 Raptor, whose maker measured in something other than metres."""
    scale, back, float = 0.358, 0.1, None
    most = {**MOST, 'trim': 9000, 'plastic:trim': 20000, 'mesh:trim': 6500, 'under:trim': 3500, 'headLamps': 1800, 'wheel': 9000}
    plain = {'Body': WHITE, 'Vitres': PANE, 'Vitres_ar': PANE, 'Vitre_toit': PANE, 'Pneus': RUBBER, 'Jante': GUN, 'Phare': (0.7, 0.72, 0.75), 'Phare_blanc': WHITE, 'Chassis': BLACK, 'Plastique_noir': (0.018, 0.017, 0.017), 'Body_benne': (0.018, 0.017, 0.017), 'Black': BLACK,
             'Dessous': BLACK, 'Miroir': CHROME}
    none = {'Feux_red_glass', 'Feux_glass', 'Feux_orange_glas', 'Phare_orange_gla', 'Phare_glass', 'Phare_optique', 'Feux_blanc', 'Feux_retro', 'Logo_FORD', 'Interieur_speed', 'Interieur_consol'}
    doors, plate = (-0.72, 0.78, 0.75, 1.2), (-2.78, 0.62)
    @staticmethod
    def part(path, name, at):
        if name in ('Pneus', 'Jante', 'Jante_ecrou'): return 'wheel'
        if name in ('Frein', 'Disk'): return 'brake'
        if name in ('Phare', 'Phare_blanc'): return 'headLamps'
        if name in ('Feux_red_chrome', 'Feux_red_light', 'Feux_stop'): return 'brakeLamps'
        if name in ('Phare_orange', 'Feux_orange'): return 'sides'
        if name.startswith('Vitre'): return 'glass'
        if name.startswith('Interieur') or name == 'Plastique_red': return 'inside'
        # The honeycomb in its mouths is most of the plastic, and would leave nothing for the bumpers and arches.
        if name == 'Plastique_noir': x, y, z = at.T; mesh = (x > 2.28) & (np.abs(z) < 0.72); return [('mesh:trim', mesh), ('plastic:trim', ~mesh)]
        return {'Body': 'paint', 'Chassis': 'under:trim', 'Dessous': 'under:trim'}.get(name, 'trim')

HOW = {c.__name__.lower(): c for c in (Skyline, Rondine, Cicala, Saetta, Colosso)}[CAR]

raw = open(sys.argv[2], 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; J = json.loads(raw[20:20 + n]); B = raw[28 + n:]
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
    if mat['name'] in HOW.plain: return np.tile(np.array(HOW.plain[mat['name']], float), (count, 1))
    m = mat.get('pbrMetallicRoughness', {}); c = np.tile(np.array(m.get('baseColorFactor', [1, 1, 1, 1])[:3], float), (count, 1)); t = m.get('baseColorTexture'); k = getattr(HOW, 'pictures', {}).get(mat['name'])
    # Nothing is blacker than soot.
    if not t and not k: return np.maximum(c, 0.01)
    up = bool(k)
    if k: t, c = {}, np.ones((count, 3))
    else: k = J['textures'][t['index']]['source']
    if k not in pictures:
        if isinstance(k, str): im = Image.open(os.path.join(os.path.dirname(sys.argv[2]), 'in', k)).convert('RGB')
        else: v = J['bufferViews'][J['images'][k]['bufferView']]; im = Image.open(io.BytesIO(B[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB')
        im.thumbnail((256, 256), Image.BOX); a = np.asarray(im) / 255; pictures[k] = np.where(a < 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    im = pictures[k]; x = t.get('extensions', {}).get('KHR_texture_transform', {}); uv = read(p['attributes'][f"TEXCOORD_{x.get('texCoord', t.get('texCoord', 0))}"]).astype(float) * x.get('scale', [1, 1]); r = x.get('rotation', 0)
    uv = uv @ np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]]) + x.get('offset', [0, 0]); h, w = im.shape[:2]
    # In an .fbx pictures are counted from the bottom.
    if up: uv[:, 1] = 1 - uv[:, 1]
    return c * im[np.minimum((uv[:, 1] % 1 * h).astype(int), h - 1), np.minimum((uv[:, 0] % 1 * w).astype(int), w - 1)]

def pick(to, at):
    """What goes where: names of groups, and which triangles go there. Of the wheels one of each kind is enough: on the right."""
    for group, on in to if isinstance(to, list) else [(to, np.ones(len(at), bool))]:
        x, z = at[:, 0], at[:, 2]
        if group == 'sides': yield 'right', on & (z > 0); yield 'left', on & (z < 0)
        elif group in ('wheel', 'brake'):
            yield group, on & (x > 0) & (z > 0)
            if group == 'wheel' and 'wheelRear' in HOW.most: yield 'wheelRear', on & (x < 0) & (z > 0)
        else: yield group, on

def main():
    have = {k: [] for k in HOW.most}; low = HOW.float
    for r in J['scenes'][0]['nodes']:
        for path, mat, p, m in walk(r, np.eye(4), ''):
            name = mat['name']
            if name in HOW.none: continue
            q = (read(p['attributes']['POSITION']) @ m[:3, :3].T + m[:3, 3]) * HOW.scale; f = read(p['indices']).reshape(-1, 3).astype(np.int64); s = read(p['attributes']['NORMAL']) @ np.linalg.inv(m[:3, :3]); s /= np.linalg.norm(s, axis=1, keepdims=True) + 1e-9
            if np.linalg.det(m[:3, :3]) < 0: f = f[:, ::-1]
            q, s = (np.stack([a[:, 2], a[:, 1], -a[:, 0]], 1) for a in (q, s)); to = HOW.part(path, name, q[f].mean(1))
            if to is None: continue
            v = np.concatenate([q - (HOW.back, low or 0, 0), s, dye(mat, p, len(q))], 1)
            for k, on in pick(to, q[f].mean(1)):
                if on.any(): have[k].append((v, f[on]))
    if low is None:
        # Down onto its tyres.
        low = min(v[f, 1].min() for v, f in have['wheel']); seen = set(); print('lowered by', round(float(low), 4))
        for v, _ in (e for es in have.values() for e in es):
            if id(v) not in seen: seen.add(id(v)); v[:, 1] -= low
    axle, made = None, {}
    for k, parts in have.items():
        base = np.cumsum([0] + [len(v) for v, _ in parts]); v = np.concatenate([v for v, _ in parts]); f = np.concatenate([f + b for (_, f), b in zip(parts, base)])
        if k in ('wheel', 'wheelRear', 'brake'):
            used = v[np.unique(f), :3]; lo, hi = used.min(0), used.max(0)
            if k != 'brake': hub = (lo + hi) / 2; print(f'{k}: middle', hub.round(4), 'radius', ((hi - lo) / 2).round(4))
            if k == 'wheel': axle = hub
            # Those behind may be wider and further out, but the game has all four equally high.
            if k != 'brake': grow = getattr(HOW, 'tyre', 0) * 2 / (hi - lo)[1] or 1
            v[:, :3] = (v[:, :3] - (hub if k == 'wheelRear' else axle)) * (grow, grow, 1) + (0, 0, hub[2] - axle[2] if k == 'wheelRear' else 0)
        # Corners that are the same are kept once.
        _, first, same = np.unique(np.concatenate([np.round(v[:, :3] * FINE), np.round(v[:, 3:6] * 24), np.round(np.sqrt(np.clip(v[:, 6:], 0, 1)) * 24)], 1), axis=0, return_index=True, return_inverse=True); v, f = v[first], same.reshape(-1)[f]
        made[k] = v, f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    head, data = {}, []
    with tempfile.TemporaryDirectory() as d:
        file = lambda k: k.replace(':', '_')
        def thin(made, most):
            for k, (v, f) in made.items(): v.astype('<f4').tofile(f'{d}/{file(k)}.v'); f.astype('<u4').tofile(f'{d}/{file(k)}.i')
            subprocess.run(['node', os.path.join(HERE, 'thin.mjs'), d, json.dumps({file(k): n for k, n in most.items()})], check=True)
        thin(made, HOW.most)
        for k, (v, f) in made.items():
            t = np.fromfile(f'{d}/{file(k)}.o', '<u4'); used, t = np.unique(t, return_inverse=True); v = v[used]; made[k] = v, t.reshape(-1, 3)
            print(f'{k:12}{len(f):7} triangles, kept {len(t) // 3:6}  corners {len(v):6}  from {v[:, :3].min(0).round(2).tolist()} to {v[:, :3].max(0).round(2).tolist()}')
        for k in [k for k in made if ':' in k]:
            v, f = made.pop(k); to = k.split(':')[1]; made[to] = np.concatenate([made[to][0], v]), np.concatenate([made[to][1], f + len(made[to][0])])
        # What casts the shadow is simpler still. Which way it faces and its colours do not matter.
        skin = [made[k] for k in ('paint', 'trim', 'glass')]; base = np.cumsum([0] + [len(v) for v, _ in skin]); v = np.concatenate([v[:, :3] for v, _ in skin]); f = np.concatenate([f + b for (_, f), b in zip(skin, base)])
        _, first, same = np.unique(np.round(v * 200), axis=0, return_index=True, return_inverse=True); f = same.reshape(-1)[f]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; v = np.concatenate([v[first], np.zeros((len(first), 6))], 1)
        thin({'shadow': (v, f)}, {'shadow': 4000}); used, t = np.unique(np.fromfile(f'{d}/shadow.o', '<u4'), return_inverse=True); v, t = v[used], t.reshape(-1, 3)
        # It lies a little under the skin, or it would cast shadows on what it stands for.
        side = np.cross(v[t[:, 1], :3] - v[t[:, 0], :3], v[t[:, 2], :3] - v[t[:, 0], :3]); out = np.zeros((len(v), 3))
        for k in range(3): np.add.at(out, t[:, k], side)
        v[:, :3] -= 0.035 * out / (np.linalg.norm(out, axis=1, keepdims=True) + 1e-12); made['shadow'] = v, t; print('shadow:', len(t))
    for k, (v, f) in (made | dict(zip(('stickerRight', 'stickerLeft'), stickers(*made['paint'])))).items():
        head[k] = [len(v), len(f) * 3]; data += [np.round(v[:, :3] * FINE).astype('<i2').tobytes(), np.round(v[:, 3:6] * 127).astype('i1').tobytes(), np.round(np.sqrt(np.clip(v[:, 6:9], 0, 1)) * 255).astype('u1').tobytes(), f.astype('<u2' if len(v) < 65536 else '<u4').tobytes()]
    h = json.dumps(dict(fine=FINE, plate=HOW.plate, parts=head)).encode()
    with open(OUT, 'wb') as o: o.write(gzip.compress(struct.pack('<I', len(h)) + h + b''.join(data), 9, mtime=0))
    print(os.path.getsize(OUT) // 1024, 'KB')

def stickers(v, f):
    """Two sheets of 23 by 23 corners that hug the doors, on which stickers are put: what a ray from the side meets first."""
    n = 22; x0, x1, y0, y1 = HOW.doors; out = []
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
