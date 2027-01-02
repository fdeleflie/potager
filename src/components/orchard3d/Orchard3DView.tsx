import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Compass,
  Crosshair,
  Eye,
  Flower2,
  Footprints,
  Image as ImageIcon,
  Leaf,
  Palette,
  RotateCcw,
  RotateCw,
  Ruler,
  Scale,
  Snowflake,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  Tag,
  Tags,
  Trees,
  X,
} from 'lucide-react';
import { BorderHedgeSegment, ConfigItem, Structure } from '../../db';
import { TerrainGeometry } from '../../utils/orchardGeometry';
import {
  PollinationLinkAnalysis,
  analyzeOrchardPollinationForTree,
  resolveVarietyHarvestAndStorage,
} from '../../utils/harvestStorageData';
import {
  computeNearestBorderAngleDeg,
  isVineSpecies,
  resolveStructureHeightCm,
} from '../../utils/plantingAdvisor';
import {
  Orchard3DTreeAnchor,
  Orchard3DTreeData,
  OrchardSeason,
  OrchardSunRig,
  OrchardTimeOfDay,
  buildOrchard3DScene,
  computeOrchardSunRig,
  normalizeSpeciesKey,
} from './builders';
import {
  createBadgeVisualMaterial,
  createOrchardTextureSet,
  OrchardTextureSet,
} from './textures';
import { Orchard3DPreset } from '../../services/accessControl';

export interface Orchard3DViewProps {
  terrainName: string;
  terrain: TerrainGeometry;
  trees: Orchard3DTreeData[];
  shadeTrees: Structure[];
  structures: Structure[];
  borderHedges: BorderHedgeSegment[];
  northAngle?: number;
  backgroundImageUrl?: string;
  config?: ConfigItem[];
  encyclopedia?: any[];
  isReadOnly?: boolean;
  initialPreset?: Orchard3DPreset;
  onUpdateTreeRotations?: (updates: Array<{ id: string; rotation: number }>) => void;
  onClose: () => void;
}

interface SelectedPick {
  id: string;
  isShadeTree: boolean;
}

const EYE_HEIGHT_M = 1.7;
const MONTH_SHORT_FR = [
  'Janv.',
  'Févr.',
  'Mars',
  'Avr.',
  'Mai',
  'Juin',
  'Juil.',
  'Août',
  'Sept.',
  'Oct.',
  'Nov.',
  'Déc.',
];

const ARC_COLORS = {
  mutual: 0x10b981, // emerald-500
  incoming: 0x0284c7, // sky-600
  outgoing: 0xf59e0b, // amber-500
} as const;

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookTarget = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _arcStart = new THREE.Vector3();
const _arcEnd = new THREE.Vector3();
const _arcMid = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _labelProj = new THREE.Vector3();
const _labelCamPos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function disposeObjectTree(obj: THREE.Object3D) {
  const disposedGeoms = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !disposedGeoms.has(mesh.geometry)) {
      disposedGeoms.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (m.userData?.sharedBadgeMaterial) return;
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          const std = m as THREE.MeshStandardMaterial;
          if (std.map && std.map.userData?.ownedByObject) std.map.dispose();
          m.dispose();
        }
      });
    }
  });
}

function clearAndDisposeGroup(group: THREE.Group) {
  const children = [...group.children];
  for (const child of children) {
    disposeObjectTree(child);
    group.remove(child);
  }
}

function formatDateFr(iso?: string): string | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return trimmed;
}

function formatMonthsSummary(months?: number[]): string | null {
  if (!Array.isArray(months) || months.length === 0) return null;
  const intMonths = Array.from(
    new Set(
      months
        .map((v) => Math.floor(Number(v)))
        .filter((v) => v >= 1 && v <= 12)
    )
  ).sort((a, b) => a - b);
  if (intMonths.length === 0) return null;
  if (intMonths.length === 1) return MONTH_SHORT_FR[intMonths[0] - 1];

  const ranges: string[] = [];
  let start = intMonths[0];
  let end = intMonths[0];
  for (let i = 1; i < intMonths.length; i++) {
    if (intMonths[i] === end + 1) {
      end = intMonths[i];
    } else {
      ranges.push(
        start === end
          ? MONTH_SHORT_FR[start - 1]
          : `${MONTH_SHORT_FR[start - 1]} – ${MONTH_SHORT_FR[end - 1]}`
      );
      start = intMonths[i];
      end = intMonths[i];
    }
  }
  ranges.push(
    start === end
      ? MONTH_SHORT_FR[start - 1]
      : `${MONTH_SHORT_FR[start - 1]} – ${MONTH_SHORT_FR[end - 1]}`
  );
  return ranges.join(', ');
}

function formatMeters(cm: number): string {
  const m = cm / 100;
  return m < 10 ? `${m.toFixed(1).replace('.', ',')} m` : `${Math.round(m)} m`;
}

function formatMeasureMeters(meters: number): string {
  return `${meters.toFixed(2).replace('.', ',')} m`;
}

function addAdultCanopyCircle(
  group: THREE.Group,
  xM: number,
  zM: number,
  adultRadiusM: number,
  colorHex: number,
  fillOpacity = 0.08,
  ringOpacity = 0.82
) {
  const r = Math.max(0.35, adultRadiusM);
  const fillMesh = new THREE.Mesh(
    new THREE.CircleGeometry(r, 48),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: fillOpacity,
      depthWrite: false,
      fog: false,
    })
  );
  fillMesh.rotation.x = -Math.PI / 2;
  fillMesh.position.set(xM, 0.042, zM);
  group.add(fillMesh);

  const ringMesh = new THREE.Mesh(
    new THREE.TorusGeometry(r, 0.036, 6, 56),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: ringOpacity,
      depthWrite: false,
      fog: false,
    })
  );
  ringMesh.rotation.x = Math.PI / 2;
  ringMesh.position.set(xM, 0.058, zM);
  group.add(ringMesh);
}

function createMeasureBadgeSprite(label: string, accentColor: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 84;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const padX = 14;
    const padY = 12;
    const bw = canvas.width - padX * 2;
    const bh = canvas.height - padY * 2;
    const radius = 16;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.roundRect(padX, padY, bw, bh, radius);
    ctx.fill();

    ctx.lineWidth = 5;
    ctx.strokeStyle = accentColor;
    ctx.beginPath();
    ctx.roundRect(padX, padY, bw, bh, radius);
    ctx.stroke();

    ctx.fillStyle = '#1c1917';
    ctx.font = '700 30px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.ownedByObject = true;
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    fog: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.4, 0.78, 1);
  sprite.renderOrder = 25;
  return sprite;
}

function getDistanceBadgeClass(quality: PollinationLinkAnalysis['distanceQuality']): string {
  switch (quality) {
    case 'optimal':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'good':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'weak':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-rose-50 text-rose-800 border-rose-200';
  }
}

function getFertilityBadgeClass(fertility: string): string {
  switch (fertility) {
    case 'self_fertile':
      return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    case 'partial':
      return 'bg-sky-100 text-sky-900 border-sky-200';
    case 'triploid_sterile_pollen':
      return 'bg-purple-100 text-purple-900 border-purple-200';
    case 'male_pollinator':
      return 'bg-indigo-100 text-indigo-900 border-indigo-200';
    default:
      return 'bg-amber-100 text-amber-900 border-amber-200';
  }
}

export default function Orchard3DView({
  terrainName,
  terrain,
  trees,
  shadeTrees,
  structures,
  borderHedges,
  northAngle = 0,
  backgroundImageUrl,
  config = [],
  encyclopedia = [],
  isReadOnly = false,
  initialPreset,
  onUpdateTreeRotations,
  onClose,
}: Orchard3DViewProps) {
  const initCameraMode: 'orbit' | 'walk' =
    initialPreset?.cameraMode === 'walk' ? 'walk' : 'orbit';
  const initGrowthMode: 'adult' | 'young' =
    initialPreset?.growthMode === 'young' ? 'young' : 'adult';
  const initSeason: OrchardSeason =
    initialPreset?.season === 'spring' ||
    initialPreset?.season === 'summer' ||
    initialPreset?.season === 'autumn' ||
    initialPreset?.season === 'winter'
      ? initialPreset.season
      : 'summer';
  const initShowLabels = Boolean(initialPreset?.showLabels);
  const initShowVarieties = Boolean(initialPreset?.showVarieties);
  const initShowCatalogRings = Boolean(initialPreset?.showCatalogRings);
  const initShowLegend = Boolean(initialPreset?.showLegend);

  const mountRef = useRef<HTMLDivElement>(null);
  const [cameraMode, setCameraMode] = useState<'orbit' | 'walk'>(initCameraMode);
  const [growthMode, setGrowthMode] = useState<'adult' | 'young'>(initGrowthMode);
  const [season, setSeason] = useState<OrchardSeason>(initSeason);
  const [timeOfDay, setTimeOfDay] = useState<OrchardTimeOfDay>('noon');
  const [showBgImage, setShowBgImage] = useState<boolean>(false);
  const [showLabels, setShowLabels] = useState<boolean>(initShowLabels);
  const [showVarieties, setShowVarieties] = useState<boolean>(initShowVarieties);
  const [showCatalogRings, setShowCatalogRings] = useState<boolean>(initShowCatalogRings);
  const [showLegend, setShowLegend] = useState<boolean>(initShowLegend);
  const [activeSpeciesFilter, setActiveSpeciesFilter] = useState<string | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [selectedPick, setSelectedPick] = useState<SelectedPick | null>(null);
  const [measureMode, setMeasureMode] = useState<boolean>(false);
  const [measurePair, setMeasurePair] = useState<{ aId: string | null; bId: string | null }>({
    aId: null,
    bId: null,
  });
  const [measureHoverId, setMeasureHoverId] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const cameraModeRef = useRef<'orbit' | 'walk'>(initCameraMode);
  const selectedPickRef = useRef<SelectedPick | null>(null);
  const growthModeRef = useRef<'adult' | 'young'>(initGrowthMode);
  const measureModeRef = useRef<boolean>(false);
  const measurePairRef = useRef<{ aId: string | null; bId: string | null }>({
    aId: null,
    bId: null,
  });
  const measureHoverIdRef = useRef<string | null>(null);
  const showLabelsRef = useRef<boolean>(initShowLabels);
  const showVarietiesRef = useRef<boolean>(initShowVarieties);
  const showCatalogRingsRef = useRef<boolean>(initShowCatalogRings);
  const seasonRef = useRef<OrchardSeason>(initSeason);
  const timeOfDayRef = useRef<OrchardTimeOfDay>('noon');
  const activeSpeciesFilterRef = useRef<string | null>(null);
  const compassDialRef = useRef<HTMLDivElement>(null);
  const resetViewFnRef = useRef<(() => void) | null>(null);
  const alignNorthFnRef = useRef<(() => void) | null>(null);
  const topDownNorthFnRef = useRef<(() => void) | null>(null);
  const rebuildSceneFnRef = useRef<((growth: 'adult' | 'young', bg: boolean, activeSeason: OrchardSeason) => void) | null>(null);
  const applySunLightingFnRef = useRef<((activeSeason: OrchardSeason, activeTime: OrchardTimeOfDay) => void) | null>(null);
  const updateSelectionVisualsFnRef = useRef<((pick: SelectedPick | null) => void) | null>(null);
  const updateMeasureVisualsFnRef = useRef<
    ((active: boolean, pair: { aId: string | null; bId: string | null }, hoverId: string | null) => void) | null
  >(null);
  const applySpeciesVisualsFnRef = useRef<
    ((labelsVisible: boolean, varietiesVisible: boolean, filterKey: string | null, ringsVisible: boolean) => void) | null
  >(null);
  const focusTreeFnRef = useRef<((pickId: string, switchToOrbit?: boolean) => void) | null>(null);
  const rotateVinesInPlaceFnRef = useRef<((updates: Array<{ id: string; rotation: number }>) => void) | null>(null);
  const latestTreesRef = useRef<Orchard3DTreeData[]>(trees);
  latestTreesRef.current = trees;
  const [vineRotationDrafts, setVineRotationDrafts] = useState<Record<string, number>>({});
  const [showIncompatibles, setShowIncompatibles] = useState<boolean>(false);

  const treesSceneKey = useMemo(() => {
    return JSON.stringify(
      trees.map(({ tree, heightCm, spacingCm, catalogColor }) => [
        tree.id,
        tree.species || '',
        tree.variety || '',
        tree.positionX ?? null,
        tree.positionY ?? null,
        tree.status || '',
        heightCm,
        spacingCm,
        catalogColor || '',
      ])
    );
  }, [trees]);

  const speciesLegend = useMemo(() => {
    const map = new Map<string, { key: string; label: string; color: string; count: number }>();
    trees.forEach(({ tree, catalogColor }) => {
      const label = (tree.species || 'Arbre fruitier').trim();
      const key = normalizeSpeciesKey(label);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          key,
          label,
          color: catalogColor || '#10b981',
          count: 1,
        });
      }
    });
    return Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr')
    );
  }, [trees]);

  useEffect(() => {
    showLabelsRef.current = showLabels;
    showVarietiesRef.current = showVarieties;
    showCatalogRingsRef.current = showCatalogRings;
    activeSpeciesFilterRef.current = activeSpeciesFilter;
    applySpeciesVisualsFnRef.current?.(showLabels, showVarieties, activeSpeciesFilter, showCatalogRings);
  }, [showLabels, showVarieties, activeSpeciesFilter, showCatalogRings]);

  const allPlacedTrees = useMemo(() => trees.map((item) => item.tree), [trees]);
  const treeDataById = useMemo(() => {
    const map = new Map<string, Orchard3DTreeData>();
    trees.forEach((item) => map.set(item.tree.id, item));
    return map;
  }, [trees]);

  const shadeByPickId = useMemo(() => {
    const map = new Map<string, Structure>();
    shadeTrees.forEach((st) => map.set(`shade:${st.id}`, st));
    return map;
  }, [shadeTrees]);

  // Compute detailed info & pollination analysis for currently selected tree
  const selectedDetails = useMemo(() => {
    if (!selectedPick) return null;
    if (selectedPick.isShadeTree) {
      const st = shadeByPickId.get(selectedPick.id);
      if (!st) return null;
      return {
        kind: 'shade' as const,
        structure: st,
        heightCm: Math.max(250, resolveStructureHeightCm(st)),
        spacingCm: Math.max(200, Number(st.width) || 500),
      };
    }

    const item = treeDataById.get(selectedPick.id);
    if (!item) return null;
    const { tree } = item;

    const pollination = analyzeOrchardPollinationForTree(tree, allPlacedTrees, config, encyclopedia);

    // Resolve harvest & storage summary matching catalog / encyclopedia / manual overrides
    const speciesLower = (tree.species || '').toLowerCase().trim();
    const varietyLower = (tree.variety || '').toLowerCase().trim();
    const encMatch = encyclopedia.find(
      (e) =>
        e.id === tree.encyclopediaId ||
        (e.name || '').toLowerCase().trim() === speciesLower
    );
    const vegMatch = config.find(
      (c) =>
        c.type === 'vegetable' &&
        (c.value || '').toLowerCase().trim() === speciesLower
    );
    const parentIds = new Set([encMatch?.id, vegMatch?.id].filter(Boolean));
    const varietyObj = varietyLower
      ? config.find(
          (c) =>
            c.type === 'variety' &&
            (parentIds.size === 0 || parentIds.has(c.parentId)) &&
            (c.id === tree.varietyId || (c.value || '').toLowerCase().trim() === varietyLower)
        )
      : undefined;
    const varietyAttr = varietyObj?.attributes;
    const resolvedHarvest = resolveVarietyHarvestAndStorage(
      tree.species || '',
      tree.variety || '',
      varietyAttr,
      encMatch?.harvestPeriod,
      encMatch?.harvestMonths
    );
    const harvestMonths =
      Array.isArray(tree.harvestMonths) && tree.harvestMonths.length > 0
        ? tree.harvestMonths
        : resolvedHarvest.harvestMonths;

    const mutualLinks = pollination.allCompatibleLinks.filter((l) => l.direction === 'mutual');
    const incomingOnlyLinks = pollination.allCompatibleLinks.filter((l) => l.direction === 'incoming');
    const outgoingOnlyLinks = pollination.allCompatibleLinks.filter((l) => l.direction === 'outgoing');

    return {
      kind: 'fruit' as const,
      tree,
      heightCm: item.heightCm,
      spacingCm: item.spacingCm,
      harvestSummary: formatMonthsSummary(harvestMonths),
      storageSummary: formatMonthsSummary(resolvedHarvest.storageMonths),
      pollination,
      mutualLinks,
      incomingOnlyLinks,
      outgoingOnlyLinks,
    };
  }, [selectedPick, treeDataById, shadeByPickId, allPlacedTrees, config, encyclopedia]);

  const resolveMeasureNode = useCallback(
    (pickId: string | null) => {
      if (!pickId) return null;
      if (pickId.startsWith('shade:')) {
        const st = shadeByPickId.get(pickId);
        const p0 = st?.positions?.[0];
        if (!st || !p0) return null;
        const adultSpreadCm = Math.max(200, Number(st.width) || 500);
        return {
          id: pickId,
          label: st.name || 'Arbre d’ombrage',
          xM: p0.x / 100,
          zM: p0.y / 100,
          adultDiameterM: adultSpreadCm / 100,
          adultRadiusM: adultSpreadCm / 200,
        };
      }
      const item = treeDataById.get(pickId);
      if (!item || item.tree.positionX === undefined || item.tree.positionY === undefined) {
        return null;
      }
      const adultSpreadCm = Math.max(55, item.spacingCm);
      return {
        id: pickId,
        label: item.tree.variety
          ? `${item.tree.species || 'Arbre'} · ${item.tree.variety}`
          : item.tree.species || 'Arbre fruitier',
        xM: item.tree.positionX / 100,
        zM: item.tree.positionY / 100,
        adultDiameterM: adultSpreadCm / 100,
        adultRadiusM: adultSpreadCm / 200,
      };
    },
    [shadeByPickId, treeDataById]
  );

  const measureAnalysis = useMemo(() => {
    if (!measureMode) return null;
    const nodeA = resolveMeasureNode(measurePair.aId);
    const effectiveBId =
      measurePair.bId ||
      (measurePair.aId && measureHoverId && measureHoverId !== measurePair.aId
        ? measureHoverId
        : null);
    const nodeB = resolveMeasureNode(effectiveBId);
    const isPreview = Boolean(nodeA && nodeB && !measurePair.bId);
    if (!nodeA || !nodeB) {
      return {
        nodeA,
        nodeB: null,
        isPreview: false,
        distanceM: null,
        clearanceM: null,
      };
    }
    const distanceM = Math.hypot(nodeB.xM - nodeA.xM, nodeB.zM - nodeA.zM);
    const clearanceM = distanceM - (nodeA.adultRadiusM + nodeB.adultRadiusM);
    return {
      nodeA,
      nodeB,
      isPreview,
      distanceM,
      clearanceM,
    };
  }, [measureMode, measurePair, measureHoverId, resolveMeasureNode]);

  const pollinationLinksRef = useRef<PollinationLinkAnalysis[]>([]);
  useEffect(() => {
    pollinationLinksRef.current =
      selectedDetails && selectedDetails.kind === 'fruit'
        ? selectedDetails.pollination.allCompatibleLinks
        : [];
    updateSelectionVisualsFnRef.current?.(selectedPick);
  }, [selectedDetails, selectedPick]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    selectedPickRef.current = selectedPick;
    setShowIncompatibles(false);
  }, [selectedPick]);

  useEffect(() => {
    measureModeRef.current = measureMode;
    measurePairRef.current = measurePair;
    measureHoverIdRef.current = measureHoverId;
    updateMeasureVisualsFnRef.current?.(measureMode, measurePair, measureHoverId);
  }, [measureMode, measurePair, measureHoverId]);

  useEffect(() => {
    growthModeRef.current = growthMode;
    seasonRef.current = season;
    rebuildSceneFnRef.current?.(growthMode, showBgImage, season);
  }, [growthMode, showBgImage, season]);

  useEffect(() => {
    timeOfDayRef.current = timeOfDay;
    applySunLightingFnRef.current?.(seasonRef.current, timeOfDay);
  }, [timeOfDay]);

  const handleToggleMeasureMode = useCallback(() => {
    setMeasureMode((prev) => {
      if (!prev) {
        const seedId = selectedPickRef.current?.id || null;
        setMeasurePair({ aId: seedId, bId: null });
        setMeasureHoverId(null);
        setSelectedPick(null);
        return true;
      }
      setMeasurePair({ aId: null, bId: null });
      setMeasureHoverId(null);
      return false;
    });
  }, []);

  useEffect(() => {
    const updates: Array<{ id: string; rotation: number }> = [];
    trees.forEach(({ tree }) => {
      if (isVineSpecies(tree.species) && typeof tree.rotation === 'number' && Number.isFinite(tree.rotation)) {
        updates.push({ id: tree.id, rotation: tree.rotation });
      }
    });
    if (updates.length > 0) {
      rotateVinesInPlaceFnRef.current?.(updates);
    }
  }, [trees]);

  const applyVineRotationImmediate = useCallback(
    (treeId: string, rawDeg: number, persist: boolean) => {
      if (isReadOnly) return;
      const deg = Math.round(((rawDeg % 180) + 180) % 180) % 180;
      setVineRotationDrafts((prev) => ({ ...prev, [treeId]: deg }));
      rotateVinesInPlaceFnRef.current?.([{ id: treeId, rotation: deg }]);
      if (persist && onUpdateTreeRotations) {
        onUpdateTreeRotations([{ id: treeId, rotation: deg }]);
      }
    },
    [isReadOnly, onUpdateTreeRotations]
  );

  const handleAlignAllVinesToBorders = useCallback(() => {
    if (isReadOnly) return;
    const updates: Array<{ id: string; rotation: number }> = [];
    const nextDrafts: Record<string, number> = {};
    trees.forEach(({ tree }) => {
      if (!isVineSpecies(tree.species)) return;
      if (tree.positionX === undefined || tree.positionY === undefined) return;
      const borderDeg = computeNearestBorderAngleDeg(tree.positionX, tree.positionY, terrain);
      if (borderDeg === null) return;
      updates.push({ id: tree.id, rotation: borderDeg });
      nextDrafts[tree.id] = borderDeg;
    });
    if (updates.length === 0) return;
    setVineRotationDrafts((prev) => ({ ...prev, ...nextDrafts }));
    rotateVinesInPlaceFnRef.current?.(updates);
    onUpdateTreeRotations?.(updates);
  }, [isReadOnly, trees, terrain, onUpdateTreeRotations]);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (measureModeRef.current) {
          if (measurePairRef.current.aId) {
            setMeasurePair({ aId: null, bId: null });
            setMeasureHoverId(null);
          } else {
            setMeasureMode(false);
          }
        } else if (selectedPickRef.current) {
          setSelectedPick(null);
        } else {
          onClose();
        }
      } else if (
        e.key.toLowerCase() === 'h' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [onClose]);

  const handleSelectAndFocus = useCallback((treeId: string) => {
    setSelectedPick({ id: treeId, isShadeTree: false });
    focusTreeFnRef.current?.(treeId, false);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError("Votre navigateur ne permet pas d'activer l'affichage 3D (WebGL indisponible).");
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    // User explicitly requested no real-time shadow management
    renderer.shadowMap.enabled = false;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc7dff2);
    // Far-horizon linear fog keeps the entire orchard crystal crisp and vivid
    scene.fog = new THREE.Fog(0xd8e8f4, 95, 290);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const textures: OrchardTextureSet = createOrchardTextureSet(renderer);

    // Horizon sky dome
    const skyMat = new THREE.MeshBasicMaterial({ map: textures.skyMap, side: THREE.BackSide, fog: false });
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(220, 28, 16),
      skyMat
    );
    scene.add(skyDome);

    // Match 2D plan compass convention: northAngle turns clockwise from top (0, -Z)
    const normalizedNorthDeg = (((Number(northAngle) || 0) % 360) + 360) % 360;
    const northRad = (normalizedNorthDeg * Math.PI) / 180;
    const northDirX = Math.sin(northRad);
    const northDirZ = -Math.cos(northRad);
    const eastDirX = Math.cos(northRad);
    const eastDirZ = Math.sin(northRad);
    const southDirX = -northDirX;
    const southDirZ = -northDirZ;

    // Crisp sunlit daylight rig aligned to the parcel's true South/North axis (zero shadow maps)
    const hemiLight = new THREE.HemisphereLight(0xc6e2ff, 0x4d6b34, 0.85);
    scene.add(hemiLight);

    const sunKey = new THREE.DirectionalLight(0xfff1d0, 2.15);
    sunKey.position.set(southDirX * 28 + eastDirX * 24, 46, southDirZ * 28 + eastDirZ * 24);
    scene.add(sunKey);

    const fillBack = new THREE.DirectionalLight(0xa8ccf4, 0.48);
    fillBack.position.set(-sunKey.position.x * 0.8, 20, -sunKey.position.z * 0.8);
    scene.add(fillBack);

    // Subtle visible solar disc & soft halo orbiting the sky dome (fog-immune)
    const sunHaloCanvas = document.createElement('canvas');
    sunHaloCanvas.width = 64;
    sunHaloCanvas.height = 64;
    const sunHaloCtx = sunHaloCanvas.getContext('2d');
    if (sunHaloCtx) {
      const grad = sunHaloCtx.createRadialGradient(32, 32, 2, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
      grad.addColorStop(0.28, 'rgba(255, 230, 165, 0.52)');
      grad.addColorStop(1, 'rgba(255, 205, 130, 0)');
      sunHaloCtx.fillStyle = grad;
      sunHaloCtx.fillRect(0, 0, 64, 64);
    }
    const sunHaloTex = new THREE.CanvasTexture(sunHaloCanvas);
    sunHaloTex.colorSpace = THREE.SRGBColorSpace;
    const sunGroup = new THREE.Group();
    const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, fog: false, depthWrite: false });
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(5.5, 14, 10), sunDiscMat);
    const sunHaloMat = new THREE.SpriteMaterial({
      map: sunHaloTex,
      transparent: true,
      opacity: 0.9,
      fog: false,
      depthWrite: false,
    });
    const sunHalo = new THREE.Sprite(sunHaloMat);
    sunHalo.scale.set(42, 42, 1);
    sunGroup.add(sunHalo, sunDisc);
    scene.add(sunGroup);

    const camera = new THREE.PerspectiveCamera(52, width / height, 0.15, 420);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 2.2;
    controls.maxDistance = 140;

    let currentGroup: THREE.Group | null = null;
    const selectionOverlayGroup = new THREE.Group();
    selectionOverlayGroup.name = 'selection-overlay';
    scene.add(selectionOverlayGroup);

    const hoverOverlayGroup = new THREE.Group();
    hoverOverlayGroup.name = 'hover-overlay';
    scene.add(hoverOverlayGroup);

    const measureOverlayGroup = new THREE.Group();
    measureOverlayGroup.name = 'measure-overlay';
    scene.add(measureOverlayGroup);

    let pickableProxies: THREE.Mesh[] = [];
    let treeAnchors = new Map<string, Orchard3DTreeAnchor>();
    let sceneSpan = 20;
    let walkBoundX = 25;
    let walkBoundZ = 25;

    // One-shot smooth camera focus goal (cancelled immediately when user grabs controls)
    let focusGoal: {
      active: boolean;
      target: THREE.Vector3;
      position: THREE.Vector3;
    } | null = null;

    const cancelFocus = () => {
      focusGoal = null;
    };
    controls.addEventListener('start', cancelFocus);

    // First-person walk state
    const walkState = {
      yaw: 0,
      pitch: -0.04,
      isDragging: false,
      lastX: 0,
      lastY: 0,
      keys: new Set<string>(),
    };

    const setInitialCameraForMode = (mode: 'orbit' | 'walk') => {
      cancelFocus();
      if (mode === 'orbit') {
        controls.enabled = true;
        const dist = Math.max(12, Math.min(75, sceneSpan * 1.15));
        camera.position.set(dist * 0.65, dist * 0.58, dist * 0.82);
        controls.target.set(0, 0.8, 0);
        controls.update();
      } else {
        controls.enabled = false;
        const startZ = Math.max(4, walkBoundZ - 2.5);
        camera.position.set(0, EYE_HEIGHT_M, startZ);
        walkState.yaw = 0;
        walkState.pitch = -0.03;
        _lookTarget.set(
          camera.position.x - Math.sin(walkState.yaw) * Math.cos(walkState.pitch),
          camera.position.y + Math.sin(walkState.pitch),
          camera.position.z - Math.cos(walkState.yaw) * Math.cos(walkState.pitch)
        );
        camera.lookAt(_lookTarget);
      }
    };

    const drawSelectionOverlay = (pick: SelectedPick | null) => {
      clearAndDisposeGroup(selectionOverlayGroup);
      if (!pick) return;

      const anchor = treeAnchors.get(pick.id);
      if (!anchor) return;

      // Ground adult canopy spread circle (always reflects full mature span, even in Jeune mode)
      addAdultCanopyCircle(
        selectionOverlayGroup,
        anchor.xM,
        anchor.zM,
        anchor.adultRadiusM,
        0x0d9488,
        growthModeRef.current === 'young' ? 0.095 : 0.065,
        growthModeRef.current === 'young' ? 0.86 : 0.72
      );

      // Primary selection ground ring (crisp double emerald ring, fog-immune)
      const ringRadius = Math.max(0.85, anchor.radiusM * 1.15);
      const innerRing = new THREE.Mesh(
        new THREE.TorusGeometry(ringRadius, 0.1, 8, 44),
        new THREE.MeshBasicMaterial({ color: 0x059669, fog: false })
      );
      innerRing.rotation.x = Math.PI / 2;
      innerRing.position.set(anchor.xM, 0.09, anchor.zM);
      selectionOverlayGroup.add(innerRing);

      const outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(ringRadius + 0.24, 0.042, 6, 44),
        new THREE.MeshBasicMaterial({
          color: 0x34d399,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          fog: false,
        })
      );
      outerRing.rotation.x = Math.PI / 2;
      outerRing.position.set(anchor.xM, 0.075, anchor.zM);
      selectionOverlayGroup.add(outerRing);

      // Compatible pollination 3D arcs & target rings (bold, elevated, fog-immune)
      if (!pick.isShadeTree) {
        const links = pollinationLinksRef.current;
        links.forEach((link) => {
          const other = treeAnchors.get(link.otherTreeId);
          if (!other) return;

          const color =
            link.direction === 'mutual'
              ? ARC_COLORS.mutual
              : link.direction === 'incoming'
                ? ARC_COLORS.incoming
                : ARC_COLORS.outgoing;

          // Matching ground ring around pollinator tree
          const otherR = Math.max(0.68, other.radiusM * 1.08);
          const otherRing = new THREE.Mesh(
            new THREE.TorusGeometry(otherR, 0.075, 8, 36),
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: link.distanceQuality === 'too_far' ? 0.55 : 0.95,
              fog: false,
            })
          );
          otherRing.rotation.x = Math.PI / 2;
          otherRing.position.set(other.xM, 0.085, other.zM);
          selectionOverlayGroup.add(otherRing);

          // High crisp parabolic arc between canopies
          const startY = Math.max(1.8, anchor.heightM * 0.88);
          const endY = Math.max(1.8, other.heightM * 0.88);
          const distM = Math.hypot(other.xM - anchor.xM, other.zM - anchor.zM);
          const apexY = Math.max(startY, endY) + Math.min(10.5, Math.max(2.2, distM * 0.28));

          _arcStart.set(anchor.xM, startY, anchor.zM);
          _arcEnd.set(other.xM, endY, other.zM);
          _arcMid.set((anchor.xM + other.xM) / 2, apexY, (anchor.zM + other.zM) / 2);

          const curve = new THREE.QuadraticBezierCurve3(
            _arcStart.clone(),
            _arcMid.clone(),
            _arcEnd.clone()
          );
          const tubeRadius =
            link.distanceQuality === 'optimal'
              ? 0.115
              : link.distanceQuality === 'good'
                ? 0.088
                : link.distanceQuality === 'weak'
                  ? 0.068
                  : 0.05;
          const tubeGeom = new THREE.TubeGeometry(curve, 28, tubeRadius, 6, false);
          const tubeMat = new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: link.distanceQuality === 'too_far' ? 0.48 : link.distanceQuality === 'weak' ? 0.78 : 0.95,
            fog: false,
          });
          const arcMesh = new THREE.Mesh(tubeGeom, tubeMat);
          selectionOverlayGroup.add(arcMesh);
        });
      }
    };

    const drawHoverOverlay = (hoverId: string | null) => {
      clearAndDisposeGroup(hoverOverlayGroup);
      if (!hoverId) return;
      if (measureModeRef.current) return;
      if (selectedPickRef.current?.id === hoverId) return;
      const anchor = treeAnchors.get(hoverId);
      if (!anchor) return;
      addAdultCanopyCircle(hoverOverlayGroup, anchor.xM, anchor.zM, anchor.adultRadiusM, 0x059669, 0.055, 0.56);
    };

    const drawMeasureOverlay = (
      active: boolean,
      pair: { aId: string | null; bId: string | null },
      hoverId: string | null
    ) => {
      clearAndDisposeGroup(measureOverlayGroup);
      if (!active || !pair.aId) return;
      const anchorA = treeAnchors.get(pair.aId);
      if (!anchorA) return;

      const targetBId = pair.bId || (hoverId && hoverId !== pair.aId ? hoverId : null);
      const anchorB = targetBId ? treeAnchors.get(targetBId) : undefined;
      const isPreview = Boolean(anchorB && !pair.bId);

      const distM = anchorB ? Math.hypot(anchorB.xM - anchorA.xM, anchorB.zM - anchorA.zM) : 0;
      const clearanceM = anchorB ? distM - (anchorA.adultRadiusM + anchorB.adultRadiusM) : 0;
      const pairHex = !anchorB
        ? 0xd97706
        : clearanceM >= 0.15
          ? 0x059669
          : clearanceM > -0.2
            ? 0xd97706
            : 0xe11d48;
      const badgeAccent = !anchorB
        ? '#d97706'
        : clearanceM >= 0.15
          ? '#059669'
          : clearanceM > -0.2
            ? '#d97706'
            : '#e11d48';

      addAdultCanopyCircle(measureOverlayGroup, anchorA.xM, anchorA.zM, anchorA.adultRadiusM, pairHex, 0.09, 0.92);

      const pinMatA = new THREE.MeshBasicMaterial({ color: pairHex, fog: false });
      const pinDiscA = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), pinMatA);
      pinDiscA.rotation.x = -Math.PI / 2;
      pinDiscA.position.set(anchorA.xM, 0.1, anchorA.zM);
      const pinStemA = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.55, 8), pinMatA);
      pinStemA.position.set(anchorA.xM, 0.28, anchorA.zM);
      measureOverlayGroup.add(pinDiscA, pinStemA);

      if (!anchorB || distM < 0.05) return;

      addAdultCanopyCircle(
        measureOverlayGroup,
        anchorB.xM,
        anchorB.zM,
        anchorB.adultRadiusM,
        pairHex,
        isPreview ? 0.05 : 0.09,
        isPreview ? 0.65 : 0.92
      );

      const pinMatB = new THREE.MeshBasicMaterial({
        color: pairHex,
        transparent: isPreview,
        opacity: isPreview ? 0.65 : 1.0,
        fog: false,
      });
      const pinDiscB = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), pinMatB);
      pinDiscB.rotation.x = -Math.PI / 2;
      pinDiscB.position.set(anchorB.xM, 0.1, anchorB.zM);
      const pinStemB = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.55, 8), pinMatB);
      pinStemB.position.set(anchorB.xM, 0.28, anchorB.zM);
      measureOverlayGroup.add(pinDiscB, pinStemB);

      // Architectural 3D dimension beam between trunks
      const midX = (anchorA.xM + anchorB.xM) / 2;
      const midZ = (anchorA.zM + anchorB.zM) / 2;
      const dx = anchorB.xM - anchorA.xM;
      const dz = anchorB.zM - anchorA.zM;
      const yaw = Math.atan2(dx, dz);

      const beamMat = new THREE.MeshBasicMaterial({
        color: pairHex,
        transparent: isPreview,
        opacity: isPreview ? 0.62 : 0.96,
        fog: false,
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, distM, 8), beamMat);
      beam.position.set(midX, 0.16, midZ);
      beam.rotation.set(Math.PI / 2, 0, -yaw);
      measureOverlayGroup.add(beam);

      // Crisp perpendicular end ticks at both endpoints
      for (const anchorPt of [anchorA, anchorB]) {
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.05), beamMat);
        tick.position.set(anchorPt.xM, 0.16, anchorPt.zM);
        tick.rotation.y = yaw;
        measureOverlayGroup.add(tick);
      }

      // 3D floating distance label centered above the measurement beam
      const badgeSprite = createMeasureBadgeSprite(formatMeasureMeters(distM), badgeAccent);
      badgeSprite.position.set(midX, 0.85, midZ);
      measureOverlayGroup.add(badgeSprite);
    };

    let activeTreeGroups: THREE.Group[] = [];
    let activeLabelsGroup: THREE.Group | null = null;
    let needsInstantLabelLayout = true;
    const mutedTintColor = new THREE.Color(0xbac0b5);
    const badgeMaterialCache = new Map<
      string,
      { material: THREE.SpriteMaterial; scaleX: number; scaleY: number; normW: number; normH: number }
    >();

    // Shared single-draw-call hairline leader stems connecting lifted badges down to their tree crowns
    const labelLeaderGeom = new THREE.BufferGeometry();
    let labelLeaderPositions = new Float32Array(0);
    const labelLeaderMat = new THREE.LineBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.42,
      depthTest: false,
      fog: false,
    });
    const labelLeadersLine = new THREE.LineSegments(labelLeaderGeom, labelLeaderMat);
    labelLeadersLine.frustumCulled = false;
    labelLeadersLine.renderOrder = 19;
    labelLeadersLine.visible = false;
    scene.add(labelLeadersLine);

    const getCachedBadgeVisual = (
      primary: string,
      colorHex: string,
      secondary?: string
    ) => {
      const key = `${primary}|${secondary || ''}|${colorHex}`;
      const existing = badgeMaterialCache.get(key);
      if (existing) return existing;
      const created = createBadgeVisualMaterial(primary, colorHex, secondary);
      created.material.userData.sharedBadgeMaterial = true;
      badgeMaterialCache.set(key, created);
      return created;
    };

    const applySpeciesVisuals = (
      labelsVisible: boolean,
      varietiesVisible: boolean,
      filterKey: string | null,
      ringsVisible: boolean
    ) => {
      const effectiveSpecies = Boolean(labelsVisible || (filterKey && !varietiesVisible));
      const effectiveVarieties = Boolean(varietiesVisible);
      const anyBadgesActive = effectiveSpecies || effectiveVarieties;

      if (activeLabelsGroup) {
        activeLabelsGroup.visible = anyBadgesActive;
        if (anyBadgesActive) {
          activeLabelsGroup.children.forEach((child) => {
            const sprite = child as THREE.Sprite;
            const speciesLabel = String(sprite.userData?.speciesLabel || 'Arbre');
            const varietyLabel = String(sprite.userData?.varietyLabel || '');
            const badgeColor = String(sprite.userData?.badgeColor || '#10b981');
            const matchesFilter = !filterKey || sprite.userData?.speciesKey === filterKey;

            if (!matchesFilter) {
              sprite.visible = false;
              return;
            }

            let primary = '';
            let secondary = '';
            if (effectiveSpecies && effectiveVarieties) {
              primary = speciesLabel;
              secondary = varietyLabel;
            } else if (effectiveVarieties) {
              if (!varietyLabel) {
                sprite.visible = false;
                return;
              }
              primary = varietyLabel;
            } else {
              primary = speciesLabel;
            }

            sprite.visible = true;
            const cached = getCachedBadgeVisual(primary, badgeColor, secondary || undefined);
            if (sprite.material !== cached.material) {
              const oldMat = sprite.material as THREE.SpriteMaterial;
              if (oldMat && !oldMat.userData?.sharedBadgeMaterial) {
                oldMat.map?.dispose();
                oldMat.dispose();
              }
              sprite.material = cached.material;
            }
            sprite.userData.baseScaleX = cached.scaleX;
            sprite.userData.baseScaleY = cached.scaleY;
            sprite.userData.normW = cached.normW;
            sprite.userData.normH = cached.normH;
            sprite.scale.set(cached.scaleX, cached.scaleY, 1);
          });
        }
      }
      needsInstantLabelLayout = true;

      activeTreeGroups.forEach((group) => {
        const isMatch = !filterKey || group.userData?.speciesKey === filterKey;
        const showRingForTree = ringsVisible || (Boolean(filterKey) && isMatch);
        group.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.userData?.isCatalogMarkerMesh) {
            mesh.visible = showRingForTree;
          }
          if (!mesh.material) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((mat) => {
            if (mat.userData?.isTreeTintable && mat.userData?.baseColor) {
              const std = mat as THREE.MeshStandardMaterial;
              if (isMatch) {
                std.color.copy(mat.userData.baseColor);
              } else {
                std.color.copy(mat.userData.baseColor).lerp(mutedTintColor, 0.62);
              }
            } else if (mat.userData?.isCatalogMarker && mat.userData?.baseColor) {
              const basic = mat as THREE.MeshBasicMaterial;
              if (isMatch) {
                basic.color.copy(mat.userData.baseColor);
                basic.opacity = basic.depthWrite ? 0.84 : 0.12;
              } else {
                basic.color.copy(mat.userData.baseColor).lerp(mutedTintColor, 0.72);
                basic.opacity = basic.depthWrite ? 0.2 : 0.03;
              }
            }
          });
        });
      });
    };

    let currentUpdateSunShadows: ((sunRig: OrchardSunRig, activeTime: OrchardTimeOfDay) => void) | null = null;
    const _bgColor = new THREE.Color();
    const _fogColor = new THREE.Color();
    const _skyTint = new THREE.Color();
    const _hemiSky = new THREE.Color();
    const _hemiGround = new THREE.Color();
    const _sunCol = new THREE.Color();
    const _fillCol = new THREE.Color();
    const _tintTarget = new THREE.Color();

    const applySunAtmosphere = (activeSeason: OrchardSeason, activeTime: OrchardTimeOfDay) => {
      const sunRig = computeOrchardSunRig(northAngle, activeSeason, activeTime);

      // Base seasonal atmosphere (solar noon baseline)
      if (activeSeason === 'spring') {
        _bgColor.setHex(0xd2e9fb);
        _fogColor.setHex(0xd6ecfc);
        _skyTint.setHex(0xf7fbff);
        _hemiSky.setHex(0xd0ebff);
        _hemiGround.setHex(0x5a7f3c);
        hemiLight.intensity = 0.92;
        _sunCol.setHex(0xfff6e0);
        sunKey.intensity = 2.1;
        _fillCol.setHex(0xb6d8fc);
        fillBack.intensity = 0.5;
      } else if (activeSeason === 'autumn') {
        _bgColor.setHex(0xe6decb);
        _fogColor.setHex(0xe6decb);
        _skyTint.setHex(0xffecd4);
        _hemiSky.setHex(0xf2dfc2);
        _hemiGround.setHex(0x6b5a32);
        hemiLight.intensity = 0.8;
        _sunCol.setHex(0xffddb0);
        sunKey.intensity = 2.05;
        _fillCol.setHex(0x9cb8db);
        fillBack.intensity = 0.42;
      } else if (activeSeason === 'winter') {
        _bgColor.setHex(0xdce4ec);
        _fogColor.setHex(0xdce4ec);
        _skyTint.setHex(0xe4ecf4);
        _hemiSky.setHex(0xd4e2f0);
        _hemiGround.setHex(0x636358);
        hemiLight.intensity = 0.9;
        _sunCol.setHex(0xf4f7ff);
        sunKey.intensity = 1.75;
        _fillCol.setHex(0xb8cbe0);
        fillBack.intensity = 0.52;
      } else {
        _bgColor.setHex(0xc7dff2);
        _fogColor.setHex(0xd8e8f4);
        _skyTint.setHex(0xffffff);
        _hemiSky.setHex(0xc6e2ff);
        _hemiGround.setHex(0x4d6b34);
        hemiLight.intensity = 0.85;
        _sunCol.setHex(0xfff1d0);
        sunKey.intensity = 2.15;
        _fillCol.setHex(0xa8ccf4);
        fillBack.intensity = 0.48;
      }

      // Modulate sky, fog & sunlight warmth for Morning (Est) / Noon (Sud) / Evening (Ouest)
      if (activeTime === 'morning') {
        _bgColor.lerp(_tintTarget.setHex(0xf3e8dc), 0.36);
        _fogColor.lerp(_tintTarget.setHex(0xf4e8d8), 0.4);
        _skyTint.lerp(_tintTarget.setHex(0xffecd2), 0.38);
        _hemiSky.lerp(_tintTarget.setHex(0xd8e5f8), 0.3);
        hemiLight.intensity *= 0.93;
        _sunCol.lerp(_tintTarget.setHex(0xffdfb0), 0.55);
        sunKey.intensity *= 0.98;
        _fillCol.lerp(_tintTarget.setHex(0x95b6e0), 0.4);
        fillBack.intensity *= 1.05;
        sunDiscMat.color.setHex(0xfff0c8);
        sunHaloMat.color.setHex(0xffd79e);
        sunHaloMat.opacity = 0.92;
        renderer.toneMappingExposure = 1.02;
      } else if (activeTime === 'evening') {
        _bgColor.lerp(_tintTarget.setHex(0xebd0b4), 0.52);
        _fogColor.lerp(_tintTarget.setHex(0xeac9aa), 0.55);
        _skyTint.lerp(_tintTarget.setHex(0xffc994), 0.56);
        _hemiSky.lerp(_tintTarget.setHex(0xe0c8bc), 0.4);
        _hemiGround.lerp(_tintTarget.setHex(0x4b422a), 0.35);
        hemiLight.intensity *= 0.8;
        _sunCol.lerp(_tintTarget.setHex(0xffaa5f), 0.72);
        sunKey.intensity *= 1.08;
        _fillCol.lerp(_tintTarget.setHex(0x7693bf), 0.55);
        fillBack.intensity *= 0.96;
        sunDiscMat.color.setHex(0xffd996);
        sunHaloMat.color.setHex(0xff9f56);
        sunHaloMat.opacity = 0.98;
        renderer.toneMappingExposure = 0.98;
      } else {
        sunDiscMat.color.setHex(0xfffbe6);
        sunHaloMat.color.setHex(0xffe9b5);
        sunHaloMat.opacity = 0.78;
        renderer.toneMappingExposure = 1.04;
      }

      scene.background = _bgColor.clone();
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(_fogColor);
      skyMat.color.copy(_skyTint);
      hemiLight.color.copy(_hemiSky);
      hemiLight.groundColor.copy(_hemiGround);
      sunKey.color.copy(_sunCol);
      fillBack.color.copy(_fillCol);

      // Position key directional sun, cool sky fill & visible sky sun orb along true solar vector
      sunKey.position.set(sunRig.sunDirX * 68, sunRig.sunDirY * 68, sunRig.sunDirZ * 68);
      fillBack.position.set(-sunRig.sunDirX * 48, 22, -sunRig.sunDirZ * 48);
      sunGroup.position.set(sunRig.sunDirX * 165, sunRig.sunDirY * 165, sunRig.sunDirZ * 165);

      // Instantly update projected building/wall/hedge shadows & instanced tree shadows
      currentUpdateSunShadows?.(sunRig, activeTime);
    };

    const rebuild = (growth: 'adult' | 'young', bg: boolean, activeSeason: OrchardSeason) => {
      if (currentGroup) {
        scene.remove(currentGroup);
        disposeObjectTree(currentGroup);
      }

      const activeTime = timeOfDayRef.current;

      const built = buildOrchard3DScene({
        terrain,
        trees: latestTreesRef.current,
        shadeTrees,
        structures,
        borderHedges,
        textures,
        growthMode: growth,
        season: activeSeason,
        timeOfDay: activeTime,
        isSoftwareGl,
        northAngle,
        backgroundImageUrl: bg ? backgroundImageUrl : undefined,
      });
      currentGroup = built.root;
      pickableProxies = built.pickableProxies;
      treeAnchors = built.treeAnchors;
      activeTreeGroups = built.treeGroups;
      activeLabelsGroup = built.speciesLabelsGroup;
      currentUpdateSunShadows = built.updateSunShadows;
      scene.add(currentGroup);

      applySunAtmosphere(activeSeason, activeTime);

      sceneSpan = built.spanM;
      walkBoundX = built.halfWidthM + 10;
      walkBoundZ = built.halfDepthM + 10;

      // Blend distant hills and woodland groves smoothly into the horizon while keeping the orchard crisp
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = Math.max(66, built.spanM * 1.65);
        scene.fog.far = Math.max(195, built.spanM * 4.5);
      }

      applySpeciesVisuals(
        showLabelsRef.current,
        showVarietiesRef.current,
        activeSpeciesFilterRef.current,
        showCatalogRingsRef.current
      );
      drawSelectionOverlay(selectedPickRef.current);
      drawMeasureOverlay(measureModeRef.current, measurePairRef.current, measureHoverIdRef.current);
    };

    rebuild(growthMode, showBgImage, seasonRef.current);
    setInitialCameraForMode(cameraModeRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    resetViewFnRef.current = () => {
      setInitialCameraForMode(cameraModeRef.current);
    };
    alignNorthFnRef.current = () => {
      if (cameraModeRef.current === 'walk') {
        walkState.yaw = -northRad;
        return;
      }
      const dx = camera.position.x - controls.target.x;
      const dy = camera.position.y - controls.target.y;
      const dz = camera.position.z - controls.target.z;
      const horizDist = Math.max(4, Math.hypot(dx, dz));
      focusGoal = {
        active: true,
        target: controls.target.clone(),
        position: new THREE.Vector3(
          controls.target.x - northDirX * horizDist,
          controls.target.y + Math.max(2, dy),
          controls.target.z - northDirZ * horizDist
        ),
      };
    };
    topDownNorthFnRef.current = () => {
      if (cameraModeRef.current === 'walk') {
        cameraModeRef.current = 'orbit';
        setCameraMode('orbit');
        lastMode = 'orbit';
        controls.enabled = true;
      }
      const fitDist = Math.max(24, sceneSpan * 1.32);
      // Slight South offset keeps OrbitControls polar angle valid and points North straight UP
      const tiltOffset = fitDist * 0.08;
      focusGoal = {
        active: true,
        target: new THREE.Vector3(0, 0, 0),
        position: new THREE.Vector3(-northDirX * tiltOffset, fitDist, -northDirZ * tiltOffset),
      };
    };
    rebuildSceneFnRef.current = (growth, bg, activeSeason) => {
      rebuild(growth, bg, activeSeason);
    };
    applySunLightingFnRef.current = (activeSeason, activeTime) => {
      applySunAtmosphere(activeSeason, activeTime);
    };
    updateSelectionVisualsFnRef.current = (pick) => {
      drawSelectionOverlay(pick);
    };
    updateMeasureVisualsFnRef.current = (active, pair, hoverId) => {
      if (active) clearAndDisposeGroup(hoverOverlayGroup);
      drawMeasureOverlay(active, pair, hoverId);
    };
    applySpeciesVisualsFnRef.current = (labelsVisible, varietiesVisible, filterKey, ringsVisible) => {
      applySpeciesVisuals(labelsVisible, varietiesVisible, filterKey, ringsVisible);
    };
    rotateVinesInPlaceFnRef.current = (updates) => {
      const lookup = new Map(updates.map((u) => [u.id, u.rotation]));
      activeTreeGroups.forEach((tg) => {
        if (!tg.userData?.isVine || tg.userData?.isShadeTree) return;
        const nextDeg = lookup.get(String(tg.userData.treeId));
        if (typeof nextDeg === 'number' && Number.isFinite(nextDeg)) {
          tg.rotation.y = -(nextDeg * Math.PI) / 180;
        }
      });
    };
    focusTreeFnRef.current = (pickId, switchToOrbit = false) => {
      const anchor = treeAnchors.get(pickId);
      if (!anchor) return;

      if (switchToOrbit && cameraModeRef.current === 'walk') {
        cameraModeRef.current = 'orbit';
        setCameraMode('orbit');
        lastMode = 'orbit';
        controls.enabled = true;
      }

      if (cameraModeRef.current === 'orbit') {
        const dist = Math.max(5.5, Math.min(20, Math.max(anchor.heightM * 2.1, anchor.spreadM * 1.9)));
        const dx = camera.position.x - controls.target.x;
        const dz = camera.position.z - controls.target.z;
        const horizLen = Math.hypot(dx, dz) || 1;
        const dirX = dx / horizLen;
        const dirZ = dz / horizLen;
        focusGoal = {
          active: true,
          target: new THREE.Vector3(anchor.xM, Math.max(0.8, anchor.heightM * 0.45), anchor.zM),
          position: new THREE.Vector3(
            anchor.xM + dirX * dist * 0.85,
            Math.max(2.6, anchor.heightM * 1.15 + dist * 0.25),
            anchor.zM + dirZ * dist * 0.85
          ),
        };
      } else {
        // Walk mode: smoothly orient toward the selected tree
        const dx = anchor.xM - camera.position.x;
        const dz = anchor.zM - camera.position.z;
        walkState.yaw = Math.atan2(-dx, -dz);
        const horiz = Math.hypot(dx, dz) || 1;
        const targetY = Math.max(1.2, anchor.heightM * 0.45);
        walkState.pitch = THREE.MathUtils.clamp(
          Math.atan2(targetY - EYE_HEIGHT_M, horiz),
          -0.65,
          0.65
        );
      }
    };

    // Click vs drag raycasting (works in both Maquette & Balade modes!)
    let downX = 0;
    let downY = 0;
    let downButton = -1;
    let lastHoverCheck = 0;
    let lastHoveredTreeId: string | null = null;

    const pickTreeAtClient = (clientX: number, clientY: number): SelectedPick | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      _pointerNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(pickableProxies, false);
      if (hits.length === 0) return null;
      const data = hits[0].object.userData as { treeId?: string; isShadeTree?: boolean };
      if (!data?.treeId) return null;
      return { id: data.treeId, isShadeTree: Boolean(data.isShadeTree) };
    };

    const dom = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downButton = e.button;
      if (cameraModeRef.current === 'walk' && e.button === 0) {
        walkState.isDragging = true;
        walkState.lastX = e.clientX;
        walkState.lastY = e.clientY;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (cameraModeRef.current === 'walk') {
        if (!walkState.isDragging) return;
        const dx = e.clientX - walkState.lastX;
        const dy = e.clientY - walkState.lastY;
        walkState.lastX = e.clientX;
        walkState.lastY = e.clientY;
        walkState.yaw -= dx * 0.0042;
        walkState.pitch = Math.max(-0.95, Math.min(0.85, walkState.pitch - dy * 0.0036));
        return;
      }

      // Throttled hover cursor + adult canopy preview in orbit mode
      if (e.target !== dom) return;
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      const hit = pickTreeAtClient(e.clientX, e.clientY);
      const nextHoverId = hit?.id || null;
      dom.style.cursor = measureModeRef.current
        ? hit
          ? 'crosshair'
          : 'move'
        : hit
          ? 'pointer'
          : 'move';

      if (nextHoverId !== lastHoveredTreeId) {
        lastHoveredTreeId = nextHoverId;
        drawHoverOverlay(nextHoverId);
        if (measureModeRef.current) {
          setMeasureHoverId(nextHoverId);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      walkState.isDragging = false;
      if (downButton === 0 && e.target === dom) {
        const dragDist = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (dragDist < 6) {
          const hit = pickTreeAtClient(e.clientX, e.clientY);
          if (measureModeRef.current) {
            if (hit) {
              setMeasurePair((prev) => {
                if (!prev.aId || (prev.aId && prev.bId)) {
                  return { aId: hit.id, bId: null };
                }
                if (prev.aId === hit.id) {
                  return { aId: null, bId: null };
                }
                return { aId: prev.aId, bId: hit.id };
              });
            }
          } else {
            setSelectedPick(hit);
          }
        }
      }
      downButton = -1;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (
        ['w', 'a', 's', 'd', 'z', 'q', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(
          k
        )
      ) {
        walkState.keys.add(k);
        if (cameraModeRef.current === 'walk' && k.startsWith('arrow')) {
          e.preventDefault();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      walkState.keys.delete(e.key.toLowerCase());
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let lastMode: 'orbit' | 'walk' = cameraModeRef.current;

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

      let lastCompassDeg = NaN;

      interface LabelLayoutItem {
        sprite: THREE.Sprite;
        dCam: number;
        sx: number;
        sy: number;
        wPx: number;
        hPx: number;
        pxPerMeter: number;
        worldScaleY: number;
        normH: number;
        isSelected: boolean;
        baseX: number;
        baseY: number;
        baseZ: number;
        crownY: number;
      }
      const labelLayoutItems: LabelLayoutItem[] = [];
      const placedBoxes: Array<{ sx: number; sy: number; hw: number; hh: number }> = [];

      const updateDynamicLabels = (delta: number, instant: boolean) => {
        if (!activeLabelsGroup || !activeLabelsGroup.visible) {
          labelLeadersLine.visible = false;
          return;
        }

        const viewW = container.clientWidth || window.innerWidth;
        const viewH = container.clientHeight || window.innerHeight;
        if (viewW <= 0 || viewH <= 0) {
          labelLeadersLine.visible = false;
          return;
        }

        camera.updateMatrixWorld();
        _camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
        const halfFovTan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
        const selectedId =
          selectedPickRef.current && !selectedPickRef.current.isShadeTree
            ? selectedPickRef.current.id
            : null;

        labelLayoutItems.length = 0;

        for (let i = 0; i < activeLabelsGroup.children.length; i++) {
          const sprite = activeLabelsGroup.children[i] as THREE.Sprite;
          if (!sprite.visible) continue;

          const baseX = Number(sprite.userData?.baseX ?? sprite.position.x);
          const baseY = Number(sprite.userData?.baseY ?? sprite.position.y);
          const baseZ = Number(sprite.userData?.baseZ ?? sprite.position.z);
          const crownY = Number(sprite.userData?.crownY ?? Math.max(0.5, baseY - 0.45));
          const baseScaleX = Number(sprite.userData?.baseScaleX) || 3.8;
          const baseScaleY = Number(sprite.userData?.baseScaleY) || 1.14;
          const normW = Number(sprite.userData?.normW) || 0.72;
          const normH = Number(sprite.userData?.normH) || 0.78;

          _labelCamPos.set(baseX, baseY, baseZ).applyMatrix4(camera.matrixWorldInverse);
          const dCam = -_labelCamPos.z;
          if (dCam <= 0.6) {
            sprite.userData.smoothLiftPx = 0;
            continue;
          }

          _labelProj.set(baseX, baseY, baseZ).project(camera);
          if (Math.abs(_labelProj.x) > 1.35 || Math.abs(_labelProj.y) > 1.35 || _labelProj.z > 1) {
            sprite.userData.smoothLiftPx = 0;
            continue;
          }

          const sx = (_labelProj.x * 0.5 + 0.5) * viewW;
          const sy = (-_labelProj.y * 0.5 + 0.5) * viewH;

          // Distance-adaptive scale: compact foreground pills, legible distant pills
          const distMul = THREE.MathUtils.clamp(Math.pow(dCam / 22, 0.75), 0.44, 1.72);
          const isSelected = selectedId !== null && sprite.userData?.treeId === selectedId;
          const selBoost = isSelected ? 1.12 : 1.0;
          const worldScaleX = baseScaleX * distMul * selBoost;
          const worldScaleY = baseScaleY * distMul * selBoost;

          sprite.scale.set(worldScaleX, worldScaleY, 1);

          const pxPerMeter = viewH / (2 * dCam * halfFovTan);
          const wPx = worldScaleX * normW * pxPerMeter;
          const hPx = worldScaleY * normH * pxPerMeter;

          labelLayoutItems.push({
            sprite,
            dCam,
            sx,
            sy,
            wPx,
            hPx,
            pxPerMeter,
            worldScaleY,
            normH,
            isSelected,
            baseX,
            baseY,
            baseZ,
            crownY,
          });
        }

        if (labelLayoutItems.length === 0) {
          labelLeadersLine.visible = false;
          return;
        }

        // Deterministic front-to-back / bottom-to-top sort (selected badge always anchored first)
        labelLayoutItems.sort((a, b) => {
          if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
          if (Math.abs(a.dCam - b.dCam) > 0.35) return a.dCam - b.dCam;
          if (Math.abs(b.sy - a.sy) > 2) return b.sy - a.sy;
          return a.sx - b.sx;
        });

        const requiredFloats = labelLayoutItems.length * 6;
        if (labelLeaderPositions.length < requiredFloats) {
          labelLeaderPositions = new Float32Array(requiredFloats);
          const attr = new THREE.BufferAttribute(labelLeaderPositions, 3);
          attr.setUsage(THREE.DynamicDrawUsage);
          labelLeaderGeom.setAttribute('position', attr);
        }

        placedBoxes.length = 0;
        const padX = 5;
        const padY = 4;
        const maxLiftPx = Math.min(230, viewH * 0.35);
        const smoothAlpha = instant ? 1 : Math.min(1, delta * 14);
        let leaderFloatIdx = 0;

        for (let i = 0; i < labelLayoutItems.length; i++) {
          const item = labelLayoutItems[i];
          const hw = item.wPx * 0.5 + padX;
          const hh = item.hPx * 0.5 + padY;

          let targetSy = item.sy;
          for (let pass = 0; pass < 10; pass++) {
            let bumped = false;
            for (let j = 0; j < placedBoxes.length; j++) {
              const p = placedBoxes[j];
              if (
                Math.abs(item.sx - p.sx) < hw + p.hw &&
                Math.abs(targetSy - p.sy) < hh + p.hh
              ) {
                const nextSy = p.sy - (p.hh + hh);
                if (nextSy < targetSy) {
                  targetSy = nextSy;
                  bumped = true;
                }
              }
            }
            if (!bumped) break;
          }

          const targetLiftPx = THREE.MathUtils.clamp(item.sy - targetSy, 0, maxLiftPx);
          const prevLiftPx = Number(item.sprite.userData.smoothLiftPx) || 0;
          const liftPx =
            smoothAlpha >= 0.99
              ? targetLiftPx
              : prevLiftPx + (targetLiftPx - prevLiftPx) * smoothAlpha;
          item.sprite.userData.smoothLiftPx = liftPx;

          placedBoxes.push({
            sx: item.sx,
            sy: item.sy - targetLiftPx,
            hw,
            hh,
          });

          const liftM = liftPx / item.pxPerMeter;
          item.sprite.position.set(
            item.baseX + _camUp.x * liftM,
            item.baseY + _camUp.y * liftM,
            item.baseZ + _camUp.z * liftM
          );
          item.sprite.renderOrder = item.isSelected
            ? 40
            : 20 + Math.max(0, Math.min(18, Math.round(18 - item.dCam * 0.2)));

          if (liftPx > 5) {
            const pillBottomOffsetM = item.worldScaleY * item.normH * 0.45;
            labelLeaderPositions[leaderFloatIdx++] = item.baseX;
            labelLeaderPositions[leaderFloatIdx++] = item.crownY;
            labelLeaderPositions[leaderFloatIdx++] = item.baseZ;
            labelLeaderPositions[leaderFloatIdx++] =
              item.sprite.position.x - _camUp.x * pillBottomOffsetM;
            labelLeaderPositions[leaderFloatIdx++] =
              item.sprite.position.y - _camUp.y * pillBottomOffsetM;
            labelLeaderPositions[leaderFloatIdx++] =
              item.sprite.position.z - _camUp.z * pillBottomOffsetM;
          }
        }

        const vertCount = leaderFloatIdx / 3;
        if (vertCount > 0) {
          const posAttr = labelLeaderGeom.getAttribute('position') as THREE.BufferAttribute;
          posAttr.needsUpdate = true;
          labelLeaderGeom.setDrawRange(0, vertCount);
          labelLeadersLine.visible = true;
        } else {
          labelLeadersLine.visible = false;
        }
      };

      const tick = () => {
      if (disposed) return;
      const delta = Math.min(0.05, clock.getDelta());

      if (cameraModeRef.current !== lastMode) {
        lastMode = cameraModeRef.current;
        setInitialCameraForMode(lastMode);
      }

      if (cameraModeRef.current === 'orbit') {
        if (focusGoal && focusGoal.active) {
          const alpha = isSoftwareGl ? 1 : Math.min(1, delta * 5.5);
          controls.target.lerp(focusGoal.target, alpha);
          camera.position.lerp(focusGoal.position, alpha);
          if (
            controls.target.distanceTo(focusGoal.target) < 0.06 &&
            camera.position.distanceTo(focusGoal.position) < 0.1
          ) {
            controls.target.copy(focusGoal.target);
            camera.position.copy(focusGoal.position);
            focusGoal = null;
          }
        }
        controls.update();
      } else {
        const forwardInput =
          (walkState.keys.has('z') || walkState.keys.has('w') || walkState.keys.has('arrowup') ? 1 : 0) -
          (walkState.keys.has('s') || walkState.keys.has('arrowdown') ? 1 : 0);
        const sideInput =
          (walkState.keys.has('d') || walkState.keys.has('arrowright') ? 1 : 0) -
          (walkState.keys.has('q') || walkState.keys.has('a') || walkState.keys.has('arrowleft') ? 1 : 0);

        const speed = walkState.keys.has('shift') ? 8.5 : 4.2;
        _forward.set(-Math.sin(walkState.yaw), 0, -Math.cos(walkState.yaw));
        _right.crossVectors(_forward, _up).normalize();

        if (forwardInput !== 0 || sideInput !== 0) {
          const len = Math.hypot(forwardInput, sideInput);
          const fStep = (forwardInput / len) * speed * delta;
          const sStep = (sideInput / len) * speed * delta;
          camera.position.x = THREE.MathUtils.clamp(
            camera.position.x + _forward.x * fStep + _right.x * sStep,
            -walkBoundX,
            walkBoundX
          );
          camera.position.z = THREE.MathUtils.clamp(
            camera.position.z + _forward.z * fStep + _right.z * sStep,
            -walkBoundZ,
            walkBoundZ
          );
        }
        camera.position.y = EYE_HEIGHT_M;
        _lookTarget.set(
          camera.position.x - Math.sin(walkState.yaw) * Math.cos(walkState.pitch),
          camera.position.y + Math.sin(walkState.pitch),
          camera.position.z - Math.cos(walkState.yaw) * Math.cos(walkState.pitch)
        );
        camera.lookAt(_lookTarget);
      }

      // Dynamic distance scaling + screen-space anti-overlap staggering for species/variety badges
      updateDynamicLabels(delta, needsInstantLabelLayout);
      needsInstantLabelLayout = false;

      // Update live 3D HUD compass rotation directly on DOM ref (zero React re-renders)
      if (compassDialRef.current) {
        camera.getWorldDirection(_camDir);
        const flen = Math.hypot(_camDir.x, _camDir.z);
        if (flen > 1e-4) {
          const fnx = _camDir.x / flen;
          const fnz = _camDir.z / flen;
          const rnx = -fnz;
          const rnz = fnx;
          const nRight = northDirX * rnx + northDirZ * rnz;
          const nUp = northDirX * fnx + northDirZ * fnz;
          const deg = (Math.atan2(nRight, nUp) * 180) / Math.PI;
          if (!Number.isFinite(lastCompassDeg) || Math.abs(deg - lastCompassDeg) > 0.2) {
            lastCompassDeg = deg;
            compassDialRef.current.style.transform = `rotate(${deg.toFixed(1)}deg)`;
          }
        }
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.removeEventListener('start', cancelFocus);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      clearAndDisposeGroup(selectionOverlayGroup);
      clearAndDisposeGroup(hoverOverlayGroup);
      clearAndDisposeGroup(measureOverlayGroup);
      scene.remove(labelLeadersLine);
      labelLeaderGeom.dispose();
      labelLeaderMat.dispose();
      if (currentGroup) disposeObjectTree(currentGroup);
      disposeObjectTree(sunGroup);
      sunHaloTex.dispose();
      disposeObjectTree(skyDome);
      badgeMaterialCache.forEach(({ material }) => {
        material.map?.dispose();
        material.dispose();
      });
      badgeMaterialCache.clear();
      textures.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [terrain, treesSceneKey, shadeTrees, structures, borderHedges, northAngle, backgroundImageUrl]);

  const renderPollinatorLinkRow = (link: PollinationLinkAnalysis) => {
    const isPlanned = link.otherTree?.status === 'planned';
    const label = link.otherTree?.variety
      ? `${link.otherTree.species} · ${link.otherTree.variety}`
      : link.otherTree?.species || 'Arbre';

    return (
      <button
        key={`${link.direction}-${link.otherTreeId}`}
        type="button"
        onClick={() => handleSelectAndFocus(link.otherTreeId)}
        className="w-full text-left flex items-start justify-between gap-2 p-2 rounded-xl bg-stone-50 hover:bg-emerald-50/70 border border-stone-200/80 hover:border-emerald-200 transition-colors cursor-pointer"
        title="Cliquer pour sélectionner et centrer cet arbre"
      >
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-stone-800 truncate flex items-center gap-1.5">
            <span className="truncate">{label}</span>
            {isPlanned && (
              <span className="shrink-0 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                Projet
              </span>
            )}
          </div>
          <div className="text-[11px] text-stone-500 mt-0.5 leading-snug">
            {link.reason}
          </div>
        </div>
        <div className="shrink-0 flex flex-col items-end gap-1">
          <span className="text-[11px] font-semibold text-stone-700 tabular-nums">
            {formatMeters(link.distanceCm)}
          </span>
          <span
            className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${getDistanceBadgeClass(
              link.distanceQuality
            )}`}
          >
            {link.distanceQualityLabel}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#cde2f2] select-none overflow-hidden">
      {/* Dedicated WebGL canvas container outside React overlays */}
      <div
        ref={mountRef}
        className={`w-full h-full ${cameraMode === 'walk' ? 'cursor-grab active:cursor-grabbing' : 'cursor-move'}`}
      />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-stone-100/95">
          <div className="max-w-md bg-white border border-stone-200 rounded-2xl p-6 text-center space-y-4 shadow-lg">
            <p className="text-stone-800 font-semibold">{webglError}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-medium cursor-pointer"
            >
              Revenir au plan 2D
            </button>
          </div>
        </div>
      )}

      {/* Minimal top-left title badge + active species filter chip */}
      <div className="absolute top-4 left-4 flex flex-wrap items-center gap-2 max-w-[calc(100vw-11rem)]">
        <div className="flex items-center gap-3 px-4 py-2 rounded-2xl bg-white/95 border border-stone-200 shadow-md">
          <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Trees className="w-4 h-4" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-stone-900">
              Balade 3D · {terrainName || 'Verger'}
            </div>
            <div className="text-[11px] text-stone-500">
              {trees.length} arbre{trees.length > 1 ? 's' : ''} · {structures.length + borderHedges.length} structure
              {structures.length + borderHedges.length > 1 ? 's' : ''}
              {isReadOnly ? ' · Lecture seule' : ''}
            </div>
          </div>
        </div>

        {activeSpeciesFilter && (() => {
          const activeEntry = speciesLegend.find((s) => s.key === activeSpeciesFilter);
          if (!activeEntry) return null;
          return (
            <button
              type="button"
              onClick={() => setActiveSpeciesFilter(null)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-emerald-900/92 hover:bg-emerald-950 text-white text-xs font-semibold shadow-md transition-colors cursor-pointer"
              title="Retirer le filtre d'espèce"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60"
                style={{ backgroundColor: activeEntry.color }}
              />
              <span>
                Filtre : {activeEntry.label} ({activeEntry.count})
              </span>
              <X className="w-3.5 h-3.5 opacity-80" />
            </button>
          );
        })()}
      </div>

      {/* Top-right interactive 3D compass + close button */}
      <div className="absolute top-4 right-4 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => alignNorthFnRef.current?.()}
          className="relative w-14 h-14 rounded-full bg-white/95 hover:bg-white border border-stone-200 shadow-md flex items-center justify-center cursor-pointer transition-transform active:scale-95"
          title="Boussole 3D en direct · Cliquer pour orienter la caméra face au Nord"
          aria-label="Boussole 3D — Orienter face au Nord"
        >
          {/* Subtle top index pip showing camera forward direction */}
          <div className="absolute top-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-stone-400" />
          <div
            ref={compassDialRef}
            className="relative w-12 h-12 flex items-center justify-center"
            style={{ willChange: 'transform' }}
          >
            <svg viewBox="0 0 64 64" className="w-full h-full">
              <circle cx="32" cy="32" r="29" fill="none" stroke="#e7e5e4" strokeWidth="1.2" />
              <line x1="32" y1="6" x2="32" y2="10" stroke="#dc2626" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="32" y1="54" x2="32" y2="58" stroke="#a8a29e" strokeWidth="1.4" strokeLinecap="round" />
              <line x1="6" y1="32" x2="10" y2="32" stroke="#a8a29e" strokeWidth="1.4" strokeLinecap="round" />
              <line x1="54" y1="32" x2="58" y2="32" stroke="#a8a29e" strokeWidth="1.4" strokeLinecap="round" />
              <polygon points="32,16 36.2,32 27.8,32" fill="#dc2626" />
              <polygon points="32,48 36.2,32 27.8,32" fill="#d6d3d1" />
              <circle cx="32" cy="32" r="2.6" fill="#44403c" />
              <text
                x="32"
                y="13.5"
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="800"
                fill="#b91c1c"
                style={{ fontFamily: 'system-ui, sans-serif' }}
              >
                N
              </text>
              <text
                x="32"
                y="53.5"
                textAnchor="middle"
                fontSize="7"
                fontWeight="700"
                fill="#78716c"
                style={{ fontFamily: 'system-ui, sans-serif' }}
              >
                S
              </text>
              <text
                x="52.5"
                y="34.4"
                textAnchor="middle"
                fontSize="7"
                fontWeight="700"
                fill="#78716c"
                style={{ fontFamily: 'system-ui, sans-serif' }}
              >
                E
              </text>
              <text
                x="11.5"
                y="34.4"
                textAnchor="middle"
                fontSize="7"
                fontWeight="700"
                fill="#78716c"
                style={{ fontFamily: 'system-ui, sans-serif' }}
              >
                O
              </text>
            </svg>
          </div>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-stone-900/92 hover:bg-stone-900 text-white text-xs font-semibold shadow-md transition-colors cursor-pointer"
          title="Fermer la vue 3D (Échap)"
        >
          <X className="w-4 h-4" />
          <span>Quitter la 3D</span>
        </button>
      </div>

      {/* Collapsible species legend panel (solid translucent card on left, no backdrop-blur) */}
      {showLegend && (
        <div className="absolute top-20 left-4 w-[min(265px,calc(100vw-2rem))] max-h-[calc(100vh-220px)] flex flex-col rounded-2xl bg-white/95 border border-stone-200 shadow-xl overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-stone-200/80 flex items-center justify-between gap-2 bg-stone-50/90">
            <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900">
              <Palette className="w-3.5 h-3.5 text-emerald-700" />
              <span>Catalogue ({speciesLegend.length})</span>
            </div>
            <div className="flex items-center gap-1">
              {activeSpeciesFilter && (
                <button
                  type="button"
                  onClick={() => setActiveSpeciesFilter(null)}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-stone-200/80 hover:bg-stone-300/80 text-stone-800 cursor-pointer"
                >
                  Toutes
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowLegend(false)}
                className="p-0.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/70 cursor-pointer"
                title="Fermer la légende"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="p-2 overflow-y-auto space-y-1">
            {speciesLegend.map((entry) => {
              const isActive = activeSpeciesFilter === entry.key;
              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() =>
                    setActiveSpeciesFilter((prev) => (prev === entry.key ? null : entry.key))
                  }
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs transition-colors border cursor-pointer ${
                    isActive
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                      : 'bg-transparent border-transparent hover:bg-stone-100 text-stone-800'
                  }`}
                  title="Cliquer pour mettre cette espèce en évidence"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="truncate">{entry.label}</span>
                  </span>
                  <span className="text-[11px] font-semibold text-stone-500 tabular-nums shrink-0">
                    {entry.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive 3D tree distance & adult canopy clearance panel */}
      {measureMode && (
        <div className="absolute top-20 right-4 w-[min(324px,calc(100vw-2rem))] rounded-2xl bg-white/95 border border-stone-200 shadow-xl overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-stone-200/80 flex items-center justify-between gap-2 bg-amber-50/75">
            <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900">
              <Ruler className="w-3.5 h-3.5 text-amber-700" />
              <span>Mesure de distance 3D</span>
            </div>
            <div className="flex items-center gap-1">
              {measurePair.aId && (
                <button
                  type="button"
                  onClick={() => {
                    setMeasurePair({ aId: null, bId: null });
                    setMeasureHoverId(null);
                  }}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-lg bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 cursor-pointer"
                >
                  Effacer
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleMeasureMode}
                className="p-0.5 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-200/70 cursor-pointer"
                title="Quitter l'outil de mesure (Échap)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-3.5 space-y-2.5 text-xs">
            {!measureAnalysis?.nodeA && (
              <p className="text-stone-600 leading-relaxed">
                Cliquez sur un premier arbre pour poser son point de départ et afficher son cercle d’envergure adulte au sol.
              </p>
            )}

            {measureAnalysis?.nodeA && !measureAnalysis.nodeB && (
              <div className="space-y-2">
                <div className="p-2 rounded-xl bg-stone-50 border border-stone-200/80">
                  <div className="text-[10px] font-semibold text-stone-500 uppercase tracking-wide">
                    Arbre A
                  </div>
                  <div className="font-semibold text-stone-900 truncate mt-0.5">
                    {measureAnalysis.nodeA.label}
                  </div>
                  <div className="text-[11px] text-stone-500 tabular-nums mt-0.5">
                    Envergure adulte : Ø {formatMeasureMeters(measureAnalysis.nodeA.adultDiameterM)}
                  </div>
                </div>
                <p className="text-stone-600 leading-snug">
                  Survolez puis cliquez sur un second arbre pour mesurer l’entraxe et l’espace libre à maturité.
                </p>
              </div>
            )}

            {measureAnalysis?.nodeA && measureAnalysis.nodeB && measureAnalysis.distanceM !== null && measureAnalysis.clearanceM !== null && (
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-200/80">
                    <span className="font-semibold text-stone-800 truncate">
                      {measureAnalysis.nodeA.label}
                    </span>
                    <span className="text-[10px] text-stone-500 tabular-nums shrink-0">
                      Ø {formatMeasureMeters(measureAnalysis.nodeA.adultDiameterM)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-stone-50 border border-stone-200/80">
                    <span className="font-semibold text-stone-800 truncate">
                      {measureAnalysis.nodeB.label}
                    </span>
                    <span className="text-[10px] text-stone-500 tabular-nums shrink-0">
                      Ø {formatMeasureMeters(measureAnalysis.nodeB.adultDiameterM)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200">
                    <div className="text-[10px] text-stone-500">
                      Entraxe {measureAnalysis.isPreview ? '(aperçu)' : ''}
                    </div>
                    <div className="text-base font-bold text-stone-900 tabular-nums mt-0.5">
                      {formatMeasureMeters(measureAnalysis.distanceM)}
                    </div>
                  </div>
                  <div
                    className={`p-2.5 rounded-xl border ${
                      measureAnalysis.clearanceM >= 0.15
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : measureAnalysis.clearanceM > -0.2
                          ? 'bg-amber-50 border-amber-200 text-amber-950'
                          : 'bg-rose-50 border-rose-200 text-rose-950'
                    }`}
                  >
                    <div className="text-[10px] opacity-80">Houppiers adultes</div>
                    <div className="text-sm font-bold tabular-nums mt-0.5">
                      {measureAnalysis.clearanceM >= 0.15
                        ? `+${formatMeasureMeters(measureAnalysis.clearanceM)} libre`
                        : measureAnalysis.clearanceM > -0.2
                          ? 'Tangents (0 m)'
                          : `-${formatMeasureMeters(Math.abs(measureAnalysis.clearanceM))}`}
                    </div>
                  </div>
                </div>

                {measureAnalysis.clearanceM <= -0.2 && (
                  <div className="text-[11px] text-rose-800 bg-rose-50/70 border border-rose-200/80 rounded-xl px-2.5 py-1.5 leading-snug">
                    Chevauchement prévu de {formatMeasureMeters(Math.abs(measureAnalysis.clearanceM))} entre les frondaisons adultes.
                  </div>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMeasurePair({ aId: null, bId: null });
                      setMeasureHoverId(null);
                    }}
                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-semibold border border-stone-200 transition-colors cursor-pointer"
                  >
                    Nouvelle mesure
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleMeasureMode}
                    className="py-1.5 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold transition-colors cursor-pointer"
                  >
                    Terminer
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Selected tree info & pollination panel (solid translucent card, generous bottom margin) */}
      {selectedDetails && !measureMode && (
        <div className="absolute top-20 right-4 w-[min(332px,calc(100vw-2rem))] max-h-[calc(100vh-220px)] flex flex-col rounded-2xl bg-white/95 border border-stone-200 shadow-xl overflow-hidden">
          {/* Card Header */}
          <div className="px-4 py-3 border-b border-stone-200/80 flex items-start justify-between gap-2 bg-stone-50/90">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                {selectedDetails.kind === 'fruit' && (
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                    style={{
                      backgroundColor:
                        treeDataById.get(selectedDetails.tree.id)?.catalogColor || '#10b981',
                    }}
                    title="Couleur catalogue de l'espèce"
                  />
                )}
                <h3 className="text-sm font-bold text-stone-900 leading-snug">
                  {selectedDetails.kind === 'shade'
                    ? selectedDetails.structure.name || 'Arbre d’ombrage'
                    : selectedDetails.tree.species || 'Arbre fruitier'}
                </h3>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                    selectedDetails.kind === 'shade'
                      ? 'bg-stone-100 text-stone-700 border-stone-300'
                      : selectedDetails.tree.status === 'planned'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}
                >
                  {selectedDetails.kind === 'shade'
                    ? 'Ombrage'
                    : selectedDetails.tree.status === 'planned'
                      ? 'En projet'
                      : 'Planté'}
                </span>
              </div>
              {selectedDetails.kind === 'fruit' && selectedDetails.tree.variety && (
                <div className="text-xs font-medium text-emerald-800 mt-0.5">
                  {selectedDetails.tree.variety}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedPick(null)}
              className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/70 transition-colors cursor-pointer"
              title="Fermer la fiche (Échap)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="p-3.5 overflow-y-auto space-y-3.5 text-xs select-text">
            {/* Quick camera & measurement actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => focusTreeFnRef.current?.(selectedPick!.id, false)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-colors cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{cameraMode === 'walk' ? 'Regarder' : 'Centrer'}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleMeasureMode}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold border border-amber-200 transition-colors cursor-pointer"
                title="Mesurer la distance entre cet arbre et un autre arbre"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>Mesurer</span>
              </button>
              {cameraMode === 'walk' && (
                <button
                  type="button"
                  onClick={() => focusTreeFnRef.current?.(selectedPick!.id, true)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-semibold border border-stone-200 transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Maquette</span>
                </button>
              )}
            </div>

            {/* Key dimensions & specs */}
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2 rounded-xl bg-stone-50 border border-stone-200/70">
                <div className="flex items-center gap-1 text-[10px] text-stone-500">
                  <Ruler className="w-3 h-3" />
                  <span>Hauteur (adulte)</span>
                </div>
                <div className="font-semibold text-stone-800 mt-0.5 tabular-nums">
                  {formatMeters(selectedDetails.heightCm)}
                </div>
              </div>
              <div className="p-2 rounded-xl bg-stone-50 border border-stone-200/70">
                <div className="flex items-center gap-1 text-[10px] text-stone-500">
                  <Trees className="w-3 h-3" />
                  <span>Envergure</span>
                </div>
                <div className="font-semibold text-stone-800 mt-0.5 tabular-nums">
                  {formatMeters(selectedDetails.spacingCm)}
                </div>
              </div>

              {selectedDetails.kind === 'fruit' && selectedDetails.tree.rootstock && (
                <div className="p-2 rounded-xl bg-stone-50 border border-stone-200/70 col-span-2">
                  <div className="text-[10px] text-stone-500">Porte-greffe</div>
                  <div className="font-semibold text-stone-800 mt-0.5">
                    {selectedDetails.tree.rootstock}
                  </div>
                </div>
              )}

              {selectedDetails.kind === 'fruit' && formatDateFr(selectedDetails.tree.datePlanted) && (
                <div className="p-2 rounded-xl bg-stone-50 border border-stone-200/70">
                  <div className="flex items-center gap-1 text-[10px] text-stone-500">
                    <Calendar className="w-3 h-3" />
                    <span>Plantation</span>
                  </div>
                  <div className="font-semibold text-stone-800 mt-0.5 tabular-nums">
                    {formatDateFr(selectedDetails.tree.datePlanted)}
                  </div>
                </div>
              )}

              {selectedDetails.kind === 'fruit' && selectedDetails.tree.expectedYield ? (
                <div className="p-2 rounded-xl bg-stone-50 border border-stone-200/70">
                  <div className="flex items-center gap-1 text-[10px] text-stone-500">
                    <Scale className="w-3 h-3" />
                    <span>Rendement prévu</span>
                  </div>
                  <div className="font-semibold text-stone-800 mt-0.5 tabular-nums">
                    {selectedDetails.tree.expectedYield}{' '}
                    {selectedDetails.tree.expectedYieldUnit || 'kg'}
                  </div>
                </div>
              ) : null}

              {selectedDetails.kind === 'fruit' && selectedDetails.harvestSummary && (
                <div className="p-2 rounded-xl bg-emerald-50/60 border border-emerald-200/70 col-span-2">
                  <div className="text-[10px] text-emerald-800 font-medium">Récolte</div>
                  <div className="font-semibold text-emerald-950 mt-0.5">
                    {selectedDetails.harvestSummary}
                    {selectedDetails.storageSummary && (
                      <span className="font-normal text-stone-600">
                        {' '}· Conservation : {selectedDetails.storageSummary}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Vine / climbing plant trellis orientation control (hidden in read-only mode) */}
            {!isReadOnly && selectedDetails.kind === 'fruit' && isVineSpecies(selectedDetails.tree.species) && (() => {
              const tree = selectedDetails.tree;
              const currentDeg =
                vineRotationDrafts[tree.id] ??
                (typeof tree.rotation === 'number' && Number.isFinite(tree.rotation)
                  ? Math.round(((tree.rotation % 180) + 180) % 180) % 180
                  : 0);
              const nearestBorderDeg =
                tree.positionX !== undefined && tree.positionY !== undefined
                  ? computeNearestBorderAngleDeg(tree.positionX, tree.positionY, terrain)
                  : null;
              return (
                <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-950">
                      <RotateCw className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Orientation du palissage</span>
                    </div>
                    <span className="text-[11px] font-mono font-bold text-emerald-800 bg-white px-1.5 py-0.5 rounded border border-emerald-200 tabular-nums">
                      {currentDeg}°
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applyVineRotationImmediate(tree.id, currentDeg - 15, true)}
                      className="px-1.5 py-1 rounded-lg text-[10px] font-semibold bg-white hover:bg-emerald-100 text-stone-700 border border-stone-200 cursor-pointer shrink-0"
                    >
                      -15°
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={179}
                      step={1}
                      value={currentDeg}
                      onChange={(e) => applyVineRotationImmediate(tree.id, Number(e.target.value), false)}
                      onPointerUp={(e) =>
                        applyVineRotationImmediate(tree.id, Number((e.target as HTMLInputElement).value), true)
                      }
                      onKeyUp={(e) =>
                        applyVineRotationImmediate(tree.id, Number((e.target as HTMLInputElement).value), true)
                      }
                      className="flex-1 accent-emerald-600 cursor-pointer"
                      aria-label="Angle du palissage en degrés"
                    />
                    <button
                      type="button"
                      onClick={() => applyVineRotationImmediate(tree.id, currentDeg + 15, true)}
                      className="px-1.5 py-1 rounded-lg text-[10px] font-semibold bg-white hover:bg-emerald-100 text-stone-700 border border-stone-200 cursor-pointer shrink-0"
                    >
                      +15°
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { deg: 0, label: '0° H' },
                      { deg: 45, label: '45°' },
                      { deg: 90, label: '90° V' },
                      { deg: 135, label: '135°' },
                    ].map((preset) => (
                      <button
                        key={preset.deg}
                        type="button"
                        onClick={() => applyVineRotationImmediate(tree.id, preset.deg, true)}
                        className={`py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                          currentDeg === preset.deg
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-stone-700 border-stone-200 hover:bg-emerald-50 hover:border-emerald-300'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  {nearestBorderDeg !== null && (
                    <div className="flex flex-col gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => applyVineRotationImmediate(tree.id, nearestBorderDeg, true)}
                        className="w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition-colors cursor-pointer"
                      >
                        Aligner sur le mur/bord proche ({nearestBorderDeg}°)
                      </button>
                      <button
                        type="button"
                        onClick={handleAlignAllVinesToBorders}
                        className="w-full py-1 px-2.5 rounded-lg text-[10px] font-semibold bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-200 transition-colors cursor-pointer"
                      >
                        Aligner toutes les vignes sur leur bord
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Shade tree short note */}
            {selectedDetails.kind === 'shade' && (
              <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-stone-600 leading-relaxed">
                Arbre d’ombrage ou de structure présent sur le plan. Il ne participe pas à la
                pollinisation des fruitiers.
              </div>
            )}

            {/* Full pollination analysis */}
            {selectedDetails.kind === 'fruit' && (
              <div className="space-y-2.5 pt-2 border-t border-stone-200/80">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900">
                    <Flower2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Pollinisation</span>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-lg border ${getFertilityBadgeClass(
                      selectedDetails.pollination.targetProfile.fertility
                    )}`}
                  >
                    {selectedDetails.pollination.targetProfile.fertilityLabel}
                  </span>
                </div>

                <div className="text-[11px] text-stone-600 leading-snug bg-stone-50 p-2 rounded-xl border border-stone-200/70">
                  <div>
                    <span className="font-semibold text-stone-800">Groupe :</span>{' '}
                    {selectedDetails.pollination.targetProfile.botanicalGroupLabel}
                  </div>
                  <div className="mt-0.5">
                    <span className="font-semibold text-stone-800">Floraison :</span>{' '}
                    {selectedDetails.pollination.targetProfile.bloomLabel}
                  </div>
                  {selectedDetails.pollination.targetProfile.notes && (
                    <div className="mt-1 text-stone-500 italic">
                      {selectedDetails.pollination.targetProfile.notes}
                    </div>
                  )}
                </div>

                {/* Warning if cross-pollination needed and no incoming compatible tree */}
                {selectedDetails.pollination.targetProfile.needsCrossPollinator &&
                  selectedDetails.pollination.pollinatedBy.length === 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-[11px]">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Aucun pollinisateur compatible trouvé sur le plan</span>
                      </div>
                      {selectedDetails.pollination.targetProfile.goodPollinatorSuggestions.length >
                        0 && (
                        <div className="text-[11px] text-amber-800 leading-snug">
                          Conseillés :{' '}
                          {selectedDetails.pollination.targetProfile.goodPollinatorSuggestions
                            .slice(0, 4)
                            .join(', ')}
                        </div>
                      )}
                    </div>
                  )}

                {/* Mutual links */}
                {selectedDetails.mutualLinks.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                      <ArrowLeftRight className="w-3 h-3" />
                      <span>Pollinisation mutuelle ({selectedDetails.mutualLinks.length})</span>
                    </div>
                    <div className="space-y-1.5">
                      {selectedDetails.mutualLinks.map(renderPollinatorLinkRow)}
                    </div>
                  </div>
                )}

                {/* Incoming only links */}
                {selectedDetails.incomingOnlyLinks.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-800">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-600 shrink-0" />
                      <ArrowDownLeft className="w-3 h-3" />
                      <span>Pollinisé par ({selectedDetails.incomingOnlyLinks.length})</span>
                    </div>
                    <div className="space-y-1.5">
                      {selectedDetails.incomingOnlyLinks.map(renderPollinatorLinkRow)}
                    </div>
                  </div>
                )}

                {/* Outgoing only links */}
                {selectedDetails.outgoingOnlyLinks.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                      <ArrowUpRight className="w-3 h-3" />
                      <span>Pollinise ({selectedDetails.outgoingOnlyLinks.length})</span>
                    </div>
                    <div className="space-y-1.5">
                      {selectedDetails.outgoingOnlyLinks.map(renderPollinatorLinkRow)}
                    </div>
                  </div>
                )}

                {/* Same-family but incompatible */}
                {selectedDetails.pollination.sameFamilyIncompatibles.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowIncompatibles((v) => !v)}
                      className="text-[11px] font-medium text-stone-500 hover:text-stone-800 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {showIncompatibles ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                      <span>
                        Même famille non compatibles (
                        {selectedDetails.pollination.sameFamilyIncompatibles.length})
                      </span>
                    </button>
                    {showIncompatibles && (
                      <div className="mt-1.5 space-y-1">
                        {selectedDetails.pollination.sameFamilyIncompatibles.map((link) => (
                          <button
                            key={`incomp-${link.otherTreeId}`}
                            type="button"
                            onClick={() => handleSelectAndFocus(link.otherTreeId)}
                            className="w-full text-left flex items-start justify-between gap-2 p-2 rounded-xl bg-stone-50/70 hover:bg-stone-100 border border-stone-200/60 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-stone-700 truncate">
                                {link.otherTree?.species}
                                {link.otherTree?.variety ? ` · ${link.otherTree.variety}` : ''}
                              </div>
                              <div className="text-[10px] text-stone-500">{link.reason}</div>
                            </div>
                            <span className="text-[10px] text-stone-500 tabular-nums shrink-0">
                              {formatMeters(link.distanceCm)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {selectedDetails.pollination.allCompatibleLinks.length === 0 &&
                  !selectedDetails.pollination.targetProfile.needsCrossPollinator && (
                    <div className="text-[11px] text-stone-500">
                      Aucun autre arbre compatible à proximité, mais cette variété est{' '}
                      {selectedDetails.pollination.targetProfile.fertilityLabel.toLowerCase()}.
                    </div>
                  )}
              </div>
            )}

            {/* Notes / comments snippet */}
            {selectedDetails.kind === 'fruit' && selectedDetails.tree.comments?.trim() && (
              <div className="pt-2 border-t border-stone-200/80">
                <div className="text-[10px] font-semibold text-stone-500 uppercase tracking-wide mb-1">
                  Notes
                </div>
                <p className="text-[11px] text-stone-700 whitespace-pre-line leading-relaxed">
                  {selectedDetails.tree.comments.trim()}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unified collapsible 2-row bottom control dock (never clips horizontally) */}
      <div
        className="fixed bottom-4 left-1/2 flex flex-col items-center transition-transform duration-300 w-max max-w-[96vw]"
        style={{
          transform: dockCollapsed
            ? 'translate(-50%, calc(100% - 28px))'
            : 'translate(-50%, 0)',
        }}
      >
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-xl bg-white/95 hover:bg-white border border-b-0 border-stone-200 text-[11px] font-semibold text-stone-600 shadow-sm cursor-pointer whitespace-nowrap"
          title="Afficher / masquer la barre (H)"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'Afficher les contrôles' : 'Masquer'}</span>
        </button>

        <div className="flex flex-col items-center gap-1.5 px-2.5 py-2 rounded-2xl bg-white/95 border border-stone-200 shadow-xl w-full">
          {/* Row 1: Camera Mode, Growth Stage, Season & Sun Time */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 w-full">
            <div className="flex bg-stone-100 p-0.5 rounded-xl border border-stone-200/80 shrink-0">
              <button
                type="button"
                onClick={() => setCameraMode('orbit')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  cameraMode === 'orbit'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
                title="Vue maquette : glisser pour tourner, molette pour zoomer, clic arbre pour infos"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Maquette</span>
              </button>
              <button
                type="button"
                onClick={() => setCameraMode('walk')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  cameraMode === 'walk'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
                title="Balade à pied : ZQSD / Flèches pour avancer, glisser pour regarder, clic arbre pour infos"
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>Balade</span>
              </button>
            </div>

            <div className="flex bg-stone-100 p-0.5 rounded-xl border border-stone-200/80 shrink-0">
              <button
                type="button"
                onClick={() => setGrowthMode('adult')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  growthMode === 'adult'
                    ? 'bg-white text-stone-900 shadow-xs font-semibold'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <Trees className="w-3.5 h-3.5 text-emerald-700" />
                <span>Adulte</span>
              </button>
              <button
                type="button"
                onClick={() => setGrowthMode('young')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  growthMode === 'young'
                    ? 'bg-white text-stone-900 shadow-xs font-semibold'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <Sprout className="w-3.5 h-3.5 text-lime-700" />
                <span>Jeune</span>
              </button>
            </div>

            <div className="flex bg-stone-100 p-0.5 rounded-xl border border-stone-200/80 shrink-0">
              {(
                [
                  { id: 'spring', label: 'Printemps', icon: Flower2, activeClass: 'text-pink-600' },
                  { id: 'summer', label: 'Été', icon: Sun, activeClass: 'text-amber-500' },
                  { id: 'autumn', label: 'Automne', icon: Leaf, activeClass: 'text-orange-600' },
                  { id: 'winter', label: 'Hiver', icon: Snowflake, activeClass: 'text-sky-600' },
                ] as const
              ).map((s) => {
                const Icon = s.icon;
                const isActive = season === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSeason(s.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-stone-900 shadow-xs font-semibold'
                        : 'text-stone-500 hover:text-stone-800 font-medium'
                    }`}
                    title={`Afficher le verger en ${s.label.toLowerCase()}`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? s.activeClass : 'text-stone-400'}`} />
                    <span className="hidden sm:inline">{s.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex bg-stone-100 p-0.5 rounded-xl border border-stone-200/80 shrink-0">
              {(
                [
                  {
                    id: 'morning',
                    label: 'Matin',
                    icon: Sunrise,
                    activeClass: 'text-amber-500',
                    title: "Soleil du matin (Est) · Ombres portées vers l'Ouest",
                  },
                  {
                    id: 'noon',
                    label: 'Midi',
                    icon: Sun,
                    activeClass: 'text-amber-500',
                    title: 'Soleil de midi (Sud) · Ombres courtes vers le Nord',
                  },
                  {
                    id: 'evening',
                    label: 'Soir',
                    icon: Sunset,
                    activeClass: 'text-orange-500',
                    title: "Soleil du soir (Ouest) · Ombres portées vers l'Est",
                  },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const isActive = timeOfDay === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTimeOfDay(t.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-stone-900 shadow-xs font-semibold'
                        : 'text-stone-500 hover:text-stone-800 font-medium'
                    }`}
                    title={t.title}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? t.activeClass : 'text-stone-400'}`} />
                    <span className="hidden sm:inline">{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Badges, Measurement Tool, Layers & Camera Framing */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1.5 border-t border-stone-200/75 w-full">
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                showLabels
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                  : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
              title="Afficher ou masquer les espèces au-dessus des arbres"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Espèces</span>
            </button>

            <button
              type="button"
              onClick={() => setShowVarieties((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                showVarieties
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                  : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
              title="Afficher ou masquer indépendamment les variétés au-dessus des arbres"
            >
              <Tags className="w-3.5 h-3.5" />
              <span>Variétés</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCatalogRings((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                showCatalogRings
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                  : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
              title="Afficher ou masquer les anneaux de couleur du catalogue au pied des arbres"
            >
              <CircleDot className="w-3.5 h-3.5" />
              <span>Anneaux</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                showLegend || activeSpeciesFilter
                  ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                  : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
              title="Ouvrir la légende des couleurs du catalogue et filtrer par espèce"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Légende</span>
            </button>

            <div className="h-4 w-px bg-stone-200 shrink-0 hidden sm:block" />

            <button
              type="button"
              onClick={handleToggleMeasureMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                measureMode
                  ? 'bg-amber-500 border-amber-600 text-white shadow-xs'
                  : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
              }`}
              title="Mesurer la distance exacte et l'espace libre entre deux arbres"
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>Mesurer</span>
            </button>

            {backgroundImageUrl && (
              <button
                type="button"
                onClick={() => setShowBgImage((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                  showBgImage
                    ? 'bg-amber-100 border-amber-300 text-amber-900'
                    : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                }`}
                title="Afficher ou masquer l'image de fond du plan 2D au sol"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Fond 2D</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => topDownNorthFnRef.current?.()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 text-xs font-medium text-stone-700 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              title="Vue de dessus alignée plein Nord (comme le plan 2D)"
            >
              <Compass className="w-3.5 h-3.5 text-rose-600" />
              <span>Dessus N</span>
            </button>

            <button
              type="button"
              onClick={() => resetViewFnRef.current?.()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 text-xs font-medium text-stone-700 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              title="Recentrer la caméra"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Recentrer</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
