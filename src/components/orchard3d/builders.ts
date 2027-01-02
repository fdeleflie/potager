import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BorderHedgeSegment, Structure, Tree } from '../../db';
import { TerrainGeometry, isLinearStructure } from '../../utils/orchardGeometry';
import { getTerrainEdges, isVineSpecies, resolveStructureHeightCm } from '../../utils/plantingAdvisor';
import { OrchardTextureSet, createSpeciesBadgeSprite } from './textures';

export interface Orchard3DTreeData {
  tree: Tree;
  heightCm: number;
  spacingCm: number;
  catalogColor?: string;
  catalogIcon?: string;
}

export type OrchardSeason = 'spring' | 'summer' | 'autumn' | 'winter';
export type OrchardTimeOfDay = 'morning' | 'noon' | 'evening';

export interface OrchardSunRig {
  sunDirX: number;
  sunDirY: number;
  sunDirZ: number;
  shadowDirX: number;
  shadowDirZ: number;
  shadowYaw: number;
  shadowLengthFactor: number;
  shadowOpacityMul: number;
  elevationDeg: number;
}

export function computeOrchardSunRig(
  northAngleDeg: number,
  season: OrchardSeason,
  timeOfDay: OrchardTimeOfDay
): OrchardSunRig {
  const normalizedNorthDeg = (((Number(northAngleDeg) || 0) % 360) + 360) % 360;
  const northRad = (normalizedNorthDeg * Math.PI) / 180;
  const northDirX = Math.sin(northRad);
  const northDirZ = -Math.cos(northRad);
  const eastDirX = Math.cos(northRad);
  const eastDirZ = Math.sin(northRad);
  const southDirX = -northDirX;
  const southDirZ = -northDirZ;

  // Realistic Northern Hemisphere (~47°N) solar azimuth & elevation by season & time of day
  let southWeight = 0.96;
  let eastWeight = 0.28;
  let elevationDeg = 55;
  let shadowOpacityMul = 1.0;

  if (timeOfDay === 'morning') {
    shadowOpacityMul = 0.88;
    if (season === 'spring') {
      southWeight = 0.25;
      eastWeight = 0.97;
      elevationDeg = 22;
    } else if (season === 'summer') {
      southWeight = 0.1;
      eastWeight = 0.99;
      elevationDeg = 30;
    } else if (season === 'autumn') {
      southWeight = 0.36;
      eastWeight = 0.93;
      elevationDeg = 20;
    } else {
      southWeight = 0.56;
      eastWeight = 0.83;
      elevationDeg = 14;
    }
  } else if (timeOfDay === 'evening') {
    shadowOpacityMul = 0.95;
    if (season === 'spring') {
      southWeight = 0.25;
      eastWeight = -0.97;
      elevationDeg = 20;
    } else if (season === 'summer') {
      southWeight = 0.08;
      eastWeight = -0.99;
      elevationDeg = 25;
    } else if (season === 'autumn') {
      southWeight = 0.36;
      eastWeight = -0.93;
      elevationDeg = 18;
    } else {
      southWeight = 0.56;
      eastWeight = -0.83;
      elevationDeg = 13;
    }
  } else {
    // Solar noon (slightly SSE for sculpted 3D relief)
    shadowOpacityMul = 1.0;
    southWeight = 0.98;
    eastWeight = 0.18;
    elevationDeg =
      season === 'spring'
        ? 48
        : season === 'summer'
          ? 64
          : season === 'autumn'
            ? 42
            : 23;
  }

  const rawHorizX = southDirX * southWeight + eastDirX * eastWeight;
  const rawHorizZ = southDirZ * southWeight + eastDirZ * eastWeight;
  const rawHorizLen = Math.hypot(rawHorizX, rawHorizZ) || 1;
  const hx = rawHorizX / rawHorizLen;
  const hz = rawHorizZ / rawHorizLen;

  const elevRad = THREE.MathUtils.degToRad(elevationDeg);
  const cosElev = Math.cos(elevRad);
  const sinElev = Math.sin(elevRad);

  const shadowDirX = -hx;
  const shadowDirZ = -hz;
  const shadowYaw = Math.atan2(shadowDirX, shadowDirZ);
  // 1 / tan(elevation) clamped for readable, non-infinite shadows across the orchard
  const shadowLengthFactor = THREE.MathUtils.clamp(cosElev / Math.max(0.24, sinElev), 0.48, 2.55);

  return {
    sunDirX: hx * cosElev,
    sunDirY: sinElev,
    sunDirZ: hz * cosElev,
    shadowDirX,
    shadowDirZ,
    shadowYaw,
    shadowLengthFactor,
    shadowOpacityMul,
    elevationDeg,
  };
}

function buildProjectedRectShadowGeometry(
  cxM: number,
  czM: number,
  wM: number,
  dM: number,
  yawRad: number,
  shiftX: number,
  shiftZ: number,
  yM = 0.014
): THREE.BufferGeometry | null {
  const hw = wM / 2;
  const hd = dM / 2;
  const cos = Math.cos(yawRad);
  const sin = Math.sin(yawRad);
  const corners = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];
  const pts: Array<{ x: number; z: number }> = [];
  for (const [lx, lz] of corners) {
    const wx = cxM + lx * cos + lz * sin;
    const wz = czM - lx * sin + lz * cos;
    pts.push({ x: wx, z: wz });
    pts.push({ x: wx + shiftX, z: wz + shiftZ });
  }
  pts.sort((a, b) => (a.x !== b.x ? a.x - b.x : a.z - b.z));
  const cross = (
    o: { x: number; z: number },
    a: { x: number; z: number },
    b: { x: number; z: number }
  ) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);

  const lower: Array<{ x: number; z: number }> = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Array<{ x: number; z: number }> = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const hull = lower.concat(upper);
  if (hull.length < 3) return null;

  const verts: number[] = [];
  const uvs: number[] = [];
  const norms: number[] = [];
  const o = hull[0];
  for (let i = 1; i < hull.length - 1; i++) {
    const a = hull[i];
    const b = hull[i + 1];
    // (o, b, a) guarantees strict +Y upward normal in right-handed Three.js XZ plane
    verts.push(o.x, yM, o.z, b.x, yM, b.z, a.x, yM, a.z);
    uvs.push(0, 0, 1, 0, 0, 1);
    norms.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
  return geom;
}

export interface Orchard3DBuildOptions {
  terrain: TerrainGeometry;
  trees: Orchard3DTreeData[];
  shadeTrees: Structure[];
  structures: Structure[];
  borderHedges: BorderHedgeSegment[];
  northAngle?: number;
  textures: OrchardTextureSet;
  growthMode: 'adult' | 'young';
  season?: OrchardSeason;
  timeOfDay?: OrchardTimeOfDay;
  isSoftwareGl: boolean;
  backgroundImageUrl?: string;
}

type TreeArchetype =
  | 'fruit'
  | 'shrub'
  | 'vine'
  | 'conifer'
  | 'mediterranean'
  | 'columnar'
  | 'shade';

interface SpeciesVisualSpec {
  archetype: TreeArchetype;
  foliageKind: 'broadleaf' | 'dense' | 'silver' | 'needle';
  barkKind: 'rough' | 'smooth' | 'birch';
  crownShape: 'round' | 'vase' | 'wide' | 'columnar';
  foliageColors: number[];
  fruitColor?: number;
  fruitCount?: number;
  fruitScale?: number;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seededRand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSpeciesKey(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normText(s: string): string {
  return normalizeSpeciesKey(s);
}

function getSpeciesVisualSpec(species: string, isShadeTree = false): SpeciesVisualSpec {
  if (isShadeTree) {
    const s = normText(species);
    if (/(bouleau|hetre)/.test(s)) {
      return {
        archetype: 'shade',
        foliageKind: 'broadleaf',
        barkKind: 'birch',
        crownShape: 'vase',
        foliageColors: [0x517f3a, 0x609145, 0x416c2d],
      };
    }
    return {
      archetype: 'shade',
      foliageKind: 'dense',
      barkKind: 'rough',
      crownShape: 'wide',
      foliageColors: [0x3d6630, 0x4c7838, 0x355828],
    };
  }
  const s = normText(species);
  if (isVineSpecies(species)) {
    return {
      archetype: 'vine',
      foliageKind: 'broadleaf',
      barkKind: 'rough',
      crownShape: 'round',
      foliageColors: [0x598c35, 0x699e40, 0x48742a],
      fruitColor: /kiwi|kiwai/.test(s) ? 0x8b6f3d : 0x5d2e75,
      fruitCount: 8,
    };
  }
  if (/(groseill|cassis|frambois|mure|myrtill|airell|caseille|aronia|baie|argousier|sureau|noisetier|goji|feijoa|grenadier|nashi)/.test(s)) {
    let fruitColor: number | undefined;
    if (/groseill/.test(s)) fruitColor = 0xcf2e3a;
    else if (/cassis|mure|myrtill|sureau|aronia/.test(s)) fruitColor = 0x2d1f47;
    else if (/frambois/.test(s)) fruitColor = 0xd63664;
    else if (/goji/.test(s)) fruitColor = 0xe84c2a;
    const isSilver = /argousier|feijoa/.test(s);
    return {
      archetype: 'shrub',
      foliageKind: isSilver ? 'silver' : 'dense',
      barkKind: 'smooth',
      crownShape: 'round',
      foliageColors: isSilver
        ? [0x6e856d, 0x7d947b, 0x5f765e]
        : [0x4c7d35, 0x5b8f3e, 0x3f6b2c],
      fruitColor,
      fruitCount: fruitColor ? 10 : 0,
    };
  }
  if (/(pin|sapin|epicea|cedre|thuya|cypres|if|genevrier|conifere)/.test(s)) {
    return {
      archetype: 'conifer',
      foliageKind: 'needle',
      barkKind: 'rough',
      crownShape: 'columnar',
      foliageColors: [0x2f5432, 0x39633c, 0x254528],
    };
  }
  if (/(olivier|figuier|amandier|laurier|citronn|oranger|mandarin|agrum|feijoa|grenadier)/.test(s)) {
    const isCitrus = /(citronn|oranger|mandarin|agrum)/.test(s);
    const isFig = /figuier/.test(s);
    return {
      archetype: 'mediterranean',
      foliageKind: isCitrus ? 'dense' : isFig ? 'broadleaf' : 'silver',
      barkKind: 'smooth',
      crownShape: isFig ? 'wide' : 'round',
      foliageColors: isCitrus
        ? [0x386928, 0x457a33, 0x2c5620]
        : isFig
          ? [0x4c7a36, 0x5c8b43, 0x3d6629]
          : [0x74896c, 0x85997d, 0x62775a],
      fruitColor: isCitrus ? (s.includes('citron') ? 0xf2d03b : 0xf08324) : isFig ? 0x58365e : undefined,
      fruitCount: isCitrus ? 9 : isFig ? 7 : 0,
    };
  }
  if (/(pommier|pomme)/.test(s)) {
    return {
      archetype: 'fruit',
      foliageKind: 'broadleaf',
      barkKind: 'rough',
      crownShape: 'round',
      foliageColors: [0x4f7f35, 0x60903f, 0x406b29],
      fruitColor: 0xc9352b,
      fruitCount: 10,
      fruitScale: 1.0,
    };
  }
  if (/(poirier|poire|coignassier|coing|nashi)/.test(s)) {
    return {
      archetype: 'fruit',
      foliageKind: 'broadleaf',
      barkKind: 'rough',
      crownShape: 'vase',
      foliageColors: [0x44702f, 0x52803a, 0x365c24],
      fruitColor: s.includes('coing') ? 0xe6c337 : 0xb8be42,
      fruitCount: 9,
      fruitScale: 1.05,
    };
  }
  if (/(cerisier|cerise|griott)/.test(s)) {
    return {
      archetype: 'fruit',
      foliageKind: 'dense',
      barkKind: 'smooth',
      crownShape: 'wide',
      foliageColors: [0x3d6e2d, 0x4d8038, 0x325c24],
      fruitColor: 0xa81d2b,
      fruitCount: 12,
      fruitScale: 0.72,
    };
  }
  if (/(prunier|prune|mirabell|quetsche|reine-claude)/.test(s)) {
    return {
      archetype: 'fruit',
      foliageKind: 'dense',
      barkKind: 'smooth',
      crownShape: 'round',
      foliageColors: [0x4a7b34, 0x598d41, 0x3b6529],
      fruitColor: s.includes('mirabell') ? 0xebb93b : 0x5e3470,
      fruitCount: 10,
      fruitScale: 0.85,
    };
  }
  if (/(pecher|peche|nectarin|abricotier|abricot)/.test(s)) {
    return {
      archetype: 'fruit',
      foliageKind: 'silver',
      barkKind: 'smooth',
      crownShape: 'vase',
      foliageColors: [0x588a38, 0x679944, 0x46722b],
      fruitColor: s.includes('abricot') ? 0xf29f33 : 0xe87a56,
      fruitCount: 9,
      fruitScale: 0.95,
    };
  }
  if (/(bouleau)/.test(s)) {
    return {
      archetype: 'fruit',
      foliageKind: 'broadleaf',
      barkKind: 'birch',
      crownShape: 'vase',
      foliageColors: [0x588a3e, 0x6b9e4b, 0x487432],
    };
  }
  if (/(noyer|chataignier|tilleul|chene|hetre|erable|platane|amelanchier|neflier|kaki|plaqueminier|murier)/.test(s)) {
    return {
      archetype: 'fruit',
      foliageKind: 'broadleaf',
      barkKind: /hetre/.test(s) ? 'birch' : 'rough',
      crownShape: 'wide',
      foliageColors: [0x487432, 0x5b8940, 0x3a6127],
      fruitColor: s.includes('kaki') ? 0xea6d20 : undefined,
      fruitCount: s.includes('kaki') ? 8 : 0,
    };
  }
  return {
    archetype: 'fruit',
    foliageKind: 'broadleaf',
    barkKind: 'rough',
    crownShape: 'round',
    foliageColors: [0x4f7c36, 0x608f42, 0x40682a],
  };
}

function getFoliageMaps(textures: OrchardTextureSet, kind: SpeciesVisualSpec['foliageKind']) {
  switch (kind) {
    case 'dense':
      return {
        map: textures.foliageDenseMap,
        bumpMap: textures.foliageDenseBump,
        sprigMap: textures.leafSprigDenseMap,
      };
    case 'silver':
      return {
        map: textures.foliageSilverMap,
        bumpMap: textures.foliageSilverBump,
        sprigMap: textures.leafSprigSilverMap,
      };
    case 'needle':
      return {
        map: textures.foliageNeedleMap,
        bumpMap: textures.foliageNeedleBump,
        sprigMap: textures.leafSprigNeedleMap,
      };
    default:
      return {
        map: textures.foliageMap,
        bumpMap: textures.foliageBump,
        sprigMap: textures.leafSprigBroadleafMap,
      };
  }
}

function isEvergreenSpecies(sNorm: string, spec: SpeciesVisualSpec): boolean {
  if (spec.archetype === 'conifer') return true;
  return /(olivier|laurier|citronn|oranger|mandarin|agrum|feijoa|thuya|cypres|if|pin|sapin|epicea|cedre|genevrier|eleagnus|bambou|buis)/.test(
    sNorm
  );
}

function getSpringBlossomInfo(sNorm: string): { sprigTint: number; coreTint: number } | null {
  if (/(pecher|peche|nectarin|abricotier|abricot|amandier)/.test(sNorm)) {
    return { sprigTint: 0xffc6d6, coreTint: 0xe3b8c6 };
  }
  if (
    /(pommier|pomme|poirier|poire|coignassier|coing|nashi|cerisier|cerise|griott|prunier|prune|mirabell|quetsche|reine-claude|amelanchier)/.test(
      sNorm
    )
  ) {
    return { sprigTint: 0xfff5f7, coreTint: 0xd9e6cc };
  }
  return null;
}

function getAutumnFoliageColors(sNorm: string): [number, number, number] {
  if (/(cerisier|cerise|griott|vigne|myrtill|airell|aronia|kaki|plaqueminier|erable)/.test(sNorm)) {
    return [0xb83822, 0xc94d28, 0x8f261c];
  }
  if (/(poirier|poire|prunier|prune|mirabell|quetsche|reine-claude|pecher|peche|abricotier|abricot|coignassier|coing|neflier)/.test(sNorm)) {
    return [0xd17122, 0xe08f2c, 0xa84d18];
  }
  return [0xd4a128, 0xe0b438, 0xad7a1f];
}

function shouldShowFruitForSeason(sNorm: string, season: OrchardSeason): boolean {
  if (season === 'summer') return true;
  if (season === 'spring') return false;
  const isCitrus = /(citronn|oranger|mandarin|agrum)/.test(sNorm);
  if (season === 'winter') return isCitrus;
  // Autumn: pomes, figs, grapes, kiwis, persimmons, citrus
  return isCitrus || /(pomm|poir|coing|nashi|kaki|plaqueminier|figu|vigne|raisin|kiwi|kiwai)/.test(sNorm);
}

function getBarkMap(textures: OrchardTextureSet, kind: SpeciesVisualSpec['barkKind']) {
  switch (kind) {
    case 'birch':
      return textures.barkBirchMap;
    case 'smooth':
      return textures.barkSmoothMap;
    default:
      return textures.barkMap;
  }
}

function createOrganicFoliageGeometry(radius: number, seed: number, detail = 2): THREE.BufferGeometry {
  const geom = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geom.attributes.position;
  const rand = seededRand(seed);
  const freqA = 1.9 + rand() * 1.1;
  const freqB = 2.1 + rand() * 1.0;
  const phase = rand() * Math.PI * 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * freqA + phase) * 0.055 +
      Math.cos(y * freqB - phase * 0.5) * 0.05 +
      Math.sin(z * freqA + y * 1.1) * 0.045;
    const flattenBottom = y < 0 ? 0.9 : 1.0;
    const scale = 1 + n;
    pos.setXYZ(i, x * scale, y * scale * 0.9 * flattenBottom, z * scale);
  }
  geom.computeVertexNormals();
  return geom;
}

function normalizeGeometryForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  if (!out.getAttribute('normal')) {
    out.computeVertexNormals();
  }
  const pos = out.getAttribute('position');
  if (!out.getAttribute('uv') && pos) {
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  // Strip optional attributes like tangent so all geometries share an identical attribute schema
  Object.keys(out.attributes).forEach((attrName) => {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
      out.deleteAttribute(attrName);
    }
  });
  return out;
}

function paintVertexShade(
  g: THREE.BufferGeometry,
  minY: number,
  maxY: number,
  lowShade: number,
  highShade: number,
  uniformMul = 1.0
): void {
  const pos = g.getAttribute('position');
  if (!pos) return;
  const colors = new Float32Array(pos.count * 3);
  const span = Math.max(0.05, maxY - minY);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, (y - minY) / span));
    const s = (lowShade + (highShade - lowShade) * t) * uniformMul;
    colors[i * 3] = s;
    colors[i * 3 + 1] = s;
    colors[i * 3 + 2] = s * 0.98;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function paintSolidColorShade(g: THREE.BufferGeometry, r: number, gCol: number, b: number): void {
  const pos = g.getAttribute('position');
  if (!pos) return;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = r;
    colors[i * 3 + 1] = gCol;
    colors[i * 3 + 2] = b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function safeMergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const normalized = parts.map((p) => normalizeGeometryForMerge(p));
  const anyHasColor = normalized.some((p) => Boolean(p.getAttribute('color')));
  if (anyHasColor) {
    normalized.forEach((p) => {
      if (!p.getAttribute('color')) {
        paintSolidColorShade(p, 1, 1, 1);
      }
    });
  }
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((p) => p.dispose());
  parts.forEach((p) => p.dispose());
  return merged || null;
}

function createTaperedBranchGeometry(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  tubularSegs = 7,
  radialSegs = 7
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const ringVerts = radialSegs + 1;
  const vertCount = (tubularSegs + 1) * ringVerts;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const radial = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    curve.getPointAt(u, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);
    // Slight buttress flare near u=0
    const flare = u < 0.2 ? 1 + (1 - u / 0.2) * 0.16 : 1;
    const rad = (rStart + (rEnd - rStart) * u) * flare;

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);
      radial.x = cos * N.x + sin * B.x;
      radial.y = cos * N.y + sin * B.y;
      radial.z = cos * N.z + sin * B.z;
      radial.normalize();

      const idx = i * ringVerts + j;
      positions[idx * 3] = P.x + rad * radial.x;
      positions[idx * 3 + 1] = P.y + rad * radial.y;
      positions[idx * 3 + 2] = P.z + rad * radial.z;

      normals[idx * 3] = radial.x;
      normals[idx * 3 + 1] = radial.y;
      normals[idx * 3 + 2] = radial.z;

      uvs[idx * 2] = v;
      uvs[idx * 2 + 1] = u * 2.5;
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setIndex(indices);
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

function createCamberedSprigQuad(w: number, h: number, camber: number, twist: number): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(w, h, 2, 2);
  const pos = geom.getAttribute('position');
  const halfW = Math.max(0.05, w * 0.5);
  const halfH = Math.max(0.05, h * 0.5);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / halfW;
    const ny = y / halfH;
    const cupZ = -(nx * nx + ny * ny) * camber * 0.5 + nx * ny * twist;
    pos.setZ(i, cupZ);
  }
  geom.computeVertexNormals();
  return geom;
}

interface CrownLobe {
  cx: number;
  cy: number;
  cz: number;
  r: number;
  sx: number;
  sy: number;
  sz: number;
}

function buildRealisticTree(
  item: {
    id: string;
    species: string;
    xCm: number;
    yCm: number;
    heightCm: number;
    spacingCm: number;
    catalogColor?: string;
    isPlanned?: boolean;
    isShadeTree?: boolean;
    rotation?: number;
  },
  centerX: number,
  centerZ: number,
  textures: OrchardTextureSet,
  growthFactor: number,
  contactAoMatBase: THREE.MeshBasicMaterial,
  isSoftwareGl: boolean,
  season: OrchardSeason
): THREE.Group {
  const group = new THREE.Group();
  const wx = (item.xCm - centerX) / 100;
  const wz = (item.yCm - centerZ) / 100;
  group.position.set(wx, 0, wz);

  const seed = hashString(`${item.id}_${item.species}`);
  const rand = seededRand(seed);
  const spec = getSpeciesVisualSpec(item.species, item.isShadeTree);
  const foliageMaps = getFoliageMaps(textures, spec.foliageKind);
  const barkTex = getBarkMap(textures, spec.barkKind);
  const lobeDetail = isSoftwareGl ? 1 : 2;
  const sNorm = normText(item.species);
  const isEvergreen = isEvergreenSpecies(sNorm, spec);
  const isWinterBare = season === 'winter' && !isEvergreen;
  const springBlossom = season === 'spring' && !isEvergreen ? getSpringBlossomInfo(sNorm) : null;
  const showFruit = shouldShowFruitForSeason(sNorm, season);

  const baseH = Math.max(0.7, (item.heightCm / 100) * growthFactor);
  const baseSpread = Math.max(0.55, (item.spacingCm / 100) * growthFactor);
  const radius = baseSpread * 0.5;
  const isPlanned = Boolean(item.isPlanned);
  const catalogColor = item.catalogColor || '#10b981';

  group.userData = {
    kind: 'tree',
    treeId: item.id,
    speciesKey: normalizeSpeciesKey(item.species),
    catalogColor,
    isShadeTree: Boolean(item.isShadeTree),
    isVine: spec.archetype === 'vine',
  };

  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex,
    bumpMap: textures.barkBump,
    bumpScale: spec.barkKind === 'rough' ? 0.055 : 0.024,
    color: isPlanned
      ? 0x9b8875
      : spec.barkKind === 'birch'
        ? 0xf4f0e8
        : spec.barkKind === 'smooth'
          ? 0xc7b19f
          : 0xbfa890,
    roughness: 0.92,
    metalness: 0.0,
    transparent: isPlanned,
    opacity: isPlanned ? 0.72 : 1,
  });
  barkMat.userData.baseColor = barkMat.color.clone();
  barkMat.userData.isTreeTintable = true;

  // Soft baked contact AO ground disc (zero shadow map cost!)
  const aoDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(baseSpread * 1.18, baseSpread * 1.18),
    contactAoMatBase
  );
  aoDisc.rotation.x = -Math.PI / 2;
  aoDisc.position.y = 0.02;
  group.add(aoDisc);

  // Refined catalog color ground marker ring (toggled via Anneaux button or active species filter)
  if (!item.isShadeTree) {
    const markerR = Math.max(0.42, Math.min(1.58, radius * 0.7));
    const markerCol = new THREE.Color(catalogColor);
    const ringMat = new THREE.MeshBasicMaterial({
      color: markerCol.clone(),
      transparent: true,
      opacity: isPlanned ? 0.56 : 0.84,
    });
    ringMat.userData.baseColor = markerCol.clone();
    ringMat.userData.isCatalogMarker = true;
    const markerRing = new THREE.Mesh(
      new THREE.TorusGeometry(markerR, Math.max(0.026, markerR * 0.042), 8, 36),
      ringMat
    );
    markerRing.rotation.x = Math.PI / 2;
    markerRing.position.y = 0.042;
    markerRing.userData.isCatalogMarkerMesh = true;
    group.add(markerRing);

    const discMat = new THREE.MeshBasicMaterial({
      color: markerCol.clone(),
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    discMat.userData.baseColor = markerCol.clone();
    discMat.userData.isCatalogMarker = true;
    const markerDisc = new THREE.Mesh(new THREE.CircleGeometry(markerR, 28), discMat);
    markerDisc.rotation.x = -Math.PI / 2;
    markerDisc.position.y = 0.032;
    markerDisc.userData.isCatalogMarkerMesh = true;
    group.add(markerDisc);
  }

  // Batched geometry collectors so richly detailed trees cost only ~4-5 draw calls each
  const barkParts: THREE.BufferGeometry[] = [];
  const innerCoreParts: THREE.BufferGeometry[] = [];
  const sprigParts: THREE.BufferGeometry[] = [];
  const placedLobes: CrownLobe[] = [];

  const treeHueJitter = (rand() - 0.5) * 0.024;
  const treeSatJitter = (rand() - 0.5) * 0.05;
  const treeLumJitter = (rand() - 0.5) * 0.055;

  const makeTreeFoliageColor = (hex: number) => {
    const col = new THREE.Color(hex);
    col.offsetHSL(treeHueJitter, treeSatJitter, treeLumJitter);
    return col;
  };

  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _mat4 = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _scale = new THREE.Vector3();

  const addInnerCore = (
    cx: number,
    cy: number,
    cz: number,
    r: number,
    sx: number,
    sy: number,
    sz: number,
    clusterSeed: number,
    shadeMul = 0.72
  ) => {
    const effectiveR = springBlossom ? r * 0.72 : r;
    const g = createOrganicFoliageGeometry(effectiveR, clusterSeed, Math.max(1, lobeDetail - 1));
    _euler.set(rand() * 0.35, rand() * Math.PI * 2, rand() * 0.35);
    _quat.setFromEuler(_euler);
    _pos.set(cx, cy, cz);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);
    g.applyMatrix4(_mat4);
    paintVertexShade(g, Math.max(0.1, cy - effectiveR * sy), cy + effectiveR * sy, 0.54 * shadeMul, 0.92 * shadeMul);
    if (!isWinterBare) {
      innerCoreParts.push(g);
    } else {
      g.dispose();
    }
    placedLobes.push({ cx, cy, cz, r, sx, sy, sz });
  };

  const addLeafSprigSpray = (
    cx: number,
    cy: number,
    cz: number,
    r: number,
    sx: number,
    sy: number,
    sz: number,
    sunBias: number, // 0..1 higher = brighter outer/top sunlit leaves
    cardPairs = 3
  ) => {
    if (isWinterBare) return;
    const cardW = Math.max(0.45, r * 2.15 * Math.max(sx, sz));
    const cardH = Math.max(0.45, r * 2.05 * sy);
    const camber = Math.min(0.24, cardW * 0.14);
    const baseYaw = rand() * Math.PI;
    const minY = Math.max(0.15, cy - cardH * 0.55);
    const maxY = cy + cardH * 0.55;

    for (let k = 0; k < cardPairs; k++) {
      const quad = createCamberedSprigQuad(
        cardW * (0.9 + rand() * 0.24),
        cardH * (0.88 + rand() * 0.24),
        camber,
        (rand() - 0.5) * 0.12
      );
      if (k === cardPairs - 1) {
        // Upper horizontal-pitched crown cap card so top-down orbit view looks lush and leafy
        _euler.set(-Math.PI / 2 + (rand() - 0.5) * 0.52, baseYaw + rand() * Math.PI, (rand() - 0.5) * 0.42);
      } else {
        const yaw = baseYaw + (k / Math.max(1, cardPairs - 1)) * Math.PI * 0.72 + (rand() - 0.5) * 0.35;
        const pitch = (rand() - 0.5) * 0.68;
        const roll = (rand() - 0.5) * 0.45;
        _euler.set(pitch, yaw, roll);
      }
      _quat.setFromEuler(_euler);
      _pos.set(
        cx + (rand() - 0.5) * r * 0.22,
        cy + (rand() - 0.5) * r * 0.18,
        cz + (rand() - 0.5) * r * 0.22
      );
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      quad.applyMatrix4(_mat4);
      const lowShade = 0.76 + sunBias * 0.18;
      const highShade = 0.96 + sunBias * 0.2;
      paintVertexShade(quad, minY, maxY, lowShade, highShade);
      sprigParts.push(quad);
    }
  };

  const attachAnchoredFruits = (count: number, colorHex: number, fruitR: number, squashY = 1.0) => {
    if (placedLobes.length === 0 || isPlanned || count <= 0) return;
    const fruitParts: THREE.BufferGeometry[] = [];
    const baseFruitCol = new THREE.Color(colorHex);
    const baseGeom = new THREE.SphereGeometry(fruitR, 7, 6);

    for (let i = 0; i < count; i++) {
      const lobe = placedLobes[i % placedLobes.length];
      const theta = rand() * Math.PI * 2;
      // Hang visibly near the sunlit outer/lower fringe of foliage clusters
      const phi = (rand() - 0.32) * Math.PI * 0.48;
      const surfaceFactor = 0.94 + rand() * 0.24;
      const lx = Math.cos(theta) * Math.cos(phi) * lobe.r * lobe.sx * surfaceFactor;
      const ly = Math.sin(phi) * lobe.r * lobe.sy * surfaceFactor * 0.85;
      const lz = Math.sin(theta) * Math.cos(phi) * lobe.r * lobe.sz * surfaceFactor;

      const fg = baseGeom.clone();
      const sVar = 0.85 + rand() * 0.32;
      _euler.set((rand() - 0.5) * 0.3, rand() * Math.PI, (rand() - 0.5) * 0.3);
      _quat.setFromEuler(_euler);
      _pos.set(lobe.cx + lx, Math.max(0.28, lobe.cy + ly), lobe.cz + lz);
      _scale.set(
        sVar * (squashY !== 1.0 ? 0.88 : 1),
        sVar * squashY,
        sVar * (squashY !== 1.0 ? 0.88 : 1)
      );
      _mat4.compose(_pos, _quat, _scale);
      fg.applyMatrix4(_mat4);

      const shade = 0.88 + rand() * 0.24;
      paintSolidColorShade(
        fg,
        baseFruitCol.r * shade,
        baseFruitCol.g * shade,
        baseFruitCol.b * shade
      );
      fruitParts.push(fg);
    }
    baseGeom.dispose();

    const mergedFruits = safeMergeGeometries(fruitParts);
    if (mergedFruits) {
      const fruitMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.34,
        metalness: 0.02,
        vertexColors: true,
      });
      fruitMat.userData.baseColor = new THREE.Color(0xffffff);
      fruitMat.userData.isTreeTintable = true;
      const fm = new THREE.Mesh(mergedFruits, fruitMat);
      group.add(fm);
    }
  };

  if (spec.archetype === 'vine') {
    const postH = Math.min(2.1, Math.max(1.5, baseH * 0.9));
    const span = Math.max(1.2, Math.min(3.2, baseSpread));
    const postMat = new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.02,
      color: 0xb69571,
      roughness: 0.9,
      metalness: 0.0,
    });
    [-span * 0.42, span * 0.42].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, postH, 6), postMat);
      post.position.set(px, postH / 2, 0);
      group.add(post);
    });
    [postH * 0.42, postH * 0.72, postH * 0.94].forEach((wy) => {
      const wire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, span * 0.86, 5),
        new THREE.MeshStandardMaterial({ color: 0x6b7280, metalness: 0.6, roughness: 0.4 })
      );
      wire.rotation.z = Math.PI / 2;
      wire.position.set(0, wy, 0);
      group.add(wire);
    });

    // Sinuous woody grape/kiwi cep splitting into two horizontal cordons along the middle wire
    const cepY = postH * 0.52;
    barkParts.push(
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3((rand() - 0.5) * 0.09, cepY * 0.48, (rand() - 0.5) * 0.07),
          new THREE.Vector3(0, cepY, 0),
        ],
        0.064,
        0.036,
        6,
        7
      )
    );
    [-1, 1].forEach((dir) => {
      barkParts.push(
        createTaperedBranchGeometry(
          [
            new THREE.Vector3(0, cepY, 0),
            new THREE.Vector3(dir * span * 0.18, cepY + 0.06, (rand() - 0.5) * 0.05),
            new THREE.Vector3(dir * span * 0.38, cepY + 0.02, 0),
          ],
          0.032,
          0.014,
          6,
          6
        )
      );
    });

    const clusterCount = 7;
    for (let i = 0; i < clusterCount; i++) {
      const t = i / (clusterCount - 1) - 0.5;
      const vx = t * span * 0.78;
      const vy = postH * (0.64 + (rand() - 0.5) * 0.16);
      const vz = (rand() - 0.5) * 0.12;
      addInnerCore(vx, vy, vz, 0.22 + rand() * 0.06, 1.05, 0.85, 0.62, seed + i * 23, 0.7);
      addLeafSprigSpray(vx, vy, vz, 0.32 + rand() * 0.07, 1.05, 0.86, 0.68, 0.55 + rand() * 0.35, 3);
    }
    if (spec.fruitColor && spec.fruitCount && showFruit) {
      attachAnchoredFruits(spec.fruitCount, spec.fruitColor, 0.068, 1.25);
    }
    if (typeof item.rotation === 'number' && Number.isFinite(item.rotation)) {
      group.rotation.y = -(item.rotation * Math.PI) / 180;
    } else {
      group.rotation.y = (rand() - 0.5) * 0.35;
    }
  } else if (spec.archetype === 'shrub') {
    const caneCount = 6;
    for (let i = 0; i < caneCount; i++) {
      const ang = (i / caneCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const reach = radius * (0.55 + rand() * 0.25);
      const hTip = baseH * (0.52 + rand() * 0.22);
      barkParts.push(
        createTaperedBranchGeometry(
          [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(Math.cos(ang) * reach * 0.42, hTip * 0.52, Math.sin(ang) * reach * 0.42),
            new THREE.Vector3(Math.cos(ang) * reach, hTip, Math.sin(ang) * reach),
          ],
          0.032,
          0.011,
          5,
          5
        )
      );
    }
    const puffCount = 6;
    for (let i = 0; i < puffCount; i++) {
      const ang = (i / Math.max(1, puffCount - 1)) * Math.PI * 2 + rand() * 0.4;
      const dist = i === 0 ? 0 : radius * (0.38 + rand() * 0.14);
      const r = i === 0 ? radius * 0.52 : radius * (0.4 + rand() * 0.1);
      const cy = baseH * (i === 0 ? 0.62 : 0.46 + rand() * 0.14);
      const cx = Math.cos(ang) * dist;
      const cz = Math.sin(ang) * dist;
      addInnerCore(cx, cy, cz, r * 0.66, 1.0, 0.78, 1.0, seed + i * 19, 0.7);
      addLeafSprigSpray(cx, cy, cz, r * 0.92, 1.0, 0.8, 1.0, i === 0 ? 0.9 : 0.5, 3);
    }
    if (spec.fruitColor && spec.fruitCount && showFruit) {
      attachAnchoredFruits(spec.fruitCount, spec.fruitColor, 0.042);
    }
  } else if (spec.archetype === 'conifer') {
    const trunkR = Math.max(0.08, baseSpread * 0.052);
    barkParts.push(
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3((rand() - 0.5) * 0.08, baseH * 0.46, (rand() - 0.5) * 0.08),
          new THREE.Vector3(0, baseH * 0.92, 0),
        ],
        trunkR * 1.25,
        trunkR * 0.18,
        7,
        7
      )
    );
    // Feathered evergreen needle-sprig whorls layered around compact dark-green inner cones
    const tiers = 6;
    for (let i = 0; i < tiers; i++) {
      const frac = i / (tiers - 1);
      const ty = baseH * (0.24 + frac * 0.64);
      const tr = radius * (1.02 - frac * 0.68);
      const coreCone = new THREE.ConeGeometry(tr * 0.68, baseH * (0.26 - frac * 0.06), 8);
      coreCone.translate(0, ty, 0);
      paintVertexShade(coreCone, ty - 0.3, ty + 0.5, 0.48, 0.72);
      innerCoreParts.push(coreCone);

      const whorlCount = i === tiers - 1 ? 3 : 5;
      for (let w = 0; w < whorlCount; w++) {
        const ang = (w / whorlCount) * Math.PI * 2 + i * 0.65 + (rand() - 0.5) * 0.25;
        const wr = tr * 0.52;
        addLeafSprigSpray(
          Math.cos(ang) * wr,
          ty - 0.08 * (1 - frac),
          Math.sin(ang) * wr,
          Math.max(0.28, tr * 0.55),
          1.12,
          0.74,
          1.12,
          0.25 + frac * 0.75,
          2
        );
      }
    }
  } else {
    const isFigOrOlive = /(figuier|olivier|amandier)/.test(sNorm);
    const trunkRatio = isFigOrOlive
      ? 0.28
      : spec.crownShape === 'wide'
        ? 0.35
        : spec.crownShape === 'vase'
          ? 0.4
          : 0.37;
    const trunkHeight = baseH * trunkRatio;
    const trunkTopR = Math.max(0.052, Math.min(0.28, radius * 0.088 + baseH * 0.015));
    const trunkBotR = trunkTopR * 1.48;

    // 1. Root buttress flares anchored into ground
    const buttressCount = 4;
    const buttressYaw = rand() * Math.PI * 2;
    for (let b = 0; b < buttressCount; b++) {
      const ang = buttressYaw + (b / buttressCount) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const rootReach = trunkBotR * (2.1 + rand() * 0.55);
      barkParts.push(
        createTaperedBranchGeometry(
          [
            new THREE.Vector3(Math.cos(ang) * trunkBotR * 0.35, 0.26, Math.sin(ang) * trunkBotR * 0.35),
            new THREE.Vector3(Math.cos(ang) * rootReach * 0.58, 0.08, Math.sin(ang) * rootReach * 0.58),
            new THREE.Vector3(Math.cos(ang) * rootReach, -0.02, Math.sin(ang) * rootReach),
          ],
          trunkBotR * 0.56,
          trunkBotR * 0.16,
          4,
          5
        )
      );
    }

    // 2. Organic sinuous tapered trunk
    const leanX = (rand() - 0.5) * Math.min(0.24, radius * 0.12);
    const leanZ = (rand() - 0.5) * Math.min(0.24, radius * 0.12);
    const crownBreak = new THREE.Vector3(leanX * 0.85, trunkHeight * 1.04, leanZ * 0.85);
    barkParts.push(
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0, -0.02, 0),
          new THREE.Vector3(leanX * 0.45, trunkHeight * 0.48, leanZ * 0.45),
          crownBreak,
        ],
        trunkBotR,
        trunkTopR,
        7,
        8
      )
    );

    // 3. Curved primary scaffold boughs + secondary forked branches reaching into outer canopy
    const crownH = baseH - trunkHeight;
    const crownCenterY = trunkHeight + crownH * 0.42;
    const wideScale = spec.crownShape === 'wide' ? 1.18 : spec.crownShape === 'vase' ? 0.96 : 1.04;
    const tallScale = spec.crownShape === 'vase' ? 1.08 : spec.crownShape === 'wide' ? 0.8 : 0.9;
    const limbCount = isFigOrOlive ? 5 : 4 + Math.floor(rand() * 2);
    const branchTips: Array<{ x: number; y: number; z: number; ang: number }> = [];
    const limbStartAngle = rand() * Math.PI * 2;

    for (let i = 0; i < limbCount; i++) {
      const ang = limbStartAngle + (i / limbCount) * Math.PI * 2 + (rand() - 0.5) * 0.46;
      const reachFrac = spec.crownShape === 'wide' ? 0.62 : spec.crownShape === 'vase' ? 0.48 : 0.54;
      const reach = Math.max(0.45, radius * (reachFrac + rand() * 0.16) * wideScale);
      const lift = crownH * (spec.crownShape === 'vase' ? 0.54 : spec.crownShape === 'wide' ? 0.36 : 0.46);
      const midPt = new THREE.Vector3(
        crownBreak.x + Math.cos(ang) * reach * 0.48 + (rand() - 0.5) * 0.12,
        crownBreak.y + lift * 0.48,
        crownBreak.z + Math.sin(ang) * reach * 0.48 + (rand() - 0.5) * 0.12
      );
      const tipPt = new THREE.Vector3(
        crownBreak.x + Math.cos(ang) * reach,
        crownBreak.y + lift * (0.85 + rand() * 0.25),
        crownBreak.z + Math.sin(ang) * reach
      );

      barkParts.push(
        createTaperedBranchGeometry([crownBreak.clone(), midPt, tipPt], trunkTopR * 0.62, trunkTopR * 0.22, 6, 6)
      );
      branchTips.push({ x: tipPt.x, y: tipPt.y, z: tipPt.z, ang });

      // Secondary fork branching upward & outward from mid-limb for authentic orchard architecture
      const forkAng = ang + (i % 2 === 0 ? 1 : -1) * (0.36 + rand() * 0.24);
      const forkTip = new THREE.Vector3(
        midPt.x + Math.cos(forkAng) * reach * 0.48,
        midPt.y + lift * (0.45 + rand() * 0.22),
        midPt.z + Math.sin(forkAng) * reach * 0.48
      );
      barkParts.push(
        createTaperedBranchGeometry([midPt.clone(), forkTip], trunkTopR * 0.34, trunkTopR * 0.12, 4, 5)
      );

      // Extra fine winter crown twigs so bare dormant trees display graceful branching
      if (isWinterBare) {
        const twigAngA = ang + (rand() - 0.5) * 0.45;
        const twigTipA = new THREE.Vector3(
          tipPt.x + Math.cos(twigAngA) * reach * 0.28,
          tipPt.y + lift * (0.22 + rand() * 0.18),
          tipPt.z + Math.sin(twigAngA) * reach * 0.28
        );
        const twigTipB = new THREE.Vector3(
          forkTip.x + Math.cos(forkAng - 0.32) * reach * 0.24,
          forkTip.y + lift * (0.2 + rand() * 0.16),
          forkTip.z + Math.sin(forkAng - 0.32) * reach * 0.24
        );
        barkParts.push(
          createTaperedBranchGeometry([tipPt.clone(), twigTipA], trunkTopR * 0.18, trunkTopR * 0.06, 4, 4),
          createTaperedBranchGeometry([forkTip.clone(), twigTipB], trunkTopR * 0.12, trunkTopR * 0.05, 4, 4)
        );
      }
    }

    // 4. Layered canopy: shaded inner core + airy outer botanical leaf-sprig clusters
    const innerCount = spec.archetype === 'shade' ? 7 : 5;
    addInnerCore(
      leanX * 0.4,
      crownCenterY + crownH * 0.14,
      leanZ * 0.4,
      radius * 0.48,
      wideScale,
      tallScale,
      wideScale,
      seed + 11,
      0.72
    );
    // Top sunlit crown sprays
    addLeafSprigSpray(
      leanX * 0.35,
      crownCenterY + crownH * 0.34,
      leanZ * 0.35,
      radius * 0.56,
      wideScale,
      tallScale * 0.9,
      wideScale,
      0.98,
      isSoftwareGl ? 3 : 4
    );

    // Inner sub-cores around boughs (keep placedLobes anchored near branches for fruits)
    for (let i = 0; i < innerCount - 1; i++) {
      const tip = branchTips[i % branchTips.length];
      const cr = radius * (0.36 + rand() * 0.1);
      addInnerCore(
        tip.x * 0.78,
        Math.max(trunkHeight + cr * 0.2, tip.y * 0.96),
        tip.z * 0.78,
        cr,
        wideScale * 0.95,
        tallScale * 0.88,
        wideScale * 0.95,
        seed + 29 + i * 17,
        0.68
      );
    }

    // Rich outer scalloped leaf-sprig clusters framing boughs + upper/mid canopy layers
    const outerSprigCount = spec.archetype === 'shade' ? 11 : 8;
    for (let i = 0; i < outerSprigCount; i++) {
      const tip = branchTips[i % branchTips.length];
      const isUpperTier = i >= branchTips.length;
      const angJitter = tip.ang + (isUpperTier ? 0.38 : 0) + (rand() - 0.5) * 0.35;
      const radialDist = radius * (isUpperTier ? 0.34 + rand() * 0.16 : 0.48 + rand() * 0.18);
      const syPos = isUpperTier
        ? crownCenterY + crownH * (0.18 + rand() * 0.22)
        : Math.max(trunkHeight + radius * 0.16, tip.y + (rand() - 0.35) * crownH * 0.18);
      const sr = radius * (isUpperTier ? 0.44 + rand() * 0.12 : 0.48 + rand() * 0.12);
      addLeafSprigSpray(
        Math.cos(angJitter) * radialDist * wideScale,
        syPos,
        Math.sin(angJitter) * radialDist * wideScale,
        sr,
        wideScale,
        tallScale * 0.86,
        wideScale,
        isUpperTier ? 0.9 : 0.52 + rand() * 0.28,
        isSoftwareGl ? 2 : 3
      );
    }

    if (spec.fruitColor && spec.fruitCount && showFruit) {
      const baseFruitR = Math.max(0.042, Math.min(0.072, radius * 0.042)) * (spec.fruitScale || 1.0);
      attachAnchoredFruits(spec.fruitCount, spec.fruitColor, baseFruitR);
    }
  }

  // Emit merged bark skeleton mesh
  const mergedBark = safeMergeGeometries(barkParts);
  if (mergedBark) {
    const barkMesh = new THREE.Mesh(mergedBark, barkMat);
    group.add(barkMesh);
  }

  // Resolve seasonal foliage tint & sprig texture
  const autumnPalette = season === 'autumn' && !isEvergreen ? getAutumnFoliageColors(sNorm) : null;
  const resolvedCoreHex = springBlossom
    ? springBlossom.coreTint
    : autumnPalette
      ? autumnPalette[2]
      : season === 'spring' && !isEvergreen
        ? new THREE.Color(spec.foliageColors[2] ?? spec.foliageColors[0]).lerp(new THREE.Color(0x558a2d), 0.45).getHex()
        : (spec.foliageColors[2] ?? spec.foliageColors[0]);
  const resolvedSprigHex = springBlossom
    ? springBlossom.sprigTint
    : autumnPalette
      ? autumnPalette[1]
      : season === 'spring' && !isEvergreen
        ? new THREE.Color(spec.foliageColors[1] ?? spec.foliageColors[0]).lerp(new THREE.Color(0x7ebb42), 0.52).getHex()
        : (spec.foliageColors[1] ?? spec.foliageColors[0]);
  const activeSprigTexture = springBlossom ? textures.blossomSprigMap : foliageMaps.sprigMap;

  // Emit merged shaded inner crown core
  const mergedInner = safeMergeGeometries(innerCoreParts);
  if (mergedInner) {
    const coreColor = makeTreeFoliageColor(resolvedCoreHex);
    const coreMat = new THREE.MeshStandardMaterial({
      map: foliageMaps.map,
      bumpMap: foliageMaps.bumpMap,
      bumpScale: spec.foliageKind === 'needle' ? 0.05 : 0.036,
      color: coreColor,
      roughness: 0.9,
      metalness: 0.0,
      vertexColors: true,
      transparent: isPlanned,
      opacity: isPlanned ? 0.55 : 1,
    });
    coreMat.userData.baseColor = coreColor.clone();
    coreMat.userData.isTreeTintable = true;
    group.add(new THREE.Mesh(mergedInner, coreMat));
  }

  // Emit merged outer botanical alpha-cutout leaf/blossom sprig canopy
  const mergedSprigs = safeMergeGeometries(sprigParts);
  if (mergedSprigs) {
    const sprigColor = springBlossom
      ? new THREE.Color(resolvedSprigHex).offsetHSL((rand() - 0.5) * 0.01, (rand() - 0.5) * 0.04, (rand() - 0.5) * 0.03)
      : makeTreeFoliageColor(resolvedSprigHex);
    const sprigMat = new THREE.MeshStandardMaterial({
      map: activeSprigTexture,
      color: sprigColor,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: springBlossom ? 0.68 : spec.foliageKind === 'dense' ? 0.72 : 0.8,
      metalness: 0.0,
      vertexColors: true,
      transparent: isPlanned,
      opacity: isPlanned ? 0.68 : 1,
    });
    sprigMat.userData.baseColor = sprigColor.clone();
    sprigMat.userData.isTreeTintable = true;
    group.add(new THREE.Mesh(mergedSprigs, sprigMat));
  }

  // Wooden stake collar for planned trees
  if (isPlanned) {
    const stakeMat = new THREE.MeshStandardMaterial({ color: 0xd9a036, roughness: 0.7, metalness: 0.0 });
    const stake = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.028, Math.min(1.5, baseH * 0.65), 6),
      stakeMat
    );
    stake.position.set(0.22, Math.min(1.5, baseH * 0.65) / 2, 0);
    group.add(stake);
  }

  return group;
}

function classifyStructure(structure: Structure): {
  kind: 'wall' | 'fence' | 'hedge' | 'building' | 'greenhouse' | 'path' | 'water' | 'vegetable_garden' | 'bed' | 'landmark';
} {
  const type = normText(structure.type || '');
  const label = normText(`${structure.name || ''} ${structure.type || ''}`);
  if (type === 'landmark') return { kind: 'landmark' };
  if (type === 'water' || /(bassin|mare|piscine|etang|eau|puits|cuve)/.test(label)) return { kind: 'water' };
  if (type === 'path' || /(allee|chemin|terrasse|dalle|pavage|gravier|parking)/.test(label)) return { kind: 'path' };
  if (type === 'raised_bed' || type === 'bed') return { kind: 'bed' };
  if (type === 'vegetable_garden') return { kind: 'vegetable_garden' };
  if (/(carre|bac|compost|butte|planche|jardiniere)/.test(label)) return { kind: 'bed' };
  if (/(zone potag|potager|potagere)/.test(label)) return { kind: 'vegetable_garden' };
  if (type === 'hedge' || /(haie|brise-vent|arbuste)/.test(label)) return { kind: 'hedge' };
  if (type === 'greenhouse' || /(serre|tunnel|verriere|chassis|maraich)/.test(label)) return { kind: 'greenhouse' };
  if (type === 'fence' || /(cloture|barriere|grillage|palissade|portail)/.test(label)) return { kind: 'fence' };
  if (type === 'wall' || /(mur|muret)/.test(label)) return { kind: 'wall' };
  if (type === 'building' || /(maison|cabanon|abri|hangar|garage|grange|atelier|poulailler|pergola)/.test(label)) {
    return { kind: 'building' };
  }
  return { kind: 'wall' };
}

function buildLinearWallOrFence(
  structure: Structure,
  kind: 'wall' | 'fence' | 'hedge',
  lengthM: number,
  thicknessM: number,
  heightM: number,
  textures: OrchardTextureSet,
  season: OrchardSeason = 'summer'
): THREE.Group {
  const g = new THREE.Group();
  const baseColor = structure.color && structure.color !== 'transparent' ? structure.color : undefined;

  if (kind === 'hedge') {
    const rand = seededRand(hashString(structure.id));
    const thick = Math.max(0.65, thicknessM);
    const hedgeLabel = normText(`${structure.name || ''} ${structure.type || ''}`);
    const isEvergreenHedge = /(thuya|cypres|laurier|persistant|buis|if|eleagnus|troene)/.test(hedgeLabel);
    const seasonCoreTarget =
      season === 'winter' && !isEvergreenHedge
        ? 0x62503e
        : season === 'autumn' && !isEvergreenHedge
          ? 0x7b5622
          : season === 'spring'
            ? 0x45792b
            : season === 'winter'
              ? 0x2c4b27
              : 0x3a6427;
    const seasonSprigTarget =
      season === 'winter' && !isEvergreenHedge
        ? 0x755f48
        : season === 'autumn' && !isEvergreenHedge
          ? 0xb57a29
          : season === 'spring'
            ? 0x66a33e
            : season === 'winter'
              ? 0x34592d
              : 0x528238;
    const baseHue = baseColor
      ? new THREE.Color(baseColor).lerp(new THREE.Color(seasonCoreTarget), 0.72)
      : new THREE.Color(seasonCoreTarget);
    const coreMat = new THREE.MeshStandardMaterial({
      map: season === 'winter' && !isEvergreenHedge ? textures.barkMap : textures.foliageDenseMap,
      bumpMap: season === 'winter' && !isEvergreenHedge ? textures.barkBump : textures.foliageDenseBump,
      bumpScale: 0.045,
      color: baseHue.clone().multiplyScalar(0.76),
      roughness: 0.92,
      metalness: 0.0,
      vertexColors: true,
    });

    const coreParts: THREE.BufferGeometry[] = [];
    const sprigParts: THREE.BufferGeometry[] = [];
    const _q = new THREE.Quaternion();
    const _e = new THREE.Euler();
    const _m = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _s = new THREE.Vector3();

    // Recessed dark core avoids light gaps without boxy edges
    const coreBox = new THREE.BoxGeometry(Math.max(0.1, lengthM - 0.3), heightM * 0.68, thick * 0.44);
    coreBox.translate(0, heightM * 0.34, 0);
    paintVertexShade(coreBox, 0, heightM, 0.56, 0.82);
    coreParts.push(coreBox);

    const spacing = Math.max(0.85, Math.min(1.35, thick * 1.1));
    const count = Math.max(2, Math.ceil(lengthM / spacing) + 1);
    const sprigLoops = season === 'winter' && !isEvergreenHedge ? 1 : 3;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const px = -lengthM / 2 + t * lengthM;
      const pz = (rand() - 0.5) * thick * 0.16;
      const hVar = heightM * (0.88 + rand() * 0.22);
      const r = thick * (0.56 + rand() * 0.14);

      const corePuff = createOrganicFoliageGeometry(r * 0.78, hashString(structure.id) + i * 29, 1);
      _e.set(0, rand() * Math.PI, 0);
      _q.setFromEuler(_e);
      _p.set(px, hVar * 0.5, pz);
      _s.set(1.12 + rand() * 0.18, (hVar * 0.48) / r, 0.88 + rand() * 0.16);
      _m.compose(_p, _q, _s);
      corePuff.applyMatrix4(_m);
      paintVertexShade(corePuff, 0, hVar, 0.54, 0.85);
      coreParts.push(corePuff);

      // Botanical dense leaf-sprig cards along outer face & top crest
      const cardW = Math.max(0.65, r * 2.15);
      const cardH = Math.max(0.65, hVar * 0.62);
      for (let k = 0; k < sprigLoops; k++) {
        const quad = createCamberedSprigQuad(cardW, cardH, Math.min(0.18, cardW * 0.12), (rand() - 0.5) * 0.1);
        if (k === 2) {
          _e.set(-Math.PI / 2 + (rand() - 0.5) * 0.38, rand() * Math.PI, (rand() - 0.5) * 0.3);
          _p.set(px, hVar * 0.88, pz);
        } else {
          _e.set((rand() - 0.5) * 0.4, (k === 0 ? 0.15 : 1.55) + (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.25);
          _p.set(px + (rand() - 0.5) * 0.15, hVar * (0.46 + rand() * 0.22), pz + (rand() - 0.5) * thick * 0.32);
        }
        _q.setFromEuler(_e);
        _s.set(1, 1, 1);
        _m.compose(_p, _q, _s);
        quad.applyMatrix4(_m);
        paintVertexShade(quad, 0, hVar, k === 2 ? 0.94 : 0.74, k === 2 ? 1.12 : 1.04);
        sprigParts.push(quad);
      }
    }

    const mergedCore = safeMergeGeometries(coreParts);
    if (mergedCore) g.add(new THREE.Mesh(mergedCore, coreMat));

    const mergedSprigs = safeMergeGeometries(sprigParts);
    if (mergedSprigs) {
      const sprigMat = new THREE.MeshStandardMaterial({
        map: textures.leafSprigDenseMap,
        color: baseHue.clone().lerp(new THREE.Color(seasonSprigTarget), 0.65),
        alphaTest: 0.38,
        side: THREE.DoubleSide,
        roughness: 0.76,
        metalness: 0.0,
        vertexColors: true,
      });
      g.add(new THREE.Mesh(mergedSprigs, sprigMat));
    }
    return g;
  }

  if (kind === 'fence') {
    const label = normText(`${structure.name || ''} ${structure.type || ''}`);
    const isMetal = /(grillage|fer|acier|metal|alu)/.test(label);
    const postMat = new THREE.MeshStandardMaterial({
      map: isMetal ? undefined : textures.woodMap,
      bumpMap: isMetal ? undefined : textures.woodBump,
      bumpScale: 0.025,
      color: isMetal ? 0x4b5563 : baseColor ? new THREE.Color(baseColor).lerp(new THREE.Color(0x8c6239), 0.4) : 0x9c7246,
      roughness: isMetal ? 0.38 : 0.86,
      metalness: isMetal ? 0.78 : 0.0,
    });

    const postSpacing = Math.max(1.4, Math.min(2.4, lengthM / Math.max(1, Math.round(lengthM / 2))));
    const postCount = Math.max(2, Math.round(lengthM / postSpacing) + 1);
    const postSize = Math.max(0.06, Math.min(0.11, thicknessM));
    for (let i = 0; i < postCount; i++) {
      const x = -lengthM / 2 + (i / (postCount - 1)) * lengthM;
      const post = new THREE.Mesh(new THREE.BoxGeometry(postSize, heightM * 1.04, postSize), postMat);
      post.position.set(x, heightM * 0.52, 0);
      g.add(post);
    }
    // Horizontal rails
    [0.24, 0.84].forEach((frac) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(lengthM, 0.055, postSize * 0.55), postMat);
      rail.position.y = heightM * frac;
      g.add(rail);
    });
    // Wire mesh infill or wooden slats
    if (isMetal) {
      const meshPanel = new THREE.Mesh(
        new THREE.BoxGeometry(lengthM, heightM * 0.82, 0.02),
        new THREE.MeshStandardMaterial({
          color: 0x374151,
          transparent: true,
          opacity: 0.32,
          roughness: 0.45,
          metalness: 0.65,
          depthWrite: false,
        })
      );
      meshPanel.position.y = heightM * 0.52;
      g.add(meshPanel);
    } else {
      const slatCount = Math.min(60, Math.max(4, Math.round(lengthM / 0.24)));
      for (let i = 0; i < slatCount; i++) {
        const x = -lengthM / 2 + ((i + 0.5) / slatCount) * lengthM;
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.085, heightM * 0.9, 0.025), postMat);
        slat.position.set(x, heightM * 0.5, 0);
        g.add(slat);
      }
    }
    return g;
  }

  // Solid stone/masonry wall with warm textured faces, coping cap & proportional end piers
  const wallTex = textures.stoneMap.clone();
  wallTex.needsUpdate = true;
  wallTex.userData.ownedByObject = true;
  wallTex.repeat.set(Math.max(1, lengthM / 2.6), Math.max(1, heightM / 2.0));
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    bumpMap: textures.stoneBump,
    bumpScale: 0.045,
    color: baseColor ? new THREE.Color(baseColor).lerp(new THREE.Color(0xd7ccba), 0.52) : 0xd2c7b4,
    roughness: 0.9,
    metalness: 0.0,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xb4ab9b,
    roughness: 0.78,
    metalness: 0.0,
  });
  const thick = Math.max(0.18, thicknessM);
  const body = new THREE.Mesh(new THREE.BoxGeometry(lengthM, heightM, thick), wallMat);
  body.position.y = heightM / 2;
  g.add(body);

  const coping = new THREE.Mesh(new THREE.BoxGeometry(lengthM + 0.08, 0.11, thick + 0.1), capMat);
  coping.position.y = heightM + 0.055;
  g.add(coping);

  // Only draw end piers for narrow garden walls so thick structures never sprout pale white side blocks
  if (thick < 1.1) {
    const pierSize = Math.min(0.65, thick * 1.32);
    [-lengthM / 2, lengthM / 2].forEach((px) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(pierSize, heightM + 0.12, pierSize), capMat);
      pier.position.set(px, (heightM + 0.12) / 2, 0);
      g.add(pier);
    });
  }
  return g;
}

function buildGreenhouse(
  structure: Structure,
  wM: number,
  dM: number,
  hM: number,
  isTunnel: boolean,
  textures: OrchardTextureSet,
  isSoftwareGl: boolean,
  season: OrchardSeason = 'summer'
): THREE.Group {
  const g = new THREE.Group();
  const rand = seededRand(hashString(`${structure.id}-gh-${season}`));

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xbec7ce,
    metalness: 0.82,
    roughness: 0.28,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x5c6670,
    metalness: 0.68,
    roughness: 0.36,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    color: 0xc5beb2,
    roughness: 0.9,
    metalness: 0.0,
  });
  // Clear tinted glazing so interior crop rows and stakes remain clearly visible
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: isTunnel ? 0xeaf4f7 : 0xd9eef7,
    transparent: true,
    opacity: isTunnel ? 0.24 : isSoftwareGl ? 0.22 : 0.26,
    roughness: isTunnel ? 0.24 : 0.08,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const soilTex = textures.soilMap.clone();
  soilTex.needsUpdate = true;
  soilTex.userData.ownedByObject = true;
  soilTex.repeat.set(Math.max(1, wM / 1.8), Math.max(1, dM / 1.8));
  const soilMat = new THREE.MeshStandardMaterial({
    map: soilTex,
    bumpMap: textures.soilBump,
    bumpScale: 0.04,
    color: season === 'winter' ? 0x624833 : 0x6c4c33,
    roughness: 0.96,
    metalness: 0.0,
  });
  const bedBoardMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    color: 0x8b6540,
    roughness: 0.86,
    metalness: 0.0,
  });
  const stakeMat = new THREE.MeshStandardMaterial({
    color: 0xc4a46a,
    roughness: 0.82,
    metalness: 0.0,
  });
  const pathMat = new THREE.MeshStandardMaterial({
    map: textures.gravelMap,
    color: 0xcfc6b5,
    roughness: 0.94,
    metalness: 0.0,
  });

  // Interior orientation & shared ground pad
  const alongX = wM >= dM;
  const len = alongX ? wM : dM;
  const span = alongX ? dM : wM;

  const floorPad = new THREE.Mesh(
    new THREE.BoxGeometry(wM * 0.96, 0.04, dM * 0.96),
    span >= 2.2 ? pathMat : soilMat
  );
  floorPad.position.y = 0.02;
  g.add(floorPad);

  // Build interior cultivation beds, bamboo stakes, and season-aware crops
  const innerLen = Math.max(0.5, len - 0.52);
  const innerSpan = Math.max(0.5, span - 0.36);
  const bedCount = innerSpan >= 4.2 ? 3 : innerSpan >= 1.9 ? 2 : 1;
  const bedConfigs: Array<{ crossCenter: number; bedWidth: number }> = [];

  if (bedCount === 1) {
    bedConfigs.push({ crossCenter: 0, bedWidth: innerSpan * 0.86 });
  } else if (bedCount === 2) {
    const walkway = Math.max(0.45, Math.min(0.85, innerSpan * 0.24));
    const bw = (innerSpan - walkway) / 2;
    bedConfigs.push(
      { crossCenter: -(walkway / 2 + bw / 2), bedWidth: bw },
      { crossCenter: walkway / 2 + bw / 2, bedWidth: bw }
    );
  } else {
    const bw = innerSpan * 0.24;
    bedConfigs.push(
      { crossCenter: -innerSpan * 0.35, bedWidth: bw },
      { crossCenter: 0, bedWidth: bw * 0.95 },
      { crossCenter: innerSpan * 0.35, bedWidth: bw }
    );
  }

  const stakeGeoms: THREE.BufferGeometry[] = [];
  const wireGeoms: THREE.BufferGeometry[] = [];
  const foliageGeoms: THREE.BufferGeometry[] = [];
  const fruitGeoms: THREE.BufferGeometry[] = [];
  const fleeceGeoms: THREE.BufferGeometry[] = [];

  const cropColorHex =
    season === 'spring'
      ? 0x67a842
      : season === 'summer'
        ? 0x3f8430
        : season === 'autumn'
          ? 0x6e8534
          : 0x4b7444;
  const fruitColorHex = season === 'autumn' ? 0xd96b2b : 0xd9382c;
  const maxCropH = Math.max(0.65, Math.min(hM * 0.56, 1.48));
  const bedH = 0.14;

  const placeLocalBox = (
    geomList: THREE.BufferGeometry[],
    sx: number,
    sy: number,
    sz: number,
    lx: number,
    ly: number,
    lz: number
  ) => {
    const box = new THREE.BoxGeometry(sx, sy, sz);
    box.translate(lx, ly, lz);
    geomList.push(box);
  };

  bedConfigs.forEach((bc, bIdx) => {
    const bedW = alongX ? innerLen : bc.bedWidth;
    const bedD = alongX ? bc.bedWidth : innerLen;
    const bx = alongX ? 0 : bc.crossCenter;
    const bz = alongX ? bc.crossCenter : 0;

    // Timber border + raised soil slab
    const border = new THREE.Mesh(new THREE.BoxGeometry(bedW, bedH, bedD), bedBoardMat);
    border.position.set(bx, bedH / 2 + 0.03, bz);
    g.add(border);

    const soilTop = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.15, bedW - 0.1), 0.04, Math.max(0.15, bedD - 0.1)),
      soilMat
    );
    soilTop.position.set(bx, bedH + 0.04, bz);
    g.add(soilTop);

    // Sub-rows of stakes & plants inside each bed
    const rowStepU = season === 'winter' ? 0.85 : 0.62;
    const crossOffsets = bc.bedWidth >= 0.95 ? [-bc.bedWidth * 0.24, bc.bedWidth * 0.24] : [0];
    const startU = -innerLen / 2 + 0.34;
    const endU = innerLen / 2 - 0.34;

    crossOffsets.forEach((co, rIdx) => {
      const hasTallStakes =
        season !== 'winter' &&
        (season === 'summer' || (season === 'autumn' && bIdx % 2 === 0) || (season === 'spring' && rIdx === 0));

      if (hasTallStakes && endU - startU > 0.6) {
        const wireH = bedH + maxCropH * (season === 'spring' ? 0.42 : 0.72);
        const wireLen = endU - startU;
        const wx = alongX ? 0 : bc.crossCenter + co;
        const wz = alongX ? bc.crossCenter + co : 0;
        placeLocalBox(
          wireGeoms,
          alongX ? wireLen : 0.018,
          0.018,
          alongX ? 0.018 : wireLen,
          wx,
          wireH,
          wz
        );
      }

      for (let u = startU; u <= endU + 0.01; u += rowStepU) {
        const px = alongX ? u : bc.crossCenter + co;
        const pz = alongX ? bc.crossCenter + co : u;

        if (hasTallStakes) {
          const sH = maxCropH * (0.85 + rand() * 0.2);
          const stake = new THREE.CylinderGeometry(0.018, 0.022, sH, 5);
          stake.rotateZ((rand() - 0.5) * 0.07);
          stake.rotateX((rand() - 0.5) * 0.07);
          stake.translate(px, bedH + sH / 2 + 0.02, pz);
          stakeGeoms.push(stake);

          // Leafy plant volumes climbing the stake
          const tiers = season === 'spring' ? 1 : season === 'summer' ? 3 : 2;
          for (let t = 0; t < tiers; t++) {
            const frac = (t + 0.6) / (tiers + 0.5);
            const r = season === 'spring' ? 0.14 : 0.17 + (1 - frac) * 0.07;
            const puff = new THREE.IcosahedronGeometry(r, 0);
            puff.scale(1.0 + rand() * 0.25, 0.8 + rand() * 0.35, 1.0 + rand() * 0.25);
            puff.translate(
              px + (rand() - 0.5) * 0.06,
              bedH + 0.08 + frac * maxCropH * (season === 'spring' ? 0.45 : 0.78),
              pz + (rand() - 0.5) * 0.06
            );
            foliageGeoms.push(puff);

            if ((season === 'summer' || (season === 'autumn' && rand() > 0.45)) && rand() > 0.28) {
              const fruit = new THREE.SphereGeometry(0.042, 5, 4);
              fruit.translate(
                px + (rand() - 0.5) * 0.22,
                bedH + 0.12 + frac * maxCropH * 0.72,
                pz + (rand() - 0.5) * 0.22
              );
              fruitGeoms.push(fruit);
            }
          }
        } else {
          // Low winter greens or spring lettuce tufts
          const puff = new THREE.IcosahedronGeometry(season === 'winter' ? 0.14 : 0.17, 0);
          puff.scale(1.1, 0.58 + rand() * 0.22, 1.1);
          puff.translate(px + (rand() - 0.5) * 0.04, bedH + 0.12, pz + (rand() - 0.5) * 0.04);
          foliageGeoms.push(puff);
        }
      }
    });

    // Subtle fleece cloche / mini hoop cover on one winter bed
    if (season === 'winter' && bIdx === 0 && innerLen > 1.4) {
      const miniR = Math.min(0.46, bc.bedWidth * 0.44);
      const miniShell = new THREE.CylinderGeometry(miniR, miniR, innerLen * 0.78, 10, 1, true, 0, Math.PI);
      miniShell.rotateZ(Math.PI / 2);
      if (!alongX) miniShell.rotateY(Math.PI / 2);
      miniShell.translate(bx, bedH + 0.05, bz);
      fleeceGeoms.push(miniShell);
    }
  });

  const mergedStakes = safeMergeGeometries(stakeGeoms);
  if (mergedStakes) g.add(new THREE.Mesh(mergedStakes, stakeMat));
  const mergedWires = safeMergeGeometries(wireGeoms);
  if (mergedWires) g.add(new THREE.Mesh(mergedWires, darkMetalMat));
  const mergedFoliage = safeMergeGeometries(foliageGeoms);
  if (mergedFoliage) {
    g.add(
      new THREE.Mesh(
        mergedFoliage,
        new THREE.MeshStandardMaterial({
          map: textures.foliageDenseMap,
          color: cropColorHex,
          roughness: 0.85,
          metalness: 0.0,
        })
      )
    );
  }
  const mergedFruits = safeMergeGeometries(fruitGeoms);
  if (mergedFruits) {
    g.add(
      new THREE.Mesh(
        mergedFruits,
        new THREE.MeshStandardMaterial({
          color: fruitColorHex,
          roughness: 0.42,
          metalness: 0.0,
        })
      )
    );
  }
  const mergedFleece = safeMergeGeometries(fleeceGeoms);
  if (mergedFleece) {
    const fleeceMesh = new THREE.Mesh(
      mergedFleece,
      new THREE.MeshStandardMaterial({
        color: 0xf4f6f0,
        transparent: true,
        opacity: 0.48,
        roughness: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    fleeceMesh.renderOrder = 2;
    g.add(fleeceMesh);
  }

  // Small terracotta pots near the doorway for grounded scale
  if (len >= 2.2 && span >= 1.8) {
    const potMat = new THREE.MeshStandardMaterial({ color: 0xbf6844, roughness: 0.78, metalness: 0.0 });
    for (let i = 0; i < 2; i++) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.24, 8), potMat);
      const offAlong = len / 2 - 0.38;
      const offCross = (i === 0 ? -1 : 1) * Math.min(0.45, span * 0.24);
      if (alongX) pot.position.set(offAlong, 0.16, offCross);
      else pot.position.set(offCross, 0.16, offAlong);
      g.add(pot);
    }
  }

  if (isTunnel) {
    // True arched polyethylene tunnel along the longer axis
    const archR = span / 2;
    const archHScale = Math.max(0.6, Math.min(1.6, hM / Math.max(0.8, archR)));

    const shellGeom = new THREE.CylinderGeometry(archR, archR, len, 20, 1, true, 0, Math.PI);
    const shell = new THREE.Mesh(shellGeom, glassMat);
    shell.rotation.z = Math.PI / 2;
    shell.scale.set(archHScale, 1, 1);
    shell.position.y = 0;
    shell.renderOrder = 4;
    if (!alongX) shell.rotation.y = Math.PI / 2;
    g.add(shell);

    // End caps & timber/metal doorway frame
    const endGeom = new THREE.CircleGeometry(archR, 20, 0, Math.PI);
    const doorW = Math.min(0.95, span * 0.34);
    const doorH = Math.min(1.88, hM * 0.74);
    [-len / 2, len / 2].forEach((offset) => {
      const cap = new THREE.Mesh(endGeom, glassMat);
      cap.scale.set(1, archHScale, 1);
      if (alongX) {
        cap.rotation.y = Math.PI / 2;
        cap.position.x = offset;
      } else {
        cap.position.z = offset;
      }
      cap.renderOrder = 4;
      g.add(cap);

      // Door jambs & lintel
      [-doorW / 2, doorW / 2].forEach((sideOff) => {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.05, doorH, 0.05), metalMat);
        if (alongX) jamb.position.set(offset, doorH / 2, sideOff);
        else jamb.position.set(sideOff, doorH / 2, offset);
        g.add(jamb);
      });
      const lintel = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? 0.055 : doorW + 0.05, 0.055, alongX ? doorW + 0.05 : 0.055),
        metalMat
      );
      if (alongX) lintel.position.set(offset, doorH, 0);
      else lintel.position.set(0, doorH, offset);
      g.add(lintel);
    });

    // Steel hoop ribs & longitudinal purlins
    const ribCount = Math.max(3, Math.round(len / 1.75) + 1);
    for (let i = 0; i < ribCount; i++) {
      const off = -len / 2 + (i / (ribCount - 1)) * len;
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(archR, 0.032, 6, 24, Math.PI), metalMat);
      hoop.scale.set(1, archHScale, 1);
      if (alongX) {
        hoop.rotation.y = Math.PI / 2;
        hoop.position.x = off;
      } else {
        hoop.position.z = off;
      }
      g.add(hoop);
    }

    // Ridge & side purlin bars connecting all hoops
    [Math.PI / 2, Math.PI * 0.25, Math.PI * 0.75].forEach((theta) => {
      const pCross = Math.cos(theta) * archR;
      const pY = Math.sin(theta) * archR * archHScale;
      const purlin = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? len : 0.03, 0.03, alongX ? 0.03 : len),
        metalMat
      );
      if (alongX) purlin.position.set(0, pY, pCross);
      else purlin.position.set(pCross, pY, 0);
      g.add(purlin);
    });
    return g;
  }

  // Classic rectangular glazed greenhouse with low dwarf curb, pitched roof & mullions
  const curbH = Math.min(0.28, hM * 0.14);
  const wallH = hM * 0.68;
  const ridgeH = hM;
  const roofRise = Math.max(0.28, ridgeH - wallH);

  // Low perimeter masonry curb
  const curbGeoms: THREE.BufferGeometry[] = [];
  placeLocalBox(curbGeoms, wM + 0.06, curbH, 0.08, 0, curbH / 2, -dM / 2);
  placeLocalBox(curbGeoms, wM + 0.06, curbH, 0.08, 0, curbH / 2, dM / 2);
  placeLocalBox(curbGeoms, 0.08, curbH, dM, -wM / 2, curbH / 2, 0);
  placeLocalBox(curbGeoms, 0.08, curbH, dM, wM / 2, curbH / 2, 0);
  const mergedCurb = safeMergeGeometries(curbGeoms);
  if (mergedCurb) g.add(new THREE.Mesh(mergedCurb, curbMat));

  // Translucent glass walls above curb
  const glassWallH = Math.max(0.3, wallH - curbH);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(wM, glassWallH, dM), glassMat);
  walls.position.y = curbH + glassWallH / 2;
  walls.renderOrder = 4;
  g.add(walls);

  // Frame posts, mullions & roof rafters merged into one metal draw call
  const frameGeoms: THREE.BufferGeometry[] = [];
  const baySpacing = Math.max(0.9, Math.min(1.45, len / Math.max(2, Math.round(len / 1.15))));
  const bayCount = Math.max(2, Math.round(len / baySpacing));
  const halfSpan = span / 2;
  const rafterLen = Math.hypot(halfSpan, roofRise);
  const rafterAngle = Math.atan2(roofRise, halfSpan);

  for (let i = 0; i <= bayCount; i++) {
    const u = -len / 2 + (i / bayCount) * len;
    const postThick = i === 0 || i === bayCount ? 0.06 : 0.036;
    [-halfSpan, halfSpan].forEach((c) => {
      const px = alongX ? u : c;
      const pz = alongX ? c : u;
      placeLocalBox(frameGeoms, postThick, wallH, postThick, px, wallH / 2, pz);
    });

    // Matching sloped roof rafters meeting at the ridge
    [-1, 1].forEach((sideSign) => {
      const rGeom = new THREE.BoxGeometry(alongX ? postThick * 0.9 : rafterLen, 0.04, alongX ? rafterLen : postThick * 0.9);
      if (alongX) {
        rGeom.rotateX(sideSign * rafterAngle);
        rGeom.translate(u, wallH + roofRise / 2, sideSign * (halfSpan / 2));
      } else {
        rGeom.rotateZ(-sideSign * rafterAngle);
        rGeom.translate(sideSign * (halfSpan / 2), wallH + roofRise / 2, u);
      }
      frameGeoms.push(rGeom);
    });
  }

  // Eave beams, mid transom bar & ridge beam
  [-dM / 2, dM / 2].forEach((z) => {
    placeLocalBox(frameGeoms, wM + 0.06, 0.06, 0.06, 0, wallH, z);
    placeLocalBox(frameGeoms, wM + 0.02, 0.03, 0.03, 0, curbH + glassWallH * 0.52, z);
  });
  [-wM / 2, wM / 2].forEach((x) => {
    placeLocalBox(frameGeoms, 0.06, 0.06, dM + 0.06, x, wallH, 0);
    placeLocalBox(frameGeoms, 0.03, 0.03, dM + 0.02, x, curbH + glassWallH * 0.52, 0);
  });
  placeLocalBox(
    frameGeoms,
    alongX ? len + 0.06 : 0.07,
    0.07,
    alongX ? 0.07 : len + 0.06,
    0,
    wallH + roofRise,
    0
  );

  // End-gable door frame on front end
  const ghDoorW = Math.min(0.86, span * 0.36);
  const ghDoorH = Math.min(wallH * 0.94, 1.92);
  [-ghDoorW / 2, ghDoorW / 2].forEach((c) => {
    placeLocalBox(
      frameGeoms,
      0.045,
      ghDoorH,
      0.045,
      alongX ? len / 2 + 0.01 : c,
      ghDoorH / 2,
      alongX ? c : len / 2 + 0.01
    );
  });
  placeLocalBox(
    frameGeoms,
    alongX ? 0.05 : ghDoorW + 0.05,
    0.05,
    alongX ? ghDoorW + 0.05 : 0.05,
    alongX ? len / 2 + 0.01 : 0,
    ghDoorH,
    alongX ? 0 : len / 2 + 0.01
  );

  const mergedFrames = safeMergeGeometries(frameGeoms);
  if (mergedFrames) g.add(new THREE.Mesh(mergedFrames, metalMat));

  // Gabled glass roof
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, 0);
  shape.lineTo(span / 2, 0);
  shape.lineTo(0, roofRise);
  shape.closePath();
  const roofGeom = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
  roofGeom.translate(0, 0, -len / 2);
  const roof = new THREE.Mesh(roofGeom, glassMat);
  roof.position.y = wallH;
  roof.renderOrder = 4;
  if (alongX) roof.rotation.y = Math.PI / 2;
  g.add(roof);

  // Subtle ajar roof vent panel near ridge for realistic detail
  const ventGeom = new THREE.BoxGeometry(alongX ? Math.min(1.1, len * 0.25) : 0.56, 0.03, alongX ? 0.56 : Math.min(1.1, len * 0.25));
  const ventMesh = new THREE.Mesh(ventGeom, glassMat);
  if (alongX) {
    ventMesh.rotation.x = rafterAngle - 0.22;
    ventMesh.position.set(len * 0.14, wallH + roofRise - 0.09, 0.24);
  } else {
    ventMesh.rotation.z = -(rafterAngle - 0.22);
    ventMesh.position.set(0.24, wallH + roofRise - 0.09, len * 0.14);
  }
  ventMesh.renderOrder = 4;
  g.add(ventMesh);

  return g;
}

function buildBuilding(
  structure: Structure,
  wM: number,
  dM: number,
  hM: number,
  textures: OrchardTextureSet,
  season: OrchardSeason = 'summer'
): THREE.Group {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  const label = normText(`${structure.name || ''} ${structure.type || ''}`);
  const isWood = /(cabanon|abri|bois|chalet|poulailler|atelier|pergola)/.test(label);
  const isBarnLike = /(garage|hangar|grange|atelier|cabanon|abri|remise)/.test(label);
  const rand = seededRand(hashString(`${structure.id}-bld-${season}`));

  // Canonical local frame: long axis along X (length L), gable span along Z (depth S)
  const alongX = wM >= dM;
  const L = alongX ? wM : dM;
  const S = alongX ? dM : wM;
  if (!alongX) {
    inner.rotation.y = Math.PI / 2;
  }

  const baseY = 0.12;
  const wallH = Math.max(1.6, hM * 0.68);
  const eaveY = baseY + wallH;
  const roofRise = Math.max(0.55, hM - wallH);
  const overhang = 0.28;
  const span = S + overhang * 2;
  const len = L + overhang * 2;
  const slopeLen = Math.hypot(span / 2, roofRise);
  const slopeAngle = Math.atan2(roofRise, span / 2);

  // Clone wall texture so repeats scale realistically on long facades
  const wallTex = (isWood ? textures.woodMap : textures.stoneMap).clone();
  wallTex.needsUpdate = true;
  wallTex.userData.ownedByObject = true;
  wallTex.repeat.set(Math.max(1, L / 3.2), Math.max(1, wallH / 2.6));
  const wallBump = (isWood ? textures.woodBump : textures.stoneBump).clone();
  wallBump.needsUpdate = true;
  wallBump.userData.ownedByObject = true;
  wallBump.repeat.copy(wallTex.repeat);

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    bumpMap: wallBump,
    bumpScale: isWood ? 0.032 : 0.04,
    color: structure.color && structure.color !== 'transparent'
      ? new THREE.Color(structure.color).lerp(new THREE.Color(isWood ? 0xc69f72 : 0xe9e1d2), 0.62)
      : isWood ? 0xb98f60 : 0xe4dbcc,
    roughness: isWood ? 0.84 : 0.88,
    metalness: 0.0,
  });

  const roofTex = textures.roofTileMap.clone();
  roofTex.needsUpdate = true;
  roofTex.userData.ownedByObject = true;
  roofTex.repeat.set(Math.max(1, len / 2.2), Math.max(1, span / 2.2));
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    bumpMap: textures.roofTileBump,
    bumpScale: 0.048,
    color: 0xd97d5b,
    roughness: 0.72,
    metalness: 0.04,
  });

  const stoneTrimMat = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    color: isWood ? 0x8d8578 : 0xd6cec0,
    roughness: 0.88,
    metalness: 0.0,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    color: 0x857f76,
    roughness: 0.93,
    metalness: 0.0,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: isWood ? 0xefe9dc : 0xf4f1ea,
    roughness: 0.58,
    metalness: 0.0,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    color: 0x5c3e24,
    roughness: 0.82,
    metalness: 0.0,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.022,
    color: isWood ? 0x6f4a2a : 0x5a412d,
    roughness: 0.74,
    metalness: 0.02,
  });
  const shutterColor = isWood
    ? 0x4f6848
    : rand() > 0.45
      ? 0x637f6b // classic French sage green
      : 0x62778c; // heritage slate blue
  const shutterMat = new THREE.MeshStandardMaterial({
    color: shutterColor,
    roughness: 0.72,
    metalness: 0.02,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x2f485b,
    roughness: 0.08,
    metalness: 0.35,
    reflectivity: 0.9,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });
  const zincMat = new THREE.MeshStandardMaterial({
    color: 0x6e7881,
    roughness: 0.38,
    metalness: 0.72,
  });
  const hardwareMat = new THREE.MeshStandardMaterial({
    color: 0x3b352f,
    roughness: 0.35,
    metalness: 0.78,
  });
  const terracottaMat = new THREE.MeshStandardMaterial({
    color: 0xb96242,
    roughness: 0.76,
    metalness: 0.0,
  });

  // Geometry collectors merged per material to keep draw calls low
  const trimParts: THREE.BufferGeometry[] = [];
  const timberParts: THREE.BufferGeometry[] = [];
  const frameParts: THREE.BufferGeometry[] = [];
  const shutterParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const doorParts: THREE.BufferGeometry[] = [];
  const zincParts: THREE.BufferGeometry[] = [];
  const hardwareParts: THREE.BufferGeometry[] = [];
  const terracottaParts: THREE.BufferGeometry[] = [];
  const flowerLeafParts: THREE.BufferGeometry[] = [];
  const flowerBloomParts: THREE.BufferGeometry[] = [];

  const pushMatrixGeom = (
    list: THREE.BufferGeometry[],
    geom: THREE.BufferGeometry,
    mat4: THREE.Matrix4
  ) => {
    geom.applyMatrix4(mat4);
    list.push(geom);
  };

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);

  const pushBox = (
    list: THREE.BufferGeometry[],
    bw: number,
    bh: number,
    bd: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _p.set(x, y, z);
    _m.compose(_p, _q, _s);
    pushMatrixGeom(list, new THREE.BoxGeometry(bw, bh, bd), _m);
  };

  // Helper to place geometry inside a facade frame (origin at facade center base, outward normal +Z)
  const makeFacadeMatrix = (cx: number, cz: number, rotY: number) => {
    const fm = new THREE.Matrix4();
    fm.compose(
      new THREE.Vector3(cx, baseY, cz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    return fm;
  };

  const pushFacadeBox = (
    list: THREE.BufferGeometry[],
    facadeMat: THREE.Matrix4,
    bw: number,
    bh: number,
    bd: number,
    lx: number,
    ly: number,
    lz: number,
    rz = 0
  ) => {
    _e.set(0, 0, rz);
    _q.setFromEuler(_e);
    _p.set(lx, ly, lz);
    _m.compose(_p, _q, _s);
    _m.premultiply(facadeMat);
    pushMatrixGeom(list, new THREE.BoxGeometry(bw, bh, bd), _m);
  };

  const addWindow = (
    facadeMat: THREE.Matrix4,
    lx: number,
    ly: number,
    winW: number,
    winH: number,
    withShutters: boolean,
    withFlowerBox: boolean
  ) => {
    // Stone/timber surround & projecting sill
    pushFacadeBox(trimParts, facadeMat, winW + 0.14, 0.08, 0.09, lx, ly + winH / 2 + 0.04, 0.02); // lintel
    pushFacadeBox(trimParts, facadeMat, 0.07, winH + 0.04, 0.07, lx - winW / 2 - 0.035, ly, 0.015); // left jamb
    pushFacadeBox(trimParts, facadeMat, 0.07, winH + 0.04, 0.07, lx + winW / 2 + 0.035, ly, 0.015); // right jamb
    pushFacadeBox(trimParts, facadeMat, winW + 0.2, 0.065, 0.15, lx, ly - winH / 2 - 0.032, 0.055); // projecting sill

    // White/cream inner frame & muntins (petits-bois)
    pushFacadeBox(frameParts, facadeMat, winW, 0.045, 0.055, lx, ly + winH / 2 - 0.022, 0.02);
    pushFacadeBox(frameParts, facadeMat, winW, 0.045, 0.055, lx, ly - winH / 2 + 0.022, 0.02);
    pushFacadeBox(frameParts, facadeMat, 0.045, winH, 0.055, lx - winW / 2 + 0.022, ly, 0.02);
    pushFacadeBox(frameParts, facadeMat, 0.045, winH, 0.055, lx + winW / 2 - 0.022, ly, 0.02);
    pushFacadeBox(frameParts, facadeMat, 0.026, winH - 0.06, 0.045, lx, ly, 0.034); // center vertical muntin
    pushFacadeBox(frameParts, facadeMat, winW - 0.06, 0.026, 0.045, lx, ly + winH * 0.06, 0.034); // upper cross muntin
    if (winH >= 0.95) {
      pushFacadeBox(frameParts, facadeMat, winW - 0.06, 0.022, 0.045, lx, ly - winH * 0.22, 0.034);
    }

    // Recessed reflective glass pane
    pushFacadeBox(glassParts, facadeMat, winW - 0.07, winH - 0.07, 0.02, lx, ly, 0.018);

    // Open hinged wooden shutters with subtle louver bars
    if (withShutters) {
      const shW = Math.min(0.46, winW * 0.48);
      const shH = winH + 0.02;
      [-1, 1].forEach((side) => {
        const sx = lx + side * (winW / 2 + 0.05 + shW / 2);
        pushFacadeBox(shutterParts, facadeMat, shW, shH, 0.038, sx, ly, 0.038);
        // Horizontal slat trim strips for crisp relief
        pushFacadeBox(shutterParts, facadeMat, shW + 0.012, 0.04, 0.05, sx, ly + shH * 0.36, 0.044);
        pushFacadeBox(shutterParts, facadeMat, shW + 0.012, 0.04, 0.05, sx, ly, 0.044);
        pushFacadeBox(shutterParts, facadeMat, shW + 0.012, 0.04, 0.05, sx, ly - shH * 0.36, 0.044);
        // Small wrought-iron hinge straps
        pushFacadeBox(hardwareParts, facadeMat, 0.08, 0.025, 0.015, sx - side * (shW * 0.32), ly + shH * 0.28, 0.06);
        pushFacadeBox(hardwareParts, facadeMat, 0.08, 0.025, 0.015, sx - side * (shW * 0.32), ly - shH * 0.28, 0.06);
      });
    }

    // Terracotta flower box with seasonal foliage/blooms on stone buildings
    if (withFlowerBox) {
      const boxW = Math.min(winW + 0.06, 0.92);
      const boxY = ly - winH / 2 + 0.02;
      pushFacadeBox(terracottaParts, facadeMat, boxW, 0.13, 0.14, lx, boxY, 0.1);
      const clumpCount = Math.max(3, Math.round(boxW / 0.22));
      for (let i = 0; i < clumpCount; i++) {
        const fx = lx - boxW * 0.36 + (boxW * 0.72 * i) / Math.max(1, clumpCount - 1);
        const foliageG = new THREE.IcosahedronGeometry(0.068 + rand() * 0.018, 0);
        const fm = new THREE.Matrix4().compose(
          new THREE.Vector3(fx, boxY + 0.095, 0.105),
          new THREE.Quaternion(),
          new THREE.Vector3(1.15, 0.8, 0.9)
        );
        fm.premultiply(facadeMat);
        pushMatrixGeom(flowerLeafParts, foliageG, fm);

        if (season !== 'winter') {
          const bloomG = new THREE.SphereGeometry(0.032, 5, 4);
          const bm = new THREE.Matrix4().compose(
            new THREE.Vector3(fx + (rand() - 0.5) * 0.04, boxY + 0.14, 0.13),
            new THREE.Quaternion(),
            new THREE.Vector3(1, 0.9, 1)
          );
          bm.premultiply(facadeMat);
          pushMatrixGeom(flowerBloomParts, bloomG, bm);
        }
      }
    }
  };

  // --- Plinth & main walls ---
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(L + 0.16, 0.18, S + 0.16),
    plinthMat
  );
  plinth.position.y = 0.09;
  inner.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(L, wallH, S), wallMat);
  body.position.y = baseY + wallH / 2;
  inner.add(body);

  // Corner quoins (masonry) or vertical dark timber corner posts (wood sheds)
  if (isWood) {
    [-1, 1].forEach((sx) => {
      [-1, 1].forEach((sz) => {
        pushBox(timberParts, 0.12, wallH + 0.04, 0.12, sx * (L / 2 + 0.01), baseY + wallH / 2, sz * (S / 2 + 0.01));
      });
    });
  } else {
    const quoinStep = 0.34;
    const quoinCount = Math.max(3, Math.floor(wallH / quoinStep));
    [-1, 1].forEach((sx) => {
      [-1, 1].forEach((sz) => {
        for (let i = 0; i < quoinCount; i++) {
          const qy = baseY + (i + 0.5) * (wallH / quoinCount);
          const longX = i % 2 === 0;
          pushBox(
            trimParts,
            longX ? 0.34 : 0.22,
            (wallH / quoinCount) * 0.86,
            longX ? 0.22 : 0.34,
            sx * (L / 2 - (longX ? 0.13 : 0.07) + 0.025),
            qy,
            sz * (S / 2 - (longX ? 0.07 : 0.13) + 0.025)
          );
        }
      });
    });
  }

  // Eaves cornice / fascia along both long facades
  [-1, 1].forEach((sz) => {
    pushBox(isWood ? timberParts : trimParts, L + 0.14, 0.1, 0.1, 0, eaveY - 0.03, sz * (S / 2 + 0.04));
  });

  // --- Gabled terracotta roof, bargeboards, ridge cap & gutters ---
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-span / 2, 0);
  roofShape.lineTo(span / 2, 0);
  roofShape.lineTo(0, roofRise);
  roofShape.closePath();
  const roofGeom = new THREE.ExtrudeGeometry(roofShape, {
    depth: len,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 1,
  });
  roofGeom.translate(0, 0, -len / 2);
  const roof = new THREE.Mesh(roofGeom, roofMat);
  roof.position.y = eaveY;
  roof.rotation.y = Math.PI / 2;
  inner.add(roof);

  // Terracotta ridge cap tiles along peak
  const ridgeTileCount = Math.max(4, Math.round(len / 0.55));
  for (let i = 0; i < ridgeTileCount; i++) {
    const rx = -len / 2 + (i + 0.5) * (len / ridgeTileCount);
    const cap = new THREE.CylinderGeometry(0.11, 0.11, (len / ridgeTileCount) * 0.96, 8, 1, false, 0, Math.PI);
    _m.compose(
      new THREE.Vector3(rx, eaveY + roofRise + 0.015, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
      new THREE.Vector3(1, 1, 1)
    );
    pushMatrixGeom(terracottaParts, cap, _m);
  }

  // Timber bargeboards along gable roof edges
  [-1, 1].forEach((sx) => {
    [-1, 1].forEach((sz) => {
      pushBox(
        timberParts,
        0.07,
        0.13,
        slopeLen + 0.06,
        sx * (len / 2 + 0.01),
        eaveY + roofRise / 2 - 0.02,
        sz * (span / 4),
        sz * slopeAngle,
        0,
        0
      );
    });
  });

  // Zinc half-round gutters along both eaves & vertical downspouts at front/back corners
  [-1, 1].forEach((sz) => {
    const gutter = new THREE.CylinderGeometry(0.055, 0.055, len + 0.06, 8, 1, false, Math.PI, Math.PI);
    _m.compose(
      new THREE.Vector3(0, eaveY - 0.02, sz * (span / 2 + 0.035)),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
      new THREE.Vector3(1, 1, 1)
    );
    pushMatrixGeom(zincParts, gutter, _m);

    // Downspout on right corner
    const dsX = L / 2 - 0.08;
    const dsZ = sz * (S / 2 + 0.06);
    const pipe = new THREE.CylinderGeometry(0.036, 0.036, wallH + 0.02, 8);
    _m.compose(
      new THREE.Vector3(dsX, baseY + wallH / 2, dsZ),
      new THREE.Quaternion(),
      new THREE.Vector3(1, 1, 1)
    );
    pushMatrixGeom(zincParts, pipe, _m);
    // Connecting elbow at eaves
    pushBox(zincParts, 0.06, 0.06, overhang + 0.08, dsX, eaveY - 0.04, sz * (S / 2 + overhang / 2 + 0.02));
  });

  // Stone chimney stack + terracotta pot on larger masonry buildings
  if (!isWood && L >= 4.5 && hM >= 2.9) {
    const chX = L * 0.28;
    const chZ = -S * 0.16;
    const chBaseY = eaveY + roofRise * 0.45;
    const chH = roofRise * 0.72 + 0.78;
    pushBox(trimParts, 0.68, chH, 0.58, chX, chBaseY + chH / 2, chZ);
    pushBox(trimParts, 0.82, 0.1, 0.72, chX, chBaseY + chH + 0.05, chZ);
    const flue = new THREE.CylinderGeometry(0.11, 0.13, 0.36, 10);
    _m.compose(
      new THREE.Vector3(chX, chBaseY + chH + 0.26, chZ),
      new THREE.Quaternion(),
      new THREE.Vector3(1, 1, 1)
    );
    pushMatrixGeom(terracottaParts, flue, _m);
  }

  // --- Front Facade (+Z): detailed door + balanced windows ---
  const frontMat = makeFacadeMatrix(0, S / 2, 0);
  const backMat = makeFacadeMatrix(0, -S / 2, Math.PI);
  const rightMat = makeFacadeMatrix(L / 2, 0, Math.PI / 2);
  const leftMat = makeFacadeMatrix(-L / 2, 0, -Math.PI / 2);

  const isDoubleDoor = isBarnLike && L >= 3.2;
  const doorH = Math.min(isDoubleDoor ? 2.25 : 2.1, wallH * 0.82);
  const doorW = Math.min(isDoubleDoor ? 1.85 : 1.0, L * (isDoubleDoor ? 0.42 : 0.3));
  const doorX = L >= 6.5 && !isDoubleDoor ? -L * 0.14 : 0;

  // Door surround frame, lintel & doorstep
  pushFacadeBox(trimParts, frontMat, doorW + 0.18, 0.12, 0.11, doorX, doorH + 0.06, 0.025);
  pushFacadeBox(trimParts, frontMat, 0.09, doorH + 0.04, 0.09, doorX - doorW / 2 - 0.045, doorH / 2, 0.02);
  pushFacadeBox(trimParts, frontMat, 0.09, doorH + 0.04, 0.09, doorX + doorW / 2 + 0.045, doorH / 2, 0.02);
  pushFacadeBox(trimParts, frontMat, doorW + 0.32, 0.09, 0.36, doorX, 0.02, 0.16); // doorstep

  // Door leaf / leaves
  pushFacadeBox(doorParts, frontMat, doorW, doorH, 0.075, doorX, doorH / 2, 0.015);
  if (isDoubleDoor) {
    // Center seam & twin Z-braces on wooden barn doors
    pushFacadeBox(hardwareParts, frontMat, 0.025, doorH - 0.04, 0.02, doorX, doorH / 2, 0.058);
    [-1, 1].forEach((side) => {
      const leafX = doorX + side * (doorW / 4);
      const braceW = doorW / 2 - 0.12;
      pushFacadeBox(timberParts, frontMat, braceW, 0.07, 0.03, leafX, doorH * 0.22, 0.055);
      pushFacadeBox(timberParts, frontMat, braceW, 0.07, 0.03, leafX, doorH * 0.78, 0.055);
      pushFacadeBox(timberParts, frontMat, 0.06, doorH * 0.62, 0.028, leafX, doorH * 0.5, 0.055, side * 0.52);
      pushFacadeBox(hardwareParts, frontMat, 0.03, 0.14, 0.04, doorX + side * 0.09, doorH * 0.48, 0.075);
    });
  } else {
    // House door: upper glazed pane with muntins & brass/iron handle
    const paneW = doorW * 0.54;
    const paneH = doorH * 0.32;
    const paneY = doorH * 0.68;
    pushFacadeBox(frameParts, frontMat, paneW + 0.06, paneH + 0.06, 0.035, doorX, paneY, 0.052);
    pushFacadeBox(glassParts, frontMat, paneW, paneH, 0.025, doorX, paneY, 0.06);
    pushFacadeBox(frameParts, frontMat, 0.022, paneH, 0.032, doorX, paneY, 0.068);
    pushFacadeBox(frameParts, frontMat, paneW, 0.022, 0.032, doorX, paneY, 0.068);
    // Lower raised wood panel
    pushFacadeBox(timberParts, frontMat, doorW * 0.62, doorH * 0.3, 0.028, doorX, doorH * 0.24, 0.055);
    // Handle
    pushFacadeBox(hardwareParts, frontMat, 0.09, 0.028, 0.045, doorX + doorW * 0.32, doorH * 0.47, 0.072);
    // Small door canopy / hood on stone houses
    if (!isWood && L >= 5.2 && wallH >= 2.6) {
      pushFacadeBox(zincParts, frontMat, doorW + 0.55, 0.06, 0.52, doorX, doorH + 0.28, 0.25);
      pushFacadeBox(timberParts, frontMat, 0.06, 0.26, 0.36, doorX - doorW / 2 - 0.14, doorH + 0.14, 0.16);
      pushFacadeBox(timberParts, frontMat, 0.06, 0.26, 0.36, doorX + doorW / 2 + 0.14, doorH + 0.14, 0.16);
    }
  }

  // Windows along front & back walls
  const winW = isWood ? Math.min(0.82, L * 0.22) : Math.min(1.06, L * 0.24);
  const winH = isWood ? Math.min(0.76, wallH * 0.34) : Math.min(1.18, wallH * 0.42);
  const groundWinY = isWood ? wallH * 0.56 : Math.min(wallH * 0.52, 1.52);
  const twoStories = !isWood && wallH >= 4.4;
  const upperWinY = twoStories ? wallH * 0.78 : groundWinY;
  const slotStep = isWood ? 3.2 : 2.95;

  const frontSlots = Math.max(2, Math.floor((L - 1.1) / slotStep));
  for (let i = 0; i < frontSlots; i++) {
    const wx = -L / 2 + 0.95 + ((L - 1.9) * (frontSlots === 1 ? 0.5 : i / (frontSlots - 1)));
    const overlapsDoor = Math.abs(wx - doorX) < doorW / 2 + winW / 2 + (isWood ? 0.35 : 0.65);
    if (!overlapsDoor) {
      addWindow(frontMat, wx, groundWinY, winW, winH, !isWood || L >= 3.6, !isWood);
    }
    if (twoStories) {
      addWindow(frontMat, wx, upperWinY, winW * 0.92, winH * 0.88, true, false);
    }
  }

  if (L >= 3.0) {
    const backSlots = Math.max(1, Math.min(5, Math.floor((L - 1.0) / slotStep)));
    for (let i = 0; i < backSlots; i++) {
      const wx = backSlots === 1 ? 0 : -L / 2 + 1.0 + ((L - 2.0) * i) / (backSlots - 1);
      addWindow(backMat, wx, groundWinY, winW, winH, !isWood || L >= 4.0, !isWood && i % 2 === 0);
      if (twoStories) {
        addWindow(backMat, wx, upperWinY, winW * 0.92, winH * 0.88, true, false);
      }
    }
  }

  // Gable end windows (+X and -X) and small attic vent/window if tall roof
  if (S >= 2.8 && wallH >= 2.0) {
    [rightMat, leftMat].forEach((gm, idx) => {
      const gw = Math.min(0.92, S * 0.28);
      const gh = Math.min(1.05, wallH * 0.38);
      if (S >= 5.8) {
        addWindow(gm, -S * 0.22, groundWinY, gw, gh, !isWood, !isWood && idx === 0);
        addWindow(gm, S * 0.22, groundWinY, gw, gh, !isWood, !isWood && idx === 0);
      } else {
        addWindow(gm, 0, groundWinY, gw, gh, !isWood, !isWood && idx === 0);
      }
      if (roofRise >= 1.15) {
        addWindow(gm, 0, wallH + roofRise * 0.38, Math.min(0.62, S * 0.16), Math.min(0.58, roofRise * 0.36), false, false);
      }
    });
  }

  const addMerged = (parts: THREE.BufferGeometry[], mat: THREE.Material) => {
    const merged = safeMergeGeometries(parts);
    if (merged) {
      inner.add(new THREE.Mesh(merged, mat));
    }
  };

  addMerged(trimParts, stoneTrimMat);
  addMerged(timberParts, darkTimberMat);
  addMerged(frameParts, frameMat);
  addMerged(shutterParts, shutterMat);
  addMerged(glassParts, glassMat);
  addMerged(doorParts, doorMat);
  addMerged(zincParts, zincMat);
  addMerged(hardwareParts, hardwareMat);
  addMerged(terracottaParts, terracottaMat);

  if (flowerLeafParts.length > 0) {
    const leafMat = new THREE.MeshStandardMaterial({
      color: season === 'autumn' ? 0x5c6e34 : season === 'winter' ? 0x3b5836 : 0x487936,
      roughness: 0.85,
      metalness: 0.0,
    });
    addMerged(flowerLeafParts, leafMat);
  }
  if (flowerBloomParts.length > 0) {
    const bloomColor = season === 'spring' ? 0xe98ca3 : season === 'autumn' ? 0xc96c35 : 0xd43d4c;
    addMerged(flowerBloomParts, new THREE.MeshStandardMaterial({ color: bloomColor, roughness: 0.6 }));
  }

  g.add(inner);
  return g;
}

function pointInPolygonXZ(
  px: number,
  pz: number,
  poly: Array<{ x: number; z: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function buildVegetableGarden3D(
  structure: Structure,
  wM: number,
  dM: number,
  textures: OrchardTextureSet,
  season: OrchardSeason = 'summer'
): THREE.Group {
  const g = new THREE.Group();
  const rand = seededRand(hashString(`${structure.id}-vg-${season}`));
  const hasPolygon = Array.isArray(structure.shapePoints) && structure.shapePoints.length >= 3;

  // Determine footprint in local meters (centered around 0,0)
  let polyXZ: Array<{ x: number; z: number }>;
  let minX = -wM / 2;
  let maxX = wM / 2;
  let minZ = -dM / 2;
  let maxZ = dM / 2;
  if (hasPolygon) {
    polyXZ = structure.shapePoints!.map((pt) => ({
      x: (Number(pt.x) || 0) / 100,
      z: (Number(pt.y) || 0) / 100,
    }));
    minX = Math.min(...polyXZ.map((p) => p.x));
    maxX = Math.max(...polyXZ.map((p) => p.x));
    minZ = Math.min(...polyXZ.map((p) => p.z));
    maxZ = Math.max(...polyXZ.map((p) => p.z));
  } else {
    polyXZ = [
      { x: -wM / 2, z: -dM / 2 },
      { x: wM / 2, z: -dM / 2 },
      { x: wM / 2, z: dM / 2 },
      { x: -wM / 2, z: dM / 2 },
    ];
  }

  const spanX = Math.max(0.4, maxX - minX);
  const spanZ = Math.max(0.4, maxZ - minZ);
  const soilTex = textures.soilMap.clone();
  soilTex.needsUpdate = true;
  soilTex.userData.ownedByObject = true;
  soilTex.repeat.set(hasPolygon ? 0.52 : Math.max(1, spanX / 2.2), hasPolygon ? 0.52 : Math.max(1, spanZ / 2.2));

  const soilTint =
    season === 'spring'
      ? 0x7a593c
      : season === 'autumn'
        ? 0x6f5136
        : season === 'winter'
          ? 0x503c2c
          : 0x68482f;
  const soilMat = new THREE.MeshStandardMaterial({
    map: soilTex,
    bumpMap: textures.soilBump,
    bumpScale: 0.05,
    color: soilTint,
    roughness: season === 'winter' ? 0.98 : 0.95,
    metalness: 0.0,
  });
  const moundMat = new THREE.MeshStandardMaterial({
    color: season === 'winter' ? 0x453324 : season === 'spring' ? 0x67492e : 0x593c24,
    roughness: 0.97,
    metalness: 0.0,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    bumpMap: textures.woodBump,
    bumpScale: 0.025,
    color: structure.color && structure.color !== 'transparent'
      ? new THREE.Color(structure.color).lerp(new THREE.Color(0x9b7247), 0.55)
      : 0x9b7247,
    roughness: 0.86,
    metalness: 0.0,
  });

  // Base cultivated soil pad
  const shape = new THREE.Shape();
  polyXZ.forEach((pt, idx) => {
    if (idx === 0) shape.moveTo(pt.x, -pt.z);
    else shape.lineTo(pt.x, -pt.z);
  });
  shape.closePath();

  const soilGeom = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
  soilGeom.rotateX(-Math.PI / 2);
  const soilBase = new THREE.Mesh(soilGeom, soilMat);
  soilBase.position.y = 0.008;
  g.add(soilBase);

  // Low timber border frame + corner posts merged cleanly
  const borderH = 0.14;
  const borderThick = 0.09;
  const borderParts: THREE.BufferGeometry[] = [];
  const _m = new THREE.Matrix4();
  for (let i = 0; i < polyXZ.length; i++) {
    const a = polyXZ[i];
    const b = polyXZ[(i + 1) % polyXZ.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.08) continue;
    const beam = new THREE.BoxGeometry(segLen + borderThick, borderH, borderThick);
    _m.compose(
      new THREE.Vector3((a.x + b.x) / 2, borderH / 2 + 0.01, (a.z + b.z) / 2),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.atan2(dz, dx), 0)),
      new THREE.Vector3(1, 1, 1)
    );
    beam.applyMatrix4(_m);
    borderParts.push(beam);

    const post = new THREE.BoxGeometry(0.11, borderH + 0.06, 0.11);
    post.translate(a.x, (borderH + 0.06) / 2 + 0.01, a.z);
    borderParts.push(post);
  }
  const mergedBorder = safeMergeGeometries(borderParts);
  if (mergedBorder) {
    g.add(new THREE.Mesh(mergedBorder, timberMat));
  }

  // Parallel raised crop beds & seasonal crops along the longer axis
  const alongX = spanX >= spanZ;
  const crossMin = alongX ? minZ : minX;
  const crossMax = alongX ? maxZ : maxX;
  const runMin = alongX ? minX : minZ;
  const runMax = alongX ? maxX : maxZ;
  const crossSpan = crossMax - crossMin;
  const runSpan = runMax - runMin;

  // Narrow central gravel walkway for wider rectangular vegetable gardens
  const hasCenterWalkway = !hasPolygon && crossSpan >= 2.8 && runSpan >= 1.8;
  const walkwayHalfW = 0.24;
  if (hasCenterWalkway) {
    const walkTex = textures.gravelMap.clone();
    walkTex.needsUpdate = true;
    walkTex.userData.ownedByObject = true;
    walkTex.repeat.set(alongX ? Math.max(1, runSpan / 1.5) : 0.6, alongX ? 0.6 : Math.max(1, runSpan / 1.5));
    const walkMat = new THREE.MeshStandardMaterial({
      map: walkTex,
      bumpMap: textures.gravelBump,
      bumpScale: 0.025,
      color: 0xd4cbb8,
      roughness: 0.95,
      metalness: 0.0,
    });
    const walkLen = Math.max(0.4, runSpan - borderThick * 2);
    const walkMesh = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? walkLen : walkwayHalfW * 2, 0.032, alongX ? walkwayHalfW * 2 : walkLen),
      walkMat
    );
    walkMesh.position.y = 0.056;
    g.add(walkMesh);
  }

  const rowSpacing = Math.max(0.88, Math.min(1.18, crossSpan / Math.max(2, Math.round(crossSpan / 1.02))));
  const inset = 0.36;

  // Season-driven crop palettes
  const paletteBySeason: Record<OrchardSeason, number[]> = {
    spring: [0x6fa842, 0x80b54d, 0x5c9438, 0x90be5f],
    summer: [0x4c822b, 0x3b6e28, 0x629635, 0x3f7531],
    autumn: [0x587f47, 0x6b823c, 0x8b7e34, 0x486d4f],
    winter: [0x4c6e59, 0x567358, 0x617a5f, 0x44614f],
  };
  const cropColors = paletteBySeason[season];
  const cropBuckets: THREE.BufferGeometry[][] = cropColors.map(() => []);

  const moundParts: THREE.BufferGeometry[] = [];
  const stakeParts: THREE.BufferGeometry[] = [];
  const redFruitParts: THREE.BufferGeometry[] = [];
  const orangeFruitParts: THREE.BufferGeometry[] = [];
  const blossomParts: THREE.BufferGeometry[] = [];
  const strawParts: THREE.BufferGeometry[] = [];
  const fleeceParts: THREE.BufferGeometry[] = [];
  const hoopParts: THREE.BufferGeometry[] = [];

  const isInsideWithMargin = (x: number, z: number): boolean => {
    if (!hasPolygon) {
      return x > minX + 0.32 && x < maxX - 0.32 && z > minZ + 0.32 && z < maxZ - 0.32;
    }
    const r = 0.26;
    return (
      pointInPolygonXZ(x, z, polyXZ) &&
      pointInPolygonXZ(x + r, z, polyXZ) &&
      pointInPolygonXZ(x - r, z, polyXZ) &&
      pointInPolygonXZ(x, z + r, polyXZ) &&
      pointInPolygonXZ(x, z - r, polyXZ)
    );
  };

  const addMiniTunnel = (crossCoord: number, uStart: number, uEnd: number, radius: number) => {
    const segLen = uEnd - uStart;
    if (segLen < 0.75) return;
    const uMid = (uStart + uEnd) / 2;
    const archGeom = new THREE.CylinderGeometry(radius, radius, segLen, 10, 1, true, 0, Math.PI);
    archGeom.rotateZ(Math.PI / 2);
    if (alongX) {
      archGeom.translate(uMid, 0.06, crossCoord);
    } else {
      archGeom.rotateY(Math.PI / 2);
      archGeom.translate(crossCoord, 0.06, uMid);
    }
    fleeceParts.push(archGeom);

    const hoopCount = Math.max(2, Math.round(segLen / 0.68) + 1);
    for (let h = 0; h < hoopCount; h++) {
      const uh = uStart + (segLen * h) / Math.max(1, hoopCount - 1);
      const torus = new THREE.TorusGeometry(radius + 0.008, 0.011, 5, 12, Math.PI);
      if (alongX) {
        _m.compose(
          new THREE.Vector3(uh, 0.06, crossCoord),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)),
          new THREE.Vector3(1, 1, 1)
        );
      } else {
        _m.compose(
          new THREE.Vector3(crossCoord, 0.06, uh),
          new THREE.Quaternion(),
          new THREE.Vector3(1, 1, 1)
        );
      }
      torus.applyMatrix4(_m);
      hoopParts.push(torus);
    }
  };

  let rowIdx = 0;
  for (let c = crossMin + inset + 0.22; c <= crossMax - inset - 0.14; c += rowSpacing) {
    if (hasCenterWalkway && Math.abs(c) < walkwayHalfW + 0.3) continue;

    // Collect valid plant stations along this row
    const stations: Array<{ px: number; pz: number; u: number }> = [];
    const stepU = season === 'summer' ? 0.56 : 0.52;
    for (let u = runMin + inset + 0.22; u <= runMax - inset - 0.14; u += stepU) {
      const px = alongX ? u : c;
      const pz = alongX ? c : u;
      if (!isInsideWithMargin(px, pz)) continue;
      stations.push({ px, pz, u });
    }
    if (stations.length === 0) continue;

    // Choose row crop type per season
    const isStakedRow = (season === 'summer' || season === 'autumn') && rowIdx % 3 === 0;
    const isPumpkinRow = season === 'autumn' && rowIdx % 3 === 1;
    const isTunnelRow =
      (season === 'winter' && rowIdx % 2 === 0 && stations.length >= 2) ||
      (season === 'spring' && rowIdx === 0 && stations.length >= 3);

    if (isTunnelRow) {
      const uStart = stations[0].u - 0.12;
      const uEnd =
        season === 'spring'
          ? stations[Math.min(stations.length - 1, Math.max(1, Math.floor(stations.length * 0.55)))].u + 0.12
          : stations[stations.length - 1].u + 0.12;
      addMiniTunnel(c, uStart, uEnd, season === 'winter' ? 0.33 : 0.28);
    }

    // Continuous bamboo cross-wire for staked summer tomato/bean rows
    if (season === 'summer' && isStakedRow && stations.length >= 2) {
      const first = stations[0];
      const last = stations[stations.length - 1];
      const wireLen = Math.hypot(last.px - first.px, last.pz - first.pz);
      if (wireLen > 0.4) {
        [0.72, 1.18].forEach((wy) => {
          const bar = new THREE.CylinderGeometry(0.011, 0.011, wireLen, 5);
          _m.compose(
            new THREE.Vector3((first.px + last.px) / 2, wy, (first.pz + last.pz) / 2),
            new THREE.Quaternion().setFromEuler(
              new THREE.Euler(alongX ? 0 : Math.PI / 2, 0, alongX ? Math.PI / 2 : 0)
            ),
            new THREE.Vector3(1, 1, 1)
          );
          bar.applyMatrix4(_m);
          stakeParts.push(bar);
        });
      }
    }

    const bucketIdx = rowIdx % cropBuckets.length;
    stations.forEach(({ px, pz }, plantIdx) => {
      // Raised earth mound under each station
      const mound = new THREE.BoxGeometry(alongX ? 0.5 : 0.44, 0.085, alongX ? 0.44 : 0.5);
      mound.translate(px, 0.088, pz);
      moundParts.push(mound);

      // Autumn & winter straw mulch patches
      if (season === 'winter' || (season === 'autumn' && (isPumpkinRow || rand() > 0.42))) {
        const straw = new THREE.BoxGeometry(
          alongX ? 0.48 : 0.42,
          0.022,
          alongX ? 0.42 : 0.48
        );
        straw.translate(px + (rand() - 0.5) * 0.03, 0.138, pz + (rand() - 0.5) * 0.03);
        strawParts.push(straw);
      }

      if (season === 'spring') {
        // Fresh crisp seedling & lettuce rosettes + low starter stakes
        const sy = 0.36 + rand() * 0.24;
        const tuft = new THREE.IcosahedronGeometry(0.145 + rand() * 0.025, 1);
        _m.compose(
          new THREE.Vector3(px + (rand() - 0.5) * 0.05, 0.13 + sy * 0.08, pz + (rand() - 0.5) * 0.05),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI * 2, 0)),
          new THREE.Vector3(0.95 + rand() * 0.2, sy, 0.95 + rand() * 0.2)
        );
        tuft.applyMatrix4(_m);
        cropBuckets[bucketIdx].push(tuft);

        if (plantIdx === 0 || plantIdx === stations.length - 1) {
          const stake = new THREE.CylinderGeometry(0.014, 0.018, 0.42, 5);
          stake.translate(px, 0.28, pz);
          stakeParts.push(stake);
        }
        if (rowIdx % 2 === 1 && rand() > 0.48) {
          const blossom = new THREE.SphereGeometry(0.032, 5, 4);
          blossom.translate(px + (rand() - 0.5) * 0.12, 0.22 + rand() * 0.04, pz + (rand() - 0.5) * 0.12);
          blossomParts.push(blossom);
        }
      } else if (season === 'summer') {
        if (isStakedRow) {
          // Tall staked tomato/bean vine with bamboo stake & red fruit
          const stakeH = 1.25 + rand() * 0.2;
          const stake = new THREE.CylinderGeometry(0.015, 0.021, stakeH, 5);
          stake.translate(px, stakeH / 2 + 0.06, pz);
          stakeParts.push(stake);

          for (let tier = 0; tier < 3; tier++) {
            const bush = new THREE.IcosahedronGeometry(0.18 - tier * 0.022, 1);
            _m.compose(
              new THREE.Vector3(px + (rand() - 0.5) * 0.07, 0.34 + tier * 0.28, pz + (rand() - 0.5) * 0.07),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI * 2, 0)),
              new THREE.Vector3(1.0 + rand() * 0.2, 0.85 + rand() * 0.2, 1.0 + rand() * 0.2)
            );
            bush.applyMatrix4(_m);
            cropBuckets[bucketIdx].push(bush);

            if (rand() > 0.28) {
              const tomato = new THREE.SphereGeometry(0.044, 6, 5);
              tomato.translate(
                px + (rand() > 0.5 ? 1 : -1) * (0.1 + rand() * 0.06),
                0.34 + tier * 0.25 + (rand() - 0.5) * 0.08,
                pz + (rand() > 0.5 ? 1 : -1) * (0.09 + rand() * 0.06)
              );
              redFruitParts.push(tomato);
            }
          }
        } else {
          // Lush bushy zucchini / cabbage / chard mounds
          const sy = 0.65 + rand() * 0.38;
          const tuft = new THREE.IcosahedronGeometry(0.195, 1);
          _m.compose(
            new THREE.Vector3(px + (rand() - 0.5) * 0.06, 0.14 + sy * 0.13, pz + (rand() - 0.5) * 0.06),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI * 2, 0)),
            new THREE.Vector3(1.05 + rand() * 0.3, sy, 1.05 + rand() * 0.3)
          );
          tuft.applyMatrix4(_m);
          cropBuckets[bucketIdx].push(tuft);

          if (rowIdx % 3 === 1 && rand() > 0.36) {
            const marigold = new THREE.SphereGeometry(0.042, 6, 5);
            marigold.translate(px + (rand() - 0.5) * 0.16, 0.25 + rand() * 0.08, pz + (rand() - 0.5) * 0.16);
            orangeFruitParts.push(marigold);
          }
        }
      } else if (season === 'autumn') {
        if (isPumpkinRow) {
          // Plump orange pumpkins/squashes with russet foliage
          if (plantIdx % 2 === 0 || rand() > 0.35) {
            const pr = 0.13 + rand() * 0.045;
            const pumpkin = new THREE.SphereGeometry(pr, 9, 7);
            _m.compose(
              new THREE.Vector3(px + (rand() - 0.5) * 0.08, 0.14 + pr * 0.68, pz + (rand() - 0.5) * 0.08),
              new THREE.Quaternion(),
              new THREE.Vector3(1.18, 0.72, 1.18)
            );
            pumpkin.applyMatrix4(_m);
            orangeFruitParts.push(pumpkin);
          }
          const leaf = new THREE.IcosahedronGeometry(0.14, 1);
          _m.compose(
            new THREE.Vector3(px + 0.1, 0.19, pz - 0.08),
            new THREE.Quaternion(),
            new THREE.Vector3(1.2, 0.42, 1.1)
          );
          leaf.applyMatrix4(_m);
          cropBuckets[(bucketIdx + 1) % cropBuckets.length].push(leaf);
        } else if (isStakedRow) {
          // End-of-season stakes with sparse remaining foliage
          const stakeH = 1.12 + rand() * 0.18;
          const stake = new THREE.CylinderGeometry(0.015, 0.02, stakeH, 5);
          stake.translate(px, stakeH / 2 + 0.06, pz);
          stakeParts.push(stake);

          if (rand() > 0.25) {
            const tuft = new THREE.IcosahedronGeometry(0.145, 1);
            _m.compose(
              new THREE.Vector3(px, 0.46 + rand() * 0.2, pz),
              new THREE.Quaternion(),
              new THREE.Vector3(0.9, 1.05, 0.9)
            );
            tuft.applyMatrix4(_m);
            cropBuckets[2].push(tuft);
          }
        } else {
          // Blue-green autumn cabbages & leeks
          const tuft = new THREE.IcosahedronGeometry(0.185, 1);
          _m.compose(
            new THREE.Vector3(px + (rand() - 0.5) * 0.05, 0.22, pz + (rand() - 0.5) * 0.05),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI * 2, 0)),
            new THREE.Vector3(1.02 + rand() * 0.2, 0.62 + rand() * 0.18, 1.02 + rand() * 0.2)
          );
          tuft.applyMatrix4(_m);
          cropBuckets[3].push(tuft);
        }
      } else {
        // Winter: hardy low greens under fleece tunnels, sparse herbs on open straw beds
        if (isTunnelRow || rand() > 0.58) {
          const hardy = new THREE.IcosahedronGeometry(0.115 + rand() * 0.02, 0);
          _m.compose(
            new THREE.Vector3(px + (rand() - 0.5) * 0.06, 0.175, pz + (rand() - 0.5) * 0.06),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI * 2, 0)),
            new THREE.Vector3(1.0, 0.55 + rand() * 0.25, 1.0)
          );
          hardy.applyMatrix4(_m);
          cropBuckets[bucketIdx].push(hardy);
        }
      }
    });

    rowIdx++;
  }

  const mergedMounds = safeMergeGeometries(moundParts);
  if (mergedMounds) g.add(new THREE.Mesh(mergedMounds, moundMat));

  cropBuckets.forEach((parts, idx) => {
    const merged = safeMergeGeometries(parts);
    if (!merged) return;
    const mat = new THREE.MeshStandardMaterial({
      map: textures.foliageDenseMap,
      bumpMap: textures.foliageDenseBump,
      bumpScale: 0.028,
      color: cropColors[idx],
      roughness: 0.88,
      metalness: 0.0,
    });
    g.add(new THREE.Mesh(merged, mat));
  });

  const mergedStraw = safeMergeGeometries(strawParts);
  if (mergedStraw) {
    g.add(new THREE.Mesh(mergedStraw, new THREE.MeshStandardMaterial({ color: 0xc2a460, roughness: 0.96 })));
  }

  const mergedStakes = safeMergeGeometries(stakeParts);
  if (mergedStakes) {
    const stakeColor = season === 'autumn' ? 0x998055 : 0xb59a66;
    g.add(new THREE.Mesh(mergedStakes, new THREE.MeshStandardMaterial({ color: stakeColor, roughness: 0.86 })));
  }

  const mergedRed = safeMergeGeometries(redFruitParts);
  if (mergedRed) {
    g.add(new THREE.Mesh(mergedRed, new THREE.MeshStandardMaterial({ color: 0xd13c2e, roughness: 0.4 })));
  }

  const mergedOrange = safeMergeGeometries(orangeFruitParts);
  if (mergedOrange) {
    g.add(new THREE.Mesh(mergedOrange, new THREE.MeshStandardMaterial({ color: 0xd97524, roughness: 0.52 })));
  }

  const mergedBlossom = safeMergeGeometries(blossomParts);
  if (mergedBlossom) {
    g.add(new THREE.Mesh(mergedBlossom, new THREE.MeshStandardMaterial({ color: 0xf4e8ec, roughness: 0.7 })));
  }

  const mergedHoops = safeMergeGeometries(hoopParts);
  if (mergedHoops) {
    g.add(new THREE.Mesh(mergedHoops, new THREE.MeshStandardMaterial({ color: 0x737d85, metalness: 0.72, roughness: 0.35 })));
  }

  const mergedFleece = safeMergeGeometries(fleeceParts);
  if (mergedFleece) {
    const fleeceMat = new THREE.MeshPhysicalMaterial({
      color: season === 'winter' ? 0xf2f4f0 : 0xeef7f4,
      transparent: true,
      opacity: season === 'winter' ? 0.58 : 0.4,
      roughness: season === 'winter' ? 0.65 : 0.18,
      metalness: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const fleeceMesh = new THREE.Mesh(mergedFleece, fleeceMat);
    fleeceMesh.renderOrder = 3;
    g.add(fleeceMesh);
  }

  return g;
}

function buildStructure3D(
  structure: Structure,
  centerX: number,
  centerZ: number,
  textures: OrchardTextureSet,
  isSoftwareGl: boolean,
  season: OrchardSeason = 'summer'
): THREE.Group | null {
  const { kind } = classifyStructure(structure);
  if (kind === 'landmark') return null;
  if (!structure.positions || structure.positions.length === 0) return null;

  const p0 = structure.positions[0];
  const wCm = Math.max(10, Number(structure.width) || 100);
  const dCm = Math.max(10, Number(structure.height) || 100);
  const wM = wCm / 100;
  const dM = dCm / 100;
  const rotDeg = Number(structure.rotation) || 0;
  const rawHeightCm = resolveStructureHeightCm(structure);
  const heightM = Math.max(0.2, rawHeightCm / 100);

  const root = new THREE.Group();
  root.position.set((p0.x - centerX) / 100, 0, (p0.y - centerZ) / 100);
  // In screen coords (x right, y down), clockwise rotation maps to -rotDeg around +Y
  root.rotation.y = (-rotDeg * Math.PI) / 180;

  if (kind === 'vegetable_garden') {
    root.add(buildVegetableGarden3D(structure, wM, dM, textures, season));
    return root;
  }

  // Always render greenhouses as glazed arches/gabled roofs — never let long proportions
  // (like narrow tunnels) fall through to isLinearStructure or the stone polygon fallback.
  if (kind === 'greenhouse') {
    root.add(
      buildGreenhouse(structure, wM, dM, heightM, Boolean(structure.isTunnelArch), textures, isSoftwareGl, season)
    );
    return root;
  }

  // Custom freeform polygon shapePoints
  if (Array.isArray(structure.shapePoints) && structure.shapePoints.length >= 3) {
    const shape = new THREE.Shape();
    structure.shapePoints.forEach((pt, idx) => {
      const sx = ((pt.x - 0.5) * wCm) / 100;
      const sy = -((pt.y - 0.5) * dCm) / 100;
      if (idx === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    });
    shape.closePath();

    const flatH = kind === 'path' ? 0.04 : kind === 'water' ? 0.03 : kind === 'bed' ? 0.28 : heightM;
    const geom = new THREE.ExtrudeGeometry(shape, { depth: flatH, bevelEnabled: false });
    geom.rotateX(-Math.PI / 2);

    const mat =
      kind === 'path'
        ? new THREE.MeshStandardMaterial({ map: textures.gravelMap, bumpMap: textures.gravelBump, bumpScale: 0.03, roughness: 0.94 })
        : kind === 'water'
          ? new THREE.MeshPhysicalMaterial({ color: 0x3b82a6, roughness: 0.08, metalness: 0.1, clearcoat: 1 })
          : kind === 'hedge'
            ? new THREE.MeshStandardMaterial({ map: textures.foliageMap, bumpMap: textures.foliageBump, bumpScale: 0.05, color: 0x456e31, roughness: 0.88 })
            : kind === 'bed'
              ? new THREE.MeshStandardMaterial({
                  map: textures.woodMap,
                  bumpMap: textures.woodBump,
                  bumpScale: 0.025,
                  color: 0x9c7248,
                  roughness: 0.88,
                })
              : new THREE.MeshStandardMaterial({
                  map: textures.stoneMap,
                  color: structure.color && structure.color !== 'transparent' ? structure.color : 0xcfc7b8,
                  roughness: 0.85,
                });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = kind === 'path' || kind === 'water' ? 0.02 : 0;
    root.add(mesh);
    return root;
  }

  // Flat ground elements & detailed garden structures
  if (kind === 'path') {
    const pathLabel = normText(`${structure.name || ''} ${structure.type || ''}`);
    const isFlagstone = /(pavage|dalle|terrasse|pas japonais|pas|pave)/.test(pathLabel);
    const gravelTex = textures.gravelMap.clone();
    gravelTex.needsUpdate = true;
    gravelTex.userData.ownedByObject = true;
    gravelTex.repeat.set(Math.max(1, wM / 2), Math.max(1, dM / 2));
    const baseSurfaceColor =
      structure.color && structure.color !== 'transparent'
        ? new THREE.Color(structure.color).lerp(new THREE.Color(isFlagstone ? 0xcac3b4 : 0xd8cfc0), 0.72)
        : isFlagstone
          ? 0xc4bdb0
          : 0xd6cdb8;
    const mat = new THREE.MeshStandardMaterial({
      map: isFlagstone ? textures.stoneMap : gravelTex,
      bumpMap: isFlagstone ? textures.stoneBump : textures.gravelBump,
      bumpScale: isFlagstone ? 0.024 : 0.03,
      color: baseSurfaceColor,
      roughness: isFlagstone ? 0.88 : 0.95,
      metalness: 0.0,
    });
    const mesh = structure.isCircular
      ? new THREE.Mesh(new THREE.CylinderGeometry(wM / 2, wM / 2, 0.04, 28), mat)
      : new THREE.Mesh(new THREE.BoxGeometry(wM, 0.04, dM), mat);
    mesh.position.y = 0.025;
    root.add(mesh);

    const curbMat = new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.02,
      color: 0xa39b8c,
      roughness: 0.9,
    });

    if (structure.isCircular) {
      const r = Math.max(0.25, wM / 2);
      if (r >= 0.45) {
        const curb = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 6, 28), curbMat);
        curb.rotation.x = Math.PI / 2;
        curb.position.y = 0.038;
        root.add(curb);
      }
    } else {
      const alongX = wM >= dM;
      const longLen = Math.max(wM, dM);
      const shortLen = Math.min(wM, dM);
      if (longLen >= 0.7 && shortLen >= 0.32) {
        const curbParts: THREE.BufferGeometry[] = [];
        const curbThick = 0.065;
        const curbH = 0.065;
        if (alongX) {
          for (const sz of [-1, 1]) {
            const c = new THREE.BoxGeometry(wM + curbThick, curbH, curbThick);
            c.translate(0, curbH / 2 + 0.005, sz * (dM / 2 + curbThick * 0.42));
            curbParts.push(c);
          }
        } else {
          for (const sx of [-1, 1]) {
            const c = new THREE.BoxGeometry(curbThick, curbH, dM + curbThick);
            c.translate(sx * (wM / 2 + curbThick * 0.42), curbH / 2 + 0.005, 0);
            curbParts.push(c);
          }
        }
        const mergedCurbs = safeMergeGeometries(curbParts);
        if (mergedCurbs) root.add(new THREE.Mesh(mergedCurbs, curbMat));
      }

      // Flagstone / stepping-stone pavers when path is a terrace or paved walk
      if (isFlagstone && longLen >= 0.65 && shortLen >= 0.4) {
        const rand = seededRand(hashString(`${structure.id}-pavers`));
        const paverParts: THREE.BufferGeometry[] = [];
        const stepX = Math.max(0.42, Math.min(0.75, wM / Math.max(1, Math.round(wM / 0.56))));
        const stepZ = Math.max(0.42, Math.min(0.75, dM / Math.max(1, Math.round(dM / 0.56))));
        const cols = Math.max(1, Math.floor((wM - 0.08) / stepX));
        const rows = Math.max(1, Math.floor((dM - 0.08) / stepZ));
        for (let ix = 0; ix < cols; ix++) {
          for (let iz = 0; iz < rows; iz++) {
            const px = -wM / 2 + (ix + 0.5) * (wM / cols) + (rand() - 0.5) * 0.04;
            const pz = -dM / 2 + (iz + 0.5) * (dM / rows) + (rand() - 0.5) * 0.04;
            const pw = Math.max(0.22, (wM / cols) * (0.76 + rand() * 0.12));
            const pd = Math.max(0.22, (dM / rows) * (0.76 + rand() * 0.12));
            const stone = new THREE.BoxGeometry(pw, 0.025, pd);
            stone.rotateY((rand() - 0.5) * 0.06);
            stone.translate(px, 0.05, pz);
            paverParts.push(stone);
          }
        }
        const mergedPavers = safeMergeGeometries(paverParts);
        if (mergedPavers) {
          root.add(
            new THREE.Mesh(
              mergedPavers,
              new THREE.MeshStandardMaterial({
                map: textures.stoneMap,
                bumpMap: textures.stoneBump,
                bumpScale: 0.02,
                color: 0xb7afa0,
                roughness: 0.84,
              })
            )
          );
        }
      }
    }
    return root;
  }

  if (kind === 'water') {
    const waterLabel = normText(`${structure.name || ''} ${structure.type || ''}`);
    const isWell = /(puits)/.test(waterLabel);
    const isTank = /(cuve|recuperateur|citern|tonneau)/.test(waterLabel);
    const isPool = /(piscine)/.test(waterLabel);

    const stoneMat = new THREE.MeshStandardMaterial({
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.025,
      color: 0xb2ab9b,
      roughness: 0.85,
    });
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: isPool ? 0x3ba4cc : 0x2c788e,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });

    if (isWell) {
      const r = Math.min(1.05, Math.max(0.45, Math.max(wM, dM) / 2));
      const wallH = 0.78;
      const coping = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, wallH, 20, 1, false), stoneMat);
      coping.position.y = wallH / 2;
      const innerWater = new THREE.Mesh(new THREE.CircleGeometry(r * 0.78, 20), waterMat);
      innerWater.rotation.x = -Math.PI / 2;
      innerWater.position.y = wallH + 0.015;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.9, 0.1, 8, 24), stoneMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = wallH;
      root.add(coping, innerWater, rim);

      const postMat = new THREE.MeshStandardMaterial({ map: textures.woodMap, color: 0x6f5035, roughness: 0.86 });
      const postH = 1.25;
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, postH, 0.08), postMat);
        post.position.set(sx * (r * 0.82), wallH + postH / 2 - 0.05, 0);
        root.add(post);
      }
      const roofMat = new THREE.MeshStandardMaterial({ map: textures.roofTileMap, color: 0xb65d3d, roughness: 0.8 });
      const roofSpan = r * 2.15;
      for (const sz of [-1, 1]) {
        const slope = new THREE.Mesh(new THREE.BoxGeometry(roofSpan, 0.06, r * 1.15), roofMat);
        slope.position.set(0, wallH + postH + 0.08, sz * r * 0.45);
        slope.rotation.x = sz * 0.48;
        root.add(slope);
      }
      return root;
    }

    if (isTank) {
      const isBarrel = /(tonneau)/.test(waterLabel);
      const r = Math.min(1.3, Math.max(0.32, Math.max(wM, dM) / 2));
      const tankH = Math.min(1.85, Math.max(0.85, heightM || 1.15));
      const bodyMat = new THREE.MeshStandardMaterial({
        map: isBarrel ? textures.woodMap : undefined,
        color: isBarrel ? 0x7c5838 : 0x425b49,
        roughness: isBarrel ? 0.84 : 0.48,
      });
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(isBarrel ? r * 0.92 : r, isBarrel ? r * 0.92 : r, tankH, 18),
        bodyMat
      );
      body.position.y = tankH / 2;
      root.add(body);

      const hoopMat = new THREE.MeshStandardMaterial({ color: 0x3f4347, metalness: 0.45, roughness: 0.55 });
      [0.2, 0.52, 0.86].forEach((frac) => {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry((isBarrel ? r * 0.94 : r) + 0.015, 0.02, 6, 20), hoopMat);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = tankH * frac;
        root.add(hoop);
      });
      const lid = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.35, r * 0.35, 0.04, 12),
        new THREE.MeshStandardMaterial({ color: 0x2f3532, roughness: 0.65 })
      );
      lid.position.y = tankH + 0.02;
      root.add(lid);
      return root;
    }

    const pondRadius = Math.max(wM, dM) / 2;
    if (structure.isCircular) {
      const basinBottom = new THREE.Mesh(
        new THREE.CircleGeometry(Math.max(0.2, pondRadius * 0.96), 28),
        new THREE.MeshStandardMaterial({ color: 0x1a3034, roughness: 0.95 })
      );
      basinBottom.rotation.x = -Math.PI / 2;
      basinBottom.position.y = 0.015;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(pondRadius, 0.14, 8, 32), stoneMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.075;
      const surface = new THREE.Mesh(new THREE.CircleGeometry(Math.max(0.18, pondRadius * 0.95), 32), waterMat);
      surface.rotation.x = -Math.PI / 2;
      surface.position.y = 0.068;
      root.add(basinBottom, rim, surface);
    } else {
      const curbThick = Math.min(0.22, Math.max(0.1, Math.min(wM, dM) * 0.12));
      const curbH = 0.11;
      const curbParts: THREE.BufferGeometry[] = [];
      const topC = new THREE.BoxGeometry(wM + curbThick * 2, curbH, curbThick);
      topC.translate(0, curbH / 2, -(dM / 2 + curbThick / 2));
      const botC = new THREE.BoxGeometry(wM + curbThick * 2, curbH, curbThick);
      botC.translate(0, curbH / 2, dM / 2 + curbThick / 2);
      const leftC = new THREE.BoxGeometry(curbThick, curbH, dM);
      leftC.translate(-(wM / 2 + curbThick / 2), curbH / 2, 0);
      const rightC = new THREE.BoxGeometry(curbThick, curbH, dM);
      rightC.translate(wM / 2 + curbThick / 2, curbH / 2, 0);
      curbParts.push(topC, botC, leftC, rightC);
      const mergedCurb = safeMergeGeometries(curbParts);
      if (mergedCurb) root.add(new THREE.Mesh(mergedCurb, stoneMat));

      const basinFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(wM, dM),
        new THREE.MeshStandardMaterial({ color: isPool ? 0x1e5c78 : 0x192e33, roughness: 0.9 })
      );
      basinFloor.rotation.x = -Math.PI / 2;
      basinFloor.position.y = 0.012;
      const surface = new THREE.Mesh(new THREE.PlaneGeometry(wM, dM), waterMat);
      surface.rotation.x = -Math.PI / 2;
      surface.position.y = 0.074;
      root.add(basinFloor, surface);
    }

    // Natural pond details (river stones, lily pads, blossoms & edge reeds) for non-swimming-pool basins
    if (!isPool && Math.min(wM, dM) >= 0.7) {
      const rand = seededRand(hashString(`${structure.id}-pond-${season}`));
      const waterY = structure.isCircular ? 0.076 : 0.082;
      const padParts: THREE.BufferGeometry[] = [];
      const flowerParts: THREE.BufferGeometry[] = [];
      const stoneParts: THREE.BufferGeometry[] = [];
      const reedParts: THREE.BufferGeometry[] = [];

      const padCount = Math.min(7, Math.max(2, Math.floor((wM * dM) / 1.4)));
      if (season !== 'winter') {
        for (let i = 0; i < padCount; i++) {
          let lx = 0;
          let lz = 0;
          if (structure.isCircular) {
            const ang = rand() * Math.PI * 2;
            const dist = pondRadius * (0.18 + rand() * 0.55);
            lx = Math.cos(ang) * dist;
            lz = Math.sin(ang) * dist;
          } else {
            lx = (rand() - 0.5) * Math.max(0.2, wM - 0.45);
            lz = (rand() - 0.5) * Math.max(0.2, dM - 0.45);
          }
          const pr = 0.09 + rand() * 0.08;
          const pad = new THREE.CylinderGeometry(pr, pr, 0.012, 9);
          pad.translate(lx, waterY, lz);
          padParts.push(pad);

          if ((season === 'spring' || season === 'summer') && rand() > 0.48) {
            const flower = new THREE.DodecahedronGeometry(0.042, 0);
            flower.scale(1.1, 0.65, 1.1);
            flower.translate(lx + (rand() - 0.5) * 0.04, waterY + 0.025, lz + (rand() - 0.5) * 0.04);
            flowerParts.push(flower);
          }
        }
      }

      // Edge river stones & cattail reeds along the bank
      const bankCount = Math.min(6, Math.max(2, Math.floor((wM + dM) / 1.5)));
      for (let i = 0; i < bankCount; i++) {
        let bx = 0;
        let bz = 0;
        if (structure.isCircular) {
          const ang = (i / bankCount) * Math.PI * 2 + rand() * 0.5;
          bx = Math.cos(ang) * (pondRadius + 0.06);
          bz = Math.sin(ang) * (pondRadius + 0.06);
        } else {
          const cornerSignX = i % 2 === 0 ? -1 : 1;
          const cornerSignZ = i % 4 < 2 ? -1 : 1;
          bx = cornerSignX * (wM * 0.46 + (rand() - 0.5) * 0.14);
          bz = cornerSignZ * (dM * 0.46 + (rand() - 0.5) * 0.14);
        }
        const pebble = new THREE.DodecahedronGeometry(0.09 + rand() * 0.07, 0);
        pebble.scale(1.3, 0.62, 1.05);
        pebble.rotateY(rand() * Math.PI);
        pebble.translate(bx, 0.07, bz);
        stoneParts.push(pebble);

        if (i < 3) {
          const stalks = season === 'winter' ? 3 : 5;
          for (let s = 0; s < stalks; s++) {
            const h = (season === 'spring' ? 0.34 : 0.52) + rand() * 0.28;
            const stalk = new THREE.CylinderGeometry(0.011, 0.017, h, 5);
            stalk.rotateZ((rand() - 0.5) * 0.22);
            stalk.rotateX((rand() - 0.5) * 0.22);
            stalk.translate(bx + (rand() - 0.5) * 0.16, h / 2 + 0.03, bz + (rand() - 0.5) * 0.16);
            reedParts.push(stalk);
          }
        }
      }

      const mergedPads = safeMergeGeometries(padParts);
      if (mergedPads) {
        root.add(
          new THREE.Mesh(
            mergedPads,
            new THREE.MeshStandardMaterial({
              color: season === 'autumn' ? 0x6f8441 : 0x458038,
              roughness: 0.65,
            })
          )
        );
      }
      const mergedFlowers = safeMergeGeometries(flowerParts);
      if (mergedFlowers) {
        root.add(new THREE.Mesh(mergedFlowers, new THREE.MeshStandardMaterial({ color: 0xf7dde4, roughness: 0.45 })));
      }
      const mergedStones = safeMergeGeometries(stoneParts);
      if (mergedStones) root.add(new THREE.Mesh(mergedStones, stoneMat));
      const mergedReeds = safeMergeGeometries(reedParts);
      if (mergedReeds) {
        root.add(
          new THREE.Mesh(
            mergedReeds,
            new THREE.MeshStandardMaterial({
              color: season === 'winter' ? 0x877652 : season === 'autumn' ? 0x9b8644 : 0x527d39,
              roughness: 0.88,
            })
          )
        );
      }
    }
    return root;
  }

  if (kind === 'bed') {
    const bedLabel = normText(`${structure.name || ''} ${structure.type || ''}`);
    const isCompost = /(compost)/.test(bedLabel);
    const woodMat = new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.025,
      color: isCompost ? 0x8b6b47 : 0xaa8054,
      roughness: 0.88,
    });
    const postMat = new THREE.MeshStandardMaterial({
      map: textures.woodMap,
      color: 0x6b4e34,
      roughness: 0.9,
    });

    if (isCompost) {
      const binH = Math.min(1.05, Math.max(0.75, heightM || 0.88));
      const bays = wM >= 1.55 ? 2 : 1;
      const bayW = wM / bays;
      const plankParts: THREE.BufferGeometry[] = [];
      const postParts: THREE.BufferGeometry[] = [];
      const humusParts: THREE.BufferGeometry[] = [];

      // Corner & divider timber posts
      for (let b = 0; b <= bays; b++) {
        const px = -wM / 2 + b * bayW;
        for (const sz of [-1, 1]) {
          const post = new THREE.BoxGeometry(0.065, binH + 0.04, 0.065);
          post.translate(px, (binH + 0.04) / 2, sz * (dM / 2 - 0.03));
          postParts.push(post);
        }
      }

      // Slatted wooden planks with breathing gaps on sides, back, and lower front
      const slatCount = 4;
      const slatH = (binH * 0.72) / slatCount;
      for (let s = 0; s < slatCount; s++) {
        const sy = 0.08 + s * (binH / slatCount);
        const backSlat = new THREE.BoxGeometry(wM, slatH, 0.03);
        backSlat.translate(0, sy, -(dM / 2 - 0.02));
        plankParts.push(backSlat);

        for (const sx of [-1, 1]) {
          const sideSlat = new THREE.BoxGeometry(0.03, slatH, dM);
          sideSlat.translate(sx * (wM / 2 - 0.02), sy, 0);
          plankParts.push(sideSlat);
        }
        if (bays === 2) {
          const midSlat = new THREE.BoxGeometry(0.03, slatH, dM);
          midSlat.translate(0, sy, 0);
          plankParts.push(midSlat);
        }
        // Leave top front slat open for easy turning/access
        if (s < slatCount - 1) {
          const frontSlat = new THREE.BoxGeometry(wM, slatH, 0.03);
          frontSlat.translate(0, sy, dM / 2 - 0.02);
          plankParts.push(frontSlat);
        }
      }

      // Rich dark compost humus mound inside each bay
      for (let b = 0; b < bays; b++) {
        const cx = -wM / 2 + (b + 0.5) * bayW;
        const fillH = binH * (b === 0 ? 0.68 : 0.52);
        const mound = new THREE.BoxGeometry(Math.max(0.2, bayW - 0.1), fillH, Math.max(0.2, dM - 0.1));
        mound.translate(cx, fillH / 2, 0);
        humusParts.push(mound);
      }

      const mergedPosts = safeMergeGeometries(postParts);
      if (mergedPosts) root.add(new THREE.Mesh(mergedPosts, postMat));
      const mergedPlanks = safeMergeGeometries(plankParts);
      if (mergedPlanks) root.add(new THREE.Mesh(mergedPlanks, woodMat));
      const mergedHumus = safeMergeGeometries(humusParts);
      if (mergedHumus) {
        root.add(
          new THREE.Mesh(
            mergedHumus,
            new THREE.MeshStandardMaterial({
              map: textures.soilMap,
              bumpMap: textures.soilBump,
              bumpScale: 0.06,
              color: 0x3b2a1c,
              roughness: 0.98,
            })
          )
        );
      }
      return root;
    }

    const soilMat = new THREE.MeshStandardMaterial({
      map: textures.soilMap,
      bumpMap: textures.soilBump,
      bumpScale: 0.05,
      color: season === 'winter' ? 0x564130 : season === 'spring' ? 0x7a593c : 0x69482e,
      roughness: 0.96,
    });
    const bedH = rawHeightCm > 0 ? Math.min(0.85, Math.max(0.22, heightM)) : 0.35;
    const wallT = Math.min(0.06, Math.min(wM, dM) * 0.12);
    const frameParts: THREE.BufferGeometry[] = [];
    const frontW = new THREE.BoxGeometry(wM, bedH, wallT);
    frontW.translate(0, bedH / 2, dM / 2 - wallT / 2);
    const backW = new THREE.BoxGeometry(wM, bedH, wallT);
    backW.translate(0, bedH / 2, -(dM / 2 - wallT / 2));
    const leftW = new THREE.BoxGeometry(wallT, bedH, Math.max(0.05, dM - wallT * 2));
    leftW.translate(-(wM / 2 - wallT / 2), bedH / 2, 0);
    const rightW = new THREE.BoxGeometry(wallT, bedH, Math.max(0.05, dM - wallT * 2));
    rightW.translate(wM / 2 - wallT / 2, bedH / 2, 0);
    frameParts.push(frontW, backW, leftW, rightW);
    const mergedFrame = safeMergeGeometries(frameParts);
    if (mergedFrame) root.add(new THREE.Mesh(mergedFrame, woodMat));

    const postParts: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner = new THREE.BoxGeometry(wallT * 1.45, bedH + 0.03, wallT * 1.45);
        corner.translate(sx * (wM / 2 - wallT * 0.6), (bedH + 0.03) / 2, sz * (dM / 2 - wallT * 0.6));
        postParts.push(corner);
      }
    }
    const mergedCorners = safeMergeGeometries(postParts);
    if (mergedCorners) root.add(new THREE.Mesh(mergedCorners, postMat));

    const soilH = Math.max(0.08, bedH - 0.05);
    const soil = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.max(0.1, wM - wallT * 2), Math.max(0.1, dM - wallT * 2)),
      soilMat
    );
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = soilH;
    root.add(soil);

    // Subtle seasonal planting on raised beds large enough to read
    if (wM * dM >= 0.45 && Math.min(wM, dM) >= 0.42) {
      const rand = seededRand(hashString(`${structure.id}-bed-${season}`));
      const leafParts: THREE.BufferGeometry[] = [];
      const bloomParts: THREE.BufferGeometry[] = [];
      const cols = Math.max(1, Math.floor((wM - 0.24) / 0.48));
      const rows = Math.max(1, Math.floor((dM - 0.24) / 0.48));
      for (let ix = 0; ix < cols; ix++) {
        for (let iz = 0; iz < rows; iz++) {
          if (season === 'winter' && rand() > 0.45) continue;
          const bx = cols === 1 ? 0 : -(wM - 0.36) / 2 + ((wM - 0.36) * ix) / (cols - 1);
          const bz = rows === 1 ? 0 : -(dM - 0.36) / 2 + ((dM - 0.36) * iz) / (rows - 1);
          const r = season === 'spring' ? 0.12 : season === 'winter' ? 0.1 : 0.155;
          const tuft = new THREE.IcosahedronGeometry(r, 1);
          const sy = season === 'spring' ? 0.45 : season === 'winter' ? 0.48 : 0.72;
          const mat4 = new THREE.Matrix4().compose(
            new THREE.Vector3(bx + (rand() - 0.5) * 0.05, soilH + r * sy * 0.65, bz + (rand() - 0.5) * 0.05),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI * 2, 0)),
            new THREE.Vector3(1.0 + rand() * 0.2, sy, 1.0 + rand() * 0.2)
          );
          tuft.applyMatrix4(mat4);
          leafParts.push(tuft);
          if (season !== 'winter' && rand() > 0.45) {
            const dot = new THREE.SphereGeometry(0.036, 5, 4);
            dot.translate(bx + (rand() - 0.5) * 0.08, soilH + r * sy + 0.04, bz + (rand() - 0.5) * 0.08);
            bloomParts.push(dot);
          }
        }
      }
      const mergedLeaves = safeMergeGeometries(leafParts);
      if (mergedLeaves) {
        const leafColor =
          season === 'spring' ? 0x73aa45 : season === 'autumn' ? 0x6c823d : season === 'winter' ? 0x486652 : 0x4f8431;
        root.add(
          new THREE.Mesh(
            mergedLeaves,
            new THREE.MeshStandardMaterial({
              map: textures.foliageDenseMap,
              color: leafColor,
              roughness: 0.88,
            })
          )
        );
      }
      const mergedBlooms = safeMergeGeometries(bloomParts);
      if (mergedBlooms) {
        const bloomColor = season === 'spring' ? 0xeb9cb0 : season === 'autumn' ? 0xd47528 : 0xd4403a;
        root.add(new THREE.Mesh(mergedBlooms, new THREE.MeshStandardMaterial({ color: bloomColor, roughness: 0.55 })));
      }
    }
    return root;
  }

  if (kind === 'building') {
    root.add(buildBuilding(structure, wM, dM, heightM, textures, season));
    return root;
  }

  // Linear structures (fences, walls, hedges)
  if (isLinearStructure(structure) || kind === 'fence' || kind === 'wall' || kind === 'hedge') {
    const alongX = wM >= dM;
    const len = Math.max(0.25, alongX ? wM : dM);
    const thick = Math.max(0.08, Math.min(wM, dM));
    const inner = buildLinearWallOrFence(
      structure,
      kind === 'wall' || kind === 'fence' || kind === 'hedge' ? kind : 'wall',
      len,
      thick,
      heightM,
      textures,
      season
    );
    if (!alongX) inner.rotation.y = Math.PI / 2;
    root.add(inner);
    return root;
  }

  return null;
}

export interface Orchard3DTreeAnchor {
  treeId: string;
  isShadeTree: boolean;
  name: string;
  xM: number;
  zM: number;
  heightM: number;
  radiusM: number;
  spreadM: number;
  adultRadiusM: number;
  adultSpreadM: number;
}

export interface BuiltOrchardScene {
  root: THREE.Group;
  centerXCm: number;
  centerZCm: number;
  spanM: number;
  halfWidthM: number;
  halfDepthM: number;
  pickableProxies: THREE.Mesh[];
  treeAnchors: Map<string, Orchard3DTreeAnchor>;
  treeGroups: THREE.Group[];
  speciesLabelsGroup: THREE.Group;
  updateSunShadows: (sunRig: OrchardSunRig, timeOfDay: OrchardTimeOfDay) => void;
}

export function buildOrchard3DScene(options: Orchard3DBuildOptions): BuiltOrchardScene {
  const {
    terrain,
    trees,
    shadeTrees,
    structures,
    borderHedges,
    northAngle = 0,
    textures,
    growthMode,
    season = 'summer',
    timeOfDay = 'noon',
    isSoftwareGl,
    backgroundImageUrl,
  } = options;
  const root = new THREE.Group();

  const seasonGroundTint =
    season === 'spring'
      ? 0xebffd9
      : season === 'autumn'
        ? 0xf0dc9c
        : season === 'winter'
          ? 0xcfcab0
          : 0xffffff;
  const seasonCountryTint =
    season === 'spring'
      ? 0xe8ffd8
      : season === 'autumn'
        ? 0xe8d094
        : season === 'winter'
          ? 0xc4bfa8
          : 0xffffff;
  const seasonInnerHill =
    season === 'spring'
      ? 0x719b53
      : season === 'autumn'
        ? 0x8f8a4c
        : season === 'winter'
          ? 0x767e69
          : 0x678a4e;
  const seasonOuterHill =
    season === 'spring'
      ? 0x86ab6f
      : season === 'autumn'
        ? 0x9e9564
        : season === 'winter'
          ? 0x8a9282
          : 0x7b9868;
  const seasonBgCrown =
    season === 'spring'
      ? 0x659642
      : season === 'autumn'
        ? 0xb87e2d
        : season === 'winter'
          ? 0x5c5347
          : 0x4f783a;

  // Compute initial sun & shadow rig aligned to true parcel compass + season + time of day
  const initialSunRig = computeOrchardSunRig(northAngle, season, timeOfDay);

  const edges = getTerrainEdges(terrain);
  const ptsCm: Array<{ x: number; y: number }> =
    terrain.shape === 'polygon' && Array.isArray(terrain.points) && terrain.points.length >= 3
      ? terrain.points.map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
      : [
          { x: 0, y: 0 },
          { x: Number(terrain.width) || 1000, y: 0 },
          { x: Number(terrain.width) || 1000, y: Number(terrain.height) || 1000 },
          { x: 0, y: Number(terrain.height) || 1000 },
        ];

  const minX = Math.min(...ptsCm.map((p) => p.x));
  const maxX = Math.max(...ptsCm.map((p) => p.x));
  const minY = Math.min(...ptsCm.map((p) => p.y));
  const maxY = Math.max(...ptsCm.map((p) => p.y));
  const centerXCm = (minX + maxX) / 2;
  const centerZCm = (minY + maxY) / 2;
  const widthM = Math.max(4, (maxX - minX) / 100);
  const depthM = Math.max(4, (maxY - minY) / 100);
  const spanM = Math.max(widthM, depthM);

  const parcelPtsM = ptsCm.map((p) => ({
    x: (p.x - centerXCm) / 100,
    z: (p.y - centerZCm) / 100,
  }));

  const isInsideParcelM = (xM: number, zM: number): boolean => {
    let inside = false;
    for (let i = 0, j = parcelPtsM.length - 1; i < parcelPtsM.length; j = i++) {
      const xi = parcelPtsM[i].x;
      const zi = parcelPtsM[i].z;
      const xj = parcelPtsM[j].x;
      const zj = parcelPtsM[j].z;
      const intersect =
        zi > zM !== zj > zM && xM < ((xj - xi) * (zM - zi)) / (zj - zi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };

  // 1. Wide rolling countryside ground plane (extends far into horizon fog)
  const worldSize = Math.max(260, spanM * 10);
  const fieldTex = textures.countrysideMap.clone();
  fieldTex.needsUpdate = true;
  fieldTex.userData.ownedByObject = true;
  fieldTex.repeat.set(worldSize / 14, worldSize / 14);
  const fieldMat = new THREE.MeshStandardMaterial({
    map: fieldTex,
    color: seasonCountryTint,
    roughness: 0.96,
    metalness: 0.0,
  });
  const worldGround = new THREE.Mesh(new THREE.PlaneGeometry(worldSize, worldSize), fieldMat);
  worldGround.rotation.x = -Math.PI / 2;
  worldGround.position.y = -0.025;
  root.add(worldGround);

  // 2. Layered rolling countryside ridges (2 gentle concentric rings melting into horizon fog)
  const innerHillMat = new THREE.MeshStandardMaterial({ color: seasonInnerHill, roughness: 0.96, metalness: 0.0 });
  const outerHillMat = new THREE.MeshStandardMaterial({ color: seasonOuterHill, roughness: 0.96, metalness: 0.0 });
  const hillRingRadius = Math.max(76, spanM * 2.05);
  const hillAnchors: Array<{ x: number; z: number; hH: number; r: number }> = [];
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + (i % 2) * 0.14;
    const hR = 24 + (i % 3) * 10;
    const hH = 5.0 + ((i * 7) % 5) * 1.6;
    const distR = hillRingRadius + (i % 2 === 0 ? 0 : 28);
    const hx = Math.cos(ang) * distR;
    const hz = Math.sin(ang) * distR;
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(hR, 14, 8),
      i % 2 === 0 ? innerHillMat : outerHillMat
    );
    hill.position.set(hx, -hR * 0.64 + hH, hz);
    hill.rotation.y = ang + Math.PI / 2;
    hill.scale.set(2.4, 0.5, 1.4);
    root.add(hill);
    hillAnchors.push({ x: hx, z: hz, hH, r: hR });
  }

  // Batched distant countryside woodland groves (bosquets feuillus + conifères + lisières + ombres douces)
  const bgRand = seededRand(8421);
  const bgTrunkParts: THREE.BufferGeometry[] = [];
  const bgConiferParts: THREE.BufferGeometry[] = [];
  const bgShadowSources: Array<{ x: number; z: number; h: number; spread: number }> = [];
  const bgContactSources: Array<{ x: number; z: number; r: number }> = [];
  const bgPalette: Record<OrchardSeason, number[]> = {
    spring: [0x68954f, 0x7ca95c, 0x598245],
    summer: [0x547944, 0x658b4f, 0x496b3c],
    autumn: [0x968544, 0xb2823d, 0x72834b],
    winter: [0x676557, 0x566850, 0x757061],
  };
  const groveColors = bgPalette[season];
  const bgCrownBuckets: THREE.BufferGeometry[][] = groveColors.map(() => []);
  const bgFarSilhouettes: THREE.BufferGeometry[] = [];
  const bgRingMin = Math.max(widthM, depthM) * 0.72 + 17;
  const bgQ = new THREE.Quaternion();
  const bgE = new THREE.Euler();
  const bgM = new THREE.Matrix4();
  const bgP = new THREE.Vector3();
  const bgS = new THREE.Vector3();

  // Mid-distance clustered woodland groves with soft undergrowth & mixed silhouettes
  const groveCount = isSoftwareGl ? 8 : 12;
  for (let gIdx = 0; gIdx < groveCount; gIdx++) {
    const baseAng = (gIdx / groveCount) * Math.PI * 2 + (bgRand() - 0.5) * 0.24;
    const baseDist = bgRingMin + 5 + bgRand() * 28;
    const cx = Math.cos(baseAng) * baseDist;
    const cz = Math.sin(baseAng) * baseDist;
    if (Math.abs(cx) < widthM * 0.56 + 10 && Math.abs(cz) < depthM * 0.56 + 10) continue;

    const treesInGrove = isSoftwareGl ? 4 + (gIdx % 2) : 5 + Math.floor(bgRand() * 3);
    const groveSpread = 4.2 + bgRand() * 4.2;
    const groveToneShift = gIdx % groveColors.length;

    for (let t = 0; t < treesInGrove; t++) {
      const ta = (t / treesInGrove) * Math.PI * 2 + (bgRand() - 0.5) * 0.9;
      const td = t === 0 ? bgRand() * 1.1 : groveSpread * (0.45 + bgRand() * 0.65);
      const gx = cx + Math.cos(ta) * td;
      const gz = cz + Math.sin(ta) * td;
      if (Math.abs(gx) < widthM * 0.54 + 6.5 && Math.abs(gz) < depthM * 0.54 + 6.5) continue;

      const isConiferAccent = t === 2 && gIdx % 2 === 0;
      const th = isConiferAccent ? 8.5 + bgRand() * 3.8 : (t === 0 ? 8.0 : 4.8) + bgRand() * 4.6;
      const tr = isConiferAccent ? 1.6 + bgRand() * 0.6 : (t === 0 ? 2.9 : 2.0) + bgRand() * 1.4;

      const trunkG = createTaperedBranchGeometry(
        [
          new THREE.Vector3(gx, -0.02, gz),
          new THREE.Vector3(gx + (bgRand() - 0.5) * 0.22, th * 0.34, gz + (bgRand() - 0.5) * 0.22),
          new THREE.Vector3(gx, th * 0.6, gz),
        ],
        0.2,
        0.09,
        3,
        5
      );
      bgTrunkParts.push(trunkG);
      bgShadowSources.push({ x: gx, z: gz, h: th, spread: tr * 2.15 });
      bgContactSources.push({ x: gx, z: gz, r: tr * 1.55 });

      if (isConiferAccent) {
        const tierCount = 3;
        for (let k = 0; k < tierCount; k++) {
          const frac = k / tierCount;
          const coneR = tr * (1.28 - frac * 0.36);
          const coneH = th * (0.36 - frac * 0.05);
          const cone = new THREE.ConeGeometry(coneR, coneH, 7);
          cone.rotateY(bgRand() * Math.PI);
          cone.translate(gx, th * (0.32 + frac * 0.26) + coneH * 0.25, gz);
          paintVertexShade(cone, th * 0.18, th, 0.65, 1.0);
          bgConiferParts.push(cone);
        }
      } else {
        const shade = 0.84 + bgRand() * 0.2;
        const bucketIdx = (groveToneShift + (t % groveColors.length)) % groveColors.length;
        for (let c = 0; c < 3; c++) {
          const ca = (c / 3) * Math.PI * 2 + bgRand();
          const cd = c === 0 ? 0 : tr * 0.44;
          const cr = c === 0 ? tr : tr * 0.78;
          const cg = createOrganicFoliageGeometry(cr, 9000 + gIdx * 131 + t * 29 + c * 11, 1);
          bgE.set(bgRand() * 0.25, bgRand() * Math.PI, 0);
          bgQ.setFromEuler(bgE);
          bgP.set(gx + Math.cos(ca) * cd, th * (c === 0 ? 0.62 : 0.48), gz + Math.sin(ca) * cd);
          bgS.set(1.18, 0.82, 1.18);
          bgM.compose(bgP, bgQ, bgS);
          cg.applyMatrix4(bgM);
          paintVertexShade(cg, th * 0.18, th * 0.98, 0.7 * shade, 1.02 * shade);
          bgCrownBuckets[bucketIdx].push(cg);
        }
      }
    }

    // Soft undergrowth shrubs & hedgerow skirts hugging each grove base
    const shrubCount = isSoftwareGl ? 4 : 6;
    for (let s = 0; s < shrubCount; s++) {
      const sa = (s / shrubCount) * Math.PI * 2 + bgRand() * 0.7;
      const sd = groveSpread * (0.58 + bgRand() * 0.68);
      const sx = cx + Math.cos(sa) * sd;
      const sz = cz + Math.sin(sa) * sd;
      if (Math.abs(sx) < widthM * 0.54 + 5.5 && Math.abs(sz) < depthM * 0.54 + 5.5) continue;

      const sr = 1.65 + bgRand() * 1.5;
      const sg = createOrganicFoliageGeometry(sr, 14000 + gIdx * 73 + s * 17, 1);
      bgE.set(0, bgRand() * Math.PI, 0);
      bgQ.setFromEuler(bgE);
      bgP.set(sx, sr * 0.36, sz);
      bgS.set(1.42, 0.56, 1.32);
      bgM.compose(bgP, bgQ, bgS);
      sg.applyMatrix4(bgM);
      paintVertexShade(sg, 0, sr * 1.05, 0.72, 1.0);
      bgCrownBuckets[(groveToneShift + 1) % groveColors.length].push(sg);
      bgContactSources.push({ x: sx, z: sz, r: sr * 1.6 });
    }
  }

  // Far hillside wooded copses nestled low into the horizon ridges (soft silhouette, no bare sticks)
  const hillStep = isSoftwareGl ? 2 : 1;
  for (let i = 0; i < hillAnchors.length; i += hillStep) {
    if (i % 3 === 1 && bgRand() > 0.55) continue;
    const h = hillAnchors[i];
    const dirLen = Math.hypot(h.x, h.z) || 1;
    const nx = -h.x / dirLen;
    const nz = -h.z / dirLen;
    const tx = -nz;
    const tz = nx;
    const clusterSize = isSoftwareGl ? 3 : 4 + (i % 2);
    for (let k = 0; k < clusterSize; k++) {
      const along = (k - (clusterSize - 1) / 2) * (6.2 + bgRand() * 2.4);
      const depthOff = -2.0 + bgRand() * 7.5;
      const rx = h.x + tx * along + nx * depthOff;
      const rz = h.z + tz * along + nz * depthOff;
      const rr = 4.6 + bgRand() * 3.4;
      const rg = createOrganicFoliageGeometry(rr, 22000 + i * 53 + k * 19, 1);
      bgE.set(0, bgRand() * Math.PI, 0);
      bgQ.setFromEuler(bgE);
      bgP.set(rx, h.hH * 0.68 + rr * 0.12, rz);
      bgS.set(1.45, 0.72, 1.28);
      bgM.compose(bgP, bgQ, bgS);
      rg.applyMatrix4(bgM);
      paintVertexShade(rg, h.hH * 0.35, h.hH + rr, 0.76, 1.0);
      bgFarSilhouettes.push(rg);
    }
  }

  const mergedBgTrunks = safeMergeGeometries(bgTrunkParts);
  if (mergedBgTrunks) {
    root.add(
      new THREE.Mesh(
        mergedBgTrunks,
        new THREE.MeshStandardMaterial({ color: 0x67584b, roughness: 0.96 })
      )
    );
  }
  bgCrownBuckets.forEach((parts, idx) => {
    const merged = safeMergeGeometries(parts);
    if (!merged) return;
    root.add(
      new THREE.Mesh(
        merged,
        new THREE.MeshStandardMaterial({
          map: textures.foliageMap,
          color: groveColors[idx],
          roughness: 0.95,
          vertexColors: true,
        })
      )
    );
  });
  const mergedBgConifers = safeMergeGeometries(bgConiferParts);
  if (mergedBgConifers) {
    const coniferColor =
      season === 'autumn' ? 0x5c6d45 : season === 'winter' ? 0x4b5c47 : 0x45663e;
    root.add(
      new THREE.Mesh(
        mergedBgConifers,
        new THREE.MeshStandardMaterial({
          map: textures.foliageNeedleMap,
          color: coniferColor,
          roughness: 0.94,
          vertexColors: true,
        })
      )
    );
  }
  const mergedFarWoodland = safeMergeGeometries(bgFarSilhouettes);
  if (mergedFarWoodland) {
    const farWoodColor =
      season === 'spring'
        ? 0x6c9455
        : season === 'autumn'
          ? 0x8d8350
          : season === 'winter'
            ? 0x707668
            : seasonBgCrown;
    root.add(
      new THREE.Mesh(
        mergedFarWoodland,
        new THREE.MeshStandardMaterial({
          color: farWoodColor,
          roughness: 0.96,
          vertexColors: true,
        })
      )
    );
  }

  // Soft ground contact AO & directional shadows anchoring all distant groves into the countryside
  if (bgContactSources.length > 0) {
    const aoGeom = new THREE.PlaneGeometry(1, 1);
    aoGeom.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: textures.contactAoMap,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const bgAoInst = new THREE.InstancedMesh(aoGeom, aoMat, bgContactSources.length);
    bgContactSources.forEach((src, idx) => {
      bgE.set(0, 0, 0);
      bgQ.setFromEuler(bgE);
      bgP.set(src.x, -0.014, src.z);
      bgS.set(src.r * 2.2, 1, src.r * 2.2);
      bgM.compose(bgP, bgQ, bgS);
      bgAoInst.setMatrixAt(idx, bgM);
    });
    bgAoInst.instanceMatrix.needsUpdate = true;
    bgAoInst.computeBoundingSphere();
    root.add(bgAoInst);
  }

  let bgShadowInst: THREE.InstancedMesh | null = null;
  let bgShadowMat: THREE.MeshBasicMaterial | null = null;
  if (bgShadowSources.length > 0) {
    const bgShadowGeom = new THREE.PlaneGeometry(1, 1);
    bgShadowGeom.rotateX(-Math.PI / 2);
    bgShadowMat = new THREE.MeshBasicMaterial({
      map: textures.sunShadowMap,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    bgShadowInst = new THREE.InstancedMesh(bgShadowGeom, bgShadowMat, bgShadowSources.length);
    root.add(bgShadowInst);
  }

  // 3. Exact parcel lawn ground (slightly raised to avoid Z-fighting)
  const lawnShape = new THREE.Shape();
  ptsCm.forEach((p, idx) => {
    const sx = (p.x - centerXCm) / 100;
    const sy = -(p.y - centerZCm) / 100;
    if (idx === 0) lawnShape.moveTo(sx, sy);
    else lawnShape.lineTo(sx, sy);
  });
  lawnShape.closePath();

  const lawnGeom = new THREE.ShapeGeometry(lawnShape);
  const uvAttr = lawnGeom.attributes.uv;
  const posAttr = lawnGeom.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    uvAttr.setXY(i, posAttr.getX(i) / 5.2, posAttr.getY(i) / 5.2);
  }
  const lawnMat = new THREE.MeshStandardMaterial({
    map: textures.lawnMap,
    bumpMap: textures.lawnBump,
    bumpScale: 0.032,
    color: seasonGroundTint,
    roughness: 0.94,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const lawnMesh = new THREE.Mesh(lawnGeom, lawnMat);
  lawnMesh.rotation.x = -Math.PI / 2;
  lawnMesh.position.y = 0.004;
  root.add(lawnMesh);

  // Soft natural meadow color patches across the parcel to break up lawn tiling
  if (!backgroundImageUrl) {
    const patchRand = seededRand(5117);
    const patchMat = new THREE.MeshBasicMaterial({
      map: textures.sunShadowMap,
      color: season === 'autumn' ? 0xa47d30 : season === 'winter' ? 0x6f7258 : season === 'spring' ? 0x6ea040 : 0x5c8438,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const patchCount = Math.min(26, Math.max(8, Math.round((widthM * depthM) / 55)));
    const patchGeom = new THREE.PlaneGeometry(1, 1);
    patchGeom.rotateX(-Math.PI / 2);
    const patchMesh = new THREE.InstancedMesh(patchGeom, patchMat, patchCount);
    let placedPatches = 0;
    for (let i = 0; i < patchCount * 3 && placedPatches < patchCount; i++) {
      const px = (patchRand() - 0.5) * widthM * 0.9;
      const pz = (patchRand() - 0.5) * depthM * 0.9;
      if (!isInsideParcelM(px, pz)) continue;
      bgE.set(0, patchRand() * Math.PI, 0);
      bgQ.setFromEuler(bgE);
      bgP.set(px, 0.008, pz);
      const pw = 3.2 + patchRand() * 5.2;
      bgS.set(pw, 1, pw * (0.65 + patchRand() * 0.5));
      bgM.compose(bgP, bgQ, bgS);
      patchMesh.setMatrixAt(placedPatches, bgM);
      placedPatches++;
    }
    patchMesh.count = placedPatches;
    patchMesh.instanceMatrix.needsUpdate = true;
    patchMesh.computeBoundingSphere();
    if (placedPatches > 0) root.add(patchMesh);
  }

  // Optional draped 2D plan background image
  if (backgroundImageUrl) {
    const loader = new THREE.TextureLoader();
    loader.load(
      backgroundImageUrl,
      (bgTex) => {
        bgTex.colorSpace = THREE.SRGBColorSpace;
        bgTex.userData.ownedByObject = true;
        const bgPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(widthM, depthM),
          new THREE.MeshBasicMaterial({
            map: bgTex,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
          })
        );
        bgPlane.rotation.x = -Math.PI / 2;
        bgPlane.position.y = 0.012;
        bgPlane.name = 'terrain-bg-image';
        root.add(bgPlane);
      },
      undefined,
      () => {
        // Ignore broken/external background URLs gracefully
      }
    );
  }

  // Subtle corner stakes & boundary timber curb outlining the parcel
  const curbMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    color: 0x8d6c49,
    roughness: 0.9,
    metalness: 0.0,
  });
  for (let i = 0; i < ptsCm.length; i++) {
    const a = ptsCm[i];
    const b = ptsCm[(i + 1) % ptsCm.length];
    const ax = (a.x - centerXCm) / 100;
    const az = (a.y - centerZCm) / 100;
    const bx = (b.x - centerXCm) / 100;
    const bz = (b.y - centerZCm) / 100;
    const segLen = Math.hypot(bx - ax, bz - az);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.06, 0.08), curbMat);
    curb.position.set((ax + bx) / 2, 0.03, (az + bz) / 2);
    curb.rotation.y = -Math.atan2(bz - az, bx - ax);
    root.add(curb);

    const stake = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.12), curbMat);
    stake.position.set(ax, 0.275, az);
    root.add(stake);
  }

  // Collect directional cast shadow sources so time-of-day updates shadows instantaneously with zero rebuild
  interface StructShadowSource {
    cxM: number;
    czM: number;
    wM: number;
    dM: number;
    heightM: number;
    yawRad: number;
    reachFactor: number;
  }
  const structShadowSources: StructShadowSource[] = [];
  const appendDirectionalRectShadow = (
    cxM: number,
    czM: number,
    wM: number,
    dM: number,
    heightM: number,
    yawRad: number,
    reachFactor = 1.0
  ) => {
    structShadowSources.push({ cxM, czM, wM, dM, heightM, yawRad, reachFactor });
  };

  // 4. Exterior border elements (hedges, stone walls, wooden trellises) along exact terrain edges
  borderHedges.forEach((seg) => {
    const edge = edges.find((e) => e.index === seg.edgeIndex);
    if (!edge) return;
    const segKind = seg.kind === 'wall' ? 'wall' : seg.kind === 'trellis' ? 'trellis' : 'hedge';
    const startCm = Math.max(0, Math.min(edge.lengthCm, Number(seg.startCm) || 0));
    const endCm = Math.max(startCm + 10, Math.min(edge.lengthCm, Number(seg.endCm) || edge.lengthCm));
    const segLenM = (endCm - startCm) / 100;
    const midCm = (startCm + endCm) / 2;
    const offsetOutCm = segKind === 'wall' ? 16 : segKind === 'trellis' ? 10 : 48;
    const thickM = segKind === 'wall' ? 0.28 : segKind === 'trellis' ? 0.12 : 0.9;
    const mx = edge.p1.x + edge.dirX * midCm + edge.outwardX * offsetOutCm;
    const mz = edge.p1.y + edge.dirY * midCm + edge.outwardY * offsetOutCm;
    const hM = Math.max(0.8, (Number(seg.heightCm) || 220) / 100);
    const fakeStruct: Structure = {
      id: seg.id,
      terrainId: '',
      name: seg.name || (segKind === 'wall' ? 'Mur' : segKind === 'trellis' ? 'Palissage' : 'Haie'),
      type: segKind === 'wall' ? 'wall' : segKind === 'trellis' ? 'fence' : 'hedge',
      positions: [],
    };
    const borderKind3D: 'wall' | 'fence' | 'hedge' =
      segKind === 'wall' ? 'wall' : segKind === 'trellis' ? 'fence' : 'hedge';
    const borderGroup = buildLinearWallOrFence(fakeStruct, borderKind3D, segLenM, thickM, hM, textures, season);
    const bxM = (mx - centerXCm) / 100;
    const bzM = (mz - centerZCm) / 100;
    const bRotY = -Math.atan2(edge.dirY, edge.dirX);
    borderGroup.position.set(bxM, 0, bzM);
    borderGroup.rotation.y = bRotY;
    root.add(borderGroup);

    appendDirectionalRectShadow(
      bxM,
      bzM,
      segLenM,
      Math.max(0.32, thickM * 1.05),
      hM,
      bRotY,
      segKind === 'trellis' ? 0.42 : 0.88
    );
  });

  // Track obstacle footprints so wild grass tufts never sprout inside paths, sheds, beds, or greenhouses
  const excludedRectsM: Array<{ cx: number; cz: number; hw: number; hd: number }> = [];

  // 5. Structures (walls, fences, sheds, greenhouses, paths, ponds, beds)
  structures.forEach((s) => {
    const group = buildStructure3D(s, centerXCm, centerZCm, textures, isSoftwareGl, season);
    if (group) root.add(group);

    const { kind } = classifyStructure(s);
    if (kind === 'landmark' || !s.positions?.length) return;
    const p0 = s.positions[0];
    const cxM = (p0.x - centerXCm) / 100;
    const czM = (p0.y - centerZCm) / 100;
    const wM = Math.max(0.2, (Number(s.width) || 100) / 100);
    const dM = Math.max(0.2, (Number(s.height) || 100) / 100);
    const rotRad = (-(Number(s.rotation) || 0) * Math.PI) / 180;
    const radSpan = Math.hypot(wM, dM) * 0.52;
    excludedRectsM.push({ cx: cxM, cz: czM, hw: radSpan, hd: radSpan });

    if (kind === 'building' || kind === 'greenhouse' || kind === 'wall' || kind === 'hedge' || kind === 'fence') {
      const hM = Math.max(0.4, resolveStructureHeightCm(s) / 100);
      appendDirectionalRectShadow(
        cxM,
        czM,
        wM,
        dM,
        hM,
        rotRad,
        kind === 'greenhouse' ? 0.48 : kind === 'fence' ? 0.36 : 0.92
      );
    }
  });

  const structShadowMat = new THREE.MeshBasicMaterial({
    color: 0x0e1d14,
    transparent: true,
    opacity: 0.17,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  let structShadowMesh: THREE.Mesh | null = null;
  if (structShadowSources.length > 0) {
    structShadowMesh = new THREE.Mesh(new THREE.BufferGeometry(), structShadowMat);
    structShadowMesh.renderOrder = 1;
    root.add(structShadowMesh);
  }

  // Instanced wild grass & meadow flower tufts (1 single draw call for lush ground realism)
  const tuftCountTarget = isSoftwareGl ? 120 : 280;
  const tuftCardA = new THREE.PlaneGeometry(0.42, 0.3);
  tuftCardA.translate(0, 0.14, 0);
  const tuftCardB = tuftCardA.clone();
  tuftCardB.rotateY(Math.PI * 0.48);
  const tuftGeom = safeMergeGeometries([tuftCardA, tuftCardB]);
  if (tuftGeom) {
    const tuftMat = new THREE.MeshStandardMaterial({
      map: textures.grassTuftMap,
      color: seasonGroundTint,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.0,
    });
    const tuftMesh = new THREE.InstancedMesh(tuftGeom, tuftMat, tuftCountTarget);
    const tuftRand = seededRand(6841);
    const tuftCol = new THREE.Color();
    let placedTufts = 0;

    // Seed tufts near trees & parcel borders as well as open lawn
    const treePtsM = trees
      .filter((t) => !t.tree.isDeleted && t.tree.positionX !== undefined && t.tree.positionY !== undefined)
      .map((t) => ({
        x: ((t.tree.positionX as number) - centerXCm) / 100,
        z: ((t.tree.positionY as number) - centerZCm) / 100,
        r: Math.max(0.55, t.spacingCm / 200),
      }));

    for (let attempt = 0; attempt < tuftCountTarget * 5 && placedTufts < tuftCountTarget; attempt++) {
      let tx: number;
      let tz: number;
      if (attempt % 3 === 0 && treePtsM.length > 0) {
        const tp = treePtsM[attempt % treePtsM.length];
        const a = tuftRand() * Math.PI * 2;
        const d = tp.r * (0.48 + tuftRand() * 0.38);
        tx = tp.x + Math.cos(a) * d;
        tz = tp.z + Math.sin(a) * d;
      } else {
        tx = (tuftRand() - 0.5) * widthM * 0.96;
        tz = (tuftRand() - 0.5) * depthM * 0.96;
      }
      if (!isInsideParcelM(tx, tz)) continue;
      const inStruct = excludedRectsM.some(
        (r) => Math.abs(tx - r.cx) < r.hw && Math.abs(tz - r.cz) < r.hd
      );
      if (inStruct) continue;

      bgE.set((tuftRand() - 0.5) * 0.14, tuftRand() * Math.PI * 2, (tuftRand() - 0.5) * 0.14);
      bgQ.setFromEuler(bgE);
      bgP.set(tx, 0.005, tz);
      const sc = 0.72 + tuftRand() * 0.75;
      bgS.set(sc, sc * (0.75 + tuftRand() * 0.45), sc);
      bgM.compose(bgP, bgQ, bgS);
      tuftMesh.setMatrixAt(placedTufts, bgM);

      tuftCol.setHex(0xffffff).offsetHSL((tuftRand() - 0.5) * 0.04, 0, (tuftRand() - 0.5) * 0.16);
      tuftMesh.setColorAt(placedTufts, tuftCol);
      placedTufts++;
    }
    tuftMesh.count = placedTufts;
    tuftMesh.instanceMatrix.needsUpdate = true;
    if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
    tuftMesh.computeBoundingSphere();
    if (placedTufts > 0) root.add(tuftMesh);
  }

  // Shared contact AO material for zero-cost realistic tree grounding
  const contactAoMatBase = new THREE.MeshBasicMaterial({
    map: textures.contactAoMap,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });

  const growthFactor = growthMode === 'young' ? 0.56 : 1.0;

  // Lightweight invisible hit-proxies for fast, forgiving tree click raycasting
  const pickableProxies: THREE.Mesh[] = [];
  const treeAnchors = new Map<string, Orchard3DTreeAnchor>();
  const proxyMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
    side: THREE.DoubleSide,
  });
  const proxyGroup = new THREE.Group();
  proxyGroup.name = 'tree-hit-proxies';
  root.add(proxyGroup);

  const registerTreePickable = (
    pickId: string,
    isShadeTree: boolean,
    name: string,
    xCm: number,
    yCm: number,
    heightCm: number,
    spacingCm: number,
    gf: number
  ) => {
    const xM = (xCm - centerXCm) / 100;
    const zM = (yCm - centerZCm) / 100;
    const heightM = Math.max(0.7, (heightCm / 100) * gf);
    const spreadM = Math.max(0.55, (spacingCm / 100) * gf);
    const radiusM = Math.max(0.48, spreadM * 0.48);
    const adultSpreadM = Math.max(0.55, spacingCm / 100);

    const proxyGeom = new THREE.CylinderGeometry(radiusM, Math.max(0.35, radiusM * 0.72), heightM, 10);
    const proxy = new THREE.Mesh(proxyGeom, proxyMat);
    proxy.position.set(xM, heightM / 2, zM);
    proxy.userData = { treeId: pickId, isShadeTree, name };
    proxyGroup.add(proxy);
    pickableProxies.push(proxy);

    treeAnchors.set(pickId, {
      treeId: pickId,
      isShadeTree,
      name,
      xM,
      zM,
      heightM,
      radiusM: spreadM * 0.5,
      spreadM,
      adultRadiusM: adultSpreadM * 0.5,
      adultSpreadM,
    });
  };

  // Batched directional sun-shadows & mulch rings across all trees (only 2 total draw calls)
  interface TreeShadowSource {
    anchorX: number;
    anchorZ: number;
    heightM: number;
    spreadM: number;
    isVine: boolean;
  }
  const treeShadowSources: TreeShadowSource[] = [];
  const treeMulchRings: Array<{ xM: number; zM: number; rM: number }> = [];

  // 6. Shade trees
  const treeGroups: THREE.Group[] = [];
  const speciesLabelsGroup = new THREE.Group();
  speciesLabelsGroup.name = 'species-badges';
  root.add(speciesLabelsGroup);

  shadeTrees.forEach((st) => {
    const p0 = st.positions?.[0];
    if (!p0) return;
    const spCm = Math.max(200, Number(st.width) || 500);
    const hCm = Math.max(250, resolveStructureHeightCm(st));
    const stGroup = buildRealisticTree(
      {
        id: st.id,
        species: st.name || 'Arbre',
        xCm: p0.x,
        yCm: p0.y,
        heightCm: hCm,
        spacingCm: spCm,
        isShadeTree: true,
      },
      centerXCm,
      centerZCm,
      textures,
      1.0,
      contactAoMatBase,
      isSoftwareGl,
      season
    );
    root.add(stGroup);
    treeGroups.push(stGroup);
    registerTreePickable(`shade:${st.id}`, true, st.name || 'Arbre d’ombrage', p0.x, p0.y, hCm, spCm, 1.0);

    const anchor = treeAnchors.get(`shade:${st.id}`);
    if (anchor) {
      treeShadowSources.push({
        anchorX: anchor.xM,
        anchorZ: anchor.zM,
        heightM: anchor.heightM,
        spreadM: anchor.spreadM,
        isVine: false,
      });
      treeMulchRings.push({
        xM: anchor.xM,
        zM: anchor.zM,
        rM: Math.max(0.75, Math.min(1.85, anchor.radiusM * 0.56)),
      });
    }
  });

  // 7. Orchard fruit trees & shrubs
  trees.forEach(({ tree, heightCm, spacingCm, catalogColor }) => {
    if (tree.positionX === undefined || tree.positionY === undefined) return;
    const badgeColor = catalogColor || '#10b981';
    const treeGroup = buildRealisticTree(
      {
        id: tree.id,
        species: tree.species || 'Arbre fruitier',
        xCm: tree.positionX,
        yCm: tree.positionY,
        heightCm,
        spacingCm,
        catalogColor: badgeColor,
        isPlanned: tree.status === 'planned',
        rotation: tree.rotation,
      },
      centerXCm,
      centerZCm,
      textures,
      growthFactor,
      contactAoMatBase,
      isSoftwareGl,
      season
    );
    root.add(treeGroup);
    treeGroups.push(treeGroup);
    registerTreePickable(
      tree.id,
      false,
      `${tree.species || 'Arbre'}${tree.variety ? ` · ${tree.variety}` : ''}`,
      tree.positionX,
      tree.positionY,
      heightCm,
      spacingCm,
      growthFactor
    );

    const anchor = treeAnchors.get(tree.id);
    if (anchor) {
      const sprite = createSpeciesBadgeSprite(tree.species || 'Arbre', badgeColor);
      const baseY = anchor.heightM + 0.58;
      sprite.position.set(anchor.xM, baseY, anchor.zM);
      sprite.userData = {
        ...sprite.userData,
        treeId: tree.id,
        speciesKey: normalizeSpeciesKey(tree.species || ''),
        speciesLabel: (tree.species || 'Arbre').trim(),
        varietyLabel: (tree.variety || '').trim(),
        badgeColor,
        baseX: anchor.xM,
        baseY,
        baseZ: anchor.zM,
        crownY: anchor.heightM + 0.14,
        smoothLiftPx: 0,
      };
      speciesLabelsGroup.add(sprite);

      const isVine = isVineSpecies(tree.species);
      treeShadowSources.push({
        anchorX: anchor.xM,
        anchorZ: anchor.zM,
        heightM: anchor.heightM,
        spreadM: anchor.spreadM,
        isVine,
      });
      if (tree.status !== 'planned') {
        treeMulchRings.push({
          xM: anchor.xM,
          zM: anchor.zM,
          rM: isVine ? 0.46 : Math.max(0.42, Math.min(1.35, anchor.radiusM * 0.58)),
        });
      }
    }
  });

  if (treeMulchRings.length > 0) {
    const mulchGeom = new THREE.PlaneGeometry(1, 1);
    mulchGeom.rotateX(-Math.PI / 2);
    const mulchMat = new THREE.MeshBasicMaterial({
      map: textures.mulchRingMap,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mulchInst = new THREE.InstancedMesh(mulchGeom, mulchMat, treeMulchRings.length);
    treeMulchRings.forEach((mr, idx) => {
      bgE.set(0, (idx * 1.37) % (Math.PI * 2), 0);
      bgQ.setFromEuler(bgE);
      bgP.set(mr.xM, 0.017, mr.zM);
      bgS.set(mr.rM * 2, 1, mr.rM * 2);
      bgM.compose(bgP, bgQ, bgS);
      mulchInst.setMatrixAt(idx, bgM);
    });
    mulchInst.instanceMatrix.needsUpdate = true;
    mulchInst.computeBoundingSphere();
    root.add(mulchInst);
  }

  const baseTreeShadowOpacity =
    season === 'winter' ? 0.52 : season === 'spring' || season === 'autumn' ? 0.84 : 1.0;
  const baseStructShadowOpacity =
    season === 'winter' ? 0.13 : season === 'autumn' ? 0.16 : 0.18;

  let treeShadowInst: THREE.InstancedMesh | null = null;
  let treeShadowMat: THREE.MeshBasicMaterial | null = null;
  if (treeShadowSources.length > 0) {
    const shadowGeom = new THREE.PlaneGeometry(1, 1);
    shadowGeom.rotateX(-Math.PI / 2);
    treeShadowMat = new THREE.MeshBasicMaterial({
      map: textures.sunShadowMap,
      transparent: true,
      opacity: baseTreeShadowOpacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    treeShadowInst = new THREE.InstancedMesh(shadowGeom, treeShadowMat, treeShadowSources.length);
    root.add(treeShadowInst);
  }

  const updateSunShadows = (sunRig: OrchardSunRig, activeTime: OrchardTimeOfDay) => {
    const reachMul = sunRig.shadowLengthFactor;

    // 1. Update projected convex-hull cast shadows for buildings, greenhouses, walls & hedges
    if (structShadowMesh) {
      const quads: THREE.BufferGeometry[] = [];
      for (let i = 0; i < structShadowSources.length; i++) {
        const src = structShadowSources[i];
        const reach = Math.min(11.0, Math.max(0.45, src.heightM * src.reachFactor * reachMul));
        const geom = buildProjectedRectShadowGeometry(
          src.cxM,
          src.czM,
          src.wM,
          src.dM,
          src.yawRad,
          sunRig.shadowDirX * reach,
          sunRig.shadowDirZ * reach,
          0.014
        );
        if (geom) quads.push(geom);
      }
      const nextGeom = safeMergeGeometries(quads);
      const oldGeom = structShadowMesh.geometry;
      structShadowMesh.geometry = nextGeom || new THREE.BufferGeometry();
      oldGeom.dispose();
      structShadowMat.color.setHex(
        activeTime === 'evening' ? 0x181c2e : activeTime === 'morning' ? 0x102028 : 0x0e1d14
      );
      structShadowMat.opacity = baseStructShadowOpacity * sunRig.shadowOpacityMul;
    }

    // 2. Update batched instanced directional shadows under all trees & shade trees
    if (treeShadowInst && treeShadowMat) {
      treeShadowMat.opacity = baseTreeShadowOpacity * sunRig.shadowOpacityMul;
      bgE.set(0, sunRig.shadowYaw, 0);
      bgQ.setFromEuler(bgE);
      for (let idx = 0; idx < treeShadowSources.length; idx++) {
        const src = treeShadowSources[idx];
        const heightFactor = src.isVine ? 0.55 : 1.0;
        const reach = Math.min(9.5, src.heightM * reachMul * heightFactor);
        const offset = reach * 0.44;
        bgP.set(
          src.anchorX + sunRig.shadowDirX * offset,
          0.015,
          src.anchorZ + sunRig.shadowDirZ * offset
        );
        const width = src.spreadM * (src.isVine ? 0.92 : 1.1);
        const length = Math.max(width * 0.9, src.spreadM * (src.isVine ? 0.65 : 0.95) + reach * 0.72);
        bgS.set(width, 1, length);
        bgM.compose(bgP, bgQ, bgS);
        treeShadowInst.setMatrixAt(idx, bgM);
      }
      treeShadowInst.instanceMatrix.needsUpdate = true;
      treeShadowInst.computeBoundingSphere();
    }

    // 3. Update batched soft directional shadows beneath distant woodland groves
    if (bgShadowInst && bgShadowMat) {
      bgShadowMat.opacity = (season === 'winter' ? 0.34 : 0.56) * sunRig.shadowOpacityMul;
      bgE.set(0, sunRig.shadowYaw, 0);
      bgQ.setFromEuler(bgE);
      for (let idx = 0; idx < bgShadowSources.length; idx++) {
        const src = bgShadowSources[idx];
        const reach = Math.min(12.5, src.h * reachMul * 0.9);
        const offset = reach * 0.45;
        bgP.set(
          src.x + sunRig.shadowDirX * offset,
          -0.011,
          src.z + sunRig.shadowDirZ * offset
        );
        const width = src.spread * 1.15;
        const length = Math.max(width * 0.92, src.spread + reach * 0.72);
        bgS.set(width, 1, length);
        bgM.compose(bgP, bgQ, bgS);
        bgShadowInst.setMatrixAt(idx, bgM);
      }
      bgShadowInst.instanceMatrix.needsUpdate = true;
      bgShadowInst.computeBoundingSphere();
    }
  };

  // Apply initial shadows immediately for the requested season & time of day
  updateSunShadows(initialSunRig, timeOfDay);

  return {
    root,
    centerXCm,
    centerZCm,
    spanM,
    halfWidthM: widthM / 2,
    halfDepthM: depthM / 2,
    pickableProxies,
    treeAnchors,
    treeGroups,
    speciesLabelsGroup,
    updateSunShadows,
  };
}
