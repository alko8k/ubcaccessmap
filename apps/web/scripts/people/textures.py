"""Skin tones, recolourable cloth and hair maps, and small tiling fabric normals."""
import glob, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
A = os.environ["PACKS"]
OUT = os.environ["OUT"]
TONES = ["#ffe0c7", "#f1c19b", "#d99a6c", "#b87645", "#8a5230", "#573220"]
DARK = [0, 0, .12, .38, .78, 1]

def load(p, size=None, mode="RGB"):
    i = Image.open(glob.glob(f"{A}/*/*/{p}")[0]).convert(mode); return np.asarray(i.resize(size, Image.LANCZOS) if size else i).astype(np.float32)
def save(a, name, size=None, q=80):
    i = Image.fromarray(a.clip(0, 255).round().astype("uint8")); i = i.resize(size, Image.LANCZOS) if size else i; i.save(f"{OUT}/{name}.webp", quality=q, method=6, alpha_quality=min(q, 80))
def box(a, b):
    h, w = a.shape[:2]; return a[round((1 - b[3]) * h):round((1 - b[1]) * h), round(b[0] * w):round(b[2] * w)]
def bleed(a, mask, s=24):
    """Fills outside the mask from its edge, so mipmaps and compression stay clean."""
    m = mask.astype(np.float32); out = a.copy(); fill = np.zeros_like(a); done = np.zeros_like(m)
    for k in (s / 8, s, s * 6):
        w = gaussian_filter(m, k); f = np.stack([gaussian_filter(a[..., c] * m, k) for c in range(a.shape[2])], -1) / np.maximum(w, 1e-6)[..., None]
        use = (w > .02) & (done == 0); fill[use] = f[use]; done[use] = 1
    fill[done == 0] = (a * m[..., None]).sum((0, 1)) / m.sum(); return np.where(mask[..., None], out, fill)
lum = lambda a: a[..., :3] @ np.array([.3, .59, .11], np.float32)

def raster(uvmask, size):
    from PIL import ImageDraw
    im = Image.new("1", (size, size)); d = ImageDraw.Draw(im)
    for p in uvmask: d.polygon([(u * size, (1 - v) * size) for u, v in p], fill=1)
    return np.asarray(im)

def textures(crops):
    from mh import read_obj, ROOT
    _, vt, faces, groups = read_obj(f"{ROOT}/3dobjs/base.obj"); isl = raster([[vt[b] for _, b in f] for f, g in zip(faces, groups) if g == "body"], 2048)
    yy = np.arange(2048)[:, None] / 2048; xx = np.arange(2048)[None] / 2048
    plain = np.clip(np.minimum((yy - .17) / .03, (.68 - yy) / .03), 0, 1) * np.clip((.66 - xx) / .02, 0, 1)
    for b, light, dark in (("a", "young_caucasian_male2", "young_african_male"), ("b", "young_caucasian_female2", "young_african_female")):
        L, D = (bleed(load(f"{s}/*.png"), isl) for s in (light, dark))
        out = []
        for s in (L, D):
            tiny = s[::8, ::8]; m = isl[::8, ::8] & (np.arange(256)[None] < 168); w = gaussian_filter(m.astype(np.float32), 14)
            soft = np.stack([gaussian_filter(tiny[..., c] * m, 14) for c in range(3)], -1) / np.maximum(w, 1e-3)[..., None]; soft = np.stack([zoom(soft[..., c], 8, order=1) for c in range(3)], -1)
            # Limbs are darker than the face in the source photos. Even that out, and keep the detail.
            limb = (np.arange(2048)[None] < 1310) & isl; w = gaussian_filter(limb.astype(np.float32), 90); low = np.stack([gaussian_filter(s[..., c] * limb, 90) for c in range(3)], -1) / np.maximum(w, 1e-3)[..., None]
            chest = np.median(s[250:380, 700:850].reshape(-1, 3), 0); s = np.where((limb & (yy > .1))[..., None], s * (chest / np.maximum(low, 8)) ** .8, s)
            out.append(s * (1 - plain[..., None]) + soft * plain[..., None])
        for i, (tone, t) in enumerate(zip(TONES, DARK)):
            s = np.exp(np.log(out[0] + 4) * (1 - t) + np.log(out[1] + 4) * t) - 4
            want = np.array([int(tone[k:k + 2], 16) for k in (1, 3, 5)], np.float32) * (.82 + .03 * i) * ([1, .95, .88] if i < 2 else 1); cheek = np.median(s[960:1160, 1720:1770].reshape(-1, 3), 0); chest = np.median(s[500:900, 600:950].reshape(-1, 3), 0)
            g = (want / (cheek * .7 + chest * .3)) ** .9
            for name in ("head", "skin"):
                a = s * g
                a = np.where(a > 225, 225 + (a - 225) * .4, a); c = box(a, crops[name]); save(c, f"{b}-{name}-{i}", (736, 1392) if name == "head" else (788, 1024), 84 if name == "head" else 78)
    # Cloth maps multiply the chosen colour; white means unchanged.
    def cloth(key, diffuse, normal, ao, size, detail=0., floor=.55, b=None):
        b = b or crops[key]; a = lum(load(ao, (2048, 2048))) / 255 if ao else np.ones((2048, 2048), np.float32); a = floor + (1 - floor) * a
        if detail:
            d = lum(load(diffuse, (2048, 2048))); d = d / gaussian_filter(d, 160).clip(20); a = a * d.clip(.3, 1.6) ** detail
        a = a / np.percentile(box(a, b), 80) * .97; save(np.repeat(box(a, b)[..., None] * 255, 3, 2), key, size, 80)
        save(box(load(normal, (2048, 2048)), b), key + "-n", size, 86)
    cloth("tee", None, "male_casualsuit06/*normal.png", "male_casualsuit06/*ao.png", (1024, 512))
    cloth("jacket", None, "male_casualsuit05/*normal.png", "male_casualsuit05/*ao.png", (1024, 1024), floor=.6)
    cloth("pants", "male_casualsuit06/*diffuse.png", "male_casualsuit06/*normal.png", "male_casualsuit06/*ao.png", (768, 576), .75, .75)
    k = lum(load("toigo_fisherman_sweater/shirt-knit.png", (1024, 1024))); save(np.repeat((k / np.percentile(k, 75) * 240)[..., None], 3, 2), "sweater", (768, 768), 62)
    save(load("toigo_fisherman_sweater/shirt-knit-NORM.png", (1024, 1024)), "sweater-n", (768, 768), 76)
    s = load("shoes05/*diffuse.png"); g = lum(s); green = (s[..., 1] > s[..., 0] * 1.12)[..., None]; s = np.where(green, np.repeat(g[..., None], 3, 2) * .8 + 40, s); save(s * 1.15, "shoes", (640, 640), 74)
    for style, p in (("short", "short01/*diffuse.png"), ("long", "long01/*diffuse.png"), ("bun", "ponytail01/*diffuse.png"), ("curly", "cortu_strawberry_cloud_hair/*diff.png")):
        h = load(p, (512, 512) if style == "curly" else (1024, 1024), "RGBA"); al = h[..., 3]; g = h[..., :3].max(2); m = al > 100; med = np.percentile(g[m], 70)
        g = bleed((g / med)[..., None], m, 16)[..., 0]
        g = (g * .8).clip(.12, 1.25) ** .9 * 200; save(np.dstack([g, g, g, al]), f"hair-{style}", (640, 640) if style != "curly" else None, 50)
    e = load("materials/brown_eye.png", (512, 512), "RGBA")[..., :3]; r = e[..., 0:1] - lum(e)[..., None]; e = np.where(r > 12, lum(e)[..., None] * np.array([1.35, .92, .62]) * 1.25, e * [.9, .88, .86]); save(e, "eyes", None, 88)
    for n, p in (("lashes", "eyelashes02/*.png"), ("brows-a", "eyebrow009/*.png"), ("brows-b", "eyebrow001/*.png")):
        a = load(p, (512, 512), "RGBA"); a[..., :3] = 255; save(a, n, (320, 320), 40)
    # Tiling fabric normals: a rib knit and a plain weave
    n = 128; y, x = np.mgrid[0:n, 0:n] / n * 2 * np.pi
    for name, hgt in (("knit", np.abs(np.cos(x * 2)) ** .7 * 5 + np.abs(np.sin(y * 4 + 1.6 * np.abs(np.sin(x * 2)))) * 2.2), ("weave", (np.sin(x * 16) * (np.sin(y * 16) > 0) + np.sin(y * 16) * (np.sin(x * 16) > 0)) * .5)):
        hgt = gaussian_filter(hgt, .7, mode="wrap"); gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) / 2; gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) / 2
        v = np.dstack([-gx, gy, np.ones_like(gx) * 1.2]); v /= np.linalg.norm(v, axis=2, keepdims=True); save(v * 127.5 + 127.5, name, None, 85)
