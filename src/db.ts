import Dexie, { Table } from 'dexie';

export interface Season {
  id: string;
  name: string;
  startDate: string;
  endDate?: string;
}

export interface NoteUpdate {
  id: string;
  date: string; // YYYY-MM-DD (or ISO)
  text: string;
}

export interface Note {
  id: string;
  date: string;
  text: string;
  photos?: string[]; // base64
  publishToJournal?: boolean;
  successStatus?: 'none' | 'success' | 'failure';
  isSystemLog?: boolean;
  updates?: NoteUpdate[];
}

export interface HarvestEvent {
  id: string;
  date: string;
  quantity: number;
  unit: string; // 'kg', 'g', 'pièces'
  notes?: string;
}

export interface Seedling {
  id: string;
  vegetable: string;
  variety: string;
  origin?: string; // e.g., 'Semis', 'Bouturage', 'Marcottage', 'Division', 'Achat'
  dateSown: string;
  action?: string;
  dateTransplanted?: string;
  datePlanted?: string;
  state: string;
  location: string;
  comments: string;
  photo?: string; // base64
  isArchived: boolean;
  isDeleted: boolean;
  notes: Note[];
  harvests?: HarvestEvent[];
  success?: boolean;
  failureReason?: string;
  quantity?: number; // Sown quantity
  quantityTransplanted?: number;
  quantityPlanted?: number;
  quantityLostSown?: number;
  quantityLostTransplanted?: number;
  zoneId?: string;
  positions?: {x: number, y: number}[];
  salePrice?: number;
  saleComment?: string;
  isGlobalHarvestTracker?: boolean;
  seasonId?: string;
}

export interface SureCoteRecord {
  kind: 'border' | 'structDist' | 'treeDist' | 'align';
  key: string;
  mode?: 'edge' | 'center';
  distanceCm?: number;
}

export interface BorderHedgeSegment {
  id: string;
  edgeIndex: number;
  startCm: number;
  endCm: number;
  heightCm: number;
  name?: string;
  kind?: 'hedge' | 'wall' | 'trellis';
}

export interface Tree {
  id: string;
  terrainId: string;
  species: string;
  variety: string;
  datePlanted: string;
  comments: string;
  photo?: string; // base64
  positionX?: number; // grid x
  positionY?: number; // grid y
  spacing?: number; // wingspan in cm
  heightCm?: number; // mature height in cm (override)
  rotation?: number; // orientation in degrees clockwise (e.g. vine trellis axis)
  rootstock?: string;
  isLocked?: boolean;
  isDeleted: boolean;
  notes: Note[];
  status?: 'planned' | 'planted';
  expectedYield?: number;
  expectedYieldUnit?: string;
  harvestMonths?: number[];
  harvestPrecision?: 'month' | 'quinzaine';
  encyclopediaId?: string;
  varietyId?: string;
  sureCotes?: SureCoteRecord[];
}

export interface Structure {
  id: string;
  terrainId: string;
  zoneId?: string;
  name: string;
  type: string;
  positions: {x: number, y: number}[];
  width?: number;
  height?: number;
  heightCm?: number; // vertical mature height in cm
  isTranslucent?: boolean; // e.g. plastic/glass greenhouse allowing most light through
  isTunnelArch?: boolean; // half-circle tunnel profile (lower effective shadow reach at edges)
  isCircular?: boolean; // circular footprint (e.g. exclusion zone matching future tree canopy)
  rotation?: number; // degrees clockwise
  color?: string;
  icon?: string;
  isBackground?: boolean;
  shapePoints?: { x: number; y: number }[];
}

export interface JournalEntry {
  id: string;
  title?: string;
  description?: string;
  commentaire?: string;
  statut?: string;
  tags?: string[];
  date: string;
  content: string;
  photos?: string[]; // base64
  updates?: NoteUpdate[];
  isDeleted: boolean;
  seasonId?: string;
  successStatus?: 'none' | 'success' | 'failure';
  success?: boolean;
  failureReason?: string;
  weatherCondition?: string;
  temperature?: number;
  temperatureMin?: number;
  temperatureMax?: number;
  rainfall?: number;
}

export interface ConfigItem {
  id: string;
  type: 'vegetable' | 'variety' | 'state' | 'location' | 'zone' | 'terrain' | 'variety_option' | 'variety_attr_type' | 'rootstock' | 'setting' | 'expense_category' | 'category' | 'perpetual_task_category' | 'journal_tag' | 'weather_indicator' | 'custom_multiplication';
  value: string;
  parentId?: string; // e.g., vegetable id for a variety, or variety_attr_type id for a variety_option
  attributes?: any; // For variety details, zone dimensions, terrain dimensions, color/emoji
}

export interface BackupEntry {
  id: string;
  date: string;
  data: string; // JSON string
  type: 'auto' | 'manual';
  includePhotos?: boolean;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  dateCreated: string;
  dateDue?: string;
  dateCompleted?: string;
  isCompleted: boolean;
  priority: 'low' | 'medium' | 'high';
  type: 'manual' | 'automatic';
  seedlingId?: string;
  isDeleted: boolean;
  seasonId?: string;
}

export interface EncyclopediaEntry {
  id: string;
  name: string;
  category: string;
  categories?: string[];
  sowingPeriod: string;
  plantingPeriod: string;
  harvestPeriod: string;
  harvestMonths?: number[];
  exposure: 'Plein soleil' | 'Mi-ombre' | 'Ombre';
  waterNeeds: 'Faible' | 'Moyen' | 'Élevé';
  spacing: string;
  heightCm?: number;
  goodCompanions: string[];
  badCompanions: string[];
  tips: string;
  trackPlantingDate?: boolean;
  allowOrchardPlacement?: boolean;
  updatedAt: string;
  pricePerKg?: number;
  color?: string;
  icon?: string;
}

export interface HealthIssue {
  id: string;
  name: string;
  type: 'Ravageur' | 'Maladie' | 'Carence';
  symptoms: string;
  solutions: string[];
  prevention: string;
  affectedPlants: string[];
  updatedAt: string;
}

export interface Expense {
  id: string;
  date: string;
  category: string; // e.g., 'Graines', 'Terreau', 'Outils', 'Eau', 'Autre'
  amount: number;
  description: string;
  seasonId?: string;
}

export interface PerpetualTask {
  id: string;
  userId?: string;
  title: string; // e.g. "Bouturage du groseillier"
  plant?: string; // e.g. "Groseillier"
  category: 'multiplication' | 'sowing' | 'planting' | 'pruning' | 'treatment' | 'harvest' | 'maintenance' | 'other';
  month: number; // 1 to 12 (1 = Janvier ... 12 = Décembre) - Mois de départ ou mois unique
  period: 'debut' | 'mi' | 'fin' | 'mois_entier'; // Début (1-10), Mi (11-20), Fin (21-31), Tout le mois
  endMonth?: number; // 1 to 12 - Mois de fin (si période étalée sur plusieurs mois)
  endPeriod?: 'debut' | 'mi' | 'fin' | 'mois_entier'; // Début, Mi, Fin, Tout le mois
  optimalMonth?: number; // 1 to 12 - Mois idéal / optimal (optionnel)
  optimalPeriod?: 'debut' | 'mi' | 'fin' | 'mois_entier';
  description?: string;
  photos?: string[];
  sourceNoteDate?: string; // Date when gesture was validated / observed
  sourceNoteId?: string; // Reference to journal or seedling note
  isDeleted: boolean;
  createdAt: string;
}

interface FakeTable<T, Key> {
  toArray: () => Promise<T[]>;
  filter: (fn: (item: T) => boolean) => FakeTable<T, Key>;
  where: (field: string) => {
    equals: (val: any) => {
      toArray: () => Promise<T[]>;
      first: () => Promise<T | undefined>;
      and: (fn: (item: T) => boolean) => {
        first: () => Promise<T | undefined>;
      };
      sortBy: (sortField: string) => Promise<T[]>;
    }
  };
  add: (data: Partial<T>) => Promise<Key>;
  put: (data: Partial<T>) => Promise<Key>;
  update: (id: Key, data: Partial<T>) => Promise<any>;
  delete: (id: Key) => Promise<void>;
  get: (id: Key) => Promise<T | undefined>;
  clear: () => Promise<void>;
  bulkDelete: (ids: Key[]) => Promise<void>;
  bulkAdd: (items: Partial<T>[]) => Promise<void>;
  bulkPut: (items: Partial<T>[]) => Promise<void>;
  count: () => Promise<number>;
}

export const db = {
  seasons: createFirebaseTable<Season, string>('seasons'),
  seedlings: createFirebaseTable<Seedling, string>('seedlings'),
  journal: createFirebaseTable<JournalEntry, string>('journal'),
  config: createFirebaseTable<ConfigItem, string>('config'),
  trees: createFirebaseTable<Tree, string>('trees'),
  structures: createFirebaseTable<Structure, string>('structures'),
  tasks: createFirebaseTable<Task, string>('tasks'),
  encyclopedia: createFirebaseTable<EncyclopediaEntry, string>('encyclopedia'),
  healthIssues: createFirebaseTable<HealthIssue, string>('healthIssues'),
  expenses: createFirebaseTable<Expense, string>('expenses'),
  backups: createFirebaseTable<BackupEntry, string>('backups'),
  perpetualTasks: createFirebaseTable<PerpetualTask, string>('perpetualTasks'),
  transaction: async (mode: string, tables: any, callback: () => Promise<void>) => {
    // Just execute the callback. We don't support real transactions here for simplicity.
    await callback();
  },
  on: (event: string, callback: () => void) => {
    // ignore
  }
};

function createFirebaseTable<T, Key>(collectionName: string): FakeTable<T, Key> {
  return {
    toArray: async () => {
      const { fb } = await import('./hooks/useFirebaseData');
      return await fb.getAll<T>(collectionName);
    },
    filter: (fn: any) => ({
      ...createFirebaseTable<T, Key>(collectionName),
      toArray: async () => {
        const { fb } = await import('./hooks/useFirebaseData');
        const all = await fb.getAll<T>(collectionName);
        return all.filter(fn);
      }
    }),
    where: (field: string) => ({
      equals: (val: any) => ({
        toArray: async () => {
          const { fb } = await import('./hooks/useFirebaseData');
          const all = await fb.getAll<T>(collectionName);
          return all.filter((x:any) => x[field] === val);
        },
        first: async () => {
          const { fb } = await import('./hooks/useFirebaseData');
          const all = await fb.getAll<T>(collectionName);
          return all.find((x:any) => x[field] === val);
        },
        and: (fn: any) => ({
          first: async () => {
            const { fb } = await import('./hooks/useFirebaseData');
            const all = await fb.getAll<T>(collectionName);
            return all.filter((x:any) => x[field] === val).find(fn);
          }
        }),
        sortBy: async (sortField: string) => {
          const { fb } = await import('./hooks/useFirebaseData');
          const all = await fb.getAll<T>(collectionName);
          return all.filter((x:any) => x[field] === val).sort((a:any, b:any) => String(a[sortField]).localeCompare(String(b[sortField])));
        }
      })
    }),
    add: async (data: any) => {
      const { fb } = await import('./hooks/useFirebaseData');
      return await fb.add(collectionName, data) as any;
    },
    put: async (data: any) => {
      const { fb } = await import('./hooks/useFirebaseData');
      return await fb.put(collectionName, data) as any;
    },
    update: async (id: Key, data: any) => {
      const { fb } = await import('./hooks/useFirebaseData');
      return await fb.update(collectionName, id as any, data);
    },
    delete: async (id: Key) => {
      const { fb } = await import('./hooks/useFirebaseData');
      return await fb.delete(collectionName, id as any);
    },
    get: async (id: Key) => {
      const { fb } = await import('./hooks/useFirebaseData');
      return await fb.get<T>(collectionName, id as any);
    },
    clear: async () => {
      const { fb, getFirebaseQuotaStats } = await import('./hooks/useFirebaseData');
      const quotaExceeded = getFirebaseQuotaStats().isQuotaExceeded;
      const all = await fb.getAll<T>(collectionName, !quotaExceeded);
      const ids = all.map((item: any) => item?.id).filter((id: any) => id !== undefined && id !== null).map(String);
      if (ids.length > 0) {
        await fb.batchDelete(collectionName, ids);
      }
    },
    bulkDelete: async (ids: Key[]) => {
      const { fb } = await import('./hooks/useFirebaseData');
      const validIds = (ids || []).filter(id => id !== undefined && id !== null).map(String);
      if (validIds.length > 0) {
        await fb.batchDelete(collectionName, validIds);
      }
    },
    bulkAdd: async (items: any[]) => {
      const { fb } = await import('./hooks/useFirebaseData');
      if (!items || items.length === 0) return;
      const prepared = items.map(item => ({ ...item, id: item?.id ?? crypto.randomUUID() }));
      await fb.batchPut(collectionName, prepared);
    },
    bulkPut: async (items: any[]) => {
      const { fb } = await import('./hooks/useFirebaseData');
      if (!items || items.length === 0) return;
      await fb.batchPut(collectionName, items);
    },
    count: async () => {
      const { fb } = await import('./hooks/useFirebaseData');
      const all = await fb.getAll(collectionName);
      return all.length;
    }
  };
}
