import * as THREE from 'three';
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

export interface Orchard3DBuildOptions {
  terrain: TerrainGeometry;
  trees: Orchard3DTreeData[];
  shadeTrees: Structure[];
  structures: Structure[];
  borderHedges: BorderHedgeSegment[];
  textures: OrchardTextureSet;
  growthMode: 'adult' | 'young';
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
      return { map: textures.foliageDenseMap, bumpMap: textures.foliageDenseBump };
    case 'silver':
      return { map: textures.foliageSilverMap, bumpMap: textures.foliageSilverBump };
    case 'needle':
      return { map: textures.foliageNeedleMap, bumpMap: textures.foliageNeedleBump };
    default:
      return { map: textures.foliageMap, bumpMap: textures.foliageBump };
  }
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
  isSoftwareGl: boolean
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
    bumpScale: spec.barkKind === 'rough' ? 0.05 : 0.02,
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
    new THREE.PlaneGeometry(baseSpread * 1.15, baseSpread * 1.15),
    contactAoMatBase
  );
  aoDisc.rotation.x = -Math.PI / 2;
  aoDisc.position.y = 0.02;
  group.add(aoDisc);

  // Catalog color ground marker ring (Option A) for instant visual identification
  if (!item.isShadeTree) {
    const markerR = Math.max(0.42, Math.min(1.65, radius * 0.72));
    const markerCol = new THREE.Color(catalogColor);
    const ringMat = new THREE.MeshBasicMaterial({
      color: markerCol.clone(),
      transparent: true,
      opacity: isPlanned ? 0.65 : 0.92,
    });
    ringMat.userData.baseColor = markerCol.clone();
    ringMat.userData.isCatalogMarker = true;
    const markerRing = new THREE.Mesh(
      new THREE.TorusGeometry(markerR, Math.max(0.042, markerR * 0.068), 8, 36),
      ringMat
    );
    markerRing.rotation.x = Math.PI / 2;
    markerRing.position.y = 0.046;
    group.add(markerRing);

    const discMat = new THREE.MeshBasicMaterial({
      color: markerCol.clone(),
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    discMat.userData.baseColor = markerCol.clone();
    discMat.userData.isCatalogMarker = true;
    const markerDisc = new THREE.Mesh(new THREE.CircleGeometry(markerR, 28), discMat);
    markerDisc.rotation.x = -Math.PI / 2;
    markerDisc.position.y = 0.036;
    group.add(markerDisc);
  }

  // Track placed foliage lobes so fruits always anchor snugly inside/on real foliage
  const placedLobes: CrownLobe[] = [];

  const addFoliageCluster = (
    cx: number,
    cy: number,
    cz: number,
    r: number,
    sx: number,
    sy: number,
    sz: number,
    colHex: number,
    idx: number
  ) => {
    const geom = createOrganicFoliageGeometry(r, seed + idx * 31, lobeDetail);
    const tint = new THREE.Color(colHex);
    tint.offsetHSL((rand() - 0.5) * 0.025, (rand() - 0.5) * 0.055, (rand() - 0.5) * 0.05);
    const mat = new THREE.MeshStandardMaterial({
      map: foliageMaps.map,
      bumpMap: foliageMaps.bumpMap,
      bumpScale: spec.foliageKind === 'needle' ? 0.055 : 0.04,
      color: tint,
      roughness: spec.foliageKind === 'dense' ? 0.78 : 0.87,
      metalness: 0.0,
      transparent: isPlanned,
      opacity: isPlanned ? 0.62 : 1,
    });
    mat.userData.baseColor = tint.clone();
    mat.userData.isTreeTintable = true;
    const m = new THREE.Mesh(geom, mat);
    m.position.set(cx, cy, cz);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rand() * 0.35, rand() * Math.PI * 2, rand() * 0.35);
    group.add(m);
    placedLobes.push({ cx, cy, cz, r, sx, sy, sz });
  };

  const attachAnchoredFruits = (count: number, colorHex: number, fruitR: number, squashY = 1.0) => {
    if (placedLobes.length === 0 || isPlanned) return;
    const fruitMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.36,
      metalness: 0.0,
    });
    fruitMat.userData.baseColor = new THREE.Color(colorHex);
    fruitMat.userData.isTreeTintable = true;
    const fg = new THREE.SphereGeometry(fruitR, 7, 6);
    for (let i = 0; i < count; i++) {
      const lobe = placedLobes[i % placedLobes.length];
      const theta = rand() * Math.PI * 2;
      // Bias slightly to outer/lower sides of each lobe where real fruit hangs visibly
      const phi = (rand() - 0.25) * Math.PI * 0.45;
      const surfaceFactor = 0.86;
      const lx = Math.cos(theta) * Math.cos(phi) * lobe.r * lobe.sx * surfaceFactor;
      const ly = Math.sin(phi) * lobe.r * lobe.sy * surfaceFactor * 0.85;
      const lz = Math.sin(theta) * Math.cos(phi) * lobe.r * lobe.sz * surfaceFactor;
      const fm = new THREE.Mesh(fg, fruitMat);
      if (squashY !== 1.0) fm.scale.set(0.88, squashY, 0.88);
      fm.position.set(lobe.cx + lx, Math.max(0.28, lobe.cy + ly), lobe.cz + lz);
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
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.062, postH * 0.52, 7),
      barkMat
    );
    trunk.position.y = postH * 0.26;
    group.add(trunk);

    const clusterCount = 5;
    for (let i = 0; i < clusterCount; i++) {
      const t = i / (clusterCount - 1) - 0.5;
      addFoliageCluster(
        t * span * 0.74,
        postH * (0.66 + (rand() - 0.5) * 0.12),
        (rand() - 0.5) * 0.14,
        0.36 + rand() * 0.1,
        1.12,
        0.9,
        0.72,
        spec.foliageColors[i % spec.foliageColors.length],
        i + 1
      );
    }
    if (spec.fruitColor && spec.fruitCount) {
      attachAnchoredFruits(spec.fruitCount, spec.fruitColor, 0.072, 1.25);
    }
    if (typeof item.rotation === 'number' && Number.isFinite(item.rotation)) {
      group.rotation.y = -(item.rotation * Math.PI) / 180;
    } else {
      group.rotation.y = (rand() - 0.5) * 0.35;
    }
  } else if (spec.archetype === 'shrub') {
    const caneCount = 5;
    for (let i = 0; i < caneCount; i++) {
      const ang = (i / caneCount) * Math.PI * 2 + rand() * 0.5;
      const tilt = 0.28 + rand() * 0.25;
      const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, baseH * 0.55, 5), barkMat);
      cane.position.set(Math.cos(ang) * 0.12, baseH * 0.24, Math.sin(ang) * 0.12);
      cane.rotation.set(Math.sin(ang) * tilt, 0, -Math.cos(ang) * tilt);
      group.add(cane);
    }
    const puffCount = 5;
    for (let i = 0; i < puffCount; i++) {
      const ang = (i / puffCount) * Math.PI * 2 + rand() * 0.4;
      const dist = i === 0 ? 0 : radius * (0.34 + rand() * 0.14);
      const r = i === 0 ? radius * 0.6 : radius * (0.44 + rand() * 0.1);
      addFoliageCluster(
        Math.cos(ang) * dist,
        baseH * (i === 0 ? 0.6 : 0.45 + rand() * 0.1),
        Math.sin(ang) * dist,
        r,
        1.05,
        0.78,
        1.05,
        spec.foliageColors[i % spec.foliageColors.length],
        i + 1
      );
    }
    if (spec.fruitColor && spec.fruitCount) {
      attachAnchoredFruits(spec.fruitCount, spec.fruitColor, 0.042);
    }
  } else if (spec.archetype === 'conifer') {
    const trunkR = Math.max(0.09, baseSpread * 0.055);
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(trunkR * 0.45, trunkR * 1.15, baseH * 0.85, 8),
      barkMat
    );
    trunk.position.y = baseH * 0.425;
    group.add(trunk);
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const frac = i / (tiers - 1);
      const tr = radius * (1.0 - frac * 0.66);
      const th = baseH * (0.34 - frac * 0.07);
      const coneColor = new THREE.Color(spec.foliageColors[i % spec.foliageColors.length]);
      const coneMat = new THREE.MeshStandardMaterial({
        map: foliageMaps.map,
        bumpMap: foliageMaps.bumpMap,
        bumpScale: 0.045,
        color: coneColor,
        roughness: 0.9,
        metalness: 0.0,
        transparent: isPlanned,
        opacity: isPlanned ? 0.6 : 1,
      });
      coneMat.userData.baseColor = coneColor.clone();
      coneMat.userData.isTreeTintable = true;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tr, th, 11), coneMat);
      cone.position.y = baseH * (0.24 + frac * 0.62);
      cone.rotation.y = rand() * Math.PI;
      group.add(cone);
    }
  } else {
    const trunkRatio =
      spec.crownShape === 'wide' ? 0.36 : spec.crownShape === 'vase' ? 0.42 : 0.39;
    const trunkHeight = baseH * trunkRatio;
    const trunkTopR = Math.max(0.05, Math.min(0.28, radius * 0.085 + baseH * 0.015));
    const trunkBotR = trunkTopR * 1.48;

    const rootFlare = new THREE.Mesh(
      new THREE.CylinderGeometry(trunkBotR * 0.82, trunkBotR * 1.42, 0.28, 9),
      barkMat
    );
    rootFlare.position.y = 0.14;
    group.add(rootFlare);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(trunkTopR, trunkBotR * 0.96, trunkHeight, 10),
      barkMat
    );
    trunk.position.y = trunkHeight / 2;
    group.add(trunk);

    const limbCount = 3 + Math.floor(rand() * 3); // 3 to 5 varied natural limbs
    for (let i = 0; i < limbCount; i++) {
      const ang = (i / limbCount) * Math.PI * 2 + (rand() - 0.5) * 0.72;
      const limbLen = Math.max(0.42, radius * (0.48 + rand() * 0.2));
      const limb = new THREE.Mesh(
        new THREE.CylinderGeometry(trunkTopR * 0.36, trunkTopR * 0.64, limbLen, 7),
        barkMat
      );
      const tilt = (spec.crownShape === 'wide' ? 0.62 : 0.48) + rand() * 0.24;
      limb.position.set(
        Math.cos(ang) * limbLen * 0.26,
        trunkHeight + limbLen * 0.16,
        Math.sin(ang) * limbLen * 0.26
      );
      limb.rotation.set(Math.sin(ang) * tilt, 0, -Math.cos(ang) * tilt);
      group.add(limb);
    }

    const crownH = baseH - trunkHeight;
    const crownCenterY = trunkHeight + crownH * 0.42;
    const wideScale = spec.crownShape === 'wide' ? 1.18 : spec.crownShape === 'vase' ? 0.96 : 1.04;
    const tallScale = spec.crownShape === 'vase' ? 1.08 : spec.crownShape === 'wide' ? 0.8 : 0.9;
    const crownCount = spec.archetype === 'shade' ? 8 : 6;

    // Central upper lobe
    addFoliageCluster(
      0,
      crownCenterY + crownH * 0.18,
      0,
      radius * 0.65,
      wideScale,
      tallScale,
      wideScale,
      spec.foliageColors[0],
      0
    );
    // Surrounding organic sub-crowns tucked slightly lower to frame branches naturally
    for (let i = 0; i < crownCount - 1; i++) {
      const ang = (i / (crownCount - 1)) * Math.PI * 2 + rand() * 0.55;
      const dist = radius * (spec.crownShape === 'wide' ? 0.44 : 0.34 + rand() * 0.18);
      const cr = radius * (0.44 + rand() * 0.14);
      const cy = crownCenterY + (rand() - 0.48) * crownH * (spec.crownShape === 'vase' ? 0.36 : 0.32);
      addFoliageCluster(
        Math.cos(ang) * dist,
        Math.max(trunkHeight + cr * 0.12, cy),
        Math.sin(ang) * dist,
        cr,
        wideScale * (0.94 + rand() * 0.15),
        tallScale * (0.9 + rand() * 0.16),
        wideScale * (0.94 + rand() * 0.15),
        spec.foliageColors[(i + 1) % spec.foliageColors.length],
        i + 1
      );
    }

    if (spec.fruitColor && spec.fruitCount) {
      const baseFruitR = Math.max(0.042, Math.min(0.072, radius * 0.042)) * (spec.fruitScale || 1.0);
      attachAnchoredFruits(spec.fruitCount, spec.fruitColor, baseFruitR);
    }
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
  textures: OrchardTextureSet
): THREE.Group {
  const g = new THREE.Group();
  const baseColor = structure.color && structure.color !== 'transparent' ? structure.color : undefined;

  if (kind === 'hedge') {
    const rand = seededRand(hashString(structure.id));
    const thick = Math.max(0.65, thicknessM);
    const palette = [
      baseColor ? new THREE.Color(baseColor).lerp(new THREE.Color(0x3a6427), 0.58) : new THREE.Color(0x3d6629),
      new THREE.Color(0x4a7732),
      new THREE.Color(0x335723),
    ];
    const mats = palette.map(
      (col) =>
        new THREE.MeshStandardMaterial({
          map: textures.foliageDenseMap,
          bumpMap: textures.foliageDenseBump,
          bumpScale: 0.05,
          color: col,
          roughness: 0.88,
          metalness: 0.0,
        })
    );

    // Subtle recessed woody core prevents light gaps between shrubs without boxy slab edges
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.1, lengthM - 0.35), heightM * 0.68, thick * 0.52),
      mats[2]
    );
    core.position.y = heightM * 0.34;
    g.add(core);

    // Overlapping organic shrub mounds with varied height & slight sideways jitter
    const spacing = Math.max(0.85, Math.min(1.45, thick * 1.15));
    const count = Math.max(2, Math.ceil(lengthM / spacing) + 1);
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const px = -lengthM / 2 + t * lengthM;
      const hVar = heightM * (0.86 + rand() * 0.24);
      const r = thick * (0.64 + rand() * 0.16);
      const puff = new THREE.Mesh(
        createOrganicFoliageGeometry(r, hashString(structure.id) + i * 29, 1),
        mats[i % mats.length]
      );
      puff.position.set(px, hVar * 0.52, (rand() - 0.5) * thick * 0.22);
      puff.scale.set(1.12 + rand() * 0.2, (hVar * 0.52) / r, 0.92 + rand() * 0.18);
      puff.rotation.y = rand() * Math.PI;
      g.add(puff);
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
  isSoftwareGl: boolean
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
    const inner = buildLinearWallOrFence(structure, kind === 'wall' || kind === 'fence' || kind === 'hedge' ? kind : 'wall', len, thick, heightM, textures);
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
  const { terrain, trees, shadeTrees, structures, borderHedges, textures, growthMode, isSoftwareGl, backgroundImageUrl } = options;
  const root = new THREE.Group();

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

  // 1. Wide rolling countryside ground plane (extends far into horizon fog)
  const worldSize = Math.max(260, spanM * 10);
  const fieldTex = textures.countrysideMap.clone();
  fieldTex.needsUpdate = true;
  fieldTex.userData.ownedByObject = true;
  fieldTex.repeat.set(worldSize / 12, worldSize / 12);
  const fieldMat = new THREE.MeshStandardMaterial({
    map: fieldTex,
    roughness: 0.96,
    metalness: 0.0,
  });
  const worldGround = new THREE.Mesh(new THREE.PlaneGeometry(worldSize, worldSize), fieldMat);
  worldGround.rotation.x = -Math.PI / 2;
  worldGround.position.y = -0.02;
  root.add(worldGround);

  // 2. Layered rolling hills + scattered decorative distant treeline groves
  const hillColors = [0x638948, 0x567a3e, 0x6f9254];
  const hillMats = hillColors.map(
    (col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.96, metalness: 0.0 })
  );
  const hillRingRadius = Math.max(72, spanM * 2.15);
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const hR = 19 + (i % 3) * 8;
    const hH = 7 + ((i * 7) % 5) * 1.9;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(hR, 14, 8), hillMats[i % hillMats.length]);
    hill.position.set(
      Math.cos(ang) * (hillRingRadius + (i % 2) * 12),
      -hR * 0.62 + hH,
      Math.sin(ang) * (hillRingRadius + (i % 2) * 12)
    );
    hill.scale.set(2.0, 0.58, 1.3);
    root.add(hill);
  }

  // Decorative distant treeline silhouettes framing the countryside
  const bgRand = seededRand(8421);
  const bgTrunkMat = new THREE.MeshStandardMaterial({ color: 0x5e4938, roughness: 0.95 });
  const bgCrownMats = [
    new THREE.MeshStandardMaterial({ color: 0x456e30, roughness: 0.92 }),
    new THREE.MeshStandardMaterial({ color: 0x507c37, roughness: 0.92 }),
    new THREE.MeshStandardMaterial({ color: 0x3b6028, roughness: 0.92 }),
  ];
  const bgRingMin = Math.max(widthM, depthM) * 0.85 + 9;
  const bgCount = isSoftwareGl ? 10 : 18;
  for (let i = 0; i < bgCount; i++) {
    const ang = (i / bgCount) * Math.PI * 2 + (bgRand() - 0.5) * 0.25;
    const dist = bgRingMin + bgRand() * 26;
    const gx = Math.cos(ang) * dist;
    const gz = Math.sin(ang) * dist;
    // Keep clear of exact parcel footprint rectangle + buffer
    if (Math.abs(gx) < widthM * 0.58 + 5 && Math.abs(gz) < depthM * 0.58 + 5) continue;
    const th = 5.5 + bgRand() * 5.0;
    const tr = 2.1 + bgRand() * 1.9;
    const tg = new THREE.Group();
    tg.position.set(gx, 0, gz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, th * 0.45, 6), bgTrunkMat);
    trunk.position.y = th * 0.22;
    const crown = new THREE.Mesh(
      createOrganicFoliageGeometry(tr, 9000 + i * 41, 1),
      bgCrownMats[i % bgCrownMats.length]
    );
    crown.position.y = th * 0.62;
    crown.scale.set(1.05, 0.92, 1.05);
    tg.add(trunk, crown);
    root.add(tg);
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
  // Normalize UVs in world meters for crisp repeating lawn
  const uvAttr = lawnGeom.attributes.uv;
  const posAttr = lawnGeom.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    uvAttr.setXY(i, posAttr.getX(i) / 4.5, posAttr.getY(i) / 4.5);
  }
  const lawnMat = new THREE.MeshStandardMaterial({
    map: textures.lawnMap,
    bumpMap: textures.lawnBump,
    bumpScale: 0.03,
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
    const borderGroup = buildLinearWallOrFence(fakeStruct, borderKind3D, segLenM, thickM, hM, textures);
    borderGroup.position.set((mx - centerXCm) / 100, 0, (mz - centerZCm) / 100);
    borderGroup.rotation.y = -Math.atan2(edge.dirY, edge.dirX);
    root.add(borderGroup);
  });

  // 5. Structures (walls, fences, sheds, greenhouses, paths, ponds, beds)
  structures.forEach((s) => {
    const group = buildStructure3D(s, centerXCm, centerZCm, textures, isSoftwareGl);
    if (group) root.add(group);
  });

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
      isSoftwareGl
    );
    root.add(stGroup);
    treeGroups.push(stGroup);
    registerTreePickable(`shade:${st.id}`, true, st.name || 'Arbre d’ombrage', p0.x, p0.y, hCm, spCm, 1.0);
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
      isSoftwareGl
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
      sprite.position.set(anchor.xM, anchor.heightM + 0.95, anchor.zM);
      sprite.userData = {
        treeId: tree.id,
        speciesKey: normalizeSpeciesKey(tree.species || ''),
      };
      speciesLabelsGroup.add(sprite);
    }
  });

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
