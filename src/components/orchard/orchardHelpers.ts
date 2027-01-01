import { isPointInLocalPolygon } from '../../utils/orchardGeometry';

export function buildUShapePoints(
  widthCm: number,
  heightCm: number,
  armThicknessCm: number
): Array<{ x: number; y: number }> {
  const w = Math.max(80, Math.round(widthCm));
  const h = Math.max(80, Math.round(heightCm));
  const hw = w / 2;
  const hh = h / 2;
  const t = Math.max(30, Math.min(Math.round(armThicknessCm), Math.floor(hw - 15), Math.floor(h - 20)));
  return [
    { x: Math.round(-hw), y: Math.round(-hh) },
    { x: Math.round(hw), y: Math.round(-hh) },
    { x: Math.round(hw), y: Math.round(hh) },
    { x: Math.round(hw - t), y: Math.round(hh) },
    { x: Math.round(hw - t), y: Math.round(-hh + t) },
    { x: Math.round(-hw + t), y: Math.round(-hh + t) },
    { x: Math.round(-hw + t), y: Math.round(hh) },
    { x: Math.round(-hw), y: Math.round(hh) },
  ];
}

export function buildLShapePoints(
  widthCm: number,
  heightCm: number,
  armThicknessCm: number
): Array<{ x: number; y: number }> {
  const w = Math.max(80, Math.round(widthCm));
  const h = Math.max(80, Math.round(heightCm));
  const hw = w / 2;
  const hh = h / 2;
  const t = Math.max(30, Math.min(Math.round(armThicknessCm), Math.floor(w - 20), Math.floor(h - 20)));
  return [
    { x: Math.round(-hw), y: Math.round(-hh) },
    { x: Math.round(hw), y: Math.round(-hh) },
    { x: Math.round(hw), y: Math.round(-hh + t) },
    { x: Math.round(-hw + t), y: Math.round(-hh + t) },
    { x: Math.round(-hw + t), y: Math.round(hh) },
    { x: Math.round(-hw), y: Math.round(hh) },
  ];
}

export function getLocalPolygonLabelAnchor(
  poly: Array<{ x: number; y: number }>,
  widthCm: number,
  heightCm: number
): { x: number; y: number } {
  if (!Array.isArray(poly) || poly.length < 3) return { x: 0, y: 0 };
  if (isPointInLocalPolygon(0, 0, poly, -8)) return { x: 0, y: 0 };
  const hw = Math.max(40, widthCm) / 2;
  const hh = Math.max(40, heightCm) / 2;
  let best = { x: 0, y: 0 };
  let bestScore = -1;
  const steps = 10;
  for (let ix = 1; ix < steps; ix++) {
    for (let iy = 1; iy < steps; iy++) {
      const px = -hw + (ix / steps) * (hw * 2);
      const py = -hh + (iy / steps) * (hh * 2);
      if (!isPointInLocalPolygon(px, py, poly, 0)) continue;
      let minEdgeDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lenSq)) : 0;
        const d = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
        if (d < minEdgeDist) minEdgeDist = d;
      }
      if (minEdgeDist > bestScore) {
        bestScore = minEdgeDist;
        best = { x: px, y: py };
      }
    }
  }
  return best;
}

export type BgWarpOffset = { dx: number; dy: number };
export const DEFAULT_BG_WARP: BgWarpOffset[] = [
  { dx: 0, dy: 0 },
  { dx: 0, dy: 0 },
  { dx: 0, dy: 0 },
  { dx: 0, dy: 0 },
];
export const BG_WARP_ANCHORS = [
  { u: 0.04, v: 0.03, label: 'Haut-Gauche', short: 'HG' },
  { u: 0.96, v: 0.03, label: 'Haut-Droite', short: 'HD' },
  { u: 0.96, v: 0.97, label: 'Bas-Droite', short: 'BD' },
  { u: 0.04, v: 0.97, label: 'Bas-Gauche', short: 'BG' },
];

export function computeWarpMatrix3d(width: number, height: number, warp: BgWarpOffset[]): string | undefined {
  if (!width || !height || warp.length !== 4) return undefined;
  const hasWarp = warp.some((p) => Math.abs(p.dx) > 1e-5 || Math.abs(p.dy) > 1e-5);
  if (!hasWarp) return undefined;

  const x0 = BG_WARP_ANCHORS[0].u + warp[0].dx;
  const y0 = BG_WARP_ANCHORS[0].v + warp[0].dy;
  const x1 = BG_WARP_ANCHORS[1].u + warp[1].dx;
  const y1 = BG_WARP_ANCHORS[1].v + warp[1].dy;
  const x2 = BG_WARP_ANCHORS[2].u + warp[2].dx;
  const y2 = BG_WARP_ANCHORS[2].v + warp[2].dy;
  const x3 = BG_WARP_ANCHORS[3].u + warp[3].dx;
  const y3 = BG_WARP_ANCHORS[3].v + warp[3].dy;

  const dx1 = x1 - x2;
  const dy1 = y1 - y2;
  const dx2 = x3 - x2;
  const dy2 = y3 - y2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-7) return undefined;

  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const c = x0;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  const f = y0;

  const u0 = BG_WARP_ANCHORS[0].u;
  const v0 = BG_WARP_ANCHORS[0].v;
  const su = BG_WARP_ANCHORS[1].u - BG_WARP_ANCHORS[0].u;
  const sv = BG_WARP_ANCHORS[3].v - BG_WARP_ANCHORS[0].v;

  const m00 = a / su;
  const m01 = b / sv;
  const m02 = c - (a * u0) / su - (b * v0) / sv;
  const m10 = d / su;
  const m11 = e / sv;
  const m12 = f - (d * u0) / su - (e * v0) / sv;
  const m20 = g / su;
  const m21 = h / sv;
  const m22 = 1 - (g * u0) / su - (h * v0) / sv;

  if (
    m22 <= 0.05 ||
    m20 + m22 <= 0.05 ||
    m21 + m22 <= 0.05 ||
    m20 + m21 + m22 <= 0.05
  ) {
    return undefined;
  }

  const H00 = m00;
  const H01 = (width / height) * m01;
  const H02 = width * m02;
  const H10 = (height / width) * m10;
  const H11 = m11;
  const H12 = height * m12;
  const H20 = m20 / width;
  const H21 = m21 / height;
  const H22 = m22;

  return `matrix3d(${H00}, ${H10}, 0, ${H20}, ${H01}, ${H11}, 0, ${H21}, 0, 0, 1, 0, ${H02}, ${H12}, 0, ${H22})`;
}
