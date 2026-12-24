import * as THREE from "three";
import { weathered, type Weathering } from "./atmosphere.ts";
import { bumped, NOISE } from "./glsl.ts";
import { styleRows } from "./styles.ts";

const PARS = `
flat varying vec4 vWall;
varying vec2 vMetres;
varying vec3 vPlace;
uniform sampler2D uStyles;
float fRough, fMetal, fBump; vec3 fGlow;

${NOISE}
// 1 inside the box, with edges as soft as one pixel
float box(vec2 p, vec2 a, vec2 b, vec2 w) {
  vec2 r = clamp((p - a) / w + 0.5, 0.0, 1.0) * clamp((b - p) / w + 0.5, 0.0, 1.0);
  return r.x * r.y;
}
vec4 styleRow(int row) { return texelFetch(uStyles, ivec2(int(vWall.z + 0.5), row), 0); }

// Wall surface: colour multiplier and height in metres
vec2 surface(int kind, vec2 p, float near) {
  float stain = fbm(p * vec2(0.55, 0.12)) * 0.6 + fbm(p * 0.35 + 9.0) * 0.4;
  float shade = 0.84 + stain * 0.32;
  float bump = 0.0;
  if (kind == 0) { shade *= 0.95 + 0.1 * mix(0.5, noise(p * 9.0), near); bump = noise(p * 14.0) * 0.002; }
  else if (kind == 1) {
    vec2 q = abs(fract(p / vec2(2.4, 1.3)) - 0.5) * vec2(2.4, 1.3);
    float seam = max(smoothstep(1.185, 1.195, q.x), smoothstep(0.635, 0.645, q.y));
    shade *= 1.0 - 0.3 * seam * near; shade *= 0.97 + 0.06 * rnd(floor(p / vec2(2.4, 1.3))); bump = -seam * 0.008;
  } else if (kind == 2) {
    float row = floor(p.y / 0.076); vec2 b = vec2(p.x / 0.215 + mod(row, 2.0) * 0.5, p.y / 0.076);
    vec2 e = abs(fract(b) - 0.5); float joint = max(smoothstep(0.455, 0.475, e.x), smoothstep(0.42, 0.45, e.y));
    shade *= mix(1.0, (0.86 + 0.28 * rnd(floor(b))) * mix(1.0, 1.25, joint), near); bump = -joint * 0.006;
  } else if (kind == 3) {
    float row = floor(p.y / 0.36), wide = 0.5 + 0.45 * rnd(vec2(row, 3.0)); vec2 b = vec2(p.x / wide + rnd(vec2(row, 8.0)) * 5.0, p.y / 0.36);
    vec2 e = abs(fract(b) - 0.5) * vec2(wide, 0.36); float joint = max(smoothstep(wide * 0.5 - 0.022, wide * 0.5 - 0.006, e.x), smoothstep(0.158, 0.174, e.y));
    shade *= mix(1.0, (0.72 + 0.5 * rnd(floor(b))) * (0.9 + 0.2 * noise(p * 11.0)) * mix(1.0, 0.7, joint), max(near, 0.45)); bump = -joint * 0.02 + noise(p * 7.0) * 0.014;
  } else if (kind == 4) {
    float board = p.x / 0.16; float gap = smoothstep(0.44, 0.48, abs(fract(board) - 0.5));
    shade *= mix(1.0, (0.86 + 0.24 * rnd(vec2(floor(board), 1.0))) * (0.92 + 0.16 * noise(p * vec2(40.0, 1.5))) * (1.0 - gap * 0.45), near); bump = -gap * 0.008;
  } else {
    vec2 q = abs(fract(p / vec2(1.5, 0.75)) - 0.5) * vec2(1.5, 0.75);
    float seam = max(smoothstep(0.742, 0.748, q.x), smoothstep(0.367, 0.373, q.y));
    shade = 0.94 + stain * 0.1 + 0.05 * rnd(floor(p / vec2(1.5, 0.75))); shade *= 1.0 - 0.35 * seam * near; bump = -seam * 0.006;
  }
  return vec2(shade, bump * near);
}

// A room behind the glass, found by following the view ray into a box
vec3 room(vec2 q, vec3 ray, vec2 size, float seed, float night) {
  const float DEEP = 5.0;
  vec3 at = vec3(q, 0.0);
  vec3 t = vec3(((ray.x > 0.0 ? size.x : 0.0) - q.x) / ray.x, ((ray.y > 0.0 ? size.y : 0.0) - q.y) / ray.y, DEEP / ray.z);
  float hit = min(min(abs(t.x), abs(t.y)), t.z);
  vec3 p = at + ray * hit;
  vec3 tone = mix(vec3(0.62, 0.57, 0.48), vec3(0.52, 0.56, 0.6), rnd(vec2(seed, 5.0)));
  vec3 c;
  if (hit == t.z) c = tone * (0.7 + 0.3 * step(0.35, fract(p.x * 0.8 + seed)) * step(p.y, 1.9));
  else if (hit == abs(t.y)) c = ray.y > 0.0 ? vec3(0.75) + 2.2 * step(abs(fract(p.x / 2.4) - 0.5), 0.13) * step(0.2, fract(p.z / 1.8)) : tone * 0.45;
  else c = tone * 0.8;
  float lit = step(0.52, rnd(vec2(seed, 2.0)));
  vec3 lamp = mix(vec3(1.0, 0.76, 0.46), vec3(0.86, 0.94, 1.0), step(0.55, rnd(vec2(seed, 9.0))));
  return c * exp(-p.z * 0.16) * mix(vec3(0.05), lamp * mix(0.018, 1.05, lit), night);
}
`;

const COLOR = `
{
  vec4 s0 = styleRow(0), s1 = styleRow(1), s2 = styleRow(2), s3 = styleRow(3), s4 = styleRow(4), s5 = styleRow(5), s6 = styleRow(6);
  float len = vWall.x, top = vWall.y, seed = vWall.w;
  vec2 p = vMetres;
  vec2 w = max(fwidth(p), vec2(1e-4));
  float near = 1.0 - smoothstep(0.012, 0.05, max(w.x, w.y));
  int kind = int(s0.w + 0.5), pattern = int(s3.w + 0.5), groundKind = int(s6.x + 0.5);
  vec2 face = surface(kind, p + seed * 3.1, near);
  vec3 wall = s0.rgb * face.x;
  fBump = face.y; fRough = kind == 5 ? 0.42 : 0.9; fMetal = kind == 5 ? 0.35 : 0.0; fGlow = vec3(0.0);
  // Rain leaves the foot of a wall and the strip under the roofline darker
  wall *= 0.8 + 0.2 * smoothstep(0.0, 1.6, p.y);
  wall *= 0.9 + 0.1 * smoothstep(0.0, 0.7, top - p.y);
  // Streaks running down from the roof edge, and a darker plinth where the wall meets the ground
  if (kind != 5) {
    wall *= 1.0 - 0.2 * smoothstep(0.52, 0.8, noise(vec2(p.x * 1.9 + seed * 5.0, p.y * 0.05))) * smoothstep(5.5, 0.0, top - p.y);
    float foot = clamp((0.42 - p.y) / w.y + 0.5, 0.0, 1.0);
    wall *= mix(1.0, 0.72, foot) * (1.0 + 0.3 * box(p, vec2(-1.0, 0.39), vec2(len + 1.0, 0.45), w) * near);
  }

  float ground = min(s6.y, top * 0.6);
  bool below = p.y < ground;
  float usable = top - ground - 0.7;
  float floors = max(1.0, floor(usable / s4.y + 0.4));
  float bays = max(1.0, floor(len / s4.x + 0.5));
  vec2 size = vec2(len / bays, max(usable, 2.4) / floors);
  vec2 share = s4.zw; float sill = s5.x; vec2 panes = s5.yz; float depth = s2.w;
  float origin = ground;
  bool open = false, blank = len < max(1.5, s5.w) || share.x <= 0.0 || seed < 0.0 || top < 2.6;
  if (below && !blank) {
    if (groundKind == 1) { bays = max(1.0, floor(len / 4.6 + 0.5)); size = vec2(len / bays, ground); share = vec2(0.93, 0.86); sill = 0.03; panes = vec2(3.0, 2.0); depth = 0.5; pattern = 0; origin = 0.0; }
    else if (groundKind == 2) { bays = max(1.0, floor(len / 5.4 + 0.5)); size = vec2(len / bays, ground); share = vec2(0.9, 0.9); sill = 0.0; depth = 2.6; pattern = 0; origin = 0.0; open = true; }
    else if (groundKind == 3) { blank = true; }
    else { size.y = s4.y; origin = 0.0; }
  }
  if (!below && p.y > top - 0.7) blank = true;

  if (!blank) {
    vec2 cell = vec2(p.x / size.x, (p.y - origin) / size.y), id = floor(cell), f = fract(cell) * size;
    vec2 a = vec2(size.x * (1.0 - share.x) * 0.5, size.y * sill), b = a + size * share;
    if (pattern == 1) { float shift = (rnd(vec2(id.x, floor(id.y * 0.5) + seed)) - 0.5) * size.x * (1.0 - share.x) * 0.9; a.x += shift; b.x += shift; }
    if (pattern == 2) {
      // Chemistry's narrow slots: five to a bay, stepping up and down
      float n = floor((f.x - a.x) / ((b.x - a.x) / 5.0)); float each = (b.x - a.x) / 5.0;
      float up = mod(n, 2.0) * 0.32 * (b.y - a.y);
      vec2 lo = vec2(a.x + n * each + each * 0.3, a.y + up), hi = vec2(lo.x + 0.3, lo.y + (b.y - a.y) * 0.68);
      if (n < 0.0 || n > 4.0) { lo = vec2(9e3); hi = lo; }
      a = lo; b = hi; panes = vec2(1.0);
    }
    bool lower = mod(id.y, 2.0) < 0.5;
    if (pattern == 6 && rnd(vec2(id.x, seed)) < 0.34) { float slim = (b.x - a.x) * 0.24; a.x += slim; b.x -= slim; panes.x = 1.0; }
    float far = smoothstep(0.35, 0.9, max(w.x / size.x, w.y / size.y) * 2.0);
    float opening = mix(box(f, a, b, w), share.x * share.y * (pattern == 2 ? 0.25 : 1.0), far);

    // Look through the opening to a plane set back by its depth
    vec3 out3 = normalize(cross(dFdx(vPlace), dFdy(vPlace)));
    vec3 view = normalize(vPlace - cameraPosition); if (dot(out3, view) > 0.0) out3 = -out3;
    vec3 along = normalize(cross(vec3(0.0, 1.0, 0.0), out3));
    vec3 ray = vec3(dot(view, along), view.y, max(-dot(view, out3), 0.08));
    vec2 slide = ray.xy / ray.z;
    vec2 q = f + slide * depth;
    float behind = mix(box(q, a, b, w * 1.2), 1.0, far);

    // Pharmacy's front mixes dark glass with white panels
    if (pattern == 1 && share.x > 0.9 && rnd(id * vec2(1.0, 3.0) + seed) < 0.3) opening = 0.0;
    if (s1.w > 0.5 && !below) { float band = clamp((f.x - a.x) / w.x + 0.5, 0.0, 1.0) * clamp((b.x - f.x) / w.x + 0.5, 0.0, 1.0);
      // Exchange joins windows in pairs, one floor over another
      if (pattern == 6) band *= lower ? (id.y < floors - 1.5 ? smoothstep(b.y - w.y, b.y + w.y, f.y) : 0.0) : 1.0 - smoothstep(a.y - w.y, a.y + w.y, f.y);
      wall = mix(wall, s1.rgb * (0.88 + face.x * 0.12), band * (1.0 - far * 0.4)); }
    // Dressed stone around windows in the granite buildings
    if (kind == 3 && !below) wall = mix(wall, vec3(0.43, 0.42, 0.39) * (0.8 + face.x * 0.2), box(f, a - vec2(0.24, 0.3), b + vec2(0.24, 0.34), w) * (1.0 - far));
    // A sill under each window, with the dirt that washes off its ends
    if (kind != 5 && share.x < 0.93 && share.y < 0.93 && !below && pattern != 2) {
      float sillAt = box(f, a - vec2(0.07, 0.1), vec2(b.x + 0.07, a.y), w);
      float shade = box(f, a - vec2(0.07, 0.17), vec2(b.x + 0.07, a.y - 0.1), w);
      float drop = clamp((a.y - 0.1 - f.y) / 1.1, 0.0, 1.0);
      float ends = max(1.0 - smoothstep(0.0, 0.16, abs(f.x - a.x)), 1.0 - smoothstep(0.0, 0.16, abs(f.x - b.x)));
      wall *= 1.0 - (0.3 * shade + 0.26 * ends * step(f.y, a.y) * (1.0 - drop) * (0.4 + 0.6 * noise(p * vec2(9.0, 1.5)))) * (1.0 - far);
      wall = mix(wall, max(wall * 1.18, s0.rgb * 1.1), sillAt * (1.0 - far));
    }
    // Movement joints between bays, and a groove at each floor of poured concrete
    if (kind == 0 || kind == 2) {
      float bayLine = 1.0 - smoothstep(0.008, 0.008 + w.x, min(f.x, size.x - f.x));
      float floorLine = kind == 0 ? 1.0 - smoothstep(0.012, 0.012 + w.y, f.y) : 0.0;
      float groove = max(bayLine * step(mod(id.x, 3.0), 0.5), floorLine) * near;
      wall *= 1.0 - groove * 0.42; fBump -= groove * 0.006;
    }
    vec3 reveal = wall * (q.y > b.y ? 0.34 : 0.62);
    vec3 wallPart = mix(wall, reveal, opening * (1.0 - behind));
    float glass = opening * behind;

    if (open) {
      float dusk = uNight;
      float back = box(q, a + vec2(0.0, 0.2), b, w * 3.0);
      wallPart = mix(wallPart, s0.rgb * 0.16, glass);
      vec2 g = fract(q / vec2(1.5, 3.2));
      float pane = step(0.05, g.x) * step(0.04, g.y) * back * glass;
      fGlow += pane * mix(vec3(0.01), vec3(0.5, 0.4, 0.27) * step(0.4, rnd(vec2(id.x, seed))), dusk);
      wallPart = mix(wallPart, s3.rgb * 0.1, pane * 0.7);
      glass = 0.0;
      diffuseColor.rgb = wallPart;
      fRough = mix(fRough, 0.3, pane);
    } else {
      vec2 inner = (q - a) / (b - a) * panes, line = abs(fract(inner + 0.5) - 0.5) / panes * (b - a);
      vec2 edge = min(q - a, b - q);
      float bar = 1.0 - min(clamp((line.x - 0.028) / w.x + 0.5, 0.0, 1.0), clamp((line.y - 0.028) / w.y + 0.5, 0.0, 1.0));
      float rim = 1.0 - clamp((min(edge.x, edge.y) - 0.05) / max(w.x, w.y) + 0.5, 0.0, 1.0);
      float frame = clamp(max(bar, rim), 0.0, 1.0) * mix(1.0, 0.25, far);
      if (pattern == 3) {
        // Sauder's coloured glass fins standing off the front
        float pick = rnd(vec2(floor(p.x / 0.75), id.y + seed));
        vec3 fin = pick < 0.3 ? vec3(0.55, 0.66, 0.05) : pick < 0.55 ? vec3(0.05, 0.3, 0.46) : pick < 0.7 ? vec3(0.02, 0.4, 0.4) : vec3(0.6, 0.66, 0.62);
        float wide = 0.1 + 0.16 * abs(slide.x);
        float on = box(vec2(fract(p.x / 0.75) * 0.75, f.y), vec2(0.0, a.y), vec2(min(wide, 0.6), b.y), w) * step(0.32, rnd(vec2(floor(p.x / 0.75), id.y * 3.0 + 1.0))) * (1.0 - far);
        frame = max(frame, on); s2.rgb = mix(s2.rgb, fin, on);
      }
      if (pattern == 4) wallPart *= 0.72 + 0.4 * smoothstep(0.2, 0.5, abs(fract(p.y / 0.11) - 0.5)) * near + 0.2 * (1.0 - near);
      float roomSeed = rnd(id + vec2(seed * 1.7, seed));
      float blind = step(0.55, rnd(id + seed + 4.0)) * step(b.y - (b.y - a.y) * rnd(id + seed + 7.0) * 0.8, q.y);
      vec3 inside = room(clamp(q, vec2(0.02), size - 0.02), ray, size, roomSeed, uNight);
      inside = mix(inside, vec3(0.62, 0.58, 0.5) * mix(0.09, 0.5 * step(0.52, rnd(vec2(roomSeed, 2.0))) + 0.02, uNight), blind * 0.85);
      if (far > 0.0) inside = mix(inside, mix(vec3(0.02), vec3(0.42, 0.33, 0.21) * step(0.5, rnd(id + seed)), uNight), far);
      float pure = glass * (1.0 - frame);
      // The top of the opening shades the glass behind it
      float shaded = mix(1.0 - 0.45 * smoothstep(depth * 1.6 + 0.08, 0.0, b.y - q.y), 1.0, far);
      inside *= mix(shaded, 1.0, uNight);
      vec3 rimColor = s2.rgb * (0.8 + 0.2 * face.x);
      // Coated glass: a tinted mirror over the room
      diffuseColor.rgb = mix(wallPart, mix(mix(s3.rgb, vec3(dot(s3.rgb, vec3(0.3, 0.5, 0.2))), 0.35) * 1.15 * shaded, rimColor, frame), glass);
      fRough = mix(fRough, mix(0.035, 0.45, frame), glass);
      fMetal = mix(fMetal, mix(0.92, 0.3, frame), glass);
      fBump *= 1.0 - glass;
      fBump += pure * (noise(p * 0.7 + roomSeed * 40.0) * 0.012);
      fGlow += inside * pure * mix(0.7, 1.0, uNight);
    }
  } else {
    if (pattern == 5) {
      // The Chan Centre's zinc drum: diamond panels with raised seams
      vec2 d = vec2(p.x + p.y * 0.82, p.x - p.y * 0.82) / 2.5;
      vec2 e = abs(fract(d) - 0.5);
      float seam = max(smoothstep(0.485, 0.495, e.x), smoothstep(0.485, 0.495, e.y)) * mix(0.4, 1.0, near);
      wall = s0.rgb * (0.82 + 0.3 * rnd(floor(d))) * (1.0 - seam * 0.6);
      fRough = 0.48; fMetal = 0.5; fBump = -seam * 0.012 * near;
    }
    diffuseColor.rgb = wall;
  }
  // Seams thinner than a couple of pixels would break up into dashes
  fBump *= 1.0 - smoothstep(0.0025, 0.008, max(w.x, w.y));
}
`;

/**
 * One material for every wall on campus. Windows, brick, stone, and lit rooms
 * are worked out per pixel, so they stay sharp close up and need no downloads.
 */
export function facadeMaterial(weathering: Weathering) {
  const packed = styleRows((hex) => new THREE.Color(hex).toArray() as [number, number, number]);
  const styles = new THREE.DataTexture(packed.data, packed.width, packed.height, THREE.RGBAFormat, THREE.FloatType);
  styles.needsUpdate = true;
  const material = weathered(new THREE.MeshStandardMaterial(), weathering, 0, "walls", (shader) => {
    shader.uniforms.uStyles = { value: styles };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aWall;\nattribute vec2 aMetres;\nflat varying vec4 vWall;\nvarying vec2 vMetres;\nvarying vec3 vPlace;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWall = aWall; vMetres = aMetres; vPlace = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${PARS}`)
      .replace("#include <color_fragment>", COLOR)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = fRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = fMetal;")
      .replace(
        "#include <normal_fragment_maps>",
        bumped("fBump"),
      )
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += fGlow;");
  });
  material.addEventListener("dispose", () => styles.dispose());
  return material;
}
