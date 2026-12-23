import { RANK_COLORS } from "../../../lib/ranks.ts";
import type { Campus } from "./campusData.ts";
import type { Place } from "./engine.ts";
import type { Point } from "./math.ts";
import type { WalkRoute } from "./routes.ts";
import { isRoad } from "./paths.ts";
import { STYLES, styleOf } from "./styles.ts";

const BOX = { x: -560, z: -530, width: 1240, height: 1300 };
const SCALE = 1.15;
const ACCENT = "#1d4ed8";
const INK = "#10203a";

function trace(g: CanvasRenderingContext2D, points: Point[]) {
  g.beginPath();
  points.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
}

/** The campus is drawn once, then turned so the way the camera looks is up. */
export function makeMinimap(canvas: HTMLCanvasElement, campus: Campus) {
  const chart = document.createElement("canvas");
  chart.width = BOX.width;
  chart.height = BOX.height;
  const ink = chart.getContext("2d")!;
  ink.translate(-BOX.x, -BOX.z);
  ink.fillStyle = "#b9c9a3";
  ink.fillRect(BOX.x, BOX.z, BOX.width, BOX.height);
  for (const [kind, fill] of [["wood", "#5fae5c"], ["plaza", "#fff2d6"], ["water", "#2aa9e0"]]) {
    ink.fillStyle = fill;
    for (const area of campus.areas) {
      if (area.k !== kind) continue;
      trace(ink, area.o);
      ink.fill();
    }
  }
  ink.lineCap = ink.lineJoin = "round";
  for (const path of campus.paths) {
    ink.strokeStyle = isRoad(path) ? "#97a1b3" : "#fff2d6";
    ink.lineWidth = Math.max(path.w, 3);
    trace(ink, path.p);
    ink.stroke();
  }
  ink.strokeStyle = `${INK}88`;
  ink.lineWidth = 1.5;
  campus.buildings.forEach((building, index) => {
    ink.fillStyle = STYLES[styleOf(building, index)].wall;
    trace(ink, building.o);
    ink.closePath();
    ink.fill();
    ink.stroke();
  });

  const g = canvas.getContext("2d")!;
  const size = canvas.width;
  const half = size / 2;
  return (player: { x: number; z: number; heading: number }, yaw: number, places: Place[], route: WalkRoute | null) => {
    const turn = yaw - Math.PI;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#b9c9a3";
    g.fillRect(0, 0, size, size);
    g.translate(half, half);
    g.rotate(turn);
    g.scale(SCALE, SCALE);
    g.drawImage(chart, BOX.x - player.x, BOX.z - player.z);
    if (route) {
      g.lineWidth = 6;
      g.lineJoin = "round";
      g.strokeStyle = ACCENT;
      trace(g, route.points.map(([x, z]) => [x - player.x, z - player.z]));
      g.stroke();
    }
    g.setTransform(1, 0, 0, 1, half, half);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    for (const { door, rank } of places) {
      const dx = (door.x - player.x) * SCALE;
      const dz = (door.z - player.z) * SCALE;
      const away = Math.hypot(dx, dz);
      if (away > half * 2.2) continue;
      const edge = half - 20;
      const pull = away > edge ? edge / away : 1;
      g.beginPath();
      g.arc((dx * cos - dz * sin) * pull, (dx * sin + dz * cos) * pull, pull < 1 ? 7 : 11, 0, 7);
      g.fillStyle = rank ? RANK_COLORS[rank] : "#fff";
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = rank ? "#fff" : ACCENT;
      g.stroke();
    }
    g.fillStyle = INK;
    g.font = '800 26px "Atkinson Hyperlegible Next Variable", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("N", Math.sin(turn) * (half - 24), -Math.cos(turn) * (half - 24));
    g.rotate(yaw - player.heading);
    g.beginPath();
    g.moveTo(0, -17);
    g.lineTo(12, 13);
    g.lineTo(0, 6);
    g.lineTo(-12, 13);
    g.closePath();
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = "#fff";
    g.stroke();
  };
}
