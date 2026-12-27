/**
 * Harvest and Conservation / Storage Data Model & Reference Dataset
 * Grounded in the orchard planning specifications and visual charts.
 */

import * as XLSX from 'xlsx';
import { normalizeSpeciesName, normalizeVarietyKey, areVarietiesEquivalent, isTechnicalId, getVarietyPlantings, parsePositiveSpacingCm } from './varietyUtils';
import { getCanonicalCategory } from './categories';

export type HarvestSource = 'manual' | 'reference' | 'species_default' | 'auto' | 'none';

export interface HarvestStorageScheduleItem {
  id: string;
  species: string;
  variety: string;
  displayName: string; // e.g. "Cerisier - Burlat"
  category: string;
  icon?: string;
  color?: string;
  harvestMonths: number[]; // 1 to 12 (Jan=1, Dec=12)
  storageMonths: number[]; // 1 to 12
  varietyConfigId?: string;
  parentId?: string;
  totalQuantity?: number;
  orchardCount?: number;
  isTemporary?: boolean;
  status?: 'confirmed' | 'temporary';
  harvestSource?: HarvestSource;
  isManualHarvest?: boolean;
  defaultHarvestMonths?: number[];
  defaultStorageMonths?: number[];
}

export interface ResolvedHarvestStorage {
  harvestMonths: number[];
  storageMonths: number[];
  source: HarvestSource;
  isManual: boolean;
  defaultHarvestMonths: number[];
  defaultStorageMonths: number[];
}

export const MONTH_NAMES_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];

export const MONTH_ABBR_FR = [
  'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 
  'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'
];

/**
 * Predefined reference data matching the exact orchard schedule from the user's reference charts
 */
export const KNOWN_HARVEST_STORAGE_DATA: Record<string, { harvest: number[]; storage: number[] }> = {
  // Abricotiers
  'abricotier___bergeron': { harvest: [7, 8], storage: [] },
  'abricotier___goldcot': { harvest: [7], storage: [] },
  'abricotier___harcot': { harvest: [7], storage: [] },
  'abricotier___harlayne': { harvest: [7, 8], storage: [] },

  // Asiminiers
  'asiminier___inconnugraines': { harvest: [9, 10], storage: [] },
  'asiminier___inconnu': { harvest: [9, 10], storage: [] },
  'asiminier___standard': { harvest: [9, 10], storage: [] },

  // Casseille & Cassis
  'casseille___standard': { harvest: [6, 7], storage: [] },
  'cassis___standard': { harvest: [6, 7], storage: [] },
  'cassissier___standard': { harvest: [6, 7], storage: [] },

  // Cerisiers
  'cerisier___burlat': { harvest: [5, 6], storage: [] },
  'cerisier___inconnu': { harvest: [6, 7], storage: [] },
  'cerisier___standard': { harvest: [6, 7], storage: [] },
  'cerisier___napoleon': { harvest: [6, 7], storage: [] },

  // Figuiers
  'figuier___inconnucotepoule': { harvest: [8, 9], storage: [] },
  'figuier___inconnuportail': { harvest: [8, 9], storage: [] },
  'figuier___standard': { harvest: [8, 9], storage: [] },
  'figuier___inconnu': { harvest: [8, 9], storage: [] },

  // Fraisiers & Framboisiers
  'fraisier___remontant': { harvest: [6, 7, 8, 9, 10], storage: [] },
  'fraisier___inconnu': { harvest: [6, 7, 8, 9, 10], storage: [] },
  'framboise___inconnu': { harvest: [6, 7, 8, 9, 10], storage: [] },
  'framboisier___inconnu': { harvest: [6, 7, 8, 9, 10], storage: [] },
  'framboisier___remontant': { harvest: [6, 7, 8, 9, 10], storage: [] },

  // Groseilliers
  'groseillier___blanc': { harvest: [6, 7], storage: [] },
  'groseillier___rouge': { harvest: [6, 7], storage: [] },
  'groseillier___standard': { harvest: [6, 7], storage: [] },

  // Kakis
  'kaki___fuyu': { harvest: [10, 11], storage: [12] },
  'kaki___jiro': { harvest: [10, 11], storage: [12] },
  'kaki___standard': { harvest: [10, 11], storage: [12] },

  // Kiwaï
  'kiwai___ananasnaya': { harvest: [9, 10], storage: [11] },
  'kiwai___bingo': { harvest: [9, 10], storage: [11] },
  'kiwai___issai': { harvest: [9, 10], storage: [11] },
  'kiwai___kensred': { harvest: [9, 10], storage: [11] },

  // Kiwi
  'kiwi___inconnu': { harvest: [10, 11], storage: [12, 1, 2, 3] },
  'kiwi___standard': { harvest: [10, 11], storage: [12, 1, 2, 3] },

  // Mûrier
  'murier___beautiful': { harvest: [7, 8, 9], storage: [] },
  'murier___standard': { harvest: [7, 8, 9], storage: [] },

  // Nashi
  'nashi___hosui': { harvest: [7, 8, 9], storage: [10, 11] },
  'nashi___standard': { harvest: [8, 9], storage: [10, 11] },

  // Nectarinier
  'nectarinier___lordnapier': { harvest: [7, 8], storage: [] },
  'nectarinier___standard': { harvest: [7, 8], storage: [] },

  // Noisetier
  'noisetier___inconnu': { harvest: [9, 10], storage: [11, 12, 1, 2, 3, 4, 5] },
  'noisetier___standard': { harvest: [9, 10], storage: [11, 12, 1, 2, 3, 4, 5] },

  // Noyer
  'noyer___inconnu': { harvest: [9, 10], storage: [11, 12, 1, 2, 3, 4, 5] },
  'noyer___standard': { harvest: [9, 10], storage: [11, 12, 1, 2, 3, 4, 5] },

  // Olivier
  'olivier___inconnu': { harvest: [10, 11], storage: [] },
  'olivier___standard': { harvest: [10, 11], storage: [] },

  // Poiriers
  'poirier___doyenneducomice': { harvest: [9, 10], storage: [11, 12] },
  'poirier___standard': { harvest: [8, 9, 10], storage: [11] },
  'poirier___williams': { harvest: [8, 9], storage: [10] },
  'poirier___conference': { harvest: [9, 10], storage: [11, 12, 1] },

  // Pommiers
  'pommier___coxsorange': { harvest: [9, 10], storage: [11, 12] },
  'pommier___elstar': { harvest: [9], storage: [10, 11] },
  'pommier___gloster': { harvest: [10], storage: [11, 12, 1, 2, 3] },
  'pommier___goldendelicious': { harvest: [10], storage: [11, 12, 1, 2, 3, 4] },
  'pommier___melrose': { harvest: [10], storage: [11, 12, 1, 2, 3] },
  'pommier___reinedesreinettes': { harvest: [8, 9], storage: [10, 11] },
  'pommier___reinetteclochardparthenay': { harvest: [10], storage: [11, 12, 1, 2, 3, 4, 5] },
  'pommier___reinetteclochard': { harvest: [10], storage: [11, 12, 1, 2, 3, 4, 5] },
  'pommier___realedentraygue': { harvest: [10], storage: [11, 12, 1, 2, 3, 4] },
  'pommier___saintjeantransparenteblanche': { harvest: [7], storage: [8] },
  'pommier___saintjean': { harvest: [7], storage: [8] },
  'pommier___transparenteblanche': { harvest: [7], storage: [8] },
  'pommier___topaz': { harvest: [10], storage: [11, 12, 1, 2, 3, 4] },
  'pommier___jonagold': { harvest: [10], storage: [11, 12, 1, 2] },

  // Pruniers / Quetschiers / Reine-Claude / Mirabelliers
  'prunier___aprikyra': { harvest: [7, 8], storage: [] },
  'prunier___belledelouvain': { harvest: [8, 9], storage: [] },
  'prunier___francaprimira': { harvest: [8], storage: [] },
  'prunier___inconnu': { harvest: [8], storage: [] },
  'prunier___standard': { harvest: [8], storage: [] },
  'prunier___isabella': { harvest: [9], storage: [] },
  'prunier___jubileum': { harvest: [8], storage: [] },
  'prunier___kometa': { harvest: [7], storage: [] },
  'prunier___mirabelledenancy': { harvest: [8], storage: [9] },
  'prunier___missrose': { harvest: [8], storage: [] },
  'prunier___opal': { harvest: [7], storage: [] },
  'prunier___pluotflavorcandy': { harvest: [7, 8], storage: [] },
  'prunier___quetschestanley': { harvest: [8, 9], storage: [10] },
  'prunier___quetschedalsace': { harvest: [9], storage: [10] },
  'prunier___reineclaudedoullins': { harvest: [7, 8], storage: [] },
  'prunier___xgek': { harvest: [7, 8], storage: [] },
  'prunier___zorka': { harvest: [7], storage: [] },
  'quetschier___stanley': { harvest: [8, 9], storage: [10] },
  'quetschier___belledelouvain': { harvest: [8, 9], storage: [] },
  'quetschier___dalsace': { harvest: [9], storage: [10] },
  'reineclaude___doullins': { harvest: [7, 8], storage: [] },
  'mirabellier___denancy': { harvest: [8], storage: [9] },
  'mirabellier___franc': { harvest: [8], storage: [] },
  'mirabellier___aprimira': { harvest: [8], storage: [] },

  // Pêchers
  'pecher___avalonpride': { harvest: [8], storage: [] },
  'pecher___benedicte': { harvest: [8], storage: [] },
  'pecher___standard': { harvest: [8], storage: [] },

  // Vignes
  'vigne___himrod': { harvest: [8, 9], storage: [10] },
  'vigne___isabellasanspepins': { harvest: [9, 10], storage: [11] },
  'vigne___isabella': { harvest: [9, 10], storage: [11] },
  'vigne___lakemont': { harvest: [9], storage: [10] },
  'vigne___loosengohelle': { harvest: [9], storage: [10, 11] },
  'vigne___sweetyelisabeth': { harvest: [9], storage: [10] },
  'vigne___elisabeth': { harvest: [9], storage: [10] },
  'vigne___sweety': { harvest: [9], storage: [10] }
};

/**
 * Parses a French text period like "Août - Octobre" or "Juillet - Septembre" into month indices [1..12]
 */
export function parseFrenchMonthPeriod(periodStr?: string): number[] {
  if (!periodStr || typeof periodStr !== 'string') return [];
  const clean = periodStr.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  
  const monthMap: Record<string, number> = {
    jan: 1, janvier: 1,
    fev: 2, fevrier: 2,
    mar: 3, mars: 3,
    avr: 4, avril: 4,
    mai: 5,
    juin: 6,
    juil: 7, juillet: 7,
    aout: 8,
    sep: 9, sept: 9, septembre: 9,
    oct: 10, octobre: 10,
    nov: 11, novembre: 11,
    dec: 12, decembre: 12
  };

  // Check for range with "-" or "a" or "au"
  const tokens = clean.split(/[-–—àa]|\s+au\s+/).map(t => t.trim()).filter(Boolean);
  if (tokens.length >= 2) {
    let startM = 0;
    let endM = 0;
    for (const [key, val] of Object.entries(monthMap)) {
      if (tokens[0].includes(key) && startM === 0) startM = val;
      if (tokens[1].includes(key) && endM === 0) endM = val;
    }
    if (startM > 0 && endM > 0) {
      const res: number[] = [];
      if (startM <= endM) {
        for (let m = startM; m <= endM; m++) res.push(m);
      } else {
        // Crosses year boundary (e.g. Nov to Feb)
        for (let m = startM; m <= 12; m++) res.push(m);
        for (let m = 1; m <= endM; m++) res.push(m);
      }
      return res;
    }
  }

  // Single month check
  for (const [key, val] of Object.entries(monthMap)) {
    if (clean.includes(key)) {
      return [val];
    }
  }

  return [];
}

/**
 * Look up the botanical/internet reference dataset for a given species + variety
 */
export function getReferenceHarvestAndStorage(
  species: string,
  variety: string,
  speciesHarvestPeriod?: string,
  speciesHarvestMonths?: number[]
): { harvestMonths: number[]; storageMonths: number[]; source: 'reference' | 'species_default' | 'none' } {
  // 1. Direct key match in known database
  const key = `${normalizeSpeciesName(species)}___${normalizeVarietyKey(variety)}`;
  const found = KNOWN_HARVEST_STORAGE_DATA[key];
  if (found) {
    return {
      harvestMonths: [...found.harvest],
      storageMonths: [...found.storage],
      source: 'reference'
    };
  }

  // 2. Fuzzy match in known database
  for (const [dbKey, dbData] of Object.entries(KNOWN_HARVEST_STORAGE_DATA)) {
    const [dbSpec, dbVar] = dbKey.split('___');
    if (normalizeSpeciesName(species) === dbSpec && areVarietiesEquivalent(variety, dbVar)) {
      return {
        harvestMonths: [...dbData.harvest],
        storageMonths: [...dbData.storage],
        source: 'reference'
      };
    }
  }

  // 3. Fallback to parent species general harvest period
  let harvestMonths: number[] = [];
  if (speciesHarvestMonths && speciesHarvestMonths.length > 0) {
    harvestMonths = Array.from(new Set(speciesHarvestMonths.map(m => Math.floor(m)))).filter(m => m >= 1 && m <= 12).sort((a, b) => a - b);
  } else if (speciesHarvestPeriod) {
    harvestMonths = parseFrenchMonthPeriod(speciesHarvestPeriod);
  }

  if (harvestMonths.length > 0) {
    return {
      harvestMonths,
      storageMonths: [],
      source: 'species_default'
    };
  }

  return {
    harvestMonths: [],
    storageMonths: [],
    source: 'none'
  };
}

/**
 * Resolves harvest and storage months for a variety and identifies its source
 * ('manual' vs 'reference' / 'species_default').
 */
export function resolveVarietyHarvestAndStorage(
  species: string,
  variety: string,
  varietyAttributes?: Record<string, any>,
  speciesHarvestPeriod?: string,
  speciesHarvestMonths?: number[]
): ResolvedHarvestStorage {
  // Reference (Internet / Botanical knowledge base)
  const ref = getReferenceHarvestAndStorage(species, variety, speciesHarvestPeriod, speciesHarvestMonths);

  const customHarvest = varietyAttributes?.harvestMonths;
  const customStorage = varietyAttributes?.storageMonths;
  const explicitManual = varietyAttributes?.harvestSource === 'manual' || varietyAttributes?.isManualHarvest === true;
  const explicitAuto = varietyAttributes?.harvestSource === 'auto';
  const explicitReference = varietyAttributes?.harvestSource === 'reference';

  // If explicitly flagged as manual
  if (explicitManual && Array.isArray(customHarvest)) {
    const normH = Array.from(new Set(customHarvest.map(m => Math.floor(Number(m))))).filter(m => m >= 1 && m <= 12).sort((a, b) => a - b);
    const normS = Array.isArray(customStorage)
      ? Array.from(new Set(customStorage.map(m => Math.floor(Number(m))))).filter(m => m >= 1 && m <= 12).sort((a, b) => a - b)
      : [];
    return {
      harvestMonths: normH,
      storageMonths: normS,
      source: 'manual',
      isManual: true,
      defaultHarvestMonths: ref.harvestMonths,
      defaultStorageMonths: ref.storageMonths
    };
  }

  // If auto-filled via hybrid lookup (and not manually overridden)
  if (explicitAuto && Array.isArray(customHarvest) && customHarvest.length > 0) {
    const normH = Array.from(new Set(customHarvest.map(m => Math.floor(Number(m))))).filter(m => m >= 1 && m <= 12).sort((a, b) => a - b);
    const normS = Array.isArray(customStorage)
      ? Array.from(new Set(customStorage.map(m => Math.floor(Number(m))))).filter(m => m >= 1 && m <= 12).sort((a, b) => a - b)
      : [];
    return {
      harvestMonths: normH,
      storageMonths: normS,
      source: 'auto',
      isManual: false,
      defaultHarvestMonths: ref.harvestMonths,
      defaultStorageMonths: ref.storageMonths
    };
  }

  // If explicitly requested to follow reference
  if (explicitReference) {
    return {
      harvestMonths: ref.harvestMonths,
      storageMonths: ref.storageMonths,
      source: ref.source,
      isManual: false,
      defaultHarvestMonths: ref.harvestMonths,
      defaultStorageMonths: ref.storageMonths
    };
  }

  // If custom attributes exist and differ from the default reference, it's a manual modification
  if (Array.isArray(customHarvest) && customHarvest.length > 0) {
    const normH = Array.from(new Set(customHarvest.map(m => Math.floor(Number(m))))).filter(m => m >= 1 && m <= 12).sort((a, b) => a - b);
    const normS = Array.isArray(customStorage)
      ? Array.from(new Set(customStorage.map(m => Math.floor(Number(m))))).filter(m => m >= 1 && m <= 12).sort((a, b) => a - b)
      : [];

    const hMatches = normH.length === ref.harvestMonths.length && normH.every((m, idx) => m === ref.harvestMonths[idx]);
    const sMatches = normS.length === ref.storageMonths.length && normS.every((m, idx) => m === ref.storageMonths[idx]);

    if (!hMatches || !sMatches) {
      return {
        harvestMonths: normH,
        storageMonths: normS,
        source: 'manual',
        isManual: true,
        defaultHarvestMonths: ref.harvestMonths,
        defaultStorageMonths: ref.storageMonths
      };
    }
  }

  // Otherwise, use reference
  return {
    harvestMonths: ref.harvestMonths,
    storageMonths: ref.storageMonths,
    source: ref.source,
    isManual: false,
    defaultHarvestMonths: ref.harvestMonths,
    defaultStorageMonths: ref.storageMonths
  };
}

/**
 * Sorts items alphabetically by Variety (Species - Variety)
 */
export function sortScheduleByVariety(items: HarvestStorageScheduleItem[]): HarvestStorageScheduleItem[] {
  return [...items].sort((a, b) => {
    return a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' });
  });
}

/**
 * Sorts items chronologically by Harvest start month, then harvest end, then storage start, then variety name
 */
export function sortScheduleByPeriod(items: HarvestStorageScheduleItem[]): HarvestStorageScheduleItem[] {
  return [...items].sort((a, b) => {
    const getMinMonth = (months: number[]) => months.length > 0 ? Math.min(...months) : 999;
    const getMaxMonth = (months: number[]) => months.length > 0 ? Math.max(...months) : 999;

    const aHarvestStart = getMinMonth(a.harvestMonths);
    const bHarvestStart = getMinMonth(b.harvestMonths);

    if (aHarvestStart !== bHarvestStart) {
      return aHarvestStart - bHarvestStart;
    }

    const aHarvestEnd = getMaxMonth(a.harvestMonths);
    const bHarvestEnd = getMaxMonth(b.harvestMonths);

    if (aHarvestEnd !== bHarvestEnd) {
      return aHarvestEnd - bHarvestEnd;
    }

    const aStorageStart = getMinMonth(a.storageMonths);
    const bStorageStart = getMinMonth(b.storageMonths);

    if (aStorageStart !== bStorageStart) {
      return aStorageStart - bStorageStart;
    }

    return a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' });
  });
}

/**
 * Formats a list of month numbers into a concise French summary
 * e.g. [7, 8] -> "Juil - Août", [10] -> "Octobre", [11, 12, 1, 2] -> "Nov - Fév"
 */
export function formatMonthRangeSummary(months?: number[]): string {
  if (!months || months.length === 0) return 'Non définie';
  const clean = Array.from(new Set(months.map(m => Math.floor(m)))).filter(m => m >= 1 && m <= 12).sort((a, b) => a - b);
  if (clean.length === 0) return 'Non définie';
  if (clean.length === 12) return 'Toute l’année';

  if (clean.length === 1) {
    return MONTH_NAMES_FR[clean[0] - 1];
  }

  // Check if consecutive
  let isContinuous = true;
  for (let i = 1; i < clean.length; i++) {
    if (clean[i] !== clean[i - 1] + 1) {
      isContinuous = false;
      break;
    }
  }

  if (isContinuous) {
    return `${MONTH_ABBR_FR[clean[0] - 1]} → ${MONTH_ABBR_FR[clean[clean.length - 1] - 1]}`;
  }

  // Cross year check (e.g. [1, 2, 11, 12])
  const hasJanDec = clean.includes(1) && clean.includes(12);
  if (hasJanDec) {
    // Find where the split is
    const winterMonths = clean;
    const startLate = winterMonths.filter(m => m >= 7).sort((a, b) => a - b);
    const endEarly = winterMonths.filter(m => m < 7).sort((a, b) => a - b);
    if (startLate.length > 0 && endEarly.length > 0) {
      return `${MONTH_ABBR_FR[startLate[0] - 1]} → ${MONTH_ABBR_FR[endEarly[endEarly.length - 1] - 1]}`;
    }
  }

  return clean.map(m => MONTH_ABBR_FR[m - 1]).join(', ');
}

/**
 * Builds the full catalog list of HarvestStorageScheduleItem from Firestore config, encyclopedia, and trees.
 */
export function buildCatalogHarvestStorageItems(
  config: any[] | undefined,
  encyclopedia: any[] | undefined,
  trees: any[] | undefined
): HarvestStorageScheduleItem[] {
  if (!config || !encyclopedia) return [];

  const configVegetables = config.filter((c: any) => c.type === 'vegetable');
  const encyclopediaEntries = encyclopedia;

  const allNames = Array.from(new Set([
    ...configVegetables.map((c: any) => (c.value || '').toLowerCase().trim()),
    ...encyclopediaEntries.map((e: any) => (e.name || '').toLowerCase().trim()),
  ])).filter(Boolean);

  const items: HarvestStorageScheduleItem[] = [];

  allNames
    .map(nameLower => {
      const conf = configVegetables.find((c: any) => (c.value || '').toLowerCase().trim() === nameLower);
      const enc = encyclopediaEntries.find((e: any) => (e.name || '').toLowerCase().trim() === nameLower);
      const treeSample = trees?.find((t: any) => !t.isDeleted && (t.species || '').toLowerCase().trim() === nameLower);

      const displayName = enc?.name || conf?.value || treeSample?.species || '';
      const rawCategories: string[] = Array.isArray(enc?.categories) && enc.categories.length > 0
        ? enc.categories
        : (enc?.category ? [enc.category] : (treeSample ? ['Arbre fruitier'] : ['Légume']));
      const canonicalCategories = rawCategories.map((c: string) => getCanonicalCategory(c, config));
      const primaryCategory = canonicalCategories[0] || 'Légume';
      const icon = enc?.icon || (primaryCategory === 'Arbre fruitier' ? (treeSample?.icon || 'Trees') : 'Sprout');
      const color = enc?.color || treeSample?.color || '#10b981';
      const id = conf ? `c-${conf.id}` : (enc ? `e-${enc.id}` : nameLower);

      return {
        id,
        nameLower,
        name: displayName,
        configId: conf?.id,
        encyclopediaId: enc?.id,
        category: primaryCategory,
        harvestPeriod: enc?.harvestPeriod || '',
        icon,
        color,
      };
    })
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' }))
    .forEach(p => {
      const ids = new Set<string>();
      if (p.configId) ids.add(p.configId);
      if (p.encyclopediaId) ids.add(p.encyclopediaId);
      encyclopediaEntries.forEach((e: any) => {
        if ((e.name || '').trim().toLowerCase() === p.nameLower && e.id) ids.add(e.id);
      });
      configVegetables.forEach((c: any) => {
        if ((c.value || '').trim().toLowerCase() === p.nameLower && c.id) ids.add(c.id);
      });

      const vars = config.filter((c: any) => c.type === 'variety' && ids.has(c.parentId) && !isTechnicalId(c.value));
      const orchardCount = trees?.filter((t: any) => !t.isDeleted && (t.species || '').toLowerCase().trim() === p.nameLower).length || 0;

      if (vars.length > 0) {
        vars.forEach((v: any) => {
          const resolved = resolveVarietyHarvestAndStorage(
            p.name,
            v.value,
            v.attributes || {},
            p.harvestPeriod
          );
          const qty = Math.max(1, v.quantity !== undefined ? Number(v.quantity) : (v.attributes?.quantity !== undefined ? Number(v.attributes.quantity) : 1));
          const isTemp = Boolean(v.attributes?.isTemporary || v.attributes?.status === 'temporary');
          items.push({
            id: `${p.id}___${v.id || v.value}`,
            species: p.name,
            variety: v.value,
            displayName: `${p.name} - ${v.value}`,
            category: p.category,
            icon: p.icon,
            color: p.color,
            harvestMonths: resolved.harvestMonths,
            storageMonths: resolved.storageMonths,
            harvestSource: resolved.source,
            isManualHarvest: resolved.isManual,
            defaultHarvestMonths: resolved.defaultHarvestMonths,
            defaultStorageMonths: resolved.defaultStorageMonths,
            varietyConfigId: v.id,
            parentId: p.id,
            totalQuantity: qty,
            orchardCount,
            isTemporary: isTemp,
            status: isTemp ? 'temporary' : 'confirmed'
          });
        });
      } else {
        const resolved = resolveVarietyHarvestAndStorage(
          p.name,
          'Standard',
          undefined,
          p.harvestPeriod
        );
        items.push({
          id: `${p.id}___standard`,
          species: p.name,
          variety: 'Standard',
          displayName: `${p.name} - Standard`,
          category: p.category,
          icon: p.icon,
          color: p.color,
          harvestMonths: resolved.harvestMonths,
          storageMonths: resolved.storageMonths,
          harvestSource: resolved.source,
          isManualHarvest: resolved.isManual,
          defaultHarvestMonths: resolved.defaultHarvestMonths,
          defaultStorageMonths: resolved.defaultStorageMonths,
          parentId: p.id,
          totalQuantity: Math.max(1, orchardCount),
          orchardCount,
          isTemporary: false,
          status: 'confirmed'
        });
      }
    });

  return items;
}

// ============================================================================
// ORCHARD POLLINATION DATABASE & COMPATIBILITY / DISTANCE ANALYZER
// ============================================================================

export type PollinationFertility =
  | 'self_fertile'
  | 'partial'
  | 'self_sterile'
  | 'triploid_sterile_pollen'
  | 'female_needs_male'
  | 'male_pollinator';

export type BloomGroup = 1 | 2 | 3 | 4 | 5; // 1=Très précoce .. 5=Tardive

export type PollinationDistanceQuality = 'optimal' | 'good' | 'weak' | 'too_far';

export type PollinationDirection = 'mutual' | 'incoming' | 'outgoing' | 'incompatible';

export interface TreePollinationProfile {
  botanicalGroup: string;
  botanicalGroupLabel: string;
  speciesCanonical: string;
  varietyName: string;
  fertility: PollinationFertility;
  fertilityLabel: string;
  bloomRange: [BloomGroup, BloomGroup];
  bloomLabel: string;
  optimalDistanceCm: number;
  goodDistanceCm: number;
  maxDistanceCm: number;
  canGivePollen: boolean;
  needsCrossPollinator: boolean;
  isUnknownOrSeedlingVariety: boolean;
  goodPollinatorSuggestions: string[];
  source: 'curated' | 'catalog_attributes' | 'species_default';
  notes?: string;
}

export interface PollinationLinkAnalysis {
  otherTreeId: string;
  otherTree: any;
  otherProfile: TreePollinationProfile;
  direction: PollinationDirection;
  timingOverlap: 'exact' | 'adjacent' | 'incompatible';
  distanceCm: number;
  optimalDistanceCm: number;
  goodDistanceCm: number;
  maxDistanceCm: number;
  distanceQuality: PollinationDistanceQuality;
  distanceQualityLabel: string;
  /** Thickness in px on plan: thick when close/optimal, smoothly thinner as distance grows */
  strokeWidthPx: number;
  opacity: number;
  compatibilityScore: number; // 0..100 for sorting
  reason: string;
}

export interface OrchardTreePollinationAnalysis {
  targetTree: any;
  targetProfile: TreePollinationProfile;
  pollinatedBy: PollinationLinkAnalysis[]; // Trees that pollinate target (incoming + mutual)
  pollinates: PollinationLinkAnalysis[];   // Trees that target pollinates (outgoing + mutual)
  allCompatibleLinks: PollinationLinkAnalysis[]; // Unique links where direction !== 'incompatible'
  sameFamilyIncompatibles: PollinationLinkAnalysis[]; // Same botanical family but incompatible
}

export interface PollinationPairEdge {
  fromTree: any;
  toTree: any;
  fromProfile: TreePollinationProfile;
  toProfile: TreePollinationProfile;
  direction: 'mutual' | 'directed'; // 'directed' means fromTree -> toTree
  distanceCm: number;
  distanceQuality: PollinationDistanceQuality;
  strokeWidthPx: number;
  opacity: number;
  reason: string;
}

interface CuratedPollinationSpec {
  botanicalGroup?: string;
  fertility: PollinationFertility;
  bloomRange: [BloomGroup, BloomGroup];
  goodPollinators?: string[];
  incompatibleWith?: string[];
  notes?: string;
}

const BLOOM_GROUP_LABELS: Record<BloomGroup, string> = {
  1: 'Très précoce',
  2: 'Précoce',
  3: 'Mi-saison',
  4: 'Mi-tardive',
  5: 'Tardive',
};

function formatBloomLabel(range: [BloomGroup, BloomGroup]): string {
  if (range[0] === range[1]) return BLOOM_GROUP_LABELS[range[0]];
  return `${BLOOM_GROUP_LABELS[range[0]]} à ${BLOOM_GROUP_LABELS[range[1]].toLowerCase()}`;
}

const FERTILITY_LABELS: Record<PollinationFertility, string> = {
  self_fertile: 'Autofertile',
  partial: 'Partiellement autofertile',
  self_sterile: 'Autostérile (pollinisateur requis)',
  triploid_sterile_pollen: 'Triploïde (pollen stérile)',
  female_needs_male: 'Pied femelle (mâle requis)',
  male_pollinator: 'Pied mâle (pollinisateur pur)',
};

const CURATED_POLLINATION_VARIETIES: Record<string, CuratedPollinationSpec> = {
  // === POMMIERS ===
  'pommier___reinedesreinettes': {
    fertility: 'self_sterile',
    bloomRange: [2, 4],
    goodPollinators: ['Golden Delicious', 'Elstar', 'Cox’s Orange', 'Gala', 'Melrose'],
    notes: 'Pollinisateur universel de référence au verger (longue floraison).',
  },
  'pommier___golden': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Reine des Reinettes', 'Elstar', 'Gala', 'Granny Smith', 'Melrose', 'Topaz'],
    notes: 'Très bon pollinisateur diploïde pour la mi-saison et les variétés tardives.',
  },
  'pommier___goldendelicious': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Reine des Reinettes', 'Elstar', 'Gala', 'Granny Smith', 'Melrose', 'Topaz'],
    notes: 'Très bon pollinisateur diploïde pour la mi-saison et les variétés tardives.',
  },
  'pommier___elstar': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Golden Delicious', 'Reine des Reinettes', 'Gala', 'Cox’s Orange', 'Topaz'],
  },
  'pommier___gala': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Golden Delicious', 'Reine des Reinettes', 'Elstar', 'Granny Smith'],
  },
  'pommier___coxsorange': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Reine des Reinettes', 'Elstar', 'Golden Delicious', 'Melrose'],
    incompatibleWith: ['kiddsorangered'],
  },
  'pommier___melrose': {
    fertility: 'self_sterile',
    bloomRange: [4, 5],
    goodPollinators: ['Golden Delicious', 'Reine des Reinettes', 'Gloster', 'Topaz'],
  },
  'pommier___gloster': {
    fertility: 'self_sterile',
    bloomRange: [3, 5],
    goodPollinators: ['Golden Delicious', 'Elstar', 'Melrose', 'Topaz'],
  },
  'pommier___topaz': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Golden Delicious', 'Elstar', 'Reine des Reinettes', 'Ariane'],
  },
  'pommier___ariane': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Golden Delicious', 'Topaz', 'Gala', 'Reine des Reinettes'],
  },
  'pommier___grannysmith': {
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Golden Delicious', 'Gala', 'Reine des Reinettes'],
  },
  'pommier___reinetteclochardparthenay': {
    fertility: 'self_sterile',
    bloomRange: [4, 5],
    goodPollinators: ['Golden Delicious', 'Reine des Reinettes', 'Melrose'],
    notes: 'Floraison tardive échappant souvent aux gelées.',
  },
  'pommier___reinetteclochard': {
    fertility: 'self_sterile',
    bloomRange: [4, 5],
    goodPollinators: ['Golden Delicious', 'Reine des Reinettes', 'Melrose'],
  },
  'pommier___realedentraygue': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Reine des Reinettes', 'Golden Delicious', 'Reinette Clochard'],
  },
  'pommier___saintjeantransparenteblanche': {
    fertility: 'partial',
    bloomRange: [1, 2],
    goodPollinators: ['Reine des Reinettes', 'Idared', 'Astramel'],
    notes: 'Floraison précoce : la Reine des Reinettes assure un bon relais.',
  },
  'pommier___transparenteblanche': {
    fertility: 'partial',
    bloomRange: [1, 2],
    goodPollinators: ['Reine des Reinettes', 'Idared', 'Astramel'],
  },
  'pommier___saintjean': {
    fertility: 'partial',
    bloomRange: [1, 2],
    goodPollinators: ['Reine des Reinettes', 'Transparente Blanche'],
  },
  // Pommiers Triploïdes (pollen stérile)
  'pommier___belledeboskoop': {
    fertility: 'triploid_sterile_pollen',
    bloomRange: [2, 3],
    goodPollinators: ['Reine des Reinettes', 'Elstar', 'Golden Delicious', 'Cox’s Orange'],
    notes: 'Triploïde : pollen stérile (ne pollinise pas les autres), nécessite 1 à 2 diploïdes.',
  },
  'pommier___belleduboskoop': {
    fertility: 'triploid_sterile_pollen',
    bloomRange: [2, 3],
    goodPollinators: ['Reine des Reinettes', 'Elstar', 'Golden Delicious'],
    notes: 'Triploïde : pollen stérile (ne pollinise pas les autres).',
  },
  'pommier___canadagris': {
    fertility: 'triploid_sterile_pollen',
    bloomRange: [3, 4],
    goodPollinators: ['Reine des Reinettes', 'Golden Delicious', 'Elstar'],
    notes: 'Triploïde : pollen stérile (ne pollinise pas les autres).',
  },
  'pommier___jonagold': {
    fertility: 'triploid_sterile_pollen',
    bloomRange: [3, 4],
    goodPollinators: ['Elstar', 'Gala', 'Reine des Reinettes', 'Topaz'],
    incompatibleWith: ['golden', 'goldendelicious'],
    notes: 'Triploïde (issus de Golden) : pollen stérile, éviter Golden comme unique voisin.',
  },
  'pommier___chantecler': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Golden Delicious', 'Reine des Reinettes', 'Gala'],
  },

  // === POIRIERS & NASHIS ===
  'poirier___williams': {
    fertility: 'self_sterile',
    bloomRange: [2, 3],
    goodPollinators: ['Conférence', 'Doyenné du Comice', 'Louise Bonne', 'Beurré Hardy'],
  },
  'poirier___conference': {
    fertility: 'partial',
    bloomRange: [2, 4],
    goodPollinators: ['Williams', 'Doyenné du Comice', 'Beurré Hardy'],
    notes: 'Partiellement autofertile, mais rendement nettement supérieur avec Williams ou Comice.',
  },
  'poirier___doyenneducomice': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Conférence', 'Williams', 'Beurré Hardy', 'Passe-Crassane'],
  },
  'poirier___beurrehardy': {
    fertility: 'self_sterile',
    bloomRange: [3, 4],
    goodPollinators: ['Conférence', 'Williams', 'Doyenné du Comice'],
  },
  'poirier___louisebonne': {
    fertility: 'self_sterile',
    bloomRange: [2, 3],
    goodPollinators: ['Williams', 'Conférence', 'Beurré Hardy'],
  },
  'poirier___guyot': {
    fertility: 'partial',
    bloomRange: [2, 3],
    goodPollinators: ['Williams', 'Conférence'],
  },
  'nashi___hosui': {
    botanicalGroup: 'poirier_nashi',
    fertility: 'self_sterile',
    bloomRange: [2, 3],
    goodPollinators: ['Poirier Williams', 'Poirier Conférence', 'Nashi Chojuro', 'Nashi Nijisseiki'],
    notes: 'Compatible avec les poiriers européens de même floraison (Williams, Conférence).',
  },

  // === CERISIERS ===
  'cerisier___burlat': {
    botanicalGroup: 'cerisier_doux',
    fertility: 'self_sterile',
    bloomRange: [1, 2],
    goodPollinators: ['Napoléon', 'Van', 'Summit', 'Reverchon', 'Hedelfingen'],
    incompatibleWith: ['moreau'],
  },
  'cerisier___napoleon': {
    botanicalGroup: 'cerisier_doux',
    fertility: 'self_sterile',
    bloomRange: [2, 4],
    goodPollinators: ['Burlat', 'Van', 'Hedelfingen', 'Summit', 'Montmorency'],
    notes: 'Excellent pollinisateur pour de nombreux bigarreaux.',
  },
  'cerisier___van': {
    botanicalGroup: 'cerisier_doux',
    fertility: 'self_sterile',
    bloomRange: [2, 4],
    goodPollinators: ['Burlat', 'Napoléon', 'Summit', 'Hedelfingen'],
  },
  'cerisier___summit': {
    botanicalGroup: 'cerisier_doux',
    fertility: 'self_sterile',
    bloomRange: [2, 3],
    goodPollinators: ['Burlat', 'Van', 'Napoléon'],
  },
  'cerisier___hedelfingen': {
    botanicalGroup: 'cerisier_doux',
    fertility: 'self_sterile',
    bloomRange: [3, 5],
    goodPollinators: ['Napoléon', 'Van', 'Griotte de Montmorency'],
  },
  'cerisier___stella': {
    botanicalGroup: 'cerisier_doux',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Burlat', 'Napoléon', 'Van'],
    notes: 'Cerisier autofertile et très bon pollinisateur universel.',
  },
  'cerisier___lapins': {
    botanicalGroup: 'cerisier_doux',
    fertility: 'self_fertile',
    bloomRange: [2, 4],
    goodPollinators: ['Burlat', 'Napoléon', 'Van'],
  },
  'cerisier___montmorency': {
    botanicalGroup: 'cerisier_acide',
    fertility: 'self_fertile',
    bloomRange: [3, 5],
    goodPollinators: ['Napoléon', 'Hedelfingen'],
    notes: 'Griottier autofertile ; son pollen aide aussi les cerisiers doux tardifs.',
  },

  // === PRUNIERS / MIRABELLIERS / QUETSCHIERS / REINE-CLAUDE ===
  'prunier___mirabelledenancy': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Reine-Claude d’Oullins', 'Quetsche d’Alsace', 'Stanley', 'Reine-Claude Dorée'],
  },
  'mirabellier___denancy': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Reine-Claude d’Oullins', 'Quetsche d’Alsace', 'Stanley'],
  },
  'mirabellier___franc': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Reine-Claude d’Oullins', 'Quetsche d’Alsace'],
  },
  'mirabellier___aprimira': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Reine-Claude d’Oullins', 'Quetsche d’Alsace'],
  },
  'prunier___francaprimira': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Reine-Claude d’Oullins', 'Stanley'],
  },
  'prunier___reineclaudedoullins': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'self_fertile',
    bloomRange: [2, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Quetsche d’Alsace', 'Stanley'],
    notes: 'Autofertile et excellent pollinisateur pour Mirabelle et Reine-Claude Dorée.',
  },
  'reineclaude___doullins': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'self_fertile',
    bloomRange: [2, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Quetsche d’Alsace', 'Stanley'],
  },
  'prunier___quetschedalsace': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Reine-Claude d’Oullins', 'Stanley'],
  },
  'quetschier___dalsace': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Reine-Claude d’Oullins', 'Stanley'],
  },
  'prunier___quetschestanley': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Reine-Claude d’Oullins', 'Quetsche d’Alsace'],
    notes: 'Autofertile et bon pollinisateur de pruniers européens.',
  },
  'quetschier___stanley': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Reine-Claude d’Oullins', 'Quetsche d’Alsace'],
  },
  'prunier___belledelouvain': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Reine-Claude d’Oullins', 'Stanley', 'Opal'],
  },
  'quetschier___belledelouvain': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Reine-Claude d’Oullins', 'Stanley', 'Opal'],
  },
  'prunier___opal': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'self_fertile',
    bloomRange: [2, 3],
    goodPollinators: ['Reine-Claude d’Oullins', 'Belle de Louvain', 'Jubileum'],
  },
  'prunier___jubileum': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Opal', 'Stanley', 'Reine-Claude d’Oullins'],
  },
  'prunier___isabella': {
    botanicalGroup: 'prunier_europeen',
    fertility: 'partial',
    bloomRange: [3, 4],
    goodPollinators: ['Mirabelle de Nancy', 'Reine-Claude d’Oullins', 'Stanley'],
  },
  'prunier___kometa': {
    botanicalGroup: 'prunier_japonais',
    fertility: 'partial',
    bloomRange: [1, 2],
    goodPollinators: ['Pruniers japonais (Santa Rosa, Methley)', 'Aprikyra'],
    notes: 'Prunier myrobolan/japonais : floraison très précoce, peu synchrone avec les pruniers européens.',
  },
  'prunier___aprikyra': {
    botanicalGroup: 'prunier_japonais',
    fertility: 'self_fertile',
    bloomRange: [1, 2],
    goodPollinators: ['Kometa', 'Pluot Flavor Candy', 'Pruniers japonais'],
    notes: 'Hybride abricot × cerise-prune autofertile à floraison précoce.',
  },
  'prunier___pluotflavorcandy': {
    botanicalGroup: 'prunier_japonais',
    fertility: 'self_sterile',
    bloomRange: [1, 3],
    goodPollinators: ['Kometa', 'Aprikyra', 'Santa Rosa'],
    notes: 'Pluot (hybride japonais) : nécessite un prunier japonais ou myrobolan précoce.',
  },

  // === ABRICOTIERS & PÊCHERS & NECTARINIERS ===
  'abricotier___bergeron': {
    fertility: 'self_fertile',
    bloomRange: [4, 5],
    goodPollinators: ['Harcot', 'Goldcot', 'Polonais'],
  },
  'abricotier___goldcot': {
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Bergeron', 'Harcot'],
  },
  'abricotier___harcot': {
    fertility: 'partial',
    bloomRange: [2, 3],
    goodPollinators: ['Goldcot', 'Bergeron', 'Harlayne'],
  },
  'abricotier___harlayne': {
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Bergeron', 'Harcot'],
  },
  'pecher___benedicte': {
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Avalon Pride', 'Lord Napier'],
  },
  'pecher___avalonpride': {
    fertility: 'self_fertile',
    bloomRange: [2, 4],
    goodPollinators: ['Bénédicte', 'Lord Napier'],
  },
  'nectarinier___lordnapier': {
    fertility: 'self_fertile',
    bloomRange: [2, 4],
    goodPollinators: ['Bénédicte', 'Avalon Pride'],
  },

  // === KIWIS & KIWAÏS ===
  'kiwai___issai': {
    botanicalGroup: 'kiwai',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    goodPollinators: ['Autofertile (bonus avec un kiwaï mâle)'],
    notes: 'Seule grande variété de kiwaï autofertile ; donne aussi un peu de pollen aux femelles.',
  },
  'kiwai___ananasnaya': {
    botanicalGroup: 'kiwai',
    fertility: 'female_needs_male',
    bloomRange: [3, 4],
    goodPollinators: ['Kiwaï mâle (Weiki mâle / Nostino)', 'Issaï (partiel)'],
    notes: 'Pied femelle : nécessite un kiwaï mâle à moins de 15-20 m (Issaï peut dépanner partiellement).',
  },
  'kiwai___kensred': {
    botanicalGroup: 'kiwai',
    fertility: 'female_needs_male',
    bloomRange: [3, 4],
    goodPollinators: ['Kiwaï mâle (Weiki mâle / Nostino)', 'Issaï (partiel)'],
  },
  'kiwai___bingo': {
    botanicalGroup: 'kiwai',
    fertility: 'female_needs_male',
    bloomRange: [3, 4],
    goodPollinators: ['Kiwaï mâle (Weiki mâle / Nostino)', 'Issaï (partiel)'],
  },
  'kiwai___male': {
    botanicalGroup: 'kiwai',
    fertility: 'male_pollinator',
    bloomRange: [2, 4],
    notes: 'Pied mâle pollinisateur pour les kiwaïs femelles.',
  },
  'kiwi___hayward': {
    botanicalGroup: 'kiwi',
    fertility: 'female_needs_male',
    bloomRange: [3, 4],
    goodPollinators: ['Kiwi mâle Tomuri', 'Kiwi mâle Atlas'],
  },
  'kiwi___tomuri': {
    botanicalGroup: 'kiwi',
    fertility: 'male_pollinator',
    bloomRange: [3, 4],
  },
  'kiwi___solissimo': {
    botanicalGroup: 'kiwi',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
  },

  // === KAKIS ===
  'kaki___fuyu': {
    botanicalGroup: 'kaki',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    notes: 'Fructifie par parthénocarpie sans pollinisation obligatoire.',
  },
  'kaki___jiro': {
    botanicalGroup: 'kaki',
    fertility: 'self_fertile',
    bloomRange: [3, 4],
    notes: 'Fructifie sans pollinisateur.',
  },
};

function getSpeciesDefaultSpec(speciesCanonical: string): {
  botanicalGroup: string;
  botanicalGroupLabel: string;
  fertility: PollinationFertility;
  bloomRange: [BloomGroup, BloomGroup];
  optimalDistanceCm: number;
  goodDistanceCm: number;
  maxDistanceCm: number;
  goodPollinators: string[];
} {
  switch (speciesCanonical) {
    case 'pommier':
      return {
        botanicalGroup: 'pommier',
        botanicalGroupLabel: 'Pommiers (Malus)',
        fertility: 'self_sterile',
        bloomRange: [3, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 5000,
        goodPollinators: ['Reine des Reinettes', 'Golden Delicious', 'Elstar'],
      };
    case 'poirier':
    case 'nashi':
      return {
        botanicalGroup: 'poirier_nashi',
        botanicalGroupLabel: 'Poiriers & Nashis (Pyrus)',
        fertility: 'self_sterile',
        bloomRange: [2, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 5000,
        goodPollinators: ['Conférence', 'Williams', 'Doyenné du Comice'],
      };
    case 'cerisier':
      return {
        botanicalGroup: 'cerisier_doux',
        botanicalGroupLabel: 'Cerisiers (Prunus avium/cerasus)',
        fertility: 'self_sterile',
        bloomRange: [2, 3],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 5000,
        goodPollinators: ['Napoléon', 'Burlat', 'Van', 'Stella'],
      };
    case 'prunier':
    case 'quetschier':
    case 'mirabellier':
    case 'reineclaude':
      return {
        botanicalGroup: 'prunier_europeen',
        botanicalGroupLabel: 'Pruniers européens / Mirabelliers / Quetschiers',
        fertility: 'partial',
        bloomRange: [3, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 5000,
        goodPollinators: ['Reine-Claude d’Oullins', 'Mirabelle de Nancy', 'Quetsche Stanley'],
      };
    case 'pecher':
    case 'nectarinier':
    case 'brugnonier':
      return {
        botanicalGroup: 'pecher',
        botanicalGroupLabel: 'Pêchers / Nectariniers',
        fertility: 'self_fertile',
        bloomRange: [2, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 4500,
        goodPollinators: ['Autofertile (pollinisation croisée bénéfique)'],
      };
    case 'abricotier':
      return {
        botanicalGroup: 'abricotier',
        botanicalGroupLabel: 'Abricotiers',
        fertility: 'self_fertile',
        bloomRange: [2, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 4500,
        goodPollinators: ['Bergeron', 'Goldcot', 'Harcot'],
      };
    case 'asiminier':
      return {
        botanicalGroup: 'asiminier',
        botanicalGroupLabel: 'Asiminiers (Asimina triloba)',
        fertility: 'self_sterile',
        bloomRange: [3, 4],
        optimalDistanceCm: 800,
        goodDistanceCm: 1800,
        maxDistanceCm: 3000,
        goodPollinators: ['Un autre asiminier génétiquement distinct (semis ou autre variété)'],
      };
    case 'kiwai':
      return {
        botanicalGroup: 'kiwai',
        botanicalGroupLabel: 'Kiwaïs (Actinidia arguta)',
        fertility: 'female_needs_male',
        bloomRange: [3, 4],
        optimalDistanceCm: 800,
        goodDistanceCm: 1600,
        maxDistanceCm: 2800,
        goodPollinators: ['Kiwaï mâle (Weiki mâle)', 'Issaï'],
      };
    case 'kiwi':
      return {
        botanicalGroup: 'kiwi',
        botanicalGroupLabel: 'Kiwis (Actinidia deliciosa)',
        fertility: 'female_needs_male',
        bloomRange: [3, 4],
        optimalDistanceCm: 1000,
        goodDistanceCm: 2000,
        maxDistanceCm: 3500,
        goodPollinators: ['Kiwi mâle (Tomuri / Atlas)'],
      };
    case 'plaqueminier':
    case 'kaki':
      return {
        botanicalGroup: 'kaki',
        botanicalGroupLabel: 'Plaqueminiers / Kakis',
        fertility: 'self_fertile',
        bloomRange: [3, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 4500,
        goodPollinators: ['Parthénocarpique (fructifie seul)'],
      };
    case 'noisetier':
      return {
        botanicalGroup: 'noisetier',
        botanicalGroupLabel: 'Noisetiers (pollinisation par le vent)',
        fertility: 'self_sterile',
        bloomRange: [2, 4],
        optimalDistanceCm: 1800,
        goodDistanceCm: 3500,
        maxDistanceCm: 6000,
        goodPollinators: ['Autre variété de noisetier / noisetier sauvage'],
      };
    case 'noyer':
      return {
        botanicalGroup: 'noyer',
        botanicalGroupLabel: 'Noyers (pollinisation par le vent)',
        fertility: 'partial',
        bloomRange: [3, 4],
        optimalDistanceCm: 2500,
        goodDistanceCm: 5000,
        maxDistanceCm: 8000,
        goodPollinators: ['Autre noyer à floraison synchrone'],
      };
    case 'chataignier':
      return {
        botanicalGroup: 'chataignier',
        botanicalGroupLabel: 'Châtaigniers',
        fertility: 'self_sterile',
        bloomRange: [3, 4],
        optimalDistanceCm: 2000,
        goodDistanceCm: 4000,
        maxDistanceCm: 6500,
        goodPollinators: ['Autre variété de châtaignier'],
      };
    case 'amandier':
      return {
        botanicalGroup: 'amandier',
        botanicalGroupLabel: 'Amandiers',
        fertility: 'self_sterile',
        bloomRange: [2, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 5000,
        goodPollinators: ['Autre variété d’amandier'],
      };
    case 'olivier':
      return {
        botanicalGroup: 'olivier',
        botanicalGroupLabel: 'Oliviers',
        fertility: 'partial',
        bloomRange: [3, 4],
        optimalDistanceCm: 2000,
        goodDistanceCm: 4000,
        maxDistanceCm: 6500,
        goodPollinators: ['Autre variété d’olivier'],
      };
    case 'figuier':
      return {
        botanicalGroup: 'figuier',
        botanicalGroupLabel: 'Figuiers',
        fertility: 'self_fertile',
        bloomRange: [3, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 4500,
        goodPollinators: ['Autofertile (parthénocarpique)'],
      };
    case 'vigne':
      return {
        botanicalGroup: 'vigne',
        botanicalGroupLabel: 'Vignes',
        fertility: 'self_fertile',
        bloomRange: [3, 4],
        optimalDistanceCm: 1200,
        goodDistanceCm: 2500,
        maxDistanceCm: 4000,
        goodPollinators: ['Autofertile'],
      };
    case 'cognassier':
      return {
        botanicalGroup: 'cognassier',
        botanicalGroupLabel: 'Cognassiers',
        fertility: 'self_fertile',
        bloomRange: [3, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 4500,
        goodPollinators: ['Autofertile'],
      };
    case 'cassissier':
    case 'cassis':
    case 'casseille':
    case 'groseillier':
    case 'framboisier':
    case 'fraisier':
    case 'murier':
    case 'myrtillier':
      return {
        botanicalGroup: speciesCanonical === 'cassissier' || speciesCanonical === 'cassis' ? 'cassissier' : speciesCanonical,
        botanicalGroupLabel: `Petits fruits (${speciesCanonical})`,
        fertility: speciesCanonical === 'myrtillier' || speciesCanonical === 'cassissier' ? 'partial' : 'self_fertile',
        bloomRange: [2, 4],
        optimalDistanceCm: 800,
        goodDistanceCm: 1800,
        maxDistanceCm: 3000,
        goodPollinators: ['Croisement bénéfique entre variétés'],
      };
    default:
      return {
        botanicalGroup: speciesCanonical || 'autre',
        botanicalGroupLabel: speciesCanonical || 'Espèce fruitière',
        fertility: 'partial',
        bloomRange: [2, 4],
        optimalDistanceCm: 1500,
        goodDistanceCm: 3000,
        maxDistanceCm: 5000,
        goodPollinators: ['Autre variété de la même espèce'],
      };
  }
}

function getBotanicalGroupLabel(group: string, fallbackLabel: string): string {
  switch (group) {
    case 'pommier':
      return 'Pommiers (Malus)';
    case 'poirier_nashi':
      return 'Poiriers & Nashis (Pyrus)';
    case 'cerisier_doux':
      return 'Cerisiers doux (Bigarreaux / Guignes)';
    case 'cerisier_acide':
      return 'Cerisiers acides (Griottes)';
    case 'prunier_europeen':
      return 'Pruniers européens / Mirabelliers / Quetschiers';
    case 'prunier_japonais':
      return 'Pruniers japonais & Hybrides (Kometa / Pluot / Aprikyra)';
    case 'kiwai':
      return 'Kiwaïs (Actinidia arguta)';
    case 'kiwi':
      return 'Kiwis (Actinidia deliciosa)';
    case 'kaki':
      return 'Plaqueminiers / Kakis';
    default:
      return fallbackLabel;
  }
}

function normalizeRawVarietyText(variety?: string): string {
  if (!variety) return '';
  return String(variety)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’\-_\./\(\)\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSeedlingVarietyName(variety?: string): boolean {
  const rawNorm = normalizeRawVarietyText(variety);
  if (!rawNorm) return false;
  if (
    /\bgraines?\b/.test(rawNorm) ||
    /\bsemis\b/.test(rawNorm) ||
    /\bnoyaux?\b/.test(rawNorm) ||
    /\bsauvages?\b/.test(rawNorm) ||
    rawNorm === 'franc' ||
    /\bfranc de pied\b/.test(rawNorm) ||
    /\bissu (?:de|du|des) franc\b/.test(rawNorm) ||
    /\bnon greffee?s?\b/.test(rawNorm)
  ) {
    return true;
  }
  if (!/\bsans pepins?\b/.test(rawNorm) && /\bpepins?\b/.test(rawNorm)) {
    return true;
  }
  return false;
}

function isUnknownOrSeedlingVarietyName(variety?: string): boolean {
  const rawNorm = normalizeRawVarietyText(variety);
  if (!rawNorm) return true;
  if (isSeedlingVarietyName(variety)) return true;
  if (
    /\binconnue?s?\b/.test(rawNorm) ||
    /\bstandard\b/.test(rawNorm) ||
    /\ba determiner\b/.test(rawNorm) ||
    /\bnon identifiee?s?\b/.test(rawNorm) ||
    /\bindeterminee?s?\b/.test(rawNorm)
  ) {
    return true;
  }
  const compact = normalizeVarietyKey(variety);
  if (!compact) return true;
  return (
    compact === 'inconu' ||
    compact === 'standard' ||
    compact.startsWith('inconu')
  );
}

function lookupCuratedPollinationSpec(
  speciesCanonical: string,
  variety?: string
): CuratedPollinationSpec | null {
  if (!variety) return null;
  const varNorm = normalizeVarietyKey(variety);
  if (!varNorm) return null;

  const exactKey = `${speciesCanonical}___${varNorm}`;
  if (CURATED_POLLINATION_VARIETIES[exactKey]) {
    return CURATED_POLLINATION_VARIETIES[exactKey];
  }

  for (const [key, spec] of Object.entries(CURATED_POLLINATION_VARIETIES)) {
    const [kSpecies, kVar] = key.split('___');
    if (kSpecies !== speciesCanonical) {
      // Allow mirabellier / quetschier / reineclaude variants to match prunier entries seamlessly
      const samePlumFamily =
        ['prunier', 'quetschier', 'mirabellier', 'reineclaude'].includes(kSpecies) &&
        ['prunier', 'quetschier', 'mirabellier', 'reineclaude'].includes(speciesCanonical);
      if (!samePlumFamily) continue;
    }
    if (areVarietiesEquivalent(kVar, variety)) {
      return spec;
    }
  }

  return null;
}

function parsePollinationTextHints(text: string): {
  fertility?: PollinationFertility;
  bloomRange?: [BloomGroup, BloomGroup];
} {
  const norm = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  let fertility: PollinationFertility | undefined;
  if (norm.includes('triploid') || norm.includes('pollen sterile')) {
    fertility = 'triploid_sterile_pollen';
  } else if (norm.includes('pied male') || /\bmale\b/.test(norm)) {
    fertility = 'male_pollinator';
  } else if (norm.includes('pied femelle') || /\bfemelle\b/.test(norm)) {
    fertility = 'female_needs_male';
  } else if (norm.includes('partiellement autofertile')) {
    fertility = 'partial';
  } else if (norm.includes('autofertile')) {
    fertility = 'self_fertile';
  } else if (norm.includes('autosterile')) {
    fertility = 'self_sterile';
  }

  let bloomRange: [BloomGroup, BloomGroup] | undefined;
  if (norm.includes('floraison tres precoce') || norm.includes('tres precoce')) {
    bloomRange = [1, 2];
  } else if (norm.includes('floraison precoce') || norm.includes('precoce')) {
    bloomRange = [2, 3];
  } else if (norm.includes('floraison tardive') || norm.includes('tres tardive')) {
    bloomRange = [4, 5];
  } else if (norm.includes('floraison mi-tardive') || norm.includes('mi-tardive')) {
    bloomRange = [3, 4];
  } else if (norm.includes('floraison mi-saison') || norm.includes('mi-saison')) {
    bloomRange = [3, 3];
  }

  return { fertility, bloomRange };
}

export function getTreePollinationProfile(
  tree: any,
  config?: any[],
  encyclopedia?: any[]
): TreePollinationProfile {
  const rawSpecies = String(tree?.species || '').trim();
  const rawVariety = String(tree?.variety || '').trim();
  const speciesCanonical = normalizeSpeciesName(rawSpecies) || rawSpecies.toLowerCase();
  const defaults = getSpeciesDefaultSpec(speciesCanonical);
  const curated = lookupCuratedPollinationSpec(speciesCanonical, rawVariety);

  // Inspect catalog variety attributes + tree comments for explicit user hints
  let catalogTextHints = '';
  if (config && rawSpecies) {
    const speciesLower = rawSpecies.toLowerCase();
    const enc = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === speciesLower);
    const veg = config.find((c: any) => c.type === 'vegetable' && (c.value || '').toLowerCase().trim() === speciesLower);
    const parentIds = new Set([enc?.id, veg?.id].filter(Boolean));
    const varObj = config.find(
      (c: any) =>
        c.type === 'variety' &&
        (parentIds.size === 0 || parentIds.has(c.parentId)) &&
        areVarietiesEquivalent(c.value, rawVariety)
    );
    if (varObj?.attributes) {
      catalogTextHints = Object.values(varObj.attributes)
        .filter((v) => typeof v === 'string')
        .join(' ');
    }
  }
  const combinedHints = `${catalogTextHints} ${tree?.comments || ''} ${rawVariety}`;
  const parsedHints = parsePollinationTextHints(combinedHints);

  const fertility: PollinationFertility =
    curated?.fertility || parsedHints.fertility || defaults.fertility;
  const bloomRange: [BloomGroup, BloomGroup] =
    curated?.bloomRange || parsedHints.bloomRange || defaults.bloomRange;
  const botanicalGroup = curated?.botanicalGroup || defaults.botanicalGroup;
  const botanicalGroupLabel = getBotanicalGroupLabel(botanicalGroup, defaults.botanicalGroupLabel);

  const canGivePollen =
    fertility !== 'triploid_sterile_pollen' && fertility !== 'female_needs_male';
  const needsCrossPollinator =
    fertility === 'self_sterile' ||
    fertility === 'triploid_sterile_pollen' ||
    fertility === 'female_needs_male' ||
    fertility === 'partial';

  return {
    botanicalGroup,
    botanicalGroupLabel,
    speciesCanonical,
    varietyName: rawVariety || 'Standard / Inconnue',
    fertility,
    fertilityLabel: FERTILITY_LABELS[fertility],
    bloomRange,
    bloomLabel: formatBloomLabel(bloomRange),
    optimalDistanceCm: defaults.optimalDistanceCm,
    goodDistanceCm: defaults.goodDistanceCm,
    maxDistanceCm: defaults.maxDistanceCm,
    canGivePollen,
    needsCrossPollinator,
    isUnknownOrSeedlingVariety: isUnknownOrSeedlingVarietyName(rawVariety),
    goodPollinatorSuggestions: curated?.goodPollinators || defaults.goodPollinators,
    source: curated
      ? 'curated'
      : parsedHints.fertility || parsedHints.bloomRange
        ? 'catalog_attributes'
        : 'species_default',
    notes: curated?.notes,
  };
}

function areBotanicalGroupsCompatible(groupA: string, groupB: string): boolean {
  if (groupA === groupB) return true;
  // Sour cherries (cerisier_acide) cross-pollinate sweet cherries (cerisier_doux) when bloom overlaps
  if (
    (groupA === 'cerisier_doux' && groupB === 'cerisier_acide') ||
    (groupA === 'cerisier_acide' && groupB === 'cerisier_doux')
  ) {
    return true;
  }
  return false;
}

function computeBloomTimingOverlap(
  a: [BloomGroup, BloomGroup],
  b: [BloomGroup, BloomGroup]
): 'exact' | 'adjacent' | 'incompatible' {
  const overlapMin = Math.max(a[0], b[0]);
  const overlapMax = Math.min(a[1], b[1]);
  if (overlapMin <= overlapMax) return 'exact';
  const gap = overlapMin - overlapMax;
  if (gap <= 1) return 'adjacent';
  return 'incompatible';
}

function areCultivarsCrossIncompatible(
  profileA: TreePollinationProfile,
  profileB: TreePollinationProfile
): boolean {
  const specA = lookupCuratedPollinationSpec(profileA.speciesCanonical, profileA.varietyName);
  const specB = lookupCuratedPollinationSpec(profileB.speciesCanonical, profileB.varietyName);
  const normA = normalizeVarietyKey(profileA.varietyName);
  const normB = normalizeVarietyKey(profileB.varietyName);
  if (specA?.incompatibleWith?.some((k) => normB.includes(k) || k.includes(normB))) return true;
  if (specB?.incompatibleWith?.some((k) => normA.includes(k) || k.includes(normA))) return true;
  return false;
}

function computeDistanceDecayMetrics(
  distanceCm: number,
  profileA: TreePollinationProfile,
  profileB: TreePollinationProfile,
  timingOverlap: 'exact' | 'adjacent'
): {
  optimalDistanceCm: number;
  goodDistanceCm: number;
  maxDistanceCm: number;
  distanceQuality: PollinationDistanceQuality;
  distanceQualityLabel: string;
  strokeWidthPx: number;
  opacity: number;
} {
  const opt = Math.min(profileA.optimalDistanceCm, profileB.optimalDistanceCm);
  const good = Math.min(profileA.goodDistanceCm, profileB.goodDistanceCm);
  const max = Math.min(profileA.maxDistanceCm, profileB.maxDistanceCm);
  const timingFactor = timingOverlap === 'exact' ? 1 : 0.78;

  let distanceQuality: PollinationDistanceQuality;
  let distanceQualityLabel: string;
  let baseWidth: number;
  let baseOpacity: number;

  if (distanceCm <= opt) {
    const t = distanceCm / Math.max(1, opt);
    distanceQuality = 'optimal';
    distanceQualityLabel = 'Optimale';
    baseWidth = 6.0 - 1.5 * t; // 6.0 -> 4.5 px
    baseOpacity = 0.96 - 0.08 * t;
  } else if (distanceCm <= good) {
    const t = (distanceCm - opt) / Math.max(1, good - opt);
    distanceQuality = 'good';
    distanceQualityLabel = 'Bonne';
    baseWidth = 4.5 - 2.0 * t; // 4.5 -> 2.5 px
    baseOpacity = 0.88 - 0.16 * t;
  } else if (distanceCm <= max) {
    const t = (distanceCm - good) / Math.max(1, max - good);
    distanceQuality = 'weak';
    distanceQualityLabel = 'Limite';
    baseWidth = 2.5 - 1.5 * t; // 2.5 -> 1.0 px
    baseOpacity = 0.72 - 0.27 * t;
  } else {
    const over = Math.min(1, (distanceCm - max) / 3000);
    distanceQuality = 'too_far';
    distanceQualityLabel = 'Trop éloigné';
    baseWidth = Math.max(0.65, 1.0 - 0.35 * over);
    baseOpacity = Math.max(0.32, 0.44 - 0.12 * over);
  }

  return {
    optimalDistanceCm: opt,
    goodDistanceCm: good,
    maxDistanceCm: max,
    distanceQuality,
    distanceQualityLabel,
    strokeWidthPx: Number(Math.max(0.6, baseWidth * timingFactor).toFixed(2)),
    opacity: Number(Math.max(0.3, baseOpacity * (timingOverlap === 'exact' ? 1 : 0.88)).toFixed(2)),
  };
}

function evaluateDirectedPollination(
  donor: any,
  donorProfile: TreePollinationProfile,
  recipient: any,
  recipientProfile: TreePollinationProfile
): { canPollinate: boolean; reason?: string; timingOverlap: 'exact' | 'adjacent' | 'incompatible' } {
  if (!areBotanicalGroupsCompatible(donorProfile.botanicalGroup, recipientProfile.botanicalGroup)) {
    return { canPollinate: false, timingOverlap: 'incompatible', reason: 'Espèces différentes' };
  }

  if (recipientProfile.fertility === 'male_pollinator') {
    return {
      canPollinate: false,
      timingOverlap: 'exact',
      reason: 'Pied mâle (ne produit pas de fruits)',
    };
  }

  if (!donorProfile.canGivePollen) {
    return {
      canPollinate: false,
      timingOverlap: 'exact',
      reason:
        donorProfile.fertility === 'triploid_sterile_pollen'
          ? 'Pollen stérile (variété triploïde)'
          : 'Pied femelle (ne donne pas de pollen)',
    };
  }

  // Same clone check (if both trees carry the same named cultivar, they cannot cross-pollinate)
  if (
    !donorProfile.isUnknownOrSeedlingVariety &&
    !recipientProfile.isUnknownOrSeedlingVariety &&
    areVarietiesEquivalent(donor?.variety, recipient?.variety)
  ) {
    return {
      canPollinate: false,
      timingOverlap: 'exact',
      reason: 'Même variété (pollen identique)',
    };
  }

  if (areCultivarsCrossIncompatible(donorProfile, recipientProfile)) {
    return {
      canPollinate: false,
      timingOverlap: 'exact',
      reason: 'Variétés génétiquement inter-incompatibles',
    };
  }

  const timing = computeBloomTimingOverlap(donorProfile.bloomRange, recipientProfile.bloomRange);
  if (timing === 'incompatible') {
    return {
      canPollinate: false,
      timingOverlap: 'incompatible',
      reason: `Floraisons décalées (${donorProfile.bloomLabel} vs ${recipientProfile.bloomLabel})`,
    };
  }

  // Special case: kiwai Issaï only partially covers dioecious females compared to a true male
  if (
    donorProfile.botanicalGroup === 'kiwai' &&
    recipientProfile.fertility === 'female_needs_male' &&
    donorProfile.fertility === 'self_fertile'
  ) {
    return {
      canPollinate: true,
      timingOverlap: 'adjacent',
      reason: 'Pollinisation partielle (un kiwaï mâle reste conseillé)',
    };
  }

  const hasSeedlingSubject =
    isSeedlingVarietyName(donor?.variety) || isSeedlingVarietyName(recipient?.variety);

  return {
    canPollinate: true,
    timingOverlap: timing,
    reason:
      timing === 'adjacent'
        ? 'Floraisons partiellement décalées'
        : hasSeedlingSubject
          ? 'Compatible (sujets issus de semis, génétiquement distincts)'
          : donorProfile.isUnknownOrSeedlingVariety || recipientProfile.isUnknownOrSeedlingVariety
            ? 'Compatible (variété à confirmer)'
            : 'Floraisons synchrones',
  };
}

export function analyzeOrchardPollinationForTree(
  targetTree: any,
  allPlacedTrees: any[],
  config?: any[],
  encyclopedia?: any[]
): OrchardTreePollinationAnalysis {
  const targetProfile = getTreePollinationProfile(targetTree, config, encyclopedia);
  const targetX = Number(targetTree?.positionX) || 0;
  const targetY = Number(targetTree?.positionY) || 0;

  const pollinatedBy: PollinationLinkAnalysis[] = [];
  const pollinates: PollinationLinkAnalysis[] = [];
  const allCompatibleLinks: PollinationLinkAnalysis[] = [];
  const sameFamilyIncompatibles: PollinationLinkAnalysis[] = [];

  for (const other of allPlacedTrees) {
    if (!other || other.id === targetTree.id) continue;
    if (other.positionX === undefined || other.positionY === undefined) continue;

    const otherProfile = getTreePollinationProfile(other, config, encyclopedia);
    if (!areBotanicalGroupsCompatible(targetProfile.botanicalGroup, otherProfile.botanicalGroup)) {
      continue;
    }

    const ox = Number(other.positionX) || 0;
    const oy = Number(other.positionY) || 0;
    const distanceCm = Math.round(Math.hypot(ox - targetX, oy - targetY));

    const otherToTarget = evaluateDirectedPollination(other, otherProfile, targetTree, targetProfile);
    const targetToOther = evaluateDirectedPollination(targetTree, targetProfile, other, otherProfile);

    let direction: PollinationDirection = 'incompatible';
    if (otherToTarget.canPollinate && targetToOther.canPollinate) {
      direction = 'mutual';
    } else if (otherToTarget.canPollinate) {
      direction = 'incoming';
    } else if (targetToOther.canPollinate) {
      direction = 'outgoing';
    }

    const bestTiming: 'exact' | 'adjacent' | 'incompatible' =
      otherToTarget.timingOverlap === 'exact' || targetToOther.timingOverlap === 'exact'
        ? 'exact'
        : otherToTarget.timingOverlap === 'adjacent' || targetToOther.timingOverlap === 'adjacent'
          ? 'adjacent'
          : 'incompatible';

    const decay = computeDistanceDecayMetrics(
      distanceCm,
      targetProfile,
      otherProfile,
      bestTiming === 'incompatible' ? 'exact' : bestTiming
    );

    let reason = '';
    if (direction === 'mutual') {
      reason = bestTiming === 'adjacent' ? 'Mutuel (floraisons partiellement décalées)' : 'Pollinisation mutuelle';
    } else if (direction === 'incoming') {
      reason = `${other.variety || other.species} pollinise cet arbre (${targetToOther.reason || 'sens unique'})`;
    } else if (direction === 'outgoing') {
      reason = `Cet arbre pollinise ${other.variety || other.species} (${otherToTarget.reason || 'sens unique'})`;
    } else {
      reason = otherToTarget.reason || targetToOther.reason || 'Non compatible';
    }

    const timingBonus = bestTiming === 'exact' ? 20 : bestTiming === 'adjacent' ? 5 : 0;
    const distScore = Math.max(0, 80 - (distanceCm / Math.max(1, decay.maxDistanceCm)) * 65);
    const compatibilityScore = direction === 'incompatible' ? 0 : Math.round(distScore + timingBonus);

    const link: PollinationLinkAnalysis = {
      otherTreeId: other.id,
      otherTree: other,
      otherProfile,
      direction,
      timingOverlap: bestTiming,
      distanceCm,
      ...decay,
      compatibilityScore,
      reason,
    };

    if (direction === 'incompatible') {
      sameFamilyIncompatibles.push(link);
    } else {
      allCompatibleLinks.push(link);
      if (direction === 'mutual' || direction === 'incoming') {
        pollinatedBy.push(link);
      }
      if (direction === 'mutual' || direction === 'outgoing') {
        pollinates.push(link);
      }
    }
  }

  const sortFn = (a: PollinationLinkAnalysis, b: PollinationLinkAnalysis) =>
    a.distanceCm - b.distanceCm || b.compatibilityScore - a.compatibilityScore;

  pollinatedBy.sort(sortFn);
  pollinates.sort(sortFn);
  allCompatibleLinks.sort(sortFn);
  sameFamilyIncompatibles.sort((a, b) => a.distanceCm - b.distanceCm);

  return {
    targetTree,
    targetProfile,
    pollinatedBy,
    pollinates,
    allCompatibleLinks,
    sameFamilyIncompatibles,
  };
}

export function analyzeAllOrchardPollination(
  allPlacedTrees: any[],
  config?: any[],
  encyclopedia?: any[]
): PollinationPairEdge[] {
  const valid = allPlacedTrees.filter(
    (t) => t && t.positionX !== undefined && t.positionY !== undefined
  );
  const profiles = new Map<string, TreePollinationProfile>();
  valid.forEach((t) => {
    profiles.set(t.id, getTreePollinationProfile(t, config, encyclopedia));
  });

  const edges: PollinationPairEdge[] = [];
  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      const a = valid[i];
      const b = valid[j];
      const pA = profiles.get(a.id)!;
      const pB = profiles.get(b.id)!;
      if (!areBotanicalGroupsCompatible(pA.botanicalGroup, pB.botanicalGroup)) continue;

      const aToB = evaluateDirectedPollination(a, pA, b, pB);
      const bToA = evaluateDirectedPollination(b, pB, a, pA);
      if (!aToB.canPollinate && !bToA.canPollinate) continue;

      const distanceCm = Math.round(
        Math.hypot((Number(a.positionX) || 0) - (Number(b.positionX) || 0), (Number(a.positionY) || 0) - (Number(b.positionY) || 0))
      );

      const bestTiming: 'exact' | 'adjacent' =
        aToB.timingOverlap === 'exact' || bToA.timingOverlap === 'exact' ? 'exact' : 'adjacent';
      const decay = computeDistanceDecayMetrics(distanceCm, pA, pB, bestTiming);

      if (aToB.canPollinate && bToA.canPollinate) {
        edges.push({
          fromTree: a,
          toTree: b,
          fromProfile: pA,
          toProfile: pB,
          direction: 'mutual',
          distanceCm,
          distanceQuality: decay.distanceQuality,
          strokeWidthPx: decay.strokeWidthPx,
          opacity: decay.opacity,
          reason: bestTiming === 'adjacent' ? 'Mutuel (floraisons partiellement décalées)' : 'Mutuel',
        });
      } else if (aToB.canPollinate) {
        edges.push({
          fromTree: a,
          toTree: b,
          fromProfile: pA,
          toProfile: pB,
          direction: 'directed',
          distanceCm,
          distanceQuality: decay.distanceQuality,
          strokeWidthPx: decay.strokeWidthPx,
          opacity: decay.opacity,
          reason: `${a.variety || a.species} → ${b.variety || b.species}`,
        });
      } else if (bToA.canPollinate) {
        edges.push({
          fromTree: b,
          toTree: a,
          fromProfile: pB,
          toProfile: pA,
          direction: 'directed',
          distanceCm,
          distanceQuality: decay.distanceQuality,
          strokeWidthPx: decay.strokeWidthPx,
          opacity: decay.opacity,
          reason: `${b.variety || b.species} → ${a.variety || a.species}`,
        });
      }
    }
  }

  return edges;
}

export interface ExportPlantItem {
  id: string;
  configId?: string;
  encyclopediaId?: string;
  name: string;
  category: string;
  categories?: string[];
  sowingPeriod?: string;
  plantingPeriod?: string;
  harvestPeriod?: string;
  exposure?: string;
  waterNeeds?: string;
  spacing?: string;
  heightCm?: number;
  pricePerKg?: number;
  goodCompanions?: string[];
  badCompanions?: string[];
  tips?: string;
  trackPlantingDate?: boolean;
  allowOrchardPlacement?: boolean;
  color?: string;
  icon?: string;
  varieties?: Array<{
    id?: string;
    name: string;
    quantity?: number;
    attributes?: Record<string, any>;
  }>;
  orchardTreeCount?: number;
  totalCount?: number;
}

export interface ExportHealthItem {
  id?: string;
  name: string;
  type: string;
  symptoms?: string;
  solutions?: string[];
  prevention?: string;
  affectedPlants?: string[];
}

function escapeCsvValue(val: any, delimiter: string = ';'): string {
  if (val === null || val === undefined) return '';
  let str = String(val);
  if (str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(rows: string[][], delimiter: string = ';'): string {
  const csvContent = rows.map(row => row.map(cell => escapeCsvValue(cell, delimiter)).join(delimiter)).join('\r\n');
  return '\uFEFF' + csvContent;
}

function downloadBlob(
  blob: Blob,
  filename: string,
  description: string,
  mimeType: string,
  extension: string
) {
  if ('showSaveFilePicker' in window) {
    (window as any).showSaveFilePicker({
      suggestedName: filename,
      types: [{
        description,
        accept: { [mimeType]: [extension] },
      }],
    }).then(async (handle: any) => {
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
    }).catch((err: any) => {
      if (err.name === 'AbortError') return;
      fallbackDownload(blob, filename);
    });
    return;
  }

  fallbackDownload(blob, filename);
}

export function downloadFile(content: string, filename: string, mimeType: string = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const isJson = filename.endsWith('.json');
  downloadBlob(
    blob,
    filename,
    isJson ? 'Fichier JSON' : 'Fichier CSV',
    mimeType.split(';')[0] || (isJson ? 'application/json' : 'text/csv'),
    isJson ? '.json' : '.csv'
  );
}

function fallbackDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function parseNumericIfPlain(val: unknown): number | string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number') return Number.isFinite(val) ? val : '';
  const str = String(val).trim();
  if (!str) return '';
  // Match simple positive/negative integers or decimals (dot or comma) without units/extra text
  if (/^-?\d+([.,]\d+)?$/.test(str)) {
    const parsed = Number(str.replace(',', '.'));
    if (Number.isFinite(parsed)) return parsed;
  }
  return str;
}

function buildStyledWorksheet(rows: (string | number)[][]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(rows);

  if (rows.length > 0 && rows[0].length > 0) {
    const colCount = rows[0].length;
    const colWidths = Array.from({ length: colCount }, (_, colIdx) => {
      let maxLen = 10;
      const sampleLimit = Math.min(rows.length, 300);
      for (let r = 0; r < sampleLimit; r++) {
        const cell = rows[r]?.[colIdx];
        if (cell === null || cell === undefined) continue;
        const lines = String(cell).split(/\r?\n/);
        for (const line of lines) {
          if (line.length > maxLen) maxLen = line.length;
        }
      }
      return { wch: Math.min(Math.max(maxLen + 3, 12), 52) };
    });
    ws['!cols'] = colWidths;

    ws['!autofilter'] = {
      ref: XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: Math.max(rows.length - 1, 0), c: colCount - 1 },
      }),
    };
  }

  return ws;
}

function downloadWorkbook(wb: XLSX.WorkBook, filename: string) {
  const xlsxMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], { type: xlsxMime });
  downloadBlob(blob, filename, 'Classeur Excel (.xlsx)', xlsxMime, '.xlsx');
}

export function buildPlantsSummaryRows(plants: ExportPlantItem[]): (string | number)[][] {
  const headers = [
    'Nom de la plante',
    'Catégories',
    'Nombre de variétés',
    'Variétés répertoriées',
    'Total plants / exemplaires',
    'Période de semis',
    'Période de plantation',
    'Période de récolte',
    'Exposition',
    'Besoins en eau',
    'Espacement (cm)',
    'Hauteur adulte (cm)',
    'Prix estimé (€/kg)',
    'Bons compagnons',
    'Mauvais compagnons',
    'Conseils de culture',
    'Arbres au verger (nb)'
  ];

  const rows: (string | number)[][] = [headers];

  plants.forEach(plant => {
    const varietyNames = (plant.varieties || []).map(v => v.name).join(', ');
    const varietyCount = (plant.varieties || []).length;
    const categoriesLabel = plant.categories && plant.categories.length > 0
      ? plant.categories.join(', ')
      : (plant.category || '');

    rows.push([
      plant.name || '',
      categoriesLabel,
      varietyCount,
      varietyNames,
      plant.totalCount !== undefined ? plant.totalCount : '',
      plant.sowingPeriod || '',
      plant.plantingPeriod || '',
      plant.harvestPeriod || '',
      plant.exposure || '',
      plant.waterNeeds || '',
      parseNumericIfPlain(plant.spacing),
      plant.heightCm ? plant.heightCm : '',
      plant.pricePerKg ? plant.pricePerKg : '',
      (plant.goodCompanions || []).join(', '),
      (plant.badCompanions || []).join(', '),
      plant.tips || '',
      plant.orchardTreeCount || 0
    ]);
  });

  return rows;
}

export function generatePlantsSummaryCSV(
  plants: ExportPlantItem[],
  delimiter: string = ';'
): string {
  const rows = buildPlantsSummaryRows(plants).map(row =>
    row.map(cell => (cell === null || cell === undefined ? '' : String(cell)))
  );
  return buildCsv(rows, delimiter);
}

export function downloadPlantsSummaryXLSX(
  plants: ExportPlantItem[],
  filename: string
): void {
  const rows = buildPlantsSummaryRows(plants);
  const wb = XLSX.utils.book_new();
  const ws = buildStyledWorksheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Synthèse Plantes');
  downloadWorkbook(wb, filename);
}

export function buildPlantVarietiesDetailedRows(
  plants: ExportPlantItem[],
  attributeTypes: Array<{ id: string; value: string }> = []
): (string | number)[][] {
  const dynamicAttrHeaders = attributeTypes.map(at => at.value);

  const headers = [
    'Nom de la plante',
    'Catégories',
    'Nom de la variété',
    'Quantité',
    'Statut',
    'Date de plantation',
    'Emplacement terrain',
    'Porte-greffe',
    'Envergure variété (cm)',
    'Hauteur adulte variété (cm)',
    'Récolte variété',
    'Conservation variété',
    ...dynamicAttrHeaders,
    'Commentaire',
    'Période de semis',
    'Période de plantation',
    'Période de récolte (espèce)',
    'Exposition',
    'Besoins en eau',
    'Espacement espèce (cm)',
    'Hauteur adulte espèce (cm)',
    'Prix estimé (€/kg)',
    'Bons compagnons',
    'Mauvais compagnons',
    'Conseils de culture'
  ];

  const rows: (string | number)[][] = [headers];

  plants.forEach(plant => {
    const varieties = plant.varieties || [];
    const categoriesLabel = plant.categories && plant.categories.length > 0
      ? plant.categories.join(', ')
      : (plant.category || '');

    if (varieties.length === 0) {
      const attrValues = attributeTypes.map(() => '');
      const resolvedDefault = resolveVarietyHarvestAndStorage(
        plant.name,
        'Standard',
        undefined,
        plant.harvestPeriod
      );
      rows.push([
        plant.name || '',
        categoriesLabel,
        '(Toutes / Sans variété spécifique)',
        plant.totalCount !== undefined ? plant.totalCount : '',
        '',
        '',
        '',
        '',
        '',
        '',
        formatMonthRangeSummary(resolvedDefault.harvestMonths),
        formatMonthRangeSummary(resolvedDefault.storageMonths),
        ...attrValues,
        '',
        plant.sowingPeriod || '',
        plant.plantingPeriod || '',
        plant.harvestPeriod || '',
        plant.exposure || '',
        plant.waterNeeds || '',
        parseNumericIfPlain(plant.spacing),
        plant.heightCm ? plant.heightCm : '',
        plant.pricePerKg ? plant.pricePerKg : '',
        (plant.goodCompanions || []).join(', '),
        (plant.badCompanions || []).join(', '),
        plant.tips || ''
      ]);
    } else {
      varieties.forEach(v => {
        const attrValues = attributeTypes.map(at => {
          const val = v.attributes?.[at.id];
          return val ? String(val) : '';
        });

        const isTemporary = Boolean(v.attributes?.isTemporary || v.attributes?.status === 'temporary');
        const resolvedSchedule = resolveVarietyHarvestAndStorage(
          plant.name,
          v.name,
          v.attributes,
          plant.harvestPeriod
        );

        const plantingsList = getVarietyPlantings(v.attributes)
          .map((p, idx) => ({ ...p, num: idx + 1 }))
          .filter(p => p.datePlanted || p.dateUnknown || p.location || p.rootstock || p.spacingCm || p.heightCm);

        const formatEntryDate = (p: { datePlanted: string; dateUnknown?: boolean }) =>
          p.datePlanted || (p.dateUnknown ? 'Date inconnue' : '');

        const hasMulti = plantingsList.length > 1 || plantingsList.some(p => p.num > 1);

        const dateCell = hasMulti
          ? plantingsList.filter(p => p.datePlanted || p.dateUnknown).map(p => `#${p.num}: ${formatEntryDate(p)}`).join(' | ')
          : formatEntryDate(plantingsList[0] || { datePlanted: '' });

        const locationCell = hasMulti
          ? plantingsList.filter(p => p.location).map(p => `#${p.num}: ${p.location}`).join(' | ')
          : (plantingsList[0]?.location || '');

        const rootstockCell = hasMulti
          ? plantingsList.filter(p => p.rootstock).map(p => `#${p.num}: ${p.rootstock}`).join(' | ')
          : (plantingsList[0]?.rootstock || '');

        const varietySpacing = parsePositiveSpacingCm(v.attributes?.spacingCm ?? v.attributes?.spacing);
        const slotSpacings = plantingsList.filter(p => p.spacingCm);
        const spacingCell: string | number = slotSpacings.length > 0
          ? (hasMulti
              ? slotSpacings.map(p => `#${p.num}: ${p.spacingCm}`).join(' | ')
              : (slotSpacings[0].spacingCm ?? ''))
          : (varietySpacing ? varietySpacing : '');

        const varietyHeight = parsePositiveSpacingCm(v.attributes?.heightCm);
        const slotHeights = plantingsList.filter(p => p.heightCm);
        const heightCell: string | number = slotHeights.length > 0
          ? (hasMulti
              ? slotHeights.map(p => `#${p.num}: ${p.heightCm}`).join(' | ')
              : (slotHeights[0].heightCm ?? ''))
          : (varietyHeight ? varietyHeight : '');

        rows.push([
          plant.name || '',
          categoriesLabel,
          v.name || '',
          v.quantity !== undefined ? v.quantity : 1,
          isTemporary ? 'En projet (temporaire)' : 'Confirmée',
          dateCell,
          locationCell,
          rootstockCell,
          spacingCell,
          heightCell,
          formatMonthRangeSummary(resolvedSchedule.harvestMonths),
          formatMonthRangeSummary(resolvedSchedule.storageMonths),
          ...attrValues,
          v.attributes?.comment ? String(v.attributes.comment) : '',
          plant.sowingPeriod || '',
          plant.plantingPeriod || '',
          plant.harvestPeriod || '',
          plant.exposure || '',
          plant.waterNeeds || '',
          parseNumericIfPlain(plant.spacing),
          plant.heightCm ? plant.heightCm : '',
          plant.pricePerKg ? plant.pricePerKg : '',
          (plant.goodCompanions || []).join(', '),
          (plant.badCompanions || []).join(', '),
          plant.tips || ''
        ]);
      });
    }
  });

  return rows;
}

export function generatePlantVarietiesDetailedCSV(
  plants: ExportPlantItem[],
  attributeTypes: Array<{ id: string; value: string }> = [],
  delimiter: string = ';'
): string {
  const rows = buildPlantVarietiesDetailedRows(plants, attributeTypes).map(row =>
    row.map(cell => (cell === null || cell === undefined ? '' : String(cell)))
  );
  return buildCsv(rows, delimiter);
}

export function downloadPlantVarietiesDetailedXLSX(
  plants: ExportPlantItem[],
  attributeTypes: Array<{ id: string; value: string }> = [],
  filename: string
): void {
  const rows = buildPlantVarietiesDetailedRows(plants, attributeTypes);
  const wb = XLSX.utils.book_new();
  const ws = buildStyledWorksheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Détail Variétés');
  downloadWorkbook(wb, filename);
}

export function generateHealthIssuesCSV(
  healthIssues: ExportHealthItem[],
  delimiter: string = ';'
): string {
  const headers = [
    'Nom',
    'Type',
    'Symptômes & Identification',
    'Solutions Naturelles',
    'Prévention',
    'Plantes Sensibles'
  ];

  const rows: string[][] = [headers];

  healthIssues.forEach(item => {
    rows.push([
      item.name || '',
      item.type || '',
      item.symptoms || '',
      (item.solutions || []).join(', '),
      item.prevention || '',
      (item.affectedPlants || []).join(', ')
    ]);
  });

  return buildCsv(rows, delimiter);
}

export function generateCatalogJSON(
  plants: ExportPlantItem[],
  healthIssues: ExportHealthItem[] = [],
  attributeTypes: Array<{ id: string; value: string }> = []
): string {
  const enrichedPlants = plants.map(plant => ({
    ...plant,
    categories: plant.categories && plant.categories.length > 0 ? plant.categories : [plant.category].filter(Boolean),
    varieties: (plant.varieties || []).map(v => {
      const attrs = v.attributes || {};
      const namedAttributes: Record<string, string> = {};
      attributeTypes.forEach(at => {
        if (attrs[at.id] !== undefined && attrs[at.id] !== null && String(attrs[at.id]).trim() !== '') {
          namedAttributes[at.value] = String(attrs[at.id]);
        }
      });
      const resolvedSchedule = resolveVarietyHarvestAndStorage(
        plant.name,
        v.name,
        attrs,
        plant.harvestPeriod
      );
      const plantings = getVarietyPlantings(attrs);
      return {
        ...v,
        isTemporary: Boolean(attrs.isTemporary || attrs.status === 'temporary'),
        spacingCm: parsePositiveSpacingCm(attrs.spacingCm ?? attrs.spacing),
        heightCm: parsePositiveSpacingCm(attrs.heightCm),
        harvestMonths: resolvedSchedule.harvestMonths,
        harvestPeriodSummary: formatMonthRangeSummary(resolvedSchedule.harvestMonths),
        storageMonths: resolvedSchedule.storageMonths,
        storagePeriodSummary: formatMonthRangeSummary(resolvedSchedule.storageMonths),
        plantings,
        namedAttributes,
        comment: attrs.comment ? String(attrs.comment) : undefined,
        attributes: attrs,
      };
    }),
  }));

  const data = {
    exportedAt: new Date().toISOString(),
    version: '2.0',
    totalPlants: enrichedPlants.length,
    totalVarieties: enrichedPlants.reduce((acc, p) => acc + (p.varieties?.length || 0), 0),
    totalHealthIssues: healthIssues.length,
    attributeTypes,
    plants: enrichedPlants,
    healthIssues
  };

  return JSON.stringify(data, null, 2);
}
