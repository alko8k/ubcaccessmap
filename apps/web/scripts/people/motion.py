"""Turns one stride of CMU motion capture into a loop for the MakeHuman rig."""
import base64, os
import numpy as np
from scipy.spatial.transform import Rotation as Rot, Slerp
CMU = os.environ["CMU"]
# our bone: (capture joint, joint the bone points at), or None to copy the rotation as it is
LIMBS = {"upperarm01": ("Arm", "ForeArm"), "lowerarm01": ("ForeArm", "Hand"), "wrist": ("Hand", None), "upperleg01": ("UpLeg", "Leg"), "lowerleg01": ("Leg", "Foot"), "foot": ("Foot", None), "toe2-1": ("ToeBase", None), "clavicle": ("Shoulder", None)}
CORE = {"root": "Hips", "spine05": "LowerBack", "spine03": "Spine", "spine01": "Spine1", "neck01": "Neck1", "head": "Head"}
JOINTS = list(CORE) + [f"{b}.{s}" for s in "LR" for b in LIMBS]

def bvh(path):
    names, off, par, chan, stack, lines = [], [], [], [], [], open(path).read().split("\n"); i = 0
    while "MOTION" not in lines[i]:
        p = lines[i].split(); i += 1
        if not p: continue
        if p[0] in ("ROOT", "JOINT"): names.append(p[1]); par.append(stack[-1] if stack else -1); off.append(None)
        elif p[0] == "End": names.append(None); par.append(stack[-1]); off.append(None)
        elif p[0] == "{": stack.append(len(names) - 1)
        elif p[0] == "}": stack.pop()
        elif p[0] == "OFFSET": off[stack[-1]] = [float(x) for x in p[1:]]
    D = np.array([[float(x) for x in l.split()] for l in lines[i + 3:] if l.strip()]); off = np.array(off); T = len(D); c = 3; G, P = [], []
    for k, n in enumerate(names):
        if n is None: G.append(G[par[k]]); P.append(P[par[k]] + G[par[k]].apply(off[k])); continue
        if k == 0: r = Rot.from_euler("ZYX", D[:, 3:6], degrees=True); G.append(r); P.append(D[:, :3]); c = 6; continue
        r = Rot.from_euler("ZYX", D[:, c:c + 3], degrees=True); c += 3; g = G[par[k]]; P.append(P[par[k]] + g.apply(off[k])); G.append(g * r)
    ix = {n: k for k, n in enumerate(names) if n}
    return ix, off, G, P

def between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); return Rot.from_quat(np.r_[c, 1 + a @ b])

def cycle(ix, P, G, lo, hi):
    """The best matching stride: two left foot strikes' worth of frames."""
    rel = np.concatenate([P[ix[n]] - P[0] for n in ("LeftFoot", "RightFoot", "LeftLeg", "RightLeg", "LeftHand", "RightHand", "Head")], 1); T = len(rel); best = (1e9,)
    for a in range(6, T - lo - 6, 2):
        for b in range(a + lo, min(T - 6, a + hi)):
            e = np.linalg.norm(rel[a] - rel[b]) + np.linalg.norm((rel[a + 5] - rel[a - 5]) - (rel[b + 5] - rel[b - 5]))
            if e < best[0]: best = (e, a, b)
    return best

def clip(path, J, B, lo, hi, N=32):
    ix, off, G, P = bvh(f"{CMU}/{path}.bvh"); e, a, b = cycle(ix, P, G, lo, hi)
    go = P[0][b] - P[0][a]; turn = Rot.from_euler("y", -np.arctan2(go[0], go[2])); leg = np.linalg.norm(off[ix["LeftLeg"]]) + np.linalg.norm(off[ix["LeftFoot"]])
    mine = np.linalg.norm(J[B["lowerleg01.L"]] - J[B["upperleg01.L"]]) + np.linalg.norm(J[B["foot.L"]] - J[B["lowerleg01.L"]]); k = mine / leg
    world = {}
    for n, c in CORE.items(): world[n] = turn * G[ix[c]]
    for s, S in (("L", "Left"), ("R", "Right")):
        A = Rot.identity()
        for n, (c, to) in LIMBS.items():
            g = turn * G[ix[S + c]]
            if to:
                child = {"upperarm01": "lowerarm01", "lowerarm01": "wrist", "upperleg01": "lowerleg01", "lowerleg01": "foot"}[n]; A = between(J[B[f"{child}.{s}"]] - J[B[f"{n}.{s}"]], off[ix[S + to]]); g = g * A
            elif n == "wrist": g = g * between(J[B[f"wrist.{s}"]] - J[B[f"lowerarm01.{s}"]], off[ix[S + "Hand"]])
            world[f"{n}.{s}"] = g
    up = {"spine05": "root", "spine03": "spine05", "spine01": "spine03", "neck01": "spine01", "head": "neck01"}
    for s in "LR": up |= {f"clavicle.{s}": "spine01", f"upperarm01.{s}": f"clavicle.{s}", f"lowerarm01.{s}": f"upperarm01.{s}", f"wrist.{s}": f"lowerarm01.{s}", f"upperleg01.{s}": "root", f"lowerleg01.{s}": f"upperleg01.{s}", f"foot.{s}": f"lowerleg01.{s}", f"toe2-1.{s}": f"foot.{s}"}
    # Start each loop where the left foot is furthest ahead, so clips can blend.
    lf = turn.apply(P[ix["LeftFoot"]] - P[0])[:, 2]; n = b - a; ph = np.arange(N) / N * n; st = int(np.argmax(lf[a:b])); t = a + (ph + st) % n; back = np.arange(N) / N; q = []
    for j in JOINTS:
        r = world[up[j]].inv() * world[j] if j in up else world[j]; s = Slerp(np.arange(len(r)), r); x = s(t); u = ((ph + st) % n) / n
        # Spread the mismatch between the two ends over the loop.
        d = r[a] * r[b].inv(); x = Rot.from_rotvec(d.as_rotvec()[None] * (u[:, None] - .5)) * x if True else x
        Q = x.as_quat(); 
        for i in range(1, N): Q[i] *= np.sign(Q[i] @ Q[i - 1]) or 1
        q.append(Q * (np.sign(Q[0, 3]) or 1))
    h = turn.apply(P[0]) * k; path_ = h[a] + (h[b] - h[a]) * (np.arange(len(h)) - a)[:, None] / n; off_ = h - path_; root = np.stack([np.interp(t, np.arange(len(h)), off_[:, c]) for c in range(3)], 1); root -= root.mean(0)
    foot = min(P[ix["LeftToeBase"]][a:b, 1].min(), P[ix["RightToeBase"]][a:b, 1].min()); hip = (P[0][a:b, 1].mean() - foot) * k
    data = np.round(np.concatenate([np.stack(q, 1).reshape(N, -1), root], 1) * 32767).astype("<i2")
    return {"frames": N, "stride": round(float(np.linalg.norm(go[[0, 2]]) * k), 3), "time": round(n / 120, 3), "hip": round(float(hip), 3), "error": round(float(e), 2), "data": base64.b64encode(data.tobytes()).decode()}
