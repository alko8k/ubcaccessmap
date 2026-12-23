"""MakeHuman data readers: base mesh, targets, rig, and .mhclo fitting."""
import json, os
import numpy as np

ROOT = os.environ["MH"]

def read_obj(path):
    v, vt, faces, groups, g = [], [], [], [], ""
    for line in open(path, encoding="utf-8", errors="replace"):
        p = line.split()
        if not p: continue
        if p[0] == "v": v.append([float(x) for x in p[1:4]])
        elif p[0] == "vt": vt.append([float(x) for x in p[1:3]])
        elif p[0] == "g": g = p[1] if len(p) > 1 else ""
        elif p[0] == "f":
            c = [(q.split("/") + ["", ""])[:2] for q in p[1:]]
            faces.append([(int(a) - 1, int(b) - 1 if b else -1) for a, b in c]); groups.append(g)
    return np.array(v), np.array(vt) if vt else np.zeros((0, 2)), faces, groups

def target(name):
    out = {}
    for line in open(f"{ROOT}/targets/{name}.target"):
        p = line.split()
        if p and p[0][0] != "#": out[int(p[0])] = [float(x) for x in p[1:4]]
    return np.array(list(out)), np.array(list(out.values()))

def add(v, name, w=1.0):
    i, d = target(name)
    if len(i): v[i] += d * w

class Clo:
    """A garment, hair or accessory that follows the body through three reference vertices."""
    def __init__(self, path):
        self.dir = os.path.dirname(path); self.scale = {}; self.rows = []; self.hide = set(); self.obj = None
        mode = ""
        for line in open(path, encoding="utf-8", errors="replace"):
            p = line.split()
            if not p or p[0][0] == "#": continue
            if p[0] in ("verts",): mode = "v"; continue
            if p[0] == "delete_verts": mode = "d"; continue
            if p[0] == "obj_file": self.obj = line.split(None, 1)[1].strip(); continue
            if p[0] in ("x_scale", "y_scale", "z_scale"): self.scale["xyz".index(p[0][0])] = (int(p[1]), int(p[2]), float(p[3])); continue
            if p[0][0].isalpha(): continue
            if mode == "d":
                t, i = line.replace("-", " - ").split(), 0
                while i < len(t):
                    if i + 2 < len(t) and t[i + 1] == "-": self.hide.update(range(int(t[i]), int(t[i + 2]) + 1)); i += 3
                    else: self.hide.add(int(t[i])); i += 1
            elif mode == "v": self.rows.append([float(x) for x in p])
        self.ref = np.array([[int(r[0])] * 3 if len(r) == 1 else [int(x) for x in r[:3]] for r in self.rows])
        self.w = np.array([[1, 0, 0] if len(r) == 1 else r[3:6] for r in self.rows], float)
        self.off = np.array([[0, 0, 0] if len(r) < 9 else r[6:9] for r in self.rows], float)
        self.v0, self.vt, self.faces, self.groups = read_obj(os.path.join(self.dir, self.obj))
        assert len(self.v0) == len(self.ref), (path, len(self.v0), len(self.ref))
    def fit(self, body):
        s = np.ones(3)
        for a, (i, j, d) in self.scale.items(): s[a] = abs(body[i][a] - body[j][a]) / d
        return (body[self.ref] * self.w[:, :, None]).sum(1) + self.off * s
    def weights(self, W):
        x = (W[self.ref] * np.clip(self.w, 0, None)[:, :, None]).sum(1)
        return x / np.maximum(x.sum(1, keepdims=True), 1e-9)

KEEP = ["root", "spine05", "spine03", "spine01", "neck01", "head"]
SIDE = ["clavicle", "upperarm01", "upperarm02", "lowerarm01", "lowerarm02", "wrist"] + [f"finger{f}-{k}" for f in range(1, 6) for k in (1, 2, 3)] + ["upperleg01", "upperleg02", "lowerleg01", "foot", "toe2-1", "eye", "orbicularis03"]
BONES = KEEP + [f"{b}.{s}" for s in "LR" for b in SIDE]

def rig():
    sk = json.load(open(f"{ROOT}/rigs/default.mhskel")); parent = {b: x["parent"] for b, x in sk["bones"].items()}
    def owner(b):
        if b.startswith("toe"): return "toe2-1" + b[-2:]
        while b not in BONES: b = parent[b]
        return b
    raw = json.load(open(f"{ROOT}/rigs/default_weights.mhw"))["weights"]
    W = np.zeros((19158, len(BONES)))
    for b, rows in raw.items():
        a = np.array(rows)
        if len(a): np.add.at(W[:, BONES.index(owner(b))], a[:, 0].astype(int), a[:, 1])
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    par = [-1 if b == "root" else BONES.index(owner(parent[b])) for b in BONES]
    return sk, W, par

def joints(sk, v):
    return np.array([v[sk["joints"][sk["bones"][b]["head"]]].mean(0) for b in BONES]), np.array([v[sk["joints"][sk["bones"][b]["tail"]]].mean(0) for b in BONES])

def body(g, muscle="averagemuscle", weight="averageweight", race=(1/3, 1/3, 1/3), height=0.0, extra=()):
    v = read_obj(f"{ROOT}/3dobjs/base.obj")[0]
    for r, w in zip(("caucasian", "asian", "african"), race):
        if w: add(v, f"macrodetails/{r}-{g}-young", w)
    add(v, f"macrodetails/universal-{g}-young-{muscle}-{weight}")
    if height: add(v, f"macrodetails/height/{g}-young-{muscle}-{weight}-{'max' if height > 0 else 'min'}height", abs(height))
    for name, w in extra: add(v, name, w)
    return v
