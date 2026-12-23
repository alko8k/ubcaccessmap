"""Builds the 3D campus character files in apps/web/public/campus-data/people.

Needs numpy, scipy, pillow, trimesh and embreex, and four folders named by environment variables:
  MH     makehuman/data from github.com/makehumancommunity/makehuman
  PACKS  unzipped CC0 asset packs, one folder each: makehuman_system_assets, hair01, shirts01,
         skirts01, glasses01 (static.makehumancommunity.org/assets/assetpacks.html)
  CMU    07_01.bvh and 09_01.bvh from the CMU motion capture database
  OUT    where to write
Lengths are in decimetres until the files are written. y is up and the person faces +z.
Pass --no-textures to rebuild only the meshes.
"""
import sys, os, json, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mh import *
from geo import *
from textures import textures
from motion import clip as stride, JOINTS
A = os.environ["PACKS"]
OUT = os.environ["OUT"]
BIT = {k: 1 << i for i, k in enumerate(("tee", "sweater", "jacket", "pants", "shorts", "skirt", "shoes", "hijab", "cap", "toque", "lap"))}
B = {b: i for i, b in enumerate(BONES)}
sk, W0, PARENT = rig()
base, vt, faces, groups = read_obj(f"{ROOT}/3dobjs/base.obj")
gid = {}
for f, g in zip(faces, groups): gid.setdefault(g, set()).update(a for a, _ in f)
clo = lambda s: Clo(glob.glob(f"{A}/*/*/{s}/*.mhclo")[0])
bone = lambda n, *names: np.eye(len(BONES))[B[names[0]]][None].repeat(n, 0)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

BUILDS = {
    "a": dict(g="male", height=.25, tall=1.79, extra=[]),
    "b": dict(g="female", height=.25, tall=1.68, extra=[("breast/female-young-averagemuscle-averageweight-averagecup-maxfirmness", .4)]),
}
FACES = {"1": (.42, .26, .32), "2": (.05, .9, .05), "3": (.03, .02, .95), "4": (.95, .02, .03)}

def island(f):
    u = np.mean([vt[b] for _, b in f], 0)
    return "head" if u[0] > .64 and .14 < u[1] < .84 else "mouth" if u[0] > .74 and u[1] <= .14 else "socket" if u[0] < .16 and .5 < u[1] < .68 else "skin"
body_faces = [f for f, g in zip(faces, groups) if g == "body"]
part = [island(f) for f in body_faces]

HEAD, SEAM = (np.array(sorted(x)) for x in (lambda h, k: (h, h & k))(*({a for f, p in zip(body_faces, part) if p == n for a, _ in f} for n in ("head", "skin"))))

# A relaxed, friendly look instead of the rest pose's stare.
MOOD = {"mouth-corner-puller": .3, "mouth-compression": .12, "eye-left-slit": .06, "eye-right-slit": .06, "eyebrows-left-inner-up": .15, "eyebrows-right-inner-up": .15}

def face_variant(v, g, race):
    """Swaps facial features only, so the scalp, ears and neck still fit hair and headwear."""
    d = np.zeros_like(v)
    for r, w in zip(("caucasian", "asian", "african"), race): add(d, f"macrodetails/{r}-{g}-young", w - 1 / 3)
    # The targets also move and scale the whole head. Take that out, going by the back of the skull.
    h = v[HEAD]; back = HEAD[h[:, 2] < v[list(gid["joint-l-eye"])][:, 2].mean() - .7]; mid = v[back].mean(0); q = v[back] - mid; grow = (q * d[back]).sum() / (q * q).sum()
    d -= d[back].mean(0) + (v - mid) * grow
    for s in "lr":
        i = list(gid[f"helper-{s}-eye"] | gid[f"joint-{s}-eye"]); d[i] = d[list(gid[f"helper-{s}-eye"])].mean(0)
    eye = v[list(gid["joint-l-eye"])].mean(0)
    m = smooth(eye[2] - 1.05, eye[2] - .35, v[:, 2]) * (1 - smooth(eye[1] + .45, eye[1] + .95, v[:, 1])) * smooth(.05, .55, cKDTree(v[SEAM]).query(v)[0])
    for s in "lr":
        for k in [k for k in gid if k.startswith(f"helper-{s}-eye")] + [f"joint-{s}-eye"]: m[list(gid[k])] = 1
    mood = np.zeros_like(v)
    for r, w in zip(("caucasian", "asian", "african"), race):
        for name, k in MOOD.items(): add(mood, f"expression/units/{r}/{name}", w * k)
    for s in "lr": add(mood, f"eyes/{s}-eye-height2-decr", .9)
    return v + d * m[:, None] + mood * smooth(.05, .4, cKDTree(v[SEAM]).query(v)[0])[:, None]

def split(m, keep_vid):
    """Pieces of a garment: the connected parts keep_vid accepts."""
    p, inv, E = ring(m); lab = np.arange(len(p))
    while True:
        n = lab.copy(); np.minimum.at(n, E[:, 0], lab[E[:, 1]]); np.minimum.at(n, E[:, 1], lab[E[:, 0]])
        if (n == lab).all(): break
        lab = n
    lab = lab[inv]; return [m.take(m.F[lab[m.F[:, 0]] == l]) for l in np.unique(lab)]

DARK, PINK = (.8895, .506), (.913, .487)

def crop(m, key, box=None):
    """Shrinks UVs to the used part of the atlas. The texture step crops the same box."""
    lo, hi = (np.array(box[:2]), np.array(box[2:])) if box else (m.uv.min(0) - .004, m.uv.max(0) + .004); CROPS[key] = [*lo.tolist(), *hi.tolist()]; m.uv = (m.uv - lo) / (hi - lo)
CROPS = {}

def exits(scene, o, d, far):
    """Farthest surface along each ray, within far."""
    r = np.zeros(len(d)); loc, ray, _ = scene.ray.intersects_location(o, d, multiple_hits=True); t = np.linalg.norm(loc - o[ray], axis=1); ok = t < far
    np.maximum.at(r, ray[ok], t[ok]); return r

def blur(r, sr, sc): return gaussian_filter1d(gaussian_filter1d(r, sc, axis=1, mode="wrap"), sr, axis=0, mode="nearest") if sr else gaussian_filter1d(r, sc, axis=1, mode="wrap")

def near_weights(p, body, k=6):
    d, i = cKDTree(body.p).query(p, k=k); w = 1 / (d + .05); W = (body.W[i] * w[..., None]).sum(1); return W / W.sum(1, keepdims=True)

def hat_shell(scalp, C, rim_el, off, rows=16, cols=56, puff=None):
    az = np.arange(cols) / cols * 2 * np.pi; t = np.linspace(0, 1, rows)[:, None]; el = np.pi / 2 - (np.pi / 2 - rim_el(az)[None]) * t
    d = np.stack([np.cos(el) * np.sin(az), np.sin(el), np.cos(el) * np.cos(az)], -1); r = exits(scalp, np.repeat(C[None], rows * cols, 0), d.reshape(-1, 3), 3).reshape(rows, cols)
    s = r.copy()
    for _ in range(4): s = np.maximum(blur(s, 1.6, 2.5), r)
    s = blur(s, 1, 1.5); s = np.maximum(s, r + .02) + off
    if puff is not None: s = s + puff(t, az)
    s[0] = s[1].mean(); return C + d * s[..., None], d, s

HAIR = [("short", "short01"), ("long", "long01"), ("bun", "ponytail01"), ("curly", "cortu_strawberry_cloud_hair")]

def build(b):
    o = BUILDS[b]; v = body(o["g"], height=o["height"], extra=o["extra"]); v[:, 1] -= v[list(gid["body"]), 1].min()
    scale = o["tall"] / (v[list(gid["body"]), 1].max() - .02); J, T = joints(sk, v)
    full = wedges(v, vt, body_faces, W0); n_full = full.normals(); full.n = n_full
    tri = np.concatenate([[p] * (len(f) - 2) for f, p in zip(body_faces, part)])
    skin, head = full.take(full.F[tri == "skin"]), full.take(full.F[tri == "head"])
    solid = full.take(full.F)
    out = {}

    # Clothes
    suit = clo("male_casualsuit06"); s = wedges(suit.fit(v), suit.vt, suit.faces, suit.weights(W0)); ps = split(s, None)
    pants = min(ps, key=lambda m: m.p[:, 1].min()); tee = max(ps, key=lambda m: m.p[:, 1].max())
    push(pants, solid, .07)
    knee, hip = J[B["lowerleg01.L"]], J[B["upperleg01.L"]]
    shorts = clip(pants, pants.p[:, 1] - (knee[1] + .55))
    k = smooth(hip[1] - .3, knee[1] + .4, shorts.p[:, 1]); side = np.sign(shorts.p[:, 0])
    ax = np.c_[side * np.interp(shorts.p[:, 1], [knee[1], hip[1]], [knee[0], hip[0]]), shorts.p[:, 1], np.interp(shorts.p[:, 1], [knee[1], hip[1]], [knee[2], hip[2]])]
    shorts.p = shorts.p + (shorts.p - ax) * (k * .13)[:, None]; crop(pants, "pants"); shorts.uv = (shorts.uv - np.array(CROPS["pants"][:2])) / (np.array(CROPS["pants"][2:]) - np.array(CROPS["pants"][:2]))
    shorts = rim(shorts, .08)
    c = clo("toigo_skirt_with_lace_ruffle"); skirt = wedges(c.fit(v), c.vt, c.faces, c.weights(W0)); push(skirt, solid, .1)
    pull = 1 - .1 * smooth(tee.p[:, 1].min() - .9, tee.p[:, 1].min(), skirt.p[:, 1]); skirt.p[:, 0] *= pull; mid = skirt.p[:, 2].mean(); skirt.p[:, 2] = mid + (skirt.p[:, 2] - mid) * pull; push(skirt, solid, .06)
    # Skirts hang from the hips: leg influence fades in downwards and spreads across both legs.
    legs = [i for n, i in B.items() if n.startswith(("upperleg", "lowerleg"))]
    x = smooth(-.5, .5, skirt.p[:, 0]); f = smooth(hip[1] + .75, hip[1] - .35, skirt.p[:, 1]) * .95; skirt.W = np.zeros_like(skirt.W); skirt.W[:, B["root"]] = 1 - f
    skirt.W[:, B["upperleg02.L"]] += f * x; skirt.W[:, B["upperleg02.R"]] += f * (1 - x)
    # Seated, cloth lies on the lap: the same skirt laid close around both thighs and reaching the knees.
    sy = np.where(skirt.p[:, 1] < hip[1], hip[1] + (skirt.p[:, 1] - hip[1]) * 1.3, skirt.p[:, 1]); lap = solid.p[(np.abs(solid.p[:, 0]) < 2.2) & (solid.W[:, legs + [B["root"]]].sum(1) > .5)]
    ly = np.arange(knee[1] - .3, hip[1] + 1.2, .15); near_ = [lap[np.argsort(np.abs(lap[:, 1] - y))[:60]] for y in ly]; at_ = lambda g: np.interp(sy, ly, gaussian_filter1d([g(q) for q in near_], 1.5, mode="nearest"))
    fz, bz, wx = at_(lambda q: q[:, 2].max()) + .22, at_(lambda q: q[:, 2].min()) - .1, at_(lambda q: np.abs(q[:, 0]).max()) + .22; mz = (fz + bz) / 2; a = np.arctan2(skirt.p[:, 0] / wx, (skirt.p[:, 2] - mz) / (fz - mz))
    sup = lambda x: np.sign(x) * np.abs(x) ** .5; k = smooth(hip[1] + .8, hip[1] + .1, skirt.p[:, 1])[:, None]
    skirt.extra["_SIT"] = skirt.p * (1 - k) + np.c_[wx * sup(np.sin(a)), sy, mz + (fz - mz) * sup(np.cos(a))] * k
    low = {"pants": pants, "shorts": shorts, "skirt": skirt}
    c = clo("male_casualsuit05"); s = wedges(c.fit(v), c.vt, c.faces, c.weights(W0)); ps = [m for m in split(s, None)]
    from PIL import Image
    tex = np.asarray(Image.open(glob.glob(f"{c.dir}/*diffuse.png")[0]).convert("RGB").resize((512, 512))).astype(float)
    def red(m): u = (m.uv * 511).astype(int); q = tex[511 - u[:, 1], u[:, 0]].mean(0); return q[0] / (q[1] + 1)
    ps = [m for m in ps if m.p[:, 1].min() > knee[1] + 1]
    inner = join([m for m in ps if red(m) > 1.2]); jacket = join([m for m in ps if red(m) <= 1.2]); jacket.color = inner.color = None
    c = clo("toigo_fisherman_sweater"); sweater = wedges(c.fit(v), c.vt, c.faces, c.weights(W0))
    for m, g in ((tee, .1), (sweater, .12), (inner, .06)):
        push(m, solid, g)
        for l in low.values(): push(m, l, .16 if l is skirt else .1, 2, 14)
    push(jacket, solid, .14)
    for l in (*low.values(), inner): push(jacket, l, .16 if l is skirt else .1, 2, 8)
    crop(tee, "tee"); crop(jacket, "jacket")
    c = clo("shoes05"); shoes = wedges(c.fit(v), c.vt, c.faces, c.weights(W0))
    feet = [i for n, i in B.items() if n.startswith(("foot", "toe", "lowerleg"))]; mask = np.zeros(len(BONES)); mask[feet] = 1; shoes.W *= mask; shoes.W /= shoes.W.sum(1, keepdims=True)
    tops = {"tee": tee, "sweater": sweater, "jacket": jacket}

    # Headwear
    brow = v[list(gid["joint-l-eye"])].mean(0); hp = head.p; C = np.array([0, brow[1] + .1, (hp[hp[:, 1] > brow[1]][:, 2].min() + hp[hp[:, 1] > brow[1]][:, 2].max()) / 2 - .05])
    ear = np.abs(hp[:, 0]) > np.abs(hp[(hp[:, 1] > brow[1] + .5)][:, 0]).max() * 1.02
    noear = head.take(head.F[~ear[head.F].any(1)]).tri(); scalp = head.tri()
    front = lambda az: (1 + np.cos(az)) / 2
    deg = np.pi / 180; brim_line = lambda az: -14 + 37 * smooth(-1, .55, np.cos(az)) - 5 * np.exp(-((np.abs(np.arctan2(np.sin(az), np.cos(az))) - 1.6) / .5) ** 2)
    lift = lambda t, az: .16 * np.exp(-((t - .55) / .3) ** 2) * front(az) ** 2 + .05 * (1 - t)
    P, d, r = hat_shell(noear, C, lambda az: deg * brim_line(az), .13, puff=lift)
    uv_ = grid(P); crown = rim(Mesh(uv_[0], uv_[1], bone(len(uv_[0]), "head"), uv_[2][:, ::-1], uv_[3]), .1)
    U, V_ = 25, 9; az = np.linspace(-1, 1, U) * 56 * deg; cols = P.shape[1]
    edge = np.array([[np.interp(a % (2 * np.pi), np.arange(cols + 1) / cols * 2 * np.pi, np.r_[P[-2, :, k], P[-2, 0, k]]) for k in range(3)] for a in az])
    u = np.linspace(-1, 1, U); w = np.linspace(0, 1, V_)[:, None]; L = .72 * (1 - np.abs(u) ** 2.2) ** .75
    fw = np.stack([edge[None, :, 0] * (1 + .03 * w), edge[None, :, 1] - w * .16 - (.1 * u ** 2) * w ** .7 - .05 * w * w, edge[None, :, 2] + L * w], -1)
    top, bot = fw.copy(), fw.copy(); top[..., 1] += .025; bot[..., 1] -= .025; sheet = np.concatenate([top, bot[::-1]], 0)
    g = grid(sheet, wrap=False); brim = Mesh(g[0], g[1] * [1, 0] + [0, .02], bone(len(g[0]), "head"), g[2][:, ::-1], g[3])
    ball = trimesh.creation.icosphere(2, .07); ball.apply_scale([1, .5, 1]); button = Mesh(ball.vertices + P[0, 0] + [0, .02, 0], np.zeros((len(ball.vertices), 2)) + .02, bone(len(ball.vertices), "head"), ball.faces)
    cap = join([crown, brim, button])
    P, d, r = hat_shell(noear, C, lambda az: deg * (brim_line(az) - 5), .13, rows=26, puff=lambda t, az: .1 * (1 - t) ** 2 + .1 * smooth(.78, .7, t) * 0)
    slouch = np.linspace(0, 1, 26)[:, None]; P[..., 2] -= .1 * (1 - slouch) ** 2; P[..., 1] += .12 * (1 - slouch) ** 1.5
    g = grid(P); dome = Mesh(g[0], g[1], bone(len(g[0]), "head"), g[2][:, ::-1], g[3])
    n = dome.normals().reshape(26, -1, 3)[:, :-1]; band = np.concatenate([P[-1:] - n[-1:] * .05, P[-1:] + n[-1:] * .09, P[-4:-1][::-1] + n[-4:-1][::-1] * .15, P[-8:-4][::-1] + n[-8:-4][::-1] * .15, P[-8:-7] + n[-8:-7] * .02], 0)
    g = grid(band); g[1][:, 1] = .62 + .38 * (1 - g[1][:, 1]); cuff = Mesh(g[0], g[1], bone(len(g[0]), "head"), g[2], g[3]); toque = join([dome, cuff])

    # Hijab: a draped shell seen from inside the head and neck, open around the face.
    arms = [i for nme, i in B.items() if nme.startswith(("upperarm02", "lowerarm", "wrist", "finger"))]
    cover = trimesh.util.concatenate([m.take(m.F[(m.W[:, arms].sum(1) < .5)[m.F].all(1)]).tri() for m in (full, *tops.values(), inner)])
    R, Q = 52, 76; t = np.linspace(0, 1, R)[:, None]; az = np.arange(Q) / Q * 2 * np.pi; fr = front(az)[None]
    neck = J[B["neck01"]] + [0, .35, .1]; mix = smooth(.42, .78, t); cen = C[None, None] * (1 - mix)[..., None] + neck[None, None] * mix[..., None]
    el = deg * (90 - t * (90 + 44 + 9 * np.cos(az)[None] - 27 * np.sin(az)[None] ** 2)); d = np.stack([np.cos(el) * np.sin(az), np.sin(el), np.cos(el) * np.cos(az)], -1); cen = np.broadcast_to(cen, d.shape)
    raw = exits(cover, cen.reshape(-1, 3), d.reshape(-1, 3), 3.2).reshape(R, Q); r = raw.copy()
    soft = blur(raw, 1.2, 1.2)
    for _ in range(18): r = np.maximum(soft, blur(r, 2.4, 2.4))
    r = blur(r, 1.8, 2) + .13; r = r + (blur(r, 4, 5) + .05 - r) * smooth(.72, .9, t)
    chin = hp[(np.abs(hp[:, 0]) < .1) & (hp[:, 2] > brow[2] - .4)][:, 1].min(); hi = brow[1] + .66; ym, hh = (hi + chin) / 2 - .02, (hi - chin) / 2 + .02
    fn = lambda p: (np.abs(p[..., 0] / .66) ** 2.5 + np.abs((p[..., 1] - ym) / hh) ** 2.5) ** (1 / 2.5) - 1 + 5 * smooth(C[2] + .15, C[2] - .35, p[..., 2])
    P = cen + d * soft[..., None]; e = blur(smooth(.05, .5, fn(P)), .8, .8); r = np.maximum(soft + .05, raw + .02) * (1 - e) + r * e; r = blur(r, .7, .7)
    fold = smooth(.5, .75, t); r += fold * (.045 * np.sin(6 * (t * 9 + .9 * np.cos(az))) + .03 * np.sin(5 * az + t * 14)) * smooth(1, .92, t)
    r = np.where((t > .45) & (t < .9), np.maximum(r, raw + .05), r); r[0] = r[1].mean(); P = cen + d * r[..., None]
    g = grid(P); hj = Mesh(g[0], g[1], np.zeros((len(g[0]), len(BONES))), g[2][:, ::-1], g[3])
    wn = near_weights(P.reshape(-1, 3), full, 10).reshape(R, Q, -1); fade = smooth(.45, .62, t)[..., None]; wn = np.eye(len(BONES))[B["head"]] * (1 - fade) + wn * fade
    wn = gaussian_filter1d(gaussian_filter1d(wn, 3, axis=0, mode="nearest"), 3, axis=1, mode="wrap"); hj.W = np.concatenate([wn, wn[:, :1]], 1).reshape(-1, len(BONES))
    hj = clip(hj, fn(hj.p)); hijab = rim(hj, .07)

    # Backpack, one per top so the straps follow it
    packs = {}
    for name, m in tops.items():
        bodyarms = full.W[:, arms].sum(1) < .35; torso = trimesh.util.concatenate([full.take(full.F[bodyarms[full.F].all(1)]).tri(), m.take(m.F[(m.W[:, arms].sum(1) < .35)[m.F].all(1)]).tri()])
        sh = J[B["upperarm01.L"]]; topy = sh[1] + .35; H, wd = 2.25, 1.42 if b == "a" else 1.32; mid = topy - H
        def box(c, h, e, res=(12, 24)):
            a, q = np.linspace(np.pi / 2, -np.pi / 2, res[0])[:, None], np.arange(res[1]) / res[1] * 2 * np.pi; sg = lambda x: np.sign(x) * np.abs(x) ** e
            P = np.stack([sg(np.cos(a)) * sg(np.sin(q)), np.broadcast_to(sg(np.sin(a)), (res[0], res[1])), sg(np.cos(a)) * sg(np.cos(q))], -1); return c + P * h
        def back(p):
            o_ = np.c_[np.clip(p[:, 0], -1.2, 1.2), p[:, 1], np.zeros(len(p))]; z = -exits(torso, o_, np.repeat([[0, 0, -1.]], len(p), 0), 3); return z
        ys = np.linspace(mid - H * .8, mid + H * .8, 9); zb = back(np.c_[ys * 0, ys, ys * 0]); zc = np.percentile(zb, 25)
        P = box(np.array([0, mid, zc - .55]), np.array([wd, H, .72]), .42); s_ = P.reshape(-1, 3); bz = back(s_); bz = np.where(bz > -.3, zc, bz)
        s_[:, 2] -= .18 * smooth(mid + H, mid - H * .5, s_[:, 1]) * (s_[:, 2] < zc - .55); s_[:, 2] = np.minimum(s_[:, 2], bz - .04)
        def solidify(P): g = grid(P); return Mesh(g[0], g[1], np.zeros((len(g[0]), len(BONES))), g[2][:, ::-1], g[3])
        main = solidify(s_.reshape(P.shape)); zf = main.p[:, 2].min()
        pocket = solidify(box(np.array([0, mid - H * .42, zf + .02]), np.array([wd * .8, H * .47, .3]), .4, (12, 24)))
        small = solidify(box(np.array([0, mid + H * .45, zf + .12]), np.array([wd * .66, H * .27, .16]), .4, (10, 24)))
        parts = [main, pocket, small]
        for q in parts: q.W[:, B["spine03"]] = .55; q.W[:, B["spine01"]] = .45
        def ribbon(c, nrm, width, th):
            tg = np.gradient(c, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); sd = np.cross(tg, nrm); sd /= np.linalg.norm(sd, axis=1, keepdims=True); n2 = np.cross(sd, tg)
            prof = np.array([[-1, 0], [-.85, 1], [.85, 1], [1, 0], [.85, -.4], [-.85, -.4]]); P = c[:, None] + sd[:, None] * (prof[:, :1] * width / 2)[None] + n2[:, None] * (prof[:, 1:] * th)[None]
            g = grid(P); m_ = Mesh(g[0], g[1], np.zeros((len(g[0]), len(BONES))), g[2], g[3]); return m_ if (m_.normals() * np.repeat(n2, 7, 0))[1::7].sum() > 0 else Mesh(g[0], g[1], m_.W, g[2][:, ::-1], g[3])
        def lay(o_, d_, lift):
            r = exits(torso, o_, d_, 3.2); r = np.where(r == 0, np.nan, r); i = np.arange(len(r)); ok = ~np.isnan(r); r = np.interp(i, i[ok], r[ok]); q = r.copy()
            for _ in range(6): q = np.maximum(r, gaussian_filter1d(q, 2, mode="nearest"))
            return o_ + d_ * (gaussian_filter1d(q, 1, mode="nearest") + lift)[:, None]
        strap = []
        for s in (1, -1):
            ph = np.linspace(172, -28, 44) * deg; x0 = s * np.interp(ph, [-28 * deg, 60 * deg, 172 * deg], [1.12, .92, .72]); o_ = np.c_[x0, np.full(44, sh[1] - .75), np.full(44, sh[2] - .1)]
            d_ = np.c_[ph * 0, np.sin(ph), np.cos(ph)]; c_ = lay(o_, d_, .07); strap.append(ribbon(c_, d_, .5, .055))
            e_ = c_[-1]; K = 30; a = np.linspace(0, 1, K); az_ = np.arctan2(e_[0], e_[2]) + (s * np.pi * .86 - np.arctan2(e_[0], e_[2])) * a; y_ = e_[1] + .1 + (mid - H * .72 - e_[1]) * a ** 1.3
            d2 = np.c_[np.sin(az_), a * 0, np.cos(az_)]; c2 = lay(np.c_[a * 0, y_, a * 0], d2, .05); strap.append(ribbon(c2, d2, .2, .025))
        for q in strap: q.W = near_weights(q.p, m, 8)
        hx = np.linspace(-1, 1, 14); hd = np.c_[hx * .3, mid + H - .06 + .26 * np.sqrt(1 - hx ** 2 * .98), np.full(14, zc - .3)]; h_ = ribbon(hd, np.c_[hx * .5, np.ones(14), hx * 0], .18, .04); h_.W[:, B["spine01"]] = 1
        k_ = join([*parts, h_]); k_.color = np.concatenate([np.ones(len(main.p)), np.full(len(pocket.p) + len(small.p), .93), np.full(len(h_.p), .5)]); st_ = join(strap); st_.color = np.full(len(st_.p), .9); packs[name] = {"pack": k_, "straps": st_}

    # What hides what
    worn = {**{k: [m] for k, m in tops.items()}, **{k: [m] for k, m in low.items()}, "shoes": [shoes], "hijab": [hijab], "cap": [cap], "toque": [toque]}; worn["jacket"].append(inner)
    scenes = {k: trimesh.util.concatenate([m.tri() for m in ms]) for k, ms in worn.items()}
    def hide(m, names, reach=.6, erode=2):
        for k in names: m.hide |= covered(m, scenes[k], reach, erode) * BIT[k]
    hide(skin, ("tee", "sweater", "jacket", "pants", "shorts", "shoes")); hide(skin, ("skirt",), 1.5, 3); hide(skin, ("hijab",), 1.2, 1); hide(head, ("hijab",), .7, 1)
    seated = Mesh(skirt.extra["_SIT"], skirt.uv, skirt.W, skirt.F, skirt.vid); skin.hide |= covered(skin, seated.tri(), 1.8, 2) * BIT["lap"]
    for m in low.values(): hide(m, ("tee", "sweater", "jacket"), .5, 2)
    hide(shoes, ("pants",), 1, 1)
    for m in (*tops.values(), inner): hide(m, ("hijab",), 1.8, 1)
    bits = lambda *k: sum(BIT[x] for x in k)
    gone = lambda m, any_of: np.all([[(m.hide & BIT[k]) > 0] for k in any_of], 0)[0]
    dead = gone(skin, ("tee", "sweater", "jacket")) | gone(skin, ("pants", "shorts", "skirt")) | gone(skin, ("shoes",)); skin = skin.take(skin.F[~dead[skin.F].all(1)])

    for q in packs.values(): hide(q["straps"], ("hijab",), 2.2, 0)
    crop(skin, "skin", (0, 0, .77, 1))

    # Hair: also stored flattened, for wearing under a hat
    tree = cKDTree(head.p); hn = head.normals()
    for style, src in HAIR:
        c = clo(src); h = wedges(c.fit(v), c.vt, c.faces, bone(len(v), "head") if style != "long" else W0)
        w = c.weights(W0) if style == "long" else bone(len(c.v0), "head"); h.W = w[h.vid]
        if style == "curly": h = rounder(h)
        if style == "bun":
            # The ponytail without its tail, and the tail's strands wound into a knot.
            h = join([m for m in split(h, None) if len(m.F) != 492 and m.p[:, 1].min() > brow[1] - 1.7]); hold = np.array([0, brow[1] + .42, C[2] - 1.22]); R_, Q_ = 20, 40
            a_ = np.linspace(.02, 1, R_)[:, None] * np.pi * .98; q_ = np.arange(Q_) / Q_ * 2 * np.pi; tw = q_ + a_ * .9; bump = 1 + .05 * np.sin(5 * tw) + .02 * np.sin(13 * tw)
            K = np.stack([np.sin(a_) * np.cos(q_) * .47 * bump, np.sin(a_) * np.sin(q_) * .47 * bump, -np.cos(a_) * -1 * .36 * np.ones_like(q_)], -1); K[..., 2] *= -1; ax = np.array([0, .45, -1.]); ax /= np.linalg.norm(ax); ex = np.array([1., 0, 0]); ey = np.cross(ax, ex)
            K = hold + K[..., :1] * ex + K[..., 1:2] * ey - K[..., 2:] * -ax * -1; g = grid(K); knot = Mesh(g[0], np.c_[.17 + .1 * np.sin(g[1][:, 0] * 2 * np.pi), .62 + .16 * g[1][:, 1]], bone(len(g[0]), "head"), g[2], g[3])
            if (knot.normals() * (knot.p - hold)).sum() < 0: knot.F = knot.F[:, ::-1]
            h = join([h, knot]); h.color = None
        if style == "long":
            y = smooth(neck[1] + .3, neck[1] - .9, h.p[:, 1])[:, None]; h.W = bone(len(h.p), "head") * (1 - y * .75) + bone(len(h.p), "spine01") * y * .75; push(h, solid, .06, 1)
        for hat, drop in (("cap", 0), ("toque", 5)):
            q = h.p - C; a = np.arctan2(q[:, 0], q[:, 2]); e = np.arctan2(q[:, 1], np.hypot(q[:, 0], q[:, 2])); line = deg * (brim_line(a) - drop)
            k = smooth(line - .4, line, e)
            _, i = tree.query(h.p, k=6); s_, sn = head.p[i].mean(1), hn[i].mean(1); sn /= np.linalg.norm(sn, axis=1, keepdims=True); d_ = ((h.p - s_) * sn).sum(1); flat = h.p - sn * (d_ - np.clip(d_, .01, .035))[:, None]
            h.extra["_" + hat.upper()] = h.p + (flat - h.p) * k[:, None]
            h.hide |= (e > line + .1) * BIT[hat]
        h.n = h.normals() if style != "long" else h.normals(); out[f"{b}-hair-{style}"] = {"hair": h}

    # Heads
    eyes_at = {}; HIDE = {(int(a), round(float(c), 4)): int(x) for a, c, x in zip(head.vid, head.uv[:, 0], head.hide)}
    for f, race in FACES.items():
        v2 = face_variant(v, o["g"], race); m2 = wedges(v2, vt, body_faces, W0); m2.n = m2.normals(); m2.n[:] = m2.n; keep = np.isin(tri, ("head", "mouth", "socket")); near = m2.p[:, 2] > v2[list(gid["joint-l-eye"])][:, 2].mean() - .1
        for q, spot in (("mouth", DARK), ("socket", PINK)): i = np.unique(m2.F[tri == q]); m2.uv[i] = spot
        h2 = m2.take(m2.F[keep & (near[m2.F].any(1) | (tri == "head"))]); h2.hide = np.zeros(len(h2.p), int); h2.hide[:] = [HIDE.get((int(a), round(float(c), 4)), 0) for a, c in zip(h2.vid, h2.uv[:, 0])]
        hold = np.linalg.norm(v2 - v, axis=1)[h2.vid] < 1e-6; base_n = np.zeros_like(v); base_n[full.vid] = full.n; h2.n[hold] = base_n[h2.vid[hold]]
        crop(h2, "head", (.636, .145, .998, .83)); ms = {"head": h2}
        for name, src in (("eyes", "high-poly"), ("lashes", "eyelashes02"), ("brows", "eyebrow009" if o["g"] == "male" else "eyebrow001"), ("glasses", "spamrakuen_tbm_glasses_frames_01")):
            c = clo(src); w = c.weights(W0); w = w if name in ("eyes", "lashes") else bone(len(w), "head"); ms[name] = wedges(c.fit(v2), c.vt, c.faces, w)
        q = ms["eyes"]; q = ms["eyes"] = q.take(q.F[~((q.uv[:, 0] > .87) & (q.uv[:, 1] < .13))[q.F].all(1)]); L = q.p[:, 0] > 0; q.W[:] = 0; q.W[L, B["eye.L"]] = 1; q.W[~L, B["eye.R"]] = 1
        t = q.p[:, 1] - np.where(L, q.p[L, 1].mean(), q.p[~L, 1].mean()); q.color = 1 - .5 * smooth(.02, .1, t)
        push(ms["brows"], h2, .012, 2)
        eyes_at[f] = [(q.p[k].min(0) + q.p[k].max(0)) / 2 * scale for k in (L, ~L)]
        out[f"{b}-head-{f}"] = ms
    for m in (skirt, cap, toque, hijab): m.color = (m.color if m.color is not None else 1) * occlusion(m, m.tri(), .5)
    for m in [m for q in packs.values() for m in q.values()]: m.color = m.color * occlusion(m, m.tri(), .5)
    inner.color = occlusion(inner, trimesh.util.concatenate([inner.tri(), jacket.tri()]), .8); shoes.color = occlusion(shoes, shoes.tri(), .4)
    out[f"{b}-body"] = {"skin": skin, "shoes": shoes}
    out |= {f"{b}-tee": {"top": tee}, f"{b}-sweater": {"top": sweater}, f"{b}-jacket": {"top": jacket, "inner": inner}, f"{b}-pants": {"bottoms": pants}, f"{b}-shorts": {"bottoms": shorts}, f"{b}-skirt": {"bottoms": skirt},
            f"{b}-cap": {"headwear": cap}, f"{b}-toque": {"headwear": toque}, f"{b}-hijab": {"headwear": hijab}}
    out |= {f"{b}-pack-{k}": m for k, m in packs.items()}
    rig_ = {"bones": [[n, PARENT[i], *(J[i] * scale).round(5).tolist()] for n, i in B.items()], "tails": {n: (T[i] * scale).round(4).tolist() for n, i in B.items() if n.startswith(("wrist", "toe", "head", "finger")) and not n[7:].startswith(("-1", "-2"))},
            "eyes": {f: [e.round(5).tolist() for e in x] for f, x in eyes_at.items()}, "joints": JOINTS, "clips": {"walk": stride("07_01", J * scale, B, 110, 160), "run": stride("09_01", J * scale, B, 70, 100)}, "height": o["tall"], "floor": round(float(shoes.p[:, 1].min() * scale), 4), "C": (C * scale).round(4).tolist()}
    return out, scale, rig_

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True); total = {}
    for b in BUILDS:
        out, scale, r = build(b); json.dump(r, open(f"{OUT}/{b}-rig.json", "w"), separators=(",", ":"))
        for name, ms in out.items():
            write_glb(f"{OUT}/{name}.glb", ms, scale); print(name, os.path.getsize(f"{OUT}/{name}.glb") // 1024, "KB", {k: len(m.F) for k, m in ms.items()})
    if "--no-textures" not in sys.argv: textures(CROPS)
