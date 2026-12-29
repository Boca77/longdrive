"""
Gives the houses in the middle of Skopje the heights that the land registry (AKN) has measured from the air with a laser.
They are listed in `heights.json`: the middle of each house, and how high it is from the ground to its eaves. Where the laser
could not tell, or saw what has been built over since, the list says what the game had before. The game does not guess again
in there, see `measured` in `looks.ts`, so the list has every house of that part.
    python tools/skopje/heights.py        (last of all, after newer.py; does nothing the second time)
"""
import json, os
import numpy as np
from sheets import UNIT, TILE, Sheet, save
from where import X0, Z0

# As in `looks.ts`: west, east, north, south.
PART = (-630, 500, -745, 920)

def middle(r):
    """The middle of what an outline encloses, as `middle` in `looks.ts` has it."""
    r = np.asarray(r, float); o = r[0]; a = r - o; b = np.roll(a, -1, 0); c = a[:, 0] * b[:, 1] - b[:, 0] * a[:, 1]
    return o + ((a + b) * c[:, None]).sum(0) / (3 * c.sum()) if c.sum() else o

def main():
    rows = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'heights.json'), encoding='utf8')); at = {}
    for x, z, top in rows: at.setdefault((round(x), round(z)), []).append((x, z, top))
    def find(x, z):
        near = [q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in at.get((round(x) + i, round(z) + j), ())]
        q = min(near, key=lambda q: np.hypot(q[0] - x, q[1] - z), default=None); return q[2] if q and np.hypot(q[0] - x, q[1] - z) < 0.3 else None
    tx = range(int((PART[0] - X0) // TILE), int((PART[1] - X0) // TILE) + 1); tz = range(int((PART[2] - Z0) // TILE), int((PART[3] - Z0) // TILE) + 1); changed = 0; lost = []
    for sx, sz in sorted({(x // 2, z // 2) for x in tx for z in tz}):
        s = Sheet(sx, sz); some = 0
        for x in (2 * sx, 2 * sx + 1):
            for z in (2 * sz, 2 * sz + 1):
                t = s.tile(x, z); was = some
                for i, h in enumerate(t.houses):
                    if len(h[6][0]) < 3: continue
                    mx, mz = middle(h[6][0]) / UNIT + (t.x0, t.z0)
                    if not (PART[0] < mx < PART[1] and PART[2] < mz < PART[3]): continue
                    top = find(mx, mz)
                    if top is None: lost.append((round(mx), round(mz))); continue
                    if round(top * 10) != h[2]: t.houses[i] = (*h[:2], round(top * 10), *h[3:]); some += 1
                if some > was: s.put(x, z, t)
        if some: save(s.name, s.bytes())
        changed += some
    print(f'{changed} houses of {len(rows)} changed' if changed else 'there already')
    if lost: print('not in the list, and left as they were:', lost)

if __name__ == '__main__': main()
