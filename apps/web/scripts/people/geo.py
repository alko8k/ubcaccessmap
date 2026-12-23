"""Mesh helpers: wedges, normals, slicing, coverage, push-out, grids, and a small GLB writer."""
import json, struct
import numpy as np
import trimesh
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d

class Mesh:
    """p: position per wedge, vid: which wedges share a vertex, W: weights per bone, F: triangles."""
    def __init__(s, p, uv, W, F, vid=None, color=None):
        s.p, s.uv, s.W, s.F = np.asarray(p, float), np.asarray(uv, float), np.asarray(W, float), np.asarray(F, int)
        s.vid = np.arange(len(s.p)) if vid is None else np.asarray(vid)
        s.color = color; s.hide = np.zeros(len(s.p), int); s.extra = {}; s.n = None
    def take(s, F):
        """Keeps these triangles and drops wedges nothing uses."""
        used = np.unique(F); new = np.full(len(s.p), -1); new[used] = np.arange(len(used))
        m = Mesh(s.p[used], s.uv[used], s.W[used], new[F], s.vid[used], None if s.color is None else s.color[used])
        m.hide = s.hide[used]; m.extra = {k: v[used] for k, v in s.extra.items()}; m.n = None if s.n is None else s.n[used]
        return m
    def solid(s):
        u, inv = np.unique(s.vid, return_inverse=True); p = np.zeros((len(u), 3)); p[inv] = s.p
        return p, inv[s.F], inv
    def normals(s):
        p, F, inv = s.solid(); f = np.cross(p[F[:, 1]] - p[F[:, 0]], p[F[:, 2]] - p[F[:, 0]]); n = np.zeros_like(p)
        for k in range(3): np.add.at(n, F[:, k], f)
        return (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12))[inv]
    def tri(s):
        p, F, _ = s.solid(); return trimesh.Trimesh(p, F, process=False)

def wedges(v, vt, faces, W):
    key, p, uv, w, vid, F = {}, [], [], [], [], []
    for f in faces:
        idx = []
        for c in f:
            if c not in key:
                key[c] = len(p); p.append(v[c[0]]); uv.append(vt[c[1]] if len(vt) else (0, 0)); w.append(W[c[0]]); vid.append(c[0])
            idx.append(key[c])
        for k in range(1, len(idx) - 1): F.append((idx[0], idx[k], idx[k + 1]))
    return Mesh(p, uv, w, F, vid)

def join(ms):
    p, uv, W, F, vid, col, o, vo = [], [], [], [], [], [], 0, 0
    for m in ms:
        p.append(m.p); uv.append(m.uv); W.append(m.W); F.append(m.F + o); vid.append(m.vid + vo)
        col.append(m.color if m.color is not None else np.ones(len(m.p))); o += len(m.p); vo += m.vid.max() + 1
    return Mesh(np.vstack(p), np.vstack(uv), np.vstack(W), np.vstack(F), np.concatenate(vid), np.concatenate(col))

def clip(m, f):
    """Cuts the mesh where f crosses zero and keeps the positive side."""
    f = np.where(np.abs(f) < 1e-6, 1e-6, f); p, uv, W, vid = list(m.p), list(m.uv), list(m.W), list(m.vid)
    col = None if m.color is None else list(m.color); new, vids, out = {}, {}, []; top = int(m.vid.max()) + 1
    def cut(a, b):
        k = (min(a, b), max(a, b))
        if k not in new:
            t = f[a] / (f[a] - f[b]); new[k] = len(p)
            p.append(m.p[a] + (m.p[b] - m.p[a]) * t); uv.append(m.uv[a] + (m.uv[b] - m.uv[a]) * t); W.append(m.W[a] + (m.W[b] - m.W[a]) * t)
            if col is not None: col.append(m.color[a] + (m.color[b] - m.color[a]) * t)
            e = tuple(sorted((int(m.vid[a]), int(m.vid[b])))); vid.append(vids.setdefault(e, top + len(vids)))
        return new[k]
    for t in m.F:
        poly = []
        for a, b in zip(t, np.roll(t, -1)):
            if f[a] > 0: poly.append(a)
            if (f[a] > 0) != (f[b] > 0): poly.append(cut(a, b))
        for k in range(1, len(poly) - 1): out.append((poly[0], poly[k], poly[k + 1]))
    r = Mesh(p, uv, W, out, vid, None if col is None else np.array(col)); return r.take(r.F)

def rounder(m, k=.7):
    """Splits each triangle in four and rounds the new corners towards the smooth surface."""
    n = m.normals(); p, uv, W, vid = list(m.p), list(m.uv), list(m.W), list(m.vid); new, vids, F, top = {}, {}, [], int(m.vid.max()) + 1
    def mid(a, b):
        e = (min(a, b), max(a, b))
        if e not in new:
            c = (m.p[a] + m.p[b]) / 2; r = (2 * c - n[a] * ((c - m.p[a]) @ n[a]) - n[b] * ((c - m.p[b]) @ n[b])) / 2
            new[e] = len(p); p.append(c + (r - c) * k); uv.append((m.uv[a] + m.uv[b]) / 2); W.append((m.W[a] + m.W[b]) / 2); vid.append(vids.setdefault(tuple(sorted((int(m.vid[a]), int(m.vid[b])))), top + len(vids)))
        return new[e]
    for a, b, c in m.F: x, y, z = mid(a, b), mid(b, c), mid(c, a); F += [(a, x, z), (x, b, y), (z, y, c), (x, y, z)]
    return Mesh(p, uv, W, F, vid)

def rim(m, depth, where=None):
    """Turns open edges inwards so cloth has a visible thickness."""
    p, F, inv = m.solid(); n = np.zeros_like(p); n[inv] = m.normals()
    edges = {}
    for t in m.F:
        for a, b in zip(t, np.roll(t, -1)): edges.setdefault(tuple(sorted((inv[a], inv[b]))), []).append((a, b))
    P, U, W, V, C, G = list(m.p), list(m.uv), list(m.W), list(m.vid), None if m.color is None else list(m.color), list(map(tuple, m.F))
    new, top = {}, int(m.vid.max()) + 1
    def inner(a):
        if a not in new:
            new[a] = len(P); P.append(m.p[a] - n[inv[a]] * depth); U.append(m.uv[a]); W.append(m.W[a]); V.append(top + inv[a])
            if C is not None: C.append(m.color[a] * .6)
        return new[a]
    for e in edges.values():
        if len(e) == 1 and (where is None or (where[e[0][0]] and where[e[0][1]])):
            a, b = e[0]; G += [(b, a, inner(a)), (b, inner(a), inner(b))]
    r = Mesh(P, U, W, G, V, None if C is None else np.array(C)); return r

def ring(m):
    p, F, inv = m.solid(); return p, inv, np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0)

def covered(m, over, reach, erode=2):
    """Which wedges sit under another mesh, less a margin so no gap shows at its edge."""
    p, inv, E = ring(m); n = np.zeros_like(p); n[inv] = m.normals(); hit = np.zeros(len(p), bool)
    loc, ray, _ = over.ray.intersects_location(p - n * .12, n, multiple_hits=False)
    hit[ray[np.linalg.norm(loc - (p[ray] - n[ray] * .12), axis=1) < reach + .12]] = True
    for _ in range(erode):
        bad = ~hit; b = bad.copy(); np.logical_or.at(b, E[:, 0], bad[E[:, 1]]); np.logical_or.at(b, E[:, 1], bad[E[:, 0]]); hit = ~b
    return hit[inv]

def push(m, under, gap, rounds=3, even=0):
    """Moves cloth out until it clears the surface beneath it."""
    pu, Fu, inv = under.solid(); nu = np.zeros_like(pu); nu[inv] = under.normals()
    c = pu[Fu].mean(1); fn = np.cross(pu[Fu[:, 1]] - pu[Fu[:, 0]], pu[Fu[:, 2]] - pu[Fu[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    pts, nrm = np.vstack([pu, c]), np.vstack([nu, fn]); tree = cKDTree(pts)
    p, mi, E = ring(m); start = p
    for _ in range(rounds):
        d, i = tree.query(p, k=4); dep = ((p[:, None] - pts[i]) * nrm[i]).sum(2); need = np.where((d < .5) & (dep > -.6), gap - dep, 0).max(1).clip(0)
        mv = nrm[i[:, 0]] * need[:, None]
        for _ in range(2):
            s, k = mv.copy(), np.ones(len(p)); np.add.at(s, E[:, 0], mv[E[:, 1]]); np.add.at(s, E[:, 1], mv[E[:, 0]]); np.add.at(k, E[:, 0], 1); np.add.at(k, E[:, 1], 1)
            a = s / k[:, None]; mv = np.where((np.linalg.norm(a, axis=1) > np.linalg.norm(mv, axis=1))[:, None], a, mv)
        p = p + mv
    mv = p - start
    for _ in range(even):
        s, k = mv.copy(), np.ones(len(p)); np.add.at(s, E[:, 0], mv[E[:, 1]]); np.add.at(s, E[:, 1], mv[E[:, 0]]); np.add.at(k, E[:, 0], 1); np.add.at(k, E[:, 1], 1); mv = s / k[:, None]
    p = start + mv
    m.p = p[mi]

def grid(P, wrap=True, flip=False):
    """Triangles over a rows x columns sheet of points; wrap closes the columns with a UV seam."""
    R, C = P.shape[:2]
    if wrap: P = np.concatenate([P, P[:, :1]], 1)
    c = P.shape[1]; r, k = np.meshgrid(np.arange(R - 1), np.arange(c - 1), indexing="ij"); a = (r * c + k).ravel()
    F = np.vstack([np.c_[a, a + c, a + 1], np.c_[a + 1, a + c, a + c + 1]])
    if flip: F = F[:, ::-1]
    uv = np.stack(np.meshgrid(np.linspace(0, 1, R), np.linspace(0, 1, c), indexing="ij"), -1)[..., ::-1].reshape(-1, 2)
    vid = np.arange(R * c).reshape(R, c)
    if wrap: vid[:, -1] = vid[:, 0]
    for row in (0, R - 1):
        if np.ptp(P[row], axis=0).max() < 1e-3: vid[row] = vid[row, 0]
    vid = vid.ravel(); a, b, c = vid[F].T; return P.reshape(-1, 3), uv, F[(a != b) & (b != c) & (a != c)], vid

def occlusion(m, scene, reach=.8, rays=48, floor=.35):
    rng = np.random.default_rng(1); d = rng.normal(size=(rays, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True)
    n = m.normals(); D = np.where((n @ d.T)[..., None] < 0, -d[None], d[None]); O = np.repeat(m.p + n * .03, rays, 0)
    loc, ray, _ = scene.ray.intersects_location(O, D.reshape(-1, 3), multiple_hits=False); hit = np.zeros(len(O)); hit[ray] = np.linalg.norm(loc - O[ray], axis=1) < reach
    a = 1 - (hit.reshape(-1, rays) * np.abs((n[:, None] * D).sum(2)) * 2).mean(1); return floor + (1 - floor) * a.clip(0, 1) ** 1.2

BOX = np.array([0, 9, 0.]), 11.
def write_glb(path, meshes, scale):
    """meshes: {name: Mesh}. Positions are 16 bit (KHR_mesh_quantization) in one
    box for every file, so that edges shared by two meshes stay closed."""
    buf, views, acc, nodes, gm = bytearray(), [], [], [], []
    def put(a, comp, kind, target=34962, norm=False, box=False):
        while len(buf) % 4: buf.append(0)
        views.append({"buffer": 0, "byteOffset": len(buf), "byteLength": a.nbytes, "target": target}); buf.extend(a.tobytes())
        x = {"bufferView": len(views) - 1, "componentType": comp, "count": len(a) if target == 34962 else a.size, "type": kind}
        if norm: x["normalized"] = True
        if box: x["min"], x["max"] = a[:, :3].min(0).tolist(), a[:, :3].max(0).tolist()
        if a.ndim == 2 and target == 34962 and kind == "VEC3": views[-1]["byteStride"] = a.shape[1] * a.itemsize
        acc.append(x); return len(acc) - 1
    for name, m in meshes.items():
        mid, half = BOX
        q = lambda x: np.c_[np.round((x - mid) / half * 32767), np.zeros(len(x))].astype("<i2")
        n = m.n if m.n is not None else m.normals()
        w4 = np.argsort(-m.W, 1)[:, :4]; w = np.take_along_axis(m.W, w4, 1); w = np.round(w / w.sum(1, keepdims=True) * 255); w[:, 0] += 255 - w.sum(1); w4 = np.where(w > 0, w4, 0)
        at = {"POSITION": put(q(m.p), 5122, "VEC3", norm=True, box=True), "NORMAL": put(np.c_[np.round(n * 127), np.zeros(len(n))].astype("i1"), 5120, "VEC3", norm=True),
              "TEXCOORD_0": put(np.round(np.c_[m.uv[:, 0], 1 - m.uv[:, 1]].clip(0, 1) * 65535).astype("<u2"), 5123, "VEC2", norm=True),
              "JOINTS_0": put(w4.astype("u1"), 5121, "VEC4"), "WEIGHTS_0": put(w.astype("u1"), 5121, "VEC4", norm=True)}
        if m.hide.any(): at["_HIDE"] = put(np.c_[m.hide, m.hide * 0].astype("<u2"), 5123, "VEC2")
        if m.color is not None: at["COLOR_0"] = put(np.repeat(np.round(m.color.clip(0, 1) * 255)[:, None], 4, 1).astype("u1"), 5121, "VEC4", norm=True)
        for k, x in m.extra.items(): at[k] = put(q(x), 5122, "VEC3", norm=True)
        assert len(m.p) < 65536
        gm.append({"name": name, "primitives": [{"attributes": at, "indices": put(m.F.astype("<u2").ravel(), 5123, "SCALAR", 34963), "material": 0}]})
        nodes.append({"name": name, "mesh": len(gm) - 1, "translation": (mid * scale).tolist(), "scale": [half * scale] * 3})
    while len(buf) % 4: buf.append(0)
    doc = {"asset": {"version": "2.0", "generator": "build-people.py"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"], "scene": 0,
           "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": gm, "materials": [{"name": "placeholder"}], "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": len(buf)}]}
    j = json.dumps(doc, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(buf)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(buf), 0x4E4942) + bytes(buf))
