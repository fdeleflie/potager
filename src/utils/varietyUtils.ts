import { normalizeCategoryKey } from './categories';
import { toDateKey } from './notes';
import { fb } from '../hooks/useFirebaseData';

/**
 * Canonical dictionary mapping common fruit names and tree names to a single canonical species key.
 * Handles plurals and common French tree vs fruit names (e.g. Pomme <-> Pommier).
 */
export const SPECIES_CANONICAL_MAP: Record<string, string> = {
  pomme: 'pommier',
  pommes: 'pommier',
  pommier: 'pommier',
  pommiers: 'pommier',
  poire: 'poirier',
  poires: 'poirier',
  poirier: 'poirier',
  poiriers: 'poirier',
  peche: 'pecher',
  peches: 'pecher',
  pecher: 'pecher',
  pechers: 'pecher',
  nectarine: 'nectarinier',
  nectarines: 'nectarinier',
  nectarinier: 'nectarinier',
  nectariniers: 'nectarinier',
  brugnon: 'brugnonier',
  brugnons: 'brugnonier',
  brugnonier: 'brugnonier',
  brugnoniers: 'brugnonier',
  cerise: 'cerisier',
  cerises: 'cerisier',
  cerisier: 'cerisier',
  cerisiers: 'cerisier',
  prune: 'prunier',
  prunes: 'prunier',
  prunier: 'prunier',
  pruniers: 'prunier',
  quetsche: 'quetschier',
  quetsches: 'quetschier',
  quetschier: 'quetschier',
  quetschiers: 'quetschier',
  mirabelle: 'mirabellier',
  mirabelles: 'mirabellier',
  mirabellier: 'mirabellier',
  mirabelliers: 'mirabellier',
  abricot: 'abricotier',
  abricots: 'abricotier',
  abricotier: 'abricotier',
  abricotiers: 'abricotier',
  figue: 'figuier',
  figues: 'figuier',
  figuier: 'figuier',
  figuiers: 'figuier',
  raisin: 'vigne',
  raisins: 'vigne',
  vigne: 'vigne',
  vignes: 'vigne',
  framboise: 'framboisier',
  framboises: 'framboisier',
  framboisier: 'framboisier',
  framboisiers: 'framboisier',
  groseille: 'groseillier',
  groseilles: 'groseillier',
  groseillier: 'groseillier',
  groseilliers: 'groseillier',
  cassis: 'cassissier',
  cassissier: 'cassissier',
  cassissiers: 'cassissier',
  myrtille: 'myrtillier',
  myrtilles: 'myrtillier',
  myrtillier: 'myrtillier',
  myrtilliers: 'myrtillier',
  mure: 'murier',
  mures: 'murier',
  murier: 'murier',
  muriers: 'murier',
  noix: 'noyer',
  noyer: 'noyer',
  noyers: 'noyer',
  noisette: 'noisetier',
  noisettes: 'noisetier',
  noisetier: 'noisetier',
  noisetiers: 'noisetier',
  chataigne: 'chataignier',
  chataignes: 'chataignier',
  chataignier: 'chataignier',
  chataigniers: 'chataignier',
  marron: 'chataignier',
  marrons: 'chataignier',
  marronnier: 'chataignier',
  amande: 'amandier',
  amandes: 'amandier',
  amandier: 'amandier',
  amandiers: 'amandier',
  coing: 'cognassier',
  coings: 'cognassier',
  cognassier: 'cognassier',
  cognassiers: 'cognassier',
  olive: 'olivier',
  olives: 'olivier',
  olivier: 'olivier',
  oliviers: 'olivier',
  kaki: 'plaqueminier',
  kakis: 'plaqueminier',
  plaqueminier: 'plaqueminier',
  plaqueminiers: 'plaqueminier',
  kiwi: 'kiwi',
  kiwis: 'kiwi',
  actinidia: 'kiwi',
  nefle: 'neflier',
  nefles: 'neflier',
  neflier: 'neflier',
  nefliers: 'neflier',
  sureau: 'sureau',
  sureaux: 'sureau',
};

export function normalizeSpeciesName(species?: string | null): string {
  if (!species) return '';
  const key = normalizeCategoryKey(species);
  if (SPECIES_CANONICAL_MAP[key]) {
    return SPECIES_CANONICAL_MAP[key];
  }
  if (key.endsWith('s') && SPECIES_CANONICAL_MAP[key.slice(0, -1)]) {
    return SPECIES_CANONICAL_MAP[key.slice(0, -1)];
  }
  return key;
}

export const GENERIC_VARIETY_WORDS = new Set([
  'rouge', 'jaune', 'vert', 'verte', 'blanc', 'blanche', 'noir', 'noire', 'bleu', 'bleue',
  'rose', 'dore', 'doree', 'pourpre', 'orange', 'brun', 'brune', 'violet', 'violette',
  'nain', 'naine', 'geant', 'geante', 'precoce', 'tardif', 'tardive',
  'standard', 'variete', 'type', 'gros', 'grosse', 'petit', 'petite',
  'double', 'simple', 'doux', 'douce', 'sauvage', 'commun', 'commune'
]);

export function extractVarietyTokens(str?: string | null): string[] {
  if (!str) return [];
  const normalized = str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’\-_\./\(\)\[\]]/g, ' ')
    .replace(/\b(de|du|des|le|la|les|d|l)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();

  return normalized
    .split(/\s+/)
    .map(t => t.trim())
    .filter(t => t.length > 0);
}

export function normalizeVarietyKey(variety?: string | null): string {
  if (!variety) return '';
  let str = variety
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  str = str.replace(/['’\-_\./\(\)\[\]]/g, ' ');
  str = str.replace(/\b(de|du|des|le|la|les|d|l)\b/g, ' ');
  str = str.replace(/[^a-z0-9]/g, '');
  str = str.replace(/([bcdfghjklmnpqrstvwxz])\1+/g, '$1');
  str = str.replace(/(e|es|s)$/, '');

  return str;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const v0: number[] = new Array(b.length + 1);
  const v1: number[] = new Array(b.length + 1);

  for (let i = 0; i <= b.length; i++) {
    v0[i] = i;
  }

  for (let i = 0; i < a.length; i++) {
    v1[0] = i + 1;
    for (let j = 0; j < b.length; j++) {
      const cost = a[i] === b[j] ? 0 : 1;
      v1[j + 1] = Math.min(v1[j] + 1, v0[j + 1] + 1, v0[j] + cost);
    }
    for (let j = 0; j <= b.length; j++) {
      v0[j] = v1[j];
    }
  }

  return v1[b.length];
}

export function doTokensMatch(tokenA: string, tokenB: string): boolean {
  if (tokenA === tokenB) return true;
  const nA = normalizeVarietyKey(tokenA);
  const nB = normalizeVarietyKey(tokenB);
  if (nA && nB && nA === nB) return true;

  const maxLen = Math.max(nA.length, nB.length);
  const maxDist = maxLen >= 7 ? 2 : (maxLen >= 4 ? 1 : 0);
  if (maxDist > 0 && Math.abs(nA.length - nB.length) <= maxDist) {
    if (levenshteinDistance(nA, nB) <= maxDist) return true;
  }
  return false;
}

export function areTokensSubsets(tokA: string[], tokB: string[]): boolean {
  const [shorter, longer] = tokA.length <= tokB.length ? [tokA, tokB] : [tokB, tokA];
  if (shorter.length === 0) return false;

  let hasDistinctiveMatch = false;
  for (const sTok of shorter) {
    const matched = longer.some(lTok => doTokensMatch(sTok, lTok));
    if (!matched) return false;
    if (!GENERIC_VARIETY_WORDS.has(sTok) && sTok.length >= 3) {
      hasDistinctiveMatch = true;
    }
  }
  return hasDistinctiveMatch;
}

export function areVarietiesEquivalent(varA?: string | null, varB?: string | null): boolean {
  if (!varA && !varB) return true;
  if (!varA || !varB) return false;

  const rawA = varA.trim();
  const rawB = varB.trim();

  if (rawA.toLowerCase() === rawB.toLowerCase()) return true;

  const catA = normalizeCategoryKey(rawA);
  const catB = normalizeCategoryKey(rawB);
  if (catA === catB) return true;

  const normA = normalizeVarietyKey(rawA);
  const normB = normalizeVarietyKey(rawB);
  if (normA && normB && normA === normB) return true;

  if (normA.length >= 5 && normB.length >= 5 && Math.abs(normA.length - normB.length) <= 2) {
    if (levenshteinDistance(normA, normB) <= 2) {
      return true;
    }
  }

  const strippedA = catA.replace(/[^a-z0-9]/g, '');
  const strippedB = catB.replace(/[^a-z0-9]/g, '');
  if (strippedA.length >= 5 && strippedB.length >= 5 && Math.abs(strippedA.length - strippedB.length) <= 2) {
    if (levenshteinDistance(strippedA, strippedB) <= 2) {
      return true;
    }
  }

  const tokensA = extractVarietyTokens(rawA);
  const tokensB = extractVarietyTokens(rawB);
  if (areTokensSubsets(tokensA, tokensB)) {
    return true;
  }

  return false;
}

export function isTechnicalId(str?: string | null): boolean {
  if (!str) return true;
  const s = str.trim();
  if (!s) return true;

  if (/^\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$/i.test(s)) return true;
  if (/^[cdev]-[0-9a-f]{8}-[0-9a-f]{4}-/i.test(s)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(s)) return true;
  if (/^[0-9a-f-]{14,}$/i.test(s) && (s.match(/-/g) || []).length >= 2) return true;

  return false;
}

export function isFruitCategory(category?: string | null): boolean {
  if (!category) return false;
  const cat = normalizeCategoryKey(category);
  if (cat.includes('legume')) return false;

  return (
    cat.includes('arbre') ||
    cat.includes('arbuste') ||
    cat.includes('verger') ||
    cat.includes('fruit_rouge') ||
    cat.includes('fruits_rouges') ||
    cat.includes('petits_fruits') ||
    cat.includes('agrume') ||
    cat.includes('liane') ||
    cat.includes('baie') ||
    cat === 'fruit' ||
    cat === 'fruits'
  );
}

export function isFruitSpecies(speciesName?: string | null, category?: string | null): boolean {
  if (!speciesName || isTechnicalId(speciesName)) return false;
  const norm = normalizeSpeciesName(speciesName);
  if (Boolean(SPECIES_CANONICAL_MAP[norm])) return true;
  if (category && isFruitCategory(category)) return true;
  return false;
}

export function cleanDisplayName(name?: string | null, fallback = ''): string {
  if (!name || isTechnicalId(name)) return fallback;
  return name.trim();
}

export function normalizeVarietyName(str: string, aggressive = false): string {
  if (!str) return '';

  let norm = str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  norm = norm.replace(/['’`\-_./\\,;:()\[\]{}*+?^$|#]/g, ' ');
  norm = norm.replace(/[^a-z0-9\s]/g, ' ');

  const words = norm.split(/\s+/).filter(w => w.length > 0);

  if (aggressive) {
    const stopWords = new Set(['d', 'de', 'du', 'des', 'le', 'la', 'les', 'l', 'un', 'une', 'arbre', 'variete', 'fruitier']);
    const filtered = words.filter(w => !stopWords.has(w)).map(w => {
      if (w.length > 4 && (w.endsWith('s') || w.endsWith('x'))) {
        return w.slice(0, -1);
      }
      return w;
    });
    return filtered.sort().join(' ');
  }

  return words.join(' ');
}

export function stringSimilarityRatio(s1: string, s2: string): number {
  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 1.0;
  const dist = levenshteinDistance(s1, s2);
  return Math.max(0, (maxLen - dist) / maxLen);
}

export function tokenJaccardSimilarity(s1: string, s2: string): number {
  const words1 = new Set(s1.split(/\s+/).filter(w => w.length > 0));
  const words2 = new Set(s2.split(/\s+/).filter(w => w.length > 0));
  if (words1.size === 0 && words2.size === 0) return 1.0;
  if (words1.size === 0 || words2.size === 0) return 0.0;

  let intersection = 0;
  words1.forEach(w => {
    if (words2.has(w)) intersection++;
  });

  const union = new Set([...words1, ...words2]).size;
  return intersection / union;
}

export function computeVarietySimilarity(nameA: string, nameB: string): number {
  if (!nameA || !nameB) return 0;
  const rawA = nameA.trim().toLowerCase();
  const rawB = nameB.trim().toLowerCase();
  if (rawA === rawB) return 100;

  const normA = normalizeVarietyName(nameA, false);
  const normB = normalizeVarietyName(nameB, false);
  if (normA === normB) return 99;

  const aggA = normalizeVarietyName(nameA, true);
  const aggB = normalizeVarietyName(nameB, true);
  if (aggA === aggB && aggA.length > 0) return 95;

  const levScore = stringSimilarityRatio(normA, normB);
  const tokScore = tokenJaccardSimilarity(normA, normB);

  let substringBonus = 0;
  if (normA.includes(normB) || normB.includes(normA)) {
    const minLen = Math.min(normA.length, normB.length);
    const maxLen = Math.max(normA.length, normB.length);
    if (minLen >= 4 && minLen / maxLen > 0.6) {
      substringBonus = 0.15;
    }
  }

  const combined = Math.min(1.0, (levScore * 0.6) + (tokScore * 0.4) + substringBonus);
  return Math.round(combined * 100);
}

export interface VarietyVariantItem {
  id: string;
  name: string;
  parentId: string;
  attributes?: any;
  plantName: string;
  treesCount: number;
  seedlingsCount: number;
}

export interface SimilarVarietyGroup {
  id: string;
  plantName: string;
  canonicalParentId: string;
  suggestedName: string;
  variants: VarietyVariantItem[];
  maxSimilarity: number;
  isExactMatch: boolean;
}

export function detectSimilarVarieties(
  config: any[] | undefined,
  encyclopedia: any[] | undefined,
  trees: any[] | undefined,
  seedlings: any[] | undefined,
  threshold = 75,
  targetPlantName?: string
): SimilarVarietyGroup[] {
  if (!config) return [];

  const parentIdToPlantName = new Map<string, string>();
  const plantNameToPrimaryId = new Map<string, string>();

  encyclopedia?.forEach(e => {
    if (e.id && e.name) {
      const pName = e.name.trim();
      parentIdToPlantName.set(e.id, pName);
      if (!plantNameToPrimaryId.has(pName.toLowerCase())) {
        plantNameToPrimaryId.set(pName.toLowerCase(), e.id);
      }
    }
  });

  config.filter(c => c.type === 'vegetable').forEach(c => {
    if (c.id && c.value) {
      const pName = c.value.trim();
      parentIdToPlantName.set(c.id, pName);
      if (!plantNameToPrimaryId.has(pName.toLowerCase())) {
        plantNameToPrimaryId.set(pName.toLowerCase(), c.id);
      }
    }
  });

  const varietyTreeCount = new Map<string, number>();
  trees?.forEach(t => {
    if (t.species && t.variety) {
      const k = `${t.species.trim().toLowerCase()}___${t.variety.trim().toLowerCase()}`;
      varietyTreeCount.set(k, (varietyTreeCount.get(k) || 0) + 1);
    }
  });

  const varietySeedlingCount = new Map<string, number>();
  seedlings?.forEach(s => {
    if (s.vegetable && s.variety) {
      const k = `${s.vegetable.trim().toLowerCase()}___${s.variety.trim().toLowerCase()}`;
      varietySeedlingCount.set(k, (varietySeedlingCount.get(k) || 0) + 1);
    }
  });

  const allVarieties: VarietyVariantItem[] = [];
  config
    .filter(c => c.type === 'variety' && c.value && !isTechnicalId(c.value))
    .forEach(v => {
      let pName = parentIdToPlantName.get(v.parentId);
      if (!pName || isTechnicalId(pName)) {
        pName = 'Autre';
      }
      if (targetPlantName && pName.toLowerCase() !== targetPlantName.trim().toLowerCase()) {
        return;
      }
      const usageKey = `${pName.toLowerCase()}___${(v.value || '').trim().toLowerCase()}`;
      allVarieties.push({
        id: v.id,
        name: v.value.trim(),
        parentId: v.parentId,
        attributes: v.attributes,
        plantName: pName,
        treesCount: varietyTreeCount.get(usageKey) || 0,
        seedlingsCount: varietySeedlingCount.get(usageKey) || 0,
      });
    });

  const plantGroups = new Map<string, VarietyVariantItem[]>();
  allVarieties.forEach(v => {
    const pKey = v.plantName.toLowerCase();
    if (!plantGroups.has(pKey)) plantGroups.set(pKey, []);
    plantGroups.get(pKey)!.push(v);
  });

  const resultGroups: SimilarVarietyGroup[] = [];
  let groupCounter = 1;

  plantGroups.forEach((items, pKey) => {
    const visited = new Set<string>();

    for (let i = 0; i < items.length; i++) {
      const itemA = items[i];
      if (visited.has(itemA.id)) continue;

      const cluster: VarietyVariantItem[] = [itemA];
      visited.add(itemA.id);
      let highestSimilarity = 0;
      let hasExact = false;

      for (let j = i + 1; j < items.length; j++) {
        const itemB = items[j];
        if (visited.has(itemB.id)) continue;

        const score = computeVarietySimilarity(itemA.name, itemB.name);
        if (score >= threshold) {
          cluster.push(itemB);
          visited.add(itemB.id);
          highestSimilarity = Math.max(highestSimilarity, score);
          if (score >= 99 || itemA.name.trim().toLowerCase() === itemB.name.trim().toLowerCase()) {
            hasExact = true;
          }
        }
      }

      if (cluster.length > 1) {
        const sortedForCanonical = [...cluster].sort((a, b) => {
          const attrA = a.attributes && Object.keys(a.attributes).length > 0 ? 1 : 0;
          const attrB = b.attributes && Object.keys(b.attributes).length > 0 ? 1 : 0;
          if (attrA !== attrB) return attrB - attrA;

          const usageA = a.treesCount + a.seedlingsCount;
          const usageB = b.treesCount + b.seedlingsCount;
          if (usageA !== usageB) return usageB - usageA;

          const isTitleA = /^[A-Z]/.test(a.name) ? 1 : 0;
          const isTitleB = /^[A-Z]/.test(b.name) ? 1 : 0;
          if (isTitleA !== isTitleB) return isTitleB - isTitleA;

          return b.name.length - a.name.length;
        });

        const bestItem = sortedForCanonical[0];
        const primaryParentId = plantNameToPrimaryId.get(pKey) || bestItem.parentId;

        resultGroups.push({
          id: `var-group-${groupCounter++}`,
          plantName: bestItem.plantName,
          canonicalParentId: primaryParentId,
          suggestedName: bestItem.name,
          variants: cluster,
          maxSimilarity: highestSimilarity || (hasExact ? 100 : 90),
          isExactMatch: hasExact && cluster.every(v => v.name.trim().toLowerCase() === cluster[0].name.trim().toLowerCase()),
        });
      }
    }
  });

  return resultGroups.sort((a, b) => {
    if (a.isExactMatch && !b.isExactMatch) return -1;
    if (!a.isExactMatch && b.isExactMatch) return 1;
    return b.maxSimilarity - a.maxSimilarity;
  });
}

export interface VarietyPlantingEntry {
  datePlanted: string;
  dateUnknown?: boolean;
  location: string;
  rootstock: string;
  spacingCm?: number;
  heightCm?: number;
}

export function parsePositiveSpacingCm(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const num = typeof val === 'number' ? val : parseInt(String(val), 10);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : undefined;
}

export function getVarietyPlantings(attributes?: Record<string, any>): VarietyPlantingEntry[] {
  if (!attributes) return [];

  const legacyRootstock = attributes.rootstock ? String(attributes.rootstock).trim() : '';
  const legacySpacing = parsePositiveSpacingCm(attributes.spacing ?? attributes.spacingCm);
  const legacyHeight = parsePositiveSpacingCm(attributes.heightCm);

  if (Array.isArray(attributes.plantings) && attributes.plantings.length > 0) {
    return attributes.plantings.map((entry: any, idx: number) => {
      const datePlanted = entry?.datePlanted ? (toDateKey(entry.datePlanted) || String(entry.datePlanted).trim()) : '';
      const slotSpacing = parsePositiveSpacingCm(entry?.spacingCm ?? entry?.spacing);
      const slotHeight = parsePositiveSpacingCm(entry?.heightCm);
      return {
        datePlanted,
        dateUnknown: !datePlanted && Boolean(entry?.dateUnknown),
        location: entry?.location ? String(entry.location).trim() : '',
        rootstock: entry?.rootstock !== undefined
          ? String(entry.rootstock).trim()
          : (idx === 0 ? legacyRootstock : ''),
        ...(slotSpacing !== undefined ? { spacingCm: slotSpacing } : {}),
        ...(slotHeight !== undefined ? { heightCm: slotHeight } : {}),
      };
    });
  }

  const legacyDate = attributes.datePlanted
    ? (toDateKey(attributes.datePlanted) || String(attributes.datePlanted).trim())
    : '';
  const legacyDateUnknown = !legacyDate && Boolean(attributes.dateUnknown);
  const legacyLoc = attributes.location ? String(attributes.location).trim() : '';

  if (legacyDate || legacyDateUnknown || legacyLoc || legacyRootstock) {
    return [{
      datePlanted: legacyDate,
      dateUnknown: legacyDateUnknown,
      location: legacyLoc,
      rootstock: legacyRootstock,
      ...(legacySpacing !== undefined ? { spacingCm: legacySpacing } : {}),
      ...(legacyHeight !== undefined ? { heightCm: legacyHeight } : {}),
    }];
  }

  return [];
}

export function getDistinctRootstocks(attributes?: Record<string, any>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const p of getVarietyPlantings(attributes)) {
    const rs = (p.rootstock || '').trim();
    if (rs && !seen.has(rs.toLowerCase())) {
      seen.add(rs.toLowerCase());
      result.push(rs);
    }
  }

  const legacy = (attributes?.rootstock || '').trim();
  if (legacy && !seen.has(legacy.toLowerCase())) {
    seen.add(legacy.toLowerCase());
    result.push(legacy);
  }

  return result;
}

export function resizePlantingsToQuantity(
  entries: Partial<VarietyPlantingEntry>[],
  quantity: number
): VarietyPlantingEntry[] {
  const safeQty = Math.max(1, Math.floor(quantity) || 1);
  return Array.from({ length: safeQty }, (_, idx) => {
    const datePlanted = entries[idx]?.datePlanted || '';
    const spacingCm = parsePositiveSpacingCm(entries[idx]?.spacingCm);
    const heightCm = parsePositiveSpacingCm(entries[idx]?.heightCm);
    return {
      datePlanted,
      dateUnknown: !datePlanted && Boolean(entries[idx]?.dateUnknown),
      location: entries[idx]?.location || '',
      rootstock: entries[idx]?.rootstock || '',
      ...(spacingCm !== undefined ? { spacingCm } : {}),
      ...(heightCm !== undefined ? { heightCm } : {}),
    };
  });
}

export function buildPlantingsPayload(
  entries: Partial<VarietyPlantingEntry>[],
  quantity: number
): {
  plantings?: Array<{ datePlanted: string; dateUnknown?: boolean; location: string; rootstock: string; spacingCm?: number; heightCm?: number }>;
  datePlanted?: string;
  location?: string;
  rootstock?: string;
} {
  const resized = resizePlantingsToQuantity(entries, quantity).map(item => {
    const datePlanted = (item.datePlanted || '').trim();
    const dateUnknown = !datePlanted && Boolean(item.dateUnknown);
    const spacingCm = parsePositiveSpacingCm(item.spacingCm);
    const heightCm = parsePositiveSpacingCm(item.heightCm);
    const cleaned: { datePlanted: string; dateUnknown?: boolean; location: string; rootstock: string; spacingCm?: number; heightCm?: number } = {
      datePlanted,
      location: (item.location || '').trim(),
      rootstock: (item.rootstock || '').trim(),
    };
    if (dateUnknown) {
      cleaned.dateUnknown = true;
    }
    if (spacingCm !== undefined) {
      cleaned.spacingCm = spacingCm;
    }
    if (heightCm !== undefined) {
      cleaned.heightCm = heightCm;
    }
    return cleaned;
  });

  const hasAnyData = resized.some(
    item =>
      item.datePlanted !== '' ||
      Boolean(item.dateUnknown) ||
      item.location !== '' ||
      item.rootstock !== '' ||
      item.spacingCm !== undefined ||
      item.heightCm !== undefined
  );
  if (!hasAnyData) {
    return {};
  }

  let lastNonEmptyIdx = -1;
  resized.forEach((item, idx) => {
    if (item.datePlanted || item.dateUnknown || item.location || item.rootstock || item.spacingCm !== undefined || item.heightCm !== undefined) {
      lastNonEmptyIdx = idx;
    }
  });
  const compact = resized.slice(0, lastNonEmptyIdx + 1);

  const firstDate = compact.find(item => item.datePlanted)?.datePlanted;
  const firstLocation = compact.find(item => item.location)?.location;
  const firstRootstock = compact.find(item => item.rootstock)?.rootstock;

  return {
    plantings: compact,
    ...(firstDate ? { datePlanted: firstDate } : {}),
    ...(firstLocation ? { location: firstLocation } : {}),
    ...(firstRootstock ? { rootstock: firstRootstock } : {}),
  };
}

export interface VarietyMissingDateStats {
  total: number;
  filled: number;
  unknown: number;
  missing: number;
  isExcluded: boolean;
  isTemporary: boolean;
  isMissingAny: boolean;
  isMissingAll: boolean;
}

export function getVarietyMissingDateStats(
  attributes?: Record<string, any>,
  quantity?: number
): VarietyMissingDateStats {
  const rawQty =
    quantity !== undefined
      ? Number(quantity)
      : attributes?.quantity !== undefined
        ? Number(attributes.quantity)
        : 1;
  const safeQty = Math.max(1, Number.isFinite(rawQty) ? Math.floor(rawQty) : 1);

  const isTemporary = Boolean(attributes?.isTemporary || attributes?.status === 'temporary');
  const isManualExcluded = Boolean(attributes?.excludePlantingDateTracking);

  if (isTemporary || isManualExcluded) {
    return {
      total: safeQty,
      filled: safeQty,
      unknown: 0,
      missing: 0,
      isExcluded: isManualExcluded,
      isTemporary,
      isMissingAny: false,
      isMissingAll: false,
    };
  }

  const resized = resizePlantingsToQuantity(getVarietyPlantings(attributes), safeQty);
  let dated = 0;
  let unknown = 0;
  for (const entry of resized) {
    if ((entry.datePlanted || '').trim()) {
      dated += 1;
    } else if (entry.dateUnknown) {
      unknown += 1;
    }
  }
  const resolved = dated + unknown;
  const missing = Math.max(0, safeQty - resolved);
  return {
    total: safeQty,
    filled: dated,
    unknown,
    missing,
    isExcluded: false,
    isTemporary: false,
    isMissingAny: missing > 0,
    isMissingAll: resolved === 0,
  };
}

const TRACKED_PLANTING_CATEGORIES = new Set([
  'arbre fruitier',
  'arbres fruitiers',
  'petits fruits',
  'petit fruit',
  'fruit',
  'fruits',
  'vigne',
  'vignes',
  'agrume',
  'agrumes',
  'arbuste',
  'arbustes',
  'vivace',
  'vivaces',
  'plante vivace',
  'plantes vivaces',
  'grimpant',
  'grimpante',
  'grimpants',
  'grimpantes',
]);

function normalizeTrackingCategoryKey(str?: string | null): string {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function isCategoryTrackedForPlantingByDefault(categories?: string | string[] | null): boolean {
  const list = Array.isArray(categories)
    ? categories
    : categories
      ? [categories]
      : [];
  return list.some(cat => TRACKED_PLANTING_CATEGORIES.has(normalizeTrackingCategoryKey(cat)));
}

export function isPlantTrackedForPlanting(plant?: {
  trackPlantingDate?: boolean;
  category?: string;
  categories?: string[];
} | null): boolean {
  if (!plant) return false;
  if (typeof plant.trackPlantingDate === 'boolean') {
    return plant.trackPlantingDate;
  }
  const cats = plant.categories && plant.categories.length > 0
    ? plant.categories
    : plant.category
      ? [plant.category]
      : [];
  return isCategoryTrackedForPlantingByDefault(cats);
}

export const DEFAULT_ROOTSTOCKS: Array<{ id: string; value: string; defaultSpacingCm: number }> = [
  { id: 'rs_franc', value: '🌱 Franc (semis)', defaultSpacingCm: 600 },
  { id: 'rs_non_greffe', value: '🌱 Non greffé / Franc de pied', defaultSpacingCm: 550 },
  { id: 'rs_m9', value: '🌱 M9 (Pommier - faible vigueur)', defaultSpacingCm: 250 },
  { id: 'rs_m26', value: '🌱 M26 (Pommier - vigueur modérée)', defaultSpacingCm: 320 },
  { id: 'rs_mm106', value: '🌱 MM106 (Pommier - demi-tige)', defaultSpacingCm: 450 },
  { id: 'rs_mm111', value: '🌱 MM111 (Pommier - haute-tige)', defaultSpacingCm: 550 },
  { id: 'rs_ba29', value: '🌱 Cognassier de Provence BA29 (Poirier)', defaultSpacingCm: 350 },
  { id: 'rs_sydo', value: "🌱 Cognassier d'Angers Sydo (Poirier)", defaultSpacingCm: 320 },
  { id: 'rs_st_julien', value: '🌱 Saint-Julien A (Prunier / Pêcher)', defaultSpacingCm: 400 },
  { id: 'rs_myrobolan', value: '🌱 Myrobolan (Prunier / Abricotier)', defaultSpacingCm: 550 },
  { id: 'rs_gisela5', value: '🌱 Gisela 5 (Cerisier - nain)', defaultSpacingCm: 280 },
  { id: 'rs_maxma14', value: '🌱 MaxMa 14 (Cerisier - demi-tige)', defaultSpacingCm: 450 },
  { id: 'rs_mahaleb', value: '🌱 Sainte-Lucie / Mahaleb (Cerisier)', defaultSpacingCm: 550 },
  { id: 'rs_gf677', value: '🌱 GF 677 (Pêcher / Amandier)', defaultSpacingCm: 500 },
  { id: 'rs_montclar', value: '🌱 Montclar (Pêcher)', defaultSpacingCm: 450 },
];

function normalizeRootstockKey(name?: string | null): string {
  if (!name) return '';
  return String(name)
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function getDefaultSpacingForRootstockName(rootstockName?: string | null): number | undefined {
  const norm = normalizeRootstockKey(rootstockName);
  if (!norm) return undefined;

  for (const def of DEFAULT_ROOTSTOCKS) {
    if (normalizeRootstockKey(def.value) === norm) {
      return def.defaultSpacingCm;
    }
  }

  // Keyword fallbacks for custom or shortened rootstock names
  if (/\bm9\b|pajam|paradise/.test(norm)) return 250;
  if (/\bm26\b|em26/.test(norm)) return 320;
  if (/\bmm106\b|\bm106\b/.test(norm)) return 450;
  if (/\bmm111\b|\bm111\b|haute[\s-]*tige/.test(norm)) return 550;
  if (/gisela\s*5/.test(norm)) return 280;
  if (/maxma\s*14/.test(norm)) return 450;
  if (/mahaleb|sainte[\s-]*lucie/.test(norm)) return 550;
  if (/ba29|cognassier de provence/.test(norm)) return 350;
  if (/sydo|adams|cognassier d'angers|cognassier d angers/.test(norm)) return 320;
  if (/st[\s-]*julien|saint[\s-]*julien/.test(norm)) return 400;
  if (/myrobolan/.test(norm)) return 550;
  if (/gf\s*677/.test(norm)) return 500;
  if (/montclar/.test(norm)) return 450;
  if (/non greffe|franc de pied/.test(norm)) return 550;
  if (/\bfranc\b/.test(norm)) return 600;
  if (/nain|colonnaire/.test(norm)) return 220;
  if (/demi[\s-]*tige/.test(norm)) return 450;
  return undefined;
}

export function getConfiguredRootstockSpacingCm(
  rootstockName?: string | null,
  config?: any[] | null
): number | undefined {
  const norm = normalizeRootstockKey(rootstockName);
  if (!norm) return undefined;

  if (Array.isArray(config)) {
    const matched = config.find(
      (c: any) =>
        c?.type === 'rootstock' &&
        (String(c.value || '').trim().toLowerCase() === String(rootstockName || '').trim().toLowerCase() ||
          normalizeRootstockKey(c.value) === norm)
    );
    const configured = parsePositiveSpacingCm(matched?.attributes?.spacingCm ?? matched?.attributes?.spacing);
    if (configured !== undefined) {
      return configured;
    }
  }

  return getDefaultSpacingForRootstockName(rootstockName);
}

export function resolveVarietySpacingCm(params: {
  speciesSpacing?: unknown;
  variety?: any;
  rootstock?: string | null;
  plantingIndex?: number;
  config?: any[] | null;
}): number {
  const { speciesSpacing, variety, rootstock, plantingIndex, config } = params;
  const attrs = variety?.attributes;
  const plantings = getVarietyPlantings(attrs);

  // 1. Explicit exemplar slot spacing
  if (plantingIndex !== undefined && plantingIndex >= 0 && plantingIndex < plantings.length) {
    const slotSpacing = parsePositiveSpacingCm(plantings[plantingIndex]?.spacingCm);
    if (slotSpacing !== undefined) return slotSpacing;
  }

  // 2. Matching rootstock slot spacing on the variety
  const targetRsNorm = normalizeRootstockKey(rootstock);
  if (targetRsNorm) {
    const rsSlot = plantings.find(
      (p) => normalizeRootstockKey(p.rootstock) === targetRsNorm && parsePositiveSpacingCm(p.spacingCm) !== undefined
    );
    if (rsSlot?.spacingCm) return rsSlot.spacingCm;
  }

  // 3. First slot spacing when single exemplar or no specific rootstock override
  if (!targetRsNorm) {
    const firstSlotSpacing = plantings.find((p) => parsePositiveSpacingCm(p.spacingCm) !== undefined)?.spacingCm;
    if (firstSlotSpacing !== undefined) return firstSlotSpacing;
  } else if (plantings.length === 1 && !normalizeRootstockKey(plantings[0]?.rootstock)) {
    const onlySlotSpacing = parsePositiveSpacingCm(plantings[0]?.spacingCm);
    if (onlySlotSpacing !== undefined) return onlySlotSpacing;
  }

  // 4. Variety-level default spacing (only when no conflicting rootstock was explicitly requested, or when rootstock is unset)
  const varSpacing = parsePositiveSpacingCm(attrs?.spacing ?? attrs?.spacingCm);
  const firstSlotRsNorm = normalizeRootstockKey(plantings[0]?.rootstock);
  if (
    varSpacing !== undefined &&
    (!targetRsNorm || !firstSlotRsNorm || targetRsNorm === firstSlotRsNorm)
  ) {
    return varSpacing;
  }

  // 5. Rootstock configured or standard vigor default
  const effectiveRs = rootstock || plantings.find((p) => (p.rootstock || '').trim())?.rootstock || attrs?.rootstock;
  const rsDefault = getConfiguredRootstockSpacingCm(effectiveRs, config);
  if (rsDefault !== undefined) return rsDefault;

  // 6. If variety-level spacing existed despite a rootstock without default, use it before species fallback
  if (varSpacing !== undefined) return varSpacing;

  // 7. Species spacing fallback
  return parsePositiveSpacingCm(speciesSpacing) ?? 200;
}

export function resolveVarietyHeightCm(params: {
  speciesHeightCm?: unknown;
  variety?: any;
  rootstock?: string | null;
  plantingIndex?: number;
}): number | undefined {
  const { speciesHeightCm, variety, rootstock, plantingIndex } = params;
  const attrs = variety?.attributes;
  const plantings = getVarietyPlantings(attrs);

  if (plantingIndex !== undefined && plantingIndex >= 0 && plantingIndex < plantings.length) {
    const slotH = parsePositiveSpacingCm(plantings[plantingIndex]?.heightCm);
    if (slotH !== undefined) return slotH;
  }

  const targetRsNorm = normalizeRootstockKey(rootstock);
  if (targetRsNorm) {
    const rsSlot = plantings.find(
      (p) => normalizeRootstockKey(p.rootstock) === targetRsNorm && parsePositiveSpacingCm(p.heightCm) !== undefined
    );
    if (rsSlot?.heightCm) return rsSlot.heightCm;
  }

  if (!targetRsNorm) {
    const firstSlotH = plantings.find((p) => parsePositiveSpacingCm(p.heightCm) !== undefined)?.heightCm;
    if (firstSlotH !== undefined) return firstSlotH;
  } else if (plantings.length === 1 && !normalizeRootstockKey(plantings[0]?.rootstock)) {
    const onlySlotH = parsePositiveSpacingCm(plantings[0]?.heightCm);
    if (onlySlotH !== undefined) return onlySlotH;
  }

  const varH = parsePositiveSpacingCm(attrs?.heightCm);
  const firstSlotRsNorm = normalizeRootstockKey(plantings[0]?.rootstock);
  if (
    varH !== undefined &&
    (!targetRsNorm || !firstSlotRsNorm || targetRsNorm === firstSlotRsNorm)
  ) {
    return varH;
  }

  if (varH !== undefined) return varH;

  return parsePositiveSpacingCm(speciesHeightCm);
}

export function getVarietyEffectiveSpacings(params: {
  speciesSpacing?: unknown;
  variety?: any;
  config?: any[] | null;
}): number[] {
  const { speciesSpacing, variety, config } = params;
  const attrs = variety?.attributes;
  const plantings = getVarietyPlantings(attrs);
  const varSpacing = parsePositiveSpacingCm(attrs?.spacing ?? attrs?.spacingCm);
  const spSpacing = parsePositiveSpacingCm(speciesSpacing) ?? 200;

  if (plantings.length > 0) {
    const seen = new Set<number>();
    const list: number[] = [];
    plantings.forEach((p, idx) => {
      const hasSlotOrRs = Boolean(
        parsePositiveSpacingCm(p.spacingCm) ||
        (p.rootstock || '').trim() ||
        varSpacing !== undefined
      );
      if (hasSlotOrRs) {
        const resolved = resolveVarietySpacingCm({
          speciesSpacing: spSpacing,
          variety,
          rootstock: p.rootstock,
          plantingIndex: idx,
          config,
        });
        if (!seen.has(resolved)) {
          seen.add(resolved);
          list.push(resolved);
        }
      }
    });
    if (list.length > 0) return list;
  }

  if (varSpacing !== undefined) return [varSpacing];
  return [];
}

let isSeedingRootstocks = false;

export async function ensureRootstocksInitialized(config: any[] | undefined | null): Promise<void> {
  if (!config || config.length === 0 || isSeedingRootstocks) return;
  const isInitialized = config.some((c: any) => c.id === 'rootstocks_initialized');
  const existingRootstocks = config.filter((c: any) => c.type === 'rootstock');

  if (!isInitialized && existingRootstocks.length === 0) {
    isSeedingRootstocks = true;
    try {
      await fb.put('config', {
        id: 'rootstocks_initialized',
        type: 'setting',
        value: 'true',
      });
      for (const def of DEFAULT_ROOTSTOCKS) {
        await fb.put('config', {
          id: def.id,
          type: 'rootstock',
          value: def.value,
          attributes: {
            emoji: '🌱',
            spacingCm: def.defaultSpacingCm,
          },
        });
      }
    } catch (err) {
      console.error('Failed to seed default rootstocks:', err);
    } finally {
      isSeedingRootstocks = false;
    }
  }
}
