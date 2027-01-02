import { BorderHedgeSegment } from '../db';
import {
  analyzeOrchardPollinationForTree,
  getTreePollinationProfile,
} from './harvestStorageData';
import {
  TerrainGeometry,
  getStructureDistanceFromPoint,
  getTerrainBoundingBox,
  isPointInLocalPolygon,
  isPointInsideTerrain,
  resolveTreeSpacingCm,
} from './orchardGeometry';
import {
  normalizeSpeciesName,
  parsePositiveSpacingCm,
  resolveVarietyHeightCm,
} from './varietyUtils';

export type SunNeedLevel = 'full_sun' | 'partial_ok';

export interface TerrainEdgeDescriptor {
  index: number;
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  lengthCm: number;
  dirX: number;
  dirY: number;
  outwardX: number;
  outwardY: number;
  inwardX: number;
  inwardY: number;
  label: string;
}

export interface ShadowCasterRectOrPoly {
  id: string;
  label: string;
  kind: 'building' | 'hedge' | 'fence' | 'wall' | 'greenhouse';
  heightCm: number;
  shadeDensity: number; // 0..1 (1 = solid opaque, ~0.22 = translucent plastic greenhouse)
  effectiveHeightFactor: number; // 1 = flat wall/roof, ~0.72 = curved half-circle tunnel arch
  worldPolygon: Array<{ x: number; y: number }>;
}

export interface StructureShadowProfile {
  isGreenhouseLike: boolean;
  isTranslucent: boolean;
  isTunnelArch: boolean;
  shadeDensity: number;
  effectiveHeightFactor: number;
  lightTransmissionPct: number;
}

export interface ShadowCasterCircle {
  id: string;
  label: string;
  kind: 'fruit_tree' | 'shade_tree';
  cx: number;
  cy: number;
  radiusCm: number;
  heightCm: number;
}

export interface ShadowCasterSegment {
  id: string;
  label: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  heightCm: number;
}

export interface ShadowScene {
  polys: ShadowCasterRectOrPoly[];
  circles: ShadowCasterCircle[];
  segments: ShadowCasterSegment[];
}

export interface VisualShadowShape {
  id: string;
  kind: 'polygon' | 'capsule';
  points?: Array<{ x: number; y: number }>;
  cx?: number;
  cy?: number;
  r1?: number;
  tx?: number;
  ty?: number;
  r2?: number;
  opacity: number;
  isTranslucent?: boolean;
  role?: 'cast' | 'received';
  periodTag?: 'mid' | 'am' | 'pm';
}

export interface PlantingCandidateSpec {
  species: string;
  variety?: string;
  rootstock?: string;
  spacingCm: number;
  heightCm: number;
  sunNeed: SunNeedLevel;
}

export interface AdvisorWeights {
  sunPriority: number; // 0..100 (default high ~70)
  pollinationPriority: number; // 0..100 (default ~30)
}

export interface AdvisorCell {
  x: number;
  y: number;
  stepCm: number;
  valid: boolean;
  score: number; // 0..100
  sunExposurePct: number; // 0..100
  existingTreeShadeImpactPct: number; // 0..100 (how much shade candidate casts on existing trees)
  pollinationScore: number; // 0..100
  bestPollinatorLabel?: string;
  bestPollinatorDistCm?: number;
  rejectReason?: string;
}

export interface AdvisorRecommendation {
  rank: number;
  x: number;
  y: number;
  score: number;
  sunExposurePct: number;
  existingTreeShadeImpactPct: number;
  pollinationScore: number;
  bestPollinatorLabel?: string;
  bestPollinatorDistCm?: number;
  reasons: string[];
  warnings: string[];
}

export interface PlantingAnalysisResult {
  cells: AdvisorCell[];
  recommendations: AdvisorRecommendation[];
  stepCm: number;
  hasCompatiblePollinatorOnTerrain: boolean;
  needsCrossPollination: boolean;
}

export type ShadeRiskLevel = 'none' | 'low' | 'moderate' | 'high' | 'critical';

export type SunPeriodLabel = 'matin' | 'midi' | 'après-midi';

export interface TreeShadeSource {
  id: string;
  label: string;
  kind: 'fruit_tree' | 'shade_tree' | 'building' | 'greenhouse' | 'hedge' | 'fence' | 'wall' | 'border_hedge';
  contributionPct: number;
  heightCm: number;
  distanceCm: number;
  periods: SunPeriodLabel[];
  isTranslucent?: boolean;
}

export interface TreeShadeRiskAssessment {
  treeId: string;
  species: string;
  variety?: string;
  targetHeightCm: number;
  isHeightAuto: boolean;
  sunNeed: SunNeedLevel;
  recommendedMinSunPct: number;
  sunExposurePct: number;
  shadePct: number;
  deficitPct: number;
  periodExposure: {
    morningPct: number;
    noonPct: number;
    afternoonPct: number;
  };
  riskLevel: ShadeRiskLevel;
  riskScore: number;
  riskLabel: string;
  advice: string;
  reasonSummary: string;
  mainSources: TreeShadeSource[];
}

function normalizeText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function getTreeAutoHeightCm(
  species?: string | null,
  rootstock?: string | null,
  spacingCm?: number
): number {
  const rs = normalizeText(rootstock);
  if (rs) {
    if (/\bm9\b|pajam|paradise/.test(rs)) return 240;
    if (/\bm26\b|em26/.test(rs)) return 320;
    if (/\bmm106\b|\bm106\b/.test(rs)) return 420;
    if (/\bmm111\b|\bm111\b|haute[\s-]*tige/.test(rs)) return 560;
    if (/gisela\s*5/.test(rs)) return 290;
    if (/maxma\s*14/.test(rs)) return 440;
    if (/mahaleb|sainte[\s-]*lucie/.test(rs)) return 580;
    if (/ba29|cognassier de provence/.test(rs)) return 360;
    if (/sydo|adams|cognassier d'angers|cognassier d angers/.test(rs)) return 320;
    if (/st[\s-]*julien|saint[\s-]*julien/.test(rs)) return 400;
    if (/myrobolan/.test(rs)) return 520;
    if (/gf\s*677/.test(rs)) return 460;
    if (/montclar/.test(rs)) return 420;
    if (/non greffe|franc de pied/.test(rs)) return 550;
    if (/\bfranc\b/.test(rs)) return 650;
    if (/nain|colonnaire/.test(rs)) return 220;
    if (/demi[\s-]*tige/.test(rs)) return 430;
  }

  const sp = normalizeSpeciesName(species) || normalizeText(species);
  if (/(fraisier)/.test(sp)) return 35;
  if (/(groseillier|cassissier|myrtillier|caseillier|canneberge|airelle)/.test(sp)) return 150;
  if (/(framboisier|murier|mure|ronce)/.test(sp)) return 180;
  if (/(vigne|raisin)/.test(sp)) return 190;
  if (/(goji|camerisier|aronia|argousier|feijoa)/.test(sp)) return 220;
  if (/(kiwi|kiwai)/.test(sp)) return 240;
  if (/(agrumes|citronnier|oranger|mandarinier|yuzu|kumquat|pamplemoussier)/.test(sp)) return 280;
  if (/(cognassier|neflier|amélanchier|amelanchier)/.test(sp)) return 360;
  if (/(pecher|nectarinier|brugnonier)/.test(sp)) return 380;
  if (/(abricotier|noisetier|figuier|grenadier)/.test(sp)) return 420;
  if (/(pommier|poirier|nashi|prunier|mirabellier|quetschier|reineclaude)/.test(sp)) {
    return spacingCm ? Math.max(230, Math.min(650, Math.round(spacingCm * 0.98))) : 400;
  }
  if (/(asiminier)/.test(sp)) return 430;
  if (/(kaki|plaqueminier|amandier|olivier|cerisier|cornouiller|jujubier|sureau)/.test(sp)) {
    return spacingCm ? Math.max(300, Math.min(700, Math.round(spacingCm * 1.05))) : 500;
  }
  if (/(noyer|chataignier|pacanier|pin pignon|murier platane|tilleul)/.test(sp)) return 900;

  return spacingCm ? Math.max(150, Math.round(spacingCm * 1.0)) : 350;
}

export function getTreeHeightInfo(
  tree: any,
  encyclopedia?: any[],
  config?: any[],
  allTrees?: any[]
): { heightCm: number; isAuto: boolean; source?: 'tree' | 'catalog' | 'auto' } {
  const custom = parsePositiveSpacingCm(tree?.heightCm);
  if (custom !== undefined) {
    return { heightCm: custom, isAuto: false, source: 'tree' };
  }

  const spLower = (tree?.species || '').trim().toLowerCase();
  const matchedEnc = encyclopedia?.find(
    (e: any) =>
      (tree?.encyclopediaId && e.id === tree.encyclopediaId) ||
      (spLower && (e.name || '').trim().toLowerCase() === spLower)
  );
  const matchedSpeciesCfg = !matchedEnc && spLower
    ? config?.find((c: any) => c.type === 'plant' && (c.value || '').trim().toLowerCase() === spLower)
    : undefined;

  const parentIds = new Set<string>();
  if (matchedEnc?.id) parentIds.add(matchedEnc.id);
  if (matchedSpeciesCfg?.id) parentIds.add(matchedSpeciesCfg.id);
  if (spLower) parentIds.add(spLower);

  const varLower = (tree?.variety || '').trim().toLowerCase();
  const matchedVar = config?.find(
    (c: any) =>
      c.type === 'variety' &&
      ((tree?.varietyId && c.id === tree.varietyId) ||
        (varLower &&
          (c.value || '').trim().toLowerCase() === varLower &&
          (parentIds.size === 0 || parentIds.has(String(c.parentId || '').toLowerCase()) || parentIds.has(String(c.parentId || '')))))
  );

  let plantingIndex: number | undefined;
  if (matchedVar && allTrees && allTrees.length > 0 && tree?.id) {
    const siblings = allTrees.filter(
      (t: any) =>
        !t.isDeleted &&
        (t.varietyId
          ? t.varietyId === matchedVar.id
          : (t.species || '').trim().toLowerCase() === spLower &&
            (t.variety || '').trim().toLowerCase() === varLower)
    );
    const idx = siblings.findIndex((t: any) => t.id === tree.id);
    if (idx >= 0) plantingIndex = idx;
  }

  const catalogH = resolveVarietyHeightCm({
    speciesHeightCm: matchedEnc?.heightCm,
    variety: matchedVar,
    rootstock: tree?.rootstock,
    plantingIndex,
  });
  if (catalogH !== undefined) {
    return { heightCm: catalogH, isAuto: false, source: 'catalog' };
  }

  const spacing = resolveTreeSpacingCm(tree, encyclopedia, config, allTrees);
  return {
    heightCm: getTreeAutoHeightCm(tree?.species, tree?.rootstock, spacing),
    isAuto: true,
    source: 'auto',
  };
}

export function resolveTreeHeightCm(
  tree: any,
  encyclopedia?: any[],
  config?: any[],
  allTrees?: any[]
): number {
  return getTreeHeightInfo(tree, encyclopedia, config, allTrees).heightCm;
}

export function getStructureDefaultHeightCm(structure: any): number {
  if (!structure) return 0;
  if (structure.isBackground) return 0;
  const type = String(structure.type || '').toLowerCase();
  const label = normalizeText(`${structure.name || ''} ${type}`);
  if (
    type === 'landmark' ||
    type === 'water' ||
    type === 'path' ||
    type === 'vegetable_garden' ||
    type === 'raised_bed' ||
    type === 'bed' ||
    type === 'exclusion_zone'
  ) {
    return 0;
  }
  if (/(allée|allee|chemin|terrasse|dalle|pavage|gravier|parking|eau|bassin|mare|piscine|puits|cuve|potag|carre|jardiniere)/.test(label) && type !== 'building') {
    return 0;
  }
  if (type === 'shade_tree') return 700;
  if (type === 'hedge' || /(haie|brise-vent|arbuste)/.test(label)) return 220;
  if (type === 'fence' || /(cloture|grillage|palissade)/.test(label)) return 160;
  if (/(mur|muret)/.test(label)) return 180;
  if (type === 'greenhouse' || /(serre|tunnel|cabanon|abri|pergola|poulailler)/.test(label)) return 280;
  if (type === 'building' || /(maison|hangar|garage|grange|atelier)/.test(label)) return 580;
  return 250;
}

export function resolveStructureHeightCm(structure: any): number {
  const custom = Number(structure?.heightCm);
  if (Number.isFinite(custom) && custom > 0) return Math.round(custom);
  return getStructureDefaultHeightCm(structure);
}

export function resolveStructureShadowProfile(structure: any): StructureShadowProfile {
  const type = String(structure?.type || '').toLowerCase();
  const label = normalizeText(`${structure?.name || ''} ${type}`);
  const isGreenhouseLike =
    type === 'greenhouse' || /(serre|tunnel|verriere|chassis|marai?ch)/.test(label);
  const isTranslucent =
    typeof structure?.isTranslucent === 'boolean'
      ? structure.isTranslucent
      : isGreenhouseLike;
  const isTunnelArch =
    typeof structure?.isTunnelArch === 'boolean'
      ? structure.isTunnelArch
      : isTranslucent &&
        (type === 'greenhouse' || /(serre|tunnel|arceau|demi[\s-]*cercle|marai?ch)/.test(label)) &&
        !/(verriere|verre|pignon|4\s*pentes)/.test(label);

  // Plastic greenhouse film + hoop ribs typically transmit ~78% of light (~22% shade attenuation)
  const shadeDensity = isTranslucent ? 0.22 : 1.0;
  // Half-circle tunnel peak sits at center axis and curves down toward sides/ends (~72% effective exterior reach)
  const effectiveHeightFactor = isTunnelArch ? 0.72 : 1.0;

  return {
    isGreenhouseLike,
    isTranslucent,
    isTunnelArch,
    shadeDensity,
    effectiveHeightFactor,
    lightTransmissionPct: Math.round((1 - shadeDensity) * 100),
  };
}

export function resolveSpeciesSunNeed(species?: string | null): SunNeedLevel {
  const sp = normalizeSpeciesName(species) || normalizeText(species);
  if (
    /(asiminier|cassissier|groseillier|caseillier|myrtillier|framboisier|camerisier|sureau|noisetier|ronce|murier sauvage|kiwi|kiwai)/.test(
      sp
    )
  ) {
    return 'partial_ok';
  }
  return 'full_sun';
}

export function isVineSpecies(species?: string | null): boolean {
  const s = normalizeText(species);
  return /(vigne|raisin|kiwi|kiwai|actinidia|houblon|passiflore|grimpant)/.test(s);
}

export function computeNearestBorderAngleDeg(
  xCm: number,
  yCm: number,
  terrain: TerrainGeometry
): number | null {
  const edges = getTerrainEdges(terrain);
  if (!edges.length) return null;
  let bestDist = Infinity;
  let bestAngle: number | null = null;
  for (const edge of edges) {
    const t = Math.max(
      0,
      Math.min(edge.lengthCm, (xCm - edge.p1.x) * edge.dirX + (yCm - edge.p1.y) * edge.dirY)
    );
    const projX = edge.p1.x + edge.dirX * t;
    const projY = edge.p1.y + edge.dirY * t;
    const d = Math.hypot(xCm - projX, yCm - projY);
    if (d < bestDist) {
      bestDist = d;
      const rawDeg = (Math.atan2(edge.dirY, edge.dirX) * 180) / Math.PI;
      bestAngle = Math.round(((rawDeg % 180) + 180) % 180) % 180;
    }
  }
  return bestAngle;
}

export function getTerrainEdges(terrain: TerrainGeometry): TerrainEdgeDescriptor[] {
  const pts: Array<{ x: number; y: number }> =
    terrain.shape === 'polygon' && Array.isArray(terrain.points) && terrain.points.length >= 3
      ? terrain.points.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
      : [
          { x: 0, y: 0 },
          { x: Number(terrain.width) || 1000, y: 0 },
          { x: Number(terrain.width) || 1000, y: Number(terrain.height) || 1000 },
          { x: 0, y: Number(terrain.height) || 1000 },
        ];

  // Signed shoelace area: > 0 means clockwise in screen coordinates (x right, y down)
  let signedArea2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    signedArea2 += a.x * b.y - b.x * a.y;
  }
  const isClockwiseScreen = signedArea2 >= 0;

  const isRect = !(terrain.shape === 'polygon' && Array.isArray(terrain.points) && terrain.points.length >= 3);
  const rectLabels = ['Bord haut', 'Bord droit', 'Bord bas', 'Bord gauche'];

  return pts.map((p1, index) => {
    const p2 = pts[(index + 1) % pts.length];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const lengthCm = Math.max(1, Math.hypot(dx, dy));
    const dirX = dx / lengthCm;
    const dirY = dy / lengthCm;

    // For CW in screen coords (x right, y down):
    // edge (1,0) top -> interior is down (0,1), outward is up (0,-1) = (dirY, -dirX)
    const outwardX = isClockwiseScreen ? dirY : -dirY;
    const outwardY = isClockwiseScreen ? -dirX : dirX;

    const metersText = `${(lengthCm / 100).toFixed(2).replace('.', ',')} m`;
    const label = isRect
      ? `Côté ${index + 1} · ${rectLabels[index]} (${metersText})`
      : `Côté ${index + 1} (${metersText})`;

    return {
      index,
      p1,
      p2,
      lengthCm: Math.round(lengthCm),
      dirX,
      dirY,
      outwardX,
      outwardY,
      inwardX: -outwardX,
      inwardY: -outwardY,
      label,
    };
  });
}

export function getStructureWorldPolygon(structure: any): Array<{ x: number; y: number }> {
  const pos = structure?.positions?.[0];
  if (!pos) return [];
  const cx = Number(pos.x) || 0;
  const cy = Number(pos.y) || 0;
  const w = Number(structure.width) || 200;
  const h = Number(structure.height) || 200;
  const rot = structure.type === 'landmark' ? 0 : Number(structure.rotation) || 0;
  const rad = (rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const localPts: Array<{ x: number; y: number }> =
    Array.isArray(structure.shapePoints) && structure.shapePoints.length >= 3
      ? structure.shapePoints
      : [
          { x: -w / 2, y: -h / 2 },
          { x: w / 2, y: -h / 2 },
          { x: w / 2, y: h / 2 },
          { x: -w / 2, y: h / 2 },
        ];

  return localPts.map((pt) => {
    const lx = Number(pt.x) || 0;
    const ly = Number(pt.y) || 0;
    return {
      x: cx + lx * cos - ly * sin,
      y: cy + lx * sin + ly * cos,
    };
  });
}

export function buildShadowScene(params: {
  terrain: TerrainGeometry;
  placedTrees: any[];
  shadeTrees: any[];
  structures: any[];
  borderHedges: BorderHedgeSegment[];
  encyclopedia?: any[];
  config?: any[];
}): ShadowScene {
  const { terrain, placedTrees, shadeTrees, structures, borderHedges, encyclopedia, config } = params;
  const polys: ShadowCasterRectOrPoly[] = [];
  const circles: ShadowCasterCircle[] = [];
  const segments: ShadowCasterSegment[] = [];

  for (const t of placedTrees) {
    if (t.positionX === undefined || t.positionY === undefined) continue;
    const spacing = resolveTreeSpacingCm(t, encyclopedia, config, placedTrees);
    const heightCm = resolveTreeHeightCm(t, encyclopedia, config, placedTrees);
    if (heightCm <= 40) continue;
    circles.push({
      id: t.id,
      label: t.variety ? `${t.species} (${t.variety})` : t.species || 'Arbre',
      kind: 'fruit_tree',
      cx: Number(t.positionX),
      cy: Number(t.positionY),
      radiusCm: Math.max(25, spacing / 2),
      heightCm,
    });
  }

  for (const st of shadeTrees) {
    const pos = st.positions?.[0];
    if (!pos) continue;
    const heightCm = resolveStructureHeightCm(st);
    if (heightCm <= 40) continue;
    const diam = Math.max(80, Number(st.width) || Number(st.height) || 500);
    circles.push({
      id: st.id,
      label: st.name || "Arbre d'ombrage",
      kind: 'shade_tree',
      cx: Number(pos.x),
      cy: Number(pos.y),
      radiusCm: diam / 2,
      heightCm,
    });
  }

  for (const s of structures) {
    if (
      s.type === 'landmark' ||
      s.type === 'exclusion_zone' ||
      s.type === 'shade_tree' ||
      s.isBackground
    ) {
      continue;
    }
    const heightCm = resolveStructureHeightCm(s);
    if (heightCm <= 40) continue;
    const worldPolygon = getStructureWorldPolygon(s);
    if (worldPolygon.length < 3) continue;
    const shadowProfile = resolveStructureShadowProfile(s);
    const kind: ShadowCasterRectOrPoly['kind'] =
      shadowProfile.isTranslucent || shadowProfile.isGreenhouseLike
        ? 'greenhouse'
        : s.type === 'hedge'
          ? 'hedge'
          : s.type === 'fence'
            ? 'fence'
            : 'building';
    polys.push({
      id: s.id,
      label: s.name || 'Élément fixe',
      kind,
      heightCm,
      shadeDensity: shadowProfile.shadeDensity,
      effectiveHeightFactor: shadowProfile.effectiveHeightFactor,
      worldPolygon,
    });
  }

  const edges = getTerrainEdges(terrain);
  for (const seg of borderHedges) {
    if (!seg || (Number(seg.heightCm) || 0) <= 40) continue;
    const edge = edges[seg.edgeIndex];
    if (!edge) continue;
    const start = Math.max(0, Math.min(edge.lengthCm, Number(seg.startCm) || 0));
    const end = Math.max(start, Math.min(edge.lengthCm, Number(seg.endCm) || edge.lengthCm));
    if (end - start < 10) continue;
    const borderKindLabel =
      seg.kind === 'wall' ? 'Mur' : seg.kind === 'trellis' ? 'Palissage' : 'Haie';
    segments.push({
      id: seg.id,
      label: seg.name || `${borderKindLabel} ${edge.label}`,
      ax: edge.p1.x + edge.dirX * start,
      ay: edge.p1.y + edge.dirY * start,
      bx: edge.p1.x + edge.dirX * end,
      by: edge.p1.y + edge.dirY * end,
      heightCm: Number(seg.heightCm),
    });
  }

  return { polys, circles, segments };
}

interface SunSample {
  bearingOffsetDeg: number; // 0 = shadow points North (sun in South)
  lengthRatio: number;
  weight: number;
}

const SUN_SAMPLES: SunSample[] = [
  { bearingOffsetDeg: 0, lengthRatio: 0.95, weight: 0.5 }, // Midi (soleil plein Sud -> ombre vers Nord)
  { bearingOffsetDeg: -42, lengthRatio: 1.35, weight: 0.25 }, // Matin (soleil Sud-Est -> ombre vers NO)
  { bearingOffsetDeg: 42, lengthRatio: 1.35, weight: 0.25 }, // Après-midi (soleil Sud-Ouest -> ombre vers NE)
];

function getShadowVector(northAngleDeg: number, sample: SunSample, heightCm: number): { vx: number; vy: number; ux: number; uy: number; len: number } {
  // Compass in Orchard: North vector has screen angle = northAngleDeg clockwise from up (0, -1)
  const rad = ((northAngleDeg + sample.bearingOffsetDeg) * Math.PI) / 180;
  const ux = Math.sin(rad);
  const uy = -Math.cos(rad);
  const len = Math.max(0, heightCm * sample.lengthRatio);
  return { vx: ux * len, vy: uy * len, ux, uy, len };
}

function isPointInQuad(
  px: number,
  py: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number }
): boolean {
  return isPointInLocalPolygon(px, py, [a, b, c, d], 1);
}

function computeCanopyImmersion(
  shadowHeightCm: number,
  targetHeightCm: number
): number {
  if (targetHeightCm <= 20) {
    return shadowHeightCm > 25 ? 1 : 0;
  }
  const canopyBottom = targetHeightCm * 0.28;
  if (shadowHeightCm <= canopyBottom) return 0;
  const canopySpan = Math.max(40, targetHeightCm - canopyBottom);
  return Math.max(0, Math.min(1, (shadowHeightCm - canopyBottom) / canopySpan));
}

function computeQuadProjFraction(
  px: number,
  py: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
  vx: number,
  vy: number,
  ux: number,
  uy: number,
  fullLen: number
): number {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const det = ex * vy - ey * vx;
  if (Math.abs(det) > 1e-4) {
    const t = (ex * (py - a.y) - ey * (px - a.x)) / det;
    return Math.max(0, Math.min(1, t));
  }
  const dx = px - (a.x + b.x) / 2;
  const dy = py - (a.y + b.y) / 2;
  return Math.max(0, Math.min(1, (dx * ux + dy * uy) / Math.max(1, fullLen)));
}

function computePolygonShadowStrengthDetailed(
  px: number,
  py: number,
  poly: ShadowCasterRectOrPoly,
  northAngleDeg: number,
  sample: SunSample,
  targetHeightCm: number
): { strength: number; distanceCm: number } {
  const density = poly.shadeDensity ?? 1;
  if (density <= 0.01) return { strength: 0, distanceCm: 0 };
  const effectiveCasterH = poly.heightCm * (poly.effectiveHeightFactor ?? 1);
  if (effectiveCasterH <= 30) return { strength: 0, distanceCm: 0 };
  if (targetHeightCm > 20 && effectiveCasterH <= targetHeightCm * 0.28) {
    return { strength: 0, distanceCm: 0 };
  }
  const { vx, vy, ux, uy, len: fullLen } = getShadowVector(northAngleDeg, sample, effectiveCasterH);
  if (fullLen <= 10) return { strength: 0, distanceCm: 0 };

  const pts = poly.worldPolygon;
  if (isPointInLocalPolygon(px, py, pts, 0)) {
    const immersion = computeCanopyImmersion(effectiveCasterH, targetHeightCm);
    return { strength: immersion * density, distanceCm: 0 };
  }

  let bestStrength = 0;
  let bestDistance = 0;

  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const aTip = { x: a.x + vx, y: a.y + vy };
    const bTip = { x: b.x + vx, y: b.y + vy };
    if (isPointInQuad(px, py, a, b, bTip, aTip)) {
      const proj = computeQuadProjFraction(px, py, a, b, vx, vy, ux, uy, fullLen);
      const shadowHeightAtTarget = effectiveCasterH * (1 - proj);
      const immersion = computeCanopyImmersion(shadowHeightAtTarget, targetHeightCm);
      const strength = immersion * density * (1 - 0.12 * proj);
      if (strength > bestStrength) {
        bestStrength = strength;
        bestDistance = Math.round(proj * fullLen);
      }
    }
  }
  return { strength: bestStrength, distanceCm: bestDistance };
}

function computePolygonShadowStrengthAt(
  px: number,
  py: number,
  poly: ShadowCasterRectOrPoly,
  northAngleDeg: number,
  sample: SunSample,
  targetHeightCm: number
): number {
  return computePolygonShadowStrengthDetailed(px, py, poly, northAngleDeg, sample, targetHeightCm).strength;
}

function computeSegmentShadowStrengthDetailed(
  px: number,
  py: number,
  seg: ShadowCasterSegment,
  northAngleDeg: number,
  sample: SunSample,
  targetHeightCm: number
): { strength: number; distanceCm: number } {
  if (seg.heightCm <= 30) return { strength: 0, distanceCm: 0 };
  if (targetHeightCm > 20 && seg.heightCm <= targetHeightCm * 0.28) {
    return { strength: 0, distanceCm: 0 };
  }
  const { vx, vy, ux, uy, len: fullLen } = getShadowVector(northAngleDeg, sample, seg.heightCm);
  if (fullLen <= 10) return { strength: 0, distanceCm: 0 };
  const a = { x: seg.ax, y: seg.ay };
  const b = { x: seg.bx, y: seg.by };
  const aTip = { x: seg.ax + vx, y: seg.ay + vy };
  const bTip = { x: seg.bx + vx, y: seg.by + vy };
  if (isPointInQuad(px, py, a, b, bTip, aTip)) {
    const proj = computeQuadProjFraction(px, py, a, b, vx, vy, ux, uy, fullLen);
    const shadowHeightAtTarget = seg.heightCm * (1 - proj);
    const immersion = computeCanopyImmersion(shadowHeightAtTarget, targetHeightCm);
    return {
      strength: immersion * (1 - 0.12 * proj),
      distanceCm: Math.round(proj * fullLen),
    };
  }
  return { strength: 0, distanceCm: 0 };
}

function computeSegmentShadowStrengthAt(
  px: number,
  py: number,
  seg: ShadowCasterSegment,
  northAngleDeg: number,
  sample: SunSample,
  targetHeightCm: number
): number {
  return computeSegmentShadowStrengthDetailed(px, py, seg, northAngleDeg, sample, targetHeightCm).strength;
}

function computeCircleShadowStrengthDetailed(
  px: number,
  py: number,
  circle: ShadowCasterCircle,
  northAngleDeg: number,
  sample: SunSample,
  targetHeightCm: number
): { strength: number; distanceCm: number } {
  if (circle.heightCm <= 35) return { strength: 0, distanceCm: 0 };
  if (targetHeightCm > 20 && circle.heightCm <= targetHeightCm * 0.28) {
    return { strength: 0, distanceCm: 0 };
  }
  const { vx, vy, len: fullLen } = getShadowVector(northAngleDeg, sample, circle.heightCm);
  if (fullLen <= 10) return { strength: 0, distanceCm: 0 };

  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1) return { strength: 0, distanceCm: 0 };
  const dx = px - circle.cx;
  const dy = py - circle.cy;
  const t = (dx * vx + dy * vy) / lenSq;
  if (t < -0.05 || t > 1.02) return { strength: 0, distanceCm: 0 };
  const clampedT = Math.max(0, Math.min(1, t));
  const closestX = circle.cx + clampedT * vx;
  const closestY = circle.cy + clampedT * vy;
  const dist = Math.hypot(px - closestX, py - closestY);
  const effectiveR = circle.radiusCm * (1 - 0.14 * clampedT);
  if (dist > effectiveR) return { strength: 0, distanceCm: 0 };

  const shadowHeightAtTarget = circle.heightCm * (1 - clampedT);
  const immersion = computeCanopyImmersion(shadowHeightAtTarget, targetHeightCm);
  if (immersion <= 0) return { strength: 0, distanceCm: 0 };

  const crownDensity = circle.kind === 'shade_tree' ? 0.90 : 0.80;
  return {
    strength: immersion * crownDensity * (1 - 0.14 * clampedT),
    distanceCm: Math.round(Math.hypot(dx, dy)),
  };
}

function computeCircleShadowStrengthAt(
  px: number,
  py: number,
  circle: ShadowCasterCircle,
  northAngleDeg: number,
  sample: SunSample,
  targetHeightCm: number
): number {
  return computeCircleShadowStrengthDetailed(px, py, circle, northAngleDeg, sample, targetHeightCm).strength;
}

export function evaluatePointSunExposure(
  px: number,
  py: number,
  scene: ShadowScene,
  northAngleDeg: number,
  candidateHeightCm: number
): number {
  let totalShade = 0;

  for (const sample of SUN_SAMPLES) {
    let maxShadeThisSample = 0;

    for (const poly of scene.polys) {
      const s = computePolygonShadowStrengthAt(px, py, poly, northAngleDeg, sample, candidateHeightCm);
      if (s > maxShadeThisSample) maxShadeThisSample = s;
      if (maxShadeThisSample >= 0.99) break;
    }

    if (maxShadeThisSample < 0.99) {
      for (const seg of scene.segments) {
        const s = computeSegmentShadowStrengthAt(px, py, seg, northAngleDeg, sample, candidateHeightCm);
        if (s > maxShadeThisSample) maxShadeThisSample = s;
        if (maxShadeThisSample >= 0.99) break;
      }
    }

    if (maxShadeThisSample < 0.99) {
      for (const circ of scene.circles) {
        const s = computeCircleShadowStrengthAt(px, py, circ, northAngleDeg, sample, candidateHeightCm);
        if (s > maxShadeThisSample) maxShadeThisSample = s;
        if (maxShadeThisSample >= 0.99) break;
      }
    }

    totalShade += sample.weight * maxShadeThisSample;
  }

  return Math.max(0, Math.min(100, Math.round((1 - totalShade) * 100)));
}

export function buildVisualShadowShapes(
  scene: ShadowScene,
  northAngleDeg: number
): VisualShadowShape[] {
  const shapes: VisualShadowShape[] = [];
  // Draw midday primary shadow + lighter morning/afternoon extensions
  const renderSamples: Array<{ sample: SunSample; opacity: number; tag: string }> = [
    { sample: SUN_SAMPLES[0], opacity: 0.16, tag: 'mid' },
    { sample: SUN_SAMPLES[1], opacity: 0.08, tag: 'am' },
    { sample: SUN_SAMPLES[2], opacity: 0.08, tag: 'pm' },
  ];

  for (const { sample, opacity, tag } of renderSamples) {
    for (const poly of scene.polys) {
      const effectiveH = poly.heightCm * (poly.effectiveHeightFactor ?? 1);
      const { vx, vy } = getShadowVector(northAngleDeg, sample, effectiveH);
      const isTranslucent = (poly.shadeDensity ?? 1) < 0.99;
      const visOpacity = isTranslucent ? Math.max(0.035, opacity * 0.32) : opacity;
      const pts = poly.worldPolygon;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        shapes.push({
          id: `sh-p-${poly.id}-${tag}-${i}`,
          kind: 'polygon',
          points: [a, b, { x: b.x + vx, y: b.y + vy }, { x: a.x + vx, y: a.y + vy }],
          opacity: visOpacity,
          isTranslucent,
        });
      }
    }

    for (const seg of scene.segments) {
      const { vx, vy } = getShadowVector(northAngleDeg, sample, seg.heightCm);
      shapes.push({
        id: `sh-seg-${seg.id}-${tag}`,
        kind: 'polygon',
        points: [
          { x: seg.ax, y: seg.ay },
          { x: seg.bx, y: seg.by },
          { x: seg.bx + vx, y: seg.by + vy },
          { x: seg.ax + vx, y: seg.ay + vy },
        ],
        opacity,
      });
    }

    for (const circ of scene.circles) {
      const { vx, vy } = getShadowVector(northAngleDeg, sample, circ.heightCm);
      shapes.push({
        id: `sh-c-${circ.id}-${tag}`,
        kind: 'capsule',
        cx: circ.cx,
        cy: circ.cy,
        r1: circ.radiusCm,
        tx: circ.cx + vx,
        ty: circ.cy + vy,
        r2: circ.radiusCm * 0.84,
        opacity,
      });
    }
  }

  return shapes;
}

export function analyzePlantingLocations(params: {
  terrain: TerrainGeometry;
  northAngleDeg: number;
  candidate: PlantingCandidateSpec;
  placedTrees: any[];
  shadeTrees: any[];
  blockingStructures: any[];
  exclusionZones: any[];
  borderHedges: BorderHedgeSegment[];
  encyclopedia?: any[];
  config?: any[];
  weights?: AdvisorWeights;
}): PlantingAnalysisResult {
  const {
    terrain,
    northAngleDeg,
    candidate,
    placedTrees,
    shadeTrees,
    blockingStructures,
    exclusionZones,
    borderHedges,
    encyclopedia,
    config,
    weights = { sunPriority: 70, pollinationPriority: 30 },
  } = params;

  const bbox = getTerrainBoundingBox(terrain);
  const spanW = Math.max(100, bbox.maxX - bbox.minX);
  const spanH = Math.max(100, bbox.maxY - bbox.minY);
  // Adaptive step targeting ~1400-2200 sample cells max for crisp & instant responsiveness
  const areaCm2 = spanW * spanH;
  const targetCells = 1500;
  const rawStep = Math.sqrt(areaCm2 / targetCells);
  const stepCm = Math.max(40, Math.min(140, Math.round(rawStep / 10) * 10 || 50));

  const candRadiusCm = Math.max(20, (Number(candidate.spacingCm) || 200) / 2);
  const candHeightCm = Math.max(30, Number(candidate.heightCm) || 350);

  const shadowScene = buildShadowScene({
    terrain,
    placedTrees,
    shadeTrees,
    structures: blockingStructures,
    borderHedges,
    encyclopedia,
    config,
  });

  // Precompute existing fruit tree metrics for fast checks
  const existingTreeMetrics = placedTrees
    .filter((t) => t.positionX !== undefined && t.positionY !== undefined)
    .map((t) => {
      const r = resolveTreeSpacingCm(t, encyclopedia, config, placedTrees) / 2;
      const h = resolveTreeHeightCm(t, encyclopedia, config, placedTrees);
      const sunNeed = resolveSpeciesSunNeed(t.species);
      return {
        id: t.id,
        x: Number(t.positionX),
        y: Number(t.positionY),
        radiusCm: r,
        heightCm: h,
        sunNeed,
        label: t.variety ? `${t.species} (${t.variety})` : t.species || 'Arbre',
      };
    });

  const shadeTreeMetrics = shadeTrees
    .filter((st) => st.positions?.[0])
    .map((st) => ({
      id: st.id,
      x: Number(st.positions[0].x),
      y: Number(st.positions[0].y),
      radiusCm: Math.max(40, (Number(st.width) || Number(st.height) || 500) / 2),
      label: st.name || "Arbre d'ombrage",
    }));

  const candidateDummyTree = {
    id: '__candidate_probe__',
    species: candidate.species,
    variety: candidate.variety || '',
    rootstock: candidate.rootstock || '',
    spacing: candidate.spacingCm,
    heightCm: candHeightCm,
  };
  const candProfile = getTreePollinationProfile(candidateDummyTree, config, encyclopedia);
  const needsCrossPollination = candProfile.needsCrossPollinator;
  const prePoll = analyzeOrchardPollinationForTree(
    { ...candidateDummyTree, positionX: 0, positionY: 0 },
    placedTrees,
    config,
    encyclopedia
  );
  const hasCompatiblePollinatorOnTerrain = prePoll.pollinatedBy.length > 0;

  // Compatible donor trees for fast spatial pollination check at each grid cell
  const compatibleDonors = prePoll.pollinatedBy.map((lnk) => ({
    id: lnk.otherTreeId,
    label: lnk.otherTree.variety
      ? `${lnk.otherTree.species} (${lnk.otherTree.variety})`
      : lnk.otherTree.species || 'Pollinisateur',
    x: Number(lnk.otherTree.positionX) || 0,
    y: Number(lnk.otherTree.positionY) || 0,
    optCm: lnk.optimalDistanceCm,
    goodCm: lnk.goodDistanceCm,
    maxCm: lnk.maxDistanceCm,
    timingBonus: lnk.timingOverlap === 'exact' ? 1 : 0.82,
    mutual: lnk.direction === 'mutual',
  }));

  const cells: AdvisorCell[] = [];

  for (let y = bbox.minY + stepCm / 2; y <= bbox.maxY - stepCm / 4; y += stepCm) {
    for (let x = bbox.minX + stepCm / 2; x <= bbox.maxX - stepCm / 4; x += stepCm) {
      // Zero forced border margin ("pas de marge minimale"): trunk inside terrain is valid
      if (!isPointInsideTerrain(x, y, terrain, 0)) continue;

      let rejectReason: string | undefined;

      // 1. Check exclusion zones (circular canopy reservation or polygon/rectangle)
      for (const ez of exclusionZones) {
        const pos = ez.positions?.[0];
        if (!pos) continue;
        if (ez.isCircular) {
          const r = Math.max(10, (Number(ez.width) || Number(ez.height) || 200) / 2);
          if (Math.hypot(x - (Number(pos.x) || 0), y - (Number(pos.y) || 0)) <= r + 2) {
            rejectReason = `Zone d'exclusion : ${ez.name || 'Zone interdite'}`;
            break;
          }
        } else {
          const dist = getStructureDistanceFromPoint(
            x,
            y,
            Number(pos.x) || 0,
            Number(pos.y) || 0,
            Number(ez.width) || 200,
            Number(ez.height) || 200,
            'edge',
            Number(ez.rotation) || 0,
            ez.shapePoints
          );
          if (dist <= 2) {
            rejectReason = `Zone d'exclusion : ${ez.name || 'Zone interdite'}`;
            break;
          }
        }
      }

      // 2. Check fixed blocking structures (buildings, water, paths...)
      if (!rejectReason) {
        for (const st of blockingStructures) {
          if (st.type === 'landmark' || st.isBackground) continue;
          const pos = st.positions?.[0];
          if (!pos) continue;
          const dist = getStructureDistanceFromPoint(
            x,
            y,
            Number(pos.x) || 0,
            Number(pos.y) || 0,
            Number(st.width) || 200,
            Number(st.height) || 200,
            'edge',
            Number(st.rotation) || 0,
            st.shapePoints
          );
          const isWaterOrBuilding = st.type === 'building' || st.type === 'water';
          const minBodyClearance = isWaterOrBuilding ? Math.min(35, candRadiusCm * 0.28) : 5;
          if (dist < minBodyClearance) {
            rejectReason = `Trop proche de « ${st.name || 'Élément fixe'} »`;
            break;
          }
        }
      }

      // 3. Check canopy overlap with existing fruit trees
      if (!rejectReason) {
        for (const t of existingTreeMetrics) {
          const dist = Math.hypot(x - t.x, y - t.y);
          if (dist < candRadiusCm + t.radiusCm - 5) {
            rejectReason = `Chevauchement d'envergure avec ${t.label}`;
            break;
          }
        }
      }

      // 4. Check canopy overlap with shade / non-fruit trees
      if (!rejectReason) {
        for (const st of shadeTreeMetrics) {
          const dist = Math.hypot(x - st.x, y - st.y);
          if (dist < candRadiusCm + st.radiusCm - 5) {
            rejectReason = `Sous la couronne de ${st.label}`;
            break;
          }
        }
      }

      if (rejectReason) {
        cells.push({
          x: Math.round(x),
          y: Math.round(y),
          stepCm,
          valid: false,
          score: 0,
          sunExposurePct: 0,
          existingTreeShadeImpactPct: 0,
          pollinationScore: 0,
          rejectReason,
        });
        continue;
      }

      // Evaluate Sun exposure AT this spot
      const sunExposurePct = evaluatePointSunExposure(
        x,
        y,
        shadowScene,
        northAngleDeg,
        candHeightCm
      );

      // Evaluate shade cast BY candidate tree ONTO existing fruit trees to its North
      const candidateCircle: ShadowCasterCircle = {
        id: '__cand__',
        label: candidate.species,
        kind: 'fruit_tree',
        cx: x,
        cy: y,
        radiusCm: candRadiusCm,
        heightCm: candHeightCm,
      };
      let worstExistingShade = 0;
      for (const et of existingTreeMetrics) {
        // Quick bounding check before projecting samples
        const maxReach = candHeightCm * 1.45 + candRadiusCm + 20;
        if (Math.hypot(et.x - x, et.y - y) > maxReach) continue;
        let treeShade = 0;
        for (const sample of SUN_SAMPLES) {
          treeShade +=
            sample.weight *
            computeCircleShadowStrengthAt(et.x, et.y, candidateCircle, northAngleDeg, sample, et.heightCm);
        }
        const weighted = treeShade * (et.sunNeed === 'full_sun' ? 1.0 : 0.45);
        if (weighted > worstExistingShade) worstExistingShade = weighted;
      }
      const existingTreeShadeImpactPct = Math.min(100, Math.round(worstExistingShade * 100));

      // Compute Sun score (0..100)
      let rawSunScore = sunExposurePct;
      if (candidate.sunNeed === 'partial_ok') {
        // Tolerates light/moderate shade; sweet spot 45%-95%, slight dip only below 30%
        rawSunScore =
          sunExposurePct >= 40
            ? 85 + Math.round((Math.min(95, sunExposurePct) - 40) * 0.27)
            : Math.round(sunExposurePct * 2.1);
      }
      const sunScore = Math.max(0, Math.min(100, rawSunScore - Math.round(existingTreeShadeImpactPct * 0.85)));

      // Compute Pollination score (0..100)
      let pollinationScore = 75; // neutral if self-fertile or none needed
      let bestPollinatorLabel: string | undefined;
      let bestPollinatorDistCm: number | undefined;
      if (compatibleDonors.length > 0) {
        let bestPoll = 0;
        for (const donor of compatibleDonors) {
          const d = Math.hypot(x - donor.x, y - donor.y);
          let distPts = 20;
          if (d <= donor.optCm) {
            distPts = 100 - (d / Math.max(1, donor.optCm)) * 12;
          } else if (d <= donor.goodCm) {
            distPts = 88 - ((d - donor.optCm) / Math.max(1, donor.goodCm - donor.optCm)) * 28;
          } else if (d <= donor.maxCm) {
            distPts = 60 - ((d - donor.goodCm) / Math.max(1, donor.maxCm - donor.goodCm)) * 35;
          } else {
            distPts = Math.max(8, 25 - ((d - donor.maxCm) / 3000) * 17);
          }
          const pts = distPts * donor.timingBonus + (donor.mutual ? 4 : 0);
          if (pts > bestPoll) {
            bestPoll = pts;
            bestPollinatorLabel = donor.label;
            bestPollinatorDistCm = Math.round(d);
          }
        }
        pollinationScore = Math.max(0, Math.min(100, Math.round(bestPoll)));
      } else if (needsCrossPollination) {
        pollinationScore = 35;
      } else {
        pollinationScore = 88;
      }

      const wSun = Math.max(1, weights.sunPriority);
      const wPoll = Math.max(0, weights.pollinationPriority);
      const wTotal = wSun + wPoll;
      const finalScore = Math.max(
        1,
        Math.min(100, Math.round((sunScore * wSun + pollinationScore * wPoll) / wTotal))
      );

      cells.push({
        x: Math.round(x),
        y: Math.round(y),
        stepCm,
        valid: true,
        score: finalScore,
        sunExposurePct,
        existingTreeShadeImpactPct,
        pollinationScore,
        bestPollinatorLabel,
        bestPollinatorDistCm,
      });
    }
  }

  // Pick top 5 distinct well-spaced recommendations
  const validSorted = cells
    .filter((c) => c.valid)
    .sort((a, b) => b.score - a.score || b.sunExposurePct - a.sunExposurePct);

  const minRecSeparation = Math.max(180, Math.round(candRadiusCm * 1.45));
  const picked: AdvisorCell[] = [];
  for (const cell of validSorted) {
    if (picked.length >= 5) break;
    const tooClose = picked.some(
      (p) => Math.hypot(cell.x - p.x, cell.y - p.y) < minRecSeparation
    );
    if (!tooClose) {
      picked.push(cell);
    }
  }

  const recommendations: AdvisorRecommendation[] = picked.map((c, idx) => {
    const reasons: string[] = [];
    const warnings: string[] = [];

    if (c.sunExposurePct >= 85) {
      reasons.push(`Très bon ensoleillement (${c.sunExposurePct}%)`);
    } else if (c.sunExposurePct >= 60) {
      reasons.push(`Ensoleillement correct (${c.sunExposurePct}%)`);
    } else if (candidate.sunNeed === 'partial_ok') {
      reasons.push(`Mi-ombre adaptée à cette espèce (${c.sunExposurePct}% soleil)`);
    } else {
      warnings.push(`Ombre marquée au Sud (${c.sunExposurePct}% soleil)`);
    }

    if (c.existingTreeShadeImpactPct <= 10) {
      reasons.push("N'ombre aucun arbre existant");
    } else if (c.existingTreeShadeImpactPct >= 30) {
      warnings.push(`Risque d'ombrager un fruitier au Nord (-${c.existingTreeShadeImpactPct}%)`);
    }

    if (c.bestPollinatorLabel && c.bestPollinatorDistCm !== undefined) {
      const m = (c.bestPollinatorDistCm / 100).toFixed(1).replace('.', ',');
      if (c.pollinationScore >= 85) {
        reasons.push(`Pollinisation optimale avec ${c.bestPollinatorLabel} (${m} m)`);
      } else if (c.pollinationScore >= 60) {
        reasons.push(`Pollinisation proche : ${c.bestPollinatorLabel} (${m} m)`);
      } else {
        warnings.push(`Pollinisateur éloigné : ${c.bestPollinatorLabel} (${m} m)`);
      }
    } else if (!needsCrossPollination) {
      reasons.push('Variété autofertile (autonome en pollinisation)');
    } else if (!hasCompatiblePollinatorOnTerrain) {
      warnings.push('Aucun pollinisateur compatible encore présent sur le terrain');
    }

    return {
      rank: idx + 1,
      x: c.x,
      y: c.y,
      score: c.score,
      sunExposurePct: c.sunExposurePct,
      existingTreeShadeImpactPct: c.existingTreeShadeImpactPct,
      pollinationScore: c.pollinationScore,
      bestPollinatorLabel: c.bestPollinatorLabel,
      bestPollinatorDistCm: c.bestPollinatorDistCm,
      reasons,
      warnings,
    };
  });

  return {
    cells,
    recommendations,
    stepCm,
    hasCompatiblePollinatorOnTerrain,
    needsCrossPollination,
  };
}

export function shadeRiskLevelRank(level: ShadeRiskLevel): number {
  switch (level) {
    case 'critical':
      return 4;
    case 'high':
      return 3;
    case 'moderate':
      return 2;
    case 'low':
      return 1;
    default:
      return 0;
  }
}

function formatMetersShort(cm: number): string {
  return `${(cm / 100).toFixed(1).replace('.', ',')} m`;
}

export function assessOrchardShadeRisks(params: {
  placedTrees: any[];
  shadowScene: ShadowScene;
  northAngleDeg: number;
  encyclopedia?: any[];
  config?: any[];
}): TreeShadeRiskAssessment[] {
  const { placedTrees, shadowScene, northAngleDeg, encyclopedia, config } = params;
  const results: TreeShadeRiskAssessment[] = [];

  const periodNames: SunPeriodLabel[] = ['midi', 'matin', 'après-midi'];

  for (const tree of placedTrees) {
    if (tree.positionX === undefined || tree.positionY === undefined) continue;
    const tx = Number(tree.positionX);
    const ty = Number(tree.positionY);
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue;

    const heightInfo = getTreeHeightInfo(tree, encyclopedia, config, placedTrees);
    const targetHeightCm = heightInfo.heightCm;
    const isHeightAuto = heightInfo.isAuto;
    const canopyBottomCm = Math.round(targetHeightCm * 0.28);
    const sunNeed = resolveSpeciesSunNeed(tree.species);
    const recommendedMinSunPct = sunNeed === 'full_sun' ? 75 : 50;

    let totalShade = 0;
    const sampleShadeRates = [0, 0, 0]; // 0: midi, 1: matin, 2: après-midi
    const sourceTotals = new Map<
      string,
      {
        id: string;
        label: string;
        kind: TreeShadeSource['kind'];
        total: number;
        heightCm: number;
        minDistanceCm: number;
        periods: Set<SunPeriodLabel>;
        isTranslucent?: boolean;
      }
    >();

    for (let sampleIdx = 0; sampleIdx < SUN_SAMPLES.length; sampleIdx++) {
      const sample = SUN_SAMPLES[sampleIdx];
      const periodLabel = periodNames[sampleIdx] || 'midi';
      let maxShadeThisSample = 0;

      for (const poly of shadowScene.polys) {
        const res = computePolygonShadowStrengthDetailed(tx, ty, poly, northAngleDeg, sample, targetHeightCm);
        if (res.strength > 0.01) {
          const effectiveH = Math.round(poly.heightCm * (poly.effectiveHeightFactor ?? 1));
          const prev = sourceTotals.get(`poly:${poly.id}`);
          const add = sample.weight * res.strength;
          if (prev) {
            prev.total += add;
            prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
            prev.periods.add(periodLabel);
          } else {
            sourceTotals.set(`poly:${poly.id}`, {
              id: poly.id,
              label: poly.label,
              kind: poly.kind,
              total: add,
              heightCm: effectiveH,
              minDistanceCm: res.distanceCm,
              periods: new Set([periodLabel]),
              isTranslucent: (poly.shadeDensity ?? 1) < 0.99,
            });
          }
        }
        if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
      }

      for (const seg of shadowScene.segments) {
        const res = computeSegmentShadowStrengthDetailed(tx, ty, seg, northAngleDeg, sample, targetHeightCm);
        if (res.strength > 0.01) {
          const prev = sourceTotals.get(`seg:${seg.id}`);
          const add = sample.weight * res.strength;
          if (prev) {
            prev.total += add;
            prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
            prev.periods.add(periodLabel);
          } else {
            sourceTotals.set(`seg:${seg.id}`, {
              id: seg.id,
              label: seg.label,
              kind: 'border_hedge',
              total: add,
              heightCm: Math.round(seg.heightCm),
              minDistanceCm: res.distanceCm,
              periods: new Set([periodLabel]),
            });
          }
        }
        if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
      }

      for (const circ of shadowScene.circles) {
        if (circ.id === tree.id) continue; // Do not shade oneself
        const res = computeCircleShadowStrengthDetailed(tx, ty, circ, northAngleDeg, sample, targetHeightCm);
        if (res.strength > 0.01) {
          const prev = sourceTotals.get(`circ:${circ.id}`);
          const add = sample.weight * res.strength;
          if (prev) {
            prev.total += add;
            prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
            prev.periods.add(periodLabel);
          } else {
            sourceTotals.set(`circ:${circ.id}`, {
              id: circ.id,
              label: circ.label,
              kind: circ.kind,
              total: add,
              heightCm: Math.round(circ.heightCm),
              minDistanceCm: res.distanceCm,
              periods: new Set([periodLabel]),
            });
          }
        }
        if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
      }

      const clampedSampleShade = Math.min(1, maxShadeThisSample);
      sampleShadeRates[sampleIdx] = clampedSampleShade;
      totalShade += sample.weight * clampedSampleShade;
    }

    const sunExposurePct = Math.max(0, Math.min(100, Math.round((1 - totalShade) * 100)));
    const shadePct = 100 - sunExposurePct;
    const deficitPct = Math.max(0, recommendedMinSunPct - sunExposurePct);

    const periodExposure = {
      morningPct: Math.max(0, Math.min(100, Math.round((1 - sampleShadeRates[1]) * 100))),
      noonPct: Math.max(0, Math.min(100, Math.round((1 - sampleShadeRates[0]) * 100))),
      afternoonPct: Math.max(0, Math.min(100, Math.round((1 - sampleShadeRates[2]) * 100))),
    };

    let riskLevel: ShadeRiskLevel = 'none';
    let riskLabel = 'Exposition optimale';
    let advice = "Ensoleillement bien adapté aux besoins de l'espèce.";

    if (sunNeed === 'full_sun') {
      if (sunExposurePct < 38) {
        riskLevel = 'critical';
        riskLabel = 'Risque critique';
        advice = "Ombre excessive pour un fruitier de plein soleil : déplacement fortement conseillé.";
      } else if (sunExposurePct < 55) {
        riskLevel = 'high';
        riskLabel = 'Risque élevé';
        advice = "Manque marqué de soleil : production et maturation risquent d'être réduites. Envisager un déplacement.";
      } else if (sunExposurePct < 70) {
        riskLevel = 'moderate';
        riskLabel = 'Risque modéré';
        advice = "Exposition un peu juste (mi-ombre) : surveiller la taille des voisins au Sud ou décaler légèrement.";
      } else if (sunExposurePct < 82) {
        riskLevel = 'low';
        riskLabel = 'Ombre légère';
        advice = "Légère ombre passagère sur la journée, globalement satisfaisant.";
      }
    } else {
      if (sunExposurePct < 20) {
        riskLevel = 'critical';
        riskLabel = 'Risque critique';
        advice = "Ombre quasi permanente même pour une espèce tolérant la mi-ombre : déplacement conseillé.";
      } else if (sunExposurePct < 33) {
        riskLevel = 'high';
        riskLabel = 'Risque élevé';
        advice = "Trop peu de lumière directe : croissance et mise à fruit risquent d'être freinées.";
      } else if (sunExposurePct < 46) {
        riskLevel = 'moderate';
        riskLabel = 'Risque modéré';
        advice = "Mi-ombre dense : à surveiller si les arbres ou haies au Sud prennent de l'ampleur.";
      } else if (sunExposurePct < 60) {
        riskLevel = 'low';
        riskLabel = 'Mi-ombre douce';
        advice = "Mi-ombre confortable pour cette espèce.";
      } else {
        riskLabel = 'Exposition adaptée';
      }
    }

    const periodOrder: Record<SunPeriodLabel, number> = { matin: 0, midi: 1, 'après-midi': 2 };
    const mainSources: TreeShadeSource[] = Array.from(sourceTotals.values())
      .map((src) => ({
        id: src.id,
        label: src.label,
        kind: src.kind,
        contributionPct: Math.min(100, Math.round(src.total * 100)),
        heightCm: src.heightCm,
        distanceCm: src.minDistanceCm,
        periods: Array.from(src.periods).sort((a, b) => periodOrder[a] - periodOrder[b]),
        isTranslucent: src.isTranslucent,
      }))
      .filter((s) => s.contributionPct >= 3)
      .sort((a, b) => b.contributionPct - a.contributionPct)
      .slice(0, 4);

    // Build explicit human-readable explanation of WHY this rating occurred
    const treeHeightTxt = formatMetersShort(targetHeightCm);
    const canopyBandTxt = `${formatMetersShort(canopyBottomCm)} → ${treeHeightTxt}`;
    let reasonSummary = '';

    if (mainSources.length === 0) {
      reasonSummary = `Arbre de ${treeHeightTxt} (${isHeightAuto ? 'hauteur auto' : 'hauteur manuelle'}, couronne ${canopyBandTxt}) : aucun obstacle au Sud ne vient intercepter son feuillage.`;
    } else {
      const top = mainSources[0];
      const topSummary = `${top.label} (H ${formatMetersShort(top.heightCm)}, à ${formatMetersShort(top.distanceCm)}, ${top.periods.join('/')}, -${top.contributionPct}%)`;
      const second = mainSources[1];
      const secondSummary = second
        ? ` et ${second.label} (H ${formatMetersShort(second.heightCm)}, à ${formatMetersShort(second.distanceCm)}, -${second.contributionPct}%)`
        : '';

      if (top.distanceCm === 0 && top.kind !== 'fruit_tree' && top.kind !== 'shade_tree') {
        reasonSummary = `Tronc situé dans l'emprise directe de ${top.label} (H ${formatMetersShort(top.heightCm)}), ce qui recouvre sa couronne (${canopyBandTxt}) à ${100 - sunExposurePct}% de la journée.`;
      } else if (riskLevel === 'none' || riskLevel === 'low') {
        reasonSummary = `Couronne (${canopyBandTxt}) peu impactée : ${topSummary}${secondSummary}. L'arbre conserve ${sunExposurePct}% de soleil (cible ≥ ${recommendedMinSunPct}%).`;
      } else {
        const tallComparison =
          targetHeightCm >= 500
            ? top.heightCm >= targetHeightCm * 0.78
              ? `Malgré sa grande taille (${treeHeightTxt}), l'obstacle atteint presque toute sa hauteur (${formatMetersShort(top.heightCm)})`
              : `Bien que l'arbre mesure ${treeHeightTxt}, la proximité (${formatMetersShort(top.distanceCm)}) ou le cumul au Sud prive le bas/milieu de sa couronne (${canopyBandTxt})`
            : `Arbre de ${treeHeightTxt} (couronne ${canopyBandTxt}) exposé à un déficit de ${deficitPct} pts sous les ${recommendedMinSunPct}% conseillés`;
        reasonSummary = `${tallComparison} : ombré par ${topSummary}${secondSummary}.`;
      }
    }

    const riskScore = Math.max(
      0,
      Math.min(
        100,
        shadeRiskLevelRank(riskLevel) * 20 + Math.round(deficitPct * 0.6)
      )
    );

    results.push({
      treeId: tree.id,
      species: tree.species || 'Arbre',
      variety: tree.variety || undefined,
      targetHeightCm,
      isHeightAuto,
      sunNeed,
      recommendedMinSunPct,
      sunExposurePct,
      shadePct,
      deficitPct,
      periodExposure,
      riskLevel,
      riskScore,
      riskLabel,
      advice,
      reasonSummary,
      mainSources,
    });
  }

  return results.sort((a, b) => b.riskScore - a.riskScore || a.sunExposurePct - b.sunExposurePct);
}

export interface CastShadowImpact {
  treeId: string;
  label: string;
  shadeImpactPct: number;
  targetHeightCm: number;
  sunNeed: SunNeedLevel;
}

export interface SelectedTreeShadowFocusResult {
  castShapes: VisualShadowShape[];
  receivedShapes: VisualShadowShape[];
  affectedTreesByCast: CastShadowImpact[];
  receivedSourceIds: string[];
  receivedSources: TreeShadeSource[];
  sunExposurePct: number;
  targetHeightCm: number;
}

export function analyzeSelectedTreeShadowFocus(params: {
  targetTree: any;
  placedTrees: any[];
  shadowScene: ShadowScene;
  northAngleDeg: number;
  encyclopedia?: any[];
  config?: any[];
}): SelectedTreeShadowFocusResult | null {
  const { targetTree, placedTrees, shadowScene, northAngleDeg, encyclopedia, config } = params;
  if (!targetTree || targetTree.positionX === undefined || targetTree.positionY === undefined) {
    return null;
  }

  const tx = Number(targetTree.positionX);
  const ty = Number(targetTree.positionY);
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return null;

  const targetSpacingCm = resolveTreeSpacingCm(targetTree, encyclopedia, config, placedTrees);
  const targetRadiusCm = Math.max(25, targetSpacingCm / 2);
  const targetHeightCm = resolveTreeHeightCm(targetTree, encyclopedia, config, placedTrees);

  const renderSpecs: Array<{ sampleIdx: number; sample: SunSample; tag: 'mid' | 'am' | 'pm'; castOpacity: number; recOpacity: number }> = [
    { sampleIdx: 0, sample: SUN_SAMPLES[0], tag: 'mid', castOpacity: 0.30, recOpacity: 0.28 },
    { sampleIdx: 1, sample: SUN_SAMPLES[1], tag: 'am', castOpacity: 0.16, recOpacity: 0.18 },
    { sampleIdx: 2, sample: SUN_SAMPLES[2], tag: 'pm', castOpacity: 0.16, recOpacity: 0.18 },
  ];

  // 1. Visual shadow cast BY the selected tree
  const castShapes: VisualShadowShape[] = [];
  if (targetHeightCm > 40) {
    for (const spec of renderSpecs) {
      const { vx, vy } = getShadowVector(northAngleDeg, spec.sample, targetHeightCm);
      castShapes.push({
        id: `focus-cast-${targetTree.id}-${spec.tag}`,
        kind: 'capsule',
        cx: tx,
        cy: ty,
        r1: targetRadiusCm,
        tx: tx + vx,
        ty: ty + vy,
        r2: targetRadiusCm * 0.84,
        opacity: spec.castOpacity,
        role: 'cast',
        periodTag: spec.tag,
      });
    }
  }

  // 2. Other fruit trees impacted by this tree's shadow
  const affectedTreesByCast: CastShadowImpact[] = [];
  if (targetHeightCm > 40) {
    const casterCircle: ShadowCasterCircle = {
      id: targetTree.id,
      label: targetTree.variety ? `${targetTree.species} (${targetTree.variety})` : targetTree.species || 'Arbre',
      kind: 'fruit_tree',
      cx: tx,
      cy: ty,
      radiusCm: targetRadiusCm,
      heightCm: targetHeightCm,
    };
    const maxReach = targetHeightCm * 1.45 + targetRadiusCm + 40;
    for (const other of placedTrees) {
      if (!other || other.id === targetTree.id) continue;
      if (other.positionX === undefined || other.positionY === undefined) continue;
      const ox = Number(other.positionX);
      const oy = Number(other.positionY);
      if (!Number.isFinite(ox) || !Number.isFinite(oy)) continue;
      if (Math.hypot(ox - tx, oy - ty) > maxReach) continue;

      const otherHeightCm = resolveTreeHeightCm(other, encyclopedia, config, placedTrees);
      let weighted = 0;
      for (const sample of SUN_SAMPLES) {
        weighted += sample.weight * computeCircleShadowStrengthAt(ox, oy, casterCircle, northAngleDeg, sample, otherHeightCm);
      }
      const shadeImpactPct = Math.min(100, Math.round(weighted * 100));
      if (shadeImpactPct >= 3) {
        affectedTreesByCast.push({
          treeId: other.id,
          label: other.variety ? `${other.species} (${other.variety})` : other.species || 'Arbre',
          shadeImpactPct,
          targetHeightCm: otherHeightCm,
          sunNeed: resolveSpeciesSunNeed(other.species),
        });
      }
    }
    affectedTreesByCast.sort((a, b) => b.shadeImpactPct - a.shadeImpactPct);
  }

  // 3. Shadows cast ONTO the selected tree by other trees/structures/hedges
  const receivedShapes: VisualShadowShape[] = [];
  const receivedSourceIdSet = new Set<string>();
  const periodNames: SunPeriodLabel[] = ['midi', 'matin', 'après-midi'];
  const periodOrder: Record<SunPeriodLabel, number> = { matin: 0, midi: 1, 'après-midi': 2 };
  const sourceTotals = new Map<
    string,
    {
      id: string;
      label: string;
      kind: TreeShadeSource['kind'];
      total: number;
      heightCm: number;
      minDistanceCm: number;
      periods: Set<SunPeriodLabel>;
      isTranslucent?: boolean;
    }
  >();

  let totalShade = 0;
  for (const spec of renderSpecs) {
    const periodLabel = periodNames[spec.sampleIdx] || 'midi';
    let maxShadeThisSample = 0;

    for (const poly of shadowScene.polys) {
      const res = computePolygonShadowStrengthDetailed(tx, ty, poly, northAngleDeg, spec.sample, targetHeightCm);
      if (res.strength > 0.01) {
        receivedSourceIdSet.add(poly.id);
        const effectiveH = poly.heightCm * (poly.effectiveHeightFactor ?? 1);
        const isTranslucent = (poly.shadeDensity ?? 1) < 0.99;
        const { vx, vy } = getShadowVector(northAngleDeg, spec.sample, effectiveH);
        const visOpacity = isTranslucent ? Math.max(0.06, spec.recOpacity * 0.42) : spec.recOpacity;
        const pts = poly.worldPolygon;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          receivedShapes.push({
            id: `focus-rec-p-${poly.id}-${spec.tag}-${i}`,
            kind: 'polygon',
            points: [a, b, { x: b.x + vx, y: b.y + vy }, { x: a.x + vx, y: a.y + vy }],
            opacity: visOpacity,
            isTranslucent,
            role: 'received',
            periodTag: spec.tag,
          });
        }

        const prev = sourceTotals.get(`poly:${poly.id}`);
        const add = spec.sample.weight * res.strength;
        if (prev) {
          prev.total += add;
          prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
          prev.periods.add(periodLabel);
        } else {
          sourceTotals.set(`poly:${poly.id}`, {
            id: poly.id,
            label: poly.label,
            kind: poly.kind,
            total: add,
            heightCm: Math.round(effectiveH),
            minDistanceCm: res.distanceCm,
            periods: new Set([periodLabel]),
            isTranslucent,
          });
        }
      }
      if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
    }

    for (const seg of shadowScene.segments) {
      const res = computeSegmentShadowStrengthDetailed(tx, ty, seg, northAngleDeg, spec.sample, targetHeightCm);
      if (res.strength > 0.01) {
        receivedSourceIdSet.add(seg.id);
        const { vx, vy } = getShadowVector(northAngleDeg, spec.sample, seg.heightCm);
        receivedShapes.push({
          id: `focus-rec-seg-${seg.id}-${spec.tag}`,
          kind: 'polygon',
          points: [
            { x: seg.ax, y: seg.ay },
            { x: seg.bx, y: seg.by },
            { x: seg.bx + vx, y: seg.by + vy },
            { x: seg.ax + vx, y: seg.ay + vy },
          ],
          opacity: spec.recOpacity,
          role: 'received',
          periodTag: spec.tag,
        });

        const prev = sourceTotals.get(`seg:${seg.id}`);
        const add = spec.sample.weight * res.strength;
        if (prev) {
          prev.total += add;
          prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
          prev.periods.add(periodLabel);
        } else {
          sourceTotals.set(`seg:${seg.id}`, {
            id: seg.id,
            label: seg.label,
            kind: 'border_hedge',
            total: add,
            heightCm: Math.round(seg.heightCm),
            minDistanceCm: res.distanceCm,
            periods: new Set([periodLabel]),
          });
        }
      }
      if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
    }

    for (const circ of shadowScene.circles) {
      if (circ.id === targetTree.id) continue;
      const res = computeCircleShadowStrengthDetailed(tx, ty, circ, northAngleDeg, spec.sample, targetHeightCm);
      if (res.strength > 0.01) {
        receivedSourceIdSet.add(circ.id);
        const { vx, vy } = getShadowVector(northAngleDeg, spec.sample, circ.heightCm);
        receivedShapes.push({
          id: `focus-rec-c-${circ.id}-${spec.tag}`,
          kind: 'capsule',
          cx: circ.cx,
          cy: circ.cy,
          r1: circ.radiusCm,
          tx: circ.cx + vx,
          ty: circ.cy + vy,
          r2: circ.radiusCm * 0.84,
          opacity: spec.recOpacity,
          role: 'received',
          periodTag: spec.tag,
        });

        const prev = sourceTotals.get(`circ:${circ.id}`);
        const add = spec.sample.weight * res.strength;
        if (prev) {
          prev.total += add;
          prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
          prev.periods.add(periodLabel);
        } else {
          sourceTotals.set(`circ:${circ.id}`, {
            id: circ.id,
            label: circ.label,
            kind: circ.kind,
            total: add,
            heightCm: Math.round(circ.heightCm),
            minDistanceCm: res.distanceCm,
            periods: new Set([periodLabel]),
          });
        }
      }
      if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
    }

    totalShade += spec.sample.weight * Math.min(1, maxShadeThisSample);
  }

  const sunExposurePct = Math.max(0, Math.min(100, Math.round((1 - totalShade) * 100)));
  const receivedSources: TreeShadeSource[] = Array.from(sourceTotals.values())
    .map((src) => ({
      id: src.id,
      label: src.label,
      kind: src.kind,
      contributionPct: Math.min(100, Math.round(src.total * 100)),
      heightCm: src.heightCm,
      distanceCm: src.minDistanceCm,
      periods: Array.from(src.periods).sort((a, b) => periodOrder[a] - periodOrder[b]),
      isTranslucent: src.isTranslucent,
    }))
    .filter((s) => s.contributionPct >= 2)
    .sort((a, b) => b.contributionPct - a.contributionPct);

  return {
    castShapes,
    receivedShapes,
    affectedTreesByCast,
    receivedSourceIds: Array.from(receivedSourceIdSet),
    receivedSources,
    sunExposurePct,
    targetHeightCm,
  };
}

export interface StructureSunExposureSummary {
  sunExposurePct: number;
  shadePct: number;
  deficitVsFullSunPct: number;
  deficitVsFruitTargetPct: number;
  morningPct: number;
  noonPct: number;
  afternoonPct: number;
  topSource?: TreeShadeSource;
}

export function assessStructureSunExposure(params: {
  structure: any;
  pos: { x: number; y: number };
  shadowScene: ShadowScene;
  northAngleDeg: number;
}): StructureSunExposureSummary {
  const { structure, pos, shadowScene, northAngleDeg } = params;
  const px = Number(pos?.x) || 0;
  const py = Number(pos?.y) || 0;

  const sType = String(structure?.type || '').toLowerCase();
  const structH = resolveStructureHeightCm(structure);
  // For ground zones, greenhouses, water & paths, evaluate sun at ~1m plant/crop height;
  // for shade trees or tall obstacles, evaluate at their canopy/top height.
  const evalHeightCm =
    sType === 'shade_tree'
      ? Math.max(120, structH)
      : sType === 'greenhouse' ||
          sType === 'exclusion_zone' ||
          sType === 'water' ||
          sType === 'path' ||
          sType === 'vegetable_garden' ||
          sType === 'raised_bed' ||
          sType === 'bed' ||
          sType === 'landmark' ||
          structure?.isBackground
        ? 100
        : Math.max(100, structH);

  const periodNames: SunPeriodLabel[] = ['midi', 'matin', 'après-midi'];
  const periodOrder: Record<SunPeriodLabel, number> = { matin: 0, midi: 1, 'après-midi': 2 };
  const sampleShadeRates = [0, 0, 0];
  let totalShade = 0;

  const sourceTotals = new Map<
    string,
    {
      id: string;
      label: string;
      kind: TreeShadeSource['kind'];
      total: number;
      heightCm: number;
      minDistanceCm: number;
      periods: Set<SunPeriodLabel>;
      isTranslucent?: boolean;
    }
  >();

  for (let sampleIdx = 0; sampleIdx < SUN_SAMPLES.length; sampleIdx++) {
    const sample = SUN_SAMPLES[sampleIdx];
    const periodLabel = periodNames[sampleIdx] || 'midi';
    let maxShadeThisSample = 0;

    for (const poly of shadowScene.polys) {
      if (poly.id === structure?.id) continue;
      const res = computePolygonShadowStrengthDetailed(px, py, poly, northAngleDeg, sample, evalHeightCm);
      if (res.strength > 0.01) {
        const effectiveH = Math.round(poly.heightCm * (poly.effectiveHeightFactor ?? 1));
        const prev = sourceTotals.get(`poly:${poly.id}`);
        const add = sample.weight * res.strength;
        if (prev) {
          prev.total += add;
          prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
          prev.periods.add(periodLabel);
        } else {
          sourceTotals.set(`poly:${poly.id}`, {
            id: poly.id,
            label: poly.label,
            kind: poly.kind,
            total: add,
            heightCm: effectiveH,
            minDistanceCm: res.distanceCm,
            periods: new Set([periodLabel]),
            isTranslucent: (poly.shadeDensity ?? 1) < 0.99,
          });
        }
      }
      if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
    }

    for (const seg of shadowScene.segments) {
      const res = computeSegmentShadowStrengthDetailed(px, py, seg, northAngleDeg, sample, evalHeightCm);
      if (res.strength > 0.01) {
        const prev = sourceTotals.get(`seg:${seg.id}`);
        const add = sample.weight * res.strength;
        if (prev) {
          prev.total += add;
          prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
          prev.periods.add(periodLabel);
        } else {
          sourceTotals.set(`seg:${seg.id}`, {
            id: seg.id,
            label: seg.label,
            kind: 'border_hedge',
            total: add,
            heightCm: Math.round(seg.heightCm),
            minDistanceCm: res.distanceCm,
            periods: new Set([periodLabel]),
          });
        }
      }
      if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
    }

    for (const circ of shadowScene.circles) {
      if (circ.id === structure?.id) continue;
      const res = computeCircleShadowStrengthDetailed(px, py, circ, northAngleDeg, sample, evalHeightCm);
      if (res.strength > 0.01) {
        const prev = sourceTotals.get(`circ:${circ.id}`);
        const add = sample.weight * res.strength;
        if (prev) {
          prev.total += add;
          prev.minDistanceCm = Math.min(prev.minDistanceCm, res.distanceCm);
          prev.periods.add(periodLabel);
        } else {
          sourceTotals.set(`circ:${circ.id}`, {
            id: circ.id,
            label: circ.label,
            kind: circ.kind,
            total: add,
            heightCm: Math.round(circ.heightCm),
            minDistanceCm: res.distanceCm,
            periods: new Set([periodLabel]),
          });
        }
      }
      if (res.strength > maxShadeThisSample) maxShadeThisSample = res.strength;
    }

    const clamped = Math.min(1, maxShadeThisSample);
    sampleShadeRates[sampleIdx] = clamped;
    totalShade += sample.weight * clamped;
  }

  const sunExposurePct = Math.max(0, Math.min(100, Math.round((1 - totalShade) * 100)));
  const shadePct = 100 - sunExposurePct;
  const sources: TreeShadeSource[] = Array.from(sourceTotals.values())
    .map((src) => ({
      id: src.id,
      label: src.label,
      kind: src.kind,
      contributionPct: Math.min(100, Math.round(src.total * 100)),
      heightCm: src.heightCm,
      distanceCm: src.minDistanceCm,
      periods: Array.from(src.periods).sort((a, b) => periodOrder[a] - periodOrder[b]),
      isTranslucent: src.isTranslucent,
    }))
    .filter((s) => s.contributionPct >= 2)
    .sort((a, b) => b.contributionPct - a.contributionPct);

  return {
    sunExposurePct,
    shadePct,
    deficitVsFullSunPct: shadePct,
    deficitVsFruitTargetPct: Math.max(0, 75 - sunExposurePct),
    morningPct: Math.max(0, Math.min(100, Math.round((1 - sampleShadeRates[1]) * 100))),
    noonPct: Math.max(0, Math.min(100, Math.round((1 - sampleShadeRates[0]) * 100))),
    afternoonPct: Math.max(0, Math.min(100, Math.round((1 - sampleShadeRates[2]) * 100))),
    topSource: sources[0],
  };
}

export interface SimulatedTreeSpec {
  id: string;
  name: string;
  x: number;
  y: number;
  spacingCm: number;
  heightCm: number;
}

export interface SimulatedTreeAffectedNeighbor {
  treeId: string;
  label: string;
  addedShadePct: number;
  beforeSunPct: number;
  afterSunPct: number;
  recommendedMinSunPct: number;
  becomesRisky: boolean;
  sources?: string[];
}

export interface SimulatedTreeSelfSun {
  id: string;
  sunExposurePct: number;
  deficitVsFullSunPct: number;
}

export interface SimulatedTreeImpactResult {
  castShapes: VisualShadowShape[];
  selfSunExposurePct: number;
  selfDeficitVsFullSunPct: number;
  affectedTrees: SimulatedTreeAffectedNeighbor[];
}

export interface MultiSimulatedTreeImpactResult {
  castShapes: VisualShadowShape[];
  perSimSun: Record<string, SimulatedTreeSelfSun>;
  affectedTrees: SimulatedTreeAffectedNeighbor[];
}

export function simulateArbitraryTreesImpact(params: {
  sims: SimulatedTreeSpec[];
  placedTrees: any[];
  shadowScene: ShadowScene;
  northAngleDeg: number;
  baselineSunByTreeId?: Map<string, number>;
  encyclopedia?: any[];
  config?: any[];
}): MultiSimulatedTreeImpactResult {
  const { sims, placedTrees, shadowScene, northAngleDeg, baselineSunByTreeId, encyclopedia, config } = params;
  if (!sims || sims.length === 0) {
    return {
      castShapes: [],
      perSimSun: {},
      affectedTrees: [],
    };
  }

  const renderSpecs: Array<{ sample: SunSample; tag: 'mid' | 'am' | 'pm'; opacity: number }> = [
    { sample: SUN_SAMPLES[0], tag: 'mid', opacity: 0.30 },
    { sample: SUN_SAMPLES[1], tag: 'am', opacity: 0.16 },
    { sample: SUN_SAMPLES[2], tag: 'pm', opacity: 0.16 },
  ];

  const castShapes: VisualShadowShape[] = [];
  const simCircles: Array<ShadowCasterCircle & { displayLabel: string }> = [];

  sims.forEach((sim, idx) => {
    const spacing = Math.max(40, Number(sim.spacingCm) || 400);
    const heightCm = Math.max(40, Number(sim.heightCm) || 500);
    const radiusCm = spacing / 2;
    const displayLabel = `#${idx + 1} ${(sim.name || 'Arbre simulé').trim()}`;

    for (const spec of renderSpecs) {
      const { vx, vy } = getShadowVector(northAngleDeg, spec.sample, heightCm);
      castShapes.push({
        id: `sim-cast-${sim.id}-${spec.tag}`,
        kind: 'capsule',
        cx: sim.x,
        cy: sim.y,
        r1: radiusCm,
        tx: sim.x + vx,
        ty: sim.y + vy,
        r2: radiusCm * 0.84,
        opacity: spec.opacity,
        role: 'cast',
        periodTag: spec.tag,
      });
    }

    simCircles.push({
      id: `__sim_tree_${sim.id}`,
      label: displayLabel,
      displayLabel,
      kind: 'shade_tree',
      cx: sim.x,
      cy: sim.y,
      radiusCm,
      heightCm,
    });
  });

  // Evaluate each simulated tree's own sun exposure (including existing scene + other simulated trees)
  const perSimSun: Record<string, SimulatedTreeSelfSun> = {};
  for (let i = 0; i < sims.length; i++) {
    const sim = sims[i];
    const selfCircle = simCircles[i];
    let totalShade = 0;
    for (const sample of SUN_SAMPLES) {
      let maxS = 0;
      for (const poly of shadowScene.polys) {
        const s = computePolygonShadowStrengthAt(sim.x, sim.y, poly, northAngleDeg, sample, selfCircle.heightCm);
        if (s > maxS) maxS = s;
      }
      for (const seg of shadowScene.segments) {
        const s = computeSegmentShadowStrengthAt(sim.x, sim.y, seg, northAngleDeg, sample, selfCircle.heightCm);
        if (s > maxS) maxS = s;
      }
      for (const circ of shadowScene.circles) {
        const s = computeCircleShadowStrengthAt(sim.x, sim.y, circ, northAngleDeg, sample, selfCircle.heightCm);
        if (s > maxS) maxS = s;
      }
      for (let j = 0; j < simCircles.length; j++) {
        if (i === j) continue;
        const s = computeCircleShadowStrengthAt(sim.x, sim.y, simCircles[j], northAngleDeg, sample, selfCircle.heightCm);
        if (s > maxS) maxS = s;
      }
      totalShade += sample.weight * Math.min(1, maxS);
    }
    const sunExposurePct = Math.max(0, Math.min(100, Math.round((1 - totalShade) * 100)));
    perSimSun[sim.id] = {
      id: sim.id,
      sunExposurePct,
      deficitVsFullSunPct: 100 - sunExposurePct,
    };
  }

  const affectedTrees: SimulatedTreeAffectedNeighbor[] = [];

  for (const other of placedTrees) {
    if (!other || other.positionX === undefined || other.positionY === undefined) continue;
    const ox = Number(other.positionX);
    const oy = Number(other.positionY);
    if (!Number.isFinite(ox) || !Number.isFinite(oy)) continue;

    const candidateSims = simCircles.filter((sc) => {
      const maxReach = sc.heightCm * 1.45 + sc.radiusCm + 40;
      return Math.hypot(ox - sc.cx, oy - sc.cy) <= maxReach;
    });
    if (candidateSims.length === 0) continue;

    const otherH = resolveTreeHeightCm(other, encyclopedia, config, placedTrees);
    const sunNeed = resolveSpeciesSunNeed(other.species);
    const recommendedMinSunPct = sunNeed === 'full_sun' ? 75 : 50;

    let totalShadeWithSim = 0;
    let totalShadeWithoutSim = 0;
    let addedRawShade = 0;
    const contribBySim = new Map<string, number>();

    for (const sample of SUN_SAMPLES) {
      let existingMax = 0;
      for (const poly of shadowScene.polys) {
        const s = computePolygonShadowStrengthAt(ox, oy, poly, northAngleDeg, sample, otherH);
        if (s > existingMax) existingMax = s;
      }
      for (const seg of shadowScene.segments) {
        const s = computeSegmentShadowStrengthAt(ox, oy, seg, northAngleDeg, sample, otherH);
        if (s > existingMax) existingMax = s;
      }
      for (const circ of shadowScene.circles) {
        if (circ.id === other.id) continue;
        const s = computeCircleShadowStrengthAt(ox, oy, circ, northAngleDeg, sample, otherH);
        if (s > existingMax) existingMax = s;
      }

      let maxSimShade = 0;
      for (const sc of candidateSims) {
        const s = computeCircleShadowStrengthAt(ox, oy, sc, northAngleDeg, sample, otherH);
        if (s > maxSimShade) maxSimShade = s;
        if (s > 0) {
          contribBySim.set(sc.displayLabel, (contribBySim.get(sc.displayLabel) || 0) + sample.weight * s);
        }
      }

      addedRawShade += sample.weight * maxSimShade;
      totalShadeWithoutSim += sample.weight * Math.min(1, existingMax);
      totalShadeWithSim += sample.weight * Math.min(1, Math.max(existingMax, maxSimShade));
    }

    const addedShadePct = Math.min(100, Math.round(addedRawShade * 100));
    if (addedShadePct >= 3) {
      const beforeSunPct =
        baselineSunByTreeId?.get(other.id) ??
        Math.max(0, Math.min(100, Math.round((1 - totalShadeWithoutSim) * 100)));
      const afterSunPct = Math.max(0, Math.min(100, Math.round((1 - totalShadeWithSim) * 100)));
      const sources = Array.from(contribBySim.entries())
        .filter(([, w]) => w >= 0.025)
        .sort((a, b) => b[1] - a[1])
        .map(([lbl]) => lbl);

      affectedTrees.push({
        treeId: other.id,
        label: other.variety ? `${other.species} (${other.variety})` : other.species || 'Arbre',
        addedShadePct,
        beforeSunPct,
        afterSunPct,
        recommendedMinSunPct,
        becomesRisky: afterSunPct < recommendedMinSunPct,
        sources,
      });
    }
  }

  affectedTrees.sort((a, b) => b.addedShadePct - a.addedShadePct);

  return {
    castShapes,
    perSimSun,
    affectedTrees,
  };
}

export function simulateArbitraryTreeImpact(params: {
  sim: {
    name: string;
    x: number;
    y: number;
    spacingCm: number;
    heightCm: number;
  };
  placedTrees: any[];
  shadowScene: ShadowScene;
  northAngleDeg: number;
  baselineSunByTreeId?: Map<string, number>;
  encyclopedia?: any[];
  config?: any[];
}): SimulatedTreeImpactResult {
  const res = simulateArbitraryTreesImpact({
    sims: [{ id: 'single', ...params.sim }],
    placedTrees: params.placedTrees,
    shadowScene: params.shadowScene,
    northAngleDeg: params.northAngleDeg,
    baselineSunByTreeId: params.baselineSunByTreeId,
    encyclopedia: params.encyclopedia,
    config: params.config,
  });
  const self = res.perSimSun['single'] || { sunExposurePct: 100, deficitVsFullSunPct: 0 };
  return {
    castShapes: res.castShapes,
    selfSunExposurePct: self.sunExposurePct,
    selfDeficitVsFullSunPct: self.deficitVsFullSunPct,
    affectedTrees: res.affectedTrees,
  };
}
