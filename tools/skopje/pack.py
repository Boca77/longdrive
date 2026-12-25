"""Writes numbers small: whole ones, most of them as the difference to the one before."""
import gzip
import numpy as np

class Writer:
    def __init__(self): self.b = bytearray()
    def u8(self, v): self.b.append(int(v) & 255)
    def vu(self, v):
        v = int(v)
        while v > 127: self.b.append(v & 127 | 128); v >>= 7
        self.b.append(v)
    def vs(self, v): v = int(v); self.vu(v << 1 if v >= 0 else (-v << 1) - 1)
    def raw(self, a): self.b += np.asarray(a).tobytes()
    def text(self, s): e = s.encode(); self.vu(len(e)); self.b += e
    def line(self, p, at=(0, 0)):
        """Points in whole numbers, each by its way from the last."""
        self.vu(len(p)); x, z = at
        for a, c in p.tolist(): self.vs(a - x); self.vs(c - z); x, z = a, c
        return x, z
    def save(self, path):
        with open(path, 'wb') as f: f.write(gzip.compress(bytes(self.b), 9, mtime=0))
        return len(self.b)
