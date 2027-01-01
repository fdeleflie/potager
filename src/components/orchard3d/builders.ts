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
  if (type === 'vegetable_garden' || /(zone potag|potager|potagere)/.test(label)) return { kind: 'vegetable_garden' };
  if (type === 'hedge' || /(haie|brise-vent|arbuste)/.test(label)) return { kind: 'hedge' };
  if (type === 'greenhouse' || /(serre|tunnel|verriere|chassis|maraich)/.test(label)) return { kind: 'greenhouse' };
  if (type === 'fence' || /(cloture|barriere|grillage|palissade|portail)/.test(label)) return { kind: 'fence' };
  if (type === 'wall' || /(mur|muret)/.test(label)) return { kind: 'wall' };
  if (type === 'building' || /(maison|cabanon|abri|hangar|garage|grange|atelier|poulailler|pergola)/.test(label)) {
    return { kind: 'building' };
  }
  if (/(carre|bac|compost|butte|planche|jardiniere)/.test(label)) return { kind: 'bed' };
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
  wM: number,
  dM: number,
  hM: number,
  isTunnel: boolean,
  textures: OrchardTextureSet,
  isSoftwareGl: boolean
): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcfd6dc,
    metalness: 0.82,
    roughness: 0.28,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6f4f8,
    transparent: true,
    opacity: isTunnel ? 0.42 : isSoftwareGl ? 0.34 : 0.45,
    roughness: isTunnel ? 0.28 : 0.08,
    metalness: 0.0,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const soilMat = new THREE.MeshStandardMaterial({
    map: textures.soilMap,
    bumpMap: textures.soilBump,
    bumpScale: 0.04,
    roughness: 0.95,
    metalness: 0.0,
  });

  // Interior cultivated soil strip
  const floor = new THREE.Mesh(new THREE.BoxGeometry(wM * 0.94, 0.05, dM * 0.92), soilMat);
  floor.position.y = 0.025;
  g.add(floor);

  if (isTunnel) {
    // True arched polyethylene tunnel along the longer axis
    const alongX = wM >= dM;
    const len = alongX ? wM : dM;
    const span = alongX ? dM : wM;
    const archR = span / 2;
    const archHScale = Math.max(0.6, Math.min(1.6, hM / Math.max(0.8, archR)));

    const shellGeom = new THREE.CylinderGeometry(archR, archR, len, 20, 1, true, 0, Math.PI);
    const shell = new THREE.Mesh(shellGeom, glassMat);
    shell.rotation.z = Math.PI / 2;
    shell.scale.set(archHScale, 1, 1);
    shell.position.y = 0;
    shell.renderOrder = 3;
    if (!alongX) shell.rotation.y = Math.PI / 2;
    g.add(shell);

    // End caps
    const endGeom = new THREE.CircleGeometry(archR, 20, 0, Math.PI);
    [-len / 2, len / 2].forEach((offset) => {
      const cap = new THREE.Mesh(endGeom, glassMat);
      cap.scale.set(1, archHScale, 1);
      if (alongX) {
        cap.rotation.y = Math.PI / 2;
        cap.position.x = offset;
      } else {
        cap.position.z = offset;
      }
      cap.renderOrder = 3;
      g.add(cap);
    });

    // Steel hoop ribs
    const ribCount = Math.max(3, Math.round(len / 1.8) + 1);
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
    return g;
  }

  // Classic rectangular glazed greenhouse with pitched roof & aluminium frame
  const wallH = hM * 0.68;
  const ridgeH = hM;
  const walls = new THREE.Mesh(new THREE.BoxGeometry(wM, wallH, dM), glassMat);
  walls.position.y = wallH / 2;
  walls.renderOrder = 3;
  g.add(walls);

  // Corner & ridge framing
  [
    [-wM / 2, -dM / 2],
    [wM / 2, -dM / 2],
    [-wM / 2, dM / 2],
    [wM / 2, dM / 2],
  ].forEach(([cx, cz]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, wallH, 0.06), metalMat);
    post.position.set(cx, wallH / 2, cz);
    g.add(post);
  });
  // Perimeter eave frame
  const eave = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.06, 0.06, dM + 0.06), metalMat);
  eave.position.y = wallH;
  eave.visible = false;
  g.add(eave);
  [-dM / 2, dM / 2].forEach((z) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.04, 0.06, 0.06), metalMat);
    beam.position.set(0, wallH, z);
    g.add(beam);
  });
  [-wM / 2, wM / 2].forEach((x) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, dM + 0.04), metalMat);
    beam.position.set(x, wallH, 0);
    g.add(beam);
  });

  // Gabled glass roof
  const alongX = wM >= dM;
  const span = alongX ? dM : wM;
  const len = alongX ? wM : dM;
  const roofRise = Math.max(0.25, ridgeH - wallH);
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, 0);
  shape.lineTo(span / 2, 0);
  shape.lineTo(0, roofRise);
  shape.closePath();
  const roofGeom = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
  roofGeom.translate(0, 0, -len / 2);
  const roof = new THREE.Mesh(roofGeom, glassMat);
  roof.position.y = wallH;
  roof.renderOrder = 3;
  if (alongX) roof.rotation.y = Math.PI / 2;
  g.add(roof);

  const ridgeBeam = new THREE.Mesh(
    new THREE.BoxGeometry(alongX ? len + 0.05 : 0.07, 0.07, alongX ? 0.07 : len + 0.05),
    metalMat
  );
  ridgeBeam.position.y = wallH + roofRise;
  g.add(ridgeBeam);

  return g;
}

function buildBuilding(
  structure: Structure,
  wM: number,
  dM: number,
  hM: number,
  textures: OrchardTextureSet
): THREE.Group {
  const g = new THREE.Group();
  const label = normText(`${structure.name || ''} ${structure.type || ''}`);
  const isWood = /(cabanon|abri|bois|chalet|poulailler|atelier|pergola)/.test(label);

  const wallMat = new THREE.MeshStandardMaterial({
    map: isWood ? textures.woodMap : textures.stoneMap,
    bumpMap: isWood ? textures.woodBump : textures.stoneBump,
    bumpScale: 0.035,
    color: structure.color && structure.color !== 'transparent'
      ? new THREE.Color(structure.color).lerp(new THREE.Color(isWood ? 0xc8a378 : 0xebe4d6), 0.6)
      : isWood ? 0xbd9568 : 0xe5ddd0,
    roughness: isWood ? 0.85 : 0.88,
    metalness: 0.0,
  });

  const roofTex = textures.roofTileMap.clone();
  roofTex.needsUpdate = true;
  roofTex.userData.ownedByObject = true;
  roofTex.repeat.set(Math.max(1, wM / 2.2), Math.max(1, dM / 2.2));
  const roofMat = new THREE.MeshStandardMaterial({
    map: roofTex,
    bumpMap: textures.roofTileBump,
    bumpScale: 0.045,
    color: 0xd98060,
    roughness: 0.72,
    metalness: 0.05,
  });

  const wallH = hM * 0.68;
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(wM + 0.14, 0.18, dM + 0.14),
    new THREE.MeshStandardMaterial({ color: 0x8b867e, roughness: 0.92, metalness: 0.0 })
  );
  plinth.position.y = 0.09;
  g.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(wM, wallH, dM), wallMat);
  body.position.y = wallH / 2 + 0.12;
  g.add(body);

  // Gabled terracotta roof with overhang
  const alongX = wM >= dM;
  const span = (alongX ? dM : wM) + 0.55;
  const len = (alongX ? wM : dM) + 0.55;
  const roofRise = Math.max(0.55, hM - wallH);
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2, 0);
  shape.lineTo(span / 2, 0);
  shape.lineTo(0, roofRise);
  shape.closePath();
  const roofGeom = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 });
  roofGeom.translate(0, 0, -len / 2);
  const roof = new THREE.Mesh(roofGeom, roofMat);
  roof.position.y = wallH + 0.12;
  if (alongX) roof.rotation.y = Math.PI / 2;
  g.add(roof);

  // Simple timber door & window accents on front face
  const doorH = Math.min(2.05, wallH * 0.82);
  const doorW = Math.min(0.95, (alongX ? wM : dM) * 0.32);
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.78, metalness: 0.0 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.08), doorMat);
  if (alongX) {
    door.position.set(0, doorH / 2 + 0.12, dM / 2 + 0.01);
  } else {
    door.rotation.y = Math.PI / 2;
    door.position.set(wM / 2 + 0.01, doorH / 2 + 0.12, 0);
  }
  g.add(door);

  // Glass window beside the door if large enough
  if ((alongX ? wM : dM) > 3.2 && wallH > 1.8) {
    const winFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.78, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.55, metalness: 0.0 })
    );
    const winGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.64, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x89b3cc, roughness: 0.12, metalness: 0.55 })
    );
    if (alongX) {
      winFrame.position.set(wM * 0.27, wallH * 0.58 + 0.12, dM / 2 + 0.01);
      winGlass.position.copy(winFrame.position);
    } else {
      winFrame.rotation.y = Math.PI / 2;
      winGlass.rotation.y = Math.PI / 2;
      winFrame.position.set(wM / 2 + 0.01, wallH * 0.58 + 0.12, dM * 0.27);
      winGlass.position.copy(winFrame.position);
    }
    g.add(winFrame, winGlass);
  }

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
  textures: OrchardTextureSet
): THREE.Group {
  const g = new THREE.Group();
  const rand = seededRand(hashString(structure.id));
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

  const soilMat = new THREE.MeshStandardMaterial({
    map: soilTex,
    bumpMap: textures.soilBump,
    bumpScale: 0.05,
    color: 0x6f4e33,
    roughness: 0.96,
    metalness: 0.0,
  });
  const moundMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e26,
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

  // Low timber border frame tracing every edge
  const borderH = 0.14;
  const borderThick = 0.09;
  for (let i = 0; i < polyXZ.length; i++) {
    const a = polyXZ[i];
    const b = polyXZ[(i + 1) % polyXZ.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.08) continue;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(segLen + borderThick, borderH, borderThick), timberMat);
    beam.position.set((a.x + b.x) / 2, borderH / 2 + 0.01, (a.z + b.z) / 2);
    beam.rotation.y = -Math.atan2(dz, dx);
    g.add(beam);
  }

  // Parallel raised crop beds & low leafy plants along the longer axis
  const alongX = spanX >= spanZ;
  const crossMin = alongX ? minZ : minX;
  const crossMax = alongX ? maxZ : maxX;
  const runMin = alongX ? minX : minZ;
  const runMax = alongX ? maxX : maxZ;
  const rowSpacing = Math.max(0.95, Math.min(1.25, (crossMax - crossMin) / Math.max(2, Math.round((crossMax - crossMin) / 1.1))));
  const inset = 0.42;

  const cropMats = [0x5d8f34, 0x4b7a2c, 0x73a13e, 0x3e6b2a].map(
    (col) =>
      new THREE.MeshStandardMaterial({
        map: textures.foliageDenseMap,
        bumpMap: textures.foliageDenseBump,
        bumpScale: 0.03,
        color: col,
        roughness: 0.88,
        metalness: 0.0,
      })
  );
  const accentMats = [0xd44f3c, 0xd97d31].map(
    (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.48, metalness: 0.0 })
  );
  const tuftGeom = new THREE.IcosahedronGeometry(0.18, 1);
  const moundGeom = new THREE.BoxGeometry(alongX ? 0.56 : 0.48, 0.1, alongX ? 0.48 : 0.56);
  const accentGeom = new THREE.SphereGeometry(0.05, 6, 5);

  const isInsideWithMargin = (x: number, z: number): boolean => {
    if (!hasPolygon) {
      return x > minX + 0.34 && x < maxX - 0.34 && z > minZ + 0.34 && z < maxZ - 0.34;
    }
    const r = 0.28;
    return (
      pointInPolygonXZ(x, z, polyXZ) &&
      pointInPolygonXZ(x + r, z, polyXZ) &&
      pointInPolygonXZ(x - r, z, polyXZ) &&
      pointInPolygonXZ(x, z + r, polyXZ) &&
      pointInPolygonXZ(x, z - r, polyXZ)
    );
  };

  let rowIdx = 0;
  for (let c = crossMin + inset + 0.25; c <= crossMax - inset - 0.15; c += rowSpacing) {
    const rowMat = cropMats[rowIdx % cropMats.length];
    const hasAccents = rowIdx % 3 === 1;
    let plantIdx = 0;
    for (let u = runMin + inset + 0.22; u <= runMax - inset - 0.12; u += 0.54) {
      const px = alongX ? u : c;
      const pz = alongX ? c : u;
      if (!isInsideWithMargin(px, pz)) continue;

      const mound = new THREE.Mesh(moundGeom, moundMat);
      mound.position.set(px, 0.095, pz);
      g.add(mound);

      const tuft = new THREE.Mesh(tuftGeom, rowMat);
      const sx = 0.95 + rand() * 0.36;
      const sy = 0.58 + rand() * 0.42;
      const sz = 0.95 + rand() * 0.36;
      tuft.scale.set(sx, sy, sz);
      tuft.position.set(px + (rand() - 0.5) * 0.06, 0.16 + 0.12 * sy, pz + (rand() - 0.5) * 0.06);
      tuft.rotation.y = rand() * Math.PI * 2;
      g.add(tuft);

      if (hasAccents && plantIdx % 2 === 0 && rand() > 0.32) {
        const acc = new THREE.Mesh(accentGeom, accentMats[(rowIdx + plantIdx) % accentMats.length]);
        acc.position.set(
          tuft.position.x + (rand() - 0.5) * 0.14,
          tuft.position.y + 0.05 + rand() * 0.08,
          tuft.position.z + (rand() - 0.5) * 0.14
        );
        g.add(acc);
      }
      plantIdx++;
    }
    rowIdx++;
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
    root.add(buildVegetableGarden3D(structure, wM, dM, textures));
    return root;
  }

  // Always render greenhouses as glazed arches/gabled roofs — never let long proportions
  // (like narrow tunnels) fall through to isLinearStructure or the stone polygon fallback.
  if (kind === 'greenhouse') {
    root.add(
      buildGreenhouse(wM, dM, heightM, Boolean(structure.isTunnelArch), textures, isSoftwareGl)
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

  // Flat ground elements
  if (kind === 'path') {
    const gravelTex = textures.gravelMap.clone();
    gravelTex.needsUpdate = true;
    gravelTex.userData.ownedByObject = true;
    gravelTex.repeat.set(Math.max(1, wM / 2), Math.max(1, dM / 2));
    const mat = new THREE.MeshStandardMaterial({
      map: gravelTex,
      bumpMap: textures.gravelBump,
      bumpScale: 0.03,
      color: structure.color && structure.color !== 'transparent'
        ? new THREE.Color(structure.color).lerp(new THREE.Color(0xd8cfc0), 0.72)
        : 0xd6cdb8,
      roughness: 0.95,
      metalness: 0.0,
    });
    const mesh = structure.isCircular
      ? new THREE.Mesh(new THREE.CylinderGeometry(wM / 2, wM / 2, 0.04, 28), mat)
      : new THREE.Mesh(new THREE.BoxGeometry(wM, 0.04, dM), mat);
    mesh.position.y = 0.025;
    root.add(mesh);
    return root;
  }

  if (kind === 'water') {
    const rimMat = new THREE.MeshStandardMaterial({ map: textures.stoneMap, color: 0xb5ae9e, roughness: 0.85 });
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x3a89ad,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    if (structure.isCircular) {
      const r = Math.max(wM, dM) / 2;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 8, 32), rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.06;
      const surface = new THREE.Mesh(new THREE.CircleGeometry(r, 32), waterMat);
      surface.rotation.x = -Math.PI / 2;
      surface.position.y = 0.055;
      root.add(rim, surface);
    } else {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(wM + 0.25, 0.09, dM + 0.25), rimMat);
      rim.position.y = 0.045;
      const surface = new THREE.Mesh(new THREE.PlaneGeometry(wM, dM), waterMat);
      surface.rotation.x = -Math.PI / 2;
      surface.position.y = 0.098;
      root.add(rim, surface);
    }
    return root;
  }

  if (kind === 'bed') {
    const woodMat = new THREE.MeshStandardMaterial({ map: textures.woodMap, bumpMap: textures.woodBump, bumpScale: 0.02, color: 0xaa8054, roughness: 0.86 });
    const soilMat = new THREE.MeshStandardMaterial({ map: textures.soilMap, bumpMap: textures.soilBump, bumpScale: 0.05, roughness: 0.96 });
    const bedH = Math.min(0.45, Math.max(0.22, heightM));
    const frame = new THREE.Mesh(new THREE.BoxGeometry(wM, bedH, dM), woodMat);
    frame.position.y = bedH / 2;
    const soil = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.1, wM - 0.14), Math.max(0.1, dM - 0.14)), soilMat);
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = bedH + 0.01;
    root.add(frame, soil);
    return root;
  }

  if (kind === 'building') {
    root.add(buildBuilding(structure, wM, dM, heightM, textures));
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

  // Compute true sun & shadow direction matching Orchard3DView's directional sunKey
  const normalizedNorthDeg = (((Number(northAngle) || 0) % 360) + 360) % 360;
  const northRad = (normalizedNorthDeg * Math.PI) / 180;
  const northDirX = Math.sin(northRad);
  const northDirZ = -Math.cos(northRad);
  const eastDirX = Math.cos(northRad);
  const eastDirZ = Math.sin(northRad);
  const southDirX = -northDirX;
  const southDirZ = -northDirZ;
  const sunHorizX = southDirX * 28 + eastDirX * 24;
  const sunHorizZ = southDirZ * 28 + eastDirZ * 24;
  const sunHorizLen = Math.hypot(sunHorizX, sunHorizZ) || 1;
  const shadowDirX = -sunHorizX / sunHorizLen;
  const shadowDirZ = -sunHorizZ / sunHorizLen;
  const shadowYaw = Math.atan2(shadowDirX, shadowDirZ);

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
  const hillRingRadius = Math.max(76, spanM * 2.1);
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + (i % 2) * 0.14;
    const hR = 22 + (i % 3) * 9;
    const hH = 5.5 + ((i * 7) % 5) * 1.8;
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(hR, 14, 8),
      i % 2 === 0 ? innerHillMat : outerHillMat
    );
    const distR = hillRingRadius + (i % 2 === 0 ? 0 : 28);
    hill.position.set(Math.cos(ang) * distR, -hR * 0.64 + hH, Math.sin(ang) * distR);
    hill.rotation.y = ang + Math.PI / 2;
    hill.scale.set(2.3, 0.52, 1.35);
    root.add(hill);
  }

  // Batched distant countryside treeline groves (multi-lobe natural trees in just 2 draw calls)
  const bgRand = seededRand(8421);
  const bgTrunkParts: THREE.BufferGeometry[] = [];
  const bgCrownParts: THREE.BufferGeometry[] = [];
  const bgRingMin = Math.max(widthM, depthM) * 0.85 + 10;
  const bgCount = isSoftwareGl ? 14 : 26;
  const bgQ = new THREE.Quaternion();
  const bgE = new THREE.Euler();
  const bgM = new THREE.Matrix4();
  const bgP = new THREE.Vector3();
  const bgS = new THREE.Vector3();

  for (let i = 0; i < bgCount; i++) {
    const ang = (i / bgCount) * Math.PI * 2 + (bgRand() - 0.5) * 0.28;
    const dist = bgRingMin + bgRand() * 34;
    const gx = Math.cos(ang) * dist;
    const gz = Math.sin(ang) * dist;
    if (Math.abs(gx) < widthM * 0.58 + 5.5 && Math.abs(gz) < depthM * 0.58 + 5.5) continue;

    const th = 5.2 + bgRand() * 5.2;
    const tr = 1.9 + bgRand() * 1.6;
    const trunkG = createTaperedBranchGeometry(
      [
        new THREE.Vector3(gx, 0, gz),
        new THREE.Vector3(gx + (bgRand() - 0.5) * 0.25, th * 0.35, gz + (bgRand() - 0.5) * 0.25),
        new THREE.Vector3(gx, th * 0.65, gz),
      ],
      0.26,
      0.11,
      4,
      5
    );
    bgTrunkParts.push(trunkG);

    const shade = 0.78 + bgRand() * 0.28;
    for (let c = 0; c < 3; c++) {
      const ca = (c / 3) * Math.PI * 2 + bgRand();
      const cd = c === 0 ? 0 : tr * 0.42;
      const cr = c === 0 ? tr : tr * 0.74;
      const cg = createOrganicFoliageGeometry(cr, 9000 + i * 41 + c * 13, 1);
      bgE.set(bgRand() * 0.3, bgRand() * Math.PI, 0);
      bgQ.setFromEuler(bgE);
      bgP.set(gx + Math.cos(ca) * cd, th * (c === 0 ? 0.68 : 0.56), gz + Math.sin(ca) * cd);
      bgS.set(1.08, 0.86, 1.08);
      bgM.compose(bgP, bgQ, bgS);
      cg.applyMatrix4(bgM);
      paintVertexShade(cg, th * 0.3, th * 1.05, 0.62 * shade, 1.05 * shade);
      bgCrownParts.push(cg);
    }
  }
  const mergedBgTrunks = safeMergeGeometries(bgTrunkParts);
  if (mergedBgTrunks) {
    root.add(
      new THREE.Mesh(
        mergedBgTrunks,
        new THREE.MeshStandardMaterial({ color: 0x5c4736, roughness: 0.95 })
      )
    );
  }
  const mergedBgCrowns = safeMergeGeometries(bgCrownParts);
  if (mergedBgCrowns) {
    root.add(
      new THREE.Mesh(
        mergedBgCrowns,
        new THREE.MeshStandardMaterial({
          map: textures.foliageMap,
          color: seasonBgCrown,
          roughness: 0.92,
          vertexColors: true,
        })
      )
    );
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

  // Collect precomputed directional cast shadows for buildings, greenhouses, walls & border hedges
  const castShadowQuads: THREE.BufferGeometry[] = [];
  const appendDirectionalRectShadow = (
    cxM: number,
    czM: number,
    wM: number,
    dM: number,
    heightM: number,
    yawRad: number,
    reachFactor = 0.52
  ) => {
    const shadowReach = Math.min(4.2, Math.max(0.45, heightM * reachFactor));
    const q = new THREE.PlaneGeometry(wM, dM);
    q.rotateX(-Math.PI / 2);
    q.rotateY(yawRad);
    q.translate(
      cxM + shadowDirX * shadowReach * 0.55,
      0.014,
      czM + shadowDirZ * shadowReach * 0.55
    );
    castShadowQuads.push(q);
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
      Math.max(0.45, thickM * 1.15),
      hM,
      bRotY,
      segKind === 'trellis' ? 0.3 : 0.5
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
        kind === 'greenhouse' ? 0.34 : kind === 'fence' ? 0.28 : 0.5
      );
    }
  });

  const mergedStructShadows = safeMergeGeometries(castShadowQuads);
  if (mergedStructShadows) {
    const structShadowMat = new THREE.MeshBasicMaterial({
      color: 0x0e1d14,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    root.add(new THREE.Mesh(mergedStructShadows, structShadowMat));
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
    });
  };

  // Batched directional sun-shadows & mulch rings across all trees (only 2 total draw calls)
  const treeSunShadows: Array<{ xM: number; zM: number; wM: number; lM: number }> = [];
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
      treeSunShadows.push({
        xM: anchor.xM + shadowDirX * anchor.heightM * 0.34,
        zM: anchor.zM + shadowDirZ * anchor.heightM * 0.34,
        wM: anchor.spreadM * 1.15,
        lM: anchor.spreadM * 1.05 + anchor.heightM * 0.42,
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
      treeSunShadows.push({
        xM: anchor.xM + shadowDirX * anchor.heightM * (isVine ? 0.22 : 0.34),
        zM: anchor.zM + shadowDirZ * anchor.heightM * (isVine ? 0.22 : 0.34),
        wM: anchor.spreadM * (isVine ? 0.9 : 1.12),
        lM: anchor.spreadM * (isVine ? 0.65 : 1.0) + anchor.heightM * 0.4,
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

  if (treeSunShadows.length > 0) {
    const shadowGeom = new THREE.PlaneGeometry(1, 1);
    shadowGeom.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.sunShadowMap,
      transparent: true,
      opacity: season === 'winter' ? 0.52 : season === 'spring' || season === 'autumn' ? 0.84 : 1.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const shadowInst = new THREE.InstancedMesh(shadowGeom, shadowMat, treeSunShadows.length);
    bgE.set(0, shadowYaw, 0);
    bgQ.setFromEuler(bgE);
    treeSunShadows.forEach((sh, idx) => {
      bgP.set(sh.xM, 0.015, sh.zM);
      bgS.set(sh.wM, 1, sh.lM);
      bgM.compose(bgP, bgQ, bgS);
      shadowInst.setMatrixAt(idx, bgM);
    });
    shadowInst.instanceMatrix.needsUpdate = true;
    shadowInst.computeBoundingSphere();
    root.add(shadowInst);
  }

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
  };
}
