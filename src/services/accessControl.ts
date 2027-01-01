import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
} from 'firebase/firestore';
import { auth, dbFirebase } from '../firebase';

export const OWNER_EMAIL = 'fdeleflie@gmail.com';
export const LEGACY_MEMBER_EMAIL = 'kdeleflie@gmail.com';

export type AccessRole = 'readonly' | 'full';

export type ShareableMenuId =
  | 'plan-verger'
  | 'plan-potager'
  | 'encyclopedia'
  | 'journal'
  | 'seedlings'
  | 'calendar'
  | 'harvests'
  | 'dashboard'
  | 'tasks'
  | 'weather';

export interface Orchard3DPreset {
  open3D?: boolean;
  season?: 'spring' | 'summer' | 'autumn' | 'winter';
  growthMode?: 'adult' | 'young';
  showLabels?: boolean;
  showVarieties?: boolean;
  showCatalogRings?: boolean;
  showLegend?: boolean;
  cameraMode?: 'orbit' | 'walk';
}

export interface AccessGrant {
  id: string;
  email: string;
  label?: string;
  role: AccessRole;
  active: boolean;
  allowedMenus: ShareableMenuId[];
  defaultView?: ShareableMenuId;
  orchard3DPreset?: Orchard3DPreset;
  ownerUid: string;
  updatedAt: string;
}

export interface ShareableMenuMeta {
  id: ShareableMenuId;
  label: string;
  description: string;
}

export const SHAREABLE_MENUS: ShareableMenuMeta[] = [
  {
    id: 'plan-verger',
    label: 'Plan · Verger (2D & 3D)',
    description: 'Plan du verger, fiches des arbres et visite 3D interactive',
  },
  {
    id: 'plan-potager',
    label: 'Plan · Potager',
    description: 'Planches de culture et emplacements des semis',
  },
  {
    id: 'encyclopedia',
    label: 'Catalogue des Plantes',
    description: 'Variétés, caractéristiques, porte-greffes et fiches plantes',
  },
  {
    id: 'journal',
    label: 'Journal de bord',
    description: 'Observations et notes du jardin',
  },
  {
    id: 'seedlings',
    label: 'Mes Semis',
    description: 'Liste et suivi des semis (sans modification)',
  },
  {
    id: 'calendar',
    label: 'Calendriers',
    description: 'Agenda, gestes perpétuels, multiplications et récoltes',
  },
  {
    id: 'harvests',
    label: 'Récoltes',
    description: 'Historique et totaux des récoltes',
  },
  {
    id: 'dashboard',
    label: 'Tableau de bord',
    description: 'Vue synthétique du jardin',
  },
  {
    id: 'tasks',
    label: 'Tâches',
    description: 'Consultation des tâches prévues',
  },
  {
    id: 'weather',
    label: 'Météo',
    description: 'Prévisions et historique météo',
  },
];

export const ALL_SHAREABLE_MENU_IDS: ShareableMenuId[] = SHAREABLE_MENUS.map((m) => m.id);

export const DEFAULT_READONLY_MENUS: ShareableMenuId[] = [
  'plan-verger',
  'plan-potager',
  'encyclopedia',
  'journal',
  'seedlings',
  'calendar',
  'harvests',
  'dashboard',
  'tasks',
  'weather',
];

const ALL_SHAREABLE_SET = new Set<string>(ALL_SHAREABLE_MENU_IDS);

export function normalizeEmail(raw: string | null | undefined): string {
  return String(raw || '').trim().toLowerCase();
}

export function isValidInviteEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  return email.length >= 5 && email.length <= 160 && /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(email);
}

export function sanitizeAllowedMenus(menus: unknown): ShareableMenuId[] {
  if (!Array.isArray(menus)) return [];
  const valid: ShareableMenuId[] = [];
  const seen = new Set<string>();
  for (const item of menus) {
    if (typeof item === 'string' && ALL_SHAREABLE_SET.has(item) && !seen.has(item)) {
      seen.add(item);
      valid.push(item as ShareableMenuId);
    }
  }
  return valid;
}

export interface ParsedShareUrlPreset {
  hasShareParams: boolean;
  view?: ShareableMenuId;
  orchard3DPreset?: Orchard3DPreset;
}

export function parseShareParamsFromUrl(search: string = typeof window !== 'undefined' ? window.location.search : ''): ParsedShareUrlPreset {
  try {
    const params = new URLSearchParams(search);
    const viewParam = params.get('view');
    const open3dParam = params.get('3d');
    const seasonParam = params.get('season');
    const growthParam = params.get('growth');
    const speciesParam = params.get('species');
    const varietiesParam = params.get('varieties');
    const ringsParam = params.get('rings');
    const legendParam = params.get('legend');
    const modeParam = params.get('mode');

    const validView =
      viewParam && ALL_SHAREABLE_SET.has(viewParam)
        ? (viewParam as ShareableMenuId)
        : undefined;

    const hasAny3DParam =
      open3dParam !== null ||
      seasonParam !== null ||
      growthParam !== null ||
      speciesParam !== null ||
      varietiesParam !== null ||
      ringsParam !== null ||
      legendParam !== null ||
      modeParam !== null;

    if (!validView && !hasAny3DParam) {
      return { hasShareParams: false };
    }

    const preset: Orchard3DPreset = {};
    if (open3dParam === '1' || open3dParam === 'true') preset.open3D = true;
    else if (open3dParam === '0' || open3dParam === 'false') preset.open3D = false;

    if (seasonParam === 'spring' || seasonParam === 'summer' || seasonParam === 'autumn' || seasonParam === 'winter') {
      preset.season = seasonParam;
    }
    if (growthParam === 'adult' || growthParam === 'young') {
      preset.growthMode = growthParam;
    }
    if (speciesParam === '1' || speciesParam === 'true') preset.showLabels = true;
    else if (speciesParam === '0' || speciesParam === 'false') preset.showLabels = false;

    if (varietiesParam === '1' || varietiesParam === 'true') preset.showVarieties = true;
    else if (varietiesParam === '0' || varietiesParam === 'false') preset.showVarieties = false;

    if (ringsParam === '1' || ringsParam === 'true') preset.showCatalogRings = true;
    else if (ringsParam === '0' || ringsParam === 'false') preset.showCatalogRings = false;

    if (legendParam === '1' || legendParam === 'true') preset.showLegend = true;
    else if (legendParam === '0' || legendParam === 'false') preset.showLegend = false;

    if (modeParam === 'orbit' || modeParam === 'walk') {
      preset.cameraMode = modeParam;
    }

    return {
      hasShareParams: true,
      view: validView || (preset.open3D ? 'plan-verger' : undefined),
      orchard3DPreset: hasAny3DParam ? preset : undefined,
    };
  } catch {
    return { hasShareParams: false };
  }
}

export function buildShareLink(options: {
  view?: ShareableMenuId;
  orchard3DPreset?: Orchard3DPreset;
}): string {
  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '/';
  const params = new URLSearchParams();
  if (options.view) {
    params.set('view', options.view);
  }
  const p = options.orchard3DPreset;
  if (p && (options.view === 'plan-verger' || p.open3D)) {
    if (p.open3D) params.set('3d', '1');
    if (p.season) params.set('season', p.season);
    if (p.growthMode) params.set('growth', p.growthMode);
    if (typeof p.showLabels === 'boolean') params.set('species', p.showLabels ? '1' : '0');
    if (typeof p.showVarieties === 'boolean') params.set('varieties', p.showVarieties ? '1' : '0');
    if (typeof p.showCatalogRings === 'boolean') params.set('rings', p.showCatalogRings ? '1' : '0');
    if (typeof p.showLegend === 'boolean') params.set('legend', p.showLegend ? '1' : '0');
    if (p.cameraMode && p.cameraMode !== 'orbit') params.set('mode', p.cameraMode);
  }
  const qs = params.toString();
  return qs ? `${baseUrl}?${qs}` : baseUrl;
}

function logAccessFirestoreError(error: unknown, operationType: string, path: string): never {
  const info = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
    },
  };
  console.error('Firestore Error:', JSON.stringify(info));
  throw new Error(JSON.stringify(info));
}

export async function fetchAccessGrantForEmail(email: string): Promise<AccessGrant | null> {
  const normalized = normalizeEmail(email);
  if (!isValidInviteEmail(normalized)) return null;
  const path = `access_grants/${normalized}`;
  try {
    const snap = await getDoc(doc(dbFirebase, 'access_grants', normalized));
    if (!snap.exists()) return null;
    const data = snap.data() as AccessGrant;
    return {
      ...data,
      id: snap.id,
      email: normalizeEmail(data.email || snap.id),
      role: data.role === 'full' ? 'full' : 'readonly',
      active: data.active !== false,
      allowedMenus: sanitizeAllowedMenus(data.allowedMenus),
    };
  } catch (err) {
    logAccessFirestoreError(err, 'get', path);
  }
}

export async function fetchAllAccessGrants(): Promise<AccessGrant[]> {
  const path = 'access_grants';
  try {
    const q = query(collection(dbFirebase, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as AccessGrant;
      return {
        ...data,
        id: d.id,
        email: normalizeEmail(data.email || d.id),
        role: data.role === 'full' ? 'full' : 'readonly',
        active: data.active !== false,
        allowedMenus: sanitizeAllowedMenus(data.allowedMenus),
      };
    });
  } catch (err) {
    logAccessFirestoreError(err, 'list', path);
  }
}

export async function saveAccessGrant(grant: {
  email: string;
  label?: string;
  role: AccessRole;
  active: boolean;
  allowedMenus: ShareableMenuId[];
  defaultView?: ShareableMenuId;
  orchard3DPreset?: Orchard3DPreset;
  ownerUid: string;
}): Promise<AccessGrant> {
  const normalized = normalizeEmail(grant.email);
  if (!isValidInviteEmail(normalized)) {
    throw new Error('Adresse e-mail Google invalide.');
  }
  const cleanMenus = sanitizeAllowedMenus(grant.allowedMenus);
  const payload: AccessGrant = {
    id: normalized,
    email: normalized,
    role: grant.role === 'full' ? 'full' : 'readonly',
    active: Boolean(grant.active),
    allowedMenus: cleanMenus,
    ownerUid: grant.ownerUid,
    updatedAt: new Date().toISOString(),
  };

  const trimmedLabel = String(grant.label || '').trim().slice(0, 80);
  if (trimmedLabel) payload.label = trimmedLabel;
  if (grant.defaultView && ALL_SHAREABLE_SET.has(grant.defaultView)) {
    payload.defaultView = grant.defaultView;
  }
  if (grant.orchard3DPreset) {
    payload.orchard3DPreset = {
      open3D: Boolean(grant.orchard3DPreset.open3D),
      season: grant.orchard3DPreset.season || 'summer',
      growthMode: grant.orchard3DPreset.growthMode || 'adult',
      showLabels: Boolean(grant.orchard3DPreset.showLabels),
      showVarieties: Boolean(grant.orchard3DPreset.showVarieties),
      showCatalogRings: Boolean(grant.orchard3DPreset.showCatalogRings),
      showLegend: Boolean(grant.orchard3DPreset.showLegend),
      cameraMode: grant.orchard3DPreset.cameraMode === 'walk' ? 'walk' : 'orbit',
    };
  }

  const path = `access_grants/${normalized}`;
  try {
    await setDoc(doc(dbFirebase, 'access_grants', normalized), payload);
    return payload;
  } catch (err) {
    logAccessFirestoreError(err, 'write', path);
  }
}

export async function removeAccessGrant(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  if (!isValidInviteEmail(normalized)) return;
  const path = `access_grants/${normalized}`;
  try {
    await deleteDoc(doc(dbFirebase, 'access_grants', normalized));
  } catch (err) {
    logAccessFirestoreError(err, 'delete', path);
  }
}

export async function fetchOwnerShareUid(): Promise<string | null> {
  const path = 'public_shares/fdeleflie';
  try {
    const snap = await getDoc(doc(dbFirebase, 'public_shares', 'fdeleflie'));
    if (!snap.exists()) return null;
    const uid = snap.data()?.uid;
    return typeof uid === 'string' && uid.trim() ? uid.trim() : null;
  } catch (err) {
    logAccessFirestoreError(err, 'get', path);
  }
}

export async function ensureOwnerBootstrapAndKdeleflieGrant(ownerUid: string): Promise<void> {
  const sharePath = 'public_shares/fdeleflie';
  const lsKey = `potager_owner_access_boot_${ownerUid}`;
  try {
    if (localStorage.getItem(lsKey) === 'v1') return;
  } catch {}

  let shareSnapData: Record<string, any> | null = null;
  try {
    const shareRef = doc(dbFirebase, 'public_shares', 'fdeleflie');
    const shareSnap = await getDoc(shareRef);
    if (!shareSnap.exists()) {
      await setDoc(shareRef, {
        uid: ownerUid,
        kdeleflieSeeded: true,
        updatedAt: new Date().toISOString(),
      });
    } else {
      shareSnapData = shareSnap.data() || {};
    }
  } catch (err) {
    console.warn(`Could not read/init ${sharePath}:`, err);
    return;
  }

  const alreadySeeded = Boolean(shareSnapData?.kdeleflieSeeded);
  if (!alreadySeeded) {
    try {
      const kdeRef = doc(dbFirebase, 'access_grants', LEGACY_MEMBER_EMAIL);
      const kdeSnap = await getDoc(kdeRef);
      if (!kdeSnap.exists()) {
        await saveAccessGrant({
          email: LEGACY_MEMBER_EMAIL,
          role: 'readonly',
          active: true,
          allowedMenus: DEFAULT_READONLY_MENUS,
          ownerUid,
        });
      }
      await setDoc(
        doc(dbFirebase, 'public_shares', 'fdeleflie'),
        {
          uid: ownerUid,
          kdeleflieSeeded: true,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Could not seed default kdeleflie readonly grant:', err);
      return;
    }
  }

  try {
    localStorage.setItem(lsKey, 'v1');
  } catch {}
}

export function isViewAllowedForAccess(
  viewId: string,
  options: {
    isOwner: boolean;
    role: AccessRole;
    allowedMenus: ShareableMenuId[];
  }
): boolean {
  if (options.isOwner) return true;

  if (options.role === 'full') {
    // Full non-owner members cannot access the owner-only Accès & Partage tab
    return viewId !== 'config-access';
  }

  // Strictly read-only users cannot open edit forms, config, backups, or trash
  if (
    viewId === 'config' ||
    viewId.startsWith('config-') ||
    viewId === 'backup' ||
    viewId === 'trash' ||
    viewId === 'seedling-new' ||
    viewId.startsWith('seedling-edit-')
  ) {
    return false;
  }

  const allowed = new Set<string>(options.allowedMenus);
  if (allowed.size === 0) return false;

  if (viewId === 'plan') {
    return allowed.has('plan-verger') || allowed.has('plan-potager');
  }
  if (viewId === 'plan-potager' || viewId === 'garden-plan') {
    return allowed.has('plan-potager');
  }
  if (viewId === 'plan-verger' || viewId === 'orchard') {
    return allowed.has('plan-verger');
  }
  if (
    viewId === 'seedlings' ||
    viewId.startsWith('seedlings-filter-') ||
    viewId.startsWith('seedling-detail-')
  ) {
    return allowed.has('seedlings');
  }
  if (
    viewId === 'calendar' ||
    viewId === 'calendar-perpetual' ||
    viewId === 'perpetual' ||
    viewId === 'calendar-multiplications' ||
    viewId === 'multiplications' ||
    viewId === 'calendar-harvest-storage'
  ) {
    return allowed.has('calendar');
  }
  if (viewId === 'weather' || viewId === 'weather-history') {
    return allowed.has('weather');
  }
  return allowed.has(viewId);
}

export function getFirstAllowedView(options: {
  isOwner: boolean;
  role: AccessRole;
  allowedMenus: ShareableMenuId[];
  preferredView?: string;
}): string {
  if (options.preferredView && isViewAllowedForAccess(options.preferredView, options)) {
    return options.preferredView;
  }
  if (options.isOwner || options.role === 'full') {
    return 'journal';
  }
  if (options.allowedMenus.length > 0) {
    return options.allowedMenus[0];
  }
  return 'plan-verger';
}
