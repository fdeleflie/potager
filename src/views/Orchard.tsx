import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, Tree, Note, NoteUpdate, Structure, ConfigItem, SureCoteRecord, BorderHedgeSegment } from '../db';
import { useFirebaseData, fb } from '../hooks/useFirebaseData';
import { useAccess } from '../contexts/AccessContext';
import { Orchard3DPreset } from '../services/accessControl';
import { StructureEditor } from '../components/StructureEditor';
import { NumericInput } from '../components/NumericInput';
import { 
  Trees, Plus, Map as MapIcon, Image as ImageIcon, Trash2, Edit2, 
  Camera, CheckCircle2, XCircle, Sprout, Leaf, Flower2, Apple, Grape, Carrot, 
  Cherry, Citrus, Wheat, Shrub, Palmtree, TreePine, List, Printer, 
  Home, Square, Save, X, Palette, ZoomIn, ZoomOut, Magnet, Lock, Unlock,
  MousePointer2, MapPin, Grid3X3, Ruler, MapPinOff, Search, Sparkles,
  BookOpen, ChevronDown, ChevronUp, Check, ExternalLink, Filter, Layers, Info, History,
  AlertTriangle, ArrowRight, Link2, Crosshair, Compass, ShieldCheck, ClipboardList, RotateCw,
  PanelBottom, PanelRight, Tag, Droplets, Hand, Eye, EyeOff, Maximize2, Minimize2,
  Sun, Ban, ShieldAlert, ArrowUpDown, Copy, Box
} from 'lucide-react';
const Orchard3DView = React.lazy(() => import('../components/orchard3d/Orchard3DView'));
import { v4 as uuidv4 } from 'uuid';
import { ConfirmModal } from '../components/Modals';
import { NoteFollowUpModal } from '../components/NoteFollowUpModal';
import { OrchardSurveyPanel, SurveyExtraInput } from '../components/OrchardPanels';
import { FieldToPlaceItem, OrchardFieldPrintSheet, OrchardPollinationPrintSheet } from '../components/OrchardPanels';
import { ICON_MAP, ICON_LIST, GARDEN_EMOJIS, isEmoji, GARDEN_EMOJI_CATEGORIES } from '../constants';
import { printElement } from '../utils/common';
import { getDistinctColor } from '../utils/common';
import { compressImage } from '../utils/common';
import { getCanonicalCategory, normalizeCategoryKey, isPlantEnabledForOrchardPlan } from '../utils/categories';
import {
  computeVarietySimilarity,
  getVarietyPlantings,
  parsePositiveSpacingCm,
  getConfiguredRootstockSpacingCm,
  resolveVarietySpacingCm,
  getVarietyEffectiveSpacings,
} from '../utils/varietyUtils';
import { getSortedUpdates, getNoteLatestDate, formatDateShortFR, parseSafeDate } from '../utils/notes';
import {
  analyzeAllOrchardPollination,
  analyzeOrchardPollinationForTree,
} from '../utils/harvestStorageData';
import {
  AlignmentGuide,
  CoteCalloutInput,
  ObstacleBoxPx,
  SavedMeasurement,
  SnapPoint,
  SurveyConstraint,
  TerrainGeometry,
  TreeFullSurvey,
  LinearJointNeighborUpdate,
  computeAlignmentAndSnap,
  computeConnectedNeighborUpdatesForJointMove,
  computeConnectedNeighborUpdatesForSegmentMove,
  computeDeportedCoteLabels,
  computeLinearSegmentGeometry,
  computeProximityAnalysis,
  computeTreeFullSurvey,
  findNearestSnapPoint,
  formatMetersLabel,
  getLinearStructureConnectedEnds,
  getLinearStructureEndpoints,
  getNearestPointOnStructureEdge,
  getOrchardSnapPoints,
  getRotatedHalfExtents,
  getTerrainBoundsAt,
  getTreeRadiusCm,
  isLinearStructure,
  isPointInLocalPolygon,
  normalizePolygonToStructureBox,
  resolveTreeSpacingCm,
  solveSurveyPosition,
} from '../utils/orchardGeometry';
import {
  CastShadowImpact,
  MultiSimulatedTreeImpactResult,
  ShadeRiskLevel,
  SimulatedTreeImpactResult,
  SimulatedTreeSpec,
  SunNeedLevel,
  TreeShadeRiskAssessment,
  TreeShadeSource,
  analyzePlantingLocations,
  analyzeSelectedTreeShadowFocus,
  assessOrchardShadeRisks,
  assessStructureSunExposure,
  buildShadowScene,
  buildVisualShadowShapes,
  computeNearestBorderAngleDeg,
  getStructureDefaultHeightCm,
  getTerrainEdges,
  getTreeAutoHeightCm,
  getTreeHeightInfo,
  isVineSpecies,
  resolveSpeciesSunNeed,
  resolveStructureHeightCm,
  resolveStructureShadowProfile,
  shadeRiskLevelRank,
  simulateArbitraryTreesImpact,
} from '../utils/plantingAdvisor';

function buildUShapePoints(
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

function buildLShapePoints(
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

function getLocalPolygonLabelAnchor(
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

type BgWarpOffset = { dx: number; dy: number };
const DEFAULT_BG_WARP: BgWarpOffset[] = [
  { dx: 0, dy: 0 },
  { dx: 0, dy: 0 },
  { dx: 0, dy: 0 },
  { dx: 0, dy: 0 },
];
const BG_WARP_ANCHORS = [
  { u: 0.04, v: 0.03, label: 'Haut-Gauche', short: 'HG' },
  { u: 0.96, v: 0.03, label: 'Haut-Droite', short: 'HD' },
  { u: 0.96, v: 0.97, label: 'Bas-Droite', short: 'BD' },
  { u: 0.04, v: 0.97, label: 'Bas-Gauche', short: 'BG' },
];

function computeWarpMatrix3d(width: number, height: number, warp: BgWarpOffset[]): string | undefined {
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

  // Keep projective denominator safely positive across the whole terrain rectangle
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

export function Orchard({
  setCurrentView,
  initial3DPreset,
}: {
  setCurrentView?: (view: string) => void;
  initial3DPreset?: Orchard3DPreset;
} = {}) {
  const { isReadOnly, isMenuAllowed } = useAccess();
  const { data: config, error: configError } = useFirebaseData<any>('config');
  const terrains = useMemo(() => {
    return (config || []).filter((t:any) => t.type === 'terrain').sort((a:any, b:any) => String(a.value).localeCompare(String(b.value), undefined, { numeric: true, sensitivity: 'base' })) || [];
  }, [config]);
  const rootstockOptions = useMemo(() => {
    if (!config) return [] as string[];
    return config
      .filter((c: any) => c.type === 'rootstock')
      .map((c: any) => (c.value || '').trim())
      .filter(Boolean)
      .sort((a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
  }, [config]);

  const { data: rawTrees, error: treesError } = useFirebaseData<any>('trees');
  const trees = rawTrees;
  const { data: structures, error: structuresError } = useFirebaseData<any>('structures');
  const { data: encyclopedia, error: encError } = useFirebaseData<any>('encyclopedia');

  const error = configError || treesError || structuresError || encError;

  const [selectedTerrainId, setSelectedTerrainId] = useState<string>(() => localStorage.getItem('orchard_selected_terrain') || '');
  const [viewMode, setViewMode] = useState<'plan' | 'list'>('plan');
  const [is3DViewOpen, setIs3DViewOpen] = useState(false);
  const [zoom, setZoom] = useState<number>(() => {
    const savedZoom = localStorage.getItem('orchard_zoom');
    return savedZoom ? parseFloat(savedZoom) : 2;
  }); // 1cm = 2px by default
  const [mousePos, setMousePos] = useState<{x: number, y: number} | null>(null);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [alignGuidesEnabled, setAlignGuidesEnabled] = useState<boolean>(true);
  const [isPlanLocked, setIsPlanLocked] = useState<boolean>(true);
  const [toolMode, setToolMode] = useState<'select' | 'pan' | 'add'>('select');
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measureStart, setMeasureStart] = useState<{ x: number; y: number; label?: string } | null>(null);
  const [savedMeasurements, setSavedMeasurements] = useState<SavedMeasurement[]>([]);
  const [selectedMeasurementId, setSelectedMeasurementId] = useState<string | null>(null);
  const [draggingMeasureEndpoint, setDraggingMeasureEndpoint] = useState<{
    id: string;
    end: 'start' | 'end';
  } | null>(null);
  const [repositioningMeasure, setRepositioningMeasure] = useState<{
    id: string;
    end: 'start' | 'end';
  } | null>(null);
  const [isMeasurementsMenuOpen, setIsMeasurementsMenuOpen] = useState(false);
  const [activeSnapTarget, setActiveSnapTarget] = useState<SnapPoint | null>(null);
  const [activeAlignGuides, setActiveAlignGuides] = useState<AlignmentGuide[]>([]);
  const [relRefId, setRelRefId] = useState<string>('');
  const [relDirection, setRelDirection] = useState<'right' | 'left' | 'down' | 'up'>('right');
  const [relDistanceCm, setRelDistanceCm] = useState<number>(300);
  const [showRelHelper, setShowRelHelper] = useState<boolean>(false);
  const [surveyTarget, setSurveyTarget] = useState<
    | { kind: 'newTree' }
    | { kind: 'editTree' }
    | { kind: 'selectedTree'; treeId: string }
    | { kind: 'structure'; structureId: string }
    | { kind: 'newStructure' }
    | null
  >(null);
  const [surveyUnit, setSurveyUnit] = useState<'cm' | 'm'>('cm');
  const [surveyBorders, setSurveyBorders] = useState<{ left: string; right: string; top: string; bottom: string }>({
    left: '',
    right: '',
    top: '',
    bottom: '',
  });
  const [surveyExtras, setSurveyExtras] = useState<SurveyExtraInput[]>([]);
  const [surveyCandidateIdx, setSurveyCandidateIdx] = useState<number>(0);
  const [surveySureIds, setSurveySureIds] = useState<string[]>([]);
  const [editingArrowCote, setEditingArrowCote] = useState<{
    kind: 'border' | 'structDist' | 'treeDist';
    side?: 'left' | 'right' | 'top' | 'bottom';
    structureId?: string;
    mode?: 'edge' | 'center';
    isLandmark?: boolean;
    treeId?: string;
    title: string;
    subtitle?: string;
    value: string;
    unit: 'cm' | 'm';
    markSure: boolean;
    wasAlreadySure: boolean;
    isLocked: boolean;
    anchorX: number;
    anchorY: number;
  } | null>(null);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showCoordinates, setShowCoordinates] = useState<boolean>(false);
  const [showTreeNames, setShowTreeNames] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('orchard_show_tree_names');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [bgOpacity, setBgOpacity] = useState<number>(0.85);
  const [bgVisible, setBgVisible] = useState<boolean>(true);
  const [bgRotation, setBgRotation] = useState<number>(0);
  const [bgScale, setBgScale] = useState<number>(1);
  const [bgOffsetX, setBgOffsetX] = useState<number>(0);
  const [bgOffsetY, setBgOffsetY] = useState<number>(0);
  const [bgWarp, setBgWarp] = useState<BgWarpOffset[]>(() => DEFAULT_BG_WARP.map((p) => ({ ...p })));
  const [isBgCalibrating, setIsBgCalibrating] = useState<boolean>(false);
  const [isBgDragMode, setIsBgDragMode] = useState<boolean>(false);
  const [isBgWarpMode, setIsBgWarpMode] = useState<boolean>(false);
  const [showBgOutsideBounds, setShowBgOutsideBounds] = useState<boolean>(true);
  const [isDraggingBg, setIsDraggingBg] = useState<boolean>(false);
  const [draggingBgWarpIdx, setDraggingBgWarpIdx] = useState<number | null>(null);
  const [northAngle, setNorthAngle] = useState<number>(0);
  const [isCompassOpen, setIsCompassOpen] = useState<boolean>(false);
  const [showSelectedCotes, setShowSelectedCotes] = useState<boolean>(true);
  const [showPollinationLayer, setShowPollinationLayer] = useState<boolean>(false);
  const [pollinationScope, setPollinationScope] = useState<'selected' | 'species' | 'all'>('selected');
  const [pollinationSpecies, setPollinationSpecies] = useState<string>('');
  const [hoveredPollinationId, setHoveredPollinationId] = useState<string | null>(null);
  const [hoveredPlanItem, setHoveredPlanItem] = useState<
    | { kind: 'tree'; treeId: string }
    | { kind: 'structure'; structureId: string; posIndex: number }
    | null
  >(null);
  const [isMiniLegendOpen, setIsMiniLegendOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('orchard_mini_legend_open');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [legendHighlightFilter, setLegendHighlightFilter] = useState<
    | { kind: 'species'; species: string }
    | { kind: 'overlap' }
    | { kind: 'locked' }
    | null
  >(null);
  const [isSpacePressed, setIsSpacePressed] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [isPlanFullscreen, setIsPlanFullscreen] = useState<boolean>(false);
  const [showShadeTreesLayer, setShowShadeTreesLayer] = useState<boolean>(true);
  const [showExclusionZonesLayer, setShowExclusionZonesLayer] = useState<boolean>(true);
  const [showShadowsLayer, setShowShadowsLayer] = useState<boolean>(false);
  const [selectedTreeShadowFocus, setSelectedTreeShadowFocus] = useState<'none' | 'cast' | 'received' | 'both'>('none');
  const [showShadeRiskFilter, setShowShadeRiskFilter] = useState<boolean>(false);
  const [shadeRiskMinLevel, setShadeRiskMinLevel] = useState<'low' | 'moderate' | 'high' | 'critical'>('moderate');
  const [simTrees, setSimTrees] = useState<SimulatedTreeSpec[]>([]);
  const [selectedSimTreeId, setSelectedSimTreeId] = useState<string | null>(null);
  const [simClickMode, setSimClickMode] = useState<'move' | 'add'>('move');
  const [draggingSimTreeId, setDraggingSimTreeId] = useState<string | null>(null);
  const simTreeDragOffsetRef = useRef<{ x: number; y: number } | null>(null);
  const [showBorderHedgesLayer, setShowBorderHedgesLayer] = useState<boolean>(true);
  const [isEditingBorderHedges, setIsEditingBorderHedges] = useState<boolean>(false);
  const [selectedBorderEdgeIndex, setSelectedBorderEdgeIndex] = useState<number>(0);
  const [editingHedgeSegmentId, setEditingHedgeSegmentId] = useState<string | null>(null);
  const [hedgeDraft, setHedgeDraft] = useState<{
    kind: 'hedge' | 'wall' | 'trellis';
    fullSide: boolean;
    startM: string;
    endM: string;
    heightCm: string;
    name: string;
  }>({
    kind: 'hedge',
    fullSide: true,
    startM: '0',
    endM: '5',
    heightCm: '250',
    name: '',
  });
  const [isAdvisorOpen, setIsAdvisorOpen] = useState<boolean>(false);
  const [advisorSpec, setAdvisorSpec] = useState<{
    species: string;
    variety: string;
    rootstock: string;
    spacingCm: number;
    heightCmStr: string;
    sunNeed: SunNeedLevel;
    sunPriority: number;
  }>({
    species: '',
    variety: '',
    rootstock: '',
    spacingCm: 400,
    heightCmStr: '',
    sunNeed: 'full_sun',
    sunPriority: 75,
  });
  const [selectedAdvisorRank, setSelectedAdvisorRank] = useState<number>(1);
  const [sideListMode, setSideListMode] = useState<'toPlace' | 'onPlan'>(() =>
    isReadOnly ? 'onPlan' : 'toPlace'
  );
  const hasApplied3DPresetRef = useRef(false);

  useEffect(() => {
    if (isReadOnly) {
      setIsPlanLocked(true);
      setSideListMode('onPlan');
    }
  }, [isReadOnly]);

  useEffect(() => {
    if (hasApplied3DPresetRef.current) return;
    if (!initial3DPreset?.open3D) return;
    if (!terrains || terrains.length === 0) return;
    hasApplied3DPresetRef.current = true;
    setViewMode('plan');
    setIs3DViewOpen(true);
  }, [initial3DPreset, terrains]);
  const [onPlanSearch, setOnPlanSearch] = useState<string>('');
  const [onPlanTypeFilter, setOnPlanTypeFilter] = useState<'all' | 'structures' | 'trees'>('all');
  const [showPlanElementsDrawer, setShowPlanElementsDrawer] = useState<boolean>(false);
  const [overlapPickerMenu, setOverlapPickerMenu] = useState<{
    xPx: number;
    yPx: number;
    items: Array<{
      kind: 'tree' | 'structure';
      id: string;
      title: string;
      subtitle: string;
      color: string;
      isBackground?: boolean;
      distToCenter: number;
    }>;
  } | null>(null);
  const [showFieldPrintSheet, setShowFieldPrintSheet] = useState<boolean>(false);
  const [showPollinationPrintSheet, setShowPollinationPrintSheet] = useState<boolean>(false);
  const [pollinationPrintInitialTreeId, setPollinationPrintInitialTreeId] = useState<string | null>(null);
  const [pollinationPrintInitialSpecies, setPollinationPrintInitialSpecies] = useState<string | null>(null);
  const [activeEmojiCategory, setActiveEmojiCategory] = useState(GARDEN_EMOJI_CATEGORIES[0].id);
  const [printScale, setPrintScale] = useState<number>(100);
  const [detailsPanelPosition, setDetailsPanelPosition] = useState<'right' | 'bottom'>(() => {
    try {
      const saved = localStorage.getItem('orchard_details_panel_position');
      return saved === 'bottom' ? 'bottom' : 'right';
    } catch {
      return 'right';
    }
  });
  const [detailsTab, setDetailsTab] = useState<'infos' | 'cotes' | 'notes'>('infos');
  const toggleDetailsPanelPosition = () => {
    setDetailsPanelPosition((prev) => {
      const next = prev === 'right' ? 'bottom' : 'right';
      try {
        localStorage.setItem('orchard_details_panel_position', next);
      } catch {}
      return next;
    });
  };
  const containerRef = useRef<HTMLDivElement>(null);
  const planScrollRef = useRef<HTMLDivElement>(null);
  const wasDraggingRef = useRef(false);
  const panStartRef = useRef<{
    clientX: number;
    clientY: number;
    scrollLeft: number;
    scrollTop: number;
    moved: boolean;
  } | null>(null);
  const wasPanningRef = useRef(false);
  const bgDragStartRef = useRef<{
    clientX: number;
    clientY: number;
    offsetX: number;
    offsetY: number;
    latestX: number;
    latestY: number;
    moved: boolean;
  } | null>(null);
  const wasDraggingBgRef = useRef(false);
  const bgWarpDragRef = useRef<{
    idx: number;
    clientX: number;
    clientY: number;
    startDx: number;
    startDy: number;
    latestWarp: BgWarpOffset[];
    moved: boolean;
  } | null>(null);
  const wasDraggingBgWarpRef = useRef(false);
  const isHandActive = toolMode === 'pan' || isSpacePressed;
  
  const [selectedTreeId, setSelectedTreeId] = useState<string | null>(null);
  const [isAddingTree, setIsAddingTree] = useState(false);
  const [isEditingTree, setIsEditingTree] = useState(false);
  const [isMovingTree, setIsMovingTree] = useState(false);
  const [isCopyingTree, setIsCopyingTree] = useState(false);
  const [followUpNoteId, setFollowUpNoteId] = useState<string | null>(null);
  const [draggingTreeId, setDraggingTreeId] = useState<string | null>(null);
  const [draggingStructureId, setDraggingStructureId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number, y: number }>({ x: 0, y: 0 });
  const [dragStartMousePos, setDragStartMousePos] = useState<{ x: number, y: number } | null>(null);
  const [isActuallyDragging, setIsActuallyDragging] = useState(false);
  const [newTree, setNewTree] = useState<any>({
    species: '',
    color: '#10b981',
    icon: 'Trees'
  });
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [showSpeciesCustomization, setShowSpeciesCustomization] = useState(false);
  const [pendingPlacementNotice, setPendingPlacementNotice] = useState<string | null>(null);
  const [showReattachPanel, setShowReattachPanel] = useState(false);
  const [reattachSpecies, setReattachSpecies] = useState('');
  const [reattachVariety, setReattachVariety] = useState('');
  const [reattachFeedback, setReattachFeedback] = useState<string | null>(null);
  const [toPlaceSearch, setToPlaceSearch] = useState('');
  const [inlineSpacingEdit, setInlineSpacingEdit] = useState<{ treeId: string; value: string } | null>(null);
  const [inlineHeightEdit, setInlineHeightEdit] = useState<{ treeId: string; value: string } | null>(null);

  // List view specific states
  const [listSearch, setListSearch] = useState('');
  const [listFilterStatus, setListFilterStatus] = useState<'all' | 'placed' | 'unplaced'>('all');
  const [listLayout, setListLayout] = useState<'catalog' | 'table'>('catalog');
  const [expandedSpecies, setExpandedSpecies] = useState<Record<string, boolean>>({});

  const [isAddingStructure, setIsAddingStructure] = useState(false);
  const [structurePlacementMode, setStructurePlacementMode] = useState<'point' | 'twoPoints' | 'circle' | 'polygon' | 'uShape' | 'lShape'>('point');
  const [structureLineStart, setStructureLineStart] = useState<{ x: number; y: number } | null>(null);
  const [chainLinearDraw, setChainLinearDraw] = useState<boolean>(true);
  const [chainedSegmentsCount, setChainedSegmentsCount] = useState<number>(0);
  const [draggingLinearJoint, setDraggingLinearJoint] = useState<{
    oldJoint: { x: number; y: number };
    currentJoint: { x: number; y: number };
    sourceStructureId: string;
    attachedStructureIds: string[];
  } | null>(null);
  const [liveLinearNeighborUpdates, setLiveLinearNeighborUpdates] = useState<LinearJointNeighborUpdate[]>([]);
  const [polygonDraftPoints, setPolygonDraftPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [polygonOrthoSnap, setPolygonOrthoSnap] = useState<boolean>(true);
  const [uShapeArmCm, setUShapeArmCm] = useState<number>(350);
  const [redrawingStructureId, setRedrawingStructureId] = useState<string | null>(null);
  const [redrawingPolygonStructureId, setRedrawingPolygonStructureId] = useState<string | null>(null);
  const [isSavingTree, setIsSavingTree] = useState<boolean>(false);
  const isSavingTreeRef = useRef<boolean>(false);
  const isSavingStructureRef = useRef<boolean>(false);
  const isRelocatingTreeRef = useRef<boolean>(false);
  const [newStructure, setNewStructure] = useState<{ name: string, type: string, color: string, width: number, height: number, heightCm?: number, isTranslucent?: boolean, isTunnelArch?: boolean, isCircular?: boolean, rotation: number, icon?: string }>({
    name: '',
    type: 'building',
    color: '#78716c',
    width: 200,
    height: 200,
    rotation: 0,
    icon: 'Home'
  });

  const [editingTreeId, setEditingTreeId] = useState<string | null>(null);
  const [editingStructureId, setEditingStructureId] = useState<string | null>(null);
  const [editTreeData, setEditTreeData] = useState<any>(null);

  // Notes state
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [newNoteText, setNewNoteText] = useState('');
  const [newNotePhotos, setNewNotePhotos] = useState<string[]>([]);

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    isDanger?: boolean;
  }>({ isOpen: false, title: '', message: '', onConfirm: () => {} });

  const selectedTerrain = useMemo(() => terrains?.find(t => t.id === selectedTerrainId), [terrains, selectedTerrainId]);
  const terrainBgDoc = useMemo(
    () => (config || []).find((c: any) => c.type === 'terrain_bg' && c.terrainId === selectedTerrainId),
    [config, selectedTerrainId]
  );
  const activeBgImage = terrainBgDoc?.backgroundImage || selectedTerrain?.attributes?.backgroundImage || '';

  const terrainsRef = useRef<any[]>(terrains || []);
  terrainsRef.current = terrains || [];
  const terrainAttrPatchRef = useRef<{ terrainId: string; patch: Record<string, any> } | null>(null);
  const terrainAttrSyncTimerRef = useRef<number | null>(null);

  const flushPendingTerrainAttrPatch = async () => {
    if (terrainAttrSyncTimerRef.current !== null) {
      window.clearTimeout(terrainAttrSyncTimerRef.current);
      terrainAttrSyncTimerRef.current = null;
    }
    const pending = terrainAttrPatchRef.current;
    if (!pending) return;
    terrainAttrPatchRef.current = null;
    if (isReadOnly) return;
    const targetTerrain = terrainsRef.current.find((t: any) => t.id === pending.terrainId);
    if (!targetTerrain) return;
    const prevAttrs = targetTerrain.attributes || {};
    const hasChanges = Object.entries(pending.patch).some(([k, v]) => {
      if (k === 'backgroundWarp') {
        return JSON.stringify(prevAttrs[k] || null) !== JSON.stringify(v);
      }
      return prevAttrs[k] !== v;
    });
    if (!hasChanges) return;
    try {
      await fb.update('config', pending.terrainId, {
        attributes: {
          ...prevAttrs,
          ...pending.patch,
        },
      });
    } catch (err) {
      console.error('Failed to save terrain attributes:', err);
    }
  };

  const scheduleTerrainAttrPatch = (terrainId: string, patch: Record<string, any>) => {
    if (!terrainId) return;
    if (terrainAttrPatchRef.current && terrainAttrPatchRef.current.terrainId !== terrainId) {
      void flushPendingTerrainAttrPatch();
    }
    terrainAttrPatchRef.current = {
      terrainId,
      patch: {
        ...(terrainAttrPatchRef.current?.terrainId === terrainId ? terrainAttrPatchRef.current.patch : {}),
        ...patch,
      },
    };
    if (terrainAttrSyncTimerRef.current !== null) {
      window.clearTimeout(terrainAttrSyncTimerRef.current);
    }
    terrainAttrSyncTimerRef.current = window.setTimeout(() => {
      void flushPendingTerrainAttrPatch();
    }, 1500);
  };

  useEffect(() => {
    return () => {
      void flushPendingTerrainAttrPatch();
    };
  }, []);

  useEffect(() => {
    if (terrainAttrPatchRef.current && terrainAttrPatchRef.current.terrainId !== selectedTerrain?.id) {
      void flushPendingTerrainAttrPatch();
    }
    const pendingSameTerrain = terrainAttrPatchRef.current?.terrainId === selectedTerrain?.id;
    if (pendingSameTerrain) return;

    const saved = selectedTerrain?.attributes?.backgroundOpacity;
    setBgOpacity(typeof saved === 'number' && !Number.isNaN(saved) ? saved : 0.85);
    let localVis: string | null = null;
    if (selectedTerrain?.id) {
      try {
        localVis = localStorage.getItem(`orchard_bg_visible_${selectedTerrain.id}`);
      } catch {}
    }
    const savedVisible =
      localVis !== null ? localVis !== 'false' : selectedTerrain?.attributes?.backgroundVisible !== false;
    setBgVisible(savedVisible);
    const savedRot = selectedTerrain?.attributes?.backgroundRotation;
    setBgRotation(typeof savedRot === 'number' && !Number.isNaN(savedRot) ? savedRot : 0);
    const savedScale = selectedTerrain?.attributes?.backgroundScale;
    setBgScale(typeof savedScale === 'number' && !Number.isNaN(savedScale) && savedScale > 0 ? savedScale : 1);
    const savedOffX = selectedTerrain?.attributes?.backgroundOffsetX;
    setBgOffsetX(typeof savedOffX === 'number' && !Number.isNaN(savedOffX) ? savedOffX : 0);
    const savedOffY = selectedTerrain?.attributes?.backgroundOffsetY;
    setBgOffsetY(typeof savedOffY === 'number' && !Number.isNaN(savedOffY) ? savedOffY : 0);
    const savedWarp = selectedTerrain?.attributes?.backgroundWarp;
    if (Array.isArray(savedWarp) && savedWarp.length === 4) {
      setBgWarp(
        savedWarp.map((p: any) => ({
          dx: typeof p?.dx === 'number' && !Number.isNaN(p.dx) ? p.dx : 0,
          dy: typeof p?.dy === 'number' && !Number.isNaN(p.dy) ? p.dy : 0,
        }))
      );
    } else {
      setBgWarp(DEFAULT_BG_WARP.map((p) => ({ ...p })));
    }
    const savedNorth = selectedTerrain?.attributes?.northAngle;
    setNorthAngle(typeof savedNorth === 'number' && !Number.isNaN(savedNorth) ? savedNorth : 0);
    setIsCompassOpen(false);
    setLegendHighlightFilter(null);
  }, [
    selectedTerrain?.id,
    selectedTerrain?.attributes?.backgroundOpacity,
    selectedTerrain?.attributes?.backgroundVisible,
    selectedTerrain?.attributes?.backgroundRotation,
    selectedTerrain?.attributes?.backgroundScale,
    selectedTerrain?.attributes?.backgroundOffsetX,
    selectedTerrain?.attributes?.backgroundOffsetY,
    selectedTerrain?.attributes?.backgroundWarp,
    selectedTerrain?.attributes?.northAngle,
  ]);

  useEffect(() => {
    setIsBgCalibrating(false);
    setIsBgDragMode(false);
    setIsBgWarpMode(false);
  }, [selectedTerrain?.id]);

  const toggleBgVisible = () => {
    const next = !bgVisible;
    setBgVisible(next);
    if (!next) {
      setIsBgCalibrating(false);
      setIsBgDragMode(false);
      setIsBgWarpMode(false);
      void flushPendingTerrainAttrPatch();
    }
    if (!selectedTerrainId) return;
    try {
      localStorage.setItem(`orchard_bg_visible_${selectedTerrainId}`, next ? 'true' : 'false');
    } catch {}
  };

  const persistBgCalibration = (overrides?: {
    rotation?: number;
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    warp?: BgWarpOffset[];
  }) => {
    if (!selectedTerrainId || !selectedTerrain) return;
    const nextRot = Math.round((overrides?.rotation ?? bgRotation) * 10) / 10;
    const nextScale = Math.round((overrides?.scale ?? bgScale) * 1000) / 1000;
    const nextX = Math.round((overrides?.offsetX ?? bgOffsetX) * 10) / 10;
    const nextY = Math.round((overrides?.offsetY ?? bgOffsetY) * 10) / 10;
    const nextWarp = (overrides?.warp ?? bgWarp).map((p) => ({
      dx: Math.round(p.dx * 10000) / 10000,
      dy: Math.round(p.dy * 10000) / 10000,
    }));
    scheduleTerrainAttrPatch(selectedTerrainId, {
      backgroundRotation: nextRot,
      backgroundScale: nextScale,
      backgroundOffsetX: nextX,
      backgroundOffsetY: nextY,
      backgroundWarp: nextWarp,
    });
  };

  const persistNorthAngle = (rawAngle: number) => {
    const normalized = ((Math.round(rawAngle) % 360) + 360) % 360;
    setNorthAngle(normalized);
    if (!selectedTerrainId) return;
    scheduleTerrainAttrPatch(selectedTerrainId, { northAngle: normalized });
  };
  const treesInCurrentTerrain = useMemo(() => {
    const filtered = trees?.filter(t => !t.isDeleted && t.terrainId === selectedTerrainId) || [];
    return Array.from(new Map<string, any>(filtered.map(t => [t.id, t])).values());
  }, [trees, selectedTerrainId]);

  const orphanPlacedTrees = useMemo(() => {
    if (!trees || !terrains || terrains.length === 0) return [];
    const validTerrainIds = new Set(terrains.map((t: any) => t.id));
    return trees.filter(
      (t: any) =>
        !t.isDeleted &&
        t.status !== 'planned' &&
        t.positionX !== undefined &&
        (!t.terrainId || !validTerrainIds.has(t.terrainId))
    );
  }, [trees, terrains]);

  const placedTrees = useMemo(() => treesInCurrentTerrain.filter((t: any) => t.status !== "planned" && t.positionX !== undefined), [treesInCurrentTerrain]);

  const plannedTrees = useMemo(() => trees?.filter((t: any) => t.status === "planned" && !t.isDeleted) || [], [trees]);
  const allStructuresInCurrentTerrain = useMemo(() => {
    const filtered = structures?.filter(s => s.terrainId === selectedTerrainId) || [];
    return Array.from(new Map<string, any>(filtered.map(s => [s.id, s])).values());
  }, [structures, selectedTerrainId]);
  const shadeTreesInCurrentTerrain = useMemo(
    () => allStructuresInCurrentTerrain.filter(s => s.type === 'shade_tree'),
    [allStructuresInCurrentTerrain]
  );
  const exclusionZonesInCurrentTerrain = useMemo(
    () => allStructuresInCurrentTerrain.filter(s => s.type === 'exclusion_zone'),
    [allStructuresInCurrentTerrain]
  );
  const structuresInCurrentTerrain = useMemo(
    () => allStructuresInCurrentTerrain.filter(s => s.type !== 'shade_tree' && s.type !== 'exclusion_zone'),
    [allStructuresInCurrentTerrain]
  );
  const borderHedges = useMemo<BorderHedgeSegment[]>(() => {
    const raw = selectedTerrain?.attributes?.borderHedges;
    return Array.isArray(raw) ? raw : [];
  }, [selectedTerrain?.attributes?.borderHedges]);
  const treesFor3D = useMemo(() => {
    return treesInCurrentTerrain
      .filter((t: any) => !t.isDeleted && t.positionX !== undefined && t.positionY !== undefined)
      .map((t: any) => {
        const spLower = (t.species || '').toLowerCase().trim();
        const encEntry = encyclopedia?.find(
          (e: any) => e.id === t.encyclopediaId || (e.name || '').toLowerCase().trim() === spLower
        );
        const vegEntry = config?.find(
          (c: any) => c.type === 'vegetable' && (c.value || '').toLowerCase().trim() === spLower
        );
        return {
          tree: t,
          heightCm: getTreeHeightInfo(t, encyclopedia, config, treesInCurrentTerrain).heightCm,
          spacingCm: resolveTreeSpacingCm(t, encyclopedia, config, treesInCurrentTerrain),
          catalogColor: t.color || encEntry?.color || vegEntry?.attributes?.color || '#10b981',
          catalogIcon: t.icon || encEntry?.icon || vegEntry?.attributes?.icon || 'Trees',
        };
      });
  }, [treesInCurrentTerrain, encyclopedia, config]);
  const hasExteriorPlanContent =
    borderHedges.length > 0 || isEditingBorderHedges || shadeTreesInCurrentTerrain.length > 0;
  const planOuterPadPx = hasExteriorPlanContent ? 80 : 20;

  const getCatalogVarietyObjectsForSpecies = (species: string) => {
    const varieties = new Map<string, any>();
    const speciesLower = (species || '').toLowerCase().trim();
    if (!speciesLower) return [];

    const encEntry = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === speciesLower);
    const configVeg = config?.find((c: any) => c.type === 'vegetable' && (c.value || '').toLowerCase().trim() === speciesLower);

    if (config) {
      config.forEach((c: any) => {
        if (c.type === 'variety' && (
          (encEntry && c.parentId === encEntry.id) ||
          (configVeg && c.parentId === configVeg.id)
        )) {
          const val = (c.value || '').trim();
          if (val && !varieties.has(val.toLowerCase())) {
            varieties.set(val.toLowerCase(), c);
          }
        }
      });
    }

    return Array.from(varieties.values()).sort((a, b) =>
      String(a.value || '').localeCompare(String(b.value || ''), undefined, { numeric: true, sensitivity: 'base' })
    );
  };

  const getCatalogVarietiesForSpecies = (species: string) => {
    return getCatalogVarietyObjectsForSpecies(species).map((v: any) => String(v.value || '').trim());
  };

  const getVarietiesForSpecies = (species: string) => {
    const varieties = new Map<string, string>();
    for (const v of getCatalogVarietiesForSpecies(species)) {
      varieties.set(v.toLowerCase(), v);
    }

    const speciesLower = (species || '').toLowerCase().trim();
    if (speciesLower && trees) {
      trees.forEach((t: any) => {
        if (!t.isDeleted && (t.species || '').toLowerCase().trim() === speciesLower && t.variety && t.variety.trim()) {
          const v = t.variety.trim();
          if (!varieties.has(v.toLowerCase())) {
            varieties.set(v.toLowerCase(), v);
          }
        }
      });
    }

    return Array.from(varieties.values()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  };

  // Check if a plant was requested to be placed from the Encyclopedia / Catalog
  useEffect(() => {
    const raw = localStorage.getItem('orchard_pending_placement');
    if (raw) {
      try {
        const item = JSON.parse(raw);
        if (item.species) {
          setViewMode('plan');
          setToolMode('add');
          setIsAddingTree(true);
          setSelectedTreeId(null);
          setIsEditingTree(false);
          const defaultX = Math.round((selectedTerrain?.attributes?.width || 800) / 2);
          const defaultY = Math.round((selectedTerrain?.attributes?.height || 600) / 2);

          setNewTree({
            species: item.species,
            variety: item.variety || '',
            encyclopediaId: item.encyclopediaId || undefined,
            varietyId: item.varietyId || undefined,
            datePlanted: item.datePlanted || '',
            rootstock: item.rootstock || '',
            color: item.color || '#10b981',
            icon: item.icon || 'Trees',
            spacing: item.spacing || 200,
            positionX: defaultX,
            positionY: defaultY
          });
          setPendingPlacementNotice(`🌿 Placement de "${item.species}${item.variety ? ` (${item.variety})` : ''}" : Cliquez sur l'emplacement de votre choix sur le plan.`);
          localStorage.removeItem('orchard_pending_placement');
        }
      } catch (err) {
        console.error('Failed to parse orchard_pending_placement:', err);
      }
    }
  }, [selectedTerrain]);

  // Master Fruit Tree Catalog (Strictly from Catalog entries whose category has "Placement sur plan" enabled in Config)
  const catalogOrchardSpecies = useMemo(() => {
    const speciesMap = new Map<string, {
      id: string;
      name: string;
      category: string;
      color: string;
      icon: string;
      spacing: number;
      encyclopediaId?: string;
      configId?: string;
      rawEncyclopedia?: any;
    }>();

    // 1. From Encyclopedia (filtered by Config category placement setting)
    encyclopedia?.forEach((e: any) => {
      const rawCats: string[] = Array.isArray(e.categories) && e.categories.length > 0
        ? e.categories
        : [e.category || 'Légume'];
      const canonicalCats = rawCats.map((c: string) => getCanonicalCategory(c, config));
      const cat = canonicalCats[0] || 'Légume';

      const allowOrchardPlacement = typeof e.allowOrchardPlacement === 'boolean' ? e.allowOrchardPlacement : undefined;

      if (isPlantEnabledForOrchardPlan({ category: cat, categories: canonicalCats, allowOrchardPlacement }, config)) {
        const name = (e.name || '').trim();
        if (name) {
          speciesMap.set(name.toLowerCase(), {
            id: e.id,
            name,
            category: cat,
            color: e.color || '#10b981',
            icon: e.icon || 'Trees',
            spacing: parseInt(e.spacing) || 200,
            encyclopediaId: e.id,
            rawEncyclopedia: e
          });
        }
      }
    });

    // 2. From Config vegetables not yet in Encyclopedia (only if category or plant is enabled for plan placement)
    config?.filter((c: any) => c.type === 'vegetable').forEach((c: any) => {
      const cat = getCanonicalCategory(c.attributes?.category || 'Légume', config);
      const allowOrchardPlacement = typeof c.allowOrchardPlacement === 'boolean' ? c.allowOrchardPlacement : undefined;
      if (isPlantEnabledForOrchardPlan({ category: cat, allowOrchardPlacement }, config)) {
        const name = (c.value || '').trim();
        if (name && !speciesMap.has(name.toLowerCase())) {
          speciesMap.set(name.toLowerCase(), {
            id: c.id,
            name,
            category: cat,
            color: c.attributes?.color || '#10b981',
            icon: c.attributes?.icon || 'Trees',
            spacing: c.attributes?.spacing || 200,
            configId: c.id
          });
        }
      }
    });

    return Array.from(speciesMap.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  }, [encyclopedia, config]);

  const fruitTreeCatalog = catalogOrchardSpecies;

  const getTreeCatalogLinkInfo = (tree: any) => {
    const rawSpecies = (tree?.species || '').trim();
    const rawVariety = (tree?.variety || '').trim();
    const speciesLower = rawSpecies.toLowerCase();
    const varietyLower = rawVariety.toLowerCase();

    const matchedEnc =
      (tree?.encyclopediaId
        ? encyclopedia?.find((e: any) => e.id === tree.encyclopediaId)
        : undefined) ||
      encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === speciesLower);

    const matchedConfigVeg = !matchedEnc
      ? config?.find((c: any) => c.type === 'vegetable' && (c.value || '').toLowerCase().trim() === speciesLower)
      : undefined;

    const catalogEntry = matchedEnc || (matchedConfigVeg
      ? {
          id: matchedConfigVeg.id,
          name: matchedConfigVeg.value,
          category: matchedConfigVeg.attributes?.category || 'Légume',
          categories: [matchedConfigVeg.attributes?.category || 'Légume'],
          spacing: matchedConfigVeg.attributes?.spacing,
          allowOrchardPlacement: typeof matchedConfigVeg.allowOrchardPlacement === 'boolean' ? matchedConfigVeg.allowOrchardPlacement : undefined,
        }
      : null);

    if (!catalogEntry) {
      return {
        status: 'legacy' as const,
        reason: `Espèce « ${rawSpecies || 'Non définie'} » absente du Catalogue des Plantes.`,
        matchedEnc: null,
        matchedVar: null,
        catalogVarieties: [] as any[],
        isCategoryAllowed: false,
      };
    }

    const rawCats: string[] = Array.isArray(catalogEntry.categories) && catalogEntry.categories.length > 0
      ? catalogEntry.categories
      : [catalogEntry.category || 'Légume'];
    const canonicalCats = rawCats.map((c: string) => getCanonicalCategory(c, config));
    const isCategoryAllowed = isPlantEnabledForOrchardPlan(
      {
        category: canonicalCats[0],
        categories: canonicalCats,
        allowOrchardPlacement: typeof catalogEntry.allowOrchardPlacement === 'boolean' ? catalogEntry.allowOrchardPlacement : undefined,
      },
      config
    );

    const catalogVarieties = getCatalogVarietyObjectsForSpecies(catalogEntry.name);

    if (!isCategoryAllowed) {
      return {
        status: 'category_disabled' as const,
        reason: `Placement sur plan désactivé pour « ${catalogEntry.name} » ou sa catégorie « ${canonicalCats[0]} ».`,
        matchedEnc: catalogEntry,
        matchedVar: null,
        catalogVarieties,
        isCategoryAllowed: false,
      };
    }

    const matchedVar = rawVariety
      ? (tree?.varietyId
          ? catalogVarieties.find(
              (v: any) =>
                v.id === tree.varietyId &&
                (v.value || '').toLowerCase().trim() === varietyLower
            )
          : undefined) ||
        catalogVarieties.find((v: any) => (v.value || '').toLowerCase().trim() === varietyLower)
      : undefined;

    if (rawVariety && !matchedVar) {
      return {
        status: 'legacy' as const,
        reason: `Variété « ${rawVariety} » absente du catalogue pour ${catalogEntry.name}.`,
        matchedEnc: catalogEntry,
        matchedVar: null,
        catalogVarieties,
        isCategoryAllowed: true,
      };
    }

    if (!rawVariety && catalogVarieties.length > 0) {
      return {
        status: 'legacy' as const,
        reason: `Aucune variété attribuée (${catalogVarieties.length} variété(s) disponible(s) dans le catalogue).`,
        matchedEnc: catalogEntry,
        matchedVar: null,
        catalogVarieties,
        isCategoryAllowed: true,
      };
    }

    return {
      status: 'catalog' as const,
      reason: rawVariety
        ? `Lié à ${catalogEntry.name} → ${matchedVar?.value || rawVariety}`
        : `Lié à la fiche ${catalogEntry.name} (aucune variété définie au catalogue)`,
      matchedEnc: catalogEntry,
      matchedVar: matchedVar || null,
      catalogVarieties,
      isCategoryAllowed: true,
    };
  };

  // Total varieties count across all fruit tree species
  const totalCatalogVarieties = useMemo(() => {
    let count = 0;
    fruitTreeCatalog.forEach(species => {
      const vars = getVarietiesForSpecies(species.name);
      count += vars.length;
    });
    return count;
  }, [fruitTreeCatalog, config, trees, encyclopedia]);

  // Counts of species on current terrain vs not
  const speciesOnPlanCount = useMemo(() => {
    return fruitTreeCatalog.filter(species => {
      return treesInCurrentTerrain.some(t => (t.species || '').toLowerCase().trim() === species.name.toLowerCase().trim());
    }).length;
  }, [fruitTreeCatalog, treesInCurrentTerrain]);

  const speciesNotOnPlanCount = useMemo(() => {
    return Math.max(0, fruitTreeCatalog.length - speciesOnPlanCount);
  }, [fruitTreeCatalog.length, speciesOnPlanCount]);

  // Filtered fruit tree catalog based on user search & status filter
  const filteredCatalogSpecies = useMemo(() => {
    const q = (listSearch || '').toLowerCase().trim();
    return fruitTreeCatalog.filter(species => {
      const speciesNameLower = species.name.toLowerCase();
      const varieties = getVarietiesForSpecies(species.name);
      const matchesSearch = !q || 
        speciesNameLower.includes(q) || 
        varieties.some(v => v.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      const placedCount = treesInCurrentTerrain.filter((t: any) => 
        (t.species || '').toLowerCase().trim() === speciesNameLower
      ).length;

      if (listFilterStatus === 'placed') return placedCount > 0;
      if (listFilterStatus === 'unplaced') return placedCount === 0;
      return true;
    });
  }, [fruitTreeCatalog, listSearch, listFilterStatus, treesInCurrentTerrain, config, trees, encyclopedia]);

  // Helper to place a tree directly from the catalog into the plan
  const handleStartPlaceTreeOnPlan = (
    speciesData: { name: string; encyclopediaId?: string; color?: string; icon?: string; spacing?: number },
    varietyName: string = '',
    varietyId?: string,
    datePlanted?: string,
    rootstockOverride?: string,
    spacingOverride?: number
  ) => {
    setViewMode('plan');
    setToolMode('add');
    setIsAddingTree(true);
    setSelectedTreeId(null);
    setIsEditingTree(false);

    const catalogVars = getCatalogVarietyObjectsForSpecies(speciesData.name);
    const resolvedVarObj = varietyId
      ? catalogVars.find((v: any) => v.id === varietyId)
      : varietyName
        ? catalogVars.find((v: any) => (v.value || '').toLowerCase().trim() === varietyName.toLowerCase().trim())
        : undefined;
    const varPlantings = resolvedVarObj ? getVarietyPlantings(resolvedVarObj.attributes) : [];
    const displayVar = resolvedVarObj?.value || varietyName;
    const alreadyPlacedCount = (trees || []).filter(
      (t: any) =>
        !t.isDeleted &&
        t.status !== 'planned' &&
        t.positionX !== undefined &&
        ((resolvedVarObj?.id && t.varietyId === resolvedVarObj.id) ||
          ((t.species || '').toLowerCase().trim() === speciesData.name.toLowerCase().trim() &&
            (t.variety || '').toLowerCase().trim() === (displayVar || '').toLowerCase().trim()))
    ).length;
    const slotIdx = varPlantings.length > 0 ? Math.min(alreadyPlacedCount, varPlantings.length - 1) : undefined;
    const slot = slotIdx !== undefined ? varPlantings[slotIdx] : undefined;

    const resolvedDate =
      datePlanted ||
      slot?.datePlanted ||
      varPlantings.find((p) => p.datePlanted)?.datePlanted ||
      resolvedVarObj?.attributes?.datePlanted ||
      '';
    const resolvedRootstock =
      rootstockOverride !== undefined
        ? rootstockOverride
        : slot?.rootstock ||
          varPlantings.find((p) => (p.rootstock || '').trim())?.rootstock ||
          resolvedVarObj?.attributes?.rootstock ||
          '';
    const resolvedSpacing =
      spacingOverride !== undefined
        ? spacingOverride
        : resolveVarietySpacingCm({
            speciesSpacing: speciesData.spacing,
            variety: resolvedVarObj,
            rootstock: resolvedRootstock,
            plantingIndex: slotIdx,
            config,
          });

    const defaultX = Math.round((selectedTerrain?.attributes?.width || 800) / 2);
    const defaultY = Math.round((selectedTerrain?.attributes?.height || 600) / 2);

    setNewTree({
      species: speciesData.name,
      variety: displayVar,
      encyclopediaId: speciesData.encyclopediaId || undefined,
      varietyId: resolvedVarObj?.id || varietyId || undefined,
      datePlanted: resolvedDate,
      rootstock: resolvedRootstock,
      color: speciesData.color || '#10b981',
      icon: speciesData.icon || 'Trees',
      spacing: resolvedSpacing,
      positionX: defaultX,
      positionY: defaultY
    });

    setPendingPlacementNotice(`🌿 Vous placez "${speciesData.name}${displayVar ? ` (${displayVar})` : ''}". Cliquez sur le terrain pour fixer son emplacement.`);
  };

  const handleLocateTreeOnPlan = (tree: any) => {
    setSelectedTreeId(tree.id);
    setViewMode('plan');
    setToolMode('select');
    const parent = planScrollRef.current || containerRef.current?.parentElement;
    if (parent) {
      const targetLeft = (tree.positionX * zoom) + 24 + planOuterPadPx - (parent.clientWidth / 2);
      const targetTop = (tree.positionY * zoom) + 20 + planOuterPadPx - (parent.clientHeight / 2);
      parent.scrollTo({
        left: Math.max(0, targetLeft),
        top: Math.max(0, targetTop),
        behavior: 'smooth'
      });
    }
  };

  const handleEditTreeFromList = (tree: any) => {
    setSelectedTreeId(tree.id);
    setEditingTreeId(tree.id);
    const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim());
    const linkInfo = getTreeCatalogLinkInfo(tree);
    const varPlantings = linkInfo.matchedVar ? getVarietyPlantings(linkInfo.matchedVar.attributes) : [];
    const distinctRs = Array.from(new Set(varPlantings.map(p => (p.rootstock || '').trim()).filter(Boolean)));
    const fallbackRootstock = distinctRs.length === 1 ? distinctRs[0] : '';
    const resolvedSpacing = resolveTreeSpacingCm(tree, encyclopedia, config, placedTrees);
    setEditTreeData({
      ...tree,
      rootstock: tree.rootstock || fallbackRootstock,
      spacing: resolvedSpacing,
      color: tree.color || encEntry?.color || '#10b981',
      icon: tree.icon || encEntry?.icon || 'Trees'
    });
    setIsEditingTree(true);
    setViewMode('plan');
  };

  // Set default terrain if none selected (prefer terrain that contains trees)
  useEffect(() => {
    if (terrains && terrains.length > 0) {
      const terrainExists = terrains.some(t => t.id === selectedTerrainId);
      if (!selectedTerrainId || !terrainExists) {
        const terrainWithTrees = terrains.find(tr =>
          trees?.some((t: any) => !t.isDeleted && t.terrainId === tr.id)
        );
        setSelectedTerrainId((terrainWithTrees || terrains[0]).id);
      }
    }
  }, [terrains, selectedTerrainId, trees]);

  useEffect(() => {
    if (selectedTerrainId) {
      localStorage.setItem('orchard_selected_terrain', selectedTerrainId);
    }
  }, [selectedTerrainId]);

  useEffect(() => {
    setInlineSpacingEdit(null);
  }, [selectedTreeId]);

  // Persist zoom
  useEffect(() => {
    localStorage.setItem('orchard_zoom', zoom.toString());
  }, [zoom]);

  useEffect(() => {
    setSelectedMeasurementId(null);
    setDraggingMeasureEndpoint(null);
    setRepositioningMeasure(null);
    setIsMeasurementsMenuOpen(false);
    setOverlapPickerMenu(null);
    if (!selectedTerrainId) {
      setSavedMeasurements([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`orchard_measurements_${selectedTerrainId}`);
      setSavedMeasurements(raw ? JSON.parse(raw) : []);
    } catch {
      setSavedMeasurements([]);
    }
  }, [selectedTerrainId]);

  const persistMeasurements = (next: SavedMeasurement[]) => {
    setSavedMeasurements(next);
    if (selectedTerrainId) {
      try {
        localStorage.setItem(`orchard_measurements_${selectedTerrainId}`, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  const deleteMeasurementById = (id: string) => {
    persistMeasurements(savedMeasurements.filter((x) => x.id !== id));
    if (selectedMeasurementId === id) setSelectedMeasurementId(null);
    if (repositioningMeasure?.id === id) setRepositioningMeasure(null);
    if (draggingMeasureEndpoint?.id === id) setDraggingMeasureEndpoint(null);
  };

  const snapPoints = useMemo(
    () => getOrchardSnapPoints(placedTrees, structuresInCurrentTerrain),
    [placedTrees, structuresInCurrentTerrain]
  );

  const terrainGeometry: TerrainGeometry = useMemo(
    () => ({
      width: Number(selectedTerrain?.attributes?.width) || 1000,
      height: Number(selectedTerrain?.attributes?.height) || 1000,
      shape: selectedTerrain?.attributes?.shape,
      points: selectedTerrain?.attributes?.points,
    }),
    [selectedTerrain]
  );

  const terrainBounds = useMemo(() => {
    if (selectedTerrain?.attributes?.shape === 'polygon' && Array.isArray(selectedTerrain.attributes?.points) && selectedTerrain.attributes.points.length > 0) {
      const points = selectedTerrain.attributes.points;
      return {
        minX: Math.min(...points.map((p: any) => p.x)),
        maxX: Math.max(...points.map((p: any) => p.x)),
        minY: Math.min(...points.map((p: any) => p.y)),
        maxY: Math.max(...points.map((p: any) => p.y))
      };
    }
    return {
      minX: 0,
      maxX: selectedTerrain?.attributes?.width || 1000,
      minY: 0,
      maxY: selectedTerrain?.attributes?.height || 1000
    };
  }, [selectedTerrain]);

  const terrainEdges = useMemo(
    () => getTerrainEdges(terrainGeometry),
    [terrainGeometry]
  );

  const shadowScene = useMemo(
    () =>
      buildShadowScene({
        terrain: terrainGeometry,
        placedTrees,
        shadeTrees: shadeTreesInCurrentTerrain,
        structures: structuresInCurrentTerrain,
        borderHedges,
        encyclopedia,
        config,
      }),
    [
      terrainGeometry,
      placedTrees,
      shadeTreesInCurrentTerrain,
      structuresInCurrentTerrain,
      borderHedges,
      encyclopedia,
      config,
    ]
  );

  const visualShadowShapes = useMemo(
    () => (showShadowsLayer || isAdvisorOpen ? buildVisualShadowShapes(shadowScene, northAngle) : []),
    [showShadowsLayer, isAdvisorOpen, shadowScene, northAngle]
  );

  const shadeRiskAssessments = useMemo(
    () =>
      assessOrchardShadeRisks({
        placedTrees,
        shadowScene,
        northAngleDeg: northAngle,
        encyclopedia,
        config,
      }),
    [placedTrees, shadowScene, northAngle, encyclopedia, config]
  );

  const shadeRiskMap = useMemo(() => {
    const map = new Map<string, TreeShadeRiskAssessment>();
    for (const r of shadeRiskAssessments) {
      map.set(r.treeId, r);
    }
    return map;
  }, [shadeRiskAssessments]);

  const isSimModeActive = simTrees.length > 0;
  const activeSimTree = useMemo(
    () => simTrees.find((t) => t.id === selectedSimTreeId) ?? simTrees[0] ?? null,
    [simTrees, selectedSimTreeId]
  );

  const clearSimTrees = () => {
    setSimTrees([]);
    setSelectedSimTreeId(null);
    setDraggingSimTreeId(null);
    setSimClickMode('move');
    simTreeDragOffsetRef.current = null;
  };

  const simTreesImpact = useMemo<MultiSimulatedTreeImpactResult | null>(() => {
    if (simTrees.length === 0) return null;
    const baselineSunByTreeId = new Map<string, number>();
    shadeRiskMap.forEach((risk, id) => {
      baselineSunByTreeId.set(id, risk.sunExposurePct);
    });
    return simulateArbitraryTreesImpact({
      sims: simTrees,
      placedTrees,
      shadowScene,
      northAngleDeg: northAngle,
      baselineSunByTreeId,
      encyclopedia,
      config,
    });
  }, [simTrees, shadeRiskMap, placedTrees, shadowScene, northAngle, encyclopedia, config]);

  const shadeRiskCounts = useMemo(() => {
    let critical = 0;
    let high = 0;
    let moderate = 0;
    let low = 0;
    for (const r of shadeRiskAssessments) {
      if (r.riskLevel === 'critical') critical++;
      else if (r.riskLevel === 'high') high++;
      else if (r.riskLevel === 'moderate') moderate++;
      else if (r.riskLevel === 'low') low++;
    }
    return {
      critical,
      high,
      moderate,
      low,
      atLeastModerate: critical + high + moderate,
      atLeastHigh: critical + high,
      atLeastLow: critical + high + moderate + low,
    };
  }, [shadeRiskAssessments]);

  const filteredShadeRiskTrees = useMemo(() => {
    const minRank = shadeRiskLevelRank(shadeRiskMinLevel);
    return shadeRiskAssessments.filter((r) => shadeRiskLevelRank(r.riskLevel) >= minRank);
  }, [shadeRiskAssessments, shadeRiskMinLevel]);

  const advisorResolvedHeightCm = useMemo(() => {
    const manual = parsePositiveSpacingCm(advisorSpec.heightCmStr);
    if (manual !== undefined) return manual;
    return getTreeAutoHeightCm(advisorSpec.species, advisorSpec.rootstock, advisorSpec.spacingCm);
  }, [advisorSpec.heightCmStr, advisorSpec.species, advisorSpec.rootstock, advisorSpec.spacingCm]);

  const advisorAnalysis = useMemo(() => {
    if (!isAdvisorOpen || !advisorSpec.species.trim()) return null;
    return analyzePlantingLocations({
      terrain: terrainGeometry,
      northAngleDeg: northAngle,
      candidate: {
        species: advisorSpec.species,
        variety: advisorSpec.variety || undefined,
        rootstock: advisorSpec.rootstock || undefined,
        spacingCm: Math.max(40, Number(advisorSpec.spacingCm) || 350),
        heightCm: advisorResolvedHeightCm,
        sunNeed: advisorSpec.sunNeed,
      },
      placedTrees,
      shadeTrees: shadeTreesInCurrentTerrain,
      blockingStructures: structuresInCurrentTerrain,
      exclusionZones: exclusionZonesInCurrentTerrain,
      borderHedges,
      encyclopedia,
      config,
      weights: {
        sunPriority: advisorSpec.sunPriority,
        pollinationPriority: Math.max(0, 100 - advisorSpec.sunPriority),
      },
    });
  }, [
    isAdvisorOpen,
    advisorSpec,
    advisorResolvedHeightCm,
    terrainGeometry,
    northAngle,
    placedTrees,
    shadeTreesInCurrentTerrain,
    structuresInCurrentTerrain,
    exclusionZonesInCurrentTerrain,
    borderHedges,
    encyclopedia,
    config,
  ]);

  const persistBorderHedges = async (nextHedges: BorderHedgeSegment[]) => {
    if (!selectedTerrainId || !selectedTerrain) return;
    await flushPendingTerrainAttrPatch();
    const latestTerrain = terrainsRef.current.find((t: any) => t.id === selectedTerrainId) || selectedTerrain;
    await fb.update('config', selectedTerrainId, {
      attributes: {
        ...(latestTerrain?.attributes || {}),
        borderHedges: nextHedges,
      },
    });
  };

  const selectBorderEdgeForHedge = (edgeIdx: number) => {
    const edge = terrainEdges[edgeIdx] || terrainEdges[0];
    if (!edge) return;
    setSelectedBorderEdgeIndex(edge.index);
    setEditingHedgeSegmentId(null);
    setHedgeDraft((prev) => ({
      kind: prev.kind || 'hedge',
      fullSide: true,
      startM: '0',
      endM: (edge.lengthCm / 100).toFixed(2),
      heightCm: prev.kind === 'wall' ? '200' : prev.kind === 'trellis' ? '180' : '250',
      name: '',
    }));
  };

  const openAdvisorWithCandidate = (opts?: {
    species?: string;
    variety?: string;
    rootstock?: string;
    spacingCm?: number;
    heightCmStr?: string;
  }) => {
    const fallbackSpecies = opts?.species?.trim() || advisorSpec.species.trim() || fruitTreeCatalog[0]?.name || 'Pommier';
    const enc = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === fallbackSpecies.toLowerCase());
    const spCat = fruitTreeCatalog.find((s) => s.name.toLowerCase() === fallbackSpecies.toLowerCase());
    const nextVariety = opts?.variety !== undefined ? opts.variety : '';
    const varObjs = getCatalogVarietyObjectsForSpecies(fallbackSpecies);
    const varObj = nextVariety
      ? varObjs.find((v: any) => (v.value || '').toLowerCase().trim() === nextVariety.toLowerCase())
      : undefined;
    const varPlantings = varObj ? getVarietyPlantings(varObj.attributes) : [];
    const nextRootstock =
      opts?.rootstock !== undefined
        ? opts.rootstock
        : varPlantings.find((p) => (p.rootstock || '').trim())?.rootstock || varObj?.attributes?.rootstock || '';
    const nextSpacing =
      opts?.spacingCm ??
      resolveVarietySpacingCm({
        speciesSpacing: enc?.spacing ?? spCat?.spacing,
        variety: varObj,
        rootstock: nextRootstock,
        config,
      });

    setAdvisorSpec((prev) => ({
      ...prev,
      species: enc?.name || spCat?.name || fallbackSpecies,
      variety: varObj?.value || nextVariety,
      rootstock: nextRootstock,
      spacingCm: nextSpacing || 400,
      heightCmStr: opts?.heightCmStr ?? '',
      sunNeed: resolveSpeciesSunNeed(fallbackSpecies),
    }));
    setSelectedAdvisorRank(1);
    setIsMeasuring(false);
    setMeasureStart(null);
    setIsAddingStructure(false);
    setIsEditingBorderHedges(false);
    setIsMovingTree(false);
    setIsCopyingTree(false);
    setIsAdvisorOpen(true);
  };

  const handlePlaceTreeAtAdvisorSpot = (xCm: number, yCm: number) => {
    const spName = advisorSpec.species.trim();
    if (!spName) return;
    const spCatalog = fruitTreeCatalog.find((s) => s.name.toLowerCase() === spName.toLowerCase());
    const enc = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === spName.toLowerCase());
    const varObjs = getCatalogVarietyObjectsForSpecies(spName);
    const varObj = advisorSpec.variety
      ? varObjs.find((v: any) => (v.value || '').toLowerCase().trim() === advisorSpec.variety.toLowerCase().trim())
      : undefined;
    const manualHeight = parsePositiveSpacingCm(advisorSpec.heightCmStr);

    setViewMode('plan');
    setToolMode('add');
    setIsAdvisorOpen(false);
    setSelectedTreeId(null);
    setIsEditingTree(false);
    setPhotoPreview(null);
    setNewTree({
      species: enc?.name || spCatalog?.name || spName,
      variety: varObj?.value || advisorSpec.variety || '',
      encyclopediaId: enc?.id || spCatalog?.encyclopediaId || undefined,
      varietyId: varObj?.id || undefined,
      rootstock: advisorSpec.rootstock || '',
      color: enc?.color || spCatalog?.color || '#10b981',
      icon: enc?.icon || spCatalog?.icon || 'Trees',
      spacing: Math.max(40, Number(advisorSpec.spacingCm) || 350),
      ...(manualHeight ? { heightCm: manualHeight } : {}),
      positionX: Math.round(xCm),
      positionY: Math.round(yCm),
    });
    setIsAddingTree(true);
    setPendingPlacementNotice(
      `🌿 Emplacement recommandé sélectionné pour « ${spName}${advisorSpec.variety ? ` (${advisorSpec.variety})` : ''} ». Validez la fiche pour planter.`
    );
    centerOnPoint(xCm, yCm);
  };

  const getCompassDirection = (xCm: number, yCm: number): { label: string; short: string; bearingDeg: number | null } => {
    const centerX = (terrainBounds.minX + terrainBounds.maxX) / 2;
    const centerY = (terrainBounds.minY + terrainBounds.maxY) / 2;
    const halfW = Math.max(1, (terrainBounds.maxX - terrainBounds.minX) / 2);
    const halfH = Math.max(1, (terrainBounds.maxY - terrainBounds.minY) / 2);
    const dxNorm = (xCm - centerX) / halfW;
    const dyNorm = (yCm - centerY) / halfH;

    if (Math.hypot(dxNorm, dyNorm) < 0.14) {
      return { label: 'Centre', short: 'Centre', bearingDeg: null };
    }

    const screenDeg = (Math.atan2(dxNorm, -dyNorm) * 180) / Math.PI;
    const bearing = (((screenDeg - northAngle) % 360) + 360) % 360;
    const bearingDeg = Math.round(bearing) % 360;

    if (bearing < 22.5 || bearing >= 337.5) return { label: 'Nord', short: 'N', bearingDeg };
    if (bearing < 67.5) return { label: 'Nord-Est', short: 'NE', bearingDeg };
    if (bearing < 112.5) return { label: 'Est', short: 'E', bearingDeg };
    if (bearing < 157.5) return { label: 'Sud-Est', short: 'SE', bearingDeg };
    if (bearing < 202.5) return { label: 'Sud', short: 'S', bearingDeg };
    if (bearing < 247.5) return { label: 'Sud-Ouest', short: 'SO', bearingDeg };
    if (bearing < 292.5) return { label: 'Ouest', short: 'O', bearingDeg };
    return { label: 'Nord-Ouest', short: 'NO', bearingDeg };
  };

  const getTerrainBoundsAtPoint = (cmX: number, cmY: number) => {
    return getTerrainBoundsAt(cmX, cmY, terrainGeometry);
  };

  const formatInputForUnit = (cm: number, unit: 'cm' | 'm') => {
    if (unit === 'm') return (cm / 100).toFixed(2);
    return String(Math.round(cm));
  };

  const parseSurveyValueCm = (raw: string, unit: 'cm' | 'm'): number | null => {
    const cleaned = (raw || '').trim().replace(',', '.');
    if (!cleaned) return null;
    const n = Number(cleaned);
    if (!Number.isFinite(n) || n < 0) return null;
    return unit === 'm' ? Math.round(n * 100) : Math.round(n);
  };

  const handleSurveyUnitSwitch = (nextUnit: 'cm' | 'm') => {
    if (nextUnit === surveyUnit) return;
    const convertStr = (val: string) => {
      const cm = parseSurveyValueCm(val, surveyUnit);
      return cm === null ? val : formatInputForUnit(cm, nextUnit);
    };
    setSurveyBorders((prev) => ({
      left: convertStr(prev.left),
      right: convertStr(prev.right),
      top: convertStr(prev.top),
      bottom: convertStr(prev.bottom),
    }));
    setSurveyExtras((prev) =>
      prev.map((item) => (item.kind === 'align' ? item : { ...item, value: convertStr(item.value) }))
    );
    setSurveyUnit(nextUnit);
  };

  const surveyExcludedId = useMemo(() => {
    if (!surveyTarget) return undefined;
    if (surveyTarget.kind === 'selectedTree') return surveyTarget.treeId;
    if (surveyTarget.kind === 'editTree') return editingTreeId || selectedTreeId || undefined;
    if (surveyTarget.kind === 'structure') return surveyTarget.structureId;
    return undefined;
  }, [surveyTarget, editingTreeId, selectedTreeId]);

  const surveyTreeOptions = useMemo(() => {
    const raw = placedTrees
      .filter((t: any) => t.id !== surveyExcludedId)
      .map((t: any) => {
        const species = String(t.species || '').trim();
        const variety = String(t.variety || '').trim();
        const baseLabel = `${species}${variety ? ` (${variety})` : ''}`;
        return {
          id: t.id,
          baseLabel,
          x: Number(t.positionX),
          y: Number(t.positionY),
        };
      });

    raw.sort((a, b) => {
      const cmp = a.baseLabel.localeCompare(b.baseLabel, 'fr', {
        sensitivity: 'base',
        numeric: true,
      });
      if (cmp !== 0) return cmp;
      if (a.y !== b.y) return a.y - b.y;
      return a.x - b.x;
    });

    const counts = new Map<string, number>();
    raw.forEach((item) => {
      const key = item.baseLabel.toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const seenIndex = new Map<string, number>();
    return raw.map((item) => {
      const key = item.baseLabel.toLowerCase();
      const total = counts.get(key) || 1;
      if (total > 1) {
        const idx = (seenIndex.get(key) || 0) + 1;
        seenIndex.set(key, idx);
        const dir = getCompassDirection(item.x, item.y).short;
        return {
          id: item.id,
          label: `${item.baseLabel} — #${idx} · ${dir} (${formatMetersLabel(item.x)} × ${formatMetersLabel(item.y)})`,
          x: item.x,
          y: item.y,
        };
      }
      return {
        id: item.id,
        label: item.baseLabel,
        x: item.x,
        y: item.y,
      };
    });
  }, [placedTrees, surveyExcludedId, northAngle, terrainBounds]);

  const surveyStructureOptions = useMemo(() => {
    const raw = structuresInCurrentTerrain
      .filter((s: any) => s.id !== surveyExcludedId && s.positions?.[0])
      .map((s: any) => ({
        id: s.id,
        baseLabel: String(s.name || 'Repère').trim(),
        x: Number(s.positions[0].x),
        y: Number(s.positions[0].y),
        width: Number(s.width) || 200,
        height: Number(s.height) || 200,
        rotation: Number(s.rotation) || 0,
        shapePoints: Array.isArray(s.shapePoints) && s.shapePoints.length >= 3 ? s.shapePoints : undefined,
        isLandmark: s.type === 'landmark',
      }));

    raw.sort((a, b) => {
      const cmp = a.baseLabel.localeCompare(b.baseLabel, 'fr', {
        sensitivity: 'base',
        numeric: true,
      });
      if (cmp !== 0) return cmp;
      if (a.y !== b.y) return a.y - b.y;
      return a.x - b.x;
    });

    const counts = new Map<string, number>();
    raw.forEach((item) => {
      const key = item.baseLabel.toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const seenIndex = new Map<string, number>();
    return raw.map((item) => {
      const key = item.baseLabel.toLowerCase();
      const total = counts.get(key) || 1;
      if (total > 1) {
        const idx = (seenIndex.get(key) || 0) + 1;
        seenIndex.set(key, idx);
        return {
          ...item,
          label: `${item.baseLabel} — #${idx} (${formatMetersLabel(item.x)} × ${formatMetersLabel(item.y)})`,
        };
      }
      return {
        ...item,
        label: item.baseLabel,
      };
    });
  }, [structuresInCurrentTerrain, surveyExcludedId]);

  const surveySureSet = useMemo(() => new Set(surveySureIds), [surveySureIds]);

  const toggleSurveySureId = (id: string) => {
    setSurveySureIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  useEffect(() => {
    setEditingArrowCote(null);
    if (surveyTarget?.kind === 'selectedTree' && surveyTarget.treeId !== selectedTreeId) {
      setSurveyTarget(null);
    }
  }, [selectedTreeId]);

  const surveyConstraints: SurveyConstraint[] = useMemo(() => {
    const list: SurveyConstraint[] = [];
    (['left', 'right', 'top', 'bottom'] as const).forEach((side) => {
      const cid = `border-${side}`;
      if (!surveySureSet.has(cid)) return;
      const cm = parseSurveyValueCm(surveyBorders[side], surveyUnit);
      if (cm !== null) {
        list.push({ id: cid, kind: 'border', side, distanceCm: cm });
      }
    });
    surveyExtras.forEach((item) => {
      if (!surveySureSet.has(item.id)) return;
      if (item.kind === 'structDist') {
        const s = surveyStructureOptions.find((x) => x.id === item.structureId);
        const cm = parseSurveyValueCm(item.value, surveyUnit);
        if (s && cm !== null) {
          list.push({
            id: item.id,
            kind: 'structDist',
            structureId: s.id,
            label: s.label,
            x: s.x,
            y: s.y,
            width: s.width,
            height: s.height,
            rotation: s.rotation,
            shapePoints: s.shapePoints,
            isLandmark: s.isLandmark,
            mode: item.mode,
            distanceCm: cm,
          });
        }
      } else if (item.kind === 'treeDist') {
        const t = surveyTreeOptions.find((x) => x.id === item.treeId);
        const cm = parseSurveyValueCm(item.value, surveyUnit);
        if (t && cm !== null) {
          list.push({
            id: item.id,
            kind: 'treeDist',
            treeId: t.id,
            label: t.label,
            x: t.x,
            y: t.y,
            distanceCm: cm,
          });
        }
      } else if (item.kind === 'align') {
        if (item.targetKey.startsWith('tree:')) {
          const id = item.targetKey.slice(5);
          const t = surveyTreeOptions.find((x) => x.id === id);
          if (t) {
            list.push({
              id: item.id,
              kind: 'align',
              axis: item.axis,
              targetId: t.id,
              label: t.label,
              coord: item.axis === 'x' ? t.x : t.y,
            });
          }
        } else if (item.targetKey.startsWith('struct:')) {
          const id = item.targetKey.slice(7);
          const s = surveyStructureOptions.find((x) => x.id === id);
          if (s) {
            list.push({
              id: item.id,
              kind: 'align',
              axis: item.axis,
              targetId: s.id,
              label: s.label,
              coord: item.axis === 'x' ? s.x : s.y,
            });
          }
        }
      }
    });
    return list;
  }, [surveyBorders, surveyExtras, surveyUnit, surveyTreeOptions, surveyStructureOptions, surveySureSet]);

  const surveySubjectHalfDims = useMemo(() => {
    if (!surveyTarget) return { halfW: 0, halfH: 0 };
    if (surveyTarget.kind === 'newStructure') {
      const isL = newStructure.type === 'landmark';
      if (isL) return { halfW: 0, halfH: 0 };
      return getRotatedHalfExtents(
        Number(newStructure.width) || 200,
        Number(newStructure.height) || 200,
        Number(newStructure.rotation) || 0
      );
    }
    if (surveyTarget.kind === 'structure') {
      const st = structures?.find((s) => s.id === surveyTarget.structureId);
      const isL = st?.type === 'landmark';
      if (isL) return { halfW: 0, halfH: 0 };
      return getRotatedHalfExtents(
        Number(st?.width) || 200,
        Number(st?.height) || 200,
        Number(st?.rotation) || 0
      );
    }
    return { halfW: 0, halfH: 0 };
  }, [surveyTarget, newStructure, structures]);

  const getSurveyCurrentPosition = (): { x: number; y: number } | null => {
    if (!surveyTarget) return null;
    if (surveyTarget.kind === 'newTree' && newTree.positionX !== undefined && newTree.positionY !== undefined) {
      return { x: Number(newTree.positionX), y: Number(newTree.positionY) };
    }
    if (surveyTarget.kind === 'editTree' && editTreeData?.positionX !== undefined && editTreeData?.positionY !== undefined) {
      return { x: Number(editTreeData.positionX), y: Number(editTreeData.positionY) };
    }
    if (surveyTarget.kind === 'selectedTree') {
      const t = trees?.find((x) => x.id === surveyTarget.treeId);
      if (t && t.positionX !== undefined && t.positionY !== undefined) {
        return { x: Number(t.positionX), y: Number(t.positionY) };
      }
    }
    if (surveyTarget.kind === 'structure') {
      const st = structures?.find((x) => x.id === surveyTarget.structureId);
      const p = st?.positions?.[0];
      if (p) return { x: Number(p.x), y: Number(p.y) };
    }
    return null;
  };

  const surveyAnchorHint = useMemo(() => {
    return getSurveyCurrentPosition();
  }, [surveyTarget, newTree.positionX, newTree.positionY, editTreeData?.positionX, editTreeData?.positionY, trees, structures]);

  const surveySolveResult = useMemo(
    () =>
      surveyTarget
        ? solveSurveyPosition(
            surveyConstraints,
            terrainGeometry,
            surveySubjectHalfDims.halfW,
            surveySubjectHalfDims.halfH,
            surveyAnchorHint
          )
        : { status: 'empty' as const, message: '', best: null, candidates: [] },
    [surveyTarget, surveyConstraints, terrainGeometry, surveySubjectHalfDims, surveyAnchorHint]
  );

  useEffect(() => {
    if (surveyCandidateIdx >= surveySolveResult.candidates.length) {
      setSurveyCandidateIdx(0);
    }
  }, [surveySolveResult.candidates.length, surveyCandidateIdx]);

  const recalculatedTreeSurvey: TreeFullSurvey | null = useMemo(() => {
    if (!surveyTarget || (surveyTarget.kind !== 'selectedTree' && surveyTarget.kind !== 'editTree')) return null;
    const cand = surveySolveResult.candidates[surveyCandidateIdx] || surveySolveResult.best || null;
    const pos = cand ? { x: cand.x, y: cand.y } : surveyAnchorHint;
    if (!pos) return null;
    const treeId = surveyTarget.kind === 'selectedTree' ? surveyTarget.treeId : (editingTreeId || selectedTreeId || undefined);
    const treeObj = treeId ? trees?.find((t) => t.id === treeId) : editTreeData;
    const radius = getTreeRadiusCm(treeObj, encyclopedia, config, placedTrees);
    return computeTreeFullSurvey(
      pos.x,
      pos.y,
      radius,
      terrainGeometry,
      placedTrees,
      structuresInCurrentTerrain,
      encyclopedia,
      treeId,
      config
    );
  }, [
    surveyTarget,
    surveySolveResult,
    surveyCandidateIdx,
    surveyAnchorHint,
    trees,
    editingTreeId,
    selectedTreeId,
    editTreeData,
    encyclopedia,
    terrainGeometry,
    placedTrees,
    structuresInCurrentTerrain,
  ]);

  const buildInitialSurveyFromTree = (treeObj: any, unit: 'cm' | 'm') => {
    const borders = { left: '', right: '', top: '', bottom: '' };
    const extras: SurveyExtraInput[] = [];
    const sureIds: string[] = [];
    const saved: SureCoteRecord[] = Array.isArray(treeObj?.sureCotes) ? treeObj.sureCotes : [];
    saved.forEach((sc, idx) => {
      if (sc.kind === 'border' && (sc.key === 'left' || sc.key === 'right' || sc.key === 'top' || sc.key === 'bottom')) {
        if (typeof sc.distanceCm === 'number' && Number.isFinite(sc.distanceCm)) {
          borders[sc.key] = formatInputForUnit(sc.distanceCm, unit);
          sureIds.push(`border-${sc.key}`);
        }
      } else if (sc.kind === 'structDist' && typeof sc.distanceCm === 'number' && Number.isFinite(sc.distanceCm)) {
        const eid = `saved-struct-${sc.key}-${idx}`;
        extras.push({
          id: eid,
          kind: 'structDist',
          structureId: sc.key,
          mode: sc.mode === 'center' ? 'center' : 'edge',
          value: formatInputForUnit(sc.distanceCm, unit),
        });
        sureIds.push(eid);
      } else if (sc.kind === 'treeDist' && typeof sc.distanceCm === 'number' && Number.isFinite(sc.distanceCm)) {
        const eid = `saved-tree-${sc.key}-${idx}`;
        extras.push({
          id: eid,
          kind: 'treeDist',
          treeId: sc.key,
          value: formatInputForUnit(sc.distanceCm, unit),
        });
        sureIds.push(eid);
      } else if (sc.kind === 'align' && sc.key.includes(':')) {
        const [axis, ...rest] = sc.key.split(':');
        if (axis === 'x' || axis === 'y') {
          const eid = `saved-align-${idx}`;
          extras.push({
            id: eid,
            kind: 'align',
            axis,
            targetKey: rest.join(':'),
          });
          sureIds.push(eid);
        }
      }
    });
    return { borders, extras, sureIds };
  };

  const openSurveyForTarget = (
    target: NonNullable<typeof surveyTarget>
  ) => {
    setEditingArrowCote(null);
    if (target.kind === 'selectedTree') {
      const t = trees?.find((x) => x.id === target.treeId);
      const hydrated = buildInitialSurveyFromTree(t, surveyUnit);
      setSurveyBorders(hydrated.borders);
      setSurveyExtras(hydrated.extras);
      setSurveySureIds(hydrated.sureIds);
    } else {
      setSurveyBorders({ left: '', right: '', top: '', bottom: '' });
      setSurveyExtras([]);
      setSurveySureIds([]);
    }
    setSurveyCandidateIdx(0);
    setSurveyTarget(target);
  };

  const prefillSurveyFromCurrent = () => {
    const pos = getSurveyCurrentPosition();
    if (!pos) return;
    const bounds = getTerrainBoundsAt(pos.x, pos.y, terrainGeometry);
    const { halfW, halfH } = surveySubjectHalfDims;
    setSurveyBorders({
      left: formatInputForUnit(Math.max(0, Math.round(pos.x - halfW - bounds.minX)), surveyUnit),
      right: '',
      top: formatInputForUnit(Math.max(0, Math.round(pos.y - halfH - bounds.minY)), surveyUnit),
      bottom: '',
    });
    setSurveyExtras([]);
    setSurveySureIds(['border-left', 'border-top']);
    setSurveyCandidateIdx(0);
  };

  const commitInlineArrowCote = () => {
    if (!editingArrowCote || !selectedTreeDetails) return;
    const cm = parseSurveyValueCm(editingArrowCote.value, editingArrowCote.unit);
    if (cm === null) return;

    const alreadyOpenForTree =
      surveyTarget?.kind === 'selectedTree' && surveyTarget.treeId === selectedTreeDetails.id;

    let nextUnit = surveyUnit;
    let nextBorders = { ...surveyBorders };
    let nextExtras = [...surveyExtras];
    let nextSureIds = [...surveySureIds];

    if (!alreadyOpenForTree) {
      nextUnit = editingArrowCote.unit;
      const hydrated = buildInitialSurveyFromTree(selectedTreeDetails, nextUnit);
      nextBorders = hydrated.borders;
      nextExtras = hydrated.extras;
      nextSureIds = hydrated.sureIds;
      setSurveyUnit(nextUnit);
      setSurveyCandidateIdx(0);
      setSurveyTarget({ kind: 'selectedTree', treeId: selectedTreeDetails.id });
    }

    const formattedVal = formatInputForUnit(cm, nextUnit);

    if (editingArrowCote.kind === 'border' && editingArrowCote.side) {
      const cid = `border-${editingArrowCote.side}`;
      nextBorders[editingArrowCote.side] = formattedVal;
      if (editingArrowCote.markSure) {
        if (!nextSureIds.includes(cid)) nextSureIds.push(cid);
      } else {
        nextSureIds = nextSureIds.filter((x) => x !== cid);
      }
    } else if (editingArrowCote.kind === 'structDist' && editingArrowCote.structureId) {
      const existingIdx = nextExtras.findIndex(
        (ex) => ex.kind === 'structDist' && ex.structureId === editingArrowCote.structureId
      );
      let cid = '';
      if (existingIdx >= 0) {
        cid = nextExtras[existingIdx].id;
        nextExtras[existingIdx] = {
          ...nextExtras[existingIdx],
          mode: editingArrowCote.mode || 'edge',
          value: formattedVal,
        } as SurveyExtraInput;
      } else {
        cid = `arrow-struct-${editingArrowCote.structureId}-${Date.now()}`;
        nextExtras.push({
          id: cid,
          kind: 'structDist',
          structureId: editingArrowCote.structureId,
          mode: editingArrowCote.isLandmark ? 'center' : editingArrowCote.mode || 'edge',
          value: formattedVal,
        });
      }
      if (editingArrowCote.markSure) {
        if (!nextSureIds.includes(cid)) nextSureIds.push(cid);
      } else {
        nextSureIds = nextSureIds.filter((x) => x !== cid);
      }
    } else if (editingArrowCote.kind === 'treeDist' && editingArrowCote.treeId) {
      const existingIdx = nextExtras.findIndex(
        (ex) => ex.kind === 'treeDist' && ex.treeId === editingArrowCote.treeId
      );
      let cid = '';
      if (existingIdx >= 0) {
        cid = nextExtras[existingIdx].id;
        nextExtras[existingIdx] = {
          ...nextExtras[existingIdx],
          value: formattedVal,
        } as SurveyExtraInput;
      } else {
        cid = `arrow-tree-${editingArrowCote.treeId}-${Date.now()}`;
        nextExtras.push({
          id: cid,
          kind: 'treeDist',
          treeId: editingArrowCote.treeId,
          value: formattedVal,
        });
      }
      if (editingArrowCote.markSure) {
        if (!nextSureIds.includes(cid)) nextSureIds.push(cid);
      } else {
        nextSureIds = nextSureIds.filter((x) => x !== cid);
      }
    }

    setSurveyBorders(nextBorders);
    setSurveyExtras(nextExtras);
    setSurveySureIds(nextSureIds);
    setEditingArrowCote(null);
  };

  const removeInlineArrowSure = () => {
    if (!editingArrowCote || !selectedTreeDetails) return;
    if (editingArrowCote.kind === 'border' && editingArrowCote.side) {
      const cid = `border-${editingArrowCote.side}`;
      setSurveySureIds((prev) => prev.filter((x) => x !== cid));
      setSurveyBorders((prev) => ({ ...prev, [editingArrowCote.side!]: '' }));
    } else if (editingArrowCote.kind === 'structDist' && editingArrowCote.structureId) {
      const match = surveyExtras.find(
        (ex) => ex.kind === 'structDist' && ex.structureId === editingArrowCote.structureId
      );
      if (match) {
        setSurveySureIds((prev) => prev.filter((x) => x !== match.id));
        setSurveyExtras((prev) => prev.filter((x) => x.id !== match.id));
      }
    } else if (editingArrowCote.kind === 'treeDist' && editingArrowCote.treeId) {
      const match = surveyExtras.find(
        (ex) => ex.kind === 'treeDist' && ex.treeId === editingArrowCote.treeId
      );
      if (match) {
        setSurveySureIds((prev) => prev.filter((x) => x !== match.id));
        setSurveyExtras((prev) => prev.filter((x) => x.id !== match.id));
      }
    }
    setEditingArrowCote(null);
  };

  const buildSavedSureCotes = (): SureCoteRecord[] => {
    return surveyConstraints.map((c) => {
      if (c.kind === 'border') {
        return { kind: 'border', key: c.side, distanceCm: c.distanceCm };
      }
      if (c.kind === 'structDist') {
        return { kind: 'structDist', key: c.structureId, mode: c.mode, distanceCm: c.distanceCm };
      }
      if (c.kind === 'treeDist') {
        return { kind: 'treeDist', key: c.treeId, distanceCm: c.distanceCm };
      }
      return { kind: 'align', key: `${c.axis}:${c.targetId}` };
    });
  };

  const handleApplySurveyPosition = async (x: number, y: number) => {
    if (!surveyTarget) return;
    const savedSureCotes = buildSavedSureCotes();
    if (surveyTarget.kind === 'newTree') {
      setNewTree((prev: any) => ({ ...prev, positionX: x, positionY: y }));
      setSurveyTarget(null);
      return;
    }
    if (surveyTarget.kind === 'editTree') {
      setEditTreeData((prev: any) => (prev ? { ...prev, positionX: x, positionY: y, sureCotes: savedSureCotes } : prev));
      setSurveyTarget(null);
      return;
    }
    if (surveyTarget.kind === 'selectedTree') {
      await fb.update('trees', surveyTarget.treeId, { positionX: x, positionY: y, sureCotes: savedSureCotes });
      setEditingArrowCote(null);
      setSurveyTarget(null);
      return;
    }
    if (surveyTarget.kind === 'structure') {
      await fb.update('structures', surveyTarget.structureId, { positions: [{ x, y }] });
      setSurveyTarget(null);
      return;
    }
    if (surveyTarget.kind === 'newStructure') {
      const customHeightCm =
        newStructure.type === 'landmark' || newStructure.type === 'exclusion_zone'
          ? undefined
          : parsePositiveSpacingCm(newStructure.heightCm);
      const isShadeTree = newStructure.type === 'shade_tree';
      const isCircularExcl =
        newStructure.type === 'exclusion_zone' &&
        (structurePlacementMode === 'circle' || Boolean(newStructure.isCircular));
      const shadowOpts =
        newStructure.type === 'greenhouse' || typeof newStructure.isTranslucent === 'boolean'
          ? {
              isTranslucent:
                typeof newStructure.isTranslucent === 'boolean' ? newStructure.isTranslucent : true,
              isTunnelArch:
                typeof newStructure.isTunnelArch === 'boolean' ? newStructure.isTunnelArch : true,
            }
          : {};
      await fb.add('structures', {
        id: uuidv4(),
        terrainId: selectedTerrainId,
        name:
          newStructure.name ||
          (newStructure.type === 'landmark'
            ? 'Repère'
            : newStructure.type === 'greenhouse'
              ? 'Serre tunnel'
              : newStructure.type === 'fence'
                ? 'Clôture'
                : newStructure.type === 'shade_tree'
                  ? "Arbre d'ombrage"
                  : newStructure.type === 'vegetable_garden'
                    ? 'Zone potagère'
                    : newStructure.type === 'exclusion_zone'
                      ? "Zone d'exclusion"
                      : 'Élément fixe'),
        type: newStructure.type,
        positions: [{ x, y }],
        width: newStructure.width,
        height: isShadeTree || isCircularExcl ? newStructure.width : newStructure.height,
        ...(customHeightCm ? { heightCm: customHeightCm } : {}),
        ...(isCircularExcl ? { isCircular: true } : {}),
        ...shadowOpts,
        rotation:
          newStructure.type === 'landmark' || isShadeTree || isCircularExcl
            ? 0
            : (Number(newStructure.rotation) || 0),
        color: newStructure.color,
        icon: newStructure.icon,
      } as any);
      setIsAddingStructure(false);
      setStructureLineStart(null);
      setMousePos(null);
      setSurveyTarget(null);
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedBase64 = await compressImage(file, 800, 800, 0.7);
        setPhotoPreview(compressedBase64);
        setNewTree({ ...newTree, photo: compressedBase64 });
      } catch (error) {
        console.error("Failed to compress image:", error);
      }
    }
  };

  const gridSize = selectedTerrain?.attributes?.scale || 100;
  const snapStep = gridSize >= 10 ? gridSize / 2 : gridSize;

  const getElementsAtPoint = (cmX: number, cmY: number) => {
    const hits: Array<{
      kind: 'tree' | 'structure';
      id: string;
      title: string;
      subtitle: string;
      color: string;
      isBackground?: boolean;
      distToCenter: number;
    }> = [];

    // Trees (listed top-most first: reverse render order)
    for (let i = placedTrees.length - 1; i >= 0; i--) {
      const tree = placedTrees[i];
      if (!tree || tree.positionX === undefined || tree.positionY === undefined) continue;
      const tx = Number(tree.positionX) || 0;
      const ty = Number(tree.positionY) || 0;
      const spacing = resolveTreeSpacingCm(tree, encyclopedia, config, placedTrees);
      const hitRadius = Math.max(18 / Math.max(0.1, zoom), spacing / 2);
      const dist = Math.hypot(cmX - tx, cmY - ty);
      if (dist <= hitRadius) {
        const encEntry = encyclopedia?.find(
          (e) => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim()
        );
        hits.push({
          kind: 'tree',
          id: tree.id,
          title: tree.species || 'Arbre',
          subtitle: tree.variety ? `${tree.variety} · Ø ${formatMetersLabel(spacing)}` : `Ø ${formatMetersLabel(spacing)}`,
          color: encEntry?.color || '#10b981',
          distToCenter: dist,
        });
      }
    }

    // Structures, shade trees & exclusion zones (matching visual layers top-to-bottom)
    const orderedStructures = [
      ...(showShadeTreesLayer ? [...shadeTreesInCurrentTerrain].reverse() : []),
      ...structuresInCurrentTerrain.filter((s) => !s.isBackground).reverse(),
      ...(showExclusionZonesLayer ? [...exclusionZonesInCurrentTerrain].reverse() : []),
      ...structuresInCurrentTerrain.filter((s) => s.isBackground).reverse(),
    ];
    for (const s of orderedStructures) {
      const positions = Array.isArray(s.positions) ? s.positions : [];
      for (const p of positions) {
        const px = Number(p.x) || 0;
        const py = Number(p.y) || 0;
        const isLandmark = s.type === 'landmark';
        const isShade = s.type === 'shade_tree';
        const isCircle = isShade || Boolean(s.isCircular);
        const w = Number(s.width) || (isLandmark ? 40 : 200);
        const h = Number(s.height) || (isLandmark ? 40 : 200);
        const rad = isLandmark || isCircle ? 0 : (-(Number(s.rotation) || 0) * Math.PI) / 180;
        const dx = cmX - px;
        const dy = cmY - py;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
        const shapePts = Array.isArray(s.shapePoints) && s.shapePoints.length >= 3 ? s.shapePoints : null;
        const hw = Math.max(14 / Math.max(0.1, zoom), w / 2);
        const hh = Math.max(14 / Math.max(0.1, zoom), h / 2);
        const isHit =
          isCircle && !shapePts
            ? Math.hypot(dx, dy) <= Math.max(14 / Math.max(0.1, zoom), w / 2)
            : shapePts
              ? isPointInLocalPolygon(lx, ly, shapePts, 10 / Math.max(0.1, zoom))
              : Math.abs(lx) <= hw && Math.abs(ly) <= hh;
        if (isHit) {
          const visualMeta = getStructureVisualMeta(s, !isLandmark && h * zoom < 22);
          hits.push({
            kind: 'structure',
            id: s.id,
            title: s.name || visualMeta.typeLabel,
            subtitle:
              isCircle && !shapePts
                ? `${visualMeta.typeLabel} · Ø ${formatMetersLabel(w)}${isShade ? ` · H ${formatMetersLabel(resolveStructureHeightCm(s))}` : ''}`
                : `${visualMeta.typeLabel}${s.isBackground ? ' (fond)' : ''} · ${Math.round(w)}×${Math.round(h)} cm`,
            color: s.color || '#78716c',
            isBackground: Boolean(s.isBackground),
            distToCenter: Math.hypot(dx, dy),
          });
          break;
        }
      }
    }

    return hits;
  };

  const commitMeasurePoint = (pt: { x: number; y: number; label?: string }) => {
    if (!measureStart) {
      setMeasureStart(pt);
    } else {
      if (Math.hypot(pt.x - measureStart.x, pt.y - measureStart.y) >= 1) {
        const newId = uuidv4();
        persistMeasurements([
          ...savedMeasurements,
          { id: newId, start: measureStart, end: pt },
        ]);
        setSelectedMeasurementId(newId);
      }
      setMeasureStart(null);
    }
  };

  const computeNextPolygonVertex = (
    rawCmX: number,
    rawCmY: number,
    disableSnap: boolean,
    forceOrtho: boolean,
    lastPt: { x: number; y: number } | undefined,
    excludeStructId?: string
  ): { x: number; y: number; snapTarget: SnapPoint | null } => {
    const snapTarget = disableSnap
      ? null
      : findNearestSnapPoint(
          rawCmX,
          rawCmY,
          snapPoints,
          Math.max(16, 20 / Math.max(0.1, zoom)),
          excludeStructId
        );
    if (snapTarget) {
      return { x: snapTarget.x, y: snapTarget.y, snapTarget };
    }
    let x = snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX);
    let y = snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY);
    if ((polygonOrthoSnap || forceOrtho) && lastPt) {
      if (Math.abs(x - lastPt.x) >= Math.abs(y - lastPt.y)) {
        y = lastPt.y;
      } else {
        x = lastPt.x;
      }
    }
    return { x, y, snapTarget: null };
  };

  const commitPolygonStructure = async (pts: Array<{ x: number; y: number }>) => {
    if (!selectedTerrainId || pts.length < 3 || isSavingStructureRef.current) return;
    const { center, width, height, shapePoints } = normalizePolygonToStructureBox(pts);
    const targetRedrawId = redrawingPolygonStructureId;
    isSavingStructureRef.current = true;
    try {
      if (targetRedrawId) {
        setRedrawingPolygonStructureId(null);
        setPolygonDraftPoints([]);
        setActiveSnapTarget(null);
        setMousePos(null);
        await fb.update('structures', targetRedrawId, {
          positions: [center],
          width,
          height,
          rotation: 0,
          shapePoints,
        });
      } else {
        const customHeightCm =
          newStructure.type === 'exclusion_zone'
            ? undefined
            : parsePositiveSpacingCm(newStructure.heightCm);
        const shadowOpts =
          newStructure.type === 'greenhouse' || typeof newStructure.isTranslucent === 'boolean'
            ? {
                isTranslucent:
                  typeof newStructure.isTranslucent === 'boolean' ? newStructure.isTranslucent : true,
                isTunnelArch:
                  typeof newStructure.isTunnelArch === 'boolean' ? newStructure.isTunnelArch : true,
              }
            : {};
        const payload = {
          id: uuidv4(),
          terrainId: selectedTerrainId,
          name:
            newStructure.name ||
            (newStructure.type === 'greenhouse'
              ? 'Serre tunnel'
              : newStructure.type === 'water'
                ? "Point d'eau"
                : newStructure.type === 'path'
                  ? 'Terrasse / Allée'
                  : newStructure.type === 'vegetable_garden'
                    ? 'Zone potagère'
                    : newStructure.type === 'exclusion_zone'
                      ? "Zone d'exclusion"
                      : 'Maison / Bâtiment'),
          type: newStructure.type,
          positions: [center],
          width,
          height,
          ...(customHeightCm ? { heightCm: customHeightCm } : {}),
          ...shadowOpts,
          rotation: 0,
          shapePoints,
          color: newStructure.color,
          icon: newStructure.icon,
        } as any;
        setIsAddingStructure(false);
        setPolygonDraftPoints([]);
        setStructureLineStart(null);
        setActiveSnapTarget(null);
        setMousePos(null);
        await fb.add('structures', payload);
      }
    } finally {
      isSavingStructureRef.current = false;
    }
  };

  const handleCanvasContextMenu = (e: React.MouseEvent) => {
    if (!selectedTerrainId || !containerRef.current) return;
    if (
      isMeasuring ||
      repositioningMeasure ||
      isAddingStructure ||
      Boolean(redrawingStructureId) ||
      Boolean(redrawingPolygonStructureId) ||
      isMovingTree ||
      isCopyingTree ||
      (isBgCalibrating && isBgDragMode)
    ) {
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const hits = getElementsAtPoint(clickX / zoom, clickY / zoom);
    if (hits.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      setHoveredPlanItem(null);
      setOverlapPickerMenu({ xPx: clickX, yPx: clickY, items: hits });
    } else {
      setOverlapPickerMenu(null);
    }
  };

  const handleCanvasClick = async (e: React.MouseEvent) => {
    setOverlapPickerMenu(null);
    setIsMeasurementsMenuOpen(false);
    if (!selectedTerrainId || !containerRef.current) return;
    if (
      isSavingTreeRef.current ||
      isSavingStructureRef.current ||
      isRelocatingTreeRef.current ||
      wasPanningRef.current ||
      isHandActive ||
      wasDraggingBgRef.current ||
      wasDraggingBgWarpRef.current ||
      (isBgCalibrating && isBgDragMode)
    )
      return;

    const rect = containerRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    
    const rawCmX = clickX / zoom;
    const rawCmY = clickY / zoom;

    if (repositioningMeasure) {
      const snapTarget = e.altKey
        ? null
        : findNearestSnapPoint(
            rawCmX,
            rawCmY,
            snapPoints,
            Math.max(18, 24 / Math.max(0.1, zoom))
          );
      const nextPt = snapTarget
        ? { x: snapTarget.x, y: snapTarget.y, label: snapTarget.label }
        : {
            x: snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX),
            y: snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY),
          };
      persistMeasurements(
        savedMeasurements.map((m) =>
          m.id === repositioningMeasure.id
            ? { ...m, [repositioningMeasure.end]: nextPt }
            : m
        )
      );
      setRepositioningMeasure(null);
      setActiveSnapTarget(null);
      setMousePos(null);
      return;
    }

    if (isMeasuring) {
      const snapTarget = e.altKey
        ? null
        : findNearestSnapPoint(
            rawCmX,
            rawCmY,
            snapPoints,
            Math.max(18, 24 / Math.max(0.1, zoom))
          );
      if (snapTarget) {
        commitMeasurePoint({ x: snapTarget.x, y: snapTarget.y, label: snapTarget.label });
      } else {
        const cmX = snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX);
        const cmY = snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY);
        commitMeasurePoint({ x: cmX, y: cmY });
      }
      return;
    }

    if (
      e.altKey &&
      !isAddingTree &&
      !isAddingStructure &&
      !redrawingStructureId &&
      !redrawingPolygonStructureId &&
      !isMovingTree &&
      !isCopyingTree
    ) {
      const hits = getElementsAtPoint(rawCmX, rawCmY);
      if (hits.length > 0) {
        setHoveredPlanItem(null);
        setOverlapPickerMenu({ xPx: clickX, yPx: clickY, items: hits });
        return;
      }
    }

    setSelectedMeasurementId(null);

    const isPolygonStructureDraw =
      Boolean(redrawingPolygonStructureId) ||
      (isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'polygon');

    if (isPolygonStructureDraw) {
      const firstPt = polygonDraftPoints[0];
      if (
        polygonDraftPoints.length >= 3 &&
        firstPt &&
        Math.hypot(rawCmX - firstPt.x, rawCmY - firstPt.y) <= Math.max(18, 24 / Math.max(0.1, zoom))
      ) {
        await commitPolygonStructure(polygonDraftPoints);
        return;
      }
      const nextV = computeNextPolygonVertex(
        rawCmX,
        rawCmY,
        e.altKey,
        e.shiftKey,
        polygonDraftPoints[polygonDraftPoints.length - 1],
        redrawingPolygonStructureId || undefined
      );
      const lastPt = polygonDraftPoints[polygonDraftPoints.length - 1];
      if (lastPt && Math.hypot(nextV.x - lastPt.x, nextV.y - lastPt.y) < 5) {
        return;
      }
      setPolygonDraftPoints((prev) => [...prev, { x: nextV.x, y: nextV.y }]);
      return;
    }

    const isTwoPointStructureDraw =
      Boolean(redrawingStructureId) ||
      (isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints');

    if (isTwoPointStructureDraw) {
      const snapTarget = findNearestSnapPoint(
        rawCmX,
        rawCmY,
        snapPoints,
        Math.max(20, 26 / Math.max(0.1, zoom)),
        redrawingStructureId || undefined,
        { preferEndpoints: true }
      );
      const ptX = snapTarget
        ? snapTarget.x
        : snapToGrid
          ? Math.round(rawCmX / snapStep) * snapStep
          : Math.round(rawCmX);
      const ptY = snapTarget
        ? snapTarget.y
        : snapToGrid
          ? Math.round(rawCmY / snapStep) * snapStep
          : Math.round(rawCmY);

      if (!structureLineStart) {
        setStructureLineStart({ x: ptX, y: ptY });
        setChainedSegmentsCount(0);
        return;
      }

      const dx = ptX - structureLineStart.x;
      const dy = ptY - structureLineStart.y;
      if (Math.hypot(dx, dy) < 5) return;

      const geom = computeLinearSegmentGeometry(structureLineStart, { x: ptX, y: ptY });

      isSavingStructureRef.current = true;
      try {
        if (redrawingStructureId) {
          const targetId = redrawingStructureId;
          setRedrawingStructureId(null);
          setStructureLineStart(null);
          setChainedSegmentsCount(0);
          setActiveSnapTarget(null);
          setMousePos(null);
          await fb.update('structures', targetId, {
            positions: [{ x: geom.cx, y: geom.cy }],
            width: geom.width,
            rotation: geom.rotation,
          });
          return;
        }

        const customHeightCm =
          newStructure.type === 'exclusion_zone'
            ? undefined
            : parsePositiveSpacingCm(newStructure.heightCm);
        const shadowOpts =
          newStructure.type === 'greenhouse' || typeof newStructure.isTranslucent === 'boolean'
            ? {
                isTranslucent:
                  typeof newStructure.isTranslucent === 'boolean' ? newStructure.isTranslucent : true,
                isTunnelArch:
                  typeof newStructure.isTunnelArch === 'boolean' ? newStructure.isTunnelArch : true,
              }
            : {};
        const payload = {
          id: uuidv4(),
          terrainId: selectedTerrainId,
          name:
            newStructure.name ||
            (newStructure.type === 'greenhouse'
              ? 'Serre tunnel'
              : newStructure.type === 'fence'
                ? 'Clôture'
                : newStructure.type === 'vegetable_garden'
                  ? 'Zone potagère'
                  : newStructure.type === 'exclusion_zone'
                    ? "Zone d'exclusion"
                    : 'Élément fixe'),
          type: newStructure.type,
          positions: [{ x: geom.cx, y: geom.cy }],
          width: geom.width,
          height: Math.max(5, Number(newStructure.height) || 15),
          ...(customHeightCm ? { heightCm: customHeightCm } : {}),
          ...shadowOpts,
          rotation: geom.rotation,
          color: newStructure.color,
          icon: newStructure.icon,
        } as any;

        if (chainLinearDraw) {
          // Resume seamlessly from the exact endpoint of the previous segment
          setStructureLineStart({ x: ptX, y: ptY });
          setChainedSegmentsCount((prev) => prev + 1);
          setActiveSnapTarget(null);
        } else {
          setIsAddingStructure(false);
          setStructureLineStart(null);
          setChainedSegmentsCount(0);
          setActiveSnapTarget(null);
          setMousePos(null);
        }
        await fb.add('structures', payload);
      } finally {
        isSavingStructureRef.current = false;
      }
      return;
    }

    const isStructureOp = isAddingStructure;
    const aligned = isStructureOp
      ? {
          x: snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX),
          y: snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY),
        }
      : computeAlignmentAndSnap(
          rawCmX,
          rawCmY,
          snapStep,
          snapToGrid,
          alignGuidesEnabled,
          zoom,
          placedTrees,
          structuresInCurrentTerrain,
          isMovingTree ? selectedTreeId || undefined : undefined
        );

    const cmX = aligned.x;
    const cmY = aligned.y;
    setActiveAlignGuides([]);

    if (isAddingStructure) {
      isSavingStructureRef.current = true;
      try {
        const isShadeTree = newStructure.type === 'shade_tree';
        const isCircularExcl =
          newStructure.type === 'exclusion_zone' &&
          (structurePlacementMode === 'circle' || Boolean(newStructure.isCircular));
        const w = Math.max(20, Number(newStructure.width) || (isShadeTree || isCircularExcl ? 500 : 200));
        const h = isShadeTree || isCircularExcl ? w : Math.max(5, Number(newStructure.height) || 200);
        const customHeightCm =
          newStructure.type === 'landmark' || newStructure.type === 'exclusion_zone'
            ? undefined
            : parsePositiveSpacingCm(newStructure.heightCm);
        const presetShapePoints =
          newStructure.type !== 'landmark' && !isShadeTree && !isCircularExcl && structurePlacementMode === 'uShape'
            ? buildUShapePoints(w, h, uShapeArmCm)
            : newStructure.type !== 'landmark' && !isShadeTree && !isCircularExcl && structurePlacementMode === 'lShape'
              ? buildLShapePoints(w, h, uShapeArmCm)
              : undefined;
        const shadowOpts =
          newStructure.type === 'greenhouse' || typeof newStructure.isTranslucent === 'boolean'
            ? {
                isTranslucent:
                  typeof newStructure.isTranslucent === 'boolean' ? newStructure.isTranslucent : true,
                isTunnelArch:
                  typeof newStructure.isTunnelArch === 'boolean' ? newStructure.isTunnelArch : true,
              }
            : {};
        const payload = {
          id: uuidv4(),
          terrainId: selectedTerrainId,
          name:
            newStructure.name ||
            (newStructure.type === 'landmark'
              ? 'Repère'
              : newStructure.type === 'greenhouse'
                ? 'Serre tunnel'
                : newStructure.type === 'fence'
                  ? 'Clôture'
                  : isShadeTree
                    ? "Arbre d'ombrage"
                    : newStructure.type === 'vegetable_garden'
                      ? 'Zone potagère'
                      : newStructure.type === 'exclusion_zone'
                        ? isCircularExcl
                          ? 'Emplacement réservé (arbre)'
                          : "Zone d'exclusion"
                        : 'Élément fixe'),
          type: newStructure.type,
          positions: [{ x: cmX, y: cmY }],
          width: w,
          height: h,
          ...(customHeightCm ? { heightCm: customHeightCm } : {}),
          ...(isCircularExcl ? { isCircular: true } : {}),
          ...shadowOpts,
          rotation:
            newStructure.type === 'landmark' || isShadeTree || isCircularExcl
              ? 0
              : (Number(newStructure.rotation) || 0),
          ...(presetShapePoints ? { shapePoints: presetShapePoints } : {}),
          color: newStructure.color,
          icon: newStructure.icon,
        } as any;
        setIsAddingStructure(false);
        setStructureLineStart(null);
        setPolygonDraftPoints([]);
        setMousePos(null);
        await fb.add("structures", payload);
      } finally {
        isSavingStructureRef.current = false;
      }
      return;
    }

    if (isSimModeActive && !isAddingTree && !isMovingTree && !isCopyingTree) {
      if (simClickMode === 'add' || !activeSimTree) {
        const base = activeSimTree;
        const newId = uuidv4();
        const nextNum = simTrees.length + 1;
        const baseName = base?.name?.trim().replace(/\s+\d+$/, '') || 'Arbre simulé';
        const created: SimulatedTreeSpec = {
          id: newId,
          name: `${baseName} ${nextNum}`,
          x: cmX,
          y: cmY,
          spacingCm: base?.spacingCm ?? 500,
          heightCm: base?.heightCm ?? 600,
        };
        setSimTrees((prev) => [...prev, created]);
        setSelectedSimTreeId(newId);
      } else {
        const targetId = activeSimTree.id;
        setSimTrees((prev) =>
          prev.map((item) => (item.id === targetId ? { ...item, x: cmX, y: cmY } : item))
        );
      }
      return;
    }

    if (isMovingTree && selectedTreeId) {
      const targetId = selectedTreeId;
      isRelocatingTreeRef.current = true;
      setIsMovingTree(false);
      setMousePos(null);
      try {
        await fb.update("trees", targetId, { positionX: cmX, positionY: cmY, status: 'planted', terrainId: selectedTerrainId, sureCotes: [] });
      } finally {
        isRelocatingTreeRef.current = false;
      }
      return;
    }

    if (isCopyingTree && selectedTreeId) {
      const sourceTree = treesInCurrentTerrain.find(t => t.id === selectedTreeId);
      isRelocatingTreeRef.current = true;
      setIsCopyingTree(false);
      setMousePos(null);
      try {
        if (sourceTree) {
          const { id, ...rest } = sourceTree;
          await fb.add("trees", {
            ...rest,
            id: uuidv4(),
            positionX: cmX,
            positionY: cmY,
            notes: []
          });
        }
      } finally {
        isRelocatingTreeRef.current = false;
      }
      return;
    }

    // If in select mode, just deselect (unless survey assistant is active)
    if (toolMode === 'select') {
      if (!surveyTarget) {
        setSelectedTreeId(null);
        setIsAddingTree(false);
        setIsEditingTree(false);
      }
      return;
    }

    // Add mode is only active when placing an existing species from Catalogue des Plantes
    if (!newTree?.species) {
      setToolMode('select');
      setIsAddingTree(false);
      return;
    }

    setSelectedTreeId(null);
    setNewTree((prev: any) => ({
      species: '',
      color: '#10b981',
      icon: 'Trees',
      spacing: 200,
      ...(prev || {}),
      positionX: cmX,
      positionY: cmY
    }));
    setPhotoPreview(null);
    setIsAddingTree(true);
  };

  const stepZoom = (direction: 1 | -1, micro = false) => {
    setZoom((z) => {
      const step = micro
        ? 0.01
        : z <= 0.35
          ? 0.01
          : z <= 1.0
            ? 0.02
            : z <= 2.0
              ? 0.05
              : 0.1;
      const next = z + direction * step;
      return Math.max(0.05, Math.min(5, Math.round(next * 100) / 100));
    });
  };

  useEffect(() => {
    const scrollEl = planScrollRef.current;
    if (!scrollEl || viewMode !== 'plan') return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey) return;
      e.preventDefault();
      const rect = scrollEl.getBoundingClientRect();
      const pointerX = e.clientX - rect.left - 24;
      const pointerY = e.clientY - rect.top - 20;
      const contentX = scrollEl.scrollLeft + pointerX;
      const contentY = scrollEl.scrollTop + pointerY;

      setZoom((prevZoom) => {
        const factor = Math.exp(-e.deltaY * 0.0022);
        const nextZoom = Math.max(0.05, Math.min(5, Math.round(prevZoom * factor * 1000) / 1000));
        if (nextZoom !== prevZoom) {
          const ratio = nextZoom / prevZoom;
          requestAnimationFrame(() => {
            if (!planScrollRef.current) return;
            planScrollRef.current.scrollLeft = contentX * ratio - pointerX;
            planScrollRef.current.scrollTop = contentY * ratio - pointerY;
          });
        }
        return nextZoom;
      });
    };
    scrollEl.addEventListener('wheel', onWheel, { passive: false });
    return () => scrollEl.removeEventListener('wheel', onWheel);
  }, [viewMode]);

  const setZoomKeepingCenter = (nextZoomRaw: number) => {
    const nextZoom = Math.max(0.05, Math.min(5, Math.round(nextZoomRaw * 100) / 100));
    const scrollEl = planScrollRef.current;
    if (!scrollEl || zoom <= 0 || nextZoom === zoom) {
      setZoom(nextZoom);
      return;
    }
    const viewW = Math.max(100, scrollEl.clientWidth - 24);
    const viewH = Math.max(100, scrollEl.clientHeight - 20);
    const centerViewX = scrollEl.scrollLeft + viewW / 2;
    const centerViewY = scrollEl.scrollTop + viewH / 2;
    const ratio = nextZoom / zoom;
    setZoom(nextZoom);
    requestAnimationFrame(() => {
      if (!planScrollRef.current) return;
      planScrollRef.current.scrollLeft = Math.max(0, centerViewX * ratio - viewW / 2);
      planScrollRef.current.scrollTop = Math.max(0, centerViewY * ratio - viewH / 2);
    });
  };

  const centerOnPoint = (xCm: number, yCm: number) => {
    const scrollEl = planScrollRef.current;
    if (!scrollEl) return;
    const targetLeft = Math.max(0, xCm * zoom + 24 + planOuterPadPx - scrollEl.clientWidth / 2);
    const targetTop = Math.max(0, yCm * zoom + 20 + planOuterPadPx - scrollEl.clientHeight / 2);
    scrollEl.scrollTo({
      left: targetLeft,
      top: targetTop,
      behavior: 'smooth',
    });
  };

  const centerOnTree = (tree: any) => {
    if (tree?.positionX === undefined || tree?.positionY === undefined) return;
    centerOnPoint(Number(tree.positionX), Number(tree.positionY));
  };

  const centerOnStructure = (structure: any) => {
    const p = structure?.positions?.[0];
    if (!p) return;
    centerOnPoint(Number(p.x), Number(p.y));
  };

  useEffect(() => {
    if (viewMode !== 'plan') {
      setIsSpacePressed(false);
      setIsPlanFullscreen(false);
      setOverlapPickerMenu(null);
      return;
    }
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (isTypingTarget(e.target)) return;
        e.preventDefault();
        if (!e.repeat) setIsSpacePressed(true);
      } else if (e.code === 'Escape') {
        if (overlapPickerMenu) {
          setOverlapPickerMenu(null);
        } else if (isMeasurementsMenuOpen) {
          setIsMeasurementsMenuOpen(false);
        } else if (repositioningMeasure) {
          setRepositioningMeasure(null);
          setActiveSnapTarget(null);
        } else if (redrawingPolygonStructureId) {
          setRedrawingPolygonStructureId(null);
          setPolygonDraftPoints([]);
          setActiveSnapTarget(null);
        } else if (draggingLinearJoint) {
          setDraggingLinearJoint(null);
          setLiveLinearNeighborUpdates([]);
          setActiveSnapTarget(null);
          setActiveAlignGuides([]);
        } else if (redrawingStructureId) {
          setRedrawingStructureId(null);
          setStructureLineStart(null);
          setChainedSegmentsCount(0);
          setActiveSnapTarget(null);
        } else if (isAddingStructure) {
          setIsAddingStructure(false);
          setStructureLineStart(null);
          setChainedSegmentsCount(0);
          setPolygonDraftPoints([]);
          setActiveSnapTarget(null);
        } else if (isMovingTree || isCopyingTree) {
          setIsMovingTree(false);
          setIsCopyingTree(false);
        } else if (toolMode !== 'select') {
          setToolMode('select');
          setIsAddingTree(false);
          setPendingPlacementNotice(null);
          setNewTree({});
        } else if (isMeasuring) {
          setIsMeasuring(false);
          setMeasureStart(null);
          setActiveSnapTarget(null);
        } else if (selectedMeasurementId) {
          setSelectedMeasurementId(null);
        } else if (isBgCalibrating && (isBgDragMode || isBgWarpMode)) {
          setIsBgDragMode(false);
          setIsBgWarpMode(false);
        } else if (isEditingBorderHedges) {
          setIsEditingBorderHedges(false);
        } else if (isAdvisorOpen) {
          setIsAdvisorOpen(false);
        } else if (isPlanFullscreen) {
          setIsPlanFullscreen(false);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
      }
    };
    const onWindowBlur = () => setIsSpacePressed(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    viewMode,
    toolMode,
    isMeasuring,
    isPlanFullscreen,
    repositioningMeasure,
    selectedMeasurementId,
    overlapPickerMenu,
    isMeasurementsMenuOpen,
    redrawingPolygonStructureId,
    redrawingStructureId,
    isAddingStructure,
    isMovingTree,
    isCopyingTree,
    isBgCalibrating,
    isBgDragMode,
    isBgWarpMode,
    isEditingBorderHedges,
    isAdvisorOpen,
  ]);

  useEffect(() => {
    if (!isPanning) return;
    const onWindowMouseMove = (e: MouseEvent) => {
      const start = panStartRef.current;
      const scrollEl = planScrollRef.current;
      if (!start || !scrollEl) return;
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      if (Math.hypot(dx, dy) > 3) {
        start.moved = true;
      }
      scrollEl.scrollLeft = start.scrollLeft - dx;
      scrollEl.scrollTop = start.scrollTop - dy;
    };
    const onWindowMouseUp = () => {
      const moved = Boolean(panStartRef.current?.moved);
      wasPanningRef.current = moved;
      panStartRef.current = null;
      setIsPanning(false);
      if (moved) {
        window.setTimeout(() => {
          wasPanningRef.current = false;
        }, 60);
      }
    };
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('blur', onWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('blur', onWindowMouseUp);
    };
  }, [isPanning]);

  useEffect(() => {
    if (!isDraggingBg) return;
    const onWindowMouseMove = (e: MouseEvent) => {
      const start = bgDragStartRef.current;
      const el = containerRef.current;
      if (!start || !el) return;
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      if (Math.hypot(dx, dy) > 2) start.moved = true;
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      const nextX = Math.max(-250, Math.min(250, Math.round((start.offsetX + (dx / w) * 100) * 10) / 10));
      const nextY = Math.max(-250, Math.min(250, Math.round((start.offsetY + (dy / h) * 100) * 10) / 10));
      start.latestX = nextX;
      start.latestY = nextY;
      setBgOffsetX(nextX);
      setBgOffsetY(nextY);
    };
    const onWindowMouseUp = () => {
      const start = bgDragStartRef.current;
      const moved = Boolean(start?.moved);
      wasDraggingBgRef.current = moved;
      bgDragStartRef.current = null;
      setIsDraggingBg(false);
      if (start && moved) {
        persistBgCalibration({ offsetX: start.latestX, offsetY: start.latestY });
      }
      if (moved) {
        window.setTimeout(() => {
          wasDraggingBgRef.current = false;
        }, 60);
      }
    };
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('blur', onWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('blur', onWindowMouseUp);
    };
  }, [isDraggingBg, selectedTerrainId]);

  useEffect(() => {
    if (draggingBgWarpIdx === null) return;
    const onWindowMouseMove = (e: MouseEvent) => {
      const start = bgWarpDragRef.current;
      const el = containerRef.current;
      if (!start || !el) return;
      const dx = e.clientX - start.clientX;
      const dy = e.clientY - start.clientY;
      if (Math.hypot(dx, dy) > 2) start.moved = true;
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      const nextDx = Math.max(-0.45, Math.min(0.45, Math.round((start.startDx + dx / w) * 10000) / 10000));
      const nextDy = Math.max(-0.45, Math.min(0.45, Math.round((start.startDy + dy / h) * 10000) / 10000));
      const candidateWarp = start.latestWarp.map((pt, i) =>
        i === start.idx ? { dx: nextDx, dy: nextDy } : pt
      );
      const isIdentity = candidateWarp.every((p) => Math.abs(p.dx) <= 1e-5 && Math.abs(p.dy) <= 1e-5);
      if (isIdentity || computeWarpMatrix3d(w, h, candidateWarp)) {
        start.latestWarp = candidateWarp;
        setBgWarp(candidateWarp);
      }
    };
    const onWindowMouseUp = () => {
      const start = bgWarpDragRef.current;
      const moved = Boolean(start?.moved);
      wasDraggingBgWarpRef.current = moved;
      bgWarpDragRef.current = null;
      setDraggingBgWarpIdx(null);
      if (start && moved) {
        persistBgCalibration({ warp: start.latestWarp });
      }
      if (moved) {
        window.setTimeout(() => {
          wasDraggingBgWarpRef.current = false;
        }, 60);
      }
    };
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('blur', onWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('blur', onWindowMouseUp);
    };
  }, [draggingBgWarpIdx, selectedTerrainId]);

  const resetToSelectMode = () => {
    setToolMode('select');
    setIsAddingTree(false);
    setPendingPlacementNotice(null);
    setNewTree({});
    setPhotoPreview(null);
    setIsMeasuring(false);
    setMeasureStart(null);
    setRepositioningMeasure(null);
    setSelectedMeasurementId(null);
    setIsMeasurementsMenuOpen(false);
    setIsAddingStructure(false);
    setRedrawingStructureId(null);
    setRedrawingPolygonStructureId(null);
    setStructureLineStart(null);
    setPolygonDraftPoints([]);
    setIsMovingTree(false);
    setIsCopyingTree(false);
    setIsBgDragMode(false);
    setIsBgWarpMode(false);
    setEditingArrowCote(null);
    setOverlapPickerMenu(null);
    setActiveSnapTarget(null);
    setActiveAlignGuides([]);
    setMousePos(null);
    setIsEditingBorderHedges(false);
    setIsAdvisorOpen(false);
    clearSimTrees();
  };

  const activeActionModeLabel = isMeasuring
    ? 'Règle'
    : repositioningMeasure
      ? 'Déplacement mesure'
      : toolMode === 'pan'
        ? 'Main'
        : toolMode === 'add' || isAddingTree
          ? 'Ajout arbre'
          : isAddingStructure || Boolean(redrawingStructureId) || Boolean(redrawingPolygonStructureId)
            ? newStructure.type === 'shade_tree'
              ? "Ajout arbre d'ombrage"
              : newStructure.type === 'vegetable_garden'
                ? 'Zone potagère'
                : newStructure.type === 'exclusion_zone'
                  ? "Zone d'exclusion"
                  : 'Tracé élément fixe'
            : isEditingBorderHedges
              ? 'Haies extérieures'
              : isAdvisorOpen
                ? 'Assistant plantation'
                : isSimModeActive
                  ? simTrees.length > 1
                    ? `Simulation (${simTrees.length} arbres)`
                    : 'Simulation ombrage'
                  : isMovingTree
                    ? 'Déplacement arbre'
                    : isCopyingTree
                      ? 'Copie arbre'
                      : isBgCalibrating && (isBgDragMode || isBgWarpMode)
                        ? 'Calage fond'
                        : editingArrowCote
                          ? 'Édition cote'
                          : null;

  const hasActiveActionMode = Boolean(activeActionModeLabel);

  const openPollinationPrint = (treeId?: string | null, species?: string | null) => {
    setPollinationPrintInitialTreeId(treeId ?? null);
    setPollinationPrintInitialSpecies(species ?? null);
    setShowPollinationPrintSheet(true);
  };

  const getTerrainDimensionsCm = () => {
    if (selectedTerrain?.attributes?.shape === 'polygon' && Array.isArray(selectedTerrain.attributes.points)) {
      const maxX = Math.max(...selectedTerrain.attributes.points.map((p: any) => p.x), 0);
      const maxY = Math.max(...selectedTerrain.attributes.points.map((p: any) => p.y), 0);
      return { widthCm: maxX || 1000, heightCm: maxY || 1000 };
    }
    return {
      widthCm: selectedTerrain?.attributes?.width || 1000,
      heightCm: selectedTerrain?.attributes?.height || 1000,
    };
  };

  const getStructureVisualMeta = (
    structure: any,
    isThin = false
  ): {
    style: React.CSSProperties;
    borderColor: string;
    borderStyle: 'solid' | 'dashed';
    borderRadius: string;
    kind: 'water' | 'hedge' | 'wood' | 'path' | 'vegetable_garden' | 'wall' | 'fence' | 'building' | 'greenhouse' | 'landmark';
    typeLabel: string;
  } => {
    const label = `${structure?.name || ''} ${structure?.type || ''}`.toLowerCase();
    const rawColor = structure?.color || '#78716c';
    const isDefaultNeutral = ['#78716c', '#44403c', '#57534e', 'transparent', ''].includes(
      String(rawColor).toLowerCase()
    );

    if (structure?.type === 'landmark') {
      return {
        style: {},
        borderColor: 'transparent',
        borderStyle: 'solid',
        borderRadius: '8px',
        kind: 'landmark',
        typeLabel: 'Repère visuel',
      };
    }

    if (structure?.type === 'shade_tree') {
      const shadeColor = isDefaultNeutral ? '#3f6212' : rawColor;
      return {
        kind: 'hedge',
        typeLabel: "Arbre d'ombrage",
        borderColor: shadeColor,
        borderStyle: 'dashed',
        borderRadius: '9999px',
        style: {
          background: `radial-gradient(circle at 34% 30%, rgba(255,255,255,0.28) 0%, ${shadeColor}42 35%, ${shadeColor}22 85%, ${shadeColor}12 100%)`,
        },
      };
    }

    if (structure?.type === 'exclusion_zone') {
      const exColor = isDefaultNeutral ? '#dc2626' : rawColor;
      const isCircular = Boolean(structure?.isCircular);
      return {
        kind: 'fence',
        typeLabel: isCircular ? "Zone d'exclusion (circulaire)" : "Zone d'exclusion",
        borderColor: exColor,
        borderStyle: 'dashed',
        borderRadius: isCircular ? '9999px' : '10px',
        style: {
          backgroundColor: `${exColor}18`,
          backgroundImage: `repeating-linear-gradient(-45deg, ${exColor}24 0px, ${exColor}24 6px, transparent 6px, transparent 14px)`,
        },
      };
    }

    // Serre / Tunnel translucide (plastique ou verre)
    const shadowProfile = resolveStructureShadowProfile(structure);
    if (
      structure?.type === 'greenhouse' ||
      (shadowProfile.isTranslucent &&
        structure?.type !== 'water' &&
        structure?.type !== 'path' &&
        structure?.type !== 'vegetable_garden' &&
        structure?.type !== 'hedge' &&
        !structure?.isBackground)
    ) {
      const ghBorder = isDefaultNeutral ? '#0284c7' : rawColor;
      const isHorizontalTunnel = (Number(structure?.width) || 200) >= (Number(structure?.height) || 200);
      const ridgeGrad = isHorizontalTunnel
        ? 'linear-gradient(180deg, rgba(186,230,253,0.42) 0%, rgba(255,255,255,0.68) 48%, rgba(255,255,255,0.68) 52%, rgba(186,230,253,0.42) 100%)'
        : 'linear-gradient(90deg, rgba(186,230,253,0.42) 0%, rgba(255,255,255,0.68) 48%, rgba(255,255,255,0.68) 52%, rgba(186,230,253,0.42) 100%)';
      const hoopGrad = isHorizontalTunnel
        ? 'repeating-linear-gradient(90deg, transparent 0px, transparent 16px, rgba(2,132,199,0.28) 16px, rgba(2,132,199,0.28) 18px)'
        : 'repeating-linear-gradient(0deg, transparent 0px, transparent 16px, rgba(2,132,199,0.28) 16px, rgba(2,132,199,0.28) 18px)';
      return {
        kind: 'greenhouse',
        typeLabel: shadowProfile.isTunnelArch ? 'Serre tunnel (translucide)' : 'Serre (translucide)',
        borderColor: ghBorder,
        borderStyle: 'solid',
        borderRadius: shadowProfile.isTunnelArch ? (isThin ? '8px' : '16px') : (isThin ? '4px' : '8px'),
        style: {
          backgroundColor: isDefaultNeutral ? 'rgba(224, 242, 254, 0.44)' : `${rawColor}2e`,
          backgroundImage: `${hoopGrad}, ${ridgeGrad}`,
          boxShadow: 'inset 0 1px 6px rgba(255, 255, 255, 0.72), 0 2px 6px rgba(2, 132, 199, 0.14)',
        },
      };
    }

    // Point d'eau (bassin, mare, puits, piscine, cuve...)
    if (
      structure?.type === 'water' ||
      /(eau|bassin|mare|étang|etang|piscine|puits|rivière|ruisseau|cuve|récupérateur|recuperateur)/.test(label)
    ) {
      const waterBorder = isDefaultNeutral ? '#0284c7' : rawColor;
      return {
        kind: 'water',
        typeLabel: "Point d'eau",
        borderColor: waterBorder,
        borderStyle: 'solid',
        borderRadius: isThin ? '6px' : '12px',
        style: {
          backgroundColor: isDefaultNeutral ? 'rgba(125, 211, 252, 0.56)' : `${rawColor}52`,
          backgroundImage:
            'radial-gradient(circle at 32% 28%, rgba(255,255,255,0.55) 0%, transparent 58%), repeating-linear-gradient(0deg, rgba(255,255,255,0.34) 0px, rgba(255,255,255,0.34) 1.5px, transparent 1.5px, transparent 8px)',
          boxShadow: 'inset 0 1px 6px rgba(14, 116, 144, 0.18), 0 2px 6px rgba(14, 116, 144, 0.12)',
        },
      };
    }

    // Zone potagère (planches cultivées en rangs)
    if (
      structure?.type === 'vegetable_garden' ||
      /(zone potag|potager|potagère|potagere)/.test(label)
    ) {
      const vgBorder = isDefaultNeutral ? '#a16207' : rawColor;
      return {
        kind: 'vegetable_garden',
        typeLabel: 'Zone potagère',
        borderColor: vgBorder,
        borderStyle: 'solid',
        borderRadius: isThin ? '4px' : '10px',
        style: {
          backgroundColor: isDefaultNeutral ? 'rgba(146, 102, 54, 0.28)' : `${rawColor}30`,
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(120, 74, 32, 0.28) 0px, rgba(120, 74, 32, 0.28) 5px, rgba(77, 124, 15, 0.22) 5px, rgba(77, 124, 15, 0.22) 9px, transparent 9px, transparent 15px)',
          boxShadow: 'inset 0 1px 4px rgba(120, 74, 32, 0.16), 0 2px 5px rgba(120, 53, 15, 0.10)',
        },
      };
    }

    // Haie / massif végétal
    if (
      structure?.type === 'hedge' ||
      /(haie|bosquet|massif|arbuste|buisson|brise-vent)/.test(label)
    ) {
      const hedgeBorder = isDefaultNeutral ? '#15803d' : rawColor;
      return {
        kind: 'hedge',
        typeLabel: 'Haie végétale',
        borderColor: hedgeBorder,
        borderStyle: 'dashed',
        borderRadius: isThin ? '999px' : '12px',
        style: {
          backgroundColor: isDefaultNeutral ? 'rgba(74, 222, 128, 0.36)' : `${rawColor}52`,
          backgroundImage:
            'radial-gradient(rgba(21, 128, 61, 0.28) 2px, transparent 2px), radial-gradient(rgba(255, 255, 255, 0.38) 1.5px, transparent 1.5px)',
          backgroundSize: '10px 10px, 10px 10px',
          backgroundPosition: '0 0, 5px 5px',
          boxShadow: 'inset 0 1px 4px rgba(21, 128, 61, 0.16), 0 2px 5px rgba(20, 83, 45, 0.10)',
        },
      };
    }

    // Terrasse bois / platelage
    if (/(bois|deck|platelage|lame|pergola)/.test(label)) {
      const woodBorder = isDefaultNeutral ? '#92400e' : rawColor;
      return {
        kind: 'wood',
        typeLabel: 'Terrasse / Bois',
        borderColor: woodBorder,
        borderStyle: 'solid',
        borderRadius: isThin ? '4px' : '8px',
        style: {
          backgroundColor: isDefaultNeutral ? 'rgba(217, 119, 6, 0.34)' : `${rawColor}56`,
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(120, 53, 15, 0.24) 0px, rgba(120, 53, 15, 0.24) 1px, transparent 1px, transparent 7px), repeating-linear-gradient(90deg, rgba(120, 53, 15, 0.1) 0px, rgba(120, 53, 15, 0.1) 1px, transparent 1px, transparent 28px)',
          boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.28), 0 2px 5px rgba(28,25,23,0.08)',
        },
      };
    }

    // Allée / Terrasse / Chemin pierre ou pavé
    if (
      structure?.type === 'path' ||
      /(allée|allee|chemin|terrasse|dalle|pavage|pavé|pave|pierre|cour|gravier|parking)/.test(label)
    ) {
      const pathBorder = isDefaultNeutral ? '#78716c' : rawColor;
      return {
        kind: 'path',
        typeLabel: 'Allée / Terrasse',
        borderColor: pathBorder,
        borderStyle: 'solid',
        borderRadius: isThin ? '4px' : '8px',
        style: {
          backgroundColor: isDefaultNeutral ? 'rgba(214, 211, 209, 0.64)' : `${rawColor}48`,
          backgroundImage:
            'linear-gradient(to right, rgba(87, 83, 78, 0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(87, 83, 78, 0.2) 1px, transparent 1px)',
          backgroundSize: '14px 10px',
          boxShadow: 'inset 0 1px 3px rgba(255,255,255,0.35), 0 1px 4px rgba(28,25,23,0.08)',
        },
      };
    }

    // Mur / Muret maçonné
    if (/(mur|muret|parpaing|brique|soutènement|soutenement)/.test(label)) {
      return {
        kind: 'wall',
        typeLabel: 'Mur / Muret',
        borderColor: rawColor,
        borderStyle: 'solid',
        borderRadius: isThin ? '3px' : '6px',
        style: {
          backgroundColor: `${rawColor}9c`,
          backgroundImage:
            'repeating-linear-gradient(90deg, rgba(255,255,255,0.28) 0px, rgba(255,255,255,0.28) 1.5px, transparent 1.5px, transparent 14px)',
          boxShadow: '0 2px 4px rgba(28,25,23,0.16)',
        },
      };
    }

    // Clôture / Grillage (piquets réguliers + fil)
    if (structure?.type === 'fence' || /(clôture|cloture|portail|grillage|piquet|palissade)/.test(label)) {
      return {
        kind: 'fence',
        typeLabel: 'Clôture / Grillage',
        borderColor: rawColor,
        borderStyle: 'solid',
        borderRadius: isThin ? '3px' : '6px',
        style: {
          backgroundColor: `${rawColor}55`,
          backgroundImage:
            'linear-gradient(to bottom, transparent calc(50% - 0.75px), rgba(255,255,255,0.65) 50%, transparent calc(50% + 0.75px)), repeating-linear-gradient(90deg, rgba(255,255,255,0.88) 0px, rgba(255,255,255,0.88) 3px, transparent 3px, transparent 15px)',
          boxShadow: '0 1px 3px rgba(28,25,23,0.14)',
        },
      };
    }

    // Maison / Bâtiment / Abri (hachures architecturales discrètes)
    return {
      kind: 'building',
      typeLabel: structure?.type === 'building' ? 'Bâtiment / Abri' : 'Élément fixe',
      borderColor: rawColor,
      borderStyle: 'solid',
      borderRadius: isThin ? '4px' : '8px',
      style: {
        backgroundColor: `${rawColor}78`,
        backgroundImage:
          'repeating-linear-gradient(45deg, rgba(255,255,255,0.2) 0px, rgba(255,255,255,0.2) 2px, transparent 2px, transparent 8px)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.32), 0 3px 8px rgba(28,25,23,0.14)',
      },
    };
  };

  const getStructureTextureStyle = (structure: any): React.CSSProperties =>
    getStructureVisualMeta(structure, false).style;

  const zoomToFit = () => {
    if (!selectedTerrain) return;
    const container = planScrollRef.current || containerRef.current?.parentElement;
    if (!container) return;
    
    const containerRect = container.getBoundingClientRect();
    const { widthCm: terrainWidth, heightCm: terrainHeight } = getTerrainDimensionsCm();
    
    const availableWidth = Math.max(200, containerRect.width - 72 - planOuterPadPx * 2);
    const availableHeight = Math.max(200, containerRect.height - 64 - planOuterPadPx * 2);
    
    const zoomX = availableWidth / terrainWidth;
    const zoomY = availableHeight / terrainHeight;
    
    const optimalZoom = Math.min(zoomX, zoomY);
    setZoom(Math.max(0.05, Math.min(5, optimalZoom)));
  };

  const centerOnOrchardContent = () => {
    const parent = planScrollRef.current || containerRef.current?.parentElement;
    if (!parent) return;
    const pts: Array<{ x: number; y: number }> = [];
    placedTrees.forEach((t: any) => {
      if (t.positionX !== undefined && t.positionY !== undefined) {
        pts.push({ x: t.positionX, y: t.positionY });
      }
    });
    structuresInCurrentTerrain.forEach((s: any) => {
      (s.positions || []).forEach((p: any) => {
        if (p?.x !== undefined && p?.y !== undefined) pts.push({ x: p.x, y: p.y });
      });
    });
    if (pts.length === 0) {
      zoomToFit();
      return;
    }
    const minX = Math.min(...pts.map(p => p.x));
    const maxX = Math.max(...pts.map(p => p.x));
    const minY = Math.min(...pts.map(p => p.y));
    const maxY = Math.max(...pts.map(p => p.y));
    const contentW = Math.max(400, maxX - minX + 600);
    const contentH = Math.max(400, maxY - minY + 600);
    const rect = parent.getBoundingClientRect();
    const fitZoom = Math.max(0.08, Math.min(2, Math.min((rect.width - 64) / contentW, (rect.height - 60) / contentH)));
    setZoom(fitZoom);
    requestAnimationFrame(() => {
      const centerX = ((minX + maxX) / 2) * fitZoom + 24;
      const centerY = ((minY + maxY) / 2) * fitZoom + 20;
      parent.scrollTo({
        left: Math.max(0, centerX - parent.clientWidth / 2),
        top: Math.max(0, centerY - parent.clientHeight / 2),
        behavior: 'smooth'
      });
    });
  };

  const hasAutoCenteredRef = useRef<string>('');
  useEffect(() => {
    if (viewMode !== 'plan' || !selectedTerrainId || !containerRef.current) return;
    if (hasAutoCenteredRef.current === selectedTerrainId) return;
    if (placedTrees.length > 0 || structuresInCurrentTerrain.length > 0) {
      hasAutoCenteredRef.current = selectedTerrainId;
      const savedZoom = localStorage.getItem('orchard_zoom');
      // On first visit or if large terrain is zoomed in so trees are far off-screen, auto-center on trees
      if (!savedZoom || parseFloat(savedZoom) >= 1.5) {
        centerOnOrchardContent();
      }
    }
  }, [viewMode, selectedTerrainId, placedTrees.length, structuresInCurrentTerrain.length]);

  const getActivePlacementMetrics = () => {
    if (draggingTreeId) {
      const tree = trees?.find(t => t.id === draggingTreeId);
      const r = getTreeRadiusCm(tree, encyclopedia, config, placedTrees);
      return { kind: 'tree' as const, excludeId: draggingTreeId, radiusX: r, radiusY: r };
    }
    if (draggingStructureId) {
      const structure = structures?.find(s => s.id === draggingStructureId);
      const isCircle = structure?.type === 'shade_tree' || Boolean(structure?.isCircular);
      const { halfW, halfH } =
        structure?.type === 'landmark'
          ? { halfW: 0, halfH: 0 }
          : getRotatedHalfExtents(
              Number(structure?.width) || 200,
              isCircle ? Number(structure?.width) || 200 : Number(structure?.height) || 200,
              isCircle ? 0 : Number(structure?.rotation) || 0
            );
      return {
        kind: 'structure' as const,
        excludeId: draggingStructureId,
        radiusX: halfW,
        radiusY: halfH,
      };
    }
    if (isAddingStructure) {
      const isCircle =
        newStructure.type === 'shade_tree' ||
        (newStructure.type === 'exclusion_zone' &&
          (structurePlacementMode === 'circle' || Boolean(newStructure.isCircular)));
      const { halfW, halfH } =
        newStructure.type === 'landmark'
          ? { halfW: 0, halfH: 0 }
          : getRotatedHalfExtents(
              Number(newStructure.width) || 200,
              isCircle ? Number(newStructure.width) || 200 : Number(newStructure.height) || 200,
              isCircle ? 0 : Number(newStructure.rotation) || 0
            );
      return {
        kind: 'structure' as const,
        excludeId: undefined,
        radiusX: halfW,
        radiusY: halfH,
      };
    }
    const treeRef = (isMovingTree || isCopyingTree) && selectedTreeId
      ? trees?.find(t => t.id === selectedTreeId)
      : newTree;
    const r = getTreeRadiusCm(treeRef, encyclopedia, config, placedTrees);
    return {
      kind: 'tree' as const,
      excludeId: isMovingTree ? selectedTreeId || undefined : undefined,
      radiusX: r,
      radiusY: r,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Auto-scroll logic
    if (draggingTreeId || draggingStructureId || draggingSimTreeId || isAddingStructure || redrawingStructureId || redrawingPolygonStructureId || isAddingTree || isMovingTree || isCopyingTree) {
      const scrollThreshold = 50;
      const scrollSpeed = 10;
      const parent = planScrollRef.current || containerRef.current.parentElement;
      if (parent) {
        const parentRect = parent.getBoundingClientRect();
        if (e.clientX < parentRect.left + scrollThreshold) parent.scrollLeft -= scrollSpeed;
        if (e.clientX > parentRect.right - scrollThreshold) parent.scrollLeft += scrollSpeed;
        if (e.clientY < parentRect.top + scrollThreshold) parent.scrollTop -= scrollSpeed;
        if (e.clientY > parentRect.bottom - scrollThreshold) parent.scrollTop += scrollSpeed;
      }
    }

    if (draggingSimTreeId && simTreeDragOffsetRef.current) {
      const rawCmX = (mouseX - simTreeDragOffsetRef.current.x) / zoom;
      const rawCmY = (mouseY - simTreeDragOffsetRef.current.y) / zoom;
      const cmX = snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX);
      const cmY = snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY);
      const targetId = draggingSimTreeId;
      setSimTrees((prev) =>
        prev.map((item) => (item.id === targetId ? { ...item, x: cmX, y: cmY } : item))
      );
      setIsActuallyDragging(true);
      return;
    }

    if (draggingTreeId && dragStartMousePos) {
      const dist = Math.sqrt(Math.pow(mouseX - dragStartMousePos.x, 2) + Math.pow(mouseY - dragStartMousePos.y, 2));
      if (!isActuallyDragging && dist > 5) {
        setIsActuallyDragging(true);
      }
      
      if (isActuallyDragging || dist > 5) {
        const rawCmX = (mouseX - dragOffset.x) / zoom;
        const rawCmY = (mouseY - dragOffset.y) / zoom;
        const aligned = computeAlignmentAndSnap(
          rawCmX,
          rawCmY,
          snapStep,
          snapToGrid,
          alignGuidesEnabled,
          zoom,
          placedTrees,
          structuresInCurrentTerrain,
          draggingTreeId
        );
        setActiveSnapTarget(null);
        setActiveAlignGuides(aligned.guides);
        setMousePos({
          x: aligned.x * zoom,
          y: aligned.y * zoom
        });
      }
      return;
    }

    if (draggingLinearJoint) {
      const rawCmX = mouseX / zoom;
      const rawCmY = mouseY / zoom;
      const attachedSet = new Set(draggingLinearJoint.attachedStructureIds);
      const filteredSnapPoints = e.altKey
        ? []
        : snapPoints.filter((pt) => {
            const baseId = pt.id.split('-end-')[0].split('-corner-')[0].split('-center')[0].split('-poly-')[0];
            return !attachedSet.has(baseId) && !attachedSet.has(pt.id);
          });
      const snapTarget = findNearestSnapPoint(
        rawCmX,
        rawCmY,
        filteredSnapPoints,
        Math.max(20, 26 / Math.max(0.1, zoom)),
        undefined,
        { preferEndpoints: true }
      );
      let nextPt: { x: number; y: number };
      if (snapTarget) {
        nextPt = { x: snapTarget.x, y: snapTarget.y };
        setActiveSnapTarget(snapTarget);
        setActiveAlignGuides([]);
      } else {
        const aligned = computeAlignmentAndSnap(
          rawCmX,
          rawCmY,
          snapStep,
          snapToGrid,
          !e.altKey,
          zoom,
          placedTrees,
          structuresInCurrentTerrain.filter((s) => !attachedSet.has(s.id))
        );
        nextPt = { x: aligned.x, y: aligned.y };
        setActiveSnapTarget(null);
        setActiveAlignGuides(aligned.guides);
      }

      const updates = e.altKey
        ? computeConnectedNeighborUpdatesForJointMove(
            structuresInCurrentTerrain.filter((s) => s.id === draggingLinearJoint.sourceStructureId),
            draggingLinearJoint.oldJoint,
            nextPt,
            24
          )
        : computeConnectedNeighborUpdatesForJointMove(
            structuresInCurrentTerrain,
            draggingLinearJoint.oldJoint,
            nextPt,
            22
          );
      setLiveLinearNeighborUpdates(updates);
      setDraggingLinearJoint((prev) => (prev ? { ...prev, currentJoint: nextPt } : null));
      setMousePos({ x: nextPt.x * zoom, y: nextPt.y * zoom });
      return;
    }

    if (draggingStructureId && dragStartMousePos) {
      const dist = Math.sqrt(Math.pow(mouseX - dragStartMousePos.x, 2) + Math.pow(mouseY - dragStartMousePos.y, 2));
      if (!isActuallyDragging && dist > 5) {
        setIsActuallyDragging(true);
      }
      
      if (isActuallyDragging || dist > 5) {
        const rawCmX = (mouseX - dragOffset.x) / zoom;
        const rawCmY = (mouseY - dragOffset.y) / zoom;
        const draggedStruct = structuresInCurrentTerrain.find((s) => s.id === draggingStructureId);
        const aligned = computeAlignmentAndSnap(
          rawCmX,
          rawCmY,
          snapStep,
          snapToGrid,
          !e.altKey,
          zoom,
          placedTrees,
          structuresInCurrentTerrain,
          draggingStructureId
        );
        setActiveSnapTarget(null);
        setActiveAlignGuides(aligned.guides);
        setMousePos({
          x: aligned.x * zoom,
          y: aligned.y * zoom
        });

        if (draggedStruct && !e.altKey && isLinearStructure(draggedStruct)) {
          const oldEp = getLinearStructureEndpoints(draggedStruct);
          const origPos = draggedStruct.positions?.[0];
          if (oldEp && origPos) {
            const dx = aligned.x - Number(origPos.x);
            const dy = aligned.y - Number(origPos.y);
            const newStart = { x: oldEp.start.x + dx, y: oldEp.start.y + dy };
            const newEnd = { x: oldEp.end.x + dx, y: oldEp.end.y + dy };
            const updates = computeConnectedNeighborUpdatesForSegmentMove(
              structuresInCurrentTerrain,
              draggedStruct.id,
              oldEp.start,
              oldEp.end,
              newStart,
              newEnd,
              22
            );
            setLiveLinearNeighborUpdates(updates);
          } else {
            setLiveLinearNeighborUpdates([]);
          }
        } else {
          setLiveLinearNeighborUpdates([]);
        }
      }
      return;
    }

    if (draggingMeasureEndpoint) {
      const rawCmX = mouseX / zoom;
      const rawCmY = mouseY / zoom;
      const snapTarget = e.altKey
        ? null
        : findNearestSnapPoint(
            rawCmX,
            rawCmY,
            snapPoints,
            Math.max(18, 24 / Math.max(0.1, zoom))
          );
      setActiveSnapTarget(snapTarget);
      setActiveAlignGuides([]);
      const nextPt = snapTarget
        ? { x: snapTarget.x, y: snapTarget.y, label: snapTarget.label }
        : {
            x: snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX),
            y: snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY),
          };
      setMousePos({ x: nextPt.x * zoom, y: nextPt.y * zoom });
      setSavedMeasurements((prev) =>
        prev.map((m) =>
          m.id === draggingMeasureEndpoint.id
            ? { ...m, [draggingMeasureEndpoint.end]: nextPt }
            : m
        )
      );
      return;
    }

    if (isMeasuring || repositioningMeasure) {
      const rawCmX = mouseX / zoom;
      const rawCmY = mouseY / zoom;
      const snapTarget = e.altKey
        ? null
        : findNearestSnapPoint(
            rawCmX,
            rawCmY,
            snapPoints,
            Math.max(18, 24 / Math.max(0.1, zoom))
          );
      setActiveSnapTarget(snapTarget);
      setActiveAlignGuides([]);
      if (snapTarget) {
        setMousePos({ x: snapTarget.x * zoom, y: snapTarget.y * zoom });
      } else {
        const cmX = snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX);
        const cmY = snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY);
        setMousePos({ x: cmX * zoom, y: cmY * zoom });
      }
      return;
    }

    if (toolMode === 'add' || isAddingTree || isAddingStructure || redrawingStructureId || redrawingPolygonStructureId || isMovingTree || isCopyingTree) {
      const rawCmX = mouseX / zoom;
      const rawCmY = mouseY / zoom;
      const isPolygonDraw =
        Boolean(redrawingPolygonStructureId) ||
        (isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'polygon');
      const isTwoPointDraw =
        Boolean(redrawingStructureId) ||
        (isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints');

      if (isPolygonDraw) {
        const firstPt = polygonDraftPoints[0];
        if (
          polygonDraftPoints.length >= 3 &&
          firstPt &&
          Math.hypot(rawCmX - firstPt.x, rawCmY - firstPt.y) <= Math.max(18, 24 / Math.max(0.1, zoom))
        ) {
          setActiveSnapTarget({
            id: 'polygon-close-first',
            x: firstPt.x,
            y: firstPt.y,
            kind: 'structure',
            label: 'Fermer le polygone (1er sommet)',
          });
          setActiveAlignGuides([]);
          setMousePos({ x: firstPt.x * zoom, y: firstPt.y * zoom });
        } else {
          const nextV = computeNextPolygonVertex(
            rawCmX,
            rawCmY,
            e.altKey,
            e.shiftKey,
            polygonDraftPoints[polygonDraftPoints.length - 1],
            redrawingPolygonStructureId || undefined
          );
          setActiveSnapTarget(nextV.snapTarget);
          setActiveAlignGuides([]);
          setMousePos({ x: nextV.x * zoom, y: nextV.y * zoom });
        }
      } else if (isTwoPointDraw) {
        const snapTarget = findNearestSnapPoint(
          rawCmX,
          rawCmY,
          snapPoints,
          Math.max(20, 26 / Math.max(0.1, zoom)),
          redrawingStructureId || undefined,
          { preferEndpoints: true }
        );
        setActiveSnapTarget(snapTarget);
        setActiveAlignGuides([]);
        if (snapTarget) {
          setMousePos({ x: snapTarget.x * zoom, y: snapTarget.y * zoom });
        } else {
          const cmX = snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX);
          const cmY = snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY);
          setMousePos({ x: cmX * zoom, y: cmY * zoom });
        }
      } else if (isAddingStructure) {
        setActiveSnapTarget(null);
        const cmX = snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX);
        const cmY = snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY);
        setActiveAlignGuides([]);
        setMousePos({ x: cmX * zoom, y: cmY * zoom });
      } else {
        setActiveSnapTarget(null);
        const aligned = computeAlignmentAndSnap(
          rawCmX,
          rawCmY,
          snapStep,
          snapToGrid,
          alignGuidesEnabled,
          zoom,
          placedTrees,
          structuresInCurrentTerrain,
          isMovingTree ? selectedTreeId || undefined : undefined
        );
        setActiveAlignGuides(aligned.guides);
        setMousePos({ x: aligned.x * zoom, y: aligned.y * zoom });
      }
    } else {
      setMousePos(null);
      setActiveSnapTarget(null);
      setActiveAlignGuides([]);
    }
  };

  const handleMouseUp = async (e: React.MouseEvent) => {
    wasDraggingRef.current = isActuallyDragging;
    if (draggingSimTreeId) {
      setDraggingSimTreeId(null);
      simTreeDragOffsetRef.current = null;
      setIsActuallyDragging(false);
      window.setTimeout(() => {
        wasDraggingRef.current = false;
      }, 40);
      return;
    }
    if (draggingTreeId && containerRef.current) {
      if (isActuallyDragging) {
        const rect = containerRef.current.getBoundingClientRect();
        const rawCmX = (e.clientX - rect.left - dragOffset.x) / zoom;
        const rawCmY = (e.clientY - rect.top - dragOffset.y) / zoom;
        const aligned = computeAlignmentAndSnap(
          rawCmX,
          rawCmY,
          snapStep,
          snapToGrid,
          alignGuidesEnabled,
          zoom,
          placedTrees,
          structuresInCurrentTerrain,
          draggingTreeId
        );

        await fb.update("trees", draggingTreeId, {
          positionX: aligned.x,
          positionY: aligned.y,
          sureCotes: []
        });
      }
      setDraggingTreeId(null);
      setIsActuallyDragging(false);
      setDragStartMousePos(null);
      setMousePos(null);
      setActiveAlignGuides([]);
      return;
    }

    if (draggingLinearJoint) {
      const updatesToPersist = [...liveLinearNeighborUpdates];
      setDraggingLinearJoint(null);
      setLiveLinearNeighborUpdates([]);
      setActiveSnapTarget(null);
      setActiveAlignGuides([]);
      setMousePos(null);
      if (updatesToPersist.length > 0) {
        await Promise.all(
          updatesToPersist.map((u) =>
            fb.update('structures', u.id, {
              positions: [{ x: u.cx, y: u.cy }],
              width: u.width,
              height: u.height,
              rotation: u.rotation,
            })
          )
        );
      }
      return;
    }

    if (draggingStructureId && containerRef.current) {
      if (isActuallyDragging) {
        const rect = containerRef.current.getBoundingClientRect();
        const rawCmX = (e.clientX - rect.left - dragOffset.x) / zoom;
        const rawCmY = (e.clientY - rect.top - dragOffset.y) / zoom;
        const aligned = computeAlignmentAndSnap(
          rawCmX,
          rawCmY,
          snapStep,
          snapToGrid,
          !e.altKey,
          zoom,
          placedTrees,
          structuresInCurrentTerrain,
          draggingStructureId
        );
        const cmX = aligned.x;
        const cmY = aligned.y;
        const draggedStruct = structuresInCurrentTerrain.find((s) => s.id === draggingStructureId);
        let neighborUpdates: LinearJointNeighborUpdate[] = [];

        if (draggedStruct && !e.altKey && isLinearStructure(draggedStruct)) {
          const oldEp = getLinearStructureEndpoints(draggedStruct);
          const origPos = draggedStruct.positions?.[0];
          if (oldEp && origPos) {
            const dx = cmX - Number(origPos.x);
            const dy = cmY - Number(origPos.y);
            neighborUpdates = computeConnectedNeighborUpdatesForSegmentMove(
              structuresInCurrentTerrain,
              draggedStruct.id,
              oldEp.start,
              oldEp.end,
              { x: oldEp.start.x + dx, y: oldEp.start.y + dy },
              { x: oldEp.end.x + dx, y: oldEp.end.y + dy },
              22
            );
          }
        }

        await Promise.all([
          fb.update("structures", draggingStructureId, {
            positions: [{ x: cmX, y: cmY }]
          }),
          ...neighborUpdates.map((u) =>
            fb.update("structures", u.id, {
              positions: [{ x: u.cx, y: u.cy }],
              width: u.width,
              height: u.height,
              rotation: u.rotation,
            })
          ),
        ]);
      }
      setDraggingStructureId(null);
      setLiveLinearNeighborUpdates([]);
      setIsActuallyDragging(false);
      setDragStartMousePos(null);
      setMousePos(null);
      setActiveAlignGuides([]);
      return;
    }
    
    if (draggingMeasureEndpoint) {
      persistMeasurements(savedMeasurements);
      setDraggingMeasureEndpoint(null);
      setActiveSnapTarget(null);
      setMousePos(null);
      return;
    }

    setIsActuallyDragging(false);
    setDragStartMousePos(null);
  };

  const handleMouseLeave = () => {
    if (draggingMeasureEndpoint) {
      persistMeasurements(savedMeasurements);
      setDraggingMeasureEndpoint(null);
    }
    setMousePos(null);
    setHoveredPlanItem(null);
    setActiveSnapTarget(null);
    setActiveAlignGuides([]);
    setDraggingStructureId(null);
    setDraggingLinearJoint(null);
    setLiveLinearNeighborUpdates([]);
    setDraggingTreeId(null);
    setDraggingSimTreeId(null);
    simTreeDragOffsetRef.current = null;
    setIsActuallyDragging(false);
    setDragStartMousePos(null);
  };

  const handleTreeMouseDown = (e: React.MouseEvent, treeId: string) => {
    if (e.button === 1 || isHandActive || (isBgCalibrating && isBgDragMode) || draggingBgWarpIdx !== null) return;
    e.stopPropagation();
    if (e.button !== 0 || isMeasuring || isMovingTree || isCopyingTree || isAddingStructure || Boolean(redrawingStructureId) || Boolean(redrawingPolygonStructureId)) return;
    
    // Only start dragging if plan is not locked and tree is not locked
    const tree = trees?.find(t => t.id === treeId);
    if (!isPlanLocked && !tree?.isLocked && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      
      const elementCenterX = tree.positionX * zoom;
      const elementCenterY = tree.positionY * zoom;
      
      setDragOffset({
        x: mouseX - elementCenterX,
        y: mouseY - elementCenterY
      });
      setDragStartMousePos({ x: mouseX, y: mouseY });
      setDraggingTreeId(treeId);
      setIsActuallyDragging(false);
    }
  };

  const handleTreeClick = (e: React.MouseEvent, treeId: string) => {
    if (repositioningMeasure || e.altKey) {
      return;
    }
    e.stopPropagation();
    setOverlapPickerMenu(null);
    setIsMeasurementsMenuOpen(false);
    if (
      wasPanningRef.current ||
      isHandActive ||
      wasDraggingBgRef.current ||
      wasDraggingBgWarpRef.current ||
      (isBgCalibrating && isBgDragMode)
    )
      return;
    if (isMeasuring) {
      const tree = placedTrees.find(t => t.id === treeId);
      if (tree && tree.positionX !== undefined && tree.positionY !== undefined) {
        const label = tree.variety ? `${tree.species} (${tree.variety})` : tree.species;
        commitMeasurePoint({ x: tree.positionX, y: tree.positionY, label });
      }
      return;
    }
    if (wasDraggingRef.current) return;
    setSurveyTarget(null);
    setSelectedTreeId(treeId);
    setIsAddingTree(false);
    setIsEditingTree(false);
  };

  const handleStructureClick = (e: React.MouseEvent, structureId: string) => {
    if (isAddingStructure || Boolean(redrawingStructureId) || Boolean(redrawingPolygonStructureId) || repositioningMeasure || e.altKey) {
      return;
    }
    e.stopPropagation();
    setOverlapPickerMenu(null);
    setIsMeasurementsMenuOpen(false);
    if (
      wasPanningRef.current ||
      isHandActive ||
      wasDraggingBgRef.current ||
      wasDraggingBgWarpRef.current ||
      (isBgCalibrating && isBgDragMode)
    )
      return;
    if (isMeasuring) {
      if (activeSnapTarget) {
        commitMeasurePoint({ x: activeSnapTarget.x, y: activeSnapTarget.y, label: activeSnapTarget.label });
      } else {
        const structure = allStructuresInCurrentTerrain.find(s => s.id === structureId);
        const p = structure?.positions?.[0];
        if (p) {
          commitMeasurePoint({ x: p.x, y: p.y, label: structure.name });
        }
      }
      return;
    }
    if (wasDraggingRef.current) return;
    setEditingStructureId(structureId);
  };

  const handleUpdateStructure = async (updatedData: any) => {
    if (!editingStructureId) return;
    await fb.update("structures", editingStructureId, updatedData);
  };

  const handleRemoveStructure = (e: React.MouseEvent, structureId: string) => {
    e.stopPropagation();
    const structure = structures?.find(s => s.id === structureId);
    if (!structure) return;

    setConfirmState({
      isOpen: true,
      title: 'Supprimer l\'élément',
      message: `Voulez-vous retirer l'élément "${structure.name}" ?`,
      isDanger: true,
      onConfirm: async () => {
        await fb.delete("structures", structureId);
        setEditingStructureId(null);
      }
    });
  };

  const handlePlacePlannedTree = (tree: Tree) => {
    setSelectedTreeId(tree.id);
    const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim());
    setNewTree({
      ...tree,
      color: encEntry?.color || '#10b981',
      icon: encEntry?.icon || 'Trees'
    });
    setIsMovingTree(true);
  };

  const handleSaveTree = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingTreeRef.current) return;
    if (!selectedTerrainId || !newTree.species || newTree.positionX === undefined) return;

    isSavingTreeRef.current = true;
    setIsSavingTree(true);

    try {
      const trimmedSpecies = newTree.species.trim();
      const encEntry = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === trimmedSpecies.toLowerCase());
      const configVeg = config?.find((c: any) => c.type === 'vegetable' && (c.value || '').toLowerCase().trim() === trimmedSpecies.toLowerCase());
      const canonicalSpecies = encEntry?.name || configVeg?.value || trimmedSpecies;

      let canonicalVariety = '';
      let matchedVarietyObj: any = null;
      if (newTree.variety && newTree.variety.trim()) {
        const varietyTrimmed = newTree.variety.trim();
        const catalogVarObjs = getCatalogVarietyObjectsForSpecies(canonicalSpecies);
        matchedVarietyObj = catalogVarObjs.find((v: any) => (v.value || '').toLowerCase().trim() === varietyTrimmed.toLowerCase()) || null;
        canonicalVariety = matchedVarietyObj?.value || varietyTrimmed;
      }

      const resolvedSpacing =
        parsePositiveSpacingCm(newTree.spacing) ??
        resolveVarietySpacingCm({
          speciesSpacing: encEntry?.spacing ?? configVeg?.attributes?.spacing,
          variety: matchedVarietyObj,
          rootstock: newTree.rootstock,
          config,
        });
      const cleanRootstock = (newTree.rootstock || '').trim();
      const customHeightCm = parsePositiveSpacingCm(newTree.heightCm);

      const newId = uuidv4();
      const tree: Tree = {
        id: newId,
        terrainId: selectedTerrainId,
        species: canonicalSpecies,
        variety: canonicalVariety,
        encyclopediaId: encEntry?.id || newTree.encyclopediaId || '',
        varietyId: matchedVarietyObj?.id || newTree.varietyId || '',
        datePlanted: newTree.datePlanted || new Date().toISOString().split('T')[0],
        comments: newTree.comments || '',
        photo: newTree.photo,
        positionX: newTree.positionX,
        positionY: newTree.positionY,
        spacing: resolvedSpacing,
        ...(customHeightCm ? { heightCm: customHeightCm } : {}),
        ...(cleanRootstock ? { rootstock: cleanRootstock } : {}),
        isDeleted: false,
        notes: []
      };

      // Reset placement state immediately so clicking elsewhere on the plan cannot duplicate this variety during background Firestore sync
      setIsAddingTree(false);
      setToolMode('select');
      setPendingPlacementNotice(null);
      setNewTree({});
      setPhotoPreview(null);
      setSelectedTreeId(newId);

      await fb.add("trees", tree);
    } finally {
      isSavingTreeRef.current = false;
      setIsSavingTree(false);
    }
  };

  const handleUpdateTree = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = editingTreeId || selectedTreeId;
    if (!id || !editTreeData.species) return;

    const trimmedSpecies = editTreeData.species.trim();
    const encEntry = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === trimmedSpecies.toLowerCase());
    const configVeg = config?.find((c: any) => c.type === 'vegetable' && (c.value || '').toLowerCase().trim() === trimmedSpecies.toLowerCase());
    const canonicalSpecies = encEntry?.name || configVeg?.value || trimmedSpecies;

    let canonicalVariety = '';
    let matchedVarietyObj: any = null;
    if (editTreeData.variety && editTreeData.variety.trim()) {
      const varietyTrimmed = editTreeData.variety.trim();
      const catalogVarObjs = getCatalogVarietyObjectsForSpecies(canonicalSpecies);
      matchedVarietyObj = catalogVarObjs.find((v: any) => (v.value || '').toLowerCase().trim() === varietyTrimmed.toLowerCase()) || null;
      canonicalVariety = matchedVarietyObj?.value || varietyTrimmed;
    }

    const cleanRootstock = (editTreeData.rootstock || '').trim();
    const resolvedCatalogBeforeEdit = resolveVarietySpacingCm({
      speciesSpacing: encEntry?.spacing ?? configVeg?.attributes?.spacing,
      variety: matchedVarietyObj,
      rootstock: cleanRootstock,
      config,
    });
    const nextSpacing = parsePositiveSpacingCm(editTreeData.spacing) ?? resolvedCatalogBeforeEdit;
    const customHeightCm = parsePositiveSpacingCm(editTreeData.heightCm);

    await fb.update("trees", id, {
      species: canonicalSpecies,
      variety: canonicalVariety,
      encyclopediaId: encEntry?.id || '',
      varietyId: matchedVarietyObj?.id || '',
      datePlanted: editTreeData.datePlanted,
      comments: editTreeData.comments,
      photo: editTreeData.photo,
      spacing: nextSpacing,
      heightCm: customHeightCm ?? undefined,
      rootstock: cleanRootstock,
      isLocked: editTreeData.isLocked,
      ...(typeof editTreeData.positionX === 'number' && Number.isFinite(editTreeData.positionX)
        ? { positionX: Math.round(editTreeData.positionX) }
        : {}),
      ...(typeof editTreeData.positionY === 'number' && Number.isFinite(editTreeData.positionY)
        ? { positionY: Math.round(editTreeData.positionY) }
        : {}),
    });

    if (nextSpacing !== resolvedCatalogBeforeEdit) {
      await saveTreeCatalogSpacing(
        {
          id,
          species: canonicalSpecies,
          variety: canonicalVariety,
          encyclopediaId: encEntry?.id || '',
          varietyId: matchedVarietyObj?.id || '',
          rootstock: cleanRootstock,
        },
        nextSpacing,
        true
      );
    }

    setEditingTreeId(null);
    setIsEditingTree(false);
    setEditTreeData(null);
    setShowSpeciesCustomization(false);
  };

  const handleRemoveTreeFromPlan = async (tree: any) => {
    if (!tree?.id) return;
    const linkInfo = getTreeCatalogLinkInfo(tree);
    const label = tree.variety ? `${tree.species} (${tree.variety})` : tree.species || 'cet arbre';
    setConfirmState({
      isOpen: true,
      title: 'Retirer du plan',
      message:
        linkInfo.status === 'catalog'
          ? `Voulez-vous retirer « ${label} » du plan ? La variété reste conservée dans le Catalogue et redeviendra disponible à replacer.`
          : `Voulez-vous retirer « ${label} » du plan ?`,
      isDanger: false,
      onConfirm: async () => {
        await fb.delete("trees", tree.id);
        setSelectedTreeId(null);
        setIsEditingTree(false);
        setIsMovingTree(false);
        setIsCopyingTree(false);
      }
    });
  };

  const handleNotePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedBase64 = await compressImage(file, 800, 800, 0.7);
        setNewNotePhotos(prev => [...prev, compressedBase64]);
      } catch (error) {
        console.error("Failed to compress image:", error);
      }
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTreeId || (!newNoteText.trim() && newNotePhotos.length === 0)) return;

    const tree = treesInCurrentTerrain.find(t => t.id === selectedTreeId);
    if (!tree) return;

    const newNote: Note = {
      id: uuidv4(),
      date: new Date().toISOString(),
      text: newNoteText,
      photos: newNotePhotos,
    };

    await fb.update("trees", selectedTreeId, {
      notes: [...(tree.notes || []), newNote]
    });

    setNewNoteText('');
    setNewNotePhotos([]);
    setShowNoteForm(false);
  };

  const handleSaveTreeNoteUpdates = async (noteId: string, nextUpdates: NoteUpdate[]) => {
    if (!selectedTreeId || !selectedTreeDetails || !selectedTreeDetails.notes) return;
    const updatedNotes = selectedTreeDetails.notes.map((n: Note) =>
      n.id === noteId ? { ...n, updates: nextUpdates } : n
    );
    await fb.update("trees", selectedTreeId, { notes: updatedNotes });
  };

  const handleSetTreeNoteSuccess = async (noteId: string, nextStatus: 'none' | 'success' | 'failure') => {
    if (!selectedTreeId || !selectedTreeDetails || !selectedTreeDetails.notes) return;
    const updatedNotes = selectedTreeDetails.notes.map((n: Note) =>
      n.id === noteId ? { ...n, successStatus: nextStatus } : n
    );
    await fb.update("trees", selectedTreeId, { notes: updatedNotes });
  };

  const speciesLegend = Array.from(new Set(treesInCurrentTerrain.map(t => t.species))).sort();

  const selectedTreeDetails = useMemo(
    () => (trees || []).find((t: any) => t.id === selectedTreeId),
    [trees, selectedTreeId]
  );

  const selectedTreeShadowFocusAnalysis = useMemo(() => {
    if (
      !selectedTreeDetails ||
      selectedTreeDetails.positionX === undefined ||
      selectedTreeDetails.positionY === undefined
    ) {
      return null;
    }
    return analyzeSelectedTreeShadowFocus({
      targetTree: selectedTreeDetails,
      placedTrees,
      shadowScene,
      northAngleDeg: northAngle,
      encyclopedia,
      config,
    });
  }, [selectedTreeDetails, placedTrees, shadowScene, northAngle, encyclopedia, config]);

  const isTreeShadowFocusActive = Boolean(
    selectedTreeDetails &&
      selectedTreeDetails.positionX !== undefined &&
      selectedTreeShadowFocusAnalysis &&
      selectedTreeShadowFocus !== 'none'
  );

  const activeVisualShadowShapes = useMemo(() => {
    if (isSimModeActive && simTreesImpact) {
      return showShadowsLayer
        ? [...visualShadowShapes, ...simTreesImpact.castShapes]
        : simTreesImpact.castShapes;
    }
    if (isTreeShadowFocusActive && selectedTreeShadowFocusAnalysis) {
      if (selectedTreeShadowFocus === 'cast') return selectedTreeShadowFocusAnalysis.castShapes;
      if (selectedTreeShadowFocus === 'received') return selectedTreeShadowFocusAnalysis.receivedShapes;
      return [
        ...selectedTreeShadowFocusAnalysis.receivedShapes,
        ...selectedTreeShadowFocusAnalysis.castShapes,
      ];
    }
    return visualShadowShapes;
  }, [isSimModeActive, simTreesImpact, showShadowsLayer, isTreeShadowFocusActive, selectedTreeShadowFocusAnalysis, selectedTreeShadowFocus, visualShadowShapes]);

  const castImpactByTreeId = useMemo(() => {
    const map = new Map<string, CastShadowImpact>();
    if (
      isTreeShadowFocusActive &&
      selectedTreeShadowFocusAnalysis &&
      (selectedTreeShadowFocus === 'cast' || selectedTreeShadowFocus === 'both')
    ) {
      for (const imp of selectedTreeShadowFocusAnalysis.affectedTreesByCast) {
        map.set(imp.treeId, imp);
      }
    }
    return map;
  }, [isTreeShadowFocusActive, selectedTreeShadowFocusAnalysis, selectedTreeShadowFocus]);

  const receivedSourceMap = useMemo(() => {
    const map = new Map<string, TreeShadeSource>();
    if (
      isTreeShadowFocusActive &&
      selectedTreeShadowFocusAnalysis &&
      (selectedTreeShadowFocus === 'received' || selectedTreeShadowFocus === 'both')
    ) {
      for (const src of selectedTreeShadowFocusAnalysis.receivedSources) {
        map.set(src.id, src);
      }
    }
    return map;
  }, [isTreeShadowFocusActive, selectedTreeShadowFocusAnalysis, selectedTreeShadowFocus]);

  const simImpactByTreeId = useMemo(() => {
    const map = new Map<string, SimulatedTreeImpactResult['affectedTrees'][number]>();
    if (isSimModeActive && simTreesImpact) {
      for (const imp of simTreesImpact.affectedTrees) {
        map.set(imp.treeId, imp);
      }
    }
    return map;
  }, [isSimModeActive, simTreesImpact]);

  const unlinkedTreesInTerrain = useMemo(
    () => placedTrees.filter((t: any) => getTreeCatalogLinkInfo(t).status !== 'catalog'),
    [placedTrees, encyclopedia, config]
  );

  const overlappingPlacedTreeIds = useMemo(() => {
    const ids = new Set<string>();
    const items = placedTrees.map((t: any) => ({
      id: t.id,
      x: Number(t.positionX) || 0,
      y: Number(t.positionY) || 0,
      r: getTreeRadiusCm(t, encyclopedia, config, placedTrees),
    }));
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const dist = Math.hypot(items[i].x - items[j].x, items[i].y - items[j].y);
        if (dist < items[i].r + items[j].r - 1) {
          ids.add(items[i].id);
          ids.add(items[j].id);
        }
      }
    }
    return ids;
  }, [placedTrees, encyclopedia, config]);

  const lockedPlacedCount = useMemo(
    () => placedTrees.filter((t: any) => Boolean(t.isLocked)).length,
    [placedTrees]
  );

  const legendSpeciesSummary = useMemo(() => {
    const map = new Map<string, { species: string; count: number; color: string; icon: string }>();
    placedTrees.forEach((t: any) => {
      const speciesName = (t.species || 'Inconnu').trim() || 'Inconnu';
      const key = speciesName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        const encEntry = encyclopedia?.find(
          (e: any) => (e.name || '').toLowerCase().trim() === key
        );
        map.set(key, {
          species: speciesName,
          count: 1,
          color: encEntry?.color || '#059669',
          icon: encEntry?.icon || 'Trees',
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.species.localeCompare(b.species, 'fr', { sensitivity: 'base' })
    );
  }, [placedTrees, encyclopedia]);

  const saveTreeCatalogSpacing = async (
    tree: any,
    nextSpacingCm: number,
    skipTreeUpdate = false
  ) => {
    const cleanSpacing = parsePositiveSpacingCm(nextSpacingCm);
    if (!cleanSpacing || !tree) return;

    const rawSpecies = (tree.species || '').trim();
    const speciesLower = rawSpecies.toLowerCase();
    const rawVariety = (tree.variety || '').trim();
    const varietyLower = rawVariety.toLowerCase();

    const matchedEnc = encyclopedia?.find(
      (e: any) =>
        (tree.encyclopediaId && e.id === tree.encyclopediaId && (e.name || '').toLowerCase().trim() === speciesLower) ||
        (speciesLower && (e.name || '').toLowerCase().trim() === speciesLower)
    );
    const matchedConfigVeg = config?.find(
      (c: any) =>
        c?.type === 'vegetable' &&
        ((tree.encyclopediaId && c.id === tree.encyclopediaId && (c.value || '').toLowerCase().trim() === speciesLower) ||
          (speciesLower && (c.value || '').toLowerCase().trim() === speciesLower))
    );
    const parentIds = new Set<string>(
      [matchedEnc?.id, matchedConfigVeg?.id].filter(Boolean) as string[]
    );
    const matchedVar =
      rawVariety && Array.isArray(config) && parentIds.size > 0
        ? (tree.varietyId
            ? config.find(
                (v: any) =>
                  v?.type === 'variety' &&
                  parentIds.has(v.parentId) &&
                  v.id === tree.varietyId &&
                  (v.value || '').toLowerCase().trim() === varietyLower
              )
            : undefined) ||
          config.find(
            (v: any) =>
              v?.type === 'variety' &&
              parentIds.has(v.parentId) &&
              (v.value || '').toLowerCase().trim() === varietyLower
          )
        : undefined;

    if (matchedVar) {
      const nextAttrs: Record<string, any> = { ...(matchedVar.attributes || {}) };
      const varPlantings = getVarietyPlantings(nextAttrs);
      let plantingIndex: number | undefined;
      if (varPlantings.length > 1 && tree.id) {
        const canonicalSpLower = (matchedEnc?.name || matchedConfigVeg?.value || rawSpecies).toLowerCase().trim();
        const varValLower = (matchedVar.value || rawVariety).toLowerCase().trim();
        const sameVarTrees = placedTrees.filter(
          (t: any) =>
            (matchedVar.id && t.varietyId === matchedVar.id) ||
            ((t.species || '').toLowerCase().trim() === canonicalSpLower &&
              (t.variety || '').toLowerCase().trim() === varValLower)
        );
        const idx = sameVarTrees.findIndex((t: any) => t.id === tree.id);
        if (idx >= 0 && idx < varPlantings.length) {
          plantingIndex = idx;
        }
      }

      if (varPlantings.length > 1 && plantingIndex !== undefined) {
        const nextPlantings = varPlantings.map((p, idx) => {
          const updated = idx === plantingIndex ? { ...p, spacingCm: cleanSpacing } : { ...p };
          const cleaned: Record<string, any> = {};
          if (updated.datePlanted) cleaned.datePlanted = updated.datePlanted;
          if (updated.dateUnknown) cleaned.dateUnknown = true;
          if (updated.location) cleaned.location = updated.location;
          if (updated.rootstock) cleaned.rootstock = updated.rootstock;
          if (updated.spacingCm) cleaned.spacingCm = updated.spacingCm;
          return cleaned;
        });
        nextAttrs.plantings = nextPlantings;
      } else {
        nextAttrs.spacing = cleanSpacing;
        delete nextAttrs.spacingCm;
        if (Array.isArray(nextAttrs.plantings) && nextAttrs.plantings.length === 1) {
          nextAttrs.plantings = [{ ...nextAttrs.plantings[0], spacingCm: cleanSpacing }];
        }
      }
      await fb.update('config', matchedVar.id, { attributes: nextAttrs });
    } else if (matchedEnc && !rawVariety) {
      await fb.update('encyclopedia', matchedEnc.id, { spacing: String(cleanSpacing) });
    } else if (matchedConfigVeg && !rawVariety) {
      await fb.update('config', matchedConfigVeg.id, {
        attributes: {
          ...(matchedConfigVeg.attributes || {}),
          spacing: String(cleanSpacing),
        },
      });
    }

    if (!skipTreeUpdate && tree.id) {
      await fb.update('trees', tree.id, { spacing: cleanSpacing });
    }
  };

  const selectedTreeLinkInfo = useMemo(
    () => (selectedTreeDetails ? getTreeCatalogLinkInfo(selectedTreeDetails) : null),
    [selectedTreeDetails, encyclopedia, config]
  );

  const selectedTreePollinationAnalysis = useMemo(() => {
    if (!selectedTreeDetails || selectedTreeDetails.positionX === undefined) return null;
    return analyzeOrchardPollinationForTree(
      selectedTreeDetails,
      placedTrees,
      config,
      encyclopedia
    );
  }, [selectedTreeDetails, placedTrees, config, encyclopedia]);

  const pollinationActiveSpeciesKey = useMemo(() => {
    const trimmed = pollinationSpecies.trim().toLowerCase();
    if (trimmed && legendSpeciesSummary.some((s) => s.species.toLowerCase() === trimmed)) {
      return trimmed;
    }
    const selSp = (selectedTreeDetails?.species || '').trim().toLowerCase();
    if (selSp && legendSpeciesSummary.some((s) => s.species.toLowerCase() === selSp)) {
      return selSp;
    }
    return legendSpeciesSummary[0]?.species.toLowerCase() || '';
  }, [pollinationSpecies, legendSpeciesSummary, selectedTreeDetails]);

  const pollinationActiveSpeciesLabel = useMemo(() => {
    return (
      legendSpeciesSummary.find((s) => s.species.toLowerCase() === pollinationActiveSpeciesKey)?.species || ''
    );
  }, [legendSpeciesSummary, pollinationActiveSpeciesKey]);

  const allPollinationEdges = useMemo(() => {
    if (!showPollinationLayer || (pollinationScope !== 'all' && pollinationScope !== 'species')) return [];
    const allEdges = analyzeAllOrchardPollination(placedTrees, config, encyclopedia);
    if (pollinationScope === 'species') {
      if (!pollinationActiveSpeciesKey) return [];
      return allEdges.filter(
        (edge) =>
          (edge.fromTree.species || '').trim().toLowerCase() === pollinationActiveSpeciesKey ||
          (edge.toTree.species || '').trim().toLowerCase() === pollinationActiveSpeciesKey
      );
    }
    return allEdges;
  }, [showPollinationLayer, pollinationScope, pollinationActiveSpeciesKey, placedTrees, config, encyclopedia]);

  const pollinationSpeciesConnectedIds = useMemo(() => {
    const set = new Set<string>();
    if (!showPollinationLayer || pollinationScope !== 'species' || !pollinationActiveSpeciesKey) return set;
    placedTrees.forEach((t: any) => {
      if ((t.species || '').trim().toLowerCase() === pollinationActiveSpeciesKey) {
        set.add(t.id);
      }
    });
    allPollinationEdges.forEach((edge) => {
      set.add(edge.fromTree.id);
      set.add(edge.toTree.id);
    });
    return set;
  }, [showPollinationLayer, pollinationScope, pollinationActiveSpeciesKey, placedTrees, allPollinationEdges]);

  const pollinationPartnerMap = useMemo(() => {
    const map = new Map<
      string,
      { direction: 'mutual' | 'incoming' | 'outgoing' | 'incompatible'; qualityLabel: string; distanceCm: number }
    >();
    if (!showPollinationLayer || pollinationScope !== 'selected' || !selectedTreePollinationAnalysis) {
      return map;
    }
    selectedTreePollinationAnalysis.allCompatibleLinks.forEach((lnk) => {
      map.set(lnk.otherTreeId, {
        direction: lnk.direction,
        qualityLabel: lnk.distanceQualityLabel,
        distanceCm: lnk.distanceCm,
      });
    });
    selectedTreePollinationAnalysis.sameFamilyIncompatibles.forEach((lnk) => {
      map.set(lnk.otherTreeId, {
        direction: 'incompatible',
        qualityLabel: lnk.reason,
        distanceCm: lnk.distanceCm,
      });
    });
    return map;
  }, [showPollinationLayer, pollinationScope, selectedTreePollinationAnalysis]);

  // Catalog varieties (in categories enabled for orchard plan) still remaining to be positioned
  const remainingToPlaceItems = useMemo(() => {
    const allPlacedTrees = (trees || []).filter(
      (t: any) => !t.isDeleted && t.status !== 'planned' && t.positionX !== undefined
    );

    const items: Array<{
      key: string;
      speciesData: (typeof catalogOrchardSpecies)[number];
      variety: string;
      varietyId?: string;
      varietyObj?: any;
      declaredQty: number;
      placedCount: number;
      remainingCount: number;
      datePlanted: string;
      rootstock: string;
      spacingCm: number;
      isSpeciesOnly: boolean;
    }> = [];

    for (const sp of catalogOrchardSpecies) {
      const allVars = getCatalogVarietyObjectsForSpecies(sp.name);
      const activeVars = allVars.filter(
        (v: any) => !(v.attributes?.isTemporary || v.attributes?.status === 'temporary')
      );

      if (activeVars.length > 0) {
        for (const v of activeVars) {
          const varName = String(v.value || '').trim();
          const declaredQty = Math.max(1, Number(v.attributes?.quantity ?? 1) || 1);
          const placedCount = allPlacedTrees.filter(
            (t: any) =>
              (v.id && t.varietyId === v.id) ||
              ((t.species || '').toLowerCase().trim() === sp.name.toLowerCase().trim() &&
                (t.variety || '').toLowerCase().trim() === varName.toLowerCase())
          ).length;

          const remainingCount = Math.max(0, declaredQty - placedCount);
          if (remainingCount > 0) {
            const plantings = getVarietyPlantings(v.attributes);
            const nextSlotIdx = plantings.length > 0 ? Math.min(placedCount, plantings.length - 1) : undefined;
            const nextSlot = nextSlotIdx !== undefined ? plantings[nextSlotIdx] : undefined;
            const datePlanted =
              nextSlot?.datePlanted ||
              plantings.find((p) => p.datePlanted)?.datePlanted ||
              v.attributes?.datePlanted ||
              '';
            const rootstock =
              nextSlot?.rootstock ||
              plantings.find((p) => p.rootstock)?.rootstock ||
              v.attributes?.rootstock ||
              '';
            const spacingCm = resolveVarietySpacingCm({
              speciesSpacing: sp.spacing,
              variety: v,
              rootstock,
              plantingIndex: nextSlotIdx,
              config,
            });

            items.push({
              key: `${sp.id}_${v.id}`,
              speciesData: sp,
              variety: varName,
              varietyId: v.id,
              varietyObj: v,
              declaredQty,
              placedCount,
              remainingCount,
              datePlanted,
              rootstock,
              spacingCm,
              isSpeciesOnly: false,
            });
          }
        }
      } else if (allVars.length === 0) {
        const placedForSp = allPlacedTrees.filter(
          (t: any) =>
            (sp.encyclopediaId && t.encyclopediaId === sp.encyclopediaId) ||
            (t.species || '').toLowerCase().trim() === sp.name.toLowerCase().trim()
        ).length;
        if (placedForSp === 0) {
          items.push({
            key: `${sp.id}_species`,
            speciesData: sp,
            variety: '',
            declaredQty: 1,
            placedCount: 0,
            remainingCount: 1,
            datePlanted: '',
            rootstock: '',
            spacingCm: sp.spacing || 200,
            isSpeciesOnly: true,
          });
        }
      }
    }

    return items;
  }, [catalogOrchardSpecies, trees, config, encyclopedia]);

  const totalRemainingPlantsToPlace = useMemo(
    () => remainingToPlaceItems.reduce((sum, item) => sum + item.remainingCount, 0),
    [remainingToPlaceItems]
  );

  const fieldToPlaceItems: FieldToPlaceItem[] = useMemo(() => {
    const rows: FieldToPlaceItem[] = [];
    let idx = 1;
    remainingToPlaceItems.forEach((item) => {
      const plantings = item.varietyObj ? getVarietyPlantings(item.varietyObj.attributes) : [];
      for (let k = 0; k < item.remainingCount; k++) {
        const slotIdx = plantings.length > 0 ? Math.min(item.placedCount + k, plantings.length - 1) : undefined;
        const slot = slotIdx !== undefined ? plantings[slotIdx] : undefined;
        const instRootstock = slot?.rootstock || item.rootstock || undefined;
        const instSpacingCm = item.varietyObj
          ? resolveVarietySpacingCm({
              speciesSpacing: item.speciesData.spacing,
              variety: item.varietyObj,
              rootstock: instRootstock,
              plantingIndex: slotIdx,
              config,
            })
          : item.spacingCm;
        rows.push({
          key: `${item.key}_inst_${k}`,
          code: `P${idx++}`,
          species: item.speciesData.name,
          variety: item.variety,
          rootstock: instRootstock,
          spacingCm: instSpacingCm,
          instanceLabel: item.remainingCount > 1 ? `${k + 1}/${item.remainingCount}` : undefined,
          source: 'catalog',
        });
      }
    });
    plannedTrees
      .filter((t: any) => !t.terrainId || t.terrainId === selectedTerrainId)
      .forEach((t: any) => {
        rows.push({
          key: `planned_${t.id}`,
          code: `P${idx++}`,
          species: t.species || 'Arbre planifié',
          variety: t.variety || '',
          rootstock: t.rootstock || undefined,
          spacingCm: Number(t.spacing) || 200,
          source: 'planned',
        });
      });
    return rows;
  }, [remainingToPlaceItems, plannedTrees, selectedTerrainId, config]);

  const filteredRemainingToPlace = useMemo(() => {
    const q = toPlaceSearch.trim().toLowerCase();
    if (!q) return remainingToPlaceItems;
    return remainingToPlaceItems.filter(
      (item) =>
        item.speciesData.name.toLowerCase().includes(q) ||
        item.variety.toLowerCase().includes(q) ||
        item.rootstock.toLowerCase().includes(q)
    );
  }, [remainingToPlaceItems, toPlaceSearch]);

  useEffect(() => {
    if (!selectedTreeDetails) {
      setShowReattachPanel(false);
      setReattachSpecies('');
      setReattachVariety('');
      setReattachFeedback(null);
      return;
    }

    const info = getTreeCatalogLinkInfo(selectedTreeDetails);
    let initialSpecies = '';
    if (info.matchedEnc && info.isCategoryAllowed) {
      initialSpecies = info.matchedEnc.name;
    } else if (selectedTreeDetails.species && catalogOrchardSpecies.length > 0) {
      let bestSp = '';
      let bestScore = 0;
      for (const sp of catalogOrchardSpecies) {
        const score = computeVarietySimilarity(selectedTreeDetails.species, sp.name);
        if (score > bestScore) {
          bestScore = score;
          bestSp = sp.name;
        }
      }
      if (bestScore >= 70) {
        initialSpecies = bestSp;
      }
    }

    let initialVariety = '';
    if (info.matchedVar) {
      initialVariety = info.matchedVar.value;
    } else if (initialSpecies && selectedTreeDetails.variety) {
      const spVars = getCatalogVarietyObjectsForSpecies(initialSpecies);
      let bestVar = '';
      let bestScore = 0;
      for (const v of spVars) {
        const score = computeVarietySimilarity(selectedTreeDetails.variety, v.value || '');
        if (score > bestScore) {
          bestScore = score;
          bestVar = v.value;
        }
      }
      if (bestScore >= 75) {
        initialVariety = bestVar;
      }
    }

    setReattachSpecies(initialSpecies);
    setReattachVariety(initialVariety);
    setShowReattachPanel(info.status !== 'catalog');
    setReattachFeedback(null);
  }, [selectedTreeId]);

  const openPlantInCatalog = (
    speciesName?: string,
    encyclopediaId?: string,
    subTab: 'varieties' | 'culture' = 'varieties'
  ) => {
    try {
      localStorage.setItem(
        'encyclopedia_focus_plant',
        JSON.stringify({
          name: speciesName || '',
          encyclopediaId: encyclopediaId || '',
          subTab,
        })
      );
    } catch {}
    if (setCurrentView) {
      setCurrentView('encyclopedia');
    }
  };

  const selectNextUnlinkedTree = () => {
    if (unlinkedTreesInTerrain.length === 0) return;
    const currentIdx = unlinkedTreesInTerrain.findIndex((t: any) => t.id === selectedTreeId);
    const nextTree =
      currentIdx >= 0
        ? unlinkedTreesInTerrain[(currentIdx + 1) % unlinkedTreesInTerrain.length]
        : unlinkedTreesInTerrain[0];
    if (nextTree) {
      handleLocateTreeOnPlan(nextTree);
    }
  };

  const handleValidateReattach = async () => {
    if (!selectedTreeDetails || !reattachSpecies) return;
    const targetSp = catalogOrchardSpecies.find(
      (s) => s.name.toLowerCase() === reattachSpecies.toLowerCase()
    );
    if (!targetSp) return;

    const catalogVars = getCatalogVarietyObjectsForSpecies(targetSp.name);
    const targetVarObj = reattachVariety
      ? catalogVars.find((v: any) => (v.value || '').toLowerCase() === reattachVariety.toLowerCase()) || null
      : null;

    if (catalogVars.length > 0 && !targetVarObj) return;

    const varPlantings = targetVarObj ? getVarietyPlantings(targetVarObj.attributes) : [];
    const nextRootstock =
      (selectedTreeDetails.rootstock || '').trim() ||
      varPlantings.find((p) => (p.rootstock || '').trim())?.rootstock ||
      targetVarObj?.attributes?.rootstock ||
      '';
    const nextSpacing = resolveVarietySpacingCm({
      speciesSpacing: targetSp.spacing,
      variety: targetVarObj,
      rootstock: nextRootstock,
      config,
    });

    await fb.update('trees', selectedTreeDetails.id, {
      species: targetSp.name,
      variety: targetVarObj?.value || '',
      encyclopediaId: targetSp.encyclopediaId || targetSp.id || '',
      varietyId: targetVarObj?.id || '',
      spacing: nextSpacing,
      ...(nextRootstock ? { rootstock: nextRootstock } : {}),
    });

    setReattachFeedback(
      `Rattachement validé : ${targetSp.name}${targetVarObj?.value ? ` → ${targetVarObj.value}` : ''} (Ø ${nextSpacing} cm)`
    );
    setShowReattachPanel(false);
  };

  const renderPanelLayoutToggle = () => (
    <button
      type="button"
      onClick={toggleDetailsPanelPosition}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-stone-200 bg-stone-50 hover:bg-emerald-50 hover:border-emerald-200 text-stone-600 hover:text-emerald-700 text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
      title={
        detailsPanelPosition === 'right'
          ? 'Passer le volet en largeur complète sous le plan'
          : 'Replacer ce volet à droite du plan'
      }
    >
      {detailsPanelPosition === 'right' ? (
        <>
          <PanelBottom className="w-3.5 h-3.5" />
          <span>Sous le plan</span>
        </>
      ) : (
        <>
          <PanelRight className="w-3.5 h-3.5" />
          <span>À droite</span>
        </>
      )}
    </button>
  );

  if (error) {
    return (
      <div className="p-8 text-center bg-red-50 rounded-xl border border-red-200">
        <p className="text-red-700 font-medium">{error}</p>
        <button 
          onClick={() => window.location.reload()}
          className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
        >
          Rafraîchir
        </button>
      </div>
    );
  }

  if (!terrains || !trees || !config) return <div className="p-8 text-center text-stone-500 italic">Chargement...</div>;

  if (terrains.length === 0) {
    return (
      <div className="text-center py-12">
        <Trees className="w-16 h-16 text-stone-300 mx-auto mb-4" />
        <h2 className="text-xl font-medium text-stone-900 mb-2">Aucun terrain configuré</h2>
        <p className="text-stone-500">Allez dans la configuration pour ajouter un terrain (Verger).</p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <ConfirmModal 
        isOpen={confirmState.isOpen}
        onClose={() => setConfirmState(prev => ({ ...prev, isOpen: false }))}
        title={confirmState.title}
        message={confirmState.message}
        onConfirm={confirmState.onConfirm}
        isDanger={confirmState.isDanger}
        confirmText="Supprimer"
      />

      {editingStructureId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-stone-100 flex justify-between items-center bg-stone-50">
              <h3 className="font-serif text-xl font-medium text-stone-900">Modifier l'élément</h3>
              <button onClick={() => setEditingStructureId(null)} className="p-2 hover:bg-stone-200 rounded-full transition-colors">
                <X className="w-5 h-5 text-stone-500" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {(() => {
                const structure = structures?.find(s => s.id === editingStructureId);
                if (!structure) return null;
                return (
                  <StructureEditor
                    structure={structure}
                    onUpdate={handleUpdateStructure}
                    onClose={() => setEditingStructureId(null)}
                    onRemove={(e) => handleRemoveStructure(e, structure.id)}
                    terrainBounds={terrainBounds}
                    onOpenSurvey={() => {
                      setEditingStructureId(null);
                      openSurveyForTarget({ kind: 'structure', structureId: structure.id });
                    }}
                    onRedrawDiagonal={
                      structure.type === 'landmark'
                        ? undefined
                        : () => {
                            setEditingStructureId(null);
                            setIsAddingStructure(false);
                            setRedrawingPolygonStructureId(null);
                            setPolygonDraftPoints([]);
                            setRedrawingStructureId(structure.id);
                            setStructureLineStart(null);
                          }
                    }
                    onRedrawPolygon={
                      structure.type === 'landmark'
                        ? undefined
                        : () => {
                            setEditingStructureId(null);
                            setIsAddingStructure(false);
                            setRedrawingStructureId(null);
                            setStructureLineStart(null);
                            setRedrawingPolygonStructureId(structure.id);
                            setPolygonDraftPoints([]);
                          }
                    }
                  />
                );
              })()}
            </div>
          </div>
        </div>
      )}

      <header className="flex flex-col gap-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
            <h1 className="text-2xl font-serif font-medium text-stone-900 flex items-center gap-2 whitespace-nowrap shrink-0">
              <Trees className="w-7 h-7 text-emerald-600 shrink-0" />
              Mon Verger
            </h1>
            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium whitespace-nowrap shrink-0">
              {placedTrees.length} arbre{placedTrees.length > 1 ? 's' : ''} • {structuresInCurrentTerrain.length} élément{structuresInCurrentTerrain.length > 1 ? 's' : ''}
            </span>
            {!isReadOnly && catalogOrchardSpecies.length > 0 && totalRemainingPlantsToPlace > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedTreeId(null);
                  setIsAddingTree(false);
                  setIsEditingTree(false);
                }}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-colors cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
                title="Afficher la liste des plants du Catalogue restants à positionner sur le plan"
              >
                <Sprout className="w-3.5 h-3.5 shrink-0" />
                <span>{totalRemainingPlantsToPlace} à positionner</span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 ml-auto shrink-0">
            <div className="flex bg-stone-100 p-0.5 rounded-xl border border-stone-200 h-[36px] items-center shrink-0">
              <button 
                onClick={() => setViewMode('plan')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${viewMode === 'plan' ? 'bg-white text-emerald-600 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                Plan
              </button>
              <button 
                onClick={() => setViewMode('list')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${viewMode === 'list' ? 'bg-white text-emerald-600 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}
              >
                <List className="w-3.5 h-3.5" />
                Liste
              </button>
            </div>
            <select 
              value={selectedTerrainId} 
              onChange={e => {
                setSelectedTerrainId(e.target.value);
                setSelectedTreeId(null);
                setIsAddingTree(false);
                setIsAddingStructure(false);
                setRedrawingStructureId(null);
                setRedrawingPolygonStructureId(null);
                setStructureLineStart(null);
                setPolygonDraftPoints([]);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white font-medium text-xs sm:text-sm h-[36px] max-w-[155px] truncate"
            >
              {terrains.map(t => (
                <option key={t.id} value={t.id}>{t.value}</option>
              ))}
            </select>
            
            <div
              className="flex items-center gap-1 bg-white rounded-lg border border-stone-200 px-2 py-1 h-[36px] shrink-0"
              title="Échelle d'impression"
            >
              <span className="text-[11px] text-stone-500 font-medium whitespace-nowrap hidden sm:inline">Échelle :</span>
              <select 
                value={printScale}
                onChange={e => setPrintScale(Number(e.target.value))}
                className="text-xs sm:text-sm font-medium text-stone-700 bg-transparent outline-none cursor-pointer"
              >
                <option value={100}>100%</option>
                <option value={75}>75%</option>
                <option value={50}>50%</option>
                <option value={35}>35%</option>
                <option value={25}>25%</option>
              </select>
            </div>

            <button 
              onClick={() => printElement(viewMode === 'plan' ? 'orchard-plan-print-area' : 'orchard-list-print-area', viewMode === 'plan' ? 'Plan du Verger' : 'Liste du Verger', printScale)}
              className="p-1.5 text-stone-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors border border-stone-200 bg-white h-[36px] w-[36px] flex items-center justify-center cursor-pointer shrink-0"
              title="Imprimer le plan actuel"
            >
              <Printer className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowFieldPrintSheet(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors h-[36px] cursor-pointer whitespace-nowrap shrink-0"
              title="Préparer et imprimer la fiche de relevé de cotes pour aller sur le terrain"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fiche terrain</span>
            </button>
          </div>
        </div>
      </header>

      {pendingPlacementNotice && (
        <div className="bg-emerald-700 text-white px-5 py-3.5 rounded-2xl shadow-md flex items-center justify-between gap-4 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5 text-emerald-100 animate-bounce" />
            </div>
            <div>
              <p className="font-semibold text-sm text-white">{pendingPlacementNotice}</p>
              <p className="text-xs text-emerald-100 mt-0.5">Cliquez sur le plan pour positionner l'arbre, ou complétez les informations dans le panneau latéral.</p>
            </div>
          </div>
          <button
            onClick={() => setPendingPlacementNotice(null)}
            className="p-1.5 hover:bg-white/20 rounded-lg text-emerald-100 hover:text-white transition-colors cursor-pointer"
            title="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!isReadOnly && orphanPlacedTrees.length > 0 && selectedTerrain && (
        <div className="bg-amber-50 border border-amber-200 px-5 py-3.5 rounded-2xl shadow-sm flex items-center justify-between gap-4 flex-wrap print:hidden">
          <div className="flex items-center gap-3">
            <MapPin className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                {orphanPlacedTrees.length} arbre(s) du verger sont rattachés à un ancien identifiant de terrain.
              </p>
              <p className="text-xs text-amber-700">
                Cliquez pour les réafficher directement sur « {selectedTerrain.value} ».
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await Promise.all(
                orphanPlacedTrees.map((t: any) =>
                  fb.update('trees', t.id, { terrainId: selectedTerrain.id })
                )
              );
              hasAutoCenteredRef.current = '';
            }}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
          >
            Rattacher à « {selectedTerrain.value} »
          </button>
        </div>
      )}

      {viewMode === 'plan' ? (
        <div className="space-y-6">
          <div
            className={
              isPlanFullscreen
                ? 'fixed inset-0 z-[45] bg-stone-100/95 backdrop-blur-xs p-2 sm:p-3 flex flex-col lg:flex-row gap-3 overflow-hidden print:static print:p-0 print:block'
                : `grid grid-cols-1 gap-6 ${detailsPanelPosition === 'right' ? 'lg:grid-cols-4' : ''}`
            }
            id="orchard-plan-print-area"
          >
            <div
              className={
                isPlanFullscreen
                  ? 'flex-1 min-w-0 min-h-0 flex flex-col bg-white pt-3 px-4 pb-3 rounded-2xl shadow-xl border border-stone-200/80 overflow-hidden print:border-none print:shadow-none print:p-0'
                  : `${detailsPanelPosition === 'right' ? 'lg:col-span-3' : ''} bg-white pt-4 px-6 pb-6 rounded-2xl shadow-sm border border-stone-200/60 overflow-x-auto print:border-none print:shadow-none print:p-0`
              }
            >
            <div className="mb-3 space-y-2 print:hidden shrink-0">
              {(isMovingTree || isCopyingTree) && (
                <div className="bg-emerald-100 text-emerald-800 px-3.5 py-2 rounded-xl flex items-center justify-between gap-3 animate-pulse border border-emerald-200">
                  <span className="text-xs font-medium">
                    {isMovingTree ? "Mode déplacement : Cliquez sur le plan" : "Mode copie : Cliquez sur le plan"}
                  </span>
                  <button 
                    onClick={() => { setIsMovingTree(false); setIsCopyingTree(false); }}
                    className="p-1 hover:bg-emerald-200 rounded-full transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Ligne 1 : Mode, Ajout, Verrouillage, Grille & Zoom */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-stone-100">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-0.5 bg-stone-50 p-0.5 rounded-xl border border-stone-200 h-[32px]">
                    <button
                      type="button"
                      onClick={resetToSelectMode}
                      className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer h-[26px] whitespace-nowrap ${
                        !hasActiveActionMode
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-stone-600 hover:bg-white'
                      }`}
                      title="Revenir au mode Sélection (quitter tout outil ou action en cours) — Astuce : Alt + clic ou clic droit pour sélectionner des éléments superposés"
                    >
                      <MousePointer2 className="w-3.5 h-3.5" />
                      <span>Sélection</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setToolMode((prev) => (prev === 'pan' ? 'select' : 'pan'));
                        setIsAddingTree(false);
                        setPendingPlacementNotice(null);
                        setIsMeasuring(false);
                        setMeasureStart(null);
                      }}
                      className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer h-[26px] whitespace-nowrap ${
                        isHandActive
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-stone-600 hover:bg-white'
                      }`}
                      title="Déplacer le plan à la souris (Main) — ou maintenez Espace / bouton central"
                    >
                      <Hand className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Main</span>
                    </button>
                    {toolMode === 'add' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setToolMode('select');
                          setIsAddingTree(false);
                          setPendingPlacementNotice(null);
                          setNewTree({});
                        }}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors bg-amber-500 text-white shadow-xs hover:bg-amber-600 cursor-pointer h-[26px] whitespace-nowrap"
                        title="Annuler le placement en cours"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Annuler</span>
                      </button>
                    ) : setCurrentView && isMenuAllowed('encyclopedia') ? (
                      <button
                        type="button"
                        onClick={() => setCurrentView('encyclopedia')}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors text-emerald-700 hover:bg-white cursor-pointer h-[26px] whitespace-nowrap"
                        title="Ajouter ou choisir un arbre depuis le Catalogue des Plantes (évite les doublons)"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Catalogue</span>
                      </button>
                    ) : null}
                  </div>

                  {hasActiveActionMode && (
                    <button
                      type="button"
                      onClick={resetToSelectMode}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white shadow-xs transition-colors cursor-pointer h-[32px] whitespace-nowrap"
                      title={`Quitter « ${activeActionModeLabel} » et revenir au mode Sélection sans touche Échap`}
                    >
                      <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Quitter « {activeActionModeLabel} » → Sélection</span>
                    </button>
                  )}

                  {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isAddingStructure;
                      if (next && toolMode === 'pan') setToolMode('select');
                      setIsAddingStructure(next);
                      if (next) {
                        setIsAdvisorOpen(false);
                        setIsEditingBorderHedges(false);
                        clearSimTrees();
                      }
                      setRedrawingStructureId(null);
                      setRedrawingPolygonStructureId(null);
                      setStructureLineStart(null);
                      setPolygonDraftPoints([]);
                      setActiveSnapTarget(null);
                      setIsAddingTree(false);
                      setSelectedTreeId(null);
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                      isAddingStructure 
                        ? 'bg-emerald-600 border-emerald-600 text-white' 
                        : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                    title={isAddingStructure ? "Annuler l'ajout d'un élément fixe" : "Ajouter un élément fixe (bâtiment, arbre d'ombrage, zone d'exclusion...)"}
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span>{isAddingStructure ? 'Annuler' : 'Élément fixe'}</span>
                  </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (isAdvisorOpen) {
                        setIsAdvisorOpen(false);
                      } else {
                        if (toolMode === 'pan') setToolMode('select');
                        clearSimTrees();
                        openAdvisorWithCandidate();
                      }
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                      isAdvisorOpen
                        ? 'bg-amber-500 border-amber-500 text-white shadow-xs'
                        : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                    }`}
                    title="Assistant de plantation : trouver les meilleurs emplacements selon le soleil, les ombres, la pollinisation et les zones d'exclusion"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Où planter ?</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isSimModeActive) {
                        clearSimTrees();
                      } else {
                        if (toolMode === 'pan') setToolMode('select');
                        setIsAddingStructure(false);
                        setIsAdvisorOpen(false);
                        setIsEditingBorderHedges(false);
                        setIsMeasuring(false);
                        setMeasureStart(null);
                        setIsAddingTree(false);
                        setIsMovingTree(false);
                        setIsCopyingTree(false);
                        setSelectedTreeShadowFocus('none');
                        const initialId = uuidv4();
                        setSimTrees([
                          {
                            id: initialId,
                            name: 'Arbre simulé 1',
                            x: Math.round((terrainBounds.minX + terrainBounds.maxX) / 2),
                            y: Math.round((terrainBounds.minY + terrainBounds.maxY) / 2),
                            spacingCm: 500,
                            heightCm: 600,
                          },
                        ]);
                        setSelectedSimTreeId(initialId);
                        setSimClickMode('move');
                      }
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                      isSimModeActive
                        ? 'bg-violet-600 border-violet-600 text-white shadow-xs'
                        : 'bg-violet-50 border-violet-200 text-violet-800 hover:bg-violet-100'
                    }`}
                    title="Simuler librement un ou plusieurs arbres hors catalogue (hauteur et envergure au choix) et voir l'ombre cumulée sur le plan"
                  >
                    <TreePine className="w-3.5 h-3.5" />
                    <span>{simTrees.length > 1 ? `Simuler (${simTrees.length})` : 'Simuler arbre'}</span>
                  </button>

                  {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isEditingBorderHedges;
                      setIsEditingBorderHedges(next);
                      if (next) {
                        if (toolMode === 'pan') setToolMode('select');
                        setShowBorderHedgesLayer(true);
                        setIsAddingStructure(false);
                        setIsAdvisorOpen(false);
                        clearSimTrees();
                        setIsMeasuring(false);
                        setMeasureStart(null);
                        selectBorderEdgeForHedge(selectedBorderEdgeIndex);
                      }
                    }}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                      isEditingBorderHedges
                        ? 'bg-emerald-700 border-emerald-700 text-white shadow-xs'
                        : borderHedges.length > 0
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                    title="Définir les haies extérieures en bordure du terrain (hors cotes intérieures)"
                  >
                    <Shrub className="w-3.5 h-3.5" />
                    <span>Haies ext.{borderHedges.length > 0 ? ` (${borderHedges.length})` : ''}</span>
                  </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIs3DViewOpen(true)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition-all h-[32px] cursor-pointer whitespace-nowrap bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100"
                    title="Ouvrir la balade 3D réaliste dans le plan du verger"
                  >
                    <Box className="w-3.5 h-3.5" />
                    <span>Balade 3D</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => setIsPlanLocked(!isPlanLocked)}
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-semibold transition-colors h-[32px] cursor-pointer whitespace-nowrap ${isPlanLocked ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                    title={isPlanLocked ? "Plan verrouillé (clic pour déverrouiller)" : "Plan déverrouillé (glisser-déposer activé)"}
                  >
                    {isPlanLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{isPlanLocked ? 'Verrouillé' : 'Édition'}</span>
                  </button>
                  )}

                  {!isReadOnly && (
                  <div
                    className="flex items-center gap-1 bg-white px-2 py-1 rounded-xl border border-stone-200 h-[32px]"
                    title="Pas de la grille"
                  >
                    <Grid3X3 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    <select
                      value={gridSize}
                      onChange={async (e) => {
                        const newSize = Number(e.target.value);
                        if (selectedTerrainId) {
                          const updatedAttributes = { ...selectedTerrain.attributes, scale: newSize };
                          await fb.update("config", selectedTerrainId, { attributes: updatedAttributes });
                        }
                      }}
                      className="text-xs border-none bg-transparent outline-none text-stone-700 font-semibold cursor-pointer"
                      aria-label="Taille de la grille"
                    >
                      <option value={2}>2 cm</option>
                      <option value={5}>5 cm</option>
                      <option value={10}>10 cm</option>
                      <option value={20}>20 cm</option>
                      <option value={25}>25 cm</option>
                      <option value={50}>50 cm</option>
                      <option value={100}>1 m</option>
                    </select>
                  </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowGrid(!showGrid)}
                    className={`h-[32px] w-[32px] flex items-center justify-center rounded-xl border transition-all cursor-pointer shrink-0 ${showGrid ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-white border-stone-200 text-stone-400 hover:text-stone-600'}`}
                    title={showGrid ? "Grille affichée" : "Grille masquée"}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>

                  <div
                    className="flex items-center gap-1 bg-white px-1.5 py-1 rounded-xl border border-stone-200 h-[32px]"
                    title="Zoom fin (1% par 1% avec le curseur ou Ctrl + Molette sur le plan ; Maj + clic pour ±1%)"
                  >
                    <button
                      type="button"
                      onClick={(e) => stepZoom(-1, e.shiftKey)}
                      className="p-0.5 hover:bg-stone-100 rounded text-stone-600 cursor-pointer"
                      title="Zoom arrière fin"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={5}
                      max={400}
                      step={1}
                      value={Math.min(400, Math.max(5, Math.round(zoom * 100)))}
                      onChange={(e) => setZoom(Math.max(0.05, Math.min(5, Number(e.target.value) / 100)))}
                      className="w-12 xl:w-16 accent-emerald-600 cursor-pointer hidden md:block"
                      aria-label="Curseur de zoom fin"
                    />
                    <div className="flex items-center text-xs font-semibold text-stone-700">
                      <NumericInput
                        integer
                        min={5}
                        max={500}
                        value={Math.round(zoom * 100)}
                        onValueChange={(val) => {
                          if (val !== undefined) {
                            setZoom(Math.max(0.05, Math.min(5, val / 100)));
                          }
                        }}
                        className="w-8 text-right bg-transparent outline-none focus:bg-stone-100 rounded px-0.5 tabular-nums"
                        aria-label="Pourcentage de zoom"
                      />
                      <span>%</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => stepZoom(1, e.shiftKey)}
                      className="p-0.5 hover:bg-stone-100 rounded text-stone-600 cursor-pointer"
                      title="Zoom avant fin"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <div className="hidden sm:flex items-center gap-0.5 pl-1 ml-0.5 border-l border-stone-200">
                      {[0.15, 0.25, 0.5, 1].map((presetZoom) => {
                        const pct = Math.round(presetZoom * 100);
                        const isActivePreset = Math.round(zoom * 100) === pct;
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setZoomKeepingCenter(presetZoom)}
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums transition-colors cursor-pointer ${
                              isActivePreset
                                ? 'bg-emerald-600 text-white shadow-2xs'
                                : 'text-stone-600 hover:bg-stone-100'
                            }`}
                            title={`Zoom rapide à ${pct}%`}
                          >
                            {pct}%
                          </button>
                        );
                      })}
                    </div>
                    <button 
                      type="button"
                      onClick={zoomToFit}
                      className="p-1 hover:bg-stone-100 rounded text-emerald-600 border border-emerald-100 ml-0.5 cursor-pointer"
                      title="Zoom optimal (ajuster au terrain)"
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                    </button>
                    {placedTrees.length > 0 && (
                      <button
                        type="button"
                        onClick={centerOnOrchardContent}
                        className="p-1 hover:bg-emerald-50 rounded text-emerald-600 border border-emerald-100 cursor-pointer"
                        title="Ajuster le zoom et centrer sur mes arbres"
                      >
                        <Trees className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsPlanFullscreen((v) => !v)}
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-semibold transition-colors h-[32px] cursor-pointer whitespace-nowrap ${
                      isPlanFullscreen
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                    }`}
                    title={
                      isPlanFullscreen
                        ? 'Quitter le mode plein écran (Échap)'
                        : 'Afficher le plan en plein écran'
                    }
                  >
                    {isPlanFullscreen ? (
                      <Minimize2 className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {isPlanFullscreen ? 'Quitter' : 'Plein écran'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Ligne 2 : Précision, Repères, Pollinisation & Fond */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSnapToGrid(!snapToGrid)}
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-semibold transition-colors h-[32px] cursor-pointer whitespace-nowrap ${snapToGrid ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                    title={snapToGrid ? "Magnétisme grille activé" : "Magnétisme grille désactivé"}
                  >
                    <Magnet className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Magnétisme</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isMeasuring;
                      if (next && toolMode === 'pan') setToolMode('select');
                      if (next) setHoveredPlanItem(null);
                      setRepositioningMeasure(null);
                      setIsMeasuring(next);
                      if (!next) {
                        setMeasureStart(null);
                        setActiveSnapTarget(null);
                      }
                    }}
                    className={`h-[32px] w-[32px] flex items-center justify-center rounded-xl border transition-all cursor-pointer shrink-0 ${isMeasuring ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-stone-200 text-stone-500 hover:text-stone-700'}`}
                    title={isMeasuring ? "Règle aimantée activée (cliquez pour quitter)" : "Règle aimantée (troncs & repères)"}
                  >
                    <Ruler className="w-3.5 h-3.5" />
                  </button>
                  {savedMeasurements.length > 0 && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setIsMeasurementsMenuOpen((v) => !v)}
                        className={`px-2 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1 transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                          isMeasurementsMenuOpen || selectedMeasurementId
                            ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                            : 'border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100'
                        }`}
                        title="Gérer, modifier ou supprimer individuellement les mesures enregistrées"
                      >
                        <Ruler className="w-3 h-3" />
                        <span>Mesures ({savedMeasurements.length})</span>
                        <ChevronDown className="w-3 h-3 opacity-75" />
                      </button>
                      {isMeasurementsMenuOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute left-0 top-full mt-1.5 z-50 w-76 max-w-[calc(100vw-32px)] bg-white rounded-xl shadow-xl border border-stone-200 overflow-hidden text-xs"
                        >
                          <div className="px-3 py-2 bg-stone-50 border-b border-stone-100 flex items-center justify-between gap-2">
                            <span className="font-semibold text-stone-800">
                              Mesures sur le plan ({savedMeasurements.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                persistMeasurements([]);
                                setSelectedMeasurementId(null);
                                setRepositioningMeasure(null);
                                setIsMeasurementsMenuOpen(false);
                              }}
                              className="text-[11px] font-semibold text-red-600 hover:text-red-700 hover:underline cursor-pointer"
                            >
                              Tout supprimer
                            </button>
                          </div>
                          <div className="max-h-64 overflow-y-auto divide-y divide-stone-100">
                            {savedMeasurements.map((m, idx) => {
                              const dist = Math.round(Math.hypot(m.end.x - m.start.x, m.end.y - m.start.y));
                              const isSel = selectedMeasurementId === m.id;
                              return (
                                <div
                                  key={`menu-m-${m.id}`}
                                  className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                                    isSel ? 'bg-indigo-50/80' : 'hover:bg-stone-50'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedMeasurementId(m.id);
                                      setIsMeasurementsMenuOpen(false);
                                      centerOnPoint((m.start.x + m.end.x) / 2, (m.start.y + m.end.y) / 2);
                                    }}
                                    className="min-w-0 flex-1 text-left cursor-pointer"
                                    title="Centrer et modifier cette mesure"
                                  >
                                    <div className="font-mono font-semibold text-stone-900 flex items-center gap-1.5">
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                                        #{idx + 1}
                                      </span>
                                      <span>{formatMetersLabel(dist)}</span>
                                    </div>
                                    <div className="text-[10.5px] text-stone-500 truncate mt-0.5">
                                      {m.start.label || `${Math.round(m.start.x)}×${Math.round(m.start.y)}`} →{' '}
                                      {m.end.label || `${Math.round(m.end.x)}×${Math.round(m.end.y)}`}
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteMeasurementById(m.id)}
                                    className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                                    title="Supprimer uniquement cette mesure"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowCoordinates(!showCoordinates)}
                    className={`h-[32px] w-[32px] flex items-center justify-center rounded-xl border transition-all cursor-pointer shrink-0 ${showCoordinates ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-white border-stone-200 text-stone-500 hover:text-stone-700'}`}
                    title={showCoordinates ? "Coordonnées affichées" : "Coordonnées masquées"}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlignGuidesEnabled(!alignGuidesEnabled)}
                    className={`h-[32px] w-[32px] flex items-center justify-center rounded-xl border transition-all cursor-pointer shrink-0 ${alignGuidesEnabled ? 'bg-fuchsia-50 border-fuchsia-200 text-fuchsia-600' : 'bg-white border-stone-200 text-stone-500 hover:text-stone-700'}`}
                    title={alignGuidesEnabled ? "Guides d'alignement activés" : "Guides d'alignement désactivés"}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSelectedCotes((v) => !v)}
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-semibold transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                      showSelectedCotes
                        ? 'bg-teal-50 border-teal-300 text-teal-800 shadow-xs'
                        : 'bg-white border-stone-200 text-stone-500 hover:bg-stone-100'
                    }`}
                    title="Afficher ou masquer les flèches de cotes sur le plan pour l'arbre sélectionné"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>{showSelectedCotes ? 'Flèches ON' : 'Flèches OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTreeNames((prev) => {
                        const next = !prev;
                        try { localStorage.setItem('orchard_show_tree_names', String(next)); } catch {}
                        return next;
                      });
                    }}
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-semibold transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                      showTreeNames
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-white border-stone-200 text-stone-500 hover:bg-stone-100'
                    }`}
                    title="Afficher ou masquer les noms (espèce et variété) sur le plan"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>Noms</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isPlanFullscreen) {
                        const nextOpen = !showPlanElementsDrawer;
                        setShowPlanElementsDrawer(nextOpen);
                        if (nextOpen) {
                          setSelectedTreeId(null);
                          setIsAddingTree(false);
                          setIsEditingTree(false);
                          setSurveyTarget(null);
                          setSideListMode('onPlan');
                        }
                      } else {
                        setSelectedTreeId(null);
                        setIsAddingTree(false);
                        setIsEditingTree(false);
                        setSurveyTarget(null);
                        setSideListMode((prev) => (prev === 'onPlan' ? 'toPlace' : 'onPlan'));
                      }
                    }}
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-semibold transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                      (isPlanFullscreen ? showPlanElementsDrawer : !selectedTreeId && !isAddingTree && !surveyTarget && sideListMode === 'onPlan')
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
                    }`}
                    title="Afficher la liste complète des éléments et arbres du plan — Astuce : Alt + clic (ou clic droit) directement sur une superposition du plan"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Éléments ({placedTrees.length + allStructuresInCurrentTerrain.length})</span>
                  </button>
                  <span
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-stone-50 border border-stone-200/80 text-[11px] text-stone-600 h-[32px] whitespace-nowrap"
                    title="Maintenez la touche Alt en cliquant (ou faites un clic droit) sur un endroit où plusieurs arbres ou éléments se chevauchent pour sélectionner celui de dessous"
                  >
                    <kbd className="px-1 bg-white border border-stone-300 rounded text-[10px] font-mono font-semibold text-stone-700">Alt</kbd>
                    <span>+ clic : superposés</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center rounded-xl border border-stone-200 bg-white h-[32px] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowShadowsLayer((v) => !v)}
                      className={`flex items-center gap-1 px-2 h-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        showShadowsLayer
                          ? 'bg-amber-50 text-amber-800'
                          : 'text-stone-600 hover:bg-stone-50'
                      }`}
                      title="Afficher ou masquer la projection des ombres portées (selon l'orientation Nord et les hauteurs)"
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">Ombres</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowShadeRiskFilter((v) => !v)}
                      className={`flex items-center gap-1 px-2 h-full border-l border-stone-200 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        showShadeRiskFilter
                          ? 'bg-orange-600 text-white'
                          : shadeRiskCounts.atLeastHigh > 0
                            ? 'text-orange-700 hover:bg-orange-50'
                            : shadeRiskCounts.atLeastModerate > 0
                              ? 'text-amber-700 hover:bg-amber-50'
                              : 'text-stone-600 hover:bg-stone-50'
                      }`}
                      title="Analyser et filtrer les fruitiers exposés à un risque d'ombre excessif"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">Alerte ombre</span>
                      {shadeRiskCounts.atLeastModerate > 0 && (
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold leading-tight ${
                            showShadeRiskFilter
                              ? 'bg-white/25 text-white'
                              : shadeRiskCounts.atLeastHigh > 0
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {shadeRiskCounts.atLeastModerate}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowShadeTreesLayer((v) => !v)}
                      className={`flex items-center gap-1 px-2 h-full border-l border-stone-200 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        showShadeTreesLayer
                          ? 'bg-lime-50 text-lime-800'
                          : 'text-stone-400 hover:bg-stone-50 hover:text-stone-600'
                      }`}
                      title="Afficher ou masquer le calque des arbres d'ombrage non fruitiers"
                    >
                      <TreePine className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">Ombrage{shadeTreesInCurrentTerrain.length > 0 ? ` (${shadeTreesInCurrentTerrain.length})` : ''}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowExclusionZonesLayer((v) => !v)}
                      className={`flex items-center gap-1 px-2 h-full border-l border-stone-200 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        showExclusionZonesLayer
                          ? 'bg-red-50 text-red-700'
                          : 'text-stone-400 hover:bg-stone-50 hover:text-stone-600'
                      }`}
                      title="Afficher ou masquer les zones d'exclusion (plantation interdite)"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span className="hidden lg:inline">Exclusions{exclusionZonesInCurrentTerrain.length > 0 ? ` (${exclusionZonesInCurrentTerrain.length})` : ''}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBorderHedgesLayer((v) => !v)}
                      className={`flex items-center gap-1 px-2 h-full border-l border-stone-200 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        showBorderHedgesLayer
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'text-stone-400 hover:bg-stone-50 hover:text-stone-600'
                      }`}
                      title="Afficher ou masquer les haies extérieures en bordure"
                    >
                      <Shrub className="w-3.5 h-3.5" />
                      <span className="hidden xl:inline">Haies{borderHedges.length > 0 ? ` (${borderHedges.length})` : ''}</span>
                    </button>
                  </div>

                  <div className={`flex items-center rounded-xl border h-[32px] overflow-hidden ${showPollinationLayer ? 'border-pink-300 bg-pink-50' : 'border-stone-200 bg-white'}`}>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showPollinationLayer;
                        setShowPollinationLayer(next);
                        if (next) {
                          setIsMeasuring(false);
                          setMeasureStart(null);
                          setActiveSnapTarget(null);
                          setSurveyTarget(null);
                          setEditingArrowCote(null);
                          setIsEditingTree(false);
                        }
                      }}
                      className={`flex items-center gap-1 px-2.5 h-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        showPollinationLayer
                          ? 'text-pink-700'
                          : 'text-stone-600 hover:bg-pink-50/40 hover:text-pink-700'
                      }`}
                      title={
                        showPollinationLayer
                          ? 'Masquer le calque de pollinisation'
                          : 'Afficher le calque de pollinisation (qui pollinise qui selon la distance)'
                      }
                    >
                      <Flower2 className="w-3.5 h-3.5" />
                      <span>Pollinisation</span>
                    </button>
                    {placedTrees.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          openPollinationPrint(
                            pollinationScope === 'selected' ? selectedTreeId : null,
                            pollinationScope === 'species' ? pollinationActiveSpeciesLabel : null
                          )
                        }
                        className="flex items-center gap-1 px-2 h-full border-l border-pink-200/80 text-pink-700 hover:bg-pink-100/70 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
                        title="Imprimer la liste de pollinisation (tout le verger, par espèce ou par variété)"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span className="hidden xl:inline">Impr.</span>
                      </button>
                    )}
                  </div>
                  <label
                    className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-stone-100 text-stone-700 hover:bg-stone-200 cursor-pointer transition-all h-[32px] whitespace-nowrap"
                    title={activeBgImage ? "Changer l'image de fond du plan" : "Ajouter une image de fond au plan"}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{activeBgImage ? 'Changer fond' : 'Fond de plan'}</span>
                    <input 
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file && selectedTerrainId) {
                          try {
                            let base64 = await compressImage(file, 1440, 1440, 0.65);
                            if (base64.length > 260_000) {
                              base64 = await compressImage(file, 1150, 1150, 0.54);
                            }
                            const bgDocId = `terrain_bg_${selectedTerrainId}`;
                            await fb.put('config', {
                              id: bgDocId,
                              type: 'terrain_bg',
                              terrainId: selectedTerrainId,
                              backgroundImage: base64,
                            });
                            const resetWarp = DEFAULT_BG_WARP.map((p) => ({ ...p }));
                            const { backgroundImage: _legacyBg, ...restAttrs } = selectedTerrain?.attributes || {};
                            const updatedAttributes = {
                              ...restAttrs,
                              backgroundRotation: 0,
                              backgroundScale: 1,
                              backgroundOffsetX: 0,
                              backgroundOffsetY: 0,
                              backgroundWarp: resetWarp,
                            };
                            await fb.update("config", selectedTerrainId, { attributes: updatedAttributes });
                            try {
                              localStorage.setItem(`orchard_bg_visible_${selectedTerrainId}`, 'true');
                            } catch {}
                            setBgVisible(true);
                            setBgRotation(0);
                            setBgScale(1);
                            setBgOffsetX(0);
                            setBgOffsetY(0);
                            setBgWarp(resetWarp);
                            setIsBgCalibrating(true);
                            setShowBgOutsideBounds(true);
                          } catch (error) {
                            console.error("Failed to compress background:", error);
                          } finally {
                            e.target.value = '';
                          }
                        }
                      }}
                    />
                  </label>
                  {activeBgImage && (
                    <>
                      <button
                        type="button"
                        onClick={toggleBgVisible}
                        className={`flex items-center gap-1 px-2 py-1 rounded-xl border text-xs font-semibold transition-all h-[32px] cursor-pointer whitespace-nowrap ${
                          bgVisible
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100/70'
                            : 'bg-white border-stone-200 text-stone-500 hover:bg-stone-100'
                        }`}
                        title={
                          bgVisible
                            ? "Masquer temporairement la photo de fond (sans la supprimer)"
                            : "Réafficher la photo de fond enregistrée"
                        }
                      >
                        {bgVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{bgVisible ? 'Fond ON' : 'Fond OFF'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (selectedTerrainId) {
                            if (terrainAttrSyncTimerRef.current !== null) {
                              window.clearTimeout(terrainAttrSyncTimerRef.current);
                              terrainAttrSyncTimerRef.current = null;
                            }
                            terrainAttrPatchRef.current = null;
                            if (terrainBgDoc) {
                              await fb.delete('config', terrainBgDoc.id);
                            }
                            const updatedAttributes = {
                              ...selectedTerrain?.attributes,
                              backgroundImage: undefined,
                              backgroundVisible: undefined,
                              backgroundRotation: undefined,
                              backgroundScale: undefined,
                              backgroundOffsetX: undefined,
                              backgroundOffsetY: undefined,
                              backgroundWarp: undefined,
                            };
                            await fb.update("config", selectedTerrainId, { attributes: updatedAttributes });
                            try {
                              localStorage.removeItem(`orchard_bg_visible_${selectedTerrainId}`);
                            } catch {}
                            setIsBgCalibrating(false);
                            setIsBgDragMode(false);
                            setIsBgWarpMode(false);
                          }
                        }}
                        className="h-[32px] w-[32px] flex items-center justify-center text-red-500 hover:bg-red-50 rounded-xl border border-stone-200 bg-white cursor-pointer shrink-0"
                        title="Supprimer définitivement l'image de fond"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {repositioningMeasure && (
              <div className="mb-3 px-4 py-2.5 bg-indigo-50 border border-indigo-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900 shrink-0">
                <div className="flex items-center gap-2">
                  <Crosshair className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    Cliquez sur le plan ou approchez un tronc pour déplacer le point{' '}
                    <strong>{repositioningMeasure.end === 'start' ? 'A (départ)' : 'B (arrivée)'}</strong>{' '}
                    de cette mesure (maintenez <kbd className="px-1 py-0.5 bg-white border border-indigo-200 rounded text-[10px]">Alt</kbd> pour un point libre).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRepositioningMeasure(null);
                    setActiveSnapTarget(null);
                    setMousePos(null);
                  }}
                  className="px-2.5 py-1 bg-white border border-indigo-200 rounded-lg text-indigo-700 hover:bg-indigo-100 font-medium cursor-pointer"
                >
                  Annuler
                </button>
              </div>
            )}

            {isMeasuring && !repositioningMeasure && (
              <div className="mb-3 px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900 shrink-0">
                <div className="flex items-center gap-2">
                  <Ruler className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    {measureStart
                      ? `Départ fixé${measureStart.label ? ` (${measureStart.label})` : ` (${measureStart.x}cm, ${measureStart.y}cm)`}. Visez le centre d’un arbre ou un point pour terminer (Alt : point libre sans aimant).`
                      : 'Règle active (sélection désactivée) : approchez le curseur du centre d’un arbre ou d’un repère pour l’aimanter au tronc, puis cliquez (Alt : point libre).'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {measureStart && (
                    <button
                      type="button"
                      onClick={() => setMeasureStart(null)}
                      className="px-2.5 py-1 bg-white border border-blue-200 rounded-lg text-blue-700 hover:bg-blue-100 font-medium"
                    >
                      Annuler ce tracé
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsMeasuring(false);
                      setMeasureStart(null);
                      setActiveSnapTarget(null);
                    }}
                    className="px-2.5 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
                  >
                    Terminer
                  </button>
                </div>
              </div>
            )}

            {showPollinationLayer && (
              <div className="mb-3 px-4 py-2.5 bg-pink-50/80 border border-pink-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-stone-800">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5 font-semibold text-pink-800">
                    <Flower2 className="w-4 h-4 text-pink-600 shrink-0" />
                    <span>Calque Pollinisation</span>
                  </div>
                  <div className="flex items-center bg-white rounded-lg border border-pink-200 p-0.5">
                    <button
                      type="button"
                      onClick={() => setPollinationScope('selected')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        pollinationScope === 'selected'
                          ? 'bg-pink-600 text-white'
                          : 'text-stone-600 hover:bg-pink-50'
                      }`}
                    >
                      Arbre sélectionné
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPollinationScope('species');
                        if (!pollinationSpecies && pollinationActiveSpeciesLabel) {
                          setPollinationSpecies(pollinationActiveSpeciesLabel);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        pollinationScope === 'species'
                          ? 'bg-pink-600 text-white'
                          : 'text-stone-600 hover:bg-pink-50'
                      }`}
                    >
                      Par espèce
                    </button>
                    <button
                      type="button"
                      onClick={() => setPollinationScope('all')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        pollinationScope === 'all'
                          ? 'bg-pink-600 text-white'
                          : 'text-stone-600 hover:bg-pink-50'
                      }`}
                    >
                      Tout le verger
                    </button>
                  </div>
                  {pollinationScope === 'species' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={pollinationActiveSpeciesKey}
                        onChange={(e) => {
                          const found = legendSpeciesSummary.find(
                            (s) => s.species.toLowerCase() === e.target.value
                          );
                          setPollinationSpecies(found?.species || e.target.value);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-pink-200 bg-white text-stone-800 text-[11px] font-semibold outline-none focus:ring-2 focus:ring-pink-400 cursor-pointer"
                        title="Choisir l'espèce à analyser sur le plan"
                      >
                        {[...legendSpeciesSummary]
                          .sort((a, b) => a.species.localeCompare(b.species, 'fr'))
                          .map((s) => (
                            <option key={s.species} value={s.species.toLowerCase()}>
                              {s.species} ({s.count})
                            </option>
                          ))}
                      </select>
                      {pollinationActiveSpeciesLabel && (
                        <span className="text-pink-900 font-medium">
                          {allPollinationEdges.length} lien{allPollinationEdges.length > 1 ? 's' : ''} compatible
                          {allPollinationEdges.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                  )}
                  {pollinationScope === 'selected' && !selectedTreeDetails && (
                    <span className="text-pink-800 font-medium">
                      Cliquez sur un arbre du plan pour voir qui le pollinise et qui il pollinise.
                    </span>
                  )}
                  {pollinationScope === 'selected' && selectedTreeDetails && selectedTreePollinationAnalysis && (
                    <span className="text-stone-700">
                      <strong>
                        {selectedTreeDetails.species}
                        {selectedTreeDetails.variety ? ` (${selectedTreeDetails.variety})` : ''}
                      </strong>{' '}
                      · {selectedTreePollinationAnalysis.targetProfile.fertilityLabel} ·{' '}
                      {selectedTreePollinationAnalysis.pollinatedBy.length} pollinisateur
                      {selectedTreePollinationAnalysis.pollinatedBy.length > 1 ? 's' : ''} compatible
                      {selectedTreePollinationAnalysis.pollinatedBy.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-600">
                  <div className="flex items-center gap-1.5" title="Plus l’arbre est proche de la distance optimale, plus le trait est épais">
                    <span className="inline-block w-5 h-[5px] rounded-full bg-emerald-600" />
                    <span>Optimal (≤15m)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-5 h-[3px] rounded-full bg-teal-600 opacity-85" />
                    <span>Bon (15–30m)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-5 h-[1.5px] rounded-full bg-amber-600 opacity-70" />
                    <span>Limite (30–50m)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block w-5 border-t border-dashed border-slate-400" />
                    <span>Trop loin (&gt;50m)</span>
                  </div>
                  <span className="hidden xl:inline text-stone-400">|</span>
                  <span className="text-purple-700 font-medium">Violet : Pollinise l’arbre</span>
                  <span className="text-sky-700 font-medium">Bleu : Pollinisé par l’arbre</span>
                  <span className="text-emerald-700 font-medium">Vert (↔) : Mutuel</span>
                  <button
                    type="button"
                    onClick={() =>
                      openPollinationPrint(
                        pollinationScope === 'selected' ? selectedTreeId : null,
                        pollinationScope === 'species' ? pollinationActiveSpeciesLabel : null
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-[11px] font-semibold shadow-2xs transition-colors cursor-pointer"
                    title="Imprimer la liste de pollinisation (tout le verger, par espèce ou par variété)"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimer liste</span>
                  </button>
                </div>
              </div>
            )}

            {redrawingPolygonStructureId && (() => {
              const targetStruct = structures?.find((s: any) => s.id === redrawingPolygonStructureId);
              return (
                <div className="mb-3 px-4 py-2.5 bg-amber-50 border border-amber-300 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                  <div className="flex items-center gap-2">
                    <Grid3X3 className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      <strong>Redessiner « {targetStruct?.name || 'Élément'} » en polygone d’un seul tenant :</strong>{' '}
                      {polygonDraftPoints.length === 0
                        ? 'Cliquez sommet par sommet sur le plan (ex. contour d’une maison en U).'
                        : polygonDraftPoints.length < 3
                          ? `${polygonDraftPoints.length} sommet(s) placé(s) — continuez à tracer le contour.`
                          : `${polygonDraftPoints.length} sommets — cliquez sur le 1er point vert ou sur « Terminer » pour fermer la forme.`}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-amber-200 text-amber-900 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={polygonOrthoSnap}
                        onChange={(e) => setPolygonOrthoSnap(e.target.checked)}
                        className="rounded border-amber-300 text-emerald-600"
                      />
                      <span>Angles 90°</span>
                    </label>
                    {polygonDraftPoints.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPolygonDraftPoints((prev) => prev.slice(0, -1))}
                        className="px-2.5 py-1 bg-white border border-amber-300 rounded-lg text-amber-900 hover:bg-amber-100 font-medium cursor-pointer"
                      >
                        Annuler dernier point
                      </button>
                    )}
                    {polygonDraftPoints.length >= 3 && (
                      <button
                        type="button"
                        onClick={() => void commitPolygonStructure(polygonDraftPoints)}
                        className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-semibold cursor-pointer"
                      >
                        Terminer ({polygonDraftPoints.length} pts)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRedrawingPolygonStructureId(null);
                        setPolygonDraftPoints([]);
                        setActiveSnapTarget(null);
                      }}
                      className="px-2.5 py-1 bg-amber-600 text-white rounded-lg hover:bg-amber-700 font-medium cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              );
            })()}

            {redrawingStructureId && (() => {
              const targetStruct = structures?.find((s: any) => s.id === redrawingStructureId);
              return (
                <div className="mb-3 px-4 py-2.5 bg-amber-50 border border-amber-300 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                  <div className="flex items-center gap-2">
                    <RotateCw className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      <strong>Redessiner « {targetStruct?.name || 'Élément'} » en diagonale :</strong>{' '}
                      {structureLineStart
                        ? 'Cliquez maintenant sur le point d’arrivée (aimanté aux repères et à la grille).'
                        : 'Cliquez sur le point de départ sur le plan.'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {structureLineStart && (
                      <button
                        type="button"
                        onClick={() => setStructureLineStart(null)}
                        className="px-2.5 py-1 bg-white border border-amber-300 rounded-lg text-amber-900 hover:bg-amber-100 font-medium cursor-pointer"
                      >
                        Reprendre le 1er point
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRedrawingStructureId(null);
                        setStructureLineStart(null);
                        setActiveSnapTarget(null);
                      }}
                      className="px-2.5 py-1 bg-amber-600 text-white rounded-lg hover:bg-amber-700 font-medium cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              );
            })()}

            {isAddingStructure && (() => {
              const isShadeTreeType = newStructure.type === 'shade_tree';
              const isExclusionZoneType = newStructure.type === 'exclusion_zone';
              const isCircularExclusionMode = isExclusionZoneType && structurePlacementMode === 'circle';
              const isLinearType =
                newStructure.type === 'fence' ||
                newStructure.type === 'hedge' ||
                newStructure.type === 'path';
              const isCustomShapePreset =
                newStructure.type !== 'landmark' &&
                !isShadeTreeType &&
                !isCircularExclusionMode &&
                (structurePlacementMode === 'uShape' || structurePlacementMode === 'lShape');
              const isPolygonDrawMode =
                newStructure.type !== 'landmark' && !isShadeTreeType && !isCircularExclusionMode && structurePlacementMode === 'polygon';
              const supportsComplexShapes =
                newStructure.type === 'building' ||
                newStructure.type === 'greenhouse' ||
                newStructure.type === 'path' ||
                newStructure.type === 'vegetable_garden' ||
                newStructure.type === 'water' ||
                newStructure.type === 'hedge' ||
                newStructure.type === 'exclusion_zone';
              return (
                <div className="mb-4 p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h4 className="text-sm font-medium text-emerald-800">Ajouter un élément fixe</h4>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          if (structurePlacementMode === 'twoPoints' || structurePlacementMode === 'circle') setStructurePlacementMode('point');
                          setNewStructure({
                            ...newStructure,
                            type: 'building',
                            icon: 'Home',
                            color: '#78716c',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: undefined,
                            width: newStructure.type === 'fence' ? 900 : newStructure.width,
                            height: newStructure.type === 'fence' ? 700 : newStructure.height,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'building' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <Home className="w-3.5 h-3.5" /> Bâtiment
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          if (structurePlacementMode === 'twoPoints' || structurePlacementMode === 'circle') setStructurePlacementMode('point');
                          setNewStructure({
                            ...newStructure,
                            type: 'greenhouse',
                            icon: 'Sun',
                            color: '#0284c7',
                            width: 400,
                            height: 800,
                            heightCm: 280,
                            isTranslucent: true,
                            isTunnelArch: true,
                            isCircular: undefined,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'greenhouse' ? 'bg-sky-600 border-sky-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-sky-50'}`}
                        title="Serre maraîchère / tunnel plastique translucide (~78% de lumière transmise, profil demi-cercle)"
                      >
                        <Sun className="w-3.5 h-3.5" /> Serre / Tunnel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          setStructurePlacementMode('twoPoints');
                          setNewStructure({
                            ...newStructure,
                            type: 'fence',
                            icon: 'Square',
                            color: '#44403c',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: undefined,
                            width: 400,
                            height: 15,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'fence' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <Ruler className="w-3.5 h-3.5" /> Clôture / Mur
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          setStructurePlacementMode('twoPoints');
                          setNewStructure({
                            ...newStructure,
                            type: 'hedge',
                            icon: 'Shrub',
                            color: '#15803d',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: undefined,
                            width: 400,
                            height: 80,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'hedge' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <Shrub className="w-3.5 h-3.5" /> Haie
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          if (structurePlacementMode === 'twoPoints' || structurePlacementMode === 'circle') setStructurePlacementMode('point');
                          setNewStructure({
                            ...newStructure,
                            type: 'path',
                            icon: 'Square',
                            color: '#a8a29e',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: undefined,
                            width: 350,
                            height: 140,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'path' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <Grid3X3 className="w-3.5 h-3.5" /> Allée / Terrasse
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          if (structurePlacementMode === 'twoPoints' || structurePlacementMode === 'circle') setStructurePlacementMode('point');
                          setNewStructure({
                            ...newStructure,
                            type: 'water',
                            icon: 'Droplets',
                            color: '#0284c7',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: undefined,
                            width: 200,
                            height: 200,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'water' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <Droplets className="w-3.5 h-3.5" /> Point d'eau
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          if (structurePlacementMode === 'twoPoints' || structurePlacementMode === 'circle') setStructurePlacementMode('point');
                          setNewStructure({
                            ...newStructure,
                            type: 'vegetable_garden',
                            icon: 'Sprout',
                            color: '#a16207',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: undefined,
                            width: 600,
                            height: 400,
                            heightCm: undefined,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'vegetable_garden' ? 'bg-amber-700 border-amber-700 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-amber-50'}`}
                        title="Délimiter une zone potagère (rangs de culture et bordures bois en 3D)"
                      >
                        <Sprout className="w-3.5 h-3.5" /> Zone potagère
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          setStructurePlacementMode('point');
                          setNewStructure({
                            ...newStructure,
                            type: 'landmark',
                            icon: 'MapPin',
                            color: 'transparent',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: undefined,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'landmark' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <MapIcon className="w-3.5 h-3.5" /> Repère visuel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          setStructurePlacementMode('point');
                          setShowShadeTreesLayer(true);
                          setNewStructure({
                            ...newStructure,
                            type: 'shade_tree',
                            icon: 'TreePine',
                            color: '#3f6212',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: undefined,
                            width: 600,
                            height: 600,
                            heightCm: 800,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${isShadeTreeType ? 'bg-lime-700 border-lime-700 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-lime-50'}`}
                        title="Arbre non fruitier (chêne, tilleul, érable...) faisant de l'ombre — placé hors statistiques fruitiers"
                      >
                        <TreePine className="w-3.5 h-3.5" /> Arbre d'ombrage
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          setStructurePlacementMode('circle');
                          setShowExclusionZonesLayer(true);
                          setNewStructure({
                            ...newStructure,
                            type: 'exclusion_zone',
                            icon: 'Ban',
                            color: '#dc2626',
                            isTranslucent: undefined,
                            isTunnelArch: undefined,
                            isCircular: true,
                            width: 500,
                            height: 500,
                            heightCm: undefined,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${isExclusionZoneType ? 'bg-red-600 border-red-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-red-50'}`}
                        title="Délimiter une zone (circulaire ou rectangulaire) où l'assistant ne proposera pas de nouvelles plantations"
                      >
                        <Ban className="w-3.5 h-3.5" /> Zone d'exclusion
                      </button>
                    </div>
                  </div>

                  {newStructure.type !== 'landmark' && !isShadeTreeType && (
                    <div className="flex flex-wrap items-center gap-1.5 bg-white/80 p-2 rounded-lg border border-emerald-200/80">
                      <span className="text-xs font-medium text-stone-700 mr-1">Forme / Pose :</span>
                      {isExclusionZoneType && (
                        <button
                          type="button"
                          onClick={() => {
                            setStructurePlacementMode('circle');
                            setStructureLineStart(null);
                            setPolygonDraftPoints([]);
                            const diam = Math.max(40, newStructure.width || 500);
                            setNewStructure((prev) => ({
                              ...prev,
                              isCircular: true,
                              width: diam,
                              height: diam,
                              rotation: 0,
                            }));
                          }}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            structurePlacementMode === 'circle'
                              ? 'bg-red-600 text-white'
                              : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                          }`}
                          title="Cercle d'exclusion correspondant à l'envergure d'un futur arbre"
                        >
                          Cercle / Envergure (1 clic)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setStructurePlacementMode('point');
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          setNewStructure((prev) => ({ ...prev, isCircular: false }));
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          structurePlacementMode === 'point'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        Rectangle (1 clic)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructurePlacementMode('twoPoints');
                          setStructureLineStart(null);
                          setPolygonDraftPoints([]);
                          setNewStructure((prev) => ({ ...prev, isCircular: false }));
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          structurePlacementMode === 'twoPoints'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        Diagonale (2 clics)
                      </button>
                      {supportsComplexShapes && (
                        <>
                          {!isExclusionZoneType && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setStructurePlacementMode('uShape');
                                  setStructureLineStart(null);
                                  setPolygonDraftPoints([]);
                                  if ((newStructure.width || 0) < 500 || (newStructure.height || 0) < 400) {
                                    setNewStructure((prev) => ({
                                      ...prev,
                                      width: Math.max(900, prev.width || 900),
                                      height: Math.max(700, prev.height || 700),
                                    }));
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                  structurePlacementMode === 'uShape'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                                }`}
                                title="Placer un bâtiment ou une terrasse en forme de U d’un seul tenant sans jointure"
                              >
                                Maison en U
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setStructurePlacementMode('lShape');
                                  setStructureLineStart(null);
                                  setPolygonDraftPoints([]);
                                  if ((newStructure.width || 0) < 400 || (newStructure.height || 0) < 400) {
                                    setNewStructure((prev) => ({
                                      ...prev,
                                      width: Math.max(800, prev.width || 800),
                                      height: Math.max(600, prev.height || 600),
                                    }));
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                  structurePlacementMode === 'lShape'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                                }`}
                                title="Placer un bâtiment ou une terrasse en L d’un seul tenant"
                              >
                                Forme en L
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setStructurePlacementMode('polygon');
                              setStructureLineStart(null);
                              setPolygonDraftPoints([]);
                              setNewStructure((prev) => ({ ...prev, isCircular: false }));
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                              structurePlacementMode === 'polygon'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                            }`}
                            title="Tracer les sommets un par un pour dessiner exactement la forme souhaitée"
                          >
                            Polygone libre (clic par clic)
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {newStructure.type === 'landmark' ? (
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-stone-600 mb-2">Icône du repère</label>
                        <div className="flex flex-wrap gap-2">
                          {[
                            { id: 'Home', icon: Home, label: 'Maison' },
                            { id: 'Square', icon: Square, label: 'Cabanon' },
                            { id: 'Trees', icon: Trees, label: 'Bosquet' },
                            { id: 'Flower2', icon: Flower2, label: 'Puits' },
                            { id: 'MapIcon', icon: MapIcon, label: 'Portail' },
                            { id: 'ImageIcon', icon: ImageIcon, label: 'Mur' },
                            { id: 'Shrub', icon: Shrub, label: 'Haie' },
                            { id: 'Palmtree', icon: Palmtree, label: 'Point d\'eau' }
                          ].map(item => {
                            const Icon = item.icon;
                            return (
                              <button
                                key={item.id}
                                onClick={() => setNewStructure({...newStructure, icon: item.id})}
                                className={`p-2 rounded-lg border flex flex-col items-center gap-1 transition-all ${newStructure.icon === item.id ? 'bg-emerald-100 border-emerald-300 text-emerald-700' : 'bg-white border-stone-200 text-stone-400 hover:bg-stone-50'}`}
                                title={item.label}
                              >
                                <Icon className="w-5 h-5" />
                                <span className="text-[10px]">{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Couleur</label>
                        <div className="flex flex-wrap gap-2">
                          {['#78716c', '#44403c', '#0c4a6e', '#1e3a8a', '#701a75', '#831843', '#059669', '#3f6212', '#dc2626', '#b45309'].map(c => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setNewStructure({...newStructure, color: c})}
                              className={`w-6 h-6 rounded-full border-2 ${newStructure.color === c ? 'border-emerald-500 scale-110' : 'border-transparent'}`}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-3 md:col-span-2">
                      {!isPolygonDrawMode && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {isShadeTreeType || isCircularExclusionMode ? (
                            <div className="sm:col-span-3 space-y-1.5">
                              <label className="block text-xs font-medium text-stone-600">
                                {isCircularExclusionMode
                                  ? 'Envergure circulaire réservée Ø (cm)'
                                  : 'Envergure couronne Ø (cm)'}
                              </label>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <NumericInput
                                  integer
                                  min={40}
                                  value={newStructure.width}
                                  onValueChange={(nextW) => {
                                    if (nextW !== undefined) {
                                      setNewStructure({ ...newStructure, width: nextW, height: nextW });
                                    }
                                  }}
                                  className="w-28 px-3 py-1.5 rounded-lg border border-stone-200 text-sm bg-white"
                                />
                                {[200, 300, 400, 500, 600, 800].map((presetDiam) => (
                                  <button
                                    key={presetDiam}
                                    type="button"
                                    onClick={() =>
                                      setNewStructure({
                                        ...newStructure,
                                        width: presetDiam,
                                        height: presetDiam,
                                      })
                                    }
                                    className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                                      newStructure.width === presetDiam
                                        ? isCircularExclusionMode
                                          ? 'bg-red-600 border-red-600 text-white'
                                          : 'bg-lime-700 border-lime-700 text-white'
                                        : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
                                    }`}
                                  >
                                    Ø {presetDiam / 100}m
                                  </button>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <>
                              {!(newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints') && (
                                <div>
                                  <label className="block text-xs font-medium text-stone-600 mb-1">
                                    {isCustomShapePreset
                                      ? 'Largeur ext. (cm)'
                                      : isLinearType
                                        ? 'Longueur (cm)'
                                        : 'Largeur (cm)'}
                                  </label>
                                  <NumericInput
                                    integer
                                    min={1}
                                    value={newStructure.width}
                                    onValueChange={(val) => {
                                      if (val !== undefined) {
                                        setNewStructure({ ...newStructure, width: val });
                                      }
                                    }}
                                    className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white"
                                  />
                                </div>
                              )}
                              <div>
                                <label className="block text-xs font-medium text-stone-600 mb-1">
                                  {isCustomShapePreset
                                    ? 'Profondeur ext. (cm)'
                                    : isLinearType || structurePlacementMode === 'twoPoints'
                                      ? 'Épaisseur (cm)'
                                      : 'Profondeur (cm)'}
                                </label>
                                <NumericInput
                                  integer
                                  min={1}
                                  value={newStructure.height}
                                  onValueChange={(val) => {
                                    if (val !== undefined) {
                                      setNewStructure({ ...newStructure, height: val });
                                    }
                                  }}
                                  className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white"
                                />
                              </div>
                            </>
                          )}
                          {isCustomShapePreset && (
                            <div>
                              <label className="block text-xs font-medium text-stone-600 mb-1">
                                Épaisseur ailes (cm)
                              </label>
                              <NumericInput
                                integer
                                min={40}
                                value={uShapeArmCm}
                                onValueChange={(val) => {
                                  if (val !== undefined) setUShapeArmCm(val);
                                }}
                                className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white"
                              />
                            </div>
                          )}
                          {newStructure.type !== 'landmark' && !isExclusionZoneType && (
                            <div>
                              <label className="block text-xs font-medium text-stone-600 mb-1">
                                Hauteur verticale (cm)
                              </label>
                              <NumericInput
                                integer
                                min={20}
                                allowEmpty
                                placeholder={`Auto ${getStructureDefaultHeightCm(newStructure)} cm`}
                                value={newStructure.heightCm}
                                onValueChange={(val) => {
                                  setNewStructure({ ...newStructure, heightCm: val });
                                }}
                                className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white"
                              />
                            </div>
                          )}
                          {newStructure.type !== 'landmark' &&
                            !isShadeTreeType &&
                            !isCircularExclusionMode &&
                            (structurePlacementMode === 'point' || isCustomShapePreset) && (
                            <div>
                              <label className="block text-xs font-medium text-stone-600 mb-1">Angle (°)</label>
                              <NumericInput
                                min={-180}
                                max={180}
                                value={newStructure.rotation}
                                onValueChange={(val) => {
                                  if (val !== undefined) {
                                    setNewStructure({ ...newStructure, rotation: val });
                                  }
                                }}
                                className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white font-mono"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {newStructure.type !== 'landmark' &&
                        !isShadeTreeType &&
                        !isCircularExclusionMode &&
                        (structurePlacementMode === 'point' || isCustomShapePreset) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-stone-500 mr-1">Angle rapide :</span>
                          {[-90, -45, -30, 0, 30, 45, 90, 180].map((deg) => (
                            <button
                              key={deg}
                              type="button"
                              onClick={() => setNewStructure({ ...newStructure, rotation: deg })}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer ${
                                Math.abs((newStructure.rotation || 0) - deg) < 0.2
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
                              }`}
                            >
                              {deg > 0 ? `+${deg}°` : `${deg}°`}
                            </button>
                          ))}
                        </div>
                      )}

                      {isPolygonDrawMode && (
                        <div className="flex flex-wrap items-center gap-2 bg-white px-3 py-2 rounded-lg border border-emerald-200 text-xs">
                          <label className="inline-flex items-center gap-1.5 font-medium text-stone-700 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={polygonOrthoSnap}
                              onChange={(e) => setPolygonOrthoSnap(e.target.checked)}
                              className="rounded border-stone-300 text-emerald-600"
                            />
                            <span>Angles droits 90° (ou Maj)</span>
                          </label>
                          <span className="text-stone-400">·</span>
                          <span className="font-semibold text-emerald-800">
                            {polygonDraftPoints.length} sommet{polygonDraftPoints.length > 1 ? 's' : ''}
                          </span>
                          {polygonDraftPoints.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setPolygonDraftPoints((prev) => prev.slice(0, -1))}
                              className="px-2 py-1 rounded bg-stone-100 hover:bg-stone-200 text-stone-700 font-medium cursor-pointer"
                            >
                              Annuler dernier point
                            </button>
                          )}
                          {polygonDraftPoints.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setPolygonDraftPoints([])}
                              className="px-2 py-1 rounded bg-stone-100 hover:bg-stone-200 text-stone-600 font-medium cursor-pointer"
                            >
                              Vider
                            </button>
                          )}
                          {polygonDraftPoints.length >= 3 && (
                            <button
                              type="button"
                              onClick={() => void commitPolygonStructure(polygonDraftPoints)}
                              className="ml-auto px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                            >
                              Terminer et créer ({polygonDraftPoints.length} pts)
                            </button>
                          )}
                        </div>
                      )}

                      {(newStructure.type === 'greenhouse' ||
                        resolveStructureShadowProfile(newStructure).isGreenhouseLike) && (
                        <div className="bg-sky-50/90 border border-sky-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-sky-950">
                          <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={newStructure.isTranslucent ?? true}
                              onChange={(e) =>
                                setNewStructure({
                                  ...newStructure,
                                  isTranslucent: e.target.checked,
                                  ...(e.target.checked ? {} : { isTunnelArch: false }),
                                })
                              }
                              className="rounded border-sky-300 text-sky-600"
                            />
                            <span>Plastique / vitre translucide (~78% soleil transmis)</span>
                          </label>
                          {(newStructure.isTranslucent ?? true) && (
                            <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={newStructure.isTunnelArch ?? true}
                                onChange={(e) =>
                                  setNewStructure({ ...newStructure, isTunnelArch: e.target.checked })
                                }
                                className="rounded border-sky-300 text-sky-600"
                              />
                              <span>Tunnel demi-cercle (arceaux)</span>
                            </label>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Nom de l'élément</label>
                        <input
                          type="text"
                          placeholder={
                            newStructure.type === 'greenhouse'
                              ? 'Ex: Serre maraîchère, Tunnel tomates...'
                              : isShadeTreeType
                                ? 'Ex: Chêne, Tilleul, Saule...'
                                : isExclusionZoneType
                                  ? 'Ex: Zone potager, Fosse, Parking...'
                                  : isLinearType
                                    ? 'Ex: Clôture Est, Haie...'
                                    : 'Ex: Maison, Piscine, Terrasse...'
                          }
                          value={newStructure.name}
                          onChange={e => setNewStructure({...newStructure, name: e.target.value})}
                          className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-stone-600 italic flex items-center gap-2">
                      <MousePointer2 className="w-4 h-4 shrink-0" />
                      {isPolygonDrawMode
                        ? polygonDraftPoints.length < 3
                          ? 'Cliquez chaque coin du contour sur le plan pour dessiner une forme continue sans jointures.'
                          : 'Cliquez sur le 1er point vert (ou « Terminer et créer ») pour fermer votre forme.'
                        : newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints'
                          ? structureLineStart
                            ? chainedSegmentsCount > 0
                              ? `Segment ${chainedSegmentsCount + 1} en cours depuis le point d’arrêt exact : cliquez le point suivant (Échap ou « Terminer » pour arrêter).`
                              : 'Cliquez maintenant sur le point d’arrivée sur le plan (aimanté aux extrémités des clôtures et murs).'
                            : 'Cliquez sur le point de départ, puis sur le point d’arrivée : vous pouvez enchaîner les segments exactement bout à bout.'
                          : isCustomShapePreset
                            ? 'Ajustez les dimensions, l’épaisseur des ailes et l’angle ci-dessus, puis cliquez sur le plan pour poser la forme en un seul tenant.'
                            : isShadeTreeType
                              ? 'Cliquez sur le plan (même juste à l’extérieur du terrain) pour placer cet arbre d’ombrage.'
                              : isCircularExclusionMode
                                ? 'Cliquez sur le plan pour réserver cet emplacement circulaire (ex. envergure d’un futur arbre).'
                                : 'Cliquez sur le plan pour placer l’élément.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {structurePlacementMode === 'twoPoints' && !redrawingStructureId && (
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 text-stone-700 text-xs font-medium cursor-pointer hover:bg-stone-50 select-none">
                          <input
                            type="checkbox"
                            checked={chainLinearDraw}
                            onChange={(e) => setChainLinearDraw(e.target.checked)}
                            className="w-3.5 h-3.5 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                          <span>Continuer en chaîne</span>
                        </label>
                      )}
                      {structurePlacementMode === 'twoPoints' && structureLineStart && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setStructureLineStart(null);
                              setChainedSegmentsCount(0);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-medium hover:bg-emerald-100 cursor-pointer"
                          >
                            Annuler le 1er point
                          </button>
                          {chainedSegmentsCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingStructure(false);
                                setStructureLineStart(null);
                                setChainedSegmentsCount(0);
                                setActiveSnapTarget(null);
                                setMousePos(null);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
                            >
                              Terminer ({chainedSegmentsCount})
                            </button>
                          )}
                        </>
                      )}
                      {(structurePlacementMode === 'point' || isCircularExclusionMode) && (
                        <button
                          type="button"
                          onClick={() => openSurveyForTarget({ kind: 'newStructure' })}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5" />
                          <span>Placer par cotes (bords)</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {isEditingBorderHedges && (() => {
              const activeEdge = terrainEdges[selectedBorderEdgeIndex] || terrainEdges[0];
              const edgeMaxM = activeEdge ? Math.max(0.2, Math.round((activeEdge.lengthCm / 100) * 100) / 100) : 10;
              return (
                <div className="mb-4 p-4 bg-emerald-50/90 border border-emerald-300 rounded-xl space-y-3 print:hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-emerald-950 flex items-center gap-1.5">
                        <Shrub className="w-4 h-4 text-emerald-700" />
                        <span>Bordures extérieures (Haie, Mur, Palissage)</span>
                      </h4>
                      <p className="text-xs text-emerald-800/80 mt-0.5">
                        Les mesures du terrain restent strictement des <strong>cotes intérieures</strong> : chaque haie, mur ou palissage est tracé à l’extérieur du bord. Cliquez un <strong>Côté</strong> directement sur le plan pour voir ses repères <strong>0 m → fin</strong> et sa prévisualisation en direct.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowShadowsLayer((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                          showShadowsLayer
                            ? 'bg-amber-500 border-amber-500 text-white'
                            : 'bg-white border-emerald-200 text-stone-700 hover:bg-amber-50'
                        }`}
                        title="Afficher ou masquer les ombres portées par les haies et arbres"
                      >
                        <Sun className="w-3.5 h-3.5" />
                        <span>Ombres {showShadowsLayer ? 'ON' : 'OFF'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingBorderHedges(false)}
                        className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                        title="Fermer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {activeEdge && (
                    <div className="bg-white p-3 rounded-xl border border-emerald-200/80 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold text-stone-600">Type de bordure :</span>
                        <div className="inline-flex items-center gap-1 bg-stone-100 p-0.5 rounded-lg border border-stone-200">
                          {(
                            [
                              { id: 'hedge', label: 'Haie', activeCls: 'bg-emerald-600 text-white shadow-xs' },
                              { id: 'wall', label: 'Mur', activeCls: 'bg-stone-700 text-white shadow-xs' },
                              { id: 'trellis', label: 'Palissage', activeCls: 'bg-amber-700 text-white shadow-xs' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setHedgeDraft((prev) => ({
                                  ...prev,
                                  kind: opt.id,
                                  heightCm:
                                    editingHedgeSegmentId
                                      ? prev.heightCm
                                      : opt.id === 'wall'
                                        ? '200'
                                        : opt.id === 'trellis'
                                          ? '180'
                                          : '250',
                                }))
                              }
                              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                hedgeDraft.kind === opt.id
                                  ? opt.activeCls
                                  : 'text-stone-600 hover:text-stone-900 hover:bg-white'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">Côté du terrain</label>
                        <select
                          value={activeEdge.index}
                          onChange={(e) => selectBorderEdgeForHedge(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs bg-white font-medium"
                        >
                          {terrainEdges.map((ed) => (
                            <option key={`edge-opt-${ed.index}`} value={ed.index}>
                              {ed.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">Portion couverte</label>
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setHedgeDraft((prev) => ({
                                ...prev,
                                fullSide: true,
                                startM: '0',
                                endM: edgeMaxM.toFixed(2),
                              }))
                            }
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold border cursor-pointer ${
                              hedgeDraft.fullSide
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-stone-50 border-stone-200 text-stone-600'
                            }`}
                          >
                            Tout le côté
                          </button>
                          <button
                            type="button"
                            onClick={() => setHedgeDraft((prev) => ({ ...prev, fullSide: false }))}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold border cursor-pointer ${
                              !hedgeDraft.fullSide
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-stone-50 border-stone-200 text-stone-600'
                            }`}
                          >
                            Portion (m)
                          </button>
                        </div>
                        {!hedgeDraft.fullSide && (
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-2 gap-1.5">
                              <div>
                                <span className="block text-[10px] text-stone-500 mb-0.5">Début depuis 0 m</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={hedgeDraft.startM}
                                  onChange={(e) => setHedgeDraft((prev) => ({ ...prev, startM: e.target.value }))}
                                  placeholder="Début (m)"
                                  className="w-full px-2 py-1 rounded-lg border border-stone-200 text-xs font-mono"
                                />
                              </div>
                              <div>
                                <span className="block text-[10px] text-stone-500 mb-0.5">Fin (max {edgeMaxM} m)</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={hedgeDraft.endM}
                                  onChange={(e) => setHedgeDraft((prev) => ({ ...prev, endM: e.target.value }))}
                                  placeholder="Fin (m)"
                                  className="w-full px-2 py-1 rounded-lg border border-stone-200 text-xs font-mono"
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 items-center">
                              <input
                                type="range"
                                min={0}
                                max={edgeMaxM}
                                step={0.1}
                                value={Math.max(0, Math.min(edgeMaxM, parseFloat(hedgeDraft.startM.replace(',', '.')) || 0))}
                                onChange={(e) => {
                                  const nextStart = Number(e.target.value);
                                  const curEnd = parseFloat(hedgeDraft.endM.replace(',', '.')) || edgeMaxM;
                                  setHedgeDraft((prev) => ({
                                    ...prev,
                                    startM: nextStart.toFixed(1),
                                    endM: curEnd < nextStart + 0.2 ? Math.min(edgeMaxM, nextStart + 0.5).toFixed(1) : prev.endM,
                                  }));
                                }}
                                className="w-full accent-emerald-600 cursor-pointer"
                                aria-label="Curseur début haie"
                              />
                              <input
                                type="range"
                                min={0.1}
                                max={edgeMaxM}
                                step={0.1}
                                value={Math.max(0.1, Math.min(edgeMaxM, parseFloat(hedgeDraft.endM.replace(',', '.')) || edgeMaxM))}
                                onChange={(e) => {
                                  const nextEnd = Number(e.target.value);
                                  const curStart = parseFloat(hedgeDraft.startM.replace(',', '.')) || 0;
                                  setHedgeDraft((prev) => ({
                                    ...prev,
                                    endM: nextEnd.toFixed(1),
                                    startM: curStart > nextEnd - 0.2 ? Math.max(0, nextEnd - 0.5).toFixed(1) : prev.startM,
                                  }));
                                }}
                                className="w-full accent-emerald-600 cursor-pointer"
                                aria-label="Curseur fin haie"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                          {hedgeDraft.kind === 'wall'
                            ? 'Hauteur mur (cm)'
                            : hedgeDraft.kind === 'trellis'
                              ? 'Hauteur palissage (cm)'
                              : 'Hauteur haie (cm)'}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={hedgeDraft.heightCm}
                          onChange={(e) => setHedgeDraft((prev) => ({ ...prev, heightCm: e.target.value }))}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs font-mono"
                        />
                        <div className="flex flex-wrap gap-1 mt-1">
                          {[150, 200, 250, 350, 500].map((hPreset) => (
                            <button
                              key={hPreset}
                              type="button"
                              onClick={() => setHedgeDraft((prev) => ({ ...prev, heightCm: String(hPreset) }))}
                              className="px-1.5 py-0.5 rounded bg-stone-100 hover:bg-emerald-100 text-[10px] font-medium text-stone-700 cursor-pointer"
                            >
                              {(hPreset / 100).toFixed(1)}m
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="md:col-span-2 flex flex-col justify-between gap-1.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-600 mb-1">Nom (optionnel)</label>
                          <input
                            type="text"
                            value={hedgeDraft.name}
                            onChange={(e) => setHedgeDraft((prev) => ({ ...prev, name: e.target.value }))}
                            placeholder={
                              hedgeDraft.kind === 'wall'
                                ? 'Ex: Mur pierre, Parpaing'
                                : hedgeDraft.kind === 'trellis'
                                  ? 'Ex: Palissage bois, Treillis'
                                  : 'Ex: Cyprès, Charmille'
                            }
                            className="w-full px-2 py-1.5 rounded-lg border border-stone-200 text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const parsedHeight = Math.max(30, Number(hedgeDraft.heightCm) || 200);
                              const rawStartCm = hedgeDraft.fullSide
                                ? 0
                                : Math.max(0, Math.round((parseFloat(hedgeDraft.startM.replace(',', '.')) || 0) * 100));
                              const rawEndCm = hedgeDraft.fullSide
                                ? Math.round(activeEdge.lengthCm)
                                : Math.min(
                                    Math.round(activeEdge.lengthCm),
                                    Math.round((parseFloat(hedgeDraft.endM.replace(',', '.')) || edgeMaxM) * 100)
                                  );
                              const sCm = Math.min(rawStartCm, rawEndCm);
                              const eCm = Math.max(rawStartCm, rawEndCm);
                              if (eCm - sCm < 20) return;
                              const nextSeg: BorderHedgeSegment = {
                                id: editingHedgeSegmentId || uuidv4(),
                                edgeIndex: activeEdge.index,
                                startCm: sCm,
                                endCm: eCm,
                                heightCm: parsedHeight,
                                kind: hedgeDraft.kind,
                                ...(hedgeDraft.name.trim() ? { name: hedgeDraft.name.trim() } : {}),
                              };
                              const nextList = editingHedgeSegmentId
                                ? borderHedges.map((h) => (h.id === editingHedgeSegmentId ? nextSeg : h))
                                : [...borderHedges, nextSeg];
                              await persistBorderHedges(nextList);
                              setEditingHedgeSegmentId(null);
                              setHedgeDraft((prev) => ({ ...prev, name: '' }));
                            }}
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            {editingHedgeSegmentId ? 'Mettre à jour' : 'Ajouter'}
                          </button>
                          {editingHedgeSegmentId && (
                            <button
                              type="button"
                              onClick={() => selectBorderEdgeForHedge(activeEdge.index)}
                              className="px-2 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-medium cursor-pointer"
                            >
                              Annuler
                            </button>
                          )}
                        </div>
                      </div>
                      </div>
                    </div>
                  )}

                  {borderHedges.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {borderHedges.map((seg) => {
                        const ed = terrainEdges[seg.edgeIndex];
                        const isFull = ed && seg.startCm <= 1 && Math.abs(seg.endCm - ed.lengthCm) <= 5;
                        const segKind = seg.kind === 'wall' ? 'wall' : seg.kind === 'trellis' ? 'trellis' : 'hedge';
                        const kindBadgeLabel = segKind === 'wall' ? 'Mur' : segKind === 'trellis' ? 'Palissage' : 'Haie';
                        const kindBadgeCls =
                          segKind === 'wall'
                            ? 'bg-stone-200 text-stone-800'
                            : segKind === 'trellis'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-800';
                        return (
                          <div
                            key={seg.id}
                            className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs bg-white ${
                              editingHedgeSegmentId === seg.id
                                ? 'border-emerald-600 ring-1 ring-emerald-400'
                                : segKind === 'wall'
                                  ? 'border-stone-300'
                                  : segKind === 'trellis'
                                    ? 'border-amber-300'
                                    : 'border-emerald-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBorderEdgeIndex(seg.edgeIndex);
                                setEditingHedgeSegmentId(seg.id);
                                setHedgeDraft({
                                  kind: segKind,
                                  fullSide: Boolean(isFull),
                                  startM: (seg.startCm / 100).toFixed(2),
                                  endM: (seg.endCm / 100).toFixed(2),
                                  heightCm: String(seg.heightCm),
                                  name: seg.name || '',
                                });
                              }}
                              className="text-left cursor-pointer hover:text-emerald-800 inline-flex items-center gap-1.5"
                            >
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${kindBadgeCls}`}>
                                {kindBadgeLabel}
                              </span>
                              <span className="font-semibold text-stone-800">
                                Côté {seg.edgeIndex + 1}{seg.name ? ` · ${seg.name}` : ''}
                              </span>
                              <span className="text-stone-500 font-mono text-[11px]">
                                {isFull
                                  ? 'entier'
                                  : `${(seg.startCm / 100).toFixed(1)}–${(seg.endCm / 100).toFixed(1)}m`} · H {(seg.heightCm / 100).toFixed(1)}m
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void persistBorderHedges(borderHedges.filter((h) => h.id !== seg.id))}
                              className="text-stone-400 hover:text-red-600 cursor-pointer"
                              title="Supprimer cette bordure extérieure"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {isAdvisorOpen && (
              <div className="mb-4 p-4 bg-amber-50/85 border border-amber-300 rounded-xl space-y-4 print:hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-amber-950 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-600" />
                      <span>Assistant de plantation — Où planter ?</span>
                    </h4>
                    <p className="text-xs text-amber-900/80 mt-0.5">
                      Priorité soleil &amp; ombres portées (orientation Nord {northAngle}°), hauteurs des arbres, haies extérieures et bâtiments, zones d’exclusion et pollinisation. Aucune marge minimale de bordure imposée.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAdvisorOpen(false)}
                    className="p-1.5 rounded-lg text-amber-900 hover:bg-amber-100 cursor-pointer"
                    title="Fermer l'assistant"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-white p-3 rounded-xl border border-amber-200/80">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">Espèce à planter</label>
                    <select
                      value={advisorSpec.species}
                      onChange={(e) => {
                        const nextSp = e.target.value;
                        const enc = encyclopedia?.find((x: any) => (x.name || '').toLowerCase().trim() === nextSp.toLowerCase());
                        const spCat = fruitTreeCatalog.find((s) => s.name.toLowerCase() === nextSp.toLowerCase());
                        const nextVars = getCatalogVarietyObjectsForSpecies(nextSp);
                        const firstVar = nextVars[0];
                        const firstVarPlantings = firstVar ? getVarietyPlantings(firstVar.attributes) : [];
                        const nextRs = firstVarPlantings.find((p) => (p.rootstock || '').trim())?.rootstock || firstVar?.attributes?.rootstock || '';
                        const nextSpacing = resolveVarietySpacingCm({
                          speciesSpacing: enc?.spacing ?? spCat?.spacing,
                          variety: firstVar,
                          rootstock: nextRs,
                          config,
                        });
                        setAdvisorSpec((prev) => ({
                          ...prev,
                          species: nextSp,
                          variety: '',
                          rootstock: nextRs,
                          spacingCm: nextSpacing || 400,
                          heightCmStr: '',
                          sunNeed: resolveSpeciesSunNeed(nextSp),
                        }));
                        setSelectedAdvisorRank(1);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs bg-white font-medium"
                    >
                      {fruitTreeCatalog.map((sp) => (
                        <option key={sp.name} value={sp.name}>
                          {sp.name}
                        </option>
                      ))}
                      {advisorSpec.species &&
                        !fruitTreeCatalog.some((s) => s.name.toLowerCase() === advisorSpec.species.toLowerCase()) && (
                          <option value={advisorSpec.species}>{advisorSpec.species}</option>
                        )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">Variété (optionnel)</label>
                    <select
                      value={advisorSpec.variety}
                      onChange={(e) => {
                        const nextVar = e.target.value;
                        const enc = encyclopedia?.find((x: any) => (x.name || '').toLowerCase().trim() === advisorSpec.species.toLowerCase());
                        const spCat = fruitTreeCatalog.find((s) => s.name.toLowerCase() === advisorSpec.species.toLowerCase());
                        const varObjs = getCatalogVarietyObjectsForSpecies(advisorSpec.species);
                        const varObj = nextVar
                          ? varObjs.find((v: any) => (v.value || '').toLowerCase().trim() === nextVar.toLowerCase())
                          : undefined;
                        const varPlantings = varObj ? getVarietyPlantings(varObj.attributes) : [];
                        const nextRs = varPlantings.find((p) => (p.rootstock || '').trim())?.rootstock || varObj?.attributes?.rootstock || advisorSpec.rootstock;
                        const nextSpacing = resolveVarietySpacingCm({
                          speciesSpacing: enc?.spacing ?? spCat?.spacing,
                          variety: varObj,
                          rootstock: nextRs,
                          config,
                        });
                        setAdvisorSpec((prev) => ({
                          ...prev,
                          variety: varObj?.value || nextVar,
                          rootstock: nextRs,
                          spacingCm: nextSpacing || prev.spacingCm,
                        }));
                        setSelectedAdvisorRank(1);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs bg-white"
                    >
                      <option value="">Toute variété de l'espèce</option>
                      {getCatalogVarietiesForSpecies(advisorSpec.species).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">Porte-greffe</label>
                    <select
                      value={advisorSpec.rootstock}
                      onChange={(e) => {
                        const nextRs = e.target.value;
                        const enc = encyclopedia?.find((x: any) => (x.name || '').toLowerCase().trim() === advisorSpec.species.toLowerCase());
                        const spCat = fruitTreeCatalog.find((s) => s.name.toLowerCase() === advisorSpec.species.toLowerCase());
                        const varObjs = getCatalogVarietyObjectsForSpecies(advisorSpec.species);
                        const varObj = advisorSpec.variety
                          ? varObjs.find((v: any) => (v.value || '').toLowerCase().trim() === advisorSpec.variety.toLowerCase())
                          : undefined;
                        const nextSpacing = resolveVarietySpacingCm({
                          speciesSpacing: enc?.spacing ?? spCat?.spacing,
                          variety: varObj,
                          rootstock: nextRs,
                          config,
                        });
                        setAdvisorSpec((prev) => ({
                          ...prev,
                          rootstock: nextRs,
                          spacingCm: nextSpacing || prev.spacingCm,
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs bg-white"
                    >
                      <option value="">— Auto / Standard —</option>
                      {rootstockOptions.map((rs) => (
                        <option key={rs} value={rs}>
                          {rs}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">Envergure Ø (cm)</label>
                    <NumericInput
                      integer
                      min={40}
                      value={advisorSpec.spacingCm}
                      onValueChange={(val) => {
                        if (val !== undefined) {
                          setAdvisorSpec((prev) => ({ ...prev, spacingCm: val }));
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-stone-600">Hauteur adulte (cm)</label>
                      {advisorSpec.heightCmStr && (
                        <button
                          type="button"
                          onClick={() => setAdvisorSpec((prev) => ({ ...prev, heightCmStr: '' }))}
                          className="text-[10px] font-semibold text-amber-700 hover:underline cursor-pointer"
                        >
                          Auto ({getTreeAutoHeightCm(advisorSpec.species, advisorSpec.rootstock, advisorSpec.spacingCm)})
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={advisorSpec.heightCmStr}
                      placeholder={`Auto : ${getTreeAutoHeightCm(advisorSpec.species, advisorSpec.rootstock, advisorSpec.spacingCm)} cm`}
                      onChange={(e) => setAdvisorSpec((prev) => ({ ...prev, heightCmStr: e.target.value }))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-stone-600">Soleil &amp; Priorité</label>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setAdvisorSpec((prev) => ({ ...prev, sunNeed: 'full_sun' }))}
                        className={`flex-1 px-1.5 py-1 rounded text-[10.5px] font-semibold border cursor-pointer ${
                          advisorSpec.sunNeed === 'full_sun'
                            ? 'bg-amber-500 border-amber-500 text-white'
                            : 'bg-stone-50 border-stone-200 text-stone-600'
                        }`}
                      >
                        Plein soleil
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdvisorSpec((prev) => ({ ...prev, sunNeed: 'partial_ok' }))}
                        className={`flex-1 px-1.5 py-1 rounded text-[10.5px] font-semibold border cursor-pointer ${
                          advisorSpec.sunNeed === 'partial_ok'
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-stone-50 border-stone-200 text-stone-600'
                        }`}
                      >
                        Mi-ombre OK
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-stone-600">
                      <span>Pollin.</span>
                      <input
                        type="range"
                        min={20}
                        max={95}
                        value={advisorSpec.sunPriority}
                        onChange={(e) => setAdvisorSpec((prev) => ({ ...prev, sunPriority: Number(e.target.value) }))}
                        className="flex-1 accent-amber-500 cursor-pointer"
                      />
                      <span className="font-semibold text-amber-800">Soleil {advisorSpec.sunPriority}%</span>
                    </div>
                  </div>
                </div>

                {advisorAnalysis && (
                  <div className="space-y-2">
                    {advisorAnalysis.recommendations.length === 0 ? (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>
                          Aucun emplacement libre trouvé avec cette envergure ({formatMetersLabel(advisorSpec.spacingCm)}) en dehors des zones d’exclusion et des arbres existants.
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2">
                        {advisorAnalysis.recommendations.map((rec) => {
                          const isSel = selectedAdvisorRank === rec.rank;
                          return (
                            <div
                              key={`adv-rec-${rec.rank}`}
                              onClick={() => {
                                setSelectedAdvisorRank(rec.rank);
                                centerOnPoint(rec.x, rec.y);
                              }}
                              className={`p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 bg-white ${
                                isSel
                                  ? 'border-amber-500 ring-2 ring-amber-300/70 shadow-sm'
                                  : 'border-stone-200 hover:border-amber-300'
                              }`}
                            >
                              <div>
                                <div className="flex items-center justify-between gap-1.5 mb-1">
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${
                                      rec.rank === 1
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-amber-100 text-amber-900'
                                    }`}
                                  >
                                    #{rec.rank} · {rec.score}/100
                                  </span>
                                  <span className="text-[11px] font-semibold text-amber-700 flex items-center gap-0.5">
                                    <Sun className="w-3 h-3" />
                                    {rec.sunExposurePct}%
                                  </span>
                                </div>
                                <div className="text-[10.5px] font-mono text-stone-500 mb-1">
                                  Pos {Math.round(rec.x)}×{Math.round(rec.y)} cm
                                </div>
                                {rec.bestPollinatorLabel && (
                                  <div className="text-[10.5px] font-medium text-pink-700 mb-1 truncate">
                                    Pollin. : {rec.bestPollinatorLabel}
                                    {rec.bestPollinatorDistCm !== undefined ? ` (${formatMetersLabel(rec.bestPollinatorDistCm)})` : ''}
                                  </div>
                                )}
                                <ul className="space-y-0.5 text-[10.5px] text-stone-600">
                                  {rec.reasons.slice(0, 2).map((r, ri) => (
                                    <li key={ri} className="leading-snug">• {r}</li>
                                  ))}
                                  {rec.warnings.slice(0, 1).map((w, wi) => (
                                    <li key={`w-${wi}`} className="text-amber-700 leading-snug">⚠ {w}</li>
                                  ))}
                                </ul>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePlaceTreeAtAdvisorSpot(rec.x, rec.y);
                                }}
                                className="w-full py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Poser ici
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {showShadeRiskFilter && (
                  <div className="mb-3 p-3.5 bg-gradient-to-br from-orange-50/90 via-amber-50/70 to-white border border-orange-200 rounded-xl space-y-3 print:hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-orange-950 flex items-center gap-1.5">
                          <ShieldAlert className="w-4 h-4 text-orange-600" />
                          <span>Alerte d’ombrage excessif ({placedTrees.length} fruitiers analysés)</span>
                        </h4>
                        <p className="text-xs text-orange-900/80 mt-0.5">
                          Compare l’ensoleillement réel estimé (arbres, haies, bâtiments, serres) au besoin solaire de chaque espèce pour détecter les arbres à déplacer ou dégager.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowShadowsLayer((v) => !v)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                            showShadowsLayer
                              ? 'bg-amber-500 border-amber-500 text-white'
                              : 'bg-white border-orange-200 text-stone-700 hover:bg-amber-50'
                          }`}
                        >
                          <Sun className="w-3.5 h-3.5" />
                          <span>Ombres {showShadowsLayer ? 'ON' : 'OFF'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowShadeRiskFilter(false)}
                          className="p-1 rounded-lg text-orange-800 hover:bg-orange-100 cursor-pointer"
                          title="Fermer le filtre d'alerte"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-stone-600 mr-1">Seuil d’alerte :</span>
                      {[
                        {
                          id: 'low' as const,
                          label: `Tous risques (${shadeRiskCounts.atLeastLow})`,
                          activeCls: 'bg-yellow-500 border-yellow-600 text-white',
                        },
                        {
                          id: 'moderate' as const,
                          label: `Modéré et + (${shadeRiskCounts.atLeastModerate})`,
                          activeCls: 'bg-amber-600 border-amber-700 text-white',
                        },
                        {
                          id: 'high' as const,
                          label: `Élevé & Critique (${shadeRiskCounts.atLeastHigh})`,
                          activeCls: 'bg-orange-600 border-orange-700 text-white',
                        },
                        {
                          id: 'critical' as const,
                          label: `Critique seul (${shadeRiskCounts.critical})`,
                          activeCls: 'bg-red-600 border-red-700 text-white',
                        },
                      ].map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setShadeRiskMinLevel(lvl.id)}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                            shadeRiskMinLevel === lvl.id
                              ? lvl.activeCls
                              : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>

                    {filteredShadeRiskTrees.length === 0 ? (
                      <div className="px-3 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Aucun arbre ne présente un risque d’ombre à ce niveau d’alerte.</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
                        {filteredShadeRiskTrees.map((risk) => {
                          const targetTree = placedTrees.find((t) => t.id === risk.treeId);
                          const badgeCls =
                            risk.riskLevel === 'critical'
                              ? 'bg-red-600 text-white'
                              : risk.riskLevel === 'high'
                                ? 'bg-orange-500 text-white'
                                : risk.riskLevel === 'moderate'
                                  ? 'bg-amber-400 text-stone-950'
                                  : 'bg-yellow-200 text-yellow-950';
                          const cardBorderCls =
                            risk.riskLevel === 'critical'
                              ? 'border-red-300 bg-red-50/40'
                              : risk.riskLevel === 'high'
                                ? 'border-orange-300 bg-orange-50/40'
                                : 'border-amber-200 bg-white';
                          return (
                            <div
                              key={risk.treeId}
                              className={`rounded-lg border p-2.5 text-xs flex flex-col justify-between gap-2 ${cardBorderCls}`}
                            >
                              <div className="space-y-1.5">
                                <div className="flex items-start justify-between gap-1.5">
                                  <div className="min-w-0">
                                    <div className="font-bold text-stone-900 truncate">
                                      {risk.species}
                                      {risk.variety ? ` · ${risk.variety}` : ''}
                                    </div>
                                    <div className="text-[11px] text-stone-600">
                                      Soleil : <strong>{risk.sunExposurePct}%</strong>{' '}
                                      <span className="text-stone-400">
                                        (cible ≥ {risk.recommendedMinSunPct}% · H arbre {formatMetersLabel(risk.targetHeightCm)}
                                        {risk.isHeightAuto ? ' auto' : ' manuel'})
                                      </span>
                                    </div>
                                  </div>
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${badgeCls}`}>
                                    {risk.riskLabel}
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-1 text-[10px] font-medium text-stone-600">
                                  <span className="px-1.5 py-0.5 rounded bg-white/90 border border-stone-200/80">
                                    Matin {risk.periodExposure.morningPct}%
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-white/90 border border-stone-200/80">
                                    Midi {risk.periodExposure.noonPct}%
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-white/90 border border-stone-200/80">
                                    Ap.-midi {risk.periodExposure.afternoonPct}%
                                  </span>
                                </div>
                                <p className="text-[11px] text-stone-800 leading-snug bg-white/80 rounded-md px-2 py-1.5 border border-stone-200/70">
                                  <span className="font-semibold text-stone-900">Raison : </span>
                                  {risk.reasonSummary}
                                </p>
                                {risk.mainSources.length > 0 && (
                                  <div className="text-[10.5px] text-stone-600 space-y-0.5">
                                    {risk.mainSources.slice(0, 3).map((s) => (
                                      <div key={s.id} className="flex items-center justify-between gap-1.5">
                                        <span className="truncate">
                                          • {s.label} (H {formatMetersLabel(s.heightCm)} · à {formatMetersLabel(s.distanceCm)}
                                          {s.isTranslucent ? ' · translucide' : ''})
                                        </span>
                                        <span className="font-mono font-semibold text-stone-800 shrink-0">
                                          -{s.contributionPct}%
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                              {targetTree && (
                                <div className="flex items-center gap-1.5 pt-1 border-t border-stone-200/70">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedTreeId(targetTree.id);
                                      setIsAddingTree(false);
                                      setIsEditingTree(false);
                                      centerOnTree(targetTree);
                                    }}
                                    className="flex-1 px-2 py-1 rounded bg-white hover:bg-stone-100 border border-stone-200 text-stone-800 font-semibold text-[11px] cursor-pointer"
                                  >
                                    Voir sur le plan
                                  </button>
                                  {!targetTree.isLocked && !isPlanLocked && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedTreeId(targetTree.id);
                                        setIsAddingTree(false);
                                        setIsEditingTree(false);
                                        setIsMovingTree(true);
                                        centerOnTree(targetTree);
                                      }}
                                      className="flex-1 px-2 py-1 rounded bg-orange-600 hover:bg-orange-700 text-white font-semibold text-[11px] cursor-pointer"
                                    >
                                      Déplacer l’arbre
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

            {activeSimTree && simTreesImpact && (() => {
              const activeSelfSun = simTreesImpact.perSimSun[activeSimTree.id] || {
                sunExposurePct: 100,
                deficitVsFullSunPct: 0,
              };
              const activeIndex = simTrees.findIndex((t) => t.id === activeSimTree.id);
              const spawnSimulatedTree = (duplicateActive: boolean) => {
                const newId = uuidv4();
                const nextNum = simTrees.length + 1;
                const offsetStep = 220 + ((simTrees.length % 3) * 80);
                const rawX = Math.round((activeSimTree?.x ?? (terrainBounds.minX + terrainBounds.maxX) / 2) + offsetStep);
                const rawY = Math.round((activeSimTree?.y ?? (terrainBounds.minY + terrainBounds.maxY) / 2) + (simTrees.length % 2 === 0 ? 120 : -120));
                const clampedX = Math.max(terrainBounds.minX + 60, Math.min(terrainBounds.maxX - 60, rawX));
                const clampedY = Math.max(terrainBounds.minY + 60, Math.min(terrainBounds.maxY - 60, rawY));
                const baseLabel = duplicateActive
                  ? activeSimTree.name.trim().replace(/\s+\d+$/, '') || 'Arbre simulé'
                  : 'Arbre simulé';
                const created: SimulatedTreeSpec = {
                  id: newId,
                  name: `${baseLabel} ${nextNum}`,
                  x: clampedX,
                  y: clampedY,
                  spacingCm: duplicateActive ? activeSimTree.spacingCm : 500,
                  heightCm: duplicateActive ? activeSimTree.heightCm : 600,
                };
                setSimTrees((prev) => [...prev, created]);
                setSelectedSimTreeId(newId);
              };
              const removeSimulatedTree = (targetId: string) => {
                setSimTrees((prev) => {
                  const next = prev.filter((item) => item.id !== targetId);
                  if (selectedSimTreeId === targetId) {
                    setSelectedSimTreeId(next[0]?.id ?? null);
                  }
                  if (next.length === 0) {
                    setDraggingSimTreeId(null);
                    setSimClickMode('move');
                    simTreeDragOffsetRef.current = null;
                  }
                  return next;
                });
              };
              const fixSimTreeList = async (itemsToFix: SimulatedTreeSpec[]) => {
                if (!selectedTerrainId || itemsToFix.length === 0) return;
                for (const item of itemsToFix) {
                  await fb.add('structures', {
                    id: uuidv4(),
                    terrainId: selectedTerrainId,
                    name: item.name.trim() || "Arbre d'ombrage",
                    type: 'shade_tree',
                    positions: [{ x: Math.round(item.x), y: Math.round(item.y) }],
                    width: Math.max(40, item.spacingCm),
                    height: Math.max(40, item.spacingCm),
                    heightCm: Math.max(40, item.heightCm),
                    rotation: 0,
                    color: '#3f6212',
                    icon: 'TreePine',
                  });
                }
                setShowShadeTreesLayer(true);
                if (itemsToFix.length >= simTrees.length) {
                  clearSimTrees();
                } else {
                  const fixedIds = new Set(itemsToFix.map((i) => i.id));
                  setSimTrees((prev) => {
                    const next = prev.filter((i) => !fixedIds.has(i.id));
                    setSelectedSimTreeId(next[0]?.id ?? null);
                    return next;
                  });
                }
              };

              return (
              <div className="mb-3 p-3.5 bg-gradient-to-br from-violet-50/90 via-white to-emerald-50/60 border border-violet-200 rounded-xl space-y-3 print:hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-violet-950 flex items-center gap-1.5">
                      <TreePine className="w-4 h-4 text-violet-600" />
                      <span>
                        Simulation d’ombrage — {simTrees.length > 1 ? `${simTrees.length} arbres libres` : 'Arbre libre (hors catalogue)'}
                      </span>
                    </h4>
                    <p className="text-xs text-violet-900/80 mt-0.5">
                      Glissez n’importe quel cercle violet sur le plan, ajoutez plusieurs arbres pour cumuler leurs ombres (Matin, Midi, Après-midi) et ajustez chaque gabarit ci-dessous.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => spawnSimulatedTree(false)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
                      title="Ajouter un nouvel arbre simulé sur le plan"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ajouter un arbre</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => spawnSimulatedTree(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-violet-200 hover:bg-violet-50 text-violet-800 text-xs font-semibold cursor-pointer"
                      title="Dupliquer l'arbre sélectionné avec les mêmes dimensions"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Dupliquer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSimClickMode((m) => (m === 'move' ? 'add' : 'move'))}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        simClickMode === 'add'
                          ? 'bg-violet-700 border-violet-700 text-white'
                          : 'bg-white border-violet-200 text-violet-900 hover:bg-violet-50'
                      }`}
                      title="Choisir l'action au clic dans le vide sur le plan : déplacer l'arbre sélectionné ou poser un nouvel arbre"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Clic plan : {simClickMode === 'add' ? '+ Poser' : 'Déplacer'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowShadowsLayer((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        showShadowsLayer
                          ? 'bg-amber-500 border-amber-500 text-white'
                          : 'bg-white border-violet-200 text-stone-700 hover:bg-violet-50'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      <span>Ombres existantes {showShadowsLayer ? 'ON' : 'OFF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fixSimTreeList([activeSimTree])}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
                      title="Enregistrer l'arbre sélectionné sur le plan comme arbre d'ombrage fixe"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{simTrees.length > 1 ? `Fixer #${activeIndex + 1}` : 'Fixer sur le plan'}</span>
                    </button>
                    {simTrees.length > 1 && (
                      <button
                        type="button"
                        onClick={() => fixSimTreeList(simTrees)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer shadow-xs"
                        title="Enregistrer tous les arbres simulés comme arbres d'ombrage fixes"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Tout fixer ({simTrees.length})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearSimTrees}
                      className="p-1 rounded-lg text-violet-900 hover:bg-violet-100 cursor-pointer"
                      title="Fermer la simulation"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Simulated trees selector strip */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {simTrees.map((st, idx) => {
                    const isActive = st.id === activeSimTree.id;
                    const sunInfo = simTreesImpact.perSimSun[st.id];
                    return (
                      <div
                        key={st.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border pl-2.5 pr-1.5 py-1 text-xs transition-all ${
                          isActive
                            ? 'bg-violet-600 border-violet-600 text-white shadow-xs'
                            : 'bg-white border-violet-200 text-violet-950 hover:bg-violet-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedSimTreeId(st.id)}
                          className="inline-flex items-center gap-1.5 cursor-pointer text-left"
                        >
                          <span className={`font-bold ${isActive ? 'text-violet-100' : 'text-violet-700'}`}>
                            #{idx + 1}
                          </span>
                          <span className="font-semibold truncate max-w-[140px]">
                            {st.name || `Arbre ${idx + 1}`}
                          </span>
                          <span className={`text-[10px] font-mono ${isActive ? 'text-violet-100' : 'text-stone-500'}`}>
                            Ø{formatMetersLabel(st.spacingCm)}·H{formatMetersLabel(st.heightCm)}
                            {sunInfo ? `·☀${sunInfo.sunExposurePct}%` : ''}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSimulatedTree(st.id)}
                          className={`p-0.5 rounded cursor-pointer ${
                            isActive ? 'hover:bg-violet-500 text-violet-100' : 'hover:bg-violet-100 text-stone-400 hover:text-red-600'
                          }`}
                          title="Retirer cet arbre simulé"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-stone-600 mr-1">
                    Gabarits (#{activeIndex + 1}) :
                  </span>
                  {[
                    { label: 'Fruitier nain (Ø 2,5m · H 2,5m)', spacingCm: 250, heightCm: 250 },
                    { label: 'Fruitier moyen (Ø 4m · H 4m)', spacingCm: 400, heightCm: 400 },
                    { label: 'Grand fruitier (Ø 6m · H 6m)', spacingCm: 600, heightCm: 600 },
                    { label: "Arbre d'ombrage (Ø 8m · H 9m)", spacingCm: 800, heightCm: 900 },
                    { label: 'Grand arbre (Ø 10m · H 12m)', spacingCm: 1000, heightCm: 1200 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setSimTrees((prev) =>
                          prev.map((item) =>
                            item.id === activeSimTree.id
                              ? { ...item, spacingCm: preset.spacingCm, heightCm: preset.heightCm }
                              : item
                          )
                        )
                      }
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                        activeSimTree.spacingCm === preset.spacingCm && activeSimTree.heightCm === preset.heightCm
                          ? 'bg-violet-600 border-violet-600 text-white'
                          : 'bg-white border-violet-200 text-violet-900 hover:bg-violet-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-white p-3 rounded-xl border border-violet-200/80">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                      Nom affiché (#{activeIndex + 1})
                    </label>
                    <input
                      type="text"
                      value={activeSimTree.name}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setSimTrees((prev) =>
                          prev.map((item) => (item.id === activeSimTree.id ? { ...item, name: nextName } : item))
                        );
                      }}
                      placeholder="Ex. Tilleul, Chêne, Noyer..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-stone-600">Envergure Ø (cm)</label>
                      <span className="text-[10px] font-mono text-stone-500">{formatMetersLabel(activeSimTree.spacingCm)}</span>
                    </div>
                    <NumericInput
                      integer
                      min={40}
                      value={activeSimTree.spacingCm}
                      onValueChange={(val) => {
                        if (val !== undefined) {
                          setSimTrees((prev) =>
                            prev.map((item) => (item.id === activeSimTree.id ? { ...item, spacingCm: val } : item))
                          );
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs font-mono outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-stone-600">Hauteur (cm)</label>
                      <span className="text-[10px] font-mono text-stone-500">{formatMetersLabel(activeSimTree.heightCm)}</span>
                    </div>
                    <NumericInput
                      integer
                      min={40}
                      value={activeSimTree.heightCm}
                      onValueChange={(val) => {
                        if (val !== undefined) {
                          setSimTrees((prev) =>
                            prev.map((item) => (item.id === activeSimTree.id ? { ...item, heightCm: val } : item))
                          );
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 text-xs font-mono outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                  <div className="flex flex-col justify-center bg-violet-50/70 border border-violet-100 rounded-lg px-2.5 py-1.5 text-xs">
                    <div className="font-semibold text-violet-950">
                      ☀ Soleil (#{activeIndex + 1}) : {activeSelfSun.sunExposurePct}%
                    </div>
                    <div className="text-[11px] text-violet-800">
                      Déficit plein soleil :{' '}
                      <strong>
                        {activeSelfSun.deficitVsFullSunPct > 0
                          ? `-${activeSelfSun.deficitVsFullSunPct}%`
                          : '0%'}
                      </strong>
                    </div>
                    <div className="text-[10px] font-mono text-stone-500 mt-0.5">
                      Pos : {Math.round(activeSimTree.x)} × {Math.round(activeSimTree.y)} cm
                    </div>
                  </div>
                </div>

                {simTreesImpact.affectedTrees.length === 0 ? (
                  <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Aucun fruitier existant n’est significativement ombré par {simTrees.length > 1 ? 'ces arbres simulés' : 'cet arbre'} (&lt; 3%).
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-violet-950">
                      Fruitiers impactés par l’ombre {simTrees.length > 1 ? 'cumulée' : 'de cet arbre'} ({simTreesImpact.affectedTrees.length}) :
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                      {simTreesImpact.affectedTrees.map((imp) => {
                        const targetTree = placedTrees.find((t: any) => t.id === imp.treeId);
                        return (
                          <div
                            key={`sim-imp-${imp.treeId}`}
                            className={`rounded-lg border px-2.5 py-2 text-xs flex items-center justify-between gap-2 ${
                              imp.becomesRisky
                                ? 'bg-red-50 border-red-200 text-red-900'
                                : 'bg-white border-violet-200 text-stone-800'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-semibold truncate">{imp.label}</div>
                              <div className="text-[11px]">
                                Ombre ajoutée : <strong>-{imp.addedShadePct}%</strong> · Soleil{' '}
                                <span className="font-mono">
                                  {imp.beforeSunPct}% → <strong>{imp.afterSunPct}%</strong>
                                </span>
                              </div>
                              {simTrees.length > 1 && imp.sources && imp.sources.length > 0 && (
                                <div className="text-[10px] text-violet-700 truncate">
                                  Par : {imp.sources.join(', ')}
                                </div>
                              )}
                              {imp.becomesRisky && (
                                <div className="text-[10px] font-semibold text-red-700">
                                  ⚠ Passe sous la cible ({imp.recommendedMinSunPct}%)
                                </div>
                              )}
                            </div>
                            {targetTree && (
                              <button
                                type="button"
                                onClick={() => centerOnTree(targetTree)}
                                className="px-2 py-1 rounded border border-stone-200 bg-white hover:bg-stone-50 text-[11px] font-semibold text-stone-700 shrink-0 cursor-pointer"
                              >
                                Voir
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
              );
            })()}

            {toolMode === 'select' &&
              selectedTreeDetails &&
              selectedTreeDetails.positionX !== undefined &&
              selectedTreeShadowFocusAnalysis &&
              !isAddingTree &&
              !isMovingTree &&
              !isCopyingTree && (
                <div
                  className={`mb-2.5 px-3 py-2 rounded-xl border text-xs print:hidden transition-colors ${
                    selectedTreeShadowFocus !== 'none'
                      ? 'bg-gradient-to-r from-violet-50/90 via-white to-amber-50/80 border-violet-200 space-y-1.5'
                      : 'bg-white border-stone-200 flex flex-wrap items-center justify-between gap-2'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Sun className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                      <span className="font-semibold text-stone-800 truncate">
                        Ombres de «{' '}
                        {selectedTreeDetails.variety
                          ? `${selectedTreeDetails.species} · ${selectedTreeDetails.variety}`
                          : selectedTreeDetails.species}
                        {' '}»
                      </span>
                      <span className="text-[11px] text-stone-500 whitespace-nowrap">
                        (H {formatMetersLabel(selectedTreeShadowFocusAnalysis.targetHeightCm)} ·{' '}
                        {selectedTreeShadowFocusAnalysis.sunExposurePct}% soleil)
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          { id: 'none', label: 'Masquer', activeCls: 'bg-stone-700 border-stone-700 text-white' },
                          { id: 'cast', label: 'Ombre qu’il porte', activeCls: 'bg-violet-600 border-violet-600 text-white' },
                          { id: 'received', label: 'Ombre des autres', activeCls: 'bg-amber-600 border-amber-600 text-white' },
                          { id: 'both', label: 'Les deux', activeCls: 'bg-indigo-600 border-indigo-600 text-white' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSelectedTreeShadowFocus(opt.id)}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                            selectedTreeShadowFocus === opt.id
                              ? opt.activeCls
                              : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {selectedTreeShadowFocus !== 'none' && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-700 pt-1 border-t border-violet-200/70">
                      {(selectedTreeShadowFocus === 'cast' || selectedTreeShadowFocus === 'both') && (
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-violet-600 inline-block shrink-0" />
                          <span>
                            <strong>Ombre portée :</strong>{' '}
                            {selectedTreeShadowFocusAnalysis.affectedTreesByCast.length > 0
                              ? selectedTreeShadowFocusAnalysis.affectedTreesByCast
                                  .slice(0, 3)
                                  .map((imp) => `${imp.label} (-${imp.shadeImpactPct}%)`)
                                  .join(', ')
                              : "n'ombre aucun autre fruitier"}
                          </span>
                        </div>
                      )}
                      {(selectedTreeShadowFocus === 'received' || selectedTreeShadowFocus === 'both') && (
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block shrink-0" />
                          <span>
                            <strong>Ombres reçues :</strong>{' '}
                            {selectedTreeShadowFocusAnalysis.receivedSources.length > 0
                              ? selectedTreeShadowFocusAnalysis.receivedSources
                                  .slice(0, 3)
                                  .map((s) => `${s.label} (-${s.contributionPct}%)`)
                                  .join(', ')
                              : 'aucune ombre portée sur cet arbre (100% soleil)'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

            <div className="print:block hidden mb-8">
              <h1 className="text-2xl font-serif font-bold text-stone-900 mb-2">Plan du Verger: {selectedTerrain?.value}</h1>
              <p className="text-stone-500 text-sm">Généré le {new Date().toLocaleDateString()}</p>
            </div>

            {(() => {
              const { widthCm: terrainWidthCm, heightCm: terrainHeightCm } = getTerrainDimensionsCm();
              const canvasW = terrainWidthCm * zoom;
              const canvasH = terrainHeightCm * zoom;
              const rulerSteps = [50, 100, 200, 500, 1000, 2000, 5000];
              const rulerStepCm = rulerSteps.find((s) => s * zoom >= 56) || 5000;
              const scaleBarCm = rulerSteps.find((s) => s * zoom >= 56 && s * zoom <= 140) || rulerSteps.find((s) => s * zoom >= 44) || 1000;
              const scaleBarPx = Math.max(36, Math.min(150, Math.round(scaleBarCm * zoom)));
              const formatTickLabel = (cm: number) => (cm === 0 ? '0' : cm >= 100 ? `${cm / 100}m` : `${cm}cm`);
              const hasBgImage = Boolean(activeBgImage) && bgVisible;
              const isPolygonTerrain =
                selectedTerrain?.attributes?.shape === 'polygon' &&
                Array.isArray(selectedTerrain.attributes?.points) &&
                selectedTerrain.attributes.points.length >= 3;
              const minorGridCm = selectedTerrain?.attributes?.scale || 100;
              const majorGridCm = minorGridCm < 100 ? 100 : 500;
              const showMinorGrid = showGrid && minorGridCm * zoom >= 6;
              const showMajorGrid = showGrid && majorGridCm * zoom >= 8;

              const xTicks: number[] = [];
              for (let x = 0; x <= terrainWidthCm; x += rulerStepCm) xTicks.push(x);
              const yTicks: number[] = [];
              for (let y = 0; y <= terrainHeightCm; y += rulerStepCm) yTicks.push(y);

              return (
            <div
              className={`relative rounded-xl border border-stone-200 bg-stone-100 overflow-hidden print:border-none print:rounded-none print:overflow-visible ${
                isPlanFullscreen ? 'flex-1 min-h-0 flex flex-col' : ''
              }`}
            >
              {/* Interactive Fixed Compass */}
              {(() => {
                const rad = (northAngle * Math.PI) / 180;
                const labelX = 20 + 14.5 * Math.sin(rad);
                const labelY = 20 - 14.5 * Math.cos(rad);
                const getNorthPositionHint = (deg: number) => {
                  const d = ((deg % 360) + 360) % 360;
                  if (d < 23 || d >= 338) return 'Nord en haut du plan';
                  if (d < 68) return 'Nord en haut à droite';
                  if (d < 113) return 'Nord à droite du plan';
                  if (d < 158) return 'Nord en bas à droite';
                  if (d < 203) return 'Nord en bas du plan';
                  if (d < 248) return 'Nord en bas à gauche';
                  if (d < 293) return 'Nord à gauche du plan';
                  return 'Nord en haut à gauche';
                };

                return (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsCompassOpen((v) => !v);
                      }}
                      className={`absolute top-7 right-3 z-20 flex flex-col items-center bg-white/92 backdrop-blur-sm p-1 rounded-full shadow-sm border transition-all cursor-pointer select-none hover:scale-105 print:top-2 print:right-2 print:pointer-events-none ${
                        isCompassOpen ? 'border-emerald-500 ring-2 ring-emerald-200' : 'border-stone-200/90 hover:border-emerald-400'
                      }`}
                      title={`Orientation du Nord : ${northAngle}° (${getNorthPositionHint(northAngle)}) — Cliquer pour orienter`}
                      aria-label="Orienter la boussole du Nord"
                    >
                      <svg width="42" height="42" viewBox="0 0 40 40" aria-hidden="true">
                        <circle cx="20" cy="20" r="18" fill="none" stroke="#e7e5e4" strokeWidth="1" />
                        <line x1="20" y1="2" x2="20" y2="4.5" stroke="#d6d3d1" strokeWidth="1" />
                        <line x1="38" y1="20" x2="35.5" y2="20" stroke="#d6d3d1" strokeWidth="1" />
                        <line x1="20" y1="38" x2="20" y2="35.5" stroke="#d6d3d1" strokeWidth="1" />
                        <line x1="2" y1="20" x2="4.5" y2="20" stroke="#d6d3d1" strokeWidth="1" />
                        <g transform={`rotate(${northAngle} 20 20)`}>
                          <polygon points="20,9.5 23.2,20 20,18.2 16.8,20" fill="#dc2626" />
                          <polygon points="20,30.5 23.2,20 20,21.8 16.8,20" fill="#a8a29e" />
                          <circle cx="20" cy="20" r="1.8" fill="#44403c" />
                        </g>
                        <text
                          x={labelX}
                          y={labelY}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="7.5"
                          fontWeight="800"
                          fill="#dc2626"
                        >
                          N
                        </text>
                      </svg>
                      {northAngle !== 0 && (
                        <span className="text-[8.5px] font-mono font-bold text-stone-600 -mt-1 pb-0.5 leading-none">
                          {northAngle}°
                        </span>
                      )}
                    </button>

                    {isCompassOpen && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute top-20 right-3 z-30 w-64 bg-white rounded-2xl shadow-xl border border-stone-200 p-3.5 text-xs text-stone-700 print:hidden"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <div className="flex items-center gap-1.5 font-semibold text-stone-800">
                            <Compass className="w-3.5 h-3.5 text-red-600" />
                            <span>Orientation du Nord</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsCompassOpen(false)}
                            className="p-1 rounded-lg hover:bg-stone-100 text-stone-400 hover:text-stone-600 cursor-pointer"
                            title="Fermer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <p className="text-[11px] text-emerald-700 font-medium bg-emerald-50 border border-emerald-100 rounded-lg px-2 py-1 mb-2.5 text-center">
                          {getNorthPositionHint(northAngle)} ({northAngle}°)
                        </p>

                        <div className="flex items-center gap-2 mb-2.5">
                          <input
                            type="range"
                            min={0}
                            max={359}
                            step={1}
                            value={northAngle}
                            onChange={(e) => setNorthAngle(Number(e.target.value))}
                            onPointerUp={() => persistNorthAngle(northAngle)}
                            className="flex-1 accent-red-600 cursor-pointer"
                            aria-label="Angle du Nord en degrés"
                          />
                          <div className="flex items-center border border-stone-200 rounded-lg px-1.5 py-0.5 bg-stone-50">
                            <NumericInput
                              integer
                              min={0}
                              max={359}
                              value={northAngle}
                              onValueChange={(val) => {
                                if (val !== undefined) {
                                  persistNorthAngle(val);
                                }
                              }}
                              className="w-9 text-right bg-transparent outline-none font-mono font-semibold text-stone-800"
                              aria-label="Valeur exacte en degrés"
                            />
                            <span className="text-stone-400 ml-0.5">°</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-1 mb-2">
                          {[
                            { label: 'Haut', deg: 0 },
                            { label: 'Droite', deg: 90 },
                            { label: 'Bas', deg: 180 },
                            { label: 'Gauche', deg: 270 },
                          ].map((preset) => (
                            <button
                              key={preset.deg}
                              type="button"
                              onClick={() => persistNorthAngle(preset.deg)}
                              className={`px-1.5 py-1 rounded-lg border text-[10px] font-semibold transition-colors cursor-pointer ${
                                northAngle === preset.deg
                                  ? 'bg-red-600 border-red-600 text-white'
                                  : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-stone-100">
                          <button
                            type="button"
                            onClick={() => persistNorthAngle(northAngle - 15)}
                            className="flex-1 px-2 py-1 rounded-lg bg-stone-50 hover:bg-stone-100 border border-stone-200 text-[11px] font-semibold text-stone-600 cursor-pointer"
                          >
                            -15°
                          </button>
                          <button
                            type="button"
                            onClick={() => persistNorthAngle(0)}
                            className="px-2 py-1 rounded-lg hover:bg-stone-100 text-[11px] font-medium text-stone-500 cursor-pointer"
                            title="Réinitialiser à 0°"
                          >
                            0°
                          </button>
                          <button
                            type="button"
                            onClick={() => persistNorthAngle(northAngle + 15)}
                            className="flex-1 px-2 py-1 rounded-lg bg-stone-50 hover:bg-stone-100 border border-stone-200 text-[11px] font-semibold text-stone-600 cursor-pointer"
                          >
                            +15°
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              {/* Fixed Graphic Scale Bar */}
              <div className="absolute bottom-3 left-8 z-20 bg-white/90 backdrop-blur-sm px-2.5 py-1.5 rounded-lg border border-stone-200/90 shadow-xs pointer-events-none select-none print:bottom-2 print:left-2">
                <div className="flex items-center justify-between text-[9px] font-mono font-semibold text-stone-600 mb-0.5" style={{ width: scaleBarPx }}>
                  <span>0</span>
                  <span>{formatTickLabel(scaleBarCm)}</span>
                </div>
                <div className="flex h-1.5 rounded-xs overflow-hidden border border-stone-700/80" style={{ width: scaleBarPx }}>
                  <div className="w-1/2 h-full bg-stone-800" />
                  <div className="w-1/2 h-full bg-emerald-500/80" />
                </div>
              </div>

              {/* Background Opacity & Calibration Control (when background image is active) */}
              {hasBgImage && (
                <>
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-7 left-8 z-20 flex items-center gap-2 bg-white/94 backdrop-blur-sm px-2.5 py-1 rounded-xl border border-stone-200/90 shadow-xs text-[11px] font-semibold text-stone-700 print:hidden"
                  >
                    <ImageIcon className="w-3 h-3 text-stone-500 shrink-0" />
                    <span className="hidden sm:inline text-[10px] text-stone-500">Fond</span>
                    <input
                      type="range"
                      min={0.15}
                      max={1}
                      step={0.05}
                      value={bgOpacity}
                      onChange={(e) => setBgOpacity(parseFloat(e.target.value))}
                      onPointerUp={() => {
                        if (selectedTerrainId) {
                          scheduleTerrainAttrPatch(selectedTerrainId, { backgroundOpacity: bgOpacity });
                        }
                      }}
                      className="w-16 accent-emerald-600 cursor-pointer"
                      aria-label="Opacité de l'image de fond"
                      title="Ajuster la transparence du fond de plan"
                    />
                    <span className="text-[10px] font-mono tabular-nums w-7 text-right">{Math.round(bgOpacity * 100)}%</span>
                    <div className="h-3.5 w-px bg-stone-200" />
                    <button
                      type="button"
                      onClick={() => {
                        setIsBgCalibrating((v) => {
                          const next = !v;
                          if (!next) {
                            setIsBgDragMode(false);
                            setIsBgWarpMode(false);
                            void flushPendingTerrainAttrPatch();
                          }
                          return next;
                        });
                      }}
                      className={`flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                        isBgCalibrating
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'bg-stone-100 hover:bg-stone-200 text-stone-700'
                      }`}
                      title="Orienter, redimensionner et aligner la photo sur les limites du terrain"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>Caler</span>
                    </button>
                    <button
                      type="button"
                      onClick={toggleBgVisible}
                      className="p-1 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-100 transition-colors cursor-pointer"
                      title="Masquer temporairement la photo (sans la supprimer)"
                    >
                      <EyeOff className="w-3 h-3" />
                    </button>
                  </div>

                  {isBgCalibrating && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute top-16 left-8 z-30 w-72 max-w-[calc(100vw-48px)] bg-white/97 backdrop-blur-md rounded-2xl shadow-xl border border-stone-200 p-3.5 text-xs text-stone-700 space-y-3 print:hidden max-h-[65vh] overflow-y-auto"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-stone-800">
                          <RotateCw className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Caler la photo de fond</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const resetWarp = DEFAULT_BG_WARP.map((p) => ({ ...p }));
                              setBgRotation(0);
                              setBgScale(1);
                              setBgOffsetX(0);
                              setBgOffsetY(0);
                              setBgWarp(resetWarp);
                              persistBgCalibration({ rotation: 0, scale: 1, offsetX: 0, offsetY: 0, warp: resetWarp });
                            }}
                            className="px-1.5 py-0.5 rounded-md hover:bg-stone-100 text-[10.5px] font-medium text-stone-500 cursor-pointer"
                            title="Réinitialiser rotation, échelle, position et perspective"
                          >
                            Réinit.
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsBgCalibrating(false);
                              setIsBgDragMode(false);
                              setIsBgWarpMode(false);
                              void flushPendingTerrainAttrPatch();
                            }}
                            className="p-1 rounded-lg hover:bg-stone-100 text-stone-400 hover:text-stone-600 cursor-pointer"
                            title="Fermer (la photo sera découpée aux limites du terrain)"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsBgDragMode((v) => {
                              const next = !v;
                              if (next) setIsBgWarpMode(false);
                              return next;
                            });
                          }}
                          className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                            isBgDragMode
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                              : 'bg-emerald-50/70 border-emerald-200 text-emerald-800 hover:bg-emerald-100/70'
                          }`}
                        >
                          <Hand className="w-3.5 h-3.5" />
                          <span>
                            {isBgDragMode
                              ? 'Glisser sur le plan actif (cliquez pour quitter)'
                              : 'Glisser la photo directement sur le plan'}
                          </span>
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsBgWarpMode((v) => {
                                const next = !v;
                                if (next) setIsBgDragMode(false);
                                return next;
                              });
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                              isBgWarpMode
                                ? 'bg-amber-600 border-amber-600 text-white shadow-xs'
                                : 'bg-amber-50/80 border-amber-200 text-amber-900 hover:bg-amber-100/80'
                            }`}
                            title="Déformer indépendamment chacun des 4 coins (rattraper la perspective / bâtiments)"
                          >
                            <Crosshair className="w-3.5 h-3.5" />
                            <span>
                              {isBgWarpMode ? '4 coins actifs (glissez sur le plan)' : 'Ajuster 4 coins (perspective)'}
                            </span>
                          </button>
                          {bgWarp.some((p) => Math.abs(p.dx) > 1e-4 || Math.abs(p.dy) > 1e-4) && (
                            <button
                              type="button"
                              onClick={() => {
                                const resetWarp = DEFAULT_BG_WARP.map((p) => ({ ...p }));
                                setBgWarp(resetWarp);
                                persistBgCalibration({ warp: resetWarp });
                              }}
                              className="px-2 py-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-[10.5px] font-semibold text-stone-600 cursor-pointer shrink-0"
                              title="Remettre les 4 coins à plat"
                            >
                              À plat
                            </button>
                          )}
                        </div>
                        <label className="flex items-center justify-between gap-2 px-1 text-[11px] text-stone-600 cursor-pointer select-none">
                          <span>Voir hors limites pendant le calage</span>
                          <input
                            type="checkbox"
                            checked={showBgOutsideBounds}
                            onChange={(e) => setShowBgOutsideBounds(e.target.checked)}
                            className="accent-emerald-600 cursor-pointer"
                          />
                        </label>
                      </div>

                      {/* Rotation */}
                      <div className="space-y-1 pt-2 border-t border-stone-100">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-stone-700">Rotation</span>
                          <div className="flex items-center border border-stone-200 rounded-lg px-1.5 py-0.5 bg-stone-50">
                            <NumericInput
                              min={-180}
                              max={180}
                              value={bgRotation}
                              onValueChange={(val) => {
                                if (val !== undefined) {
                                  setBgRotation(val);
                                }
                              }}
                              onBlur={() => persistBgCalibration()}
                              className="w-11 text-right bg-transparent outline-none font-mono font-semibold text-stone-800"
                            />
                            <span className="text-stone-400 ml-0.5">°</span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={0.5}
                          value={bgRotation}
                          onChange={(e) => setBgRotation(parseFloat(e.target.value))}
                          onPointerUp={() => persistBgCalibration()}
                          className="w-full accent-emerald-600 cursor-pointer"
                        />
                        <div className="grid grid-cols-4 gap-1">
                          {[-90, -1, 1, 90].map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              onClick={() => {
                                const next = Math.max(-180, Math.min(180, Math.round((bgRotation + delta) * 10) / 10));
                                setBgRotation(next);
                                persistBgCalibration({ rotation: next });
                              }}
                              className="px-1.5 py-1 rounded-lg bg-stone-50 hover:bg-stone-100 border border-stone-200 text-[10.5px] font-semibold text-stone-600 cursor-pointer"
                            >
                              {delta > 0 ? `+${delta}°` : `${delta}°`}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Scale */}
                      <div className="space-y-1 pt-2 border-t border-stone-100">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-stone-700">Échelle / Zoom photo</span>
                          <div className="flex items-center border border-stone-200 rounded-lg px-1.5 py-0.5 bg-stone-50">
                            <NumericInput
                              integer
                              min={20}
                              max={1000}
                              value={Math.round(bgScale * 100)}
                              onValueChange={(val) => {
                                if (val !== undefined) {
                                  setBgScale(Math.max(0.2, Math.min(10, val / 100)));
                                }
                              }}
                              onBlur={() => persistBgCalibration()}
                              className="w-11 text-right bg-transparent outline-none font-mono font-semibold text-stone-800"
                            />
                            <span className="text-stone-400 ml-0.5">%</span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={20}
                          max={600}
                          step={1}
                          value={Math.min(600, Math.max(20, Math.round(bgScale * 100)))}
                          onChange={(e) => setBgScale(parseFloat(e.target.value) / 100)}
                          onPointerUp={() => persistBgCalibration()}
                          className="w-full accent-emerald-600 cursor-pointer"
                        />
                        <div className="grid grid-cols-3 gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const next = Math.max(0.2, Math.round((bgScale - 0.05) * 100) / 100);
                              setBgScale(next);
                              persistBgCalibration({ scale: next });
                            }}
                            className="px-1.5 py-1 rounded-lg bg-stone-50 hover:bg-stone-100 border border-stone-200 text-[10.5px] font-semibold text-stone-600 cursor-pointer"
                          >
                            -5%
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBgScale(1);
                              persistBgCalibration({ scale: 1 });
                            }}
                            className="px-1.5 py-1 rounded-lg bg-stone-50 hover:bg-stone-100 border border-stone-200 text-[10.5px] font-medium text-stone-600 cursor-pointer"
                          >
                            100%
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = Math.min(10, Math.round((bgScale + 0.05) * 100) / 100);
                              setBgScale(next);
                              persistBgCalibration({ scale: next });
                            }}
                            className="px-1.5 py-1 rounded-lg bg-stone-50 hover:bg-stone-100 border border-stone-200 text-[10.5px] font-semibold text-stone-600 cursor-pointer"
                          >
                            +5%
                          </button>
                        </div>
                      </div>

                      {/* Position X/Y */}
                      <div className="space-y-1.5 pt-2 border-t border-stone-100">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-stone-700">
                          <span>Décalage fin (X / Y)</span>
                          <span className="font-mono text-[10px] text-stone-500">
                            {bgOffsetX.toFixed(1)}% · {bgOffsetY.toFixed(1)}%
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {[
                            { label: '←', dx: -0.5, dy: 0 },
                            { label: '→', dx: 0.5, dy: 0 },
                            { label: '↑', dx: 0, dy: -0.5 },
                            { label: '↓', dx: 0, dy: 0.5 },
                          ].map((btn) => (
                            <button
                              key={btn.label}
                              type="button"
                              onClick={() => {
                                const nextX = Math.round((bgOffsetX + btn.dx) * 10) / 10;
                                const nextY = Math.round((bgOffsetY + btn.dy) * 10) / 10;
                                setBgOffsetX(nextX);
                                setBgOffsetY(nextY);
                                persistBgCalibration({ offsetX: nextX, offsetY: nextY });
                              }}
                              className="px-2 py-1 rounded-lg bg-stone-50 hover:bg-stone-100 border border-stone-200 text-xs font-bold text-stone-700 cursor-pointer"
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <p className="text-[10px] leading-snug text-stone-500 bg-stone-50 rounded-lg px-2 py-1.5 border border-stone-100">
                        Alignez les haies, la maison et le décroché sur le contour vert, puis fermez pour découper proprement aux limites du terrain.
                      </p>
                    </div>
                  )}
                </>
              )}

              {/* Collapsible Mini-Legend & Quick Species Highlight Filter */}
              {placedTrees.length > 0 && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-3 right-3 z-20 print:hidden flex flex-col items-end"
                >
                  {!isMiniLegendOpen ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMiniLegendOpen(true);
                        try { localStorage.setItem('orchard_mini_legend_open', 'true'); } catch {}
                      }}
                      className={`flex items-center gap-1.5 bg-white/94 backdrop-blur-sm px-2.5 py-1.5 rounded-xl border shadow-sm text-[11px] font-semibold transition-all cursor-pointer hover:bg-white ${
                        legendHighlightFilter
                          ? 'border-emerald-400 text-emerald-800 ring-2 ring-emerald-200'
                          : 'border-stone-200/90 text-stone-700'
                      }`}
                      title="Afficher la mini-légende et les filtres par espèce"
                    >
                      <Layers className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Légende ({legendSpeciesSummary.length})</span>
                      {legendHighlightFilter && (
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      )}
                      {overlappingPlacedTreeIds.size > 0 && (
                        <span
                          className="w-2 h-2 rounded-full bg-red-500"
                          title={`${overlappingPlacedTreeIds.size} arbre(s) en chevauchement d'envergure`}
                        />
                      )}
                      <ChevronUp className="w-3.5 h-3.5 text-stone-400" />
                    </button>
                  ) : (
                    <div className="w-[222px] max-w-[calc(100vw-48px)] bg-white/95 backdrop-blur-md rounded-2xl border border-stone-200/95 shadow-lg overflow-hidden text-xs text-stone-700">
                      <div className="flex items-center justify-between gap-1.5 px-2.5 py-2 border-b border-stone-100 bg-stone-50/80">
                        <div className="flex items-center gap-1.5 font-bold text-[11px] text-stone-800 min-w-0">
                          <Layers className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">Légende du plan</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {legendHighlightFilter && (
                            <button
                              type="button"
                              onClick={() => setLegendHighlightFilter(null)}
                              className="px-1.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-semibold cursor-pointer"
                              title="Afficher tous les arbres sans filtre"
                            >
                              Tout
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsMiniLegendOpen(false);
                              try { localStorage.setItem('orchard_mini_legend_open', 'false'); } catch {}
                            }}
                            className="p-0.5 rounded-lg hover:bg-stone-200/70 text-stone-400 hover:text-stone-700 cursor-pointer"
                            title="Replier la mini-légende"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="max-h-[168px] overflow-y-auto px-1.5 py-1.5 space-y-0.5">
                        {legendSpeciesSummary.map((item) => {
                          const isActive =
                            legendHighlightFilter?.kind === 'species' &&
                            legendHighlightFilter.species.toLowerCase() === item.species.toLowerCase();
                          const isOtherFiltered = Boolean(legendHighlightFilter) && !isActive;
                          const SpeciesIcon = ICON_MAP[item.icon] || Trees;
                          return (
                            <button
                              key={item.species}
                              type="button"
                              onClick={() =>
                                setLegendHighlightFilter((prev) =>
                                  prev?.kind === 'species' &&
                                  prev.species.toLowerCase() === item.species.toLowerCase()
                                    ? null
                                    : { kind: 'species', species: item.species }
                                )
                              }
                              className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-left transition-all cursor-pointer ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-300 font-semibold'
                                  : isOtherFiltered
                                    ? 'opacity-55 hover:opacity-100 hover:bg-stone-50 text-stone-600'
                                    : 'hover:bg-stone-50 text-stone-700'
                              }`}
                              title={
                                isActive
                                  ? 'Cliquer pour réafficher tous les arbres'
                                  : `Mettre en avant : ${item.species}`
                              }
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-4 h-4 rounded-full flex items-center justify-center shrink-0 border border-white shadow-2xs"
                                  style={{ backgroundColor: item.color }}
                                >
                                  {isEmoji(item.icon) ? (
                                    <span className="text-[9px] leading-none">{item.icon}</span>
                                  ) : (
                                    <SpeciesIcon className="w-2.5 h-2.5 text-white" />
                                  )}
                                </span>
                                <span className="text-[11px] truncate">{item.species}</span>
                              </span>
                              <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-stone-100 text-stone-600 shrink-0">
                                {item.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="border-t border-stone-100 bg-stone-50/75 px-1.5 py-1.5 space-y-1">
                        <button
                          type="button"
                          disabled={overlappingPlacedTreeIds.size === 0}
                          onClick={() =>
                            setLegendHighlightFilter((prev) =>
                              prev?.kind === 'overlap' ? null : { kind: 'overlap' }
                            )
                          }
                          className={`w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg text-[10.5px] transition-all ${
                            overlappingPlacedTreeIds.size === 0
                              ? 'text-stone-400 cursor-default'
                              : legendHighlightFilter?.kind === 'overlap'
                                ? 'bg-red-50 text-red-800 ring-1 ring-red-300 font-semibold cursor-pointer'
                                : 'text-red-700 hover:bg-red-50/70 font-medium cursor-pointer'
                          }`}
                          title={
                            overlappingPlacedTreeIds.size > 0
                              ? "Mettre en avant les arbres dont les couronnes d'envergure se chevauchent"
                              : "Aucun chevauchement d'envergure détecté"
                          }
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="w-3 h-3 rounded-full border border-dashed border-red-500 bg-red-500/20 shrink-0" />
                            <span className="truncate">Chevauchement</span>
                          </span>
                          <span className="font-mono font-semibold shrink-0">
                            {overlappingPlacedTreeIds.size}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={lockedPlacedCount === 0}
                          onClick={() =>
                            setLegendHighlightFilter((prev) =>
                              prev?.kind === 'locked' ? null : { kind: 'locked' }
                            )
                          }
                          className={`w-full flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg text-[10.5px] transition-all ${
                            lockedPlacedCount === 0
                              ? 'text-stone-400 cursor-default'
                              : legendHighlightFilter?.kind === 'locked'
                                ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-300 font-semibold cursor-pointer'
                                : 'text-amber-800 hover:bg-amber-50/70 font-medium cursor-pointer'
                          }`}
                          title={
                            lockedPlacedCount > 0
                              ? 'Mettre en avant les arbres verrouillés'
                              : 'Aucun arbre verrouillé'
                          }
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="w-3.5 h-3.5 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
                              <Lock className="w-2 h-2" />
                            </span>
                            <span className="truncate">Arbre verrouillé</span>
                          </span>
                          <span className="font-mono font-semibold shrink-0">
                            {lockedPlacedCount}
                          </span>
                        </button>

                        {unlinkedTreesInTerrain.length > 0 && (
                          <div className="flex items-center justify-between gap-1.5 px-2 py-0.5 text-[10.5px] text-amber-700">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                              <span className="truncate">Hors catalogue</span>
                            </span>
                            <span className="font-mono font-semibold shrink-0">
                              {unlinkedTreesInTerrain.length}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

            <div
              ref={planScrollRef}
              onMouseDownCapture={(e) => {
                if (e.button === 1 || (e.button === 0 && isHandActive)) {
                  const el = planScrollRef.current;
                  if (!el) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setHoveredPlanItem(null);
                  panStartRef.current = {
                    clientX: e.clientX,
                    clientY: e.clientY,
                    scrollLeft: el.scrollLeft,
                    scrollTop: el.scrollTop,
                    moved: false,
                  };
                  setIsPanning(true);
                  return;
                }
                if (e.button === 0 && isBgCalibrating && isBgDragMode) {
                  e.preventDefault();
                  e.stopPropagation();
                  setHoveredPlanItem(null);
                  bgDragStartRef.current = {
                    clientX: e.clientX,
                    clientY: e.clientY,
                    offsetX: bgOffsetX,
                    offsetY: bgOffsetY,
                    latestX: bgOffsetX,
                    latestY: bgOffsetY,
                    moved: false,
                  };
                  setIsDraggingBg(true);
                }
              }}
              onClickCapture={(e) => {
                if (wasPanningRef.current || wasDraggingBgRef.current) {
                  e.stopPropagation();
                  e.preventDefault();
                  wasPanningRef.current = false;
                  wasDraggingBgRef.current = false;
                }
              }}
              onAuxClick={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              className={`flex-1 overflow-auto relative print:max-h-none print:overflow-visible ${
                isPlanFullscreen ? 'min-h-0 max-h-none' : 'max-h-[75vh] min-h-[420px]'
              }`}
            >
              <div className="grid grid-cols-[24px_max-content] grid-rows-[20px_max-content] min-w-max print:block">
                {/* Corner */}
                <div className="w-6 h-5 sticky top-0 left-0 z-30 bg-stone-200/95 border-r border-b border-stone-300/80 flex items-center justify-center text-[9px] font-mono font-semibold text-stone-500 select-none print:hidden">
                  m
                </div>

                {/* Sticky Top Ruler */}
                <div
                  className="sticky top-0 z-20 h-5 bg-stone-50/95 backdrop-blur-xs border-b border-stone-300/80 select-none pointer-events-none print:hidden"
                  style={{ width: canvasW + planOuterPadPx * 2, paddingLeft: planOuterPadPx }}
                >
                  <svg width={canvasW} height={20} className="block overflow-visible">
                    {xTicks.map((cm) => {
                      const xPx = cm * zoom;
                      const halfX = (cm + rulerStepCm / 2) * zoom;
                      return (
                        <g key={`rx-${cm}`}>
                          <line x1={xPx} y1={12} x2={xPx} y2={20} stroke="#78716c" strokeWidth={1} />
                          {cm + rulerStepCm / 2 <= terrainWidthCm && (
                            <line x1={halfX} y1={16} x2={halfX} y2={20} stroke="#a8a29e" strokeWidth={1} />
                          )}
                          {cm > 0 && cm * zoom < canvasW - 18 && (
                            <text
                              x={xPx + 3}
                              y={11}
                              fontSize="9"
                              fontFamily="ui-monospace, SFMono-Regular, monospace"
                              fill="#57534e"
                            >
                              {formatTickLabel(cm)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Sticky Left Ruler */}
                <div
                  className="sticky left-0 z-20 w-6 bg-stone-50/95 backdrop-blur-xs border-r border-stone-300/80 select-none pointer-events-none print:hidden"
                  style={{ height: canvasH + planOuterPadPx * 2, paddingTop: planOuterPadPx }}
                >
                  <svg width={24} height={canvasH} className="block overflow-visible">
                    {yTicks.map((cm) => {
                      const yPx = cm * zoom;
                      const halfY = (cm + rulerStepCm / 2) * zoom;
                      return (
                        <g key={`ry-${cm}`}>
                          <line x1={16} y1={yPx} x2={24} y2={yPx} stroke="#78716c" strokeWidth={1} />
                          {cm + rulerStepCm / 2 <= terrainHeightCm && (
                            <line x1={20} y1={halfY} x2={24} y2={halfY} stroke="#a8a29e" strokeWidth={1} />
                          )}
                          {cm > 0 && cm * zoom < canvasH - 14 && (
                            <text
                              x={13}
                              y={yPx + 3}
                              textAnchor="end"
                              fontSize="8.5"
                              fontFamily="ui-monospace, SFMono-Regular, monospace"
                              fill="#57534e"
                            >
                              {cm >= 100 ? `${cm / 100}` : cm}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>

              <div style={{ padding: planOuterPadPx }} className="print:p-0">
              <div 
                ref={containerRef}
                onClick={handleCanvasClick}
                onContextMenu={handleCanvasContextMenu}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseLeave}
                className={`relative ${
                  isPanning
                    ? 'cursor-grabbing select-none'
                    : draggingMeasureEndpoint
                      ? 'cursor-grabbing select-none'
                      : isHandActive
                        ? 'cursor-grab'
                        : isBgCalibrating && isBgDragMode
                          ? 'cursor-move select-none'
                          : isMeasuring ||
                              Boolean(repositioningMeasure) ||
                              toolMode === 'add' ||
                              isAddingStructure ||
                              isMovingTree ||
                              isCopyingTree ||
                              isSimModeActive ||
                              Boolean(redrawingStructureId) ||
                              Boolean(redrawingPolygonStructureId)
                            ? 'cursor-crosshair'
                            : 'cursor-default'
                }`}
                style={{ 
                  width: canvasW, 
                  height: canvasH
                }}
              >
                {/* Terrain surface, background image & architectural double grid (clipPath isolated here so labels/callouts are never clipped) */}
                <div
                  className={`absolute inset-0 pointer-events-none ${
                    isBgCalibrating && showBgOutsideBounds ? 'overflow-visible print:overflow-hidden' : 'overflow-hidden'
                  }`}
                  style={{
                    backgroundColor: hasBgImage ? '#f8fafc' : '#f3f7ef',
                    backgroundImage: hasBgImage
                      ? undefined
                      : 'radial-gradient(circle at 25% 20%, rgba(167, 243, 208, 0.14), transparent 55%), radial-gradient(circle at 80% 75%, rgba(217, 249, 157, 0.16), transparent 50%)',
                    clipPath:
                      isPolygonTerrain && !(isBgCalibrating && showBgOutsideBounds)
                        ? `polygon(${selectedTerrain.attributes.points.map((p: any) => `${p.x * zoom}px ${p.y * zoom}px`).join(', ')})`
                        : 'none'
                  }}
                >
                  {hasBgImage && (() => {
                    const warpMatrix = computeWarpMatrix3d(canvasW, canvasH, bgWarp);
                    return (
                      <div
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          transformOrigin: '0 0',
                          transform: warpMatrix,
                        }}
                      >
                        <img
                          src={activeBgImage}
                          alt="Fond de plan"
                          draggable={false}
                          className="absolute left-1/2 top-1/2 w-full h-full max-w-none object-contain pointer-events-none select-none transition-opacity duration-75"
                          style={{
                            opacity: bgOpacity,
                            transformOrigin: 'center center',
                            transform: `translate(calc(-50% + ${bgOffsetX}%), calc(-50% + ${bgOffsetY}%)) rotate(${bgRotation}deg) scale(${bgScale})`,
                          }}
                        />
                      </div>
                    );
                  })()}
                  {showMinorGrid && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        backgroundSize: `${minorGridCm * zoom}px ${minorGridCm * zoom}px`,
                        backgroundImage: hasBgImage
                          ? 'linear-gradient(to right, rgba(15, 23, 42, 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 23, 42, 0.12) 1px, transparent 1px)'
                          : 'linear-gradient(to right, rgba(22, 101, 52, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(22, 101, 52, 0.08) 1px, transparent 1px)',
                      }}
                    />
                  )}
                  {showMajorGrid && (
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        backgroundSize: `${majorGridCm * zoom}px ${majorGridCm * zoom}px`,
                        backgroundImage: hasBgImage
                          ? 'linear-gradient(to right, rgba(15, 23, 42, 0.26) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 23, 42, 0.26) 1px, transparent 1px)'
                          : 'linear-gradient(to right, rgba(22, 101, 52, 0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(22, 101, 52, 0.2) 1px, transparent 1px)',
                      }}
                    />
                  )}
                </div>

                {/* Crisp Perimeter Outline for rectangle or L-shape/polygon terrain */}
                <svg
                  width={canvasW}
                  height={canvasH}
                  className="absolute inset-0 pointer-events-none z-[1] overflow-visible"
                >
                  {isPolygonTerrain ? (
                    <polygon
                      points={selectedTerrain.attributes.points.map((p: any) => `${p.x * zoom},${p.y * zoom}`).join(' ')}
                      fill="none"
                      stroke={isBgCalibrating ? '#10b981' : hasBgImage ? '#475569' : '#4d7c59'}
                      strokeWidth={isBgCalibrating ? 2.5 : 2}
                      strokeLinejoin="round"
                    />
                  ) : (
                    <rect
                      x={0}
                      y={0}
                      width={canvasW}
                      height={canvasH}
                      fill="none"
                      stroke={isBgCalibrating ? '#10b981' : hasBgImage ? '#475569' : '#4d7c59'}
                      strokeWidth={isBgCalibrating ? 2.5 : 2}
                    />
                  )}
                </svg>

                {/* Shadow Projection Layer (Sun / North-South orientation, Selected Tree Focus, or Arbitrary Tree Simulation) */}
                {(((showShadowsLayer || isAdvisorOpen || isSimModeActive) && activeVisualShadowShapes.length > 0) ||
                  (isTreeShadowFocusActive && activeVisualShadowShapes.length > 0)) && (
                  <svg
                    width={canvasW}
                    height={canvasH}
                    className="absolute inset-0 pointer-events-none z-[2] overflow-visible"
                  >
                    {activeVisualShadowShapes.map((sh) => {
                      const isCast = sh.role === 'cast';
                      const isReceived = sh.role === 'received';
                      const polyFill = isCast
                        ? '#6d28d9'
                        : sh.isTranslucent
                          ? '#0284c7'
                          : isReceived
                            ? '#b45309'
                            : '#0f172a';
                      if (sh.kind === 'polygon' && sh.points && sh.points.length >= 3) {
                        return (
                          <polygon
                            key={sh.id}
                            points={sh.points.map((pt) => `${pt.x * zoom},${pt.y * zoom}`).join(' ')}
                            fill={polyFill}
                            fillOpacity={sh.opacity}
                            stroke={isReceived ? (sh.isTranslucent ? '#0284c7' : '#92400e') : undefined}
                            strokeWidth={isReceived ? 1 : undefined}
                            strokeOpacity={isReceived ? 0.45 : undefined}
                          />
                        );
                      }
                      if (
                        sh.kind === 'capsule' &&
                        sh.cx !== undefined &&
                        sh.cy !== undefined &&
                        sh.tx !== undefined &&
                        sh.ty !== undefined &&
                        sh.r1 !== undefined &&
                        sh.r2 !== undefined
                      ) {
                        const periodText =
                          sh.periodTag === 'mid'
                            ? 'Midi'
                            : sh.periodTag === 'am'
                              ? 'Matin'
                              : sh.periodTag === 'pm'
                                ? 'Ap.-midi'
                                : '';
                        return (
                          <g key={sh.id}>
                            <line
                              x1={sh.cx * zoom}
                              y1={sh.cy * zoom}
                              x2={sh.tx * zoom}
                              y2={sh.ty * zoom}
                              stroke={polyFill}
                              strokeOpacity={sh.opacity}
                              strokeWidth={Math.max(4, (sh.r1 + sh.r2) * zoom)}
                              strokeLinecap="round"
                            />
                            {isCast && zoom >= 0.14 && periodText && (
                              <text
                                x={sh.tx * zoom}
                                y={sh.ty * zoom}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize={9.5}
                                fontWeight={700}
                                fill="#4c1d95"
                                stroke="#ffffff"
                                strokeWidth={2.5}
                                paintOrder="stroke"
                              >
                                {periodText}
                              </text>
                            )}
                          </g>
                        );
                      }
                      return null;
                    })}
                  </svg>
                )}

                {/* Exterior Border Hedges (drawn strictly OUTSIDE interior terrain borders with organic foliage) */}
                {(showBorderHedgesLayer || isEditingBorderHedges) && terrainEdges.length > 0 && (() => {
                  const buildHedgeBushPath = (
                    ax: number,
                    ay: number,
                    bx: number,
                    by: number,
                    ox: number,
                    oy: number,
                    thickPx: number
                  ) => {
                    const lenPx = Math.hypot(bx - ax, by - ay);
                    const lobes = Math.max(3, Math.min(110, Math.round(lenPx / 15)));
                    const bulge = Math.max(4, Math.min(8, thickPx * 0.28));
                    const oBx = bx + ox * thickPx;
                    const oBy = by + oy * thickPx;
                    const parts: string[] = [
                      `M ${ax.toFixed(1)} ${ay.toFixed(1)}`,
                      `L ${bx.toFixed(1)} ${by.toFixed(1)}`,
                      `L ${oBx.toFixed(1)} ${oBy.toFixed(1)}`,
                    ];
                    for (let i = 0; i < lobes; i++) {
                      const t0 = 1 - i / lobes;
                      const t1 = 1 - (i + 1) / lobes;
                      const tm = (t0 + t1) / 2;
                      const ex = ax + (bx - ax) * t1 + ox * thickPx;
                      const ey = ay + (by - ay) * t1 + oy * thickPx;
                      const cx = ax + (bx - ax) * tm + ox * (thickPx + bulge);
                      const cy = ay + (by - ay) * tm + oy * (thickPx + bulge);
                      parts.push(`Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`);
                    }
                    parts.push('Z');
                    return parts.join(' ');
                  };

                  const canClickPlacedHedge =
                    !isMeasuring &&
                    !repositioningMeasure &&
                    !isAddingTree &&
                    !isAddingStructure &&
                    !isHandActive &&
                    !isPanning;

                  const buildFlatBorderPath = (
                    ax: number,
                    ay: number,
                    bx: number,
                    by: number,
                    ox: number,
                    oy: number,
                    thickPx: number
                  ) => {
                    const oAx = ax + ox * thickPx;
                    const oAy = ay + oy * thickPx;
                    const oBx = bx + ox * thickPx;
                    const oBy = by + oy * thickPx;
                    return `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${bx.toFixed(1)} ${by.toFixed(1)} L ${oBx.toFixed(1)} ${oBy.toFixed(1)} L ${oAx.toFixed(1)} ${oAy.toFixed(1)} Z`;
                  };

                  const openHedgeSegmentForEdit = (seg: BorderHedgeSegment) => {
                    const ed = terrainEdges[seg.edgeIndex];
                    const isFull = Boolean(ed && seg.startCm <= 1 && Math.abs(seg.endCm - ed.lengthCm) <= 5);
                    setShowBorderHedgesLayer(true);
                    setIsEditingBorderHedges(true);
                    setSelectedBorderEdgeIndex(seg.edgeIndex);
                    setEditingHedgeSegmentId(seg.id);
                    setHedgeDraft({
                      kind: seg.kind === 'wall' ? 'wall' : seg.kind === 'trellis' ? 'trellis' : 'hedge',
                      fullSide: isFull,
                      startM: (seg.startCm / 100).toFixed(2),
                      endM: (seg.endCm / 100).toFixed(2),
                      heightCm: String(seg.heightCm),
                      name: seg.name || '',
                    });
                  };

                  const renderedHedges = borderHedges
                    .map((seg) => {
                      const edge = terrainEdges[seg.edgeIndex];
                      if (!edge) return null;
                      const startC = Math.max(0, Math.min(edge.lengthCm, seg.startCm));
                      const endC = Math.max(0, Math.min(edge.lengthCm, seg.endCm));
                      if (endC <= startC) return null;
                      const pA = {
                        x: edge.p1.x + edge.dirX * startC,
                        y: edge.p1.y + edge.dirY * startC,
                      };
                      const pB = {
                        x: edge.p1.x + edge.dirX * endC,
                        y: edge.p1.y + edge.dirY * endC,
                      };
                      const ax = pA.x * zoom;
                      const ay = pA.y * zoom;
                      const bx = pB.x * zoom;
                      const by = pB.y * zoom;
                      const segKind: 'hedge' | 'wall' | 'trellis' =
                        seg.kind === 'wall' ? 'wall' : seg.kind === 'trellis' ? 'trellis' : 'hedge';
                      const baseThickCm =
                        segKind === 'wall'
                          ? 34
                          : segKind === 'trellis'
                            ? 18
                            : Math.max(60, Math.min(135, Math.round(seg.heightCm * 0.3)));
                      const thickPx =
                        segKind === 'wall'
                          ? Math.max(baseThickCm * zoom, 10)
                          : segKind === 'trellis'
                            ? Math.max(baseThickCm * zoom, 7)
                            : Math.max(baseThickCm * zoom, 18);
                      const pathD =
                        segKind === 'hedge'
                          ? buildHedgeBushPath(ax, ay, bx, by, edge.outwardX, edge.outwardY, thickPx)
                          : buildFlatBorderPath(ax, ay, bx, by, edge.outwardX, edge.outwardY, thickPx);
                      const spanM = ((endC - startC) / 100).toFixed(1).replace('.', ',');
                      const heightM = (seg.heightCm / 100).toFixed(1).replace('.', ',');
                      const badgeCenterPx = {
                        x: (ax + bx) / 2 + edge.outwardX * Math.max(thickPx * 0.55, 11),
                        y: (ay + by) / 2 + edge.outwardY * Math.max(thickPx * 0.55, 11),
                      };
                      const isEditingThis = isEditingBorderHedges && editingHedgeSegmentId === seg.id;
                      const isVerticalEdge = Math.abs(edge.outwardX) > 0.72;
                      return {
                        seg,
                        segKind,
                        edge,
                        ax,
                        ay,
                        bx,
                        by,
                        thickPx,
                        pathD,
                        spanM,
                        heightM,
                        badgeCenterPx,
                        isEditingThis,
                        isVerticalEdge,
                      };
                    })
                    .filter((item): item is NonNullable<typeof item> => item !== null);

                  const activeEditEdge = terrainEdges[selectedBorderEdgeIndex] || terrainEdges[0];
                  const draftPreview = (() => {
                    if (!isEditingBorderHedges || !activeEditEdge) return null;
                    const maxM = activeEditEdge.lengthCm / 100;
                    const rawStartCm = hedgeDraft.fullSide
                      ? 0
                      : Math.max(0, Math.min(activeEditEdge.lengthCm, Math.round((parseFloat(hedgeDraft.startM.replace(',', '.')) || 0) * 100)));
                    const rawEndCm = hedgeDraft.fullSide
                      ? activeEditEdge.lengthCm
                      : Math.max(0, Math.min(activeEditEdge.lengthCm, Math.round((parseFloat(hedgeDraft.endM.replace(',', '.')) || maxM) * 100)));
                    const sCm = Math.min(rawStartCm, rawEndCm);
                    const eCm = Math.max(rawStartCm, rawEndCm);
                    if (eCm - sCm < 15) return null;
                    const draftH = Math.max(30, Number(hedgeDraft.heightCm) || 200);
                    const ax = (activeEditEdge.p1.x + activeEditEdge.dirX * sCm) * zoom;
                    const ay = (activeEditEdge.p1.y + activeEditEdge.dirY * sCm) * zoom;
                    const bx = (activeEditEdge.p1.x + activeEditEdge.dirX * eCm) * zoom;
                    const by = (activeEditEdge.p1.y + activeEditEdge.dirY * eCm) * zoom;
                    const draftKind = hedgeDraft.kind;
                    const baseThickCm =
                      draftKind === 'wall'
                        ? 34
                        : draftKind === 'trellis'
                          ? 18
                          : Math.max(60, Math.min(135, Math.round(draftH * 0.3)));
                    const thickPx =
                      draftKind === 'wall'
                        ? Math.max(baseThickCm * zoom, 10)
                        : draftKind === 'trellis'
                          ? Math.max(baseThickCm * zoom, 7)
                          : Math.max(baseThickCm * zoom, 18);
                    return {
                      ax,
                      ay,
                      bx,
                      by,
                      thickPx,
                      pathD:
                        draftKind === 'hedge'
                          ? buildHedgeBushPath(ax, ay, bx, by, activeEditEdge.outwardX, activeEditEdge.outwardY, thickPx)
                          : buildFlatBorderPath(ax, ay, bx, by, activeEditEdge.outwardX, activeEditEdge.outwardY, thickPx),
                      label: `Aperçu : ${(sCm / 100).toFixed(1)}–${(eCm / 100).toFixed(1)} m · H ${(draftH / 100).toFixed(1)} m`,
                      midX: (ax + bx) / 2 + activeEditEdge.outwardX * (thickPx + 14),
                      midY: (ay + by) / 2 + activeEditEdge.outwardY * (thickPx + 14),
                    };
                  })();

                  return (
                    <>
                      {/* 1) Placed Exterior Hedges Foliage & Extent Layer */}
                      <svg
                        width={canvasW}
                        height={canvasH}
                        className="absolute inset-0 z-[5] overflow-visible pointer-events-none"
                      >
                        <defs>
                          <pattern id="ext-hedge-foliage-pat" width="18" height="18" patternUnits="userSpaceOnUse">
                            <rect width="18" height="18" fill="#15803d" />
                            <circle cx="5" cy="5" r="4.5" fill="#166534" opacity="0.8" />
                            <circle cx="13" cy="6" r="4" fill="#22c55e" opacity="0.55" />
                            <circle cx="9" cy="13" r="4.5" fill="#14532d" opacity="0.7" />
                            <circle cx="3" cy="14" r="3" fill="#4ade80" opacity="0.35" />
                          </pattern>
                          <pattern id="ext-hedge-foliage-pat-active" width="18" height="18" patternUnits="userSpaceOnUse">
                            <rect width="18" height="18" fill="#047857" />
                            <circle cx="5" cy="5" r="4.5" fill="#065f46" opacity="0.85" />
                            <circle cx="13" cy="6" r="4" fill="#34d399" opacity="0.65" />
                            <circle cx="9" cy="13" r="4.5" fill="#064e3b" opacity="0.75" />
                          </pattern>
                          <pattern id="ext-wall-stone-pat" width="16" height="8" patternUnits="userSpaceOnUse">
                            <rect width="16" height="8" fill="#78716c" />
                            <line x1="0" y1="4" x2="16" y2="4" stroke="#d6d3d1" strokeWidth="0.9" />
                            <line x1="8" y1="0" x2="8" y2="4" stroke="#d6d3d1" strokeWidth="0.9" />
                            <line x1="0" y1="4" x2="0" y2="8" stroke="#d6d3d1" strokeWidth="0.9" />
                          </pattern>
                          <pattern id="ext-trellis-wood-pat" width="10" height="10" patternUnits="userSpaceOnUse">
                            <rect width="10" height="10" fill="#92400e" />
                            <path d="M 0 10 L 10 0 M 0 0 L 10 10" stroke="#fde68a" strokeWidth="1" opacity="0.65" />
                          </pattern>
                        </defs>

                        {renderedHedges.map(({ seg, segKind, edge, ax, ay, bx, by, thickPx, pathD, isEditingThis }) => {
                          const fillUrl =
                            segKind === 'wall'
                              ? 'url(#ext-wall-stone-pat)'
                              : segKind === 'trellis'
                                ? 'url(#ext-trellis-wood-pat)'
                                : isEditingThis
                                  ? 'url(#ext-hedge-foliage-pat-active)'
                                  : 'url(#ext-hedge-foliage-pat)';
                          const strokeCol = isEditingThis
                            ? '#f59e0b'
                            : segKind === 'wall'
                              ? '#44403c'
                              : segKind === 'trellis'
                                ? '#78350f'
                                : '#14532d';
                          const innerContactCol =
                            segKind === 'wall' ? '#e7e5e4' : segKind === 'trellis' ? '#fef3c7' : '#bbf7d0';
                          return (
                            <g key={`ext-hedge-shape-${seg.id}`}>
                              <path
                                d={pathD}
                                fill={fillUrl}
                                fillOpacity={0.94}
                                stroke={strokeCol}
                                strokeWidth={isEditingThis ? 2.5 : 1.75}
                                strokeLinejoin="round"
                                className={canClickPlacedHedge ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'}
                                onClick={
                                  canClickPlacedHedge
                                    ? (e) => {
                                        e.stopPropagation();
                                        openHedgeSegmentForEdit(seg);
                                      }
                                    : undefined
                                }
                              />
                              <line
                                x1={ax}
                                y1={ay}
                                x2={ax + edge.outwardX * (thickPx + 6)}
                                y2={ay + edge.outwardY * (thickPx + 6)}
                                stroke={strokeCol}
                                strokeWidth={2}
                              />
                              <line
                                x1={bx}
                                y1={by}
                                x2={bx + edge.outwardX * (thickPx + 6)}
                                y2={by + edge.outwardY * (thickPx + 6)}
                                stroke={strokeCol}
                                strokeWidth={2}
                              />
                              <line
                                x1={ax}
                                y1={ay}
                                x2={bx}
                                y2={by}
                                stroke={innerContactCol}
                                strokeWidth={1.5}
                                strokeDasharray={segKind === 'wall' ? undefined : '4 3'}
                              />
                            </g>
                          );
                        })}
                      </svg>

                      {/* Readable HTML Pill Badges on Placed Exterior Borders */}
                      <div className="absolute inset-0 pointer-events-none z-[12]">
                        {renderedHedges.map(({ seg, segKind, spanM, heightM, badgeCenterPx, isEditingThis, isVerticalEdge }) => {
                          const defaultLabel = segKind === 'wall' ? 'Mur' : segKind === 'trellis' ? 'Palissage' : 'Haie';
                          const badgeCls = isEditingThis
                            ? 'bg-amber-500 border-white text-white ring-2 ring-amber-300'
                            : segKind === 'wall'
                              ? 'bg-stone-800/92 border-stone-300/80 text-white'
                              : segKind === 'trellis'
                                ? 'bg-amber-900/92 border-amber-300/80 text-white'
                                : 'bg-emerald-950/90 border-emerald-300/80 text-white';
                          return (
                            <button
                              key={`ext-hedge-badge-${seg.id}`}
                              type="button"
                              onClick={(e) => {
                                if (!canClickPlacedHedge) return;
                                e.stopPropagation();
                                openHedgeSegmentForEdit(seg);
                              }}
                              className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full shadow-md border text-[10px] font-semibold whitespace-nowrap transition-transform ${
                                canClickPlacedHedge ? 'pointer-events-auto cursor-pointer hover:scale-105' : 'pointer-events-none'
                              } ${badgeCls}`}
                              style={{
                                left: badgeCenterPx.x,
                                top: badgeCenterPx.y,
                                transform: isVerticalEdge
                                  ? 'translate(-50%, -50%) rotate(-90deg)'
                                  : 'translate(-50%, -50%)',
                              }}
                              title={`${defaultLabel} extérieur (Côté ${seg.edgeIndex + 1}) : ${spanM} m · Hauteur ${heightM} m — Cliquer pour modifier`}
                            >
                              {segKind === 'hedge' ? (
                                <Shrub className="w-3 h-3 text-emerald-300 shrink-0" />
                              ) : segKind === 'trellis' ? (
                                <Grid3X3 className="w-3 h-3 text-amber-300 shrink-0" />
                              ) : (
                                <Ruler className="w-3 h-3 text-stone-300 shrink-0" />
                              )}
                              <span>{seg.name ? seg.name : `${defaultLabel} Côté ${seg.edgeIndex + 1}`}</span>
                              <span className="opacity-80">· {spanM}m</span>
                              <span className="px-1 py-0.2 rounded bg-white/15 font-mono">H {heightM}m</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* 2) Interactive Côté 1..N Labels, Meter Graduations & Live Draft Preview */}
                      {isEditingBorderHedges && (
                        <>
                          <svg
                            width={canvasW}
                            height={canvasH}
                            className="absolute inset-0 z-[25] overflow-visible pointer-events-none"
                          >
                            {/* Live draft preview of the hedge currently configured in the form */}
                            {draftPreview && activeEditEdge && (
                              <g className="pointer-events-none">
                                <path
                                  d={draftPreview.pathD}
                                  fill="rgba(245, 158, 11, 0.24)"
                                  stroke="#d97706"
                                  strokeWidth={2.25}
                                  strokeDasharray="6 4"
                                  strokeLinejoin="round"
                                />
                                <line
                                  x1={draftPreview.ax}
                                  y1={draftPreview.ay}
                                  x2={draftPreview.ax + activeEditEdge.outwardX * (draftPreview.thickPx + 10)}
                                  y2={draftPreview.ay + activeEditEdge.outwardY * (draftPreview.thickPx + 10)}
                                  stroke="#d97706"
                                  strokeWidth={2}
                                />
                                <line
                                  x1={draftPreview.bx}
                                  y1={draftPreview.by}
                                  x2={draftPreview.bx + activeEditEdge.outwardX * (draftPreview.thickPx + 10)}
                                  y2={draftPreview.by + activeEditEdge.outwardY * (draftPreview.thickPx + 10)}
                                  stroke="#d97706"
                                  strokeWidth={2}
                                />
                              </g>
                            )}

                            {/* All terrain edges clickable targets + selected edge meter ruler */}
                            {terrainEdges.map((edge) => {
                              const isSelEdge = selectedBorderEdgeIndex === edge.index;
                              const lengthM = edge.lengthCm / 100;
                              const pxPerM = 100 * zoom;
                              const tickStepM = pxPerM >= 45 ? 1 : pxPerM >= 20 ? 2 : pxPerM >= 8 ? 5 : 10;
                              const ticksM: number[] = [0];
                              for (let m = tickStepM; m < lengthM - tickStepM * 0.35; m += tickStepM) {
                                ticksM.push(m);
                              }
                              ticksM.push(Math.round(lengthM * 10) / 10);

                              const startBadgeX = (edge.p1.x + edge.dirX * Math.min(90, edge.lengthCm * 0.14) + edge.inwardX * 16) * zoom;
                              const startBadgeY = (edge.p1.y + edge.dirY * Math.min(90, edge.lengthCm * 0.14) + edge.inwardY * 16) * zoom;

                              return (
                                <g
                                  key={`edge-hit-${edge.index}`}
                                  className="pointer-events-auto cursor-pointer"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    selectBorderEdgeForHedge(edge.index);
                                  }}
                                >
                                  <line
                                    x1={edge.p1.x * zoom}
                                    y1={edge.p1.y * zoom}
                                    x2={edge.p2.x * zoom}
                                    y2={edge.p2.y * zoom}
                                    stroke={isSelEdge ? '#059669' : '#0284c7'}
                                    strokeWidth={isSelEdge ? 5 : 2.75}
                                    strokeDasharray={isSelEdge ? undefined : '7 4'}
                                    strokeOpacity={isSelEdge ? 0.98 : 0.72}
                                  />
                                  <line
                                    x1={edge.p1.x * zoom}
                                    y1={edge.p1.y * zoom}
                                    x2={edge.p2.x * zoom}
                                    y2={edge.p2.y * zoom}
                                    stroke="transparent"
                                    strokeWidth={26}
                                  />

                                  {isSelEdge && (
                                    <g className="pointer-events-none">
                                      {ticksM.map((mVal, ti) => {
                                        const cmPos = Math.min(edge.lengthCm, mVal * 100);
                                        const tx = (edge.p1.x + edge.dirX * cmPos) * zoom;
                                        const ty = (edge.p1.y + edge.dirY * cmPos) * zoom;
                                        const inX = tx + edge.inwardX * 9;
                                        const inY = ty + edge.inwardY * 9;
                                        const lblX = tx + edge.inwardX * 20;
                                        const lblY = ty + edge.inwardY * 20;
                                        return (
                                          <g key={`tick-${edge.index}-${ti}`}>
                                            <line
                                              x1={tx}
                                              y1={ty}
                                              x2={inX}
                                              y2={inY}
                                              stroke="#065f46"
                                              strokeWidth={ti === 0 || ti === ticksM.length - 1 ? 2.2 : 1.4}
                                            />
                                            <text
                                              x={lblX}
                                              y={lblY + 3}
                                              textAnchor="middle"
                                              fontSize={9.5}
                                              fontFamily="ui-monospace, SFMono-Regular, monospace"
                                              fontWeight="700"
                                              fill="#065f46"
                                            >
                                              {Number.isInteger(mVal) ? `${mVal}m` : `${mVal.toFixed(1)}m`}
                                            </text>
                                          </g>
                                        );
                                      })}
                                      <g transform={`translate(${startBadgeX}, ${startBadgeY})`}>
                                        <rect
                                          x={-22}
                                          y={-9}
                                          width={44}
                                          height={18}
                                          rx={9}
                                          fill="#059669"
                                          stroke="#ffffff"
                                          strokeWidth={1.5}
                                        />
                                        <text
                                          x={0}
                                          y={3.5}
                                          textAnchor="middle"
                                          fontSize={9.5}
                                          fontWeight="700"
                                          fill="#ffffff"
                                        >
                                          0m ▶
                                        </text>
                                      </g>
                                    </g>
                                  )}
                                </g>
                              );
                            })}
                          </svg>

                          {/* Crisp HTML Edge Badges (Côté 1, Côté 2...) + Draft Preview Badge */}
                          <div className="absolute inset-0 pointer-events-none z-[26]">
                            {terrainEdges.map((edge) => {
                              const isSelEdge = selectedBorderEdgeIndex === edge.index;
                              const inwardDistPx = isSelEdge ? 38 : 22;
                              const bx = ((edge.p1.x + edge.p2.x) / 2) * zoom + edge.inwardX * inwardDistPx;
                              const by = ((edge.p1.y + edge.p2.y) / 2) * zoom + edge.inwardY * inwardDistPx;
                              return (
                                <button
                                  key={`edge-badge-${edge.index}`}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    selectBorderEdgeForHedge(edge.index);
                                  }}
                                  className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border-2 shadow-md text-[11px] font-bold whitespace-nowrap cursor-pointer transition-all ${
                                    isSelEdge
                                      ? 'bg-emerald-600 border-white text-white scale-105 ring-2 ring-emerald-300'
                                      : 'bg-white/95 border-sky-500 text-sky-900 hover:bg-sky-50 hover:scale-105'
                                  }`}
                                  style={{ left: bx, top: by }}
                                  title={`Cliquer pour sélectionner : ${edge.label}`}
                                >
                                  <span>Côté {edge.index + 1}</span>
                                  <span className={isSelEdge ? 'text-emerald-100 font-mono text-[10px]' : 'text-sky-700 font-mono text-[10px]'}>
                                    {(edge.lengthCm / 100).toFixed(2).replace('.', ',')} m
                                  </span>
                                </button>
                              );
                            })}

                            {draftPreview && (
                              <div
                                className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-amber-500 border border-white text-white text-[10px] font-bold shadow-md whitespace-nowrap"
                                style={{ left: draftPreview.midX, top: draftPreview.midY }}
                              >
                                {draftPreview.label}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  );
                })()}

                {/* Exclusion Zones Layer (forbidding planting recommendations inside) */}
                {(showExclusionZonesLayer || isAdvisorOpen) &&
                  exclusionZonesInCurrentTerrain.map((zone) => {
                    return zone.positions.map((p, idx) => {
                      const widthCm = zone.width || 300;
                      const heightCm = zone.height || 200;
                      const width = widthCm * zoom;
                      const height = heightCm * zoom;
                      const hasPolygonShape = !zone.isCircular && Array.isArray(zone.shapePoints) && zone.shapePoints.length >= 3;
                      const isCircularZone = Boolean(zone.isCircular) && !hasPolygonShape;
                      const effectiveHeightCm = isCircularZone ? widthCm : heightCm;
                      const effectiveHeight = effectiveHeightCm * zoom;
                      const rotation = isCircularZone ? 0 : Number(zone.rotation) || 0;
                      const isDragging = draggingStructureId === zone.id;
                      const centerX = isDragging && mousePos ? mousePos.x : p.x * zoom;
                      const centerY = isDragging && mousePos ? mousePos.y : p.y * zoom;
                      const left = centerX - width / 2;
                      const top = centerY - effectiveHeight / 2;

                      const startZoneDrag = (e: React.MouseEvent) => {
                        if (e.button === 1 || isHandActive || isEditingBorderHedges) return;
                        if (isAddingStructure || Boolean(redrawingStructureId) || Boolean(redrawingPolygonStructureId)) return;
                        e.stopPropagation();
                        if (e.button !== 0 || isMeasuring || isPlanLocked || !containerRef.current) return;
                        const rect = containerRef.current.getBoundingClientRect();
                        const mx = e.clientX - rect.left;
                        const my = e.clientY - rect.top;
                        setDragOffset({ x: mx - p.x * zoom, y: my - p.y * zoom });
                        setDragStartMousePos({ x: mx, y: my });
                        setDraggingStructureId(zone.id);
                        setHoveredPlanItem(null);
                        setIsActuallyDragging(false);
                      };

                      const interactiveClass =
                        isMeasuring || Boolean(repositioningMeasure) || isEditingBorderHedges
                          ? 'pointer-events-none'
                          : isPanning
                            ? 'pointer-events-auto cursor-grabbing'
                            : isHandActive
                              ? 'pointer-events-auto cursor-grab'
                              : isPlanLocked
                                ? 'pointer-events-auto cursor-pointer'
                                : 'pointer-events-auto cursor-move';

                      return (
                        <div
                          key={`excl-${zone.id}-${idx}`}
                          onMouseDown={hasPolygonShape ? undefined : startZoneDrag}
                          onMouseEnter={
                            hasPolygonShape
                              ? undefined
                              : () => {
                                  if (!isMeasuring && !draggingStructureId && !draggingTreeId && !isPanning) {
                                    setHoveredPlanItem({ kind: 'structure', structureId: zone.id, posIndex: idx });
                                  }
                                }
                          }
                          onMouseLeave={
                            hasPolygonShape
                              ? undefined
                              : () => {
                                  setHoveredPlanItem((prev) =>
                                    prev?.kind === 'structure' && prev.structureId === zone.id && prev.posIndex === idx ? null : prev
                                  );
                                }
                          }
                          onClick={hasPolygonShape ? undefined : (e) => handleStructureClick(e, zone.id)}
                          className={`absolute flex items-center justify-center ${hasPolygonShape ? 'pointer-events-none' : interactiveClass} ${isDragging ? 'z-30 opacity-70' : ''}`}
                          style={{
                            left,
                            top,
                            width,
                            height: effectiveHeight,
                            zIndex: isDragging ? 30 : 3,
                            transform: rotation ? `rotate(${rotation}deg)` : undefined,
                            transformOrigin: 'center center',
                          }}
                        >
                          {hasPolygonShape ? (() => {
                            const polyPts = zone.shapePoints!;
                            const patId = `excl-pat-${zone.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${idx}`;
                            const anchor = getLocalPolygonLabelAnchor(polyPts, widthCm, heightCm);
                            const anchorLeftPct = ((anchor.x + widthCm / 2) / Math.max(1, widthCm)) * 100;
                            const anchorTopPct = ((anchor.y + heightCm / 2) / Math.max(1, heightCm)) * 100;
                            const stepPx = Math.max(12, Math.round(26 / Math.max(0.25, zoom)));
                            return (
                              <div className="relative w-full h-full pointer-events-none">
                                <svg
                                  width={width}
                                  height={height}
                                  viewBox={`${-widthCm / 2} ${-heightCm / 2} ${widthCm} ${heightCm}`}
                                  className="overflow-visible pointer-events-none block"
                                >
                                  <defs>
                                    <pattern id={patId} width={stepPx} height={stepPx} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                                      <rect width={stepPx} height={stepPx} fill="rgba(220, 38, 38, 0.14)" />
                                      <line x1="0" y1="0" x2="0" y2={stepPx} stroke="rgba(220, 38, 38, 0.34)" strokeWidth={Math.max(2, stepPx * 0.18)} />
                                    </pattern>
                                  </defs>
                                  <polygon
                                    points={polyPts.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                                    fill={`url(#${patId})`}
                                    stroke="#dc2626"
                                    strokeWidth={2}
                                    strokeDasharray="6 4"
                                    vectorEffect="non-scaling-stroke"
                                    className={interactiveClass}
                                    onMouseDown={startZoneDrag}
                                    onMouseEnter={() => {
                                      if (!isMeasuring && !draggingStructureId && !draggingTreeId && !isPanning) {
                                        setHoveredPlanItem({ kind: 'structure', structureId: zone.id, posIndex: idx });
                                      }
                                    }}
                                    onMouseLeave={() => {
                                      setHoveredPlanItem((prev) =>
                                        prev?.kind === 'structure' && prev.structureId === zone.id && prev.posIndex === idx ? null : prev
                                      );
                                    }}
                                    onClick={(e) => handleStructureClick(e, zone.id)}
                                  />
                                </svg>
                                <span
                                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-700/90 text-white text-[10px] font-semibold shadow-xs whitespace-normal break-words max-w-[140px] text-center"
                                  style={{ left: `${anchorLeftPct}%`, top: `${anchorTopPct}%` }}
                                >
                                  <Ban className="w-3 h-3 shrink-0" />
                                  <span>{zone.name || 'Zone interdite'}</span>
                                </span>
                              </div>
                            );
                          })() : (
                            <div
                              className={`w-full h-full flex items-center justify-center border-2 border-dashed border-red-600 ${
                                isCircularZone ? 'rounded-full' : 'rounded-lg'
                              }`}
                              style={{
                                backgroundImage:
                                  'repeating-linear-gradient(45deg, rgba(220,38,38,0.16) 0, rgba(220,38,38,0.16) 8px, rgba(254,226,226,0.22) 8px, rgba(254,226,226,0.22) 16px)',
                              }}
                            >
                              <div className="flex flex-col items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-700/90 text-white text-[10px] font-semibold shadow-xs whitespace-normal break-words max-w-[calc(100%-8px)] text-center">
                                <span className="inline-flex items-center gap-1">
                                  <Ban className="w-3 h-3 shrink-0" />
                                  <span>{zone.name || 'Zone interdite'}</span>
                                </span>
                                {isCircularZone && width >= 46 && (
                                  <span className="text-[9px] font-mono text-red-100 leading-none">
                                    Ø {formatMetersLabel(widthCm)}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    });
                  })}

                {/* 4-Corner Perspective Warp Handles (when active in background calibration) */}
                {hasBgImage && isBgCalibrating && isBgWarpMode && (
                  <>
                    <svg
                      width={canvasW}
                      height={canvasH}
                      className="absolute inset-0 pointer-events-none z-35 overflow-visible print:hidden"
                    >
                      <polygon
                        points={BG_WARP_ANCHORS.map((a, idx) => {
                          const x = (a.u + (bgWarp[idx]?.dx || 0)) * canvasW;
                          const y = (a.v + (bgWarp[idx]?.dy || 0)) * canvasH;
                          return `${x},${y}`;
                        }).join(' ')}
                        fill="rgba(245, 158, 11, 0.06)"
                        stroke="#d97706"
                        strokeWidth={1.75}
                        strokeDasharray="6 4"
                      />
                    </svg>
                    {BG_WARP_ANCHORS.map((anchor, idx) => {
                      const xPx = (anchor.u + (bgWarp[idx]?.dx || 0)) * canvasW;
                      const yPx = (anchor.v + (bgWarp[idx]?.dy || 0)) * canvasH;
                      const isActiveCorner = draggingBgWarpIdx === idx;
                      return (
                        <div
                          key={anchor.short}
                          onMouseDown={(e) => {
                            if (e.button !== 0 || isHandActive) return;
                            e.preventDefault();
                            e.stopPropagation();
                            setHoveredPlanItem(null);
                            bgWarpDragRef.current = {
                              idx,
                              clientX: e.clientX,
                              clientY: e.clientY,
                              startDx: bgWarp[idx]?.dx || 0,
                              startDy: bgWarp[idx]?.dy || 0,
                              latestWarp: bgWarp,
                              moved: false,
                            };
                            setDraggingBgWarpIdx(idx);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className={`absolute z-40 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 px-2 py-1 rounded-full shadow-lg border-2 text-[10px] font-bold select-none cursor-grab active:cursor-grabbing transition-transform print:hidden ${
                            isActiveCorner
                              ? 'bg-amber-600 border-white text-white scale-110'
                              : 'bg-white/95 border-amber-500 text-amber-900 hover:scale-105'
                          }`}
                          style={{ left: xPx, top: yPx }}
                          title={`Coin ${anchor.label} — glisser pour déformer ce secteur de la photo sans déplacer les autres coins`}
                        >
                          <span className="w-2 h-2 rounded-full bg-amber-500 border border-white shrink-0" />
                          <span>{anchor.short}</span>
                        </div>
                      );
                    })}
                  </>
                )}
                {/* Render structures */}
                {structuresInCurrentTerrain.map(structure => {
                  return structure.positions.map((p, idx) => {
                    const liveNeighborOverride = liveLinearNeighborUpdates.find((u) => u.id === structure.id);
                    const widthCm = liveNeighborOverride ? liveNeighborOverride.width : (structure.width || 200);
                    const heightCm = liveNeighborOverride ? liveNeighborOverride.height : (structure.height || 200);
                    const width = widthCm * zoom;
                    const height = heightCm * zoom;
                    const isLandmark = structure.type === 'landmark';
                    const hasPolygonShape =
                      !isLandmark && Array.isArray(structure.shapePoints) && structure.shapePoints.length >= 3;
                    const rotation = isLandmark
                      ? 0
                      : liveNeighborOverride
                        ? liveNeighborOverride.rotation
                        : (Number(structure.rotation) || 0);
                    const isThin = !isLandmark && !hasPolygonShape && height < 22;
                    const hitWidth = isLandmark || hasPolygonShape ? width : Math.max(18, width);
                    const hitHeight = isLandmark || hasPolygonShape ? height : Math.max(18, height);
                    const visualHeight = isLandmark ? height : Math.max(5, height);
                    const isDragging = draggingStructureId === structure.id;
                    const isLiveJointMoved = Boolean(liveNeighborOverride);
                    const Icon = (isLandmark && structure.icon && ICON_MAP[structure.icon as keyof typeof ICON_MAP]) ? ICON_MAP[structure.icon as keyof typeof ICON_MAP] : null;

                    const centerX = liveNeighborOverride
                      ? liveNeighborOverride.cx * zoom
                      : isDragging && mousePos
                        ? mousePos.x
                        : p.x * zoom;
                    const centerY = liveNeighborOverride
                      ? liveNeighborOverride.cy * zoom
                      : isDragging && mousePos
                        ? mousePos.y
                        : p.y * zoom;
                    const left = centerX - hitWidth / 2;
                    const top = centerY - hitHeight / 2;

                    const startStructureDrag = (e: React.MouseEvent) => {
                      if (e.button === 1 || isHandActive) return;
                      if (
                        isAddingStructure ||
                        Boolean(redrawingStructureId) ||
                        Boolean(redrawingPolygonStructureId)
                      ) {
                        return;
                      }
                      e.stopPropagation();
                      if (e.button !== 0) return;
                      if (isMeasuring || isPlanLocked || !containerRef.current) return;

                      const rect = containerRef.current.getBoundingClientRect();
                      const mouseX = e.clientX - rect.left;
                      const mouseY = e.clientY - rect.top;

                      const elementCenterX = p.x * zoom;
                      const elementCenterY = p.y * zoom;

                      setDragOffset({
                        x: mouseX - elementCenterX,
                        y: mouseY - elementCenterY
                      });
                      setDragStartMousePos({ x: mouseX, y: mouseY });
                      setDraggingStructureId(structure.id);
                      setHoveredPlanItem(null);
                      setIsActuallyDragging(false);
                    };

                    return (
                      <div
                        key={`${structure.id}-${idx}`}
                        onMouseDown={hasPolygonShape ? undefined : startStructureDrag}
                        onMouseEnter={
                          hasPolygonShape
                            ? undefined
                            : () => {
                                if (!isMeasuring && !draggingStructureId && !draggingTreeId && !isPanning) {
                                  setHoveredPlanItem({ kind: 'structure', structureId: structure.id, posIndex: idx });
                                }
                              }
                        }
                        onMouseLeave={
                          hasPolygonShape
                            ? undefined
                            : () => {
                                setHoveredPlanItem((prev) =>
                                  prev?.kind === 'structure' && prev.structureId === structure.id && prev.posIndex === idx
                                    ? null
                                    : prev
                                );
                              }
                        }
                        onClick={hasPolygonShape ? undefined : (e) => handleStructureClick(e, structure.id)}
                        className={`absolute flex items-center justify-center ${
                          hasPolygonShape
                            ? 'pointer-events-none'
                            : isMeasuring || Boolean(repositioningMeasure)
                              ? 'pointer-events-none cursor-crosshair'
                              : isPanning
                                ? 'cursor-grabbing hover:z-10'
                                : isHandActive
                                  ? 'cursor-grab hover:z-10'
                                  : isPlanLocked
                                    ? 'cursor-pointer hover:z-10'
                                    : 'cursor-move hover:z-10'
                        } group ${isDragging ? 'z-30 opacity-70' : ''}`}
                        style={{
                          left,
                          top,
                          width: hitWidth,
                          height: hitHeight,
                          zIndex: isDragging ? 30 : structure.isBackground ? 1 : 4,
                          transform: rotation ? `rotate(${rotation}deg)` : undefined,
                          transformOrigin: 'center center',
                        }}
                      >
                        {isLandmark ? (
                          Icon ? (
                            <Icon className="w-1/2 h-1/2 text-stone-600 opacity-80" />
                          ) : (
                            <span className="text-xs font-medium text-stone-700 px-1 text-center leading-tight whitespace-normal break-words">{structure.name}</span>
                          )
                        ) : hasPolygonShape ? (() => {
                          const visualMeta = getStructureVisualMeta(structure, false);
                          const polyPts = structure.shapePoints!;
                          const polySvgPoints = polyPts.map((pt) => `${pt.x},${pt.y}`).join(' ');
                          const patId = `poly-pat-${structure.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${idx}`;
                          const rawColor = structure.color || '#78716c';
                          const isDefNeutral = ['#78716c', '#44403c', '#57534e', 'transparent', ''].includes(
                            String(rawColor).toLowerCase()
                          );
                          const baseFill =
                            visualMeta.kind === 'greenhouse'
                              ? isDefNeutral
                                ? 'rgba(224, 242, 254, 0.44)'
                                : `${rawColor}2e`
                              : visualMeta.kind === 'water'
                                ? isDefNeutral
                                  ? 'rgba(125, 211, 252, 0.56)'
                                  : `${rawColor}52`
                                : visualMeta.kind === 'hedge'
                                  ? isDefNeutral
                                    ? 'rgba(74, 222, 128, 0.36)'
                                    : `${rawColor}52`
                                  : visualMeta.kind === 'wood'
                                    ? isDefNeutral
                                      ? 'rgba(217, 119, 6, 0.34)'
                                      : `${rawColor}56`
                                    : visualMeta.kind === 'path'
                                      ? isDefNeutral
                                        ? 'rgba(214, 211, 209, 0.64)'
                                        : `${rawColor}48`
                                      : visualMeta.kind === 'vegetable_garden'
                                        ? isDefNeutral
                                          ? 'rgba(146, 102, 54, 0.28)'
                                          : `${rawColor}30`
                                        : `${rawColor}78`;
                          const anchor = getLocalPolygonLabelAnchor(polyPts, widthCm, heightCm);
                          const anchorLeftPct = ((anchor.x + widthCm / 2) / Math.max(1, widthCm)) * 100;
                          const anchorTopPct = ((anchor.y + heightCm / 2) / Math.max(1, heightCm)) * 100;
                          const stepPx = Math.max(12, Math.round(28 / Math.max(0.25, zoom)));
                          const polyInteractiveClass =
                            isMeasuring || Boolean(repositioningMeasure)
                              ? 'pointer-events-none cursor-crosshair'
                              : isPanning
                                ? 'pointer-events-auto cursor-grabbing'
                                : isHandActive
                                  ? 'pointer-events-auto cursor-grab'
                                  : isPlanLocked
                                    ? 'pointer-events-auto cursor-pointer'
                                    : 'pointer-events-auto cursor-move';

                          return (
                            <div className="relative w-full h-full pointer-events-none">
                              <svg
                                width={width}
                                height={visualHeight}
                                viewBox={`${-widthCm / 2} ${-heightCm / 2} ${widthCm} ${heightCm}`}
                                className="overflow-visible pointer-events-none block"
                              >
                                <defs>
                                  <pattern
                                    id={patId}
                                    width={stepPx}
                                    height={stepPx}
                                    patternUnits="userSpaceOnUse"
                                    patternTransform={visualMeta.kind === 'building' ? 'rotate(45)' : undefined}
                                  >
                                    <rect width={stepPx} height={stepPx} fill={baseFill} />
                                    {visualMeta.kind === 'greenhouse' && (
                                      <line
                                        x1="0"
                                        y1={stepPx / 2}
                                        x2={stepPx}
                                        y2={stepPx / 2}
                                        stroke="rgba(2, 132, 199, 0.32)"
                                        strokeWidth={Math.max(1.5, stepPx * 0.1)}
                                      />
                                    )}
                                    {visualMeta.kind === 'building' && (
                                      <line
                                        x1="0"
                                        y1="0"
                                        x2="0"
                                        y2={stepPx}
                                        stroke="rgba(255,255,255,0.28)"
                                        strokeWidth={Math.max(2, stepPx * 0.16)}
                                      />
                                    )}
                                    {visualMeta.kind === 'path' && (
                                      <path
                                        d={`M ${stepPx} 0 L 0 0 0 ${stepPx}`}
                                        fill="none"
                                        stroke="rgba(87, 83, 78, 0.25)"
                                        strokeWidth={Math.max(1.5, stepPx * 0.08)}
                                      />
                                    )}
                                    {visualMeta.kind === 'wood' && (
                                      <line
                                        x1="0"
                                        y1={stepPx / 2}
                                        x2={stepPx}
                                        y2={stepPx / 2}
                                        stroke="rgba(120, 53, 15, 0.28)"
                                        strokeWidth={Math.max(1.5, stepPx * 0.08)}
                                      />
                                    )}
                                    {visualMeta.kind === 'water' && (
                                      <path
                                        d={`M 0 ${stepPx * 0.45} Q ${stepPx * 0.5} ${stepPx * 0.25} ${stepPx} ${stepPx * 0.45}`}
                                        fill="none"
                                        stroke="rgba(255,255,255,0.45)"
                                        strokeWidth={Math.max(1.5, stepPx * 0.1)}
                                      />
                                    )}
                                    {visualMeta.kind === 'hedge' && (
                                      <circle
                                        cx={stepPx / 2}
                                        cy={stepPx / 2}
                                        r={Math.max(2, stepPx * 0.18)}
                                        fill="rgba(21, 128, 61, 0.28)"
                                      />
                                    )}
                                    {visualMeta.kind === 'vegetable_garden' && (
                                      <>
                                        <rect
                                          x="0"
                                          y={stepPx * 0.15}
                                          width={stepPx}
                                          height={stepPx * 0.36}
                                          fill="rgba(120, 74, 32, 0.32)"
                                        />
                                        <rect
                                          x="0"
                                          y={stepPx * 0.51}
                                          width={stepPx}
                                          height={stepPx * 0.24}
                                          fill="rgba(77, 124, 15, 0.28)"
                                        />
                                      </>
                                    )}
                                  </pattern>
                                </defs>
                                <polygon
                                  points={polySvgPoints}
                                  fill={`url(#${patId})`}
                                  stroke={isDragging ? '#10b981' : visualMeta.borderColor}
                                  strokeWidth={isDragging ? 3 : 2}
                                  strokeDasharray={visualMeta.borderStyle === 'dashed' ? '6 4' : undefined}
                                  strokeLinejoin="round"
                                  vectorEffect="non-scaling-stroke"
                                  className={`${polyInteractiveClass} transition-colors group-hover:stroke-emerald-500`}
                                  onMouseDown={startStructureDrag}
                                  onMouseEnter={() => {
                                    if (!isMeasuring && !draggingStructureId && !draggingTreeId && !isPanning) {
                                      setHoveredPlanItem({ kind: 'structure', structureId: structure.id, posIndex: idx });
                                    }
                                  }}
                                  onMouseLeave={() => {
                                    setHoveredPlanItem((prev) =>
                                      prev?.kind === 'structure' && prev.structureId === structure.id && prev.posIndex === idx
                                        ? null
                                        : prev
                                    );
                                  }}
                                  onClick={(e) => handleStructureClick(e, structure.id)}
                                />
                              </svg>
                              {structure.name && (
                                <span
                                  className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 ${
                                    width < 72 ? 'text-[9.5px]' : 'text-[11px]'
                                  } font-semibold px-1.5 py-0.5 rounded shadow-xs text-center leading-snug max-w-[140px] whitespace-normal break-words [overflow-wrap:anywhere] ${
                                    visualMeta.kind === 'water' || visualMeta.kind === 'path' || visualMeta.kind === 'greenhouse' || visualMeta.kind === 'vegetable_garden'
                                      ? 'text-stone-900 bg-white/80 backdrop-blur-[1px] border border-white/80'
                                      : 'text-white bg-stone-900/50 backdrop-blur-[1px]'
                                  }`}
                                  style={{
                                    left: `${anchorLeftPct}%`,
                                    top: `${anchorTopPct}%`,
                                  }}
                                >
                                  {structure.name}
                                </span>
                              )}
                            </div>
                          );
                        })() : (() => {
                          const visualMeta = getStructureVisualMeta(structure, isThin);
                          const isLin = isThin && isLinearStructure(structure);
                          const connectedEnds = isLin
                            ? getLinearStructureConnectedEnds(structuresInCurrentTerrain, structure, 14)
                            : { startConnected: false, endConnected: false };
                          const leftPadPx = connectedEnds.startConnected ? Math.max(2, visualHeight * 0.5) : 0;
                          const rightPadPx = connectedEnds.endConnected ? Math.max(2, visualHeight * 0.5) : 0;
                          const visualWidthPx = width + leftPadPx + rightPadPx;
                          const shiftXPx = (rightPadPx - leftPadPx) / 2;
                          return (
                            <div
                              className={`relative flex items-center justify-center overflow-hidden transition-shadow group-hover:ring-2 group-hover:ring-emerald-400 ${isDragging || isLiveJointMoved ? 'ring-2 ring-emerald-500' : ''}`}
                              style={{
                                width: visualWidthPx,
                                height: visualHeight,
                                transform: shiftXPx ? `translateX(${shiftXPx}px)` : undefined,
                                ...visualMeta.style,
                                border: `${isThin ? 1.5 : 2}px ${visualMeta.borderStyle} ${visualMeta.borderColor}`,
                                borderRadius:
                                  connectedEnds.startConnected || connectedEnds.endConnected
                                    ? '1px'
                                    : visualMeta.borderRadius,
                              }}
                            >
                              {isThin ? (
                                structure.name && (
                                  <span
                                    className="absolute -top-5 left-1/2 -translate-x-1/2 bg-stone-800/85 text-white text-[10px] font-medium px-1.5 py-0.5 rounded shadow-sm whitespace-nowrap pointer-events-none"
                                  >
                                    {structure.name}
                                  </span>
                                )
                              ) : (
                                structure.name && (
                                  <span
                                    className={`${width < 72 ? 'text-[9.5px]' : 'text-[11px]'} font-semibold px-1.5 py-0.5 rounded shadow-xs text-center leading-snug max-w-[calc(100%-6px)] whitespace-normal break-words [overflow-wrap:anywhere] ${
                                      visualMeta.kind === 'water' || visualMeta.kind === 'path' || visualMeta.kind === 'greenhouse' || visualMeta.kind === 'vegetable_garden'
                                        ? 'text-stone-900 bg-white/75 backdrop-blur-[1px] border border-white/80'
                                        : 'text-white bg-stone-900/45 backdrop-blur-[1px]'
                                    }`}
                                  >
                                    {structure.name}
                                  </span>
                                )
                              )}
                            </div>
                          );
                        })()}

                        {showCoordinates && !showPollinationLayer && (
                          <div
                            className="absolute -bottom-5 left-1/2 bg-stone-800/90 text-white text-[9px] px-1.5 py-0.5 rounded-md shadow-sm whitespace-nowrap pointer-events-none z-20 font-mono border border-stone-600"
                            style={{
                              transform: rotation
                                ? `translateX(-50%) rotate(${-rotation}deg)`
                                : 'translateX(-50%)',
                            }}
                          >
                            {Math.round(p.x)}, {Math.round(p.y)}
                          </div>
                        )}
                      </div>
                    );
                  });
                })}

                {/* Render Non-Fruit Shade Trees Layer */}
                {showShadeTreesLayer &&
                  shadeTreesInCurrentTerrain.map((shadeTree) => {
                    return shadeTree.positions.map((p, idx) => {
                      const diameterCm = Math.max(40, Number(shadeTree.width) || 600);
                      const diameterPx = diameterCm * zoom;
                      const vHeightCm = resolveStructureHeightCm(shadeTree);
                      const isDragging = draggingStructureId === shadeTree.id;
                      const centerX = isDragging && mousePos ? mousePos.x : p.x * zoom;
                      const centerY = isDragging && mousePos ? mousePos.y : p.y * zoom;
                      const left = centerX - diameterPx / 2;
                      const top = centerY - diameterPx / 2;
                      const baseColor = shadeTree.color || '#3f6212';

                      const startShadeDrag = (e: React.MouseEvent) => {
                        if (e.button === 1 || isHandActive || isEditingBorderHedges) return;
                        if (isAddingStructure || Boolean(redrawingStructureId) || Boolean(redrawingPolygonStructureId)) return;
                        e.stopPropagation();
                        if (e.button !== 0 || isMeasuring || isPlanLocked || !containerRef.current) return;
                        const rect = containerRef.current.getBoundingClientRect();
                        const mx = e.clientX - rect.left;
                        const my = e.clientY - rect.top;
                        setDragOffset({ x: mx - p.x * zoom, y: my - p.y * zoom });
                        setDragStartMousePos({ x: mx, y: my });
                        setDraggingStructureId(shadeTree.id);
                        setHoveredPlanItem(null);
                        setIsActuallyDragging(false);
                      };

                      return (
                        <div
                          key={`shade-tree-${shadeTree.id}-${idx}`}
                          onMouseDown={startShadeDrag}
                          onMouseEnter={() => {
                            if (!isMeasuring && !draggingStructureId && !draggingTreeId && !isPanning) {
                              setHoveredPlanItem({ kind: 'structure', structureId: shadeTree.id, posIndex: idx });
                            }
                          }}
                          onMouseLeave={() => {
                            setHoveredPlanItem((prev) =>
                              prev?.kind === 'structure' && prev.structureId === shadeTree.id && prev.posIndex === idx ? null : prev
                            );
                          }}
                          onClick={(e) => handleStructureClick(e, shadeTree.id)}
                          className={`absolute rounded-full flex items-center justify-center transition-shadow group ${
                            isMeasuring || Boolean(repositioningMeasure) || isEditingBorderHedges
                              ? 'pointer-events-none cursor-crosshair'
                              : isPanning
                                ? 'cursor-grabbing hover:z-10'
                                : isHandActive
                                  ? 'cursor-grab hover:z-10'
                                  : isPlanLocked
                                    ? 'cursor-pointer hover:z-10'
                                    : 'cursor-move hover:z-10'
                          } ${isDragging ? 'z-30 opacity-70' : ''}`}
                          style={{
                            left,
                            top,
                            width: diameterPx,
                            height: diameterPx,
                            zIndex: isDragging ? 30 : 6,
                            background: `radial-gradient(circle, ${baseColor}42 0%, ${baseColor}22 68%, ${baseColor}14 100%)`,
                            border: `2px dashed ${baseColor}`,
                          }}
                        >
                          <div
                            className="w-7 h-7 rounded-full flex items-center justify-center shadow-sm border border-white/90"
                            style={{ backgroundColor: baseColor }}
                          >
                            <TreePine className="w-4 h-4 text-white" />
                          </div>
                          {showTreeNames && !isDragging && (
                            <span
                              className="pointer-events-none absolute -bottom-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-stone-900/80 text-white text-[10px] font-medium whitespace-nowrap shadow-xs"
                            >
                              {shadeTree.name || "Arbre d'ombrage"} · H {formatMetersLabel(vHeightCm)}
                            </span>
                          )}
                        </div>
                      );
                    });
                  })}

                {/* Render trees */}
                {(() => {
                  const activeMeta = getActivePlacementMetrics();
                  const ghostOrigin =
                    mousePos && !isMeasuring
                      ? { x: Math.round(mousePos.x / zoom), y: Math.round(mousePos.y / zoom) }
                      : isAddingTree && newTree.positionX !== undefined && newTree.positionY !== undefined
                      ? { x: Math.round(newTree.positionX), y: Math.round(newTree.positionY) }
                      : null;

                  const activeProximity =
                    ghostOrigin && activeMeta.kind === 'tree'
                      ? computeProximityAnalysis(
                          ghostOrigin.x,
                          ghostOrigin.y,
                          activeMeta.radiusX,
                          placedTrees,
                          structuresInCurrentTerrain,
                          encyclopedia,
                          activeMeta.excludeId,
                          config
                        )
                      : null;

                  return (
                    <>
                      {placedTrees.map(tree => {
                        const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim());
                        const spacing = resolveTreeSpacingCm(tree, encyclopedia, config, placedTrees);
                        const radius = (spacing / 2) * zoom;
                        const customColor = encEntry?.color || '#059669';
                        const IconComponent = ICON_MAP[encEntry?.icon || ''] || Trees;
                        const isSelected = tree.id === selectedTreeId;
                        const linkInfo = getTreeCatalogLinkInfo(tree);
                        const isLegacyTree = linkInfo.status !== 'catalog';
                        const isOverlappingWithGhost = Boolean(activeProximity?.overlappingTreeIds.has(tree.id));

                        const left = (tree.positionX * zoom) - radius;
                        const top = (tree.positionY * zoom) - radius;
                        const partnerInfo = pollinationPartnerMap.get(tree.id);
                        const isPollinationSpeciesMember =
                          showPollinationLayer &&
                          pollinationScope === 'species' &&
                          Boolean(pollinationActiveSpeciesKey) &&
                          (tree.species || '').trim().toLowerCase() === pollinationActiveSpeciesKey;
                        const isPollinationDimmed =
                          showPollinationLayer &&
                          ((pollinationScope === 'selected' &&
                            Boolean(selectedTreeDetails) &&
                            !isSelected &&
                            !partnerInfo) ||
                            (pollinationScope === 'species' &&
                              Boolean(pollinationActiveSpeciesKey) &&
                              !pollinationSpeciesConnectedIds.has(tree.id)));
                        const isLegendMatch = !legendHighlightFilter
                          ? true
                          : legendHighlightFilter.kind === 'species'
                            ? (tree.species || '').toLowerCase().trim() ===
                              legendHighlightFilter.species.toLowerCase().trim()
                            : legendHighlightFilter.kind === 'overlap'
                              ? overlappingPlacedTreeIds.has(tree.id)
                              : Boolean(tree.isLocked);
                        const isLegendDimmed = Boolean(legendHighlightFilter) && !isLegendMatch;
                        const isLegendHighlighted = Boolean(legendHighlightFilter) && isLegendMatch;
                        const legendHighlightRing = isLegendHighlighted && !isSelected
                          ? legendHighlightFilter?.kind === 'overlap'
                            ? 'ring-2 ring-red-500 ring-offset-1 z-10'
                            : legendHighlightFilter?.kind === 'locked'
                              ? 'ring-2 ring-amber-500 ring-offset-1 z-10'
                              : 'ring-2 ring-emerald-400 ring-offset-1 z-10'
                          : '';
                        const partnerRingClass =
                          partnerInfo && partnerInfo.direction !== 'incompatible'
                            ? partnerInfo.direction === 'incoming'
                              ? 'ring-2 ring-purple-500 ring-offset-1 z-10'
                              : partnerInfo.direction === 'outgoing'
                                ? 'ring-2 ring-sky-500 ring-offset-1 z-10'
                                : 'ring-2 ring-emerald-500 ring-offset-1 z-10'
                            : isPollinationSpeciesMember && !isSelected
                              ? 'ring-2 ring-pink-500 ring-offset-1 z-10'
                              : '';
                        
                        const canopyPx = spacing * zoom;
                        const isMicroZoom = canopyPx < 18;
                        const badgeSize = isMicroZoom
                          ? Math.max(6, Math.round(canopyPx * 0.36))
                          : Math.max(10, Math.min(28, Math.round(canopyPx * 0.28)));
                        const iconPx = Math.max(7, Math.round(badgeSize * 0.56));
                        const speciesTrimmed = (tree.species || '').trim();
                        const varietyTrimmed = (tree.variety || '').trim();
                        const hasSpeciesPrefix =
                          Boolean(speciesTrimmed && varietyTrimmed) &&
                          varietyTrimmed.toLowerCase().startsWith(speciesTrimmed.toLowerCase());
                        const displayTreeLabel =
                          speciesTrimmed && varietyTrimmed
                            ? hasSpeciesPrefix
                              ? varietyTrimmed
                              : `${speciesTrimmed} · ${varietyTrimmed}`
                            : speciesTrimmed || varietyTrimmed || '';
                        const shadeRisk = shadeRiskMap.get(tree.id);
                        const shadeRiskMatchesFilter =
                          showShadeRiskFilter &&
                          shadeRisk &&
                          shadeRiskLevelRank(shadeRisk.riskLevel) >= shadeRiskLevelRank(shadeRiskMinLevel);
                        const isShadeRiskDimmed = showShadeRiskFilter && !shadeRiskMatchesFilter;
                        const focusCastImpact = castImpactByTreeId.get(tree.id);
                        const focusReceivedSource = receivedSourceMap.get(tree.id);
                        const simImpact = simImpactByTreeId.get(tree.id);
                        const isShadowFocusDimmed =
                          isTreeShadowFocusActive &&
                          !isSelected &&
                          !focusCastImpact &&
                          !focusReceivedSource;
                        const shadowFocusRingClass = !isSelected
                          ? simImpact
                            ? simImpact.becomesRisky
                              ? 'ring-[3px] ring-red-600 ring-offset-1 z-10'
                              : 'ring-[3px] ring-violet-600 ring-offset-1 z-10'
                            : focusCastImpact
                              ? 'ring-[3px] ring-violet-600 ring-offset-1 z-10'
                              : focusReceivedSource
                                ? 'ring-[3px] ring-amber-600 ring-offset-1 z-10'
                                : ''
                          : '';
                        const shadeRiskRingClass = shadeRiskMatchesFilter && !isSelected
                          ? shadeRisk.riskLevel === 'critical'
                            ? 'ring-[3px] ring-red-600 ring-offset-1 z-10'
                            : shadeRisk.riskLevel === 'high'
                              ? 'ring-[3px] ring-orange-500 ring-offset-1 z-10'
                              : shadeRisk.riskLevel === 'moderate'
                                ? 'ring-2 ring-amber-400 ring-offset-1 z-10'
                                : 'ring-2 ring-yellow-400 ring-offset-1 z-10'
                          : '';
                        const shouldShowName =
                          showTreeNames &&
                          !showPollinationLayer &&
                          !isPollinationDimmed &&
                          !isLegendDimmed &&
                          !isShadeRiskDimmed &&
                          Boolean(displayTreeLabel) &&
                          (canopyPx >= 15 || isSelected || isLegendHighlighted || shadeRiskMatchesFilter || Boolean(focusCastImpact) || Boolean(focusReceivedSource) || Boolean(simImpact));

                        return (
                          <div
                            key={tree.id}
                            onMouseDown={(e) => {
                              setHoveredPlanItem(null);
                              handleTreeMouseDown(e, tree.id);
                            }}
                            onMouseEnter={() => {
                              if (!isMeasuring && !draggingTreeId && !draggingStructureId && !isPanning) {
                                setHoveredPlanItem({ kind: 'tree', treeId: tree.id });
                              }
                            }}
                            onMouseLeave={() => {
                              setHoveredPlanItem((prev) =>
                                prev?.kind === 'tree' && prev.treeId === tree.id ? null : prev
                              );
                            }}
                            onClick={(e) => handleTreeClick(e, tree.id)}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (isMeasuring || isHandActive || wasPanningRef.current) return;
                              setSurveyTarget(null);
                              setSelectedTreeId(tree.id);
                              setIsAddingTree(false);
                              setIsEditingTree(false);
                              centerOnTree(tree);
                            }}
                            className={`absolute rounded-full flex items-center justify-center transition-all group ${
                              isMeasuring || Boolean(repositioningMeasure)
                                ? 'pointer-events-none cursor-crosshair'
                                : `${
                                    isPanning
                                      ? 'cursor-grabbing'
                                      : isHandActive
                                        ? 'cursor-grab'
                                        : 'cursor-pointer'
                                  } hover:ring-2 hover:ring-emerald-400 hover:z-10`
                            } ${
                              isSelected
                                ? 'ring-2 ring-emerald-500 ring-offset-1 z-10 scale-105'
                                : shadowFocusRingClass || shadeRiskRingClass || partnerRingClass || legendHighlightRing
                            } ${isOverlappingWithGhost ? 'ring-2 ring-red-500 ring-offset-1 z-20 animate-pulse' : ''} ${draggingTreeId === tree.id ? 'opacity-0' : ''}`}
                            style={{
                              left,
                              top,
                              width: canopyPx,
                              height: canopyPx,
                              zIndex: isSelected ? 12 : (shadeRiskMatchesFilter || focusCastImpact || focusReceivedSource) ? 10 : 6,
                              opacity:
                                isLegendDimmed || isShadeRiskDimmed
                                  ? 0.25
                                  : isShadowFocusDimmed
                                    ? 0.42
                                    : isPollinationDimmed
                                      ? 0.38
                                      : 1,
                              filter: isLegendDimmed || isShadeRiskDimmed ? 'grayscale(55%)' : undefined,
                              background: isOverlappingWithGhost
                                ? 'rgba(239, 68, 68, 0.22)'
                                : `radial-gradient(circle at 34% 30%, rgba(255,255,255,0.34) 0%, ${customColor}44 28%, ${customColor}28 64%, ${customColor}12 88%, ${customColor}08 100%)`,
                              border: isOverlappingWithGhost
                                ? '2px dashed #ef4444'
                                : isLegacyTree
                                ? '2px dashed #d97706'
                                : `${canopyPx < 24 ? 1.25 : 1.75}px solid ${customColor}`,
                              boxShadow: isSelected
                                ? `0 0 18px ${customColor}66, 0 4px 10px rgba(0,0,0,0.14)`
                                : '0 4px 10px rgba(28, 25, 23, 0.11), inset 0 1px 6px rgba(255,255,255,0.36)'
                            }}
                          >
                            {/* Subtle inner foliage crown ring at comfortable zoom */}
                            {canopyPx >= 44 && !isOverlappingWithGhost && (
                              <div
                                className="absolute rounded-full pointer-events-none"
                                style={{
                                  inset: '16%',
                                  border: `1px dashed ${customColor}42`,
                                }}
                              />
                            )}
                            {/* Hairline trunk center crosshair when zoomed in or selected */}
                            {(canopyPx >= 34 || isSelected) && (
                              <div
                                className="absolute pointer-events-none"
                                style={{
                                  width: badgeSize + 10,
                                  height: badgeSize + 10,
                                }}
                              >
                                <div
                                  className="absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2"
                                  style={{ backgroundColor: 'rgba(107, 68, 35, 0.35)' }}
                                />
                                <div
                                  className="absolute top-1/2 left-0 right-0 h-px -translate-y-1/2"
                                  style={{ backgroundColor: 'rgba(107, 68, 35, 0.35)' }}
                                />
                              </div>
                            )}
                            {(shouldShowName || (showCoordinates && !showPollinationLayer)) && (() => {
                              const treeCenterX = tree.positionX * zoom;
                              const treeCenterY = tree.positionY * zoom;
                              const maxLabelW = zoom < 0.22 ? 190 : 250;
                              const estTextPx = shouldShowName
                                ? Math.min(
                                    maxLabelW,
                                    Math.max(56, displayTreeLabel.length * (zoom < 0.22 ? 5.3 : 6.0) + 16)
                                  )
                                : 78;
                              const halfEstW = estTextPx / 2;
                              const nearLeftEdge = treeCenterX - halfEstW < 4;
                              const nearRightEdge = !nearLeftEdge && treeCenterX + halfEstW > canvasW - 4;
                              const placeLabelAbove =
                                canvasH - (treeCenterY + radius) < 28 && treeCenterY - radius > 28;
                              const horizAlignClass = nearLeftEdge
                                ? 'items-start'
                                : nearRightEdge
                                  ? 'items-end'
                                  : 'items-center';
                              const labelContainerStyle: React.CSSProperties = {
                                left: nearLeftEdge ? Math.round(4 - left) : nearRightEdge ? 'auto' : '50%',
                                right: nearRightEdge
                                  ? Math.round(4 - (canvasW - (left + canopyPx)))
                                  : undefined,
                                top: placeLabelAbove
                                  ? undefined
                                  : treeCenterY + radius < 2
                                    ? Math.round(4 - top)
                                    : canopyPx + 2,
                                bottom: placeLabelAbove ? canopyPx + 2 : undefined,
                                transform: nearLeftEdge || nearRightEdge ? undefined : 'translateX(-50%)',
                              };

                              return (
                                <div
                                  className={`absolute flex flex-col gap-0.5 pointer-events-none z-20 ${horizAlignClass}`}
                                  style={labelContainerStyle}
                                >
                                  {shouldShowName && (
                                    <div
                                      className={`bg-white/94 backdrop-blur-[1px] text-stone-800 font-semibold rounded-md shadow-xs border border-stone-200/90 w-max whitespace-normal break-words leading-[1.15] ${
                                        nearLeftEdge
                                          ? 'text-left'
                                          : nearRightEdge
                                            ? 'text-right'
                                            : 'text-center'
                                      } ${
                                        zoom < 0.22
                                          ? 'text-[8.5px] px-1 py-[2px] max-w-[190px]'
                                          : 'text-[9.5px] px-1.5 py-0.5 max-w-[250px]'
                                      }`}
                                    >
                                      {displayTreeLabel}
                                    </div>
                                  )}
                                  {showCoordinates && !showPollinationLayer && (
                                    <div className="bg-emerald-800/90 text-white text-[9px] px-1.5 py-0.5 rounded-md shadow-xs whitespace-nowrap font-mono border border-emerald-600 leading-none">
                                      {Math.round(tree.positionX)}, {Math.round(tree.positionY)}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                            {isLegacyTree && (
                              <div
                                className="absolute -top-1 -left-1 bg-amber-500 text-white w-4 h-4 rounded-full shadow-sm z-20 flex items-center justify-center border border-white"
                                title="Ancienne fiche / hors catalogue : cliquez sur l'arbre pour le rattacher au Catalogue"
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                              </div>
                            )}
                            {shadeRiskMatchesFilter && shadeRisk && (
                              <div
                                className={`pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full text-[9px] font-bold shadow-sm border border-white whitespace-nowrap z-25 ${
                                  shadeRisk.riskLevel === 'critical'
                                    ? 'bg-red-600 text-white'
                                    : shadeRisk.riskLevel === 'high'
                                      ? 'bg-orange-500 text-white'
                                      : shadeRisk.riskLevel === 'moderate'
                                        ? 'bg-amber-400 text-stone-950'
                                        : 'bg-yellow-300 text-stone-900'
                                }`}
                              >
                                {shadeRisk.riskLevel === 'critical'
                                  ? 'Critique'
                                  : shadeRisk.riskLevel === 'high'
                                    ? 'Élevé'
                                    : shadeRisk.riskLevel === 'moderate'
                                      ? 'Modéré'
                                      : 'Léger'}{' '}
                                · {shadeRisk.sunExposurePct}%☀
                              </div>
                            )}
                            {simImpact && (
                              <div
                                className={`pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full text-[9px] font-bold shadow-sm border border-white whitespace-nowrap z-25 ${
                                  simImpact.becomesRisky ? 'bg-red-600 text-white' : 'bg-violet-700 text-white'
                                }`}
                              >
                                -{simImpact.addedShadePct}% → {simImpact.afterSunPct}%☀
                              </div>
                            )}
                            {!isSelected && !simImpact && focusCastImpact && (
                              <div className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full text-[9px] font-bold shadow-sm border border-white whitespace-nowrap z-25 bg-violet-600 text-white">
                                Ombré -{focusCastImpact.shadeImpactPct}%
                              </div>
                            )}
                            {!isSelected && !simImpact && !focusCastImpact && focusReceivedSource && (
                              <div className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full text-[9px] font-bold shadow-sm border border-white whitespace-nowrap z-25 bg-amber-600 text-white">
                                Ombre -{focusReceivedSource.contributionPct}%
                              </div>
                            )}
                            {tree.isLocked && (
                              <div className="absolute -top-1 -right-1 bg-amber-500 text-white p-0.5 rounded-full shadow-sm z-20">
                                <Lock className="w-2.5 h-2.5" />
                              </div>
                            )}
                            {/* Trunk point & zoom-adaptive species badge */}
                            <div
                              className="relative rounded-full flex items-center justify-center opacity-95 group-hover:opacity-100 transition-transform overflow-hidden"
                              style={{
                                width: badgeSize,
                                height: badgeSize,
                                background: `radial-gradient(circle at 30% 30%, ${customColor}, ${customColor}dd)`,
                                border: `${isMicroZoom ? 1 : 1.5}px solid #6b4423`,
                                boxShadow: '0 0 0 1px rgba(255,255,255,0.85), 0 1px 4px rgba(0,0,0,0.24)',
                              }}
                            >
                              {!isMicroZoom && (
                                tree.photo ? (
                                  <img src={tree.photo} alt={tree.species} className="w-full h-full object-cover" />
                                ) : isEmoji(encEntry?.icon || '') ? (
                                  <span style={{ fontSize: `${Math.max(8, Math.round(badgeSize * 0.58))}px`, lineHeight: 1 }}>{encEntry?.icon}</span>
                                ) : (
                                  <IconComponent className="text-white drop-shadow-xs" style={{ width: iconPx, height: iconPx }} />
                                )
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Render preview of tree being added */}
                      {isAddingTree && newTree.positionX !== undefined && (() => {
                        const previewPx = (newTree.spacing || 200) * zoom;
                        const previewMicro = previewPx < 18;
                        const previewBadge = previewMicro
                          ? Math.max(6, Math.round(previewPx * 0.36))
                          : Math.max(10, Math.min(28, Math.round(previewPx * 0.28)));
                        const previewIconPx = Math.max(7, Math.round(previewBadge * 0.56));
                        const previewColor = newTree.color || '#10b981';
                        return (
                          <div
                            className="absolute rounded-full flex items-center justify-center shadow-md opacity-75 ring-2 ring-emerald-400 ring-dashed z-20 pointer-events-none"
                            style={{
                              left: (newTree.positionX * zoom) - previewPx / 2,
                              top: (newTree.positionY * zoom) - previewPx / 2,
                              width: previewPx,
                              height: previewPx,
                              background: `radial-gradient(circle at 34% 30%, rgba(255,255,255,0.34) 0%, ${previewColor}40 35%, ${previewColor}18 100%)`,
                              border: `2px dashed ${previewColor}`,
                            }}
                          >
                            <div
                              className="rounded-full flex items-center justify-center"
                              style={{
                                width: previewBadge,
                                height: previewBadge,
                                backgroundColor: previewColor,
                                border: `${previewMicro ? 1 : 1.5}px solid #6b4423`,
                                boxShadow: '0 0 0 1px rgba(255,255,255,0.85)',
                              }}
                            >
                              {!previewMicro && (
                                isEmoji(newTree.icon) ? (
                                  <span style={{ fontSize: `${Math.max(8, Math.round(previewBadge * 0.58))}px`, lineHeight: 1 }}>{newTree.icon}</span>
                                ) : (
                                  React.createElement(ICON_MAP[newTree.icon || 'Trees'] || Trees, {
                                    className: 'text-white',
                                    style: { width: previewIconPx, height: previewIconPx },
                                  })
                                )
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Interactive draggable circles for free shadow tree simulation */}
                      {simTrees.map((st, idx) => {
                        const simPx = Math.max(18, st.spacingCm * zoom);
                        const simBadge = Math.max(16, Math.min(30, Math.round(simPx * 0.28)));
                        const isActiveSim = activeSimTree?.id === st.id;
                        const isDraggingThis = draggingSimTreeId === st.id;
                        return (
                          <div
                            key={st.id}
                            onMouseDown={(e) => {
                              if (e.button !== 0 || isHandActive || isMeasuring || !containerRef.current) return;
                              e.stopPropagation();
                              const rect = containerRef.current.getBoundingClientRect();
                              const mx = e.clientX - rect.left;
                              const my = e.clientY - rect.top;
                              simTreeDragOffsetRef.current = {
                                x: mx - st.x * zoom,
                                y: my - st.y * zoom,
                              };
                              setSelectedSimTreeId(st.id);
                              setDraggingSimTreeId(st.id);
                              setIsActuallyDragging(false);
                              setHoveredPlanItem(null);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSimTreeId(st.id);
                            }}
                            className={`absolute rounded-full flex items-center justify-center shadow-lg ${
                              isActiveSim ? 'z-30' : 'z-25'
                            } ${
                              isDraggingThis
                                ? 'cursor-grabbing ring-4 ring-violet-300/80'
                                : isActiveSim
                                  ? 'cursor-grab ring-2 ring-violet-500 ring-offset-1'
                                  : 'cursor-grab hover:ring-2 hover:ring-violet-400'
                            }`}
                            style={{
                              left: st.x * zoom - simPx / 2,
                              top: st.y * zoom - simPx / 2,
                              width: simPx,
                              height: simPx,
                              background: isActiveSim
                                ? 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.45) 0%, rgba(124,58,237,0.32) 45%, rgba(109,40,217,0.16) 100%)'
                                : 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.35) 0%, rgba(124,58,237,0.22) 45%, rgba(109,40,217,0.10) 100%)',
                              border: isActiveSim ? '2.5px solid #6d28d9' : '2px dashed #7c3aed',
                            }}
                            title={`#${idx + 1} ${st.name || 'Arbre simulé'} — cliquer pour sélectionner ou glisser pour déplacer`}
                          >
                            <div
                              className={`rounded-full text-white flex items-center justify-center shadow-sm border-2 border-white font-bold text-[10px] ${
                                isActiveSim ? 'bg-violet-700' : 'bg-violet-500'
                              }`}
                              style={{ width: simBadge, height: simBadge }}
                            >
                              {simTrees.length > 1 ? `#${idx + 1}` : <TreePine className="w-3.5 h-3.5" />}
                            </div>
                            <div
                              className={`pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md text-white text-[10px] font-semibold whitespace-nowrap shadow-sm border ${
                                isActiveSim
                                  ? 'bg-violet-900/95 border-violet-300'
                                  : 'bg-violet-800/90 border-violet-400/50'
                              }`}
                            >
                              {simTrees.length > 1 ? `#${idx + 1} ` : ''}
                              {st.name || 'Arbre simulé'} · Ø {formatMetersLabel(st.spacingCm)} · H {formatMetersLabel(st.heightCm)}
                            </div>
                          </div>
                        );
                      })}

                      {/* Alignment Guides SVG */}
                      {activeAlignGuides.length > 0 && !isMeasuring && (
                        <div className="absolute inset-0 pointer-events-none z-25">
                          <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                            {activeAlignGuides.map((g, i) => (
                              <g key={`align-${g.axis}-${i}`}>
                                <line
                                  x1={g.from.x * zoom}
                                  y1={g.from.y * zoom}
                                  x2={g.to.x * zoom}
                                  y2={g.to.y * zoom}
                                  stroke="#d946ef"
                                  strokeWidth="1.5"
                                  strokeDasharray="6 4"
                                />
                                <circle cx={g.to.x * zoom} cy={g.to.y * zoom} r="4" fill="#d946ef" />
                              </g>
                            ))}
                          </svg>
                          {activeAlignGuides.map((g, i) => (
                            <div
                              key={`align-lbl-${g.axis}-${i}`}
                              className="absolute bg-fuchsia-600 text-white text-[9px] px-1.5 py-0.5 rounded shadow font-mono whitespace-nowrap"
                              style={{
                                left: ((g.from.x + g.to.x) / 2) * zoom,
                                top: ((g.from.y + g.to.y) / 2) * zoom - 12,
                                transform: 'translate(-50%, -50%)',
                              }}
                            >
                              Aligné · {formatMetersLabel(g.trunkDistance)}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Live Trunk-to-Trunk Neighbor Distance Lines */}
                      {ghostOrigin && activeProximity && activeProximity.nearestTrees.length > 0 && !isMeasuring && !showPollinationLayer && (
                        <div className="absolute inset-0 pointer-events-none z-20">
                          <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                            {activeProximity.nearestTrees.map((n) => (
                              <line
                                key={`prox-line-${n.id}`}
                                x1={ghostOrigin.x * zoom}
                                y1={ghostOrigin.y * zoom}
                                x2={n.x * zoom}
                                y2={n.y * zoom}
                                stroke={n.isOverlapping ? '#ef4444' : '#10b981'}
                                strokeWidth={n.isOverlapping ? '2' : '1.25'}
                                strokeDasharray="3 3"
                                opacity={0.85}
                              />
                            ))}
                          </svg>
                          {activeProximity.nearestTrees.map((n) => (
                            <div
                              key={`prox-badge-${n.id}`}
                              className={`absolute text-[9px] px-1.5 py-0.5 rounded shadow font-mono whitespace-nowrap border ${
                                n.isOverlapping
                                  ? 'bg-red-600 text-white border-red-700'
                                  : 'bg-white/95 text-emerald-800 border-emerald-200'
                              }`}
                              style={{
                                left: ((ghostOrigin.x + n.x) / 2) * zoom,
                                top: ((ghostOrigin.y + n.y) / 2) * zoom,
                                transform: 'translate(-50%, -50%)',
                              }}
                            >
                              {n.centerDist}cm {n.isOverlapping ? `(${n.edgeGap}cm)` : `(+${n.edgeGap}cm)`}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Saved Persistent Measurements */}
                      {savedMeasurements.length > 0 && !showPollinationLayer && (
                        <div className="absolute inset-0 pointer-events-none z-25">
                          <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                            {savedMeasurements.map((m) => {
                              const isSel = selectedMeasurementId === m.id;
                              const strokeColor = isSel ? '#4f46e5' : '#2563eb';
                              return (
                                <g key={`saved-m-${m.id}`}>
                                  <line
                                    x1={m.start.x * zoom}
                                    y1={m.start.y * zoom}
                                    x2={m.end.x * zoom}
                                    y2={m.end.y * zoom}
                                    stroke={strokeColor}
                                    strokeWidth={isSel ? '3' : '2'}
                                  />
                                  {!isMeasuring && !repositioningMeasure && (
                                    <line
                                      x1={m.start.x * zoom}
                                      y1={m.start.y * zoom}
                                      x2={m.end.x * zoom}
                                      y2={m.end.y * zoom}
                                      stroke="transparent"
                                      strokeWidth="14"
                                      className="pointer-events-auto cursor-pointer"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedMeasurementId(m.id);
                                      }}
                                    />
                                  )}
                                  {(['start', 'end'] as const).map((endKey) => {
                                    const pt = m[endKey];
                                    const isDraggingEnd =
                                      draggingMeasureEndpoint?.id === m.id &&
                                      draggingMeasureEndpoint.end === endKey;
                                    return (
                                      <g key={`saved-m-${m.id}-${endKey}`}>
                                        <circle
                                          cx={pt.x * zoom}
                                          cy={pt.y * zoom}
                                          r={isSel ? 7 : 4.5}
                                          fill={isSel ? '#ffffff' : strokeColor}
                                          stroke={strokeColor}
                                          strokeWidth={isSel ? 2.5 : 1.5}
                                          className={
                                            isMeasuring || repositioningMeasure
                                              ? 'pointer-events-none'
                                              : isSel
                                                ? `pointer-events-auto ${isDraggingEnd ? 'cursor-grabbing' : 'cursor-grab'}`
                                                : 'pointer-events-auto cursor-pointer'
                                          }
                                          onMouseDown={(e) => {
                                            if (e.button !== 0 || isMeasuring || repositioningMeasure || isHandActive) return;
                                            if (!isSel) return;
                                            e.stopPropagation();
                                            setHoveredPlanItem(null);
                                            setDraggingMeasureEndpoint({ id: m.id, end: endKey });
                                          }}
                                          onClick={(e) => {
                                            if (isMeasuring || repositioningMeasure) return;
                                            e.stopPropagation();
                                            setSelectedMeasurementId(m.id);
                                          }}
                                        />
                                        {isSel && (
                                          <text
                                            x={pt.x * zoom}
                                            y={pt.y * zoom + 3}
                                            textAnchor="middle"
                                            fontSize="8"
                                            fontWeight="700"
                                            fill="#4f46e5"
                                            className="pointer-events-none select-none"
                                          >
                                            {endKey === 'start' ? 'A' : 'B'}
                                          </text>
                                        )}
                                      </g>
                                    );
                                  })}
                                </g>
                              );
                            })}
                          </svg>
                          {savedMeasurements.map((m, idx) => {
                            const dist = Math.round(Math.hypot(m.end.x - m.start.x, m.end.y - m.start.y));
                            const dx = Math.round(Math.abs(m.end.x - m.start.x));
                            const dy = Math.round(Math.abs(m.end.y - m.start.y));
                            const isSel = selectedMeasurementId === m.id;
                            const midX = ((m.start.x + m.end.x) / 2) * zoom;
                            const midY = ((m.start.y + m.end.y) / 2) * zoom;
                            return (
                              <React.Fragment key={`saved-m-lbl-${m.id}`}>
                                <div
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedMeasurementId((prev) => (prev === m.id ? null : m.id));
                                  }}
                                  className={`absolute pointer-events-auto cursor-pointer text-white text-[10px] pl-2 pr-1 py-0.5 rounded-full shadow-md font-mono whitespace-nowrap flex items-center gap-1 border transition-transform ${
                                    isSel
                                      ? 'bg-indigo-600 border-indigo-800 ring-2 ring-indigo-300 scale-105 z-30'
                                      : 'bg-blue-600 border-blue-700 hover:bg-blue-700'
                                  }`}
                                  style={{
                                    left: midX,
                                    top: midY - 12,
                                    transform: 'translate(-50%, -50%)',
                                  }}
                                  title={`Mesure #${idx + 1} : ${m.start.label || 'Point A'} → ${m.end.label || 'Point B'} (ΔX: ${dx}cm, ΔY: ${dy}cm) — Cliquer pour modifier`}
                                >
                                  <span>{formatMetersLabel(dist)}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      deleteMeasurementById(m.id);
                                    }}
                                    className="hover:bg-black/20 rounded-full p-0.5 leading-none cursor-pointer"
                                    title="Supprimer cette mesure"
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                </div>

                                {isSel && !draggingMeasureEndpoint && !repositioningMeasure && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute pointer-events-auto z-40 w-64 bg-white/97 backdrop-blur-md rounded-xl shadow-xl border border-indigo-300 p-2.5 text-xs text-stone-700 space-y-2 print:hidden"
                                    style={{
                                      left: Math.max(136, Math.min(canvasW - 136, midX)),
                                      top: midY > 155 ? midY - 34 : midY + 26,
                                      transform: midY > 155 ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
                                    }}
                                  >
                                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-stone-100">
                                      <div className="min-w-0">
                                        <div className="font-mono font-bold text-indigo-900">
                                          #{idx + 1} · {formatMetersLabel(dist)}
                                        </div>
                                        <div className="text-[10px] text-stone-500 font-mono">
                                          ΔX {dx} cm · ΔY {dy} cm ·{' '}
                                          {Math.round(
                                            (Math.atan2(m.end.y - m.start.y, m.end.x - m.start.x) * 180) /
                                              Math.PI
                                          )}
                                          °
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedMeasurementId(null)}
                                        className="p-1 text-stone-400 hover:text-stone-700 rounded cursor-pointer"
                                        title="Fermer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>

                                    <div className="space-y-1 text-[10.5px]">
                                      <div className="flex items-center justify-between gap-1.5 bg-stone-50 rounded-lg px-2 py-1">
                                        <span className="truncate">
                                          <strong className="text-indigo-700">A :</strong>{' '}
                                          {m.start.label || `${Math.round(m.start.x)}×${Math.round(m.start.y)} cm`}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRepositioningMeasure({ id: m.id, end: 'start' });
                                          }}
                                          className="px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-semibold shrink-0 cursor-pointer"
                                          title="Cliquer un nouveau point A sur le plan (ou glisser le rond A)"
                                        >
                                          Déplacer A
                                        </button>
                                      </div>
                                      <div className="flex items-center justify-between gap-1.5 bg-stone-50 rounded-lg px-2 py-1">
                                        <span className="truncate">
                                          <strong className="text-indigo-700">B :</strong>{' '}
                                          {m.end.label || `${Math.round(m.end.x)}×${Math.round(m.end.y)} cm`}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRepositioningMeasure({ id: m.id, end: 'end' });
                                          }}
                                          className="px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-semibold shrink-0 cursor-pointer"
                                          title="Cliquer un nouveau point B sur le plan (ou glisser le rond B)"
                                        >
                                          Déplacer B
                                        </button>
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-2 pt-0.5">
                                      <span className="text-[10px] text-stone-400">
                                        Glissez A/B sur le plan
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => deleteMeasurementById(m.id)}
                                        className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Supprimer</span>
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>
                      )}

                      {/* Active Snapped Ruler, Diagonal or Polygon Structure Tool */}
                      {/* Draggable Endpoint / Corner Joint Handles for Linear Structures (fences, walls, hedges) */}
                      {!isPlanLocked &&
                        !isMeasuring &&
                        !isAddingStructure &&
                        !redrawingStructureId &&
                        !redrawingPolygonStructureId &&
                        !draggingStructureId &&
                        !draggingTreeId &&
                        (() => {
                          const activeLinearId =
                            draggingLinearJoint?.sourceStructureId ||
                            (hoveredPlanItem?.kind === 'structure' ? hoveredPlanItem.structureId : null) ||
                            editingStructureId;
                          if (!activeLinearId) return null;
                          const targetStruct = structuresInCurrentTerrain.find((s) => s.id === activeLinearId);
                          if (!targetStruct || !isLinearStructure(targetStruct)) return null;
                          const liveOverride = liveLinearNeighborUpdates.find((u) => u.id === targetStruct.id);
                          const ep = liveOverride
                            ? { start: liveOverride.newStart, end: liveOverride.newEnd }
                            : getLinearStructureEndpoints(targetStruct);
                          if (!ep) return null;

                          return (
                            <>
                              {(['start', 'end'] as const).map((endKey) => {
                                const pt = ep[endKey];
                                const isActiveHandle = draggingLinearJoint !== null;
                                return (
                                  <button
                                    key={`${targetStruct.id}-joint-${endKey}`}
                                    type="button"
                                    onMouseEnter={() => {
                                      if (!draggingLinearJoint && !draggingStructureId && !draggingTreeId) {
                                        setHoveredPlanItem({ kind: 'structure', structureId: targetStruct.id, posIndex: 0 });
                                      }
                                    }}
                                    onMouseLeave={() => {
                                      if (!draggingLinearJoint) {
                                        setHoveredPlanItem((prev) =>
                                          prev?.kind === 'structure' && prev.structureId === targetStruct.id ? null : prev
                                        );
                                      }
                                    }}
                                    onMouseDown={(e) => {
                                      if (e.button !== 0 || isHandActive || isPlanLocked) return;
                                      e.stopPropagation();
                                      e.preventDefault();
                                      const attachedIds = structuresInCurrentTerrain
                                        .filter((s) => {
                                          const sep = getLinearStructureEndpoints(s);
                                          if (!sep) return false;
                                          return (
                                            Math.hypot(sep.start.x - pt.x, sep.start.y - pt.y) <= 22 ||
                                            Math.hypot(sep.end.x - pt.x, sep.end.y - pt.y) <= 22
                                          );
                                        })
                                        .map((s) => s.id);
                                      setDraggingLinearJoint({
                                        oldJoint: { x: pt.x, y: pt.y },
                                        currentJoint: { x: pt.x, y: pt.y },
                                        sourceStructureId: targetStruct.id,
                                        attachedStructureIds: attachedIds,
                                      });
                                      setHoveredPlanItem(null);
                                    }}
                                    className={`pointer-events-auto absolute w-4 h-4 rounded-full border-2 shadow-md transition-transform cursor-grab active:cursor-grabbing z-40 ${
                                      isActiveHandle
                                        ? 'bg-emerald-500 border-white scale-125'
                                        : 'bg-white border-emerald-600 hover:scale-125 hover:bg-emerald-50'
                                    }`}
                                    style={{
                                      left: pt.x * zoom,
                                      top: pt.y * zoom,
                                      transform: 'translate(-50%, -50%)',
                                    }}
                                    title="Déplacer cette extrémité / jonction en gardant la continuité (Alt pour détacher)"
                                  />
                                );
                              })}
                            </>
                          );
                        })()}

                      {(isMeasuring ||
                        Boolean(repositioningMeasure) ||
                        Boolean(draggingMeasureEndpoint) ||
                        Boolean(draggingLinearJoint) ||
                        Boolean(redrawingStructureId) ||
                        Boolean(redrawingPolygonStructureId) ||
                        (isAddingStructure &&
                          newStructure.type !== 'landmark' &&
                          (structurePlacementMode === 'twoPoints' || structurePlacementMode === 'polygon'))) &&
                        activeSnapTarget && (
                        <div
                          className="absolute pointer-events-none z-30"
                          style={{
                            left: activeSnapTarget.x * zoom,
                            top: activeSnapTarget.y * zoom,
                            transform: 'translate(-50%, -50%)',
                          }}
                        >
                          <div className="w-5 h-5 rounded-full border-2 border-blue-600 bg-blue-500/20 animate-ping absolute inset-0" />
                          <div className="w-5 h-5 rounded-full border-2 border-blue-600 bg-blue-500/25" />
                          <div className="absolute left-1/2 -translate-x-1/2 -top-6 bg-blue-700 text-white text-[9px] px-1.5 py-0.5 rounded whitespace-nowrap shadow">
                            Aimanté : {activeSnapTarget.label}
                          </div>
                        </div>
                      )}

                      {/* Live Polygon Draft Preview */}
                      {(Boolean(redrawingPolygonStructureId) ||
                        (isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'polygon')) &&
                        polygonDraftPoints.length > 0 && (() => {
                          const redrawPolyStruct = redrawingPolygonStructureId
                            ? structures?.find((s: any) => s.id === redrawingPolygonStructureId)
                            : null;
                          const polyColor = redrawPolyStruct?.color || newStructure.color || '#78716c';
                          const firstPt = polygonDraftPoints[0];
                          const lastPt = polygonDraftPoints[polygonDraftPoints.length - 1];
                          const curCmX = mousePos ? Math.round(mousePos.x / zoom) : lastPt.x;
                          const curCmY = mousePos ? Math.round(mousePos.y / zoom) : lastPt.y;
                          const canClose =
                            polygonDraftPoints.length >= 3 &&
                            Boolean(mousePos) &&
                            Math.hypot(curCmX - firstPt.x, curCmY - firstPt.y) <=
                              Math.max(18, 24 / Math.max(0.1, zoom));
                          const segLen = Math.round(Math.hypot(curCmX - lastPt.x, curCmY - lastPt.y));

                          return (
                            <div className="absolute inset-0 pointer-events-none z-30">
                              <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                                {polygonDraftPoints.length >= 3 && (
                                  <polygon
                                    points={polygonDraftPoints.map((pt) => `${pt.x * zoom},${pt.y * zoom}`).join(' ')}
                                    fill={polyColor}
                                    fillOpacity={0.22}
                                    stroke="none"
                                  />
                                )}
                                <polyline
                                  points={polygonDraftPoints.map((pt) => `${pt.x * zoom},${pt.y * zoom}`).join(' ')}
                                  fill="none"
                                  stroke={polyColor}
                                  strokeWidth="2.5"
                                  strokeLinejoin="round"
                                />
                                {mousePos && (
                                  <line
                                    x1={lastPt.x * zoom}
                                    y1={lastPt.y * zoom}
                                    x2={canClose ? firstPt.x * zoom : mousePos.x}
                                    y2={canClose ? firstPt.y * zoom : mousePos.y}
                                    stroke={canClose ? '#059669' : '#2563eb'}
                                    strokeWidth="2"
                                    strokeDasharray="5 4"
                                  />
                                )}
                                {polygonDraftPoints.map((pt, i) => (
                                  <circle
                                    key={`poly-draft-pt-${i}`}
                                    cx={pt.x * zoom}
                                    cy={pt.y * zoom}
                                    r={i === 0 ? (canClose ? 8 : 6) : 4.5}
                                    fill={i === 0 ? '#10b981' : '#ffffff'}
                                    stroke={i === 0 ? '#ffffff' : polyColor}
                                    strokeWidth="2"
                                  />
                                ))}
                              </svg>
                              {mousePos && segLen > 0 && (
                                <div
                                  className="absolute bg-stone-900 text-white text-[10px] px-2 py-1 rounded shadow-md font-mono whitespace-nowrap"
                                  style={{
                                    left: (lastPt.x * zoom + mousePos.x) / 2,
                                    top: (lastPt.y * zoom + mousePos.y) / 2 - 20,
                                    transform: 'translate(-50%, -50%)',
                                  }}
                                >
                                  {canClose ? 'Fermer la forme' : formatMetersLabel(segLen)}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                      {((isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints') ||
                        Boolean(redrawingStructureId)) &&
                        structureLineStart &&
                        mousePos && (() => {
                          const curX = Math.round(mousePos.x / zoom);
                          const curY = Math.round(mousePos.y / zoom);
                          const dx = curX - structureLineStart.x;
                          const dy = curY - structureLineStart.y;
                          const len = Math.round(Math.hypot(dx, dy));
                          const angleDeg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10;
                          const redrawStruct = redrawingStructureId
                            ? structures?.find((s: any) => s.id === redrawingStructureId)
                            : null;
                          const thicknessCm = redrawStruct
                            ? Math.max(5, Number(redrawStruct.height) || 15)
                            : Math.max(5, Number(newStructure.height) || 15);
                          const lineColor = redrawStruct?.color || newStructure.color || '#44403c';

                          return (
                            <div className="absolute pointer-events-none z-30" style={{ left: 0, top: 0, width: '100%', height: '100%' }}>
                              <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                                <line
                                  x1={structureLineStart.x * zoom}
                                  y1={structureLineStart.y * zoom}
                                  x2={mousePos.x}
                                  y2={mousePos.y}
                                  stroke={lineColor}
                                  strokeWidth={Math.max(4, thicknessCm * zoom)}
                                  strokeOpacity={0.55}
                                  strokeLinecap="round"
                                />
                                <line
                                  x1={structureLineStart.x * zoom}
                                  y1={structureLineStart.y * zoom}
                                  x2={mousePos.x}
                                  y2={mousePos.y}
                                  stroke="#059669"
                                  strokeWidth="1.5"
                                  strokeDasharray="5 4"
                                />
                                <circle cx={structureLineStart.x * zoom} cy={structureLineStart.y * zoom} r="5" fill="#059669" stroke="#ffffff" strokeWidth="1.5" />
                                <circle cx={mousePos.x} cy={mousePos.y} r="5" fill="#059669" stroke="#ffffff" strokeWidth="1.5" />
                              </svg>
                              <div
                                className="absolute bg-stone-900 text-white text-[10px] px-2 py-1 rounded shadow-md font-mono whitespace-nowrap"
                                style={{
                                  left: (structureLineStart.x * zoom + mousePos.x) / 2,
                                  top: (structureLineStart.y * zoom + mousePos.y) / 2 - 22,
                                  transform: 'translate(-50%, -50%)',
                                }}
                              >
                                {formatMetersLabel(len)} · {angleDeg}°
                              </div>
                            </div>
                          );
                        })()}

                      {isMeasuring && measureStart && mousePos && (() => {
                        const curX = Math.round(mousePos.x / zoom);
                        const curY = Math.round(mousePos.y / zoom);
                        const dist = Math.round(Math.hypot(curX - measureStart.x, curY - measureStart.y));
                        const dx = Math.round(Math.abs(curX - measureStart.x));
                        const dy = Math.round(Math.abs(curY - measureStart.y));
                        return (
                          <div className="absolute pointer-events-none z-30" style={{ left: 0, top: 0, width: '100%', height: '100%' }}>
                            <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                              <line
                                x1={measureStart.x * zoom}
                                y1={measureStart.y * zoom}
                                x2={mousePos.x}
                                y2={mousePos.y}
                                stroke="#3b82f6"
                                strokeWidth="2"
                                strokeDasharray="4 4"
                              />
                              <circle cx={measureStart.x * zoom} cy={measureStart.y * zoom} r="4" fill="#3b82f6" />
                              <circle cx={mousePos.x} cy={mousePos.y} r="4" fill="#3b82f6" />
                            </svg>
                            <div
                              className="absolute bg-blue-600 text-white text-[10px] px-2 py-1 rounded shadow-md font-mono whitespace-nowrap"
                              style={{
                                left: (measureStart.x * zoom + mousePos.x) / 2,
                                top: (measureStart.y * zoom + mousePos.y) / 2 - 22,
                                transform: 'translate(-50%, -50%)',
                              }}
                            >
                              {formatMetersLabel(dist)} · ΔX {dx} · ΔY {dy}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Advisor Heatmap & #1..#5 Interactive Pins */}
                      {isAdvisorOpen && advisorAnalysis && (
                        <>
                          <svg
                            width={canvasW}
                            height={canvasH}
                            className="absolute inset-0 pointer-events-none z-[15] overflow-visible"
                          >
                            {advisorAnalysis.cells
                              .filter((c) => c.valid)
                              .map((c, idx) => {
                                const fill =
                                  c.score >= 78
                                    ? '#16a34a'
                                    : c.score >= 58
                                      ? '#65a30d'
                                      : c.score >= 38
                                        ? '#d97706'
                                        : '#ea580c';
                                const opacity =
                                  c.score >= 78 ? 0.28 : c.score >= 58 ? 0.2 : c.score >= 38 ? 0.14 : 0.08;
                                return (
                                  <rect
                                    key={`adv-cell-${idx}`}
                                    x={(c.x - c.stepCm / 2) * zoom}
                                    y={(c.y - c.stepCm / 2) * zoom}
                                    width={c.stepCm * zoom}
                                    height={c.stepCm * zoom}
                                    fill={fill}
                                    fillOpacity={opacity}
                                  />
                                );
                              })}
                            {(() => {
                              const selRec =
                                advisorAnalysis.recommendations.find((r) => r.rank === selectedAdvisorRank) ||
                                advisorAnalysis.recommendations[0];
                              if (!selRec) return null;
                              const candRadiusPx = ((Math.max(40, advisorSpec.spacingCm) / 2) * zoom);
                              return (
                                <circle
                                  cx={selRec.x * zoom}
                                  cy={selRec.y * zoom}
                                  r={candRadiusPx}
                                  fill="rgba(245, 158, 11, 0.12)"
                                  stroke="#d97706"
                                  strokeWidth={2.5}
                                  strokeDasharray="6 4"
                                />
                              );
                            })()}
                          </svg>

                          {advisorAnalysis.recommendations.map((rec) => {
                            const isSel = selectedAdvisorRank === rec.rank;
                            return (
                              <button
                                key={`adv-pin-${rec.rank}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedAdvisorRank(rec.rank);
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  handlePlaceTreeAtAdvisorSpot(rec.x, rec.y);
                                }}
                                className={`absolute z-[25] -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 px-2 py-1 rounded-full border-2 shadow-lg text-xs font-bold transition-transform cursor-pointer ${
                                  isSel
                                    ? 'bg-amber-500 border-white text-white scale-110 ring-2 ring-amber-400'
                                    : rec.rank === 1
                                      ? 'bg-emerald-600 border-white text-white hover:scale-105'
                                      : 'bg-white/95 border-amber-500 text-amber-950 hover:scale-105'
                                }`}
                                style={{ left: rec.x * zoom, top: rec.y * zoom }}
                                title={`#${rec.rank} (${rec.score}/100 · Soleil ${rec.sunExposurePct}%) — Clic pour inspecter · Double-clic pour poser`}
                              >
                                <span>#{rec.rank}</span>
                                <span className="text-[10px] opacity-90">{rec.score}</span>
                              </button>
                            );
                          })}
                        </>
                      )}

                      {/* Render ghost element */}
                      {mousePos &&
                        !isMeasuring &&
                        !redrawingStructureId &&
                        !redrawingPolygonStructureId &&
                        !(
                          isAddingStructure &&
                          newStructure.type !== 'landmark' &&
                          (structurePlacementMode === 'twoPoints' || structurePlacementMode === 'polygon')
                        ) && (() => {
                        const hasOverlap = Boolean(activeProximity && activeProximity.overlappingTreeIds.size > 0);
                        const draggedStruct = draggingStructureId
                          ? structures?.find(s => s.id === draggingStructureId)
                          : null;
                        const ghostPolyPts =
                          draggedStruct &&
                          draggedStruct.type !== 'landmark' &&
                          Array.isArray(draggedStruct.shapePoints) &&
                          draggedStruct.shapePoints.length >= 3
                            ? draggedStruct.shapePoints
                            : isAddingStructure &&
                                !draggingTreeId &&
                                !draggingStructureId &&
                                newStructure.type !== 'landmark' &&
                                newStructure.type !== 'shade_tree' &&
                                (structurePlacementMode === 'uShape' || structurePlacementMode === 'lShape')
                              ? structurePlacementMode === 'uShape'
                                ? buildUShapePoints(newStructure.width || 900, newStructure.height || 700, uShapeArmCm)
                                : buildLShapePoints(newStructure.width || 800, newStructure.height || 600, uShapeArmCm)
                              : null;
                        const ghostPolyW = draggedStruct ? (draggedStruct.width || 200) : (newStructure.width || 200);
                        const ghostPolyH = draggedStruct ? (draggedStruct.height || 200) : (newStructure.height || 200);
                        const ghostPolyRot = draggedStruct
                          ? draggedStruct.type === 'landmark'
                            ? 0
                            : Number(draggedStruct.rotation) || 0
                          : newStructure.type === 'landmark'
                            ? 0
                            : Number(newStructure.rotation) || 0;
                        const ghostPolyColor = draggedStruct?.color || newStructure.color || '#78716c';

                        return (
                          <div
                            className="absolute pointer-events-none z-20 flex items-center justify-center"
                            style={
                              draggingTreeId ? (() => {
                                const tree = trees?.find(t => t.id === draggingTreeId);
                                const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree?.species || '').toLowerCase().trim());
                                const spacing = resolveTreeSpacingCm(tree, encyclopedia, config, placedTrees);
                                const color = hasOverlap ? '#ef4444' : (encEntry?.color || '#10b981');
                                return {
                                  left: mousePos.x - (spacing / 2) * zoom,
                                  top: mousePos.y - (spacing / 2) * zoom,
                                  width: spacing * zoom,
                                  height: spacing * zoom,
                                  backgroundColor: `${color}55`,
                                  border: `2px dashed ${color}`,
                                  borderRadius: '50%'
                                };
                              })() : ghostPolyPts ? {
                                left: mousePos.x - (ghostPolyW * zoom) / 2,
                                top: mousePos.y - (ghostPolyH * zoom) / 2,
                                width: ghostPolyW * zoom,
                                height: ghostPolyH * zoom,
                                transform: ghostPolyRot ? `rotate(${ghostPolyRot}deg)` : undefined,
                                transformOrigin: 'center center',
                              } : draggingStructureId ? (() => {
                                const structure = structures?.find(s => s.id === draggingStructureId);
                                const isCircle = structure?.type === 'shade_tree' || Boolean(structure?.isCircular);
                                const wPx = (structure?.width || 200) * zoom;
                                const hPx = isCircle ? wPx : Math.max(5, (structure?.height || 200) * zoom);
                                const rot = structure?.type === 'landmark' || isCircle ? 0 : (Number(structure?.rotation) || 0);
                                return {
                                  left: mousePos.x - wPx / 2,
                                  top: mousePos.y - hPx / 2,
                                  width: wPx,
                                  height: hPx,
                                  backgroundColor: `${structure?.color || '#78716c'}45`,
                                  border: `2px dashed ${structure?.color || '#78716c'}`,
                                  borderRadius: isCircle ? '50%' : hPx < 22 ? '4px' : '8px',
                                  transform: rot ? `rotate(${rot}deg)` : undefined,
                                  transformOrigin: 'center center',
                                };
                              })() : isAddingStructure ? (() => {
                                const isCircle =
                                  newStructure.type === 'shade_tree' ||
                                  (newStructure.type === 'exclusion_zone' &&
                                    (structurePlacementMode === 'circle' || Boolean(newStructure.isCircular)));
                                const wPx = (newStructure.width || 200) * zoom;
                                const hPx = isCircle ? wPx : Math.max(5, (newStructure.height || 200) * zoom);
                                const rot = newStructure.type === 'landmark' || isCircle ? 0 : (Number(newStructure.rotation) || 0);
                                return {
                                  left: mousePos.x - wPx / 2,
                                  top: mousePos.y - hPx / 2,
                                  width: wPx,
                                  height: hPx,
                                  backgroundColor: `${newStructure.color}45`,
                                  border: `2px dashed ${newStructure.color}`,
                                  borderRadius: isCircle ? '50%' : hPx < 22 ? '4px' : '8px',
                                  transform: rot ? `rotate(${rot}deg)` : undefined,
                                  transformOrigin: 'center center',
                                };
                              })() : (toolMode === 'add' || isAddingTree || isMovingTree || isCopyingTree) ? (() => {
                                const treeRef = (isMovingTree || isCopyingTree) && selectedTreeId
                                  ? trees?.find(t => t.id === selectedTreeId)
                                  : newTree;
                                const spacing = resolveTreeSpacingCm(treeRef, encyclopedia, config, placedTrees);
                                const color = hasOverlap ? '#ef4444' : (newTree.color || '#10b981');
                                return {
                                  left: mousePos.x - (spacing / 2) * zoom,
                                  top: mousePos.y - (spacing / 2) * zoom,
                                  width: spacing * zoom,
                                  height: spacing * zoom,
                                  backgroundColor: `${color}55`,
                                  border: `2px dashed ${color}`,
                                  borderRadius: '50%'
                                };
                              })() : {}
                            }
                          >
                            {ghostPolyPts && (
                              <svg
                                width={ghostPolyW * zoom}
                                height={ghostPolyH * zoom}
                                viewBox={`${-ghostPolyW / 2} ${-ghostPolyH / 2} ${ghostPolyW} ${ghostPolyH}`}
                                className="overflow-visible pointer-events-none"
                              >
                                <polygon
                                  points={ghostPolyPts.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                                  fill={`${ghostPolyColor}55`}
                                  stroke={ghostPolyColor}
                                  strokeWidth="2"
                                  strokeDasharray="6 4"
                                  strokeLinejoin="round"
                                  vectorEffect="non-scaling-stroke"
                                />
                              </svg>
                            )}
                            {draggingTreeId && (() => {
                              const tree = trees?.find(t => t.id === draggingTreeId);
                              const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree?.species || '').toLowerCase().trim());
                              const color = encEntry?.color || '#10b981';
                              const icon = encEntry?.icon || 'Trees';
                              return (
                                <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ backgroundColor: color }}>
                                  {isEmoji(icon) ? (
                                    <span className="text-xl">{icon}</span>
                                  ) : (
                                    React.createElement(ICON_MAP[icon] || Trees, { className: "w-5 h-5 text-white" })
                                  )}
                                </div>
                              );
                            })()}
                            {(isAddingTree || isMovingTree || isCopyingTree) && (
                              <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ backgroundColor: newTree.color || '#10b981' }}>
                                {isEmoji(newTree.icon) ? (
                                  <span className="text-xl">{newTree.icon}</span>
                                ) : (
                                  React.createElement(ICON_MAP[newTree.icon || 'Trees'] || Trees, { className: "w-5 h-5 text-white" })
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      {/* Survey Assistant Live Geometry Overlay */}
                      {surveyTarget && (() => {
                        const activeCand =
                          surveySolveResult.candidates[surveyCandidateIdx] || surveySolveResult.best || null;
                        const currentPos = getSurveyCurrentPosition();
                        const refPt = activeCand || currentPos;
                        const localConstructionBounds = refPt
                          ? getTerrainBoundsAt(refPt.x, refPt.y, terrainGeometry)
                          : terrainBounds;
                        const hideDuplicateSpokes =
                          surveyTarget.kind === 'selectedTree' && showSelectedCotes;
                        return (
                          <div className="absolute inset-0 pointer-events-none z-25">
                            <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                              {surveyConstraints.map((c) => {
                                if (c.kind === 'border') {
                                  if (c.side === 'left' || c.side === 'right') {
                                    const x =
                                      c.side === 'left'
                                        ? localConstructionBounds.minX + surveySubjectHalfDims.halfW + c.distanceCm
                                        : localConstructionBounds.maxX - surveySubjectHalfDims.halfW - c.distanceCm;
                                    return (
                                      <line
                                        key={`sv-${c.id}`}
                                        x1={x * zoom}
                                        y1={localConstructionBounds.minY * zoom}
                                        x2={x * zoom}
                                        y2={localConstructionBounds.maxY * zoom}
                                        stroke="#0d9488"
                                        strokeWidth="1.5"
                                        strokeDasharray="6 4"
                                        opacity={0.6}
                                      />
                                    );
                                  }
                                  const y =
                                    c.side === 'top'
                                      ? localConstructionBounds.minY + surveySubjectHalfDims.halfH + c.distanceCm
                                      : localConstructionBounds.maxY - surveySubjectHalfDims.halfH - c.distanceCm;
                                  return (
                                    <line
                                      key={`sv-${c.id}`}
                                      x1={localConstructionBounds.minX * zoom}
                                      y1={y * zoom}
                                      x2={localConstructionBounds.maxX * zoom}
                                      y2={y * zoom}
                                      stroke="#0d9488"
                                      strokeWidth="1.5"
                                      strokeDasharray="6 4"
                                      opacity={0.6}
                                    />
                                  );
                                }
                                if (c.kind === 'treeDist') {
                                  return (
                                    <circle
                                      key={`sv-${c.id}`}
                                      cx={c.x * zoom}
                                      cy={c.y * zoom}
                                      r={c.distanceCm * zoom}
                                      fill="none"
                                      stroke="#10b981"
                                      strokeWidth="1.5"
                                      strokeDasharray="5 4"
                                      opacity={0.55}
                                    />
                                  );
                                }
                                if (c.kind === 'structDist') {
                                  if (c.isLandmark || c.mode === 'center') {
                                    return (
                                      <circle
                                        key={`sv-${c.id}`}
                                        cx={c.x * zoom}
                                        cy={c.y * zoom}
                                        r={c.distanceCm * zoom}
                                        fill="none"
                                        stroke="#0284c7"
                                        strokeWidth="1.5"
                                        strokeDasharray="5 4"
                                        opacity={0.55}
                                      />
                                    );
                                  }
                                  const wCm = c.width + c.distanceCm * 2;
                                  const hCm = c.height + c.distanceCm * 2;
                                  const rxPx = c.distanceCm * zoom;
                                  return (
                                    <rect
                                      key={`sv-${c.id}`}
                                      x={(c.x - wCm / 2) * zoom}
                                      y={(c.y - hCm / 2) * zoom}
                                      width={wCm * zoom}
                                      height={hCm * zoom}
                                      rx={rxPx}
                                      ry={rxPx}
                                      transform={c.rotation ? `rotate(${c.rotation} ${c.x * zoom} ${c.y * zoom})` : undefined}
                                      fill="none"
                                      stroke="#0284c7"
                                      strokeWidth="1.5"
                                      strokeDasharray="5 4"
                                      opacity={0.55}
                                    />
                                  );
                                }
                                if (c.kind === 'align') {
                                  return c.axis === 'x' ? (
                                    <line
                                      key={`sv-${c.id}`}
                                      x1={c.coord * zoom}
                                      y1={terrainBounds.minY * zoom}
                                      x2={c.coord * zoom}
                                      y2={terrainBounds.maxY * zoom}
                                      stroke="#d946ef"
                                      strokeWidth="1.5"
                                      strokeDasharray="6 4"
                                    />
                                  ) : (
                                    <line
                                      key={`sv-${c.id}`}
                                      x1={terrainBounds.minX * zoom}
                                      y1={c.coord * zoom}
                                      x2={terrainBounds.maxX * zoom}
                                      y2={c.coord * zoom}
                                      stroke="#d946ef"
                                      strokeWidth="1.5"
                                      strokeDasharray="6 4"
                                    />
                                  );
                                }
                                return null;
                              })}

                              {/* Current position reference when recalibrating */}
                              {currentPos && activeCand && (
                                <line
                                  x1={currentPos.x * zoom}
                                  y1={currentPos.y * zoom}
                                  x2={activeCand.x * zoom}
                                  y2={activeCand.y * zoom}
                                  stroke="#f59e0b"
                                  strokeWidth="1.5"
                                  strokeDasharray="3 3"
                                />
                              )}

                              {/* Spokes from active candidate to referenced trees/structures */}
                              {activeCand && !hideDuplicateSpokes &&
                                surveyConstraints.map((c) => {
                                  if (c.kind === 'treeDist') {
                                    return (
                                      <line
                                        key={`sv-spoke-${c.id}`}
                                        x1={activeCand.x * zoom}
                                        y1={activeCand.y * zoom}
                                        x2={c.x * zoom}
                                        y2={c.y * zoom}
                                        stroke="#059669"
                                        strokeWidth="1.5"
                                      />
                                    );
                                  }
                                  if (c.kind === 'structDist') {
                                    const pt = getNearestPointOnStructureEdge(
                                      activeCand.x,
                                      activeCand.y,
                                      c.x,
                                      c.y,
                                      c.width,
                                      c.height,
                                      c.isLandmark ? 'center' : c.mode,
                                      c.rotation || 0,
                                      c.shapePoints
                                    );
                                    return (
                                      <line
                                        key={`sv-spoke-${c.id}`}
                                        x1={activeCand.x * zoom}
                                        y1={activeCand.y * zoom}
                                        x2={pt.x * zoom}
                                        y2={pt.y * zoom}
                                        stroke="#0284c7"
                                        strokeWidth="1.5"
                                      />
                                    );
                                  }
                                  return null;
                                })}
                            </svg>

                            {/* Ambiguous A/B clickable markers */}
                            {surveySolveResult.status === 'ambiguous' &&
                              surveySolveResult.candidates.slice(0, 2).map((cand, idx) => {
                                const letter = idx === 0 ? 'A' : 'B';
                                const isChosen = surveyCandidateIdx === idx;
                                return (
                                  <button
                                    key={`cand-${letter}`}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSurveyCandidateIdx(idx);
                                    }}
                                    className={`pointer-events-auto absolute w-7 h-7 rounded-full font-bold text-xs flex items-center justify-center shadow-lg border-2 transition-transform cursor-pointer ${
                                      isChosen
                                        ? 'bg-blue-600 text-white border-white scale-115 z-30'
                                        : 'bg-white text-blue-700 border-blue-600 hover:scale-110 z-25'
                                    }`}
                                    style={{
                                      left: cand.x * zoom,
                                      top: cand.y * zoom,
                                      transform: 'translate(-50%, -50%)',
                                    }}
                                    title={`Choisir l'option ${letter} (${cand.x} cm, ${cand.y} cm)`}
                                  >
                                    {letter}
                                  </button>
                                );
                              })}

                            {/* Solved / compromise preview marker */}
                            {activeCand && surveySolveResult.status !== 'ambiguous' && (
                              <div
                                className={`absolute rounded-full flex items-center justify-center border-2 ${
                                  surveySolveResult.status === 'conflict'
                                    ? 'border-amber-500 bg-amber-400/20'
                                    : 'border-emerald-600 bg-emerald-500/20'
                                }`}
                                style={{
                                  left: activeCand.x * zoom,
                                  top: activeCand.y * zoom,
                                  width: Math.max(24, (surveySubjectHalfDims.halfW > 0 ? surveySubjectHalfDims.halfW * 2 : 160) * zoom),
                                  height: Math.max(24, (surveySubjectHalfDims.halfH > 0 ? surveySubjectHalfDims.halfH * 2 : 160) * zoom),
                                  transform: 'translate(-50%, -50%)',
                                  borderRadius: surveySubjectHalfDims.halfW > 0 ? '8px' : '9999px',
                                }}
                              >
                                <div
                                  className={`w-3.5 h-3.5 rounded-full border-2 border-white shadow ${
                                    surveySolveResult.status === 'conflict' ? 'bg-amber-600' : 'bg-emerald-600'
                                  }`}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Pollination Overlay Layer ("Qui pollinise qui" with distance-decaying thickness) */}
                      {showPollinationLayer && !isMeasuring && !isAddingTree && !draggingTreeId && (
                        (() => {
                          const buildCurve = (
                            x1: number,
                            y1: number,
                            x2: number,
                            y2: number,
                            curveOffsetPx: number
                          ) => {
                            const dx = x2 - x1;
                            const dy = y2 - y1;
                            const len = Math.hypot(dx, dy) || 1;
                            const nx = -dy / len;
                            const ny = dx / len;
                            const mx = (x1 + x2) / 2 + nx * curveOffsetPx;
                            const my = (y1 + y2) / 2 + ny * curveOffsetPx;
                            const labelX = 0.25 * x1 + 0.5 * mx + 0.25 * x2;
                            const labelY = 0.25 * y1 + 0.5 * my + 0.25 * y2;
                            return { d: `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`, labelX, labelY };
                          };

                          const getLinkColor = (
                            direction: 'mutual' | 'incoming' | 'outgoing' | 'directed' | 'incompatible',
                            quality: 'optimal' | 'good' | 'weak' | 'too_far'
                          ) => {
                            if (quality === 'too_far') return '#94a3b8';
                            if (quality === 'weak') return '#d97706';
                            if (direction === 'incoming') return '#9333ea'; // Purple: pollinates selected
                            if (direction === 'outgoing' || direction === 'directed') return '#0284c7'; // Sky: selected pollinates other / directed
                            return quality === 'optimal' ? '#059669' : '#0d9488'; // Emerald/Teal: mutual
                          };

                          const getMarkerId = (color: string) => {
                            if (color === '#9333ea') return 'pollen-arrow-purple';
                            if (color === '#0284c7') return 'pollen-arrow-sky';
                            if (color === '#d97706') return 'pollen-arrow-amber';
                            if (color === '#94a3b8') return 'pollen-arrow-slate';
                            if (color === '#0d9488') return 'pollen-arrow-teal';
                            return 'pollen-arrow-emerald';
                          };

                          if (
                            pollinationScope === 'selected' &&
                            selectedTreeDetails &&
                            selectedTreeDetails.positionX !== undefined &&
                            selectedTreePollinationAnalysis
                          ) {
                            const sx = (Number(selectedTreeDetails.positionX) || 0) * zoom;
                            const sy = (Number(selectedTreeDetails.positionY) || 0) * zoom;
                            const { targetProfile, allCompatibleLinks, sameFamilyIncompatibles } =
                              selectedTreePollinationAnalysis;
                            const optRadiusPx = targetProfile.optimalDistanceCm * zoom;
                            const goodRadiusPx = targetProfile.goodDistanceCm * zoom;

                            const canvasWidthPx =
                              selectedTerrain?.attributes?.shape === 'polygon' &&
                              Array.isArray(selectedTerrain.attributes.points)
                                ? (Math.max(...selectedTerrain.attributes.points.map((p: any) => p.x), 0) || 1000) * zoom
                                : (selectedTerrain?.attributes?.width || 1000) * zoom;
                            const canvasHeightPx =
                              selectedTerrain?.attributes?.shape === 'polygon' &&
                              Array.isArray(selectedTerrain.attributes.points)
                                ? (Math.max(...selectedTerrain.attributes.points.map((p: any) => p.y), 0) || 1000) * zoom
                                : (selectedTerrain?.attributes?.height || 1000) * zoom;

                            const formatCanvasDist = (cm: number) =>
                              cm >= 100
                                ? `${(cm / 100).toFixed(2).replace('.', ',')} m`
                                : `${Math.round(cm)} cm`;

                            const evalQuadCurve = (
                              x1: number,
                              y1: number,
                              x2: number,
                              y2: number,
                              curveOffsetPx: number
                            ) => {
                              const dx = x2 - x1;
                              const dy = y2 - y1;
                              const len = Math.hypot(dx, dy) || 1;
                              const nx = -dy / len;
                              const ny = dx / len;
                              const mx = (x1 + x2) / 2 + nx * curveOffsetPx;
                              const my = (y1 + y2) / 2 + ny * curveOffsetPx;
                              const pointAt = (t: number) => {
                                const mt = 1 - t;
                                const px = mt * mt * x1 + 2 * mt * t * mx + t * t * x2;
                                const py = mt * mt * y1 + 2 * mt * t * my + t * t * y2;
                                const tx = 2 * mt * (mx - x1) + 2 * t * (x2 - mx);
                                const ty = 2 * mt * (my - y1) + 2 * t * (y2 - my);
                                const tLen = Math.hypot(tx, ty) || 1;
                                return { x: px, y: py, nx: -ty / tLen, ny: tx / tLen };
                              };
                              return {
                                d: `M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`,
                                pointAt,
                              };
                            };

                            const linkLayouts = allCompatibleLinks.map((lnk, idx) => {
                              const ox = (Number(lnk.otherTree.positionX) || 0) * zoom;
                              const oy = (Number(lnk.otherTree.positionY) || 0) * zoom;
                              const fromX = lnk.direction === 'outgoing' ? sx : ox;
                              const fromY = lnk.direction === 'outgoing' ? sy : oy;
                              const toX = lnk.direction === 'outgoing' ? ox : sx;
                              const toY = lnk.direction === 'outgoing' ? oy : sy;
                              const sign = idx % 2 === 0 ? 1 : -1;
                              const curve = evalQuadCurve(fromX, fromY, toX, toY, sign * (18 + (idx % 3) * 8));
                              const spName = (lnk.otherTree.species || '').trim();
                              const varName = (lnk.otherTree.variety || '').trim();
                              const rawName =
                                spName && varName
                                  ? varName.toLowerCase().startsWith(spName.toLowerCase())
                                    ? varName
                                    : `${spName} · ${varName}`
                                  : spName || varName || 'Arbre';
                              const trimmedVar = rawName.length > 28 ? `${rawName.slice(0, 27)}…` : rawName;
                              const badgeText =
                                lnk.direction === 'mutual'
                                  ? `↔ ${trimmedVar}`
                                  : lnk.direction === 'incoming'
                                    ? `${trimmedVar} →`
                                    : `→ ${trimmedVar}`;
                              const distLabel = formatCanvasDist(lnk.distanceCm);
                              const estW = Math.max(94, Math.round((badgeText.length + distLabel.length + 3) * 6.3 + 20));
                              const estH = 24;
                              return { lnk, idx, curve, badgeText, distLabel, estW, estH };
                            });

                            // Seed collision boxes with placed tree markers and thin structure labels
                            type Box = { x1: number; y1: number; x2: number; y2: number };
                            const occupiedBoxes: Box[] = [];
                            placedTrees.forEach((tr: any) => {
                              const tx = (Number(tr.positionX) || 0) * zoom;
                              const ty = (Number(tr.positionY) || 0) * zoom;
                              occupiedBoxes.push({ x1: tx - 24, y1: ty - 24, x2: tx + 24, y2: ty + 24 });
                            });
                            structuresInCurrentTerrain.forEach((st: any) => {
                              const isThin = st.type !== 'landmark' && (st.height || 200) * zoom < 22;
                              if (!isThin || !st.name) return;
                              const lw = Math.max(48, st.name.length * 6.5 + 16);
                              st.positions.forEach((p: any) => {
                                const cx = p.x * zoom;
                                const cy = p.y * zoom - 16;
                                occupiedBoxes.push({
                                  x1: cx - lw / 2,
                                  y1: cy - 12,
                                  x2: cx + lw / 2,
                                  y2: cy + 12,
                                });
                              });
                            });

                            const calcOverlapArea = (box: Box, padX = 6, padY = 5) => {
                              let total = 0;
                              for (const ob of occupiedBoxes) {
                                const ix = Math.max(0, Math.min(box.x2 + padX, ob.x2) - Math.max(box.x1 - padX, ob.x1));
                                const iy = Math.max(0, Math.min(box.y2 + padY, ob.y2) - Math.max(box.y1 - padY, ob.y1));
                                if (ix > 0 && iy > 0) total += ix * iy;
                              }
                              return total;
                            };

                            // Sort shortest links first so inner labels stay close to their arcs while longer rays slide freely along t
                            const placementOrder = [...linkLayouts].sort(
                              (a, b) => a.lnk.distanceCm - b.lnk.distanceCm || a.idx - b.idx
                            );

                            const placedPositions = new Map<
                              string,
                              { x: number; y: number; anchorX: number; anchorY: number; movedDist: number }
                            >();

                            const tCandidates = [0.5, 0.38, 0.62, 0.28, 0.72, 0.2, 0.8];
                            const offsetCandidates: Array<{ perp: number; dx: number; dy: number; pen: number }> = [
                              { perp: 0, dx: 0, dy: 0, pen: 0 },
                              { perp: 26, dx: 0, dy: 0, pen: 18 },
                              { perp: -26, dx: 0, dy: 0, pen: 18 },
                              { perp: 0, dx: 0, dy: -26, pen: 22 },
                              { perp: 0, dx: 0, dy: 26, pen: 22 },
                              { perp: 54, dx: 0, dy: 0, pen: 40 },
                              { perp: -54, dx: 0, dy: 0, pen: 40 },
                              { perp: 0, dx: 76, dy: 0, pen: 52 },
                              { perp: 0, dx: -76, dy: 0, pen: 52 },
                              { perp: 0, dx: 95, dy: -24, pen: 70 },
                              { perp: 0, dx: -95, dy: 24, pen: 70 },
                              { perp: 84, dx: 0, dy: 0, pen: 85 },
                              { perp: -84, dx: 0, dy: 0, pen: 85 },
                              { perp: 0, dx: 135, dy: 0, pen: 105 },
                              { perp: 0, dx: -135, dy: 0, pen: 105 },
                            ];

                            placementOrder.forEach((item) => {
                              const halfW = item.estW / 2;
                              const halfH = item.estH / 2;
                              const minX = halfW + 8;
                              const maxX = Math.max(minX, canvasWidthPx - halfW - 8);
                              const minY = halfH + 8;
                              const maxY = Math.max(minY, canvasHeightPx - halfH - 8);

                              let best = {
                                x: item.curve.pointAt(0.5).x,
                                y: item.curve.pointAt(0.5).y,
                                anchorX: item.curve.pointAt(0.5).x,
                                anchorY: item.curve.pointAt(0.5).y,
                                movedDist: 0,
                                score: Number.POSITIVE_INFINITY,
                              };

                              for (const t of tCandidates) {
                                const pt = item.curve.pointAt(t);
                                for (const off of offsetCandidates) {
                                  const rawX = pt.x + pt.nx * off.perp + off.dx;
                                  const rawY = pt.y + pt.ny * off.perp + off.dy;
                                  const cx = Math.min(maxX, Math.max(minX, rawX));
                                  const cy = Math.min(maxY, Math.max(minY, rawY));
                                  const box: Box = {
                                    x1: cx - halfW,
                                    y1: cy - halfH,
                                    x2: cx + halfW,
                                    y2: cy + halfH,
                                  };
                                  const overlap = calcOverlapArea(box);
                                  const movedDist = Math.hypot(cx - pt.x, cy - pt.y);
                                  const score =
                                    overlap * 10000 +
                                    Math.abs(t - 0.5) * 45 +
                                    off.pen +
                                    movedDist * 0.35;
                                  if (score < best.score) {
                                    best = { x: cx, y: cy, anchorX: pt.x, anchorY: pt.y, movedDist, score };
                                    if (overlap === 0 && off.pen === 0 && t === 0.5) break;
                                  }
                                }
                                if (best.score < 1) break;
                              }

                              occupiedBoxes.push({
                                x1: best.x - halfW,
                                y1: best.y - halfH,
                                x2: best.x + halfW,
                                y2: best.y + halfH,
                              });
                              placedPositions.set(item.lnk.otherTreeId, best);
                            });

                            // Pick cleanest angle around the optimal circle for the Zone optimale caption
                            const zoneCaptionText = `Zone optimale · ${formatCanvasDist(targetProfile.optimalDistanceCm)}`;
                            const zoneBoxW = Math.max(120, Math.round(zoneCaptionText.length * 5.8 + 16));
                            const zoneBoxH = 20;
                            let zonePos: { x: number; y: number } | null = null;
                            if (optRadiusPx > 35) {
                              const candidateAnglesDeg = [0, 35, 325, 90, 145, 215, 180, 270, 60, 300, 120, 240];
                              let bestZoneScore = Number.POSITIVE_INFINITY;
                              for (const deg of candidateAnglesDeg) {
                                const rad = (deg * Math.PI) / 180;
                                const zx = sx + Math.cos(rad) * optRadiusPx;
                                const zy = sy + Math.sin(rad) * optRadiusPx;
                                if (
                                  zx - zoneBoxW / 2 < 6 ||
                                  zx + zoneBoxW / 2 > canvasWidthPx - 6 ||
                                  zy - zoneBoxH / 2 < 6 ||
                                  zy + zoneBoxH / 2 > canvasHeightPx - 6
                                ) {
                                  continue;
                                }
                                const overlap = calcOverlapArea(
                                  {
                                    x1: zx - zoneBoxW / 2,
                                    y1: zy - zoneBoxH / 2,
                                    x2: zx + zoneBoxW / 2,
                                    y2: zy + zoneBoxH / 2,
                                  },
                                  6,
                                  5
                                );
                                const score = overlap * 10000 + (deg === 270 ? 15 : 0);
                                if (score < bestZoneScore) {
                                  bestZoneScore = score;
                                  zonePos = { x: zx, y: zy };
                                  if (overlap === 0) break;
                                }
                              }
                            }

                            return (
                              <div className="absolute inset-0 pointer-events-none z-20">
                                <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                                  <defs>
                                    {[
                                      { id: 'pollen-arrow-emerald', fill: '#059669' },
                                      { id: 'pollen-arrow-teal', fill: '#0d9488' },
                                      { id: 'pollen-arrow-amber', fill: '#d97706' },
                                      { id: 'pollen-arrow-slate', fill: '#94a3b8' },
                                      { id: 'pollen-arrow-purple', fill: '#9333ea' },
                                      { id: 'pollen-arrow-sky', fill: '#0284c7' },
                                    ].map((m) => (
                                      <marker
                                        key={m.id}
                                        id={m.id}
                                        viewBox="0 0 10 10"
                                        refX="8"
                                        refY="5"
                                        markerWidth="4.5"
                                        markerHeight="4.5"
                                        orient="auto-start-reverse"
                                      >
                                        <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill={m.fill} />
                                      </marker>
                                    ))}
                                  </defs>

                                  {/* Reference concentric optimal & good pollination circles */}
                                  <circle
                                    cx={sx}
                                    cy={sy}
                                    r={optRadiusPx}
                                    fill="#10b981"
                                    fillOpacity={0.04}
                                    stroke="#10b981"
                                    strokeWidth="1.25"
                                    strokeDasharray="6 4"
                                    opacity={0.55}
                                  />
                                  <circle
                                    cx={sx}
                                    cy={sy}
                                    r={goodRadiusPx}
                                    fill="none"
                                    stroke="#0d9488"
                                    strokeWidth="1"
                                    strokeDasharray="3 5"
                                    opacity={0.32}
                                  />

                                  {/* Subtle dotted grey arcs for same-species non-compatible neighbors */}
                                  {sameFamilyIncompatibles.map((lnk, idx) => {
                                    const ox = (Number(lnk.otherTree.positionX) || 0) * zoom;
                                    const oy = (Number(lnk.otherTree.positionY) || 0) * zoom;
                                    const curve = buildCurve(ox, oy, sx, sy, idx % 2 === 0 ? 16 : -16);
                                    return (
                                      <path
                                        key={`pollen-incomp-${lnk.otherTreeId}`}
                                        d={curve.d}
                                        fill="none"
                                        stroke="#fda4af"
                                        strokeWidth="1.2"
                                        strokeDasharray="2 4"
                                        opacity={0.65}
                                      />
                                    );
                                  })}

                                  {/* Compatible pollination links with thickness decaying by distance */}
                                  {linkLayouts.map(({ lnk, curve }) => {
                                    const color = getLinkColor(lnk.direction, lnk.distanceQuality);
                                    const marker = `url(#${getMarkerId(color)})`;
                                    const isHovered = hoveredPollinationId === lnk.otherTreeId;
                                    const strokeW = isHovered ? lnk.strokeWidthPx + 1.5 : lnk.strokeWidthPx;
                                    const placed = placedPositions.get(lnk.otherTreeId);

                                    return (
                                      <g key={`pollen-link-${lnk.otherTreeId}`}>
                                        <path
                                          d={curve.d}
                                          fill="none"
                                          stroke={color}
                                          strokeWidth={strokeW}
                                          strokeLinecap="round"
                                          strokeDasharray={
                                            lnk.distanceQuality === 'too_far'
                                              ? '4 4'
                                              : lnk.timingOverlap === 'adjacent'
                                                ? '8 3'
                                                : undefined
                                          }
                                          opacity={isHovered ? 1 : lnk.opacity}
                                          markerStart={lnk.direction === 'mutual' ? marker : undefined}
                                          markerEnd={marker}
                                        />
                                        {placed && placed.movedDist > 18 && (
                                          <line
                                            x1={placed.anchorX}
                                            y1={placed.anchorY}
                                            x2={placed.x}
                                            y2={placed.y}
                                            stroke={color}
                                            strokeWidth="1"
                                            strokeDasharray="2 2"
                                            opacity={isHovered ? 0.9 : 0.45}
                                          />
                                        )}
                                      </g>
                                    );
                                  })}
                                </svg>

                                {/* Distance & direction labels on pollination arcs (anti-overlap positioned) */}
                                {linkLayouts.map(({ lnk, badgeText, distLabel }) => {
                                  const placed = placedPositions.get(lnk.otherTreeId);
                                  if (!placed) return null;
                                  const isHovered = hoveredPollinationId === lnk.otherTreeId;
                                  const badgeColorClass =
                                    lnk.distanceQuality === 'too_far'
                                      ? 'bg-slate-100/95 text-slate-700 border-slate-300'
                                      : lnk.distanceQuality === 'weak'
                                        ? 'bg-amber-50/95 text-amber-900 border-amber-300'
                                        : lnk.direction === 'incoming'
                                          ? 'bg-purple-50/95 text-purple-900 border-purple-300'
                                          : lnk.direction === 'outgoing'
                                            ? 'bg-sky-50/95 text-sky-900 border-sky-300'
                                            : 'bg-emerald-50/95 text-emerald-900 border-emerald-300';

                                  return (
                                    <button
                                      key={`pollen-lbl-${lnk.otherTreeId}`}
                                      type="button"
                                      onMouseEnter={() => setHoveredPollinationId(lnk.otherTreeId)}
                                      onMouseLeave={() => setHoveredPollinationId(null)}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedTreeId(lnk.otherTreeId);
                                      }}
                                      title={`${lnk.reason} · ${formatMetersLabel(lnk.distanceCm)} (${lnk.distanceQualityLabel}) — Cliquer pour inspecter cet arbre`}
                                      className={`pointer-events-auto cursor-pointer absolute text-[10px] px-2 py-0.5 rounded-md border shadow-xs font-medium whitespace-nowrap transition-transform hover:scale-105 ${badgeColorClass} ${
                                        isHovered ? 'z-30 ring-2 ring-pink-400 scale-105 shadow-md' : 'z-25'
                                      }`}
                                      style={{
                                        left: placed.x,
                                        top: placed.y,
                                        transform: 'translate(-50%, -50%)',
                                      }}
                                    >
                                      <span className="font-semibold">{badgeText}</span>
                                      <span className="font-mono ml-1 opacity-80">· {distLabel}</span>
                                    </button>
                                  );
                                })}

                                {/* Optimal zone caption placed at cleanest non-overlapping angle */}
                                {zonePos && (
                                  <div
                                    className="absolute text-[9px] font-semibold text-emerald-700 bg-white/90 px-1.5 py-0.5 rounded border border-emerald-200 shadow-2xs whitespace-nowrap pointer-events-none z-20"
                                    style={{
                                      left: zonePos.x,
                                      top: zonePos.y,
                                      transform: 'translate(-50%, -50%)',
                                    }}
                                  >
                                    {zoneCaptionText}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          if (pollinationScope === 'all' || pollinationScope === 'species') {
                            return (
                              <div className="absolute inset-0 pointer-events-none z-20">
                                <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                                  <defs>
                                    {[
                                      { id: 'pollen-all-emerald', fill: '#059669' },
                                      { id: 'pollen-all-teal', fill: '#0d9488' },
                                      { id: 'pollen-all-amber', fill: '#d97706' },
                                      { id: 'pollen-all-slate', fill: '#94a3b8' },
                                      { id: 'pollen-all-sky', fill: '#0284c7' },
                                    ].map((m) => (
                                      <marker
                                        key={m.id}
                                        id={m.id}
                                        viewBox="0 0 10 10"
                                        refX="8"
                                        refY="5"
                                        markerWidth="4.5"
                                        markerHeight="4.5"
                                        orient="auto-start-reverse"
                                      >
                                        <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill={m.fill} />
                                      </marker>
                                    ))}
                                  </defs>

                                  {allPollinationEdges.map((edge, idx) => {
                                    const x1 = (Number(edge.fromTree.positionX) || 0) * zoom;
                                    const y1 = (Number(edge.fromTree.positionY) || 0) * zoom;
                                    const x2 = (Number(edge.toTree.positionX) || 0) * zoom;
                                    const y2 = (Number(edge.toTree.positionY) || 0) * zoom;
                                    const sign = idx % 2 === 0 ? 1 : -1;
                                    const curve = buildCurve(x1, y1, x2, y2, sign * 12);
                                    const color = getLinkColor(
                                      edge.direction === 'directed' ? 'directed' : 'mutual',
                                      edge.distanceQuality
                                    );
                                    const markerId =
                                      color === '#0284c7'
                                        ? 'pollen-all-sky'
                                        : color === '#d97706'
                                          ? 'pollen-all-amber'
                                          : color === '#94a3b8'
                                            ? 'pollen-all-slate'
                                            : color === '#0d9488'
                                              ? 'pollen-all-teal'
                                              : 'pollen-all-emerald';
                                    const isSelectedConnected =
                                      selectedTreeId &&
                                      (edge.fromTree.id === selectedTreeId || edge.toTree.id === selectedTreeId);
                                    return (
                                      <path
                                        key={`all-pollen-${edge.fromTree.id}-${edge.toTree.id}`}
                                        d={curve.d}
                                        fill="none"
                                        stroke={color}
                                        strokeWidth={isSelectedConnected ? edge.strokeWidthPx + 1 : edge.strokeWidthPx}
                                        strokeLinecap="round"
                                        strokeDasharray={edge.distanceQuality === 'too_far' ? '4 4' : undefined}
                                        opacity={
                                          selectedTreeId
                                            ? isSelectedConnected
                                              ? Math.min(1, edge.opacity + 0.1)
                                              : edge.opacity * 0.35
                                            : edge.opacity
                                        }
                                        markerStart={edge.direction === 'mutual' ? `url(#${markerId})` : undefined}
                                        markerEnd={`url(#${markerId})`}
                                      />
                                    );
                                  })}
                                </svg>
                                {pollinationScope === 'species' &&
                                  allPollinationEdges.length <= 24 &&
                                  allPollinationEdges.map((edge, idx) => {
                                    const x1 = (Number(edge.fromTree.positionX) || 0) * zoom;
                                    const y1 = (Number(edge.fromTree.positionY) || 0) * zoom;
                                    const x2 = (Number(edge.toTree.positionX) || 0) * zoom;
                                    const y2 = (Number(edge.toTree.positionY) || 0) * zoom;
                                    const sign = idx % 2 === 0 ? 1 : -1;
                                    const curve = buildCurve(x1, y1, x2, y2, sign * 12);
                                    const color = getLinkColor(
                                      edge.direction === 'directed' ? 'directed' : 'mutual',
                                      edge.distanceQuality
                                    );
                                    return (
                                      <div
                                        key={`sp-pollen-lbl-${edge.fromTree.id}-${edge.toTree.id}`}
                                        className="absolute px-1.5 py-0.5 rounded-full bg-white/92 border shadow-2xs text-[9.5px] font-semibold whitespace-nowrap -translate-x-1/2 -translate-y-1/2"
                                        style={{
                                          left: curve.labelX,
                                          top: curve.labelY,
                                          borderColor: color,
                                          color,
                                        }}
                                      >
                                        {formatMetersLabel(Math.round(edge.distanceCm))}
                                      </div>
                                    );
                                  })}
                              </div>
                            );
                          }

                          return null;
                        })()
                      )}

                      {/* Selected Tree Cotes Dimension Arrows (hidden in Pollination layer mode so only pollination is visible) */}
                      {showSelectedCotes &&
                        !showPollinationLayer &&
                        selectedTreeDetails &&
                        selectedTreeDetails.positionX !== undefined &&
                        !isMeasuring &&
                        (!surveyTarget ||
                          (surveyTarget.kind === 'selectedTree' &&
                            surveyTarget.treeId === selectedTreeDetails.id)) &&
                        !isAddingTree &&
                        !isMovingTree &&
                        !isCopyingTree &&
                        !draggingTreeId &&
                        (() => {
                          const isRecalibratingThisTree =
                            surveyTarget?.kind === 'selectedTree' &&
                            surveyTarget.treeId === selectedTreeDetails.id;
                          const origPosX = Number(selectedTreeDetails.positionX) || 0;
                          const origPosY = Number(selectedTreeDetails.positionY) || 0;
                          const activeSurveyCand = isRecalibratingThisTree
                            ? surveySolveResult.candidates[surveyCandidateIdx] || surveySolveResult.best || null
                            : null;
                          const posX = activeSurveyCand ? activeSurveyCand.x : origPosX;
                          const posY = activeSurveyCand ? activeSurveyCand.y : origPosY;
                          const radius = getTreeRadiusCm(selectedTreeDetails, encyclopedia, config, placedTrees);
                          const survey = computeTreeFullSurvey(
                            posX,
                            posY,
                            radius,
                            terrainGeometry,
                            placedTrees,
                            structuresInCurrentTerrain,
                            encyclopedia,
                            selectedTreeDetails.id,
                            config
                          );

                          const savedSureCotes: SureCoteRecord[] = Array.isArray(selectedTreeDetails.sureCotes)
                            ? selectedTreeDetails.sureCotes
                            : [];

                          const getBorderIsSure = (side: 'left' | 'right' | 'top' | 'bottom') =>
                            isRecalibratingThisTree
                              ? Boolean(surveyBorders[side].trim()) && surveySureSet.has(`border-${side}`)
                              : savedSureCotes.some((sc) => sc.kind === 'border' && sc.key === side);

                          const getBorderDiag = (side: 'left' | 'right' | 'top' | 'bottom') =>
                            isRecalibratingThisTree && activeSurveyCand
                              ? activeSurveyCand.diagnostics.find((d) => d.id === `border-${side}`)
                              : undefined;

                          const borderArrows = [
                            {
                              id: 'left' as const,
                              prefix: 'G',
                              title: 'Bord gauche (G)',
                              x1: survey.bounds.minX,
                              y1: posY,
                              x2: posX,
                              y2: posY,
                              dist: survey.borders.left,
                              isSure: getBorderIsSure('left'),
                              diag: getBorderDiag('left'),
                            },
                            {
                              id: 'right' as const,
                              prefix: 'D',
                              title: 'Bord droit (D)',
                              x1: posX,
                              y1: posY,
                              x2: survey.bounds.maxX,
                              y2: posY,
                              dist: survey.borders.right,
                              isSure: getBorderIsSure('right'),
                              diag: getBorderDiag('right'),
                            },
                            {
                              id: 'top' as const,
                              prefix: 'H',
                              title: 'Bord haut (H)',
                              x1: posX,
                              y1: survey.bounds.minY,
                              x2: posX,
                              y2: posY,
                              dist: survey.borders.top,
                              isSure: getBorderIsSure('top'),
                              diag: getBorderDiag('top'),
                            },
                            {
                              id: 'bottom' as const,
                              prefix: 'B',
                              title: 'Bord bas (B)',
                              x1: posX,
                              y1: posY,
                              x2: posX,
                              y2: survey.bounds.maxY,
                              dist: survey.borders.bottom,
                              isSure: getBorderIsSure('bottom'),
                              diag: getBorderDiag('bottom'),
                            },
                          ];

                          // Include top 3 nearest structures + any structure flagged Sûr / active in surveyExtras
                          const sureStructIds = new Set<string>(
                            isRecalibratingThisTree
                              ? surveyExtras
                                  .filter((ex) => ex.kind === 'structDist' && ex.value.trim() && surveySureSet.has(ex.id))
                                  .map((ex) => (ex as any).structureId)
                              : savedSureCotes.filter((sc) => sc.kind === 'structDist').map((sc) => sc.key)
                          );
                          const baseStructs = survey.structures.slice(0, 3);
                          const extraStructs = Array.from(sureStructIds)
                            .filter((sid) => !baseStructs.some((bs) => bs.id === sid))
                            .map((sid) => {
                              const stObj = structuresInCurrentTerrain.find((s: any) => s.id === sid);
                              const p = stObj?.positions?.[0];
                              if (!stObj || !p) return null;
                              const sx = Number(p.x);
                              const sy = Number(p.y);
                              const sw = Number(stObj.width) || 200;
                              const sh = Number(stObj.height) || 200;
                              const isLandmark = stObj.type === 'landmark';
                              const edgePt = getNearestPointOnStructureEdge(
                                posX,
                                posY,
                                sx,
                                sy,
                                sw,
                                sh,
                                isLandmark ? 'center' : 'edge',
                                Number(stObj.rotation) || 0
                              );
                              return {
                                id: stObj.id,
                                name: stObj.name || 'Repère',
                                isLandmark,
                                edgeDistCm: Math.round(Math.hypot(posX - edgePt.x, posY - edgePt.y)),
                                centerDistCm: Math.round(Math.hypot(posX - sx, posY - sy)),
                                targetX: edgePt.x,
                                targetY: edgePt.y,
                              };
                            })
                            .filter(Boolean) as TreeFullSurvey['structures'];
                          const structArrows = [...baseStructs, ...extraStructs].map((st) => {
                            const extraMatch = isRecalibratingThisTree
                              ? surveyExtras.find((ex) => ex.kind === 'structDist' && ex.structureId === st.id)
                              : undefined;
                            const savedMatch = savedSureCotes.find((sc) => sc.kind === 'structDist' && sc.key === st.id);
                            const mode: 'edge' | 'center' =
                              st.isLandmark
                                ? 'center'
                                : extraMatch && extraMatch.kind === 'structDist'
                                  ? extraMatch.mode
                                  : savedMatch?.mode === 'center'
                                    ? 'center'
                                    : 'edge';
                            const isSure = isRecalibratingThisTree
                              ? Boolean(extraMatch && extraMatch.kind === 'structDist' && extraMatch.value.trim() && surveySureSet.has(extraMatch.id))
                              : Boolean(savedMatch);
                            const diag =
                              isRecalibratingThisTree && activeSurveyCand && extraMatch
                                ? activeSurveyCand.diagnostics.find((d) => d.id === extraMatch.id)
                                : undefined;
                            const dist = mode === 'center' ? st.centerDistCm : st.edgeDistCm;
                            const stObj = structuresInCurrentTerrain.find((s: any) => s.id === st.id);
                            const p = stObj?.positions?.[0];
                            const targetX = mode === 'center' && p ? Number(p.x) : st.targetX;
                            const targetY = mode === 'center' && p ? Number(p.y) : st.targetY;
                            return { ...st, dist, mode, targetX, targetY, isSure, diag };
                          });

                          // Include top 3 nearest trees + any neighbor tree flagged Sûr
                          const sureTreeIds = new Set<string>(
                            isRecalibratingThisTree
                              ? surveyExtras
                                  .filter((ex) => ex.kind === 'treeDist' && ex.value.trim() && surveySureSet.has(ex.id))
                                  .map((ex) => (ex as any).treeId)
                              : savedSureCotes.filter((sc) => sc.kind === 'treeDist').map((sc) => sc.key)
                          );
                          const baseTrees = survey.trees.slice(0, 3);
                          const extraTrees = Array.from(sureTreeIds)
                            .filter((tid) => !baseTrees.some((bt) => bt.id === tid))
                            .map((tid) => {
                              const trObj = placedTrees.find((t: any) => t.id === tid);
                              if (!trObj || trObj.positionX === undefined || trObj.positionY === undefined) return null;
                              const tx = Number(trObj.positionX);
                              const ty = Number(trObj.positionY);
                              const centerDistCm = Math.round(Math.hypot(posX - tx, posY - ty));
                              const tRadius = getTreeRadiusCm(trObj, encyclopedia, config, placedTrees);
                              const edgeGapCm = Math.round(centerDistCm - tRadius - radius);
                              return {
                                id: trObj.id,
                                name: trObj.variety ? `${trObj.species} (${trObj.variety})` : trObj.species || 'Arbre',
                                x: tx,
                                y: ty,
                                centerDistCm,
                                edgeGapCm,
                                isOverlapping: edgeGapCm < 0,
                              };
                            })
                            .filter(Boolean) as TreeFullSurvey['trees'];
                          const treeArrows = [...baseTrees, ...extraTrees].map((tr) => {
                            const extraMatch = isRecalibratingThisTree
                              ? surveyExtras.find((ex) => ex.kind === 'treeDist' && ex.treeId === tr.id)
                              : undefined;
                            const savedMatch = savedSureCotes.find((sc) => sc.kind === 'treeDist' && sc.key === tr.id);
                            const isSure = isRecalibratingThisTree
                              ? Boolean(extraMatch && extraMatch.kind === 'treeDist' && extraMatch.value.trim() && surveySureSet.has(extraMatch.id))
                              : Boolean(savedMatch);
                            const diag =
                              isRecalibratingThisTree && activeSurveyCand && extraMatch
                                ? activeSurveyCand.diagnostics.find((d) => d.id === extraMatch.id)
                                : undefined;
                            return { ...tr, isSure, diag };
                          });

                          const formatCompactCote = (cm: number) => {
                            const r = Math.round(cm);
                            if (Math.abs(r) < 100) return `${r} cm`;
                            return `${(r / 100).toFixed(2).replace('.', ',')} m`;
                          };

                          const canvasWpx = Math.max(300, terrainBounds.maxX * zoom);
                          const canvasHpx = Math.max(300, terrainBounds.maxY * zoom);

                          // Collect obstacle boxes (all trees and structures) in px so labels stay completely clear of them
                          const obstaclesPx: ObstacleBoxPx[] = [];
                          placedTrees.forEach((t: any) => {
                            if (t.positionX === undefined || t.positionY === undefined) return;
                            const tr = getTreeRadiusCm(t, encyclopedia, config, placedTrees);
                            const size = Math.max(36, tr * 2 * zoom);
                            obstaclesPx.push({
                              x: t.positionX * zoom,
                              y: t.positionY * zoom,
                              w: size,
                              h: size,
                            });
                          });
                          structuresInCurrentTerrain.forEach((s: any) => {
                            const p = s.positions?.[0];
                            if (!p) return;
                            const sw = Number(s.width) || 200;
                            const sh = Number(s.height) || 200;
                            const sRot = s.type === 'landmark' ? 0 : (Number(s.rotation) || 0);
                            if (sRot !== 0 && Math.max(sw, sh) >= Math.min(sw, sh) * 2) {
                              const rad = (sRot * Math.PI) / 180;
                              const cos = Math.cos(rad);
                              const sin = Math.sin(rad);
                              const isHoriz = sw >= sh;
                              const span = isHoriz ? sw : sh;
                              const thick = Math.max(22, Math.min(sw, sh) * zoom);
                              const samples = Math.max(3, Math.min(9, Math.ceil((span * zoom) / 40)));
                              for (let i = 0; i < samples; i++) {
                                const t = samples === 1 ? 0 : -0.5 + i / (samples - 1);
                                const offset = t * span;
                                const sx = isHoriz ? p.x + offset * cos : p.x - offset * sin;
                                const sy = isHoriz ? p.y + offset * sin : p.y + offset * cos;
                                obstaclesPx.push({
                                  x: sx * zoom,
                                  y: sy * zoom,
                                  w: thick,
                                  h: thick,
                                });
                              }
                            } else {
                              const { halfW, halfH } =
                                s.type === 'landmark'
                                  ? { halfW: 14 / zoom, halfH: 14 / zoom }
                                  : getRotatedHalfExtents(sw, sh, sRot);
                              obstaclesPx.push({
                                x: p.x * zoom,
                                y: p.y * zoom,
                                w: Math.max(28, halfW * 2 * zoom),
                                h: Math.max(28, halfH * 2 * zoom),
                              });
                            }
                          });

                          const calloutInputs: CoteCalloutInput[] = [];
                          type ArrowClickMeta = {
                            kind: 'border' | 'structDist' | 'treeDist';
                            side?: 'left' | 'right' | 'top' | 'bottom';
                            structureId?: string;
                            mode?: 'edge' | 'center';
                            isLandmark?: boolean;
                            treeId?: string;
                            title: string;
                            subtitle?: string;
                            currentCm: number;
                            isSure: boolean;
                            anchorX: number;
                            anchorY: number;
                          };
                          const clickMetaMap: Record<string, ArrowClickMeta> = {};

                          const openArrowEditor = (meta: ArrowClickMeta) => {
                            const activeUnit = surveyUnit;
                            const displayCm = meta.currentCm;
                            setEditingArrowCote({
                              kind: meta.kind,
                              side: meta.side,
                              structureId: meta.structureId,
                              mode: meta.mode,
                              isLandmark: meta.isLandmark,
                              treeId: meta.treeId,
                              title: meta.title,
                              subtitle: meta.subtitle,
                              value: formatInputForUnit(displayCm, activeUnit),
                              unit: activeUnit,
                              markSure: true,
                              wasAlreadySure: meta.isSure,
                              isLocked: Boolean(selectedTreeDetails.isLocked),
                              anchorX: meta.anchorX,
                              anchorY: meta.anchorY,
                            });
                          };

                          borderArrows.forEach((b) => {
                            const pxLen = Math.hypot(b.x2 - b.x1, b.y2 - b.y1) * zoom;
                            if (pxLen < 18 && !b.isSure) return;
                            const displayedCm =
                              b.isSure && b.diag ? b.diag.targetCm : b.dist;
                            const errSuffix =
                              b.isSure && b.diag && Math.abs(b.diag.diffCm) > 2
                                ? ` (≠${Math.abs(b.diag.diffCm)}cm)`
                                : '';
                            const label = `${b.isSure ? '✓ Sûr · ' : ''}${b.prefix} · ${formatCompactCote(displayedCm)}${errSuffix}`;
                            const towardEdgeX = b.id === 'left' ? b.x1 : b.id === 'right' ? b.x2 : posX;
                            const towardEdgeY = b.id === 'top' ? b.y1 : b.id === 'bottom' ? b.y2 : posY;
                            const anchorX = (posX + (towardEdgeX - posX) * 0.78) * zoom;
                            const anchorY = (posY + (towardEdgeY - posY) * 0.78) * zoom;
                            const cid = `b-${b.id}`;
                            calloutInputs.push({
                              id: cid,
                              kind: 'border',
                              anchorX,
                              anchorY,
                              preferX: anchorX,
                              preferY: anchorY,
                              label,
                              widthPx: Math.max(68, label.length * 6.5 + 16),
                              heightPx: 22,
                              color: b.isSure ? '#059669' : '#0d9488',
                            });
                            clickMetaMap[cid] = {
                              kind: 'border',
                              side: b.id,
                              title: b.title,
                              subtitle: 'Distance au bord du terrain',
                              currentCm: displayedCm,
                              isSure: b.isSure,
                              anchorX,
                              anchorY,
                            };
                          });

                          structArrows.forEach((st) => {
                            const pxLen = Math.hypot(st.targetX - posX, st.targetY - posY) * zoom;
                            if (pxLen < 18 && !st.isSure) return;
                            const displayedCm =
                              st.isSure && st.diag ? st.diag.targetCm : st.dist;
                            const errSuffix =
                              st.isSure && st.diag && Math.abs(st.diag.diffCm) > 2
                                ? ` (≠${Math.abs(st.diag.diffCm)}cm)`
                                : '';
                            const shortName = st.name.length > 15 ? `${st.name.slice(0, 14)}…` : st.name;
                            const label = `${st.isSure ? '✓ Sûr · ' : ''}${shortName} · ${formatCompactCote(displayedCm)}${errSuffix}`;
                            const anchorX = ((posX + st.targetX) / 2) * zoom;
                            const anchorY = ((posY + st.targetY) / 2) * zoom;
                            const cid = `s-${st.id}`;
                            calloutInputs.push({
                              id: cid,
                              kind: 'struct',
                              anchorX,
                              anchorY,
                              preferX: anchorX,
                              preferY: anchorY,
                              label,
                              widthPx: Math.max(78, label.length * 6.4 + 16),
                              heightPx: 22,
                              color: st.isSure ? '#059669' : '#0284c7',
                            });
                            clickMetaMap[cid] = {
                              kind: 'structDist',
                              structureId: st.id,
                              mode: st.mode,
                              isLandmark: st.isLandmark,
                              title: st.name,
                              subtitle:
                                st.isLandmark || st.mode === 'center'
                                  ? 'Distance depuis le centre du repère'
                                  : 'Distance depuis le bord / mur',
                              currentCm: displayedCm,
                              isSure: st.isSure,
                              anchorX,
                              anchorY,
                            };
                          });

                          treeArrows.forEach((tr) => {
                            const pxLen = Math.hypot(tr.x - posX, tr.y - posY) * zoom;
                            if (pxLen < 18 && !tr.isSure) return;
                            const displayedCm =
                              tr.isSure && tr.diag ? tr.diag.targetCm : tr.centerDistCm;
                            const errSuffix =
                              tr.isSure && tr.diag && Math.abs(tr.diag.diffCm) > 2
                                ? ` (≠${Math.abs(tr.diag.diffCm)}cm)`
                                : '';
                            const baseName = tr.name.split('(')[0].trim();
                            const shortName = baseName.length > 13 ? `${baseName.slice(0, 12)}…` : baseName;
                            const label = `${tr.isSure ? '✓ Sûr · ' : ''}${shortName} · ${formatCompactCote(displayedCm)}${errSuffix}`;
                            const anchorX = ((posX + tr.x) / 2) * zoom;
                            const anchorY = ((posY + tr.y) / 2) * zoom;
                            const cid = `t-${tr.id}`;
                            calloutInputs.push({
                              id: cid,
                              kind: 'tree',
                              anchorX,
                              anchorY,
                              preferX: anchorX,
                              preferY: anchorY,
                              label,
                              widthPx: Math.max(74, label.length * 6.4 + 16),
                              heightPx: 22,
                              color: tr.isOverlapping ? '#dc2626' : '#059669',
                              isOverlapping: tr.isOverlapping,
                            });
                            clickMetaMap[cid] = {
                              kind: 'treeDist',
                              treeId: tr.id,
                              title: tr.name,
                              subtitle: 'Distance tronc à tronc',
                              currentCm: displayedCm,
                              isSure: tr.isSure,
                              anchorX,
                              anchorY,
                            };
                          });

                          const placedLabels = computeDeportedCoteLabels(
                            calloutInputs,
                            obstaclesPx,
                            { x: posX * zoom, y: posY * zoom },
                            canvasWpx,
                            canvasHpx
                          );

                          return (
                            <div className="absolute inset-0 pointer-events-none z-25">
                              <svg width="100%" height="100%" className="absolute inset-0 overflow-visible">
                                <defs>
                                  <marker
                                    id="cotes-arrow-teal"
                                    viewBox="0 0 10 10"
                                    refX="8"
                                    refY="5"
                                    markerWidth="6"
                                    markerHeight="6"
                                    orient="auto-start-reverse"
                                  >
                                    <path d="M 1 2 L 9 5 L 1 8 z" fill="#0d9488" />
                                  </marker>
                                  <marker
                                    id="cotes-arrow-sky"
                                    viewBox="0 0 10 10"
                                    refX="8"
                                    refY="5"
                                    markerWidth="6"
                                    markerHeight="6"
                                    orient="auto-start-reverse"
                                  >
                                    <path d="M 1 2 L 9 5 L 1 8 z" fill="#0284c7" />
                                  </marker>
                                  <marker
                                    id="cotes-arrow-emerald"
                                    viewBox="0 0 10 10"
                                    refX="8"
                                    refY="5"
                                    markerWidth="6"
                                    markerHeight="6"
                                    orient="auto-start-reverse"
                                  >
                                    <path d="M 1 2 L 9 5 L 1 8 z" fill="#059669" />
                                  </marker>
                                  <marker
                                    id="cotes-arrow-red"
                                    viewBox="0 0 10 10"
                                    refX="8"
                                    refY="5"
                                    markerWidth="6"
                                    markerHeight="6"
                                    orient="auto-start-reverse"
                                  >
                                    <path d="M 1 2 L 9 5 L 1 8 z" fill="#dc2626" />
                                  </marker>
                                </defs>

                                {/* 4 Terrain Border Dimension Arrows (clickable) */}
                                {borderArrows.map((b) => {
                                  const cid = `b-${b.id}`;
                                  const meta = clickMetaMap[cid];
                                  return (
                                    <g key={`cotes-b-${b.id}`}>
                                      <line
                                        x1={b.x1 * zoom}
                                        y1={b.y1 * zoom}
                                        x2={b.x2 * zoom}
                                        y2={b.y2 * zoom}
                                        stroke={b.isSure ? '#059669' : '#0d9488'}
                                        strokeWidth={b.isSure ? '2.5' : '1.5'}
                                        strokeDasharray={b.isSure ? undefined : '4 3'}
                                        markerStart={b.isSure ? 'url(#cotes-arrow-emerald)' : 'url(#cotes-arrow-teal)'}
                                        markerEnd={b.isSure ? 'url(#cotes-arrow-emerald)' : 'url(#cotes-arrow-teal)'}
                                      />
                                      {meta && (
                                        <line
                                          x1={b.x1 * zoom}
                                          y1={b.y1 * zoom}
                                          x2={b.x2 * zoom}
                                          y2={b.y2 * zoom}
                                          stroke="transparent"
                                          strokeWidth="14"
                                          className="pointer-events-auto cursor-pointer"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openArrowEditor(meta);
                                          }}
                                        />
                                      )}
                                    </g>
                                  );
                                })}

                                {/* Fixed Structure Dimension Arrows (clickable) */}
                                {structArrows.map((st) => {
                                  const cid = `s-${st.id}`;
                                  const meta = clickMetaMap[cid];
                                  return (
                                    <g key={`cotes-s-${st.id}`}>
                                      <line
                                        x1={posX * zoom}
                                        y1={posY * zoom}
                                        x2={st.targetX * zoom}
                                        y2={st.targetY * zoom}
                                        stroke={st.isSure ? '#059669' : '#0284c7'}
                                        strokeWidth={st.isSure ? '2.5' : '1.5'}
                                        markerStart={st.isSure ? 'url(#cotes-arrow-emerald)' : 'url(#cotes-arrow-sky)'}
                                        markerEnd={st.isSure ? 'url(#cotes-arrow-emerald)' : 'url(#cotes-arrow-sky)'}
                                      />
                                      {meta && (
                                        <line
                                          x1={posX * zoom}
                                          y1={posY * zoom}
                                          x2={st.targetX * zoom}
                                          y2={st.targetY * zoom}
                                          stroke="transparent"
                                          strokeWidth="14"
                                          className="pointer-events-auto cursor-pointer"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openArrowEditor(meta);
                                          }}
                                        />
                                      )}
                                    </g>
                                  );
                                })}

                                {/* Neighbor Tree Dimension Arrows (clickable) */}
                                {treeArrows.map((tr) => {
                                  const cid = `t-${tr.id}`;
                                  const meta = clickMetaMap[cid];
                                  return (
                                    <g key={`cotes-t-${tr.id}`}>
                                      <line
                                        x1={posX * zoom}
                                        y1={posY * zoom}
                                        x2={tr.x * zoom}
                                        y2={tr.y * zoom}
                                        stroke={tr.isOverlapping ? '#dc2626' : '#059669'}
                                        strokeWidth={tr.isSure ? '2.5' : '1.5'}
                                        markerStart={tr.isOverlapping ? 'url(#cotes-arrow-red)' : 'url(#cotes-arrow-emerald)'}
                                        markerEnd={tr.isOverlapping ? 'url(#cotes-arrow-red)' : 'url(#cotes-arrow-emerald)'}
                                      />
                                      {meta && (
                                        <line
                                          x1={posX * zoom}
                                          y1={posY * zoom}
                                          x2={tr.x * zoom}
                                          y2={tr.y * zoom}
                                          stroke="transparent"
                                          strokeWidth="14"
                                          className="pointer-events-auto cursor-pointer"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            openArrowEditor(meta);
                                          }}
                                        />
                                      )}
                                    </g>
                                  );
                                })}

                                {/* Dotted leader lines from arrow anchors to deported badges */}
                                {placedLabels.map((lbl) =>
                                  lbl.needsLeader ? (
                                    <g key={`cotes-ldr-${lbl.id}`}>
                                      <circle cx={lbl.anchorX} cy={lbl.anchorY} r="3" fill={lbl.color} />
                                      <line
                                        x1={lbl.anchorX}
                                        y1={lbl.anchorY}
                                        x2={lbl.labelX}
                                        y2={lbl.labelY}
                                        stroke={lbl.color}
                                        strokeWidth="1"
                                        strokeDasharray="2 2"
                                        opacity={0.75}
                                      />
                                    </g>
                                  ) : null
                                )}
                              </svg>

                              {/* Deported Non-Overlapping Clickable Dimension Badges */}
                              {placedLabels.map((lbl) => {
                                const meta = clickMetaMap[lbl.id];
                                const isSure = Boolean(meta?.isSure);
                                const badgeStyle = isSure
                                  ? 'bg-emerald-600 text-white border-emerald-700 font-semibold shadow-sm hover:bg-emerald-700'
                                  : lbl.kind === 'border'
                                    ? 'bg-white/95 text-teal-900 border-teal-300 hover:border-emerald-500 hover:bg-emerald-50'
                                    : lbl.kind === 'struct'
                                      ? 'bg-sky-50/95 text-sky-900 border-sky-300 hover:border-emerald-500 hover:bg-sky-100'
                                      : lbl.isOverlapping
                                        ? 'bg-red-50/95 text-red-900 border-red-300 font-semibold hover:border-red-500'
                                        : 'bg-emerald-50/95 text-emerald-900 border-emerald-300 hover:border-emerald-500 hover:bg-emerald-100';
                                return (
                                  <button
                                    key={`cotes-lbl-${lbl.id}`}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (meta) openArrowEditor(meta);
                                    }}
                                    title="Cliquer pour modifier cette cote et la marquer « Sûr »"
                                    className={`pointer-events-auto cursor-pointer absolute text-[10px] px-1.5 py-0.5 rounded shadow-xs font-mono whitespace-nowrap border z-30 transition-colors ${badgeStyle}`}
                                    style={{
                                      left: lbl.labelX,
                                      top: lbl.labelY,
                                      transform: 'translate(-50%, -50%)',
                                    }}
                                  >
                                    {lbl.label}
                                  </button>
                                );
                              })}

                              {/* Inline Quick-Edit Popover when clicking an arrow or badge */}
                              {editingArrowCote && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="pointer-events-auto absolute z-40 w-64 bg-white rounded-xl shadow-xl border border-emerald-300 p-3 space-y-2.5 text-xs"
                                  style={{
                                    left: Math.max(138, Math.min(canvasWpx - 138, editingArrowCote.anchorX)),
                                    top: Math.max(95, Math.min(canvasHpx - 95, editingArrowCote.anchorY)),
                                    transform: 'translate(-50%, -50%)',
                                  }}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="font-semibold text-stone-900 truncate">
                                        {editingArrowCote.title}
                                      </div>
                                      {editingArrowCote.subtitle && (
                                        <div className="text-[10px] text-stone-500 truncate">
                                          {editingArrowCote.subtitle}
                                        </div>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setEditingArrowCote(null)}
                                      className="p-0.5 text-stone-400 hover:text-stone-700 rounded cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {editingArrowCote.isLocked ? (
                                    <div className="space-y-2">
                                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                                        Cet arbre est verrouillé. Déverrouillez-le pour modifier ses cotes.
                                      </p>
                                      <div className="flex gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setEditingArrowCote(null)}
                                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-medium cursor-pointer"
                                        >
                                          Fermer
                                        </button>
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await fb.update('trees', selectedTreeDetails.id, { isLocked: false });
                                            setEditingArrowCote((prev) =>
                                              prev ? { ...prev, isLocked: false } : null
                                            );
                                          }}
                                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                                        >
                                          Déverrouiller
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <form
                                      onSubmit={(e) => {
                                        e.preventDefault();
                                        commitInlineArrowCote();
                                      }}
                                      className="space-y-2"
                                    >
                                      {editingArrowCote.kind === 'structDist' && !editingArrowCote.isLandmark && (
                                        <select
                                          value={editingArrowCote.mode || 'edge'}
                                          onChange={(e) =>
                                            setEditingArrowCote((prev) =>
                                              prev
                                                ? { ...prev, mode: e.target.value as 'edge' | 'center' }
                                                : null
                                            )
                                          }
                                          className="w-full px-2 py-1 rounded-lg border border-stone-200 bg-stone-50 text-[11px]"
                                        >
                                          <option value="edge">Depuis le bord / mur</option>
                                          <option value="center">Depuis le centre</option>
                                        </select>
                                      )}

                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="text"
                                          inputMode="decimal"
                                          autoFocus
                                          onFocus={(e) => e.currentTarget.select()}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Escape') {
                                              e.stopPropagation();
                                              setEditingArrowCote(null);
                                            }
                                          }}
                                          value={editingArrowCote.value}
                                          onChange={(e) =>
                                            setEditingArrowCote((prev) =>
                                              prev ? { ...prev, value: e.target.value } : null
                                            )
                                          }
                                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-emerald-300 font-mono text-sm font-semibold text-stone-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                                        />
                                        <div className="flex rounded-lg border border-stone-200 overflow-hidden shrink-0">
                                          {(['m', 'cm'] as const).map((u) => (
                                            <button
                                              key={u}
                                              type="button"
                                              onClick={() => {
                                                setEditingArrowCote((prev) => {
                                                  if (!prev || prev.unit === u) return prev;
                                                  const cm = parseSurveyValueCm(prev.value, prev.unit);
                                                  return {
                                                    ...prev,
                                                    unit: u,
                                                    value: cm !== null ? formatInputForUnit(cm, u) : prev.value,
                                                  };
                                                });
                                              }}
                                              className={`px-2 py-1.5 text-[11px] font-semibold cursor-pointer ${
                                                editingArrowCote.unit === u
                                                  ? 'bg-emerald-600 text-white'
                                                  : 'bg-white text-stone-600 hover:bg-stone-100'
                                              }`}
                                            >
                                              {u}
                                            </button>
                                          ))}
                                        </div>
                                      </div>

                                      <label className="flex items-center gap-2 text-[11px] font-medium text-emerald-900 bg-emerald-50/70 px-2 py-1.5 rounded-lg border border-emerald-200/80 cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          checked={editingArrowCote.markSure}
                                          onChange={(e) =>
                                            setEditingArrowCote((prev) =>
                                              prev ? { ...prev, markSure: e.target.checked } : null
                                            )
                                          }
                                          className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                                        />
                                        <span>Marquer cette valeur comme « Sûre »</span>
                                      </label>

                                      <div className="flex items-center gap-1.5 pt-0.5">
                                        {editingArrowCote.wasAlreadySure && (
                                          <button
                                            type="button"
                                            onClick={removeInlineArrowSure}
                                            className="px-2 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-medium cursor-pointer"
                                            title="Retirer le statut Sûr de cette cote"
                                          >
                                            Retirer
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => setEditingArrowCote(null)}
                                          className="px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-medium cursor-pointer"
                                        >
                                          Annuler
                                        </button>
                                        <button
                                          type="submit"
                                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                          <span>Recalculer</span>
                                        </button>
                                      </div>
                                    </form>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                    </>
                  );
                })()}

                {/* Instant hover info card for trees & structures */}
                {hoveredPlanItem &&
                  !draggingTreeId &&
                  !draggingStructureId &&
                  !isPanning &&
                  !isDraggingBg &&
                  draggingBgWarpIdx === null &&
                  !isMeasuring &&
                  !editingArrowCote &&
                  (() => {
                    const scrollEl = planScrollRef.current;
                    const scrollLeft = scrollEl?.scrollLeft ?? 0;
                    const scrollTop = scrollEl?.scrollTop ?? 0;
                    const visibleW = scrollEl?.clientWidth ?? canvasW;

                    const clampX = (rawX: number) => {
                      const minX = Math.max(130, scrollLeft + 130);
                      const maxX = Math.max(minX, Math.min(canvasW - 130, scrollLeft + visibleW - 130));
                      return Math.min(maxX, Math.max(minX, rawX));
                    };

                    if (hoveredPlanItem.kind === 'tree') {
                      const tree = placedTrees.find((t) => t.id === hoveredPlanItem.treeId);
                      if (!tree) return null;

                      const encEntry = encyclopedia?.find(
                        (e) => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim()
                      );
                      const customColor = encEntry?.color || '#059669';
                      const IconComponent = ICON_MAP[encEntry?.icon || ''] || Trees;
                      const spacing = resolveTreeSpacingCm(tree, encyclopedia, config, placedTrees);
                      const radius = (spacing / 2) * zoom;
                      const cx = clampX((Number(tree.positionX) || 0) * zoom);
                      const topEdge = (Number(tree.positionY) || 0) * zoom - radius;
                      const bottomEdge = (Number(tree.positionY) || 0) * zoom + radius;
                      const placeBelow = topEdge - scrollTop < 125;
                      const linkInfo = getTreeCatalogLinkInfo(tree);
                      const isLegacy = linkInfo.status !== 'catalog';
                      const partnerInfo = pollinationPartnerMap.get(tree.id);
                      const compassDir = getCompassDirection(Number(tree.positionX) || 0, Number(tree.positionY) || 0);

                      let formattedDate = '';
                      if (tree.datePlanted) {
                        const d = new Date(tree.datePlanted);
                        formattedDate = Number.isNaN(d.getTime())
                          ? String(tree.datePlanted)
                          : d.toLocaleDateString('fr-FR');
                      }
                      const notesCount = Array.isArray(tree.notes) ? tree.notes.length : 0;

                      return (
                        <div
                          className="absolute z-50 pointer-events-none print:hidden"
                          style={{
                            left: cx,
                            top: placeBelow ? bottomEdge + 12 : topEdge - 10,
                            transform: placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
                          }}
                        >
                          <div className="w-[248px] bg-white/97 backdrop-blur-md rounded-2xl shadow-xl border border-stone-200/95 p-3 text-xs text-stone-700">
                            <div className="flex items-start gap-2.5">
                              <div
                                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 border border-white shadow-xs"
                                style={{
                                  background: `radial-gradient(circle at 30% 30%, ${customColor}, ${customColor}dd)`,
                                }}
                              >
                                {isEmoji(encEntry?.icon || '') ? (
                                  <span className="text-base leading-none">{encEntry?.icon}</span>
                                ) : (
                                  <IconComponent className="w-4 h-4 text-white" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold text-stone-900 truncate">
                                    {tree.species || 'Arbre'}
                                  </span>
                                  {tree.isLocked && (
                                    <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                                  )}
                                  {isLegacy && (
                                    <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                                  )}
                                </div>
                                <div className="text-[11px] font-semibold text-emerald-700 truncate">
                                  {tree.variety || <span className="italic text-stone-400 font-normal">Sans variété</span>}
                                </div>
                              </div>
                            </div>

                            <div className="mt-2 pt-2 border-t border-stone-100 grid grid-cols-2 gap-x-2.5 gap-y-1 text-[11px]">
                              <div>
                                <span className="text-stone-400">Envergure : </span>
                                <span className="font-mono font-semibold text-stone-800">{formatMetersLabel(spacing)}</span>
                              </div>
                              <div>
                                <span className="text-stone-400">Pos : </span>
                                <span className="font-mono font-medium text-stone-700">
                                  {Math.round(tree.positionX)}×{Math.round(tree.positionY)}
                                </span>
                              </div>
                              <div className="col-span-2 flex items-center gap-1.5">
                                <Compass className="w-3 h-3 text-red-600 shrink-0" />
                                <span className="text-stone-400">Orientation : </span>
                                <span className="font-semibold text-stone-800">
                                  {compassDir.label}
                                  {compassDir.bearingDeg !== null ? ` (${compassDir.bearingDeg}°)` : ''}
                                </span>
                              </div>
                              {tree.rootstock && (
                                <div className="col-span-2 truncate">
                                  <span className="text-stone-400">Porte-greffe : </span>
                                  <span className="font-medium text-stone-800">{tree.rootstock}</span>
                                </div>
                              )}
                              {formattedDate && (
                                <div className="col-span-2">
                                  <span className="text-stone-400">Plantation : </span>
                                  <span className="font-medium text-stone-800">{formattedDate}</span>
                                </div>
                              )}
                              {partnerInfo && (
                                <div className="col-span-2 text-[10.5px] font-semibold text-pink-700 bg-pink-50 border border-pink-100 rounded-md px-1.5 py-0.5 mt-0.5">
                                  {partnerInfo.direction === 'incompatible'
                                    ? `Incompatible · ${partnerInfo.qualityLabel}`
                                    : `${partnerInfo.qualityLabel} · ${formatMetersLabel(partnerInfo.distanceCm)}`}
                                </div>
                              )}
                              {(() => {
                                const risk = shadeRiskMap.get(tree.id);
                                if (!risk) return null;
                                const riskCls =
                                  risk.riskLevel === 'critical'
                                    ? 'bg-red-50 border-red-200 text-red-700'
                                    : risk.riskLevel === 'high'
                                      ? 'bg-orange-50 border-orange-200 text-orange-700'
                                      : risk.riskLevel === 'moderate'
                                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                                        : 'bg-emerald-50 border-emerald-200 text-emerald-700';
                                return (
                                  <div className={`col-span-2 text-[10.5px] font-semibold border rounded-md px-1.5 py-1 mt-0.5 space-y-0.5 ${riskCls}`}>
                                    <div>
                                      ☀ {risk.sunExposurePct}% soleil · Ombre : {risk.shadePct}%
                                    </div>
                                    <div>
                                      Déficit soleil : {risk.deficitPct > 0 ? `-${risk.deficitPct}%` : '0%'}{' '}
                                      <span className="font-normal opacity-85">
                                        (cible ≥ {risk.recommendedMinSunPct}% · {risk.riskLabel})
                                      </span>
                                    </div>
                                    {risk.mainSources.length > 0 && (
                                      <div className="text-[9.5px] font-normal opacity-90 leading-tight">
                                        Source principale : {risk.mainSources[0].label} (H {formatMetersLabel(risk.mainSources[0].heightCm)} · -{risk.mainSources[0].contributionPct}%)
                                      </div>
                                    )}
                                    {(() => {
                                      const simImp = simImpactByTreeId.get(tree.id);
                                      if (!simImp) return null;
                                      return (
                                        <div className="text-[9.5px] font-semibold text-violet-900 bg-violet-100/90 rounded px-1 py-0.5 mt-0.5 leading-tight">
                                          Avec simulation : -{simImp.addedShadePct}% ombre → {simImp.afterSunPct}% soleil
                                          {simImp.becomesRisky ? ' ⚠' : ''}
                                        </div>
                                      );
                                    })()}
                                  </div>
                                );
                              })()}
                              {(tree.comments || notesCount > 0) && (
                                <div className="col-span-2 text-[10.5px] text-stone-500 truncate mt-0.5">
                                  {tree.comments ? tree.comments : `${notesCount} note${notesCount > 1 ? 's' : ''}`}
                                </div>
                              )}
                            </div>

                            <div className="mt-2 pt-1.5 border-t border-stone-100 text-[10px] text-stone-400 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                              <span>Clic : fiche · 2× : centrer</span>
                              <span>{tree.isLocked || isPlanLocked ? 'Position figée' : 'Glisser : déplacer'}</span>
                              <span className="w-full text-stone-500">Alt + clic (ou clic droit) : éléments superposés</span>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (hoveredPlanItem.kind === 'structure') {
                      const structure = allStructuresInCurrentTerrain.find(
                        (s) => s.id === hoveredPlanItem.structureId
                      );
                      const pos = structure?.positions?.[hoveredPlanItem.posIndex];
                      if (!structure || !pos) return null;

                      const isLandmark = structure.type === 'landmark';
                      const isShadeTree = structure.type === 'shade_tree';
                      const isExclusionZone = structure.type === 'exclusion_zone';
                      const isCircularShape = isShadeTree || (isExclusionZone && Boolean(structure.isCircular));
                      const visualMeta = getStructureVisualMeta(structure, false);
                      const shadowProfile = resolveStructureShadowProfile(structure);
                      const typeLabel = visualMeta.typeLabel;
                      const rotation = isLandmark || isCircularShape ? 0 : Number(structure.rotation) || 0;
                      const structHeightCm = resolveStructureHeightCm(structure);
                      const visualH = isLandmark
                        ? (structure.height || 40) * zoom
                        : Math.max(10, (isCircularShape ? (structure.width || (isShadeTree ? 600 : 400)) : (structure.height || 200)) * zoom);
                      const cx = clampX((Number(pos.x) || 0) * zoom);
                      const topEdge = (Number(pos.y) || 0) * zoom - visualH / 2;
                      const bottomEdge = (Number(pos.y) || 0) * zoom + visualH / 2;
                      const placeBelow = topEdge - scrollTop < 115;
                      const compassDir = getCompassDirection(Number(pos.x) || 0, Number(pos.y) || 0);
                      const StructIcon =
                        isLandmark && structure.icon && ICON_MAP[structure.icon as keyof typeof ICON_MAP]
                          ? ICON_MAP[structure.icon as keyof typeof ICON_MAP]
                          : isShadeTree
                            ? TreePine
                            : isExclusionZone
                              ? Ban
                              : visualMeta.kind === 'greenhouse'
                                ? Sun
                                : visualMeta.kind === 'water'
                                  ? Droplets
                                  : visualMeta.kind === 'hedge'
                                    ? Shrub
                                    : visualMeta.kind === 'vegetable_garden'
                                      ? Sprout
                                      : visualMeta.kind === 'path' || visualMeta.kind === 'wood'
                                        ? Grid3X3
                                      : visualMeta.kind === 'fence' || visualMeta.kind === 'wall'
                                        ? Ruler
                                        : isLandmark
                                          ? MapPin
                                          : Home;

                      return (
                        <div
                          className="absolute z-50 pointer-events-none print:hidden"
                          style={{
                            left: cx,
                            top: placeBelow ? bottomEdge + 10 : topEdge - 10,
                            transform: placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
                          }}
                        >
                          <div className="w-[232px] bg-white/97 backdrop-blur-md rounded-2xl shadow-xl border border-stone-200/95 p-3 text-xs text-stone-700">
                            <div className="flex items-start gap-2.5">
                              <div
                                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border border-stone-200 shadow-xs"
                                style={{
                                  backgroundColor: isLandmark
                                    ? '#f5f5f4'
                                    : visualMeta.borderColor,
                                }}
                              >
                                <StructIcon
                                  className={`w-4 h-4 ${isLandmark ? 'text-stone-700' : 'text-white'}`}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-stone-900 truncate">
                                  {structure.name || typeLabel}
                                </div>
                                <div className="text-[10.5px] font-medium text-stone-500">
                                  {typeLabel}
                                </div>
                              </div>
                            </div>

                            <div className="mt-2 pt-2 border-t border-stone-100 grid grid-cols-2 gap-x-2.5 gap-y-1 text-[11px]">
                              {!isLandmark && (
                                <div className="col-span-2">
                                  <span className="text-stone-400">
                                    {isCircularShape ? 'Envergure : ' : 'Dimensions : '}
                                  </span>
                                  <span className="font-mono font-semibold text-stone-800">
                                    {isCircularShape
                                      ? `Ø ${formatMetersLabel(structure.width || (isShadeTree ? 600 : 400))}`
                                      : `${formatMetersLabel(structure.width || 0)} × ${formatMetersLabel(structure.height || 0)}`}
                                  </span>
                                </div>
                              )}
                              {structHeightCm > 0 && (
                                <div className="col-span-2">
                                  <span className="text-stone-400">Hauteur verticale : </span>
                                  <span className="font-mono font-semibold text-stone-800">
                                    {formatMetersLabel(structHeightCm)}
                                  </span>
                                </div>
                              )}
                              {structHeightCm > 0 && shadowProfile.isTranslucent && (
                                <div className="col-span-2 text-sky-700 font-medium">
                                  Translucide (~{shadowProfile.lightTransmissionPct}% soleil transmis
                                  {shadowProfile.isTunnelArch ? ' · tunnel demi-cercle' : ''})
                                </div>
                              )}
                              <div>
                                <span className="text-stone-400">Pos : </span>
                                <span className="font-mono font-medium text-stone-700">
                                  {Math.round(pos.x)}×{Math.round(pos.y)}
                                </span>
                              </div>
                              {!isLandmark && !isCircularShape && rotation !== 0 && (
                                <div>
                                  <span className="text-stone-400">Angle : </span>
                                  <span className="font-mono font-medium text-stone-800">{rotation}°</span>
                                </div>
                              )}
                              <div className="col-span-2 flex items-center gap-1.5">
                                <Compass className="w-3 h-3 text-red-600 shrink-0" />
                                <span className="text-stone-400">Orientation : </span>
                                <span className="font-semibold text-stone-800">
                                  {compassDir.label}
                                  {compassDir.bearingDeg !== null ? ` (${compassDir.bearingDeg}°)` : ''}
                                </span>
                              </div>
                              {(() => {
                                const structSun = assessStructureSunExposure({
                                  structure,
                                  pos,
                                  shadowScene,
                                  northAngleDeg: northAngle,
                                });
                                const boxCls =
                                  structSun.deficitVsFruitTargetPct > 20
                                    ? 'bg-orange-50 border-orange-200 text-orange-800'
                                    : structSun.deficitVsFullSunPct > 15
                                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                                      : 'bg-emerald-50 border-emerald-200 text-emerald-800';
                                return (
                                  <div className={`col-span-2 text-[10.5px] border rounded-md px-1.5 py-1 mt-0.5 space-y-0.5 ${boxCls}`}>
                                    <div className="font-semibold">
                                      ☀ {structSun.sunExposurePct}% soleil · Ombre : {structSun.shadePct}%
                                    </div>
                                    <div className="font-semibold">
                                      Déficit soleil :{' '}
                                      {structSun.deficitVsFullSunPct > 0 ? `-${structSun.deficitVsFullSunPct}%` : '0%'}{' '}
                                      <span className="font-normal opacity-85">
                                        (vs cible 75% : {structSun.deficitVsFruitTargetPct > 0 ? `-${structSun.deficitVsFruitTargetPct}%` : '0%'})
                                      </span>
                                    </div>
                                    <div className="text-[9.5px] opacity-85 leading-tight">
                                      Matin {structSun.morningPct}% · Midi {structSun.noonPct}% · Ap.-midi {structSun.afternoonPct}%
                                      {structSun.topSource
                                        ? ` · Source : ${structSun.topSource.label} (-${structSun.topSource.contributionPct}%)`
                                        : ''}
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>

                            <div className="mt-2 pt-1.5 border-t border-stone-100 text-[10px] text-stone-400 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                              <span>Cliquer : modifier</span>
                              <span>{isPlanLocked ? 'Plan figé' : 'Glisser : déplacer'}</span>
                              <span className="w-full text-stone-500">Alt + clic (ou clic droit) : éléments superposés</span>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return null;
                  })()}

                {/* Overlapping Elements Context Picker (Right-click or Alt + clic) */}
                {overlapPickerMenu && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute z-50 w-64 bg-white/98 backdrop-blur-md rounded-xl shadow-2xl border border-stone-200 overflow-hidden text-xs print:hidden"
                    style={{
                      left: Math.max(8, Math.min(canvasW - 264, overlapPickerMenu.xPx)),
                      top: Math.max(8, Math.min(canvasH - 180, overlapPickerMenu.yPx)),
                    }}
                  >
                    <div className="px-3 py-2 bg-stone-50 border-b border-stone-100 flex items-center justify-between gap-2">
                      <span className="font-semibold text-stone-800 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          {overlapPickerMenu.items.length > 1
                            ? `Éléments superposés (${overlapPickerMenu.items.length})`
                            : 'Élément à cet endroit'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setOverlapPickerMenu(null)}
                        className="p-0.5 text-stone-400 hover:text-stone-700 rounded cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-stone-100">
                      {overlapPickerMenu.items.map((item) => (
                        <button
                          key={`ov-${item.kind}-${item.id}`}
                          type="button"
                          onClick={() => {
                            setOverlapPickerMenu(null);
                            if (item.kind === 'tree') {
                              setSurveyTarget(null);
                              setIsAddingTree(false);
                              setIsEditingTree(false);
                              setSelectedTreeId(item.id);
                            } else {
                              setEditingStructureId(item.id);
                            }
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-emerald-50/70 transition-colors flex items-center gap-2.5 cursor-pointer"
                        >
                          <span
                            className="w-3 h-3 rounded-full shrink-0 border border-white shadow-2xs"
                            style={{ backgroundColor: item.color }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-stone-900 truncate flex items-center gap-1.5">
                              <span className="truncate">{item.title}</span>
                              <span className="text-[9px] uppercase tracking-wide px-1 py-0.2 rounded bg-stone-100 text-stone-600 shrink-0">
                                {item.kind === 'tree' ? 'Arbre' : 'Élément'}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-stone-500 truncate">
                              {item.subtitle}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              </div>
              </div>
            </div>
            </div>
              );
            })()}
            {(() => {
              if (showPollinationLayer && !isAddingTree && !draggingTreeId) {
                return (
                  <div className="mt-3 px-3.5 py-2 rounded-xl border border-pink-200 bg-pink-50/60 text-xs text-pink-900 flex flex-wrap items-center justify-between gap-2 print:hidden">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Flower2 className="w-3.5 h-3.5 text-pink-600 shrink-0" />
                      <span>
                        {selectedTreeDetails && selectedTreePollinationAnalysis
                          ? `${selectedTreeDetails.species}${selectedTreeDetails.variety ? ` (${selectedTreeDetails.variety})` : ''} — ${selectedTreePollinationAnalysis.targetProfile.fertilityLabel} · Floraison : ${selectedTreePollinationAnalysis.targetProfile.bloomLabel}`
                          : 'Filtre Pollinisation actif : cliquez sur un arbre pour afficher uniquement ses pollinisateurs.'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowPollinationLayer(false)}
                      className="text-[11px] font-semibold text-pink-700 hover:underline cursor-pointer"
                    >
                      Quitter le filtre
                    </button>
                  </div>
                );
              }

              if (
                ((isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints') ||
                  Boolean(redrawingStructureId)) &&
                mousePos
              ) {
                const curX = Math.round(mousePos.x / zoom);
                const curY = Math.round(mousePos.y / zoom);
                if (structureLineStart) {
                  const dx = curX - structureLineStart.x;
                  const dy = curY - structureLineStart.y;
                  const len = Math.round(Math.hypot(dx, dy));
                  const angleDeg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10;
                  return (
                    <div className="mt-3 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2 print:hidden">
                      <span className="font-semibold font-mono">
                        Tracé diagonal : {formatMetersLabel(len)} · Angle {angleDeg}°
                      </span>
                      <span className="text-emerald-700">
                        {activeSnapTarget
                          ? `Aimanté sur : ${activeSnapTarget.label}`
                          : `Arrivée : ${curX} cm, ${curY} cm`}
                      </span>
                    </div>
                  );
                }
                return (
                  <div className="mt-3 px-3.5 py-2 rounded-xl border border-stone-200 bg-stone-50 text-xs text-stone-700 flex flex-wrap items-center justify-between gap-2 print:hidden">
                    <span className="font-mono font-medium">
                      Départ : {curX} cm, {curY} cm
                    </span>
                    <span className="text-stone-500">
                      {activeSnapTarget
                        ? `Aimanté sur : ${activeSnapTarget.label}`
                        : 'Cliquez le 1er point sur le plan'}
                    </span>
                  </div>
                );
              }

              if (mousePos && !isMeasuring) {
                const cmX = Math.round(mousePos.x / zoom);
                const cmY = Math.round(mousePos.y / zoom);
                const activeMeta = getActivePlacementMetrics();
                const bounds = getTerrainBoundsAtPoint(cmX, cmY);
                const bordG = Math.round(cmX - bounds.minX - activeMeta.radiusX);
                const bordD = Math.round(bounds.maxX - (cmX + activeMeta.radiusX));
                const bordH = Math.round(cmY - bounds.minY - activeMeta.radiusY);
                const bordB = Math.round(bounds.maxY - (cmY + activeMeta.radiusY));
                const prox =
                  activeMeta.kind === 'tree'
                    ? computeProximityAnalysis(
                        cmX,
                        cmY,
                        activeMeta.radiusX,
                        placedTrees,
                        structuresInCurrentTerrain,
                        encyclopedia,
                        activeMeta.excludeId,
                        config
                      )
                    : null;
                const nearestTree = prox?.nearestTrees[0];
                const nearestStructure = prox?.nearestStructure;
                const hasOverlap = Boolean(prox && prox.overlappingTreeIds.size > 0);

                return (
                  <div
                    className={`mt-3 px-3.5 py-2 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-x-4 gap-y-1 print:hidden ${
                      hasOverlap
                        ? 'bg-red-50/90 border-red-200 text-red-900'
                        : 'bg-stone-50 border-stone-200 text-stone-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold text-stone-900 font-mono">
                        Centre : {cmX} cm, {cmY} cm
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-stone-700">
                        <Compass className="w-3 h-3 text-red-600 shrink-0" />
                        <span>{getCompassDirection(cmX, cmY).label}</span>
                      </span>
                      <span className="text-stone-500 font-mono">
                        Bords : G {bordG} · D {bordD} · H {bordH} · B {bordB} cm
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {nearestTree && (
                        <>
                          <span className="font-medium text-stone-800">
                            Entraxe ({nearestTree.name}) :{' '}
                            <strong className="font-mono">{formatMetersLabel(nearestTree.centerDist)}</strong>
                          </span>
                          <span
                            className={`font-semibold font-mono ${
                              nearestTree.isOverlapping ? 'text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {nearestTree.isOverlapping
                              ? `Chevauchement : ${nearestTree.edgeGap} cm`
                              : `Marge couronnes : +${nearestTree.edgeGap} cm`}
                          </span>
                        </>
                      )}
                      {nearestStructure && (!nearestTree || nearestStructure.centerDist < nearestTree.centerDist) && (
                        <span className="text-sky-700 font-medium">
                          Repère {nearestStructure.name} : {formatMetersLabel(nearestStructure.centerDist)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              }

              if (isMeasuring && measureStart && mousePos) {
                const curX = Math.round(mousePos.x / zoom);
                const curY = Math.round(mousePos.y / zoom);
                const dist = Math.round(Math.hypot(curX - measureStart.x, curY - measureStart.y));
                const dx = Math.round(Math.abs(curX - measureStart.x));
                const dy = Math.round(Math.abs(curY - measureStart.y));
                return (
                  <div className="mt-3 px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50/70 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2 print:hidden">
                    <span className="font-semibold font-mono">
                      Mesure en cours : {formatMetersLabel(dist)} (ΔX {dx} cm · ΔY {dy} cm)
                    </span>
                    <span className="text-blue-700">
                      {activeSnapTarget
                        ? `Aimanté sur : ${activeSnapTarget.label}`
                        : `Curseur : ${curX} cm, ${curY} cm`}
                    </span>
                  </div>
                );
              }

              return (
                <p className="text-xs text-stone-400 mt-3 py-1.5 text-center print:hidden">
                  La grille de fond représente des carrés de {gridSize}x{gridSize} cm. Cliquez sur le plan pour placer vos arbres ou éléments.
                </p>
              );
            })()}

            <div className="mt-8 print:block hidden">
              <h3 className="text-lg font-medium text-stone-900 mb-4">Légende</h3>
              <div className="grid grid-cols-2 gap-4">
                {speciesLegend.map((species, idx) => {
                  const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (species || '').toLowerCase().trim());
                  const customColor = encEntry?.color || '#10b981';
                  const IconComponent = ICON_MAP[encEntry?.icon || ''] || Trees;
                  const varietiesForSpecies = Array.from(
                    new Set(
                      treesInCurrentTerrain
                        .filter((t) => (t.species || '').trim() === (species || '').trim() && t.variety)
                        .map((t) => String(t.variety).trim())
                        .filter(Boolean)
                    )
                  );
                  return (
                    <div key={`print-legend-${species}-${idx}`} className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: customColor }}>
                        {isEmoji(encEntry?.icon || '') ? (
                          <span className="text-sm">{encEntry?.icon}</span>
                        ) : (
                          <IconComponent className="w-4 h-4 text-white" />
                        )}
                      </div>
                      <span className="text-stone-700 font-medium">
                        {species}
                        {varietiesForSpecies.length > 0 ? ` (${varietiesForSpecies.join(', ')})` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            className={
              isPlanFullscreen
                ? Boolean(
                    surveyTarget ||
                      (isAddingTree && newTree.positionX !== undefined) ||
                      (isEditingTree && editTreeData) ||
                      selectedTreeDetails ||
                      showPlanElementsDrawer
                  )
                  ? 'w-full lg:w-[380px] shrink-0 max-h-[38vh] lg:max-h-full overflow-y-auto space-y-4 print:hidden'
                  : 'hidden print:hidden'
                : 'space-y-6 print:hidden'
            }
          >
            {surveyTarget && (() => {
              const targetTitle =
                surveyTarget.kind === 'newTree'
                  ? 'Assistant par cotes — Nouvel arbre'
                  : surveyTarget.kind === 'newStructure'
                    ? 'Assistant par cotes — Nouvel élément'
                    : surveyTarget.kind === 'structure'
                      ? 'Recaler l’élément par cotes'
                      : 'Vérifier / Recaler l’arbre par cotes';
              const targetSubtitle =
                surveyTarget.kind === 'selectedTree'
                  ? (() => {
                      const t = trees?.find((x) => x.id === surveyTarget.treeId);
                      return t ? `${t.species}${t.variety ? ` (${t.variety})` : ''}` : undefined;
                    })()
                  : surveyTarget.kind === 'structure'
                    ? structures?.find((s) => s.id === surveyTarget.structureId)?.name
                    : surveyTarget.kind === 'newTree' && newTree.species
                      ? `${newTree.species}${newTree.variety ? ` (${newTree.variety})` : ''}`
                      : undefined;
              const isExisting =
                surveyTarget.kind === 'selectedTree' ||
                surveyTarget.kind === 'editTree' ||
                surveyTarget.kind === 'structure';

              return (
                <div className="space-y-2">
                  <div className="flex justify-end">
                    {renderPanelLayoutToggle()}
                  </div>
                  <OrchardSurveyPanel
                    title={targetTitle}
                    subtitle={targetSubtitle}
                    unit={surveyUnit}
                    onUnitChange={handleSurveyUnitSwitch}
                    borderValues={surveyBorders}
                    onBorderChange={(side, val) => {
                      setSurveyBorders((prev) => ({ ...prev, [side]: val }));
                      const cid = `border-${side}`;
                      if (val.trim()) {
                        setSurveySureIds((prev) => (prev.includes(cid) ? prev : [...prev, cid]));
                      } else {
                        setSurveySureIds((prev) => prev.filter((x) => x !== cid));
                      }
                    }}
                    extraConstraints={surveyExtras}
                    onAddExtra={(item) => {
                      setSurveyExtras((prev) => [...prev, item]);
                      setSurveySureIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
                    }}
                    onUpdateExtra={(id, patch) => {
                      setSurveyExtras((prev) =>
                        prev.map((item) =>
                          item.id === id ? ({ ...item, ...patch } as SurveyExtraInput) : item
                        )
                      );
                      if ('value' in patch) {
                        const v = String(patch.value || '');
                        if (v.trim()) {
                          setSurveySureIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
                        } else {
                          setSurveySureIds((prev) => prev.filter((x) => x !== id));
                        }
                      }
                    }}
                    onRemoveExtra={(id) => {
                      setSurveyExtras((prev) => prev.filter((item) => item.id !== id));
                      setSurveySureIds((prev) => prev.filter((x) => x !== id));
                    }}
                    onResetAll={() => {
                      setSurveyBorders({ left: '', right: '', top: '', bottom: '' });
                      setSurveyExtras([]);
                      setSurveySureIds([]);
                      setSurveyCandidateIdx(0);
                    }}
                    onPrefillCurrent={isExisting ? prefillSurveyFromCurrent : undefined}
                    currentPosition={getSurveyCurrentPosition()}
                    sureIds={surveySureSet}
                    onToggleSure={toggleSurveySureId}
                    recalculatedSurvey={recalculatedTreeSurvey}
                    placedTrees={surveyTreeOptions}
                    structures={surveyStructureOptions}
                    solveResult={surveySolveResult}
                    selectedCandidateIndex={surveyCandidateIdx}
                    onSelectCandidateIndex={setSurveyCandidateIdx}
                    onApply={handleApplySurveyPosition}
                    onCancel={() => {
                      setEditingArrowCote(null);
                      setSurveyTarget(null);
                    }}
                    applyLabel={
                      surveyTarget.kind === 'selectedTree' ||
                      surveyTarget.kind === 'editTree' ||
                      surveyTarget.kind === 'structure'
                        ? 'Appliquer cette position précise'
                        : 'Positionner ici'
                    }
                    isSubjectStructure={
                      surveyTarget.kind === 'structure' || surveyTarget.kind === 'newStructure'
                    }
                  />
                </div>
              );
            })()}

            {!surveyTarget && (
              <>
            {isAddingTree && newTree.positionX !== undefined && (
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-stone-200/60">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <h2 className="text-lg font-medium text-stone-900 flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-emerald-600" />
                    Placer un arbre du catalogue
                  </h2>
                  {renderPanelLayoutToggle()}
                </div>
                <p className="text-xs text-stone-500 mb-4">
                  Sélection strictement liée au Catalogue des Plantes pour éviter tout doublon.
                </p>
                <form
                  onSubmit={handleSaveTree}
                  className={detailsPanelPosition === 'bottom' ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-start' : 'space-y-4'}
                >
                  <div className="space-y-4">
                  {(() => {
                    const posX = Number(newTree.positionX) || 0;
                    const posY = Number(newTree.positionY) || 0;
                    const radius = getTreeRadiusCm(newTree, encyclopedia, config, placedTrees);
                    const bounds = getTerrainBoundsAtPoint(posX, posY);
                    const distG = Math.round(posX - bounds.minX);
                    const distH = Math.round(posY - bounds.minY);
                    const distD = Math.round(bounds.maxX - posX);
                    const distB = Math.round(bounds.maxY - posY);
                    const prox = computeProximityAnalysis(posX, posY, radius, placedTrees, structuresInCurrentTerrain, encyclopedia, undefined, config);
                    const refOptions = [
                      ...placedTrees.map((t: any) => ({
                        key: `tree:${t.id}`,
                        label: `${t.species}${t.variety ? ` (${t.variety})` : ''} — ${Math.round(t.positionX)}cm, ${Math.round(t.positionY)}cm`,
                        x: Number(t.positionX),
                        y: Number(t.positionY),
                        suggestedDist: Math.round(getTreeRadiusCm(t, encyclopedia, config, placedTrees) + radius),
                      })),
                      ...structuresInCurrentTerrain.map((s: any) => ({
                        key: `struct:${s.id}`,
                        label: `[Repère] ${s.name}`,
                        x: Number(s.positions?.[0]?.x || 0),
                        y: Number(s.positions?.[0]?.y || 0),
                        suggestedDist: Math.round(((Number(s.width) || 200) / 2) + radius),
                      })),
                    ];
                    const selectedRef = refOptions.find((r) => r.key === relRefId) || refOptions[0];

                    return (
                      <div className="bg-stone-50 p-3 rounded-xl border border-stone-200/80 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-stone-800 flex items-center gap-1.5">
                            <Ruler className="w-3.5 h-3.5 text-emerald-600" />
                            Placement précis (cm)
                          </span>
                          <button
                            type="button"
                            onClick={() => openSurveyForTarget({ kind: 'newTree' })}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                          >
                            <Compass className="w-3 h-3" />
                            <span>Assistant par cotes</span>
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-stone-600 mb-0.5">
                              Depuis bord gauche (X)
                            </label>
                            <div className="flex items-center gap-1">
                              <NumericInput
                                integer
                                value={distG}
                                onValueChange={(val) => {
                                  if (val !== undefined) {
                                    setNewTree({ ...newTree, positionX: Math.round(bounds.minX + val) });
                                  }
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                              />
                              <span className="text-[10px] text-stone-400">cm</span>
                            </div>
                            <span className="text-[10px] text-stone-500 block mt-0.5">
                              {(distG / 100).toFixed(2).replace('.', ',')} m · Bord D : {distD} cm
                            </span>
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-stone-600 mb-0.5">
                              Depuis bord haut (Y)
                            </label>
                            <div className="flex items-center gap-1">
                              <NumericInput
                                integer
                                value={distH}
                                onValueChange={(val) => {
                                  if (val !== undefined) {
                                    setNewTree({ ...newTree, positionY: Math.round(bounds.minY + val) });
                                  }
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                              />
                              <span className="text-[10px] text-stone-400">cm</span>
                            </div>
                            <span className="text-[10px] text-stone-500 block mt-0.5">
                              {(distH / 100).toFixed(2).replace('.', ',')} m · Bord B : {distB} cm
                            </span>
                          </div>
                        </div>

                        {refOptions.length > 0 && (
                          <div className="pt-1 border-t border-stone-200/70">
                            <button
                              type="button"
                              onClick={() => setShowRelHelper((v) => !v)}
                              className="text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Crosshair className="w-3 h-3" />
                              <span>{showRelHelper ? 'Masquer l’assistant par rapport à un voisin' : 'Placer à une distance exacte d’un arbre / repère'}</span>
                            </button>
                            {showRelHelper && selectedRef && (
                              <div className="mt-2 p-2.5 bg-white rounded-lg border border-stone-200 space-y-2">
                                <select
                                  value={selectedRef.key}
                                  onChange={(e) => {
                                    const next = refOptions.find((r) => r.key === e.target.value);
                                    setRelRefId(e.target.value);
                                    if (next) setRelDistanceCm(next.suggestedDist);
                                  }}
                                  className="w-full px-2 py-1.5 rounded-md border border-stone-200 text-xs bg-stone-50"
                                >
                                  {refOptions.map((r) => (
                                    <option key={r.key} value={r.key}>{r.label}</option>
                                  ))}
                                </select>
                                <div className="grid grid-cols-2 gap-2">
                                  <select
                                    value={relDirection}
                                    onChange={(e) => setRelDirection(e.target.value as any)}
                                    className="px-2 py-1.5 rounded-md border border-stone-200 text-xs bg-stone-50"
                                  >
                                    <option value="right">À droite (+X)</option>
                                    <option value="left">À gauche (-X)</option>
                                    <option value="down">En bas (+Y)</option>
                                    <option value="up">En haut (-Y)</option>
                                  </select>
                                  <div className="flex items-center gap-1">
                                    <NumericInput
                                      integer
                                      min={10}
                                      value={relDistanceCm}
                                      onValueChange={(val) => {
                                        if (val !== undefined) setRelDistanceCm(val);
                                      }}
                                      className="w-full px-2 py-1.5 rounded-md border border-stone-200 text-xs font-mono"
                                      title="Entraxe souhaité en cm"
                                    />
                                    <span className="text-[10px] text-stone-400">cm</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const dx = relDirection === 'right' ? relDistanceCm : relDirection === 'left' ? -relDistanceCm : 0;
                                    const dy = relDirection === 'down' ? relDistanceCm : relDirection === 'up' ? -relDistanceCm : 0;
                                    setNewTree({
                                      ...newTree,
                                      positionX: Math.max(0, Math.round(selectedRef.x + dx)),
                                      positionY: Math.max(0, Math.round(selectedRef.y + dy)),
                                    });
                                  }}
                                  className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
                                >
                                  Appliquer cet entraxe ({formatMetersLabel(relDistanceCm)})
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {prox.nearestTrees[0] && (
                          <div className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${
                            prox.nearestTrees[0].isOverlapping
                              ? 'bg-red-50 border-red-200 text-red-800'
                              : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                          }`}>
                            <div>
                              Plus proche : <strong>{prox.nearestTrees[0].name}</strong> · Entraxe <strong>{formatMetersLabel(prox.nearestTrees[0].centerDist)}</strong>
                            </div>
                            <div className="font-semibold">
                              {prox.nearestTrees[0].isOverlapping
                                ? `⚠ Chevauchement de couronnes : ${prox.nearestTrees[0].edgeGap} cm`
                                : `Marge entre couronnes : +${prox.nearestTrees[0].edgeGap} cm`}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  
                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">Espèce (du catalogue) *</label>
                    <select
                      required
                      value={newTree.species || ''}
                      onChange={e => {
                        const val = e.target.value;
                        const existing = encyclopedia?.find((c: any) => (c.name || '').toLowerCase() === val.toLowerCase());
                        const spCatalog = fruitTreeCatalog.find(s => s.name.toLowerCase() === val.toLowerCase());
                        const allowedVars = getCatalogVarietiesForSpecies(val);
                        const keepVariety = allowedVars.find(v => v.toLowerCase() === (newTree.variety || '').toLowerCase()) || '';
                        const varObjs = getCatalogVarietyObjectsForSpecies(val);
                        const varObj = keepVariety
                          ? varObjs.find((v: any) => (v.value || '').toLowerCase() === keepVariety.toLowerCase())
                          : undefined;
                        const varPlantings = varObj ? getVarietyPlantings(varObj.attributes) : [];
                        const nextRootstock = varPlantings.find((p) => (p.rootstock || '').trim())?.rootstock || varObj?.attributes?.rootstock || '';
                        const nextSpacing = resolveVarietySpacingCm({
                          speciesSpacing: existing?.spacing ?? spCatalog?.spacing,
                          variety: varObj,
                          rootstock: nextRootstock,
                          config,
                        });
                        setNewTree({
                          ...newTree,
                          species: existing?.name || val,
                          variety: keepVariety,
                          varietyId: varObj?.id || undefined,
                          encyclopediaId: existing?.id || spCatalog?.encyclopediaId || undefined,
                          rootstock: nextRootstock,
                          color: existing?.color || '#10b981',
                          icon: existing?.icon || 'Trees',
                          spacing: nextSpacing
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none text-sm bg-white"
                    >
                      <option value="">-- Choisir une espèce du catalogue --</option>
                      {(() => {
                        const optionsMap = new Map<string, string>();
                        fruitTreeCatalog.forEach(sp => {
                          optionsMap.set(sp.name.toLowerCase(), sp.name);
                        });
                        if (newTree.species && !optionsMap.has(newTree.species.toLowerCase())) {
                          optionsMap.set(newTree.species.toLowerCase(), newTree.species);
                        }
                        return Array.from(optionsMap.values())
                          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
                          .map(name => (
                            <option key={name} value={name}>{name}</option>
                          ));
                      })()}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">Variété (du catalogue)</label>
                    {(() => {
                      const applyAddVarietySelection = (nextVarName: string) => {
                        const enc = encyclopedia?.find((c: any) => (c.name || '').toLowerCase() === (newTree.species || '').toLowerCase());
                        const spCatalog = fruitTreeCatalog.find(s => s.name.toLowerCase() === (newTree.species || '').toLowerCase());
                        const varObjs = newTree.species ? getCatalogVarietyObjectsForSpecies(newTree.species) : [];
                        const varObj = nextVarName
                          ? varObjs.find((v: any) => (v.value || '').toLowerCase().trim() === nextVarName.toLowerCase().trim())
                          : undefined;
                        const varPlantings = varObj ? getVarietyPlantings(varObj.attributes) : [];
                        const placedForVar = varObj
                          ? (trees || []).filter((t: any) => !t.isDeleted && t.status !== 'planned' && t.positionX !== undefined && (t.varietyId === varObj.id || ((t.species || '').toLowerCase().trim() === (newTree.species || '').toLowerCase().trim() && (t.variety || '').toLowerCase().trim() === nextVarName.toLowerCase().trim()))).length
                          : 0;
                        const slotIdx = varPlantings.length > 0 ? Math.min(placedForVar, varPlantings.length - 1) : undefined;
                        const slot = slotIdx !== undefined ? varPlantings[slotIdx] : undefined;
                        const resolvedRs = slot?.rootstock || varPlantings.find((p) => (p.rootstock || '').trim())?.rootstock || varObj?.attributes?.rootstock || '';
                        const resolvedDate = slot?.datePlanted || varPlantings.find((p) => p.datePlanted)?.datePlanted || varObj?.attributes?.datePlanted || newTree.datePlanted || '';
                        const resolvedSpacing = resolveVarietySpacingCm({
                          speciesSpacing: enc?.spacing ?? spCatalog?.spacing,
                          variety: varObj,
                          rootstock: resolvedRs,
                          plantingIndex: slotIdx,
                          config,
                        });
                        setNewTree({
                          ...newTree,
                          variety: varObj?.value || nextVarName,
                          varietyId: varObj?.id || undefined,
                          rootstock: resolvedRs,
                          datePlanted: resolvedDate,
                          spacing: resolvedSpacing,
                        });
                      };

                      return (
                        <>
                          <select
                            value={newTree.variety || ''}
                            onChange={e => applyAddVarietySelection(e.target.value)}
                            disabled={!newTree.species}
                            className="w-full px-3 py-2 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none text-sm bg-white disabled:bg-stone-100"
                          >
                            <option value="">Aucune variété spécifique</option>
                            {(() => {
                              const speciesVarieties = newTree.species ? getCatalogVarietiesForSpecies(newTree.species) : [];
                              const list = [...speciesVarieties];
                              if (newTree.variety && !list.some(v => v.toLowerCase() === newTree.variety.toLowerCase())) {
                                list.unshift(newTree.variety);
                              }
                              return list.map(v => (
                                <option key={v} value={v}>{v}</option>
                              ));
                            })()}
                          </select>

                          {/* Variety chips for selected species */}
                          {newTree.species && (() => {
                            const speciesVarieties = getCatalogVarietiesForSpecies(newTree.species);
                            if (speciesVarieties.length === 0) return null;
                            return (
                              <div className="mt-2">
                                <span className="text-[11px] font-medium text-stone-400 block mb-1">Variétés du catalogue :</span>
                                <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto pr-1">
                                  {speciesVarieties.map(v => {
                                    const countOnPlan = treesInCurrentTerrain.filter((t: any) => 
                                      (t.species || '').toLowerCase().trim() === (newTree.species || '').toLowerCase().trim() &&
                                      (t.variety || '').toLowerCase().trim() === (v || '').toLowerCase().trim()
                                    ).length;
                                    const isSelected = (newTree.variety || '').toLowerCase().trim() === (v || '').toLowerCase().trim();
                                    return (
                                      <button
                                        key={v}
                                        type="button"
                                        onClick={() => applyAddVarietySelection(v)}
                                        className={`px-2 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                                          isSelected 
                                            ? 'bg-emerald-600 text-white shadow-xs' 
                                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-200/60'
                                        }`}
                                      >
                                        <span>{v}</span>
                                        {countOnPlan > 0 ? (
                                          <span className={`text-[10px] px-1 rounded-full font-bold flex items-center gap-0.5 ${
                                            isSelected ? 'bg-emerald-800 text-emerald-100' : 'bg-emerald-100 text-emerald-700'
                                          }`}>
                                            <MapPin className="w-2.5 h-2.5" />
                                            {countOnPlan}
                                          </span>
                                        ) : (
                                          <span className="text-[10px] text-stone-400 opacity-70">
                                            0
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                        </>
                      );
                    })()}

                    {setCurrentView && (
                      <button
                        type="button"
                        onClick={() => setCurrentView('encyclopedia')}
                        className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Ajouter une espèce ou variété manquante dans le Catalogue des Plantes</span>
                      </button>
                    )}
                  </div>
                  </div>

                  <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-stone-700 mb-1">Porte-greffe</label>
                      <select
                        value={newTree.rootstock || ''}
                        onChange={e => {
                          const nextRs = e.target.value;
                          const enc = encyclopedia?.find((c: any) => (c.name || '').toLowerCase() === (newTree.species || '').toLowerCase());
                          const spCatalog = fruitTreeCatalog.find(s => s.name.toLowerCase() === (newTree.species || '').toLowerCase());
                          const varObjs = newTree.species ? getCatalogVarietyObjectsForSpecies(newTree.species) : [];
                          const varObj = newTree.variety
                            ? varObjs.find((v: any) => (v.value || '').toLowerCase().trim() === (newTree.variety || '').toLowerCase().trim())
                            : undefined;
                          const nextSpacing = resolveVarietySpacingCm({
                            speciesSpacing: enc?.spacing ?? spCatalog?.spacing,
                            variety: varObj,
                            rootstock: nextRs,
                            config,
                          });
                          setNewTree({ ...newTree, rootstock: nextRs, spacing: nextSpacing });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none text-sm bg-white"
                      >
                        <option value="">— Non défini —</option>
                        {newTree.rootstock && !rootstockOptions.includes(newTree.rootstock) && (
                          <option value={newTree.rootstock}>{newTree.rootstock}</option>
                        )}
                        {rootstockOptions.map(opt => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-stone-700 mb-1">Envergure / Espacement (cm)</label>
                      <NumericInput
                        integer
                        min={40}
                        value={newTree.spacing || 200}
                        onValueChange={(val) => {
                          if (val !== undefined) setNewTree({ ...newTree, spacing: val });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none text-sm bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-sm font-medium text-stone-700">Hauteur adulte estimée (cm)</label>
                        {newTree.heightCm !== undefined && (
                          <button
                            type="button"
                            onClick={() => setNewTree({ ...newTree, heightCm: undefined })}
                            className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            Auto ({getTreeAutoHeightCm(newTree.species, newTree.rootstock, newTree.spacing)} cm)
                          </button>
                        )}
                      </div>
                      <NumericInput
                        integer
                        min={40}
                        allowEmpty
                        value={newTree.heightCm}
                        placeholder={`Auto : ${getTreeAutoHeightCm(newTree.species, newTree.rootstock, newTree.spacing)} cm`}
                        onValueChange={(val) => setNewTree({ ...newTree, heightCm: val })}
                        className="w-full px-3 py-2 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none text-sm bg-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openAdvisorWithCandidate({
                          species: newTree.species,
                          variety: newTree.variety,
                          rootstock: newTree.rootstock,
                          spacingCm: Number(newTree.spacing) || undefined,
                          heightCmStr: newTree.heightCm ? String(newTree.heightCm) : '',
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer transition-colors"
                      title="Lancer l'assistant Où planter ? pour ce sujet"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      <span>Trouver le meilleur emplacement</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">Date de plantation</label>
                    <input
                      type="date"
                      value={newTree.datePlanted || ''}
                      onChange={e => setNewTree({...newTree, datePlanted: e.target.value})}
                      className="w-full px-4 py-2 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">Photo</label>
                    <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-stone-300 border-dashed rounded-xl hover:border-emerald-500 transition-colors">
                      <div className="space-y-1 text-center">
                        {photoPreview ? (
                          <div className="relative">
                            <img src={photoPreview} alt="Preview" className="mx-auto h-32 object-cover rounded-lg" />
                            <button
                              type="button"
                              onClick={() => { setPhotoPreview(null); setNewTree({...newTree, photo: undefined}); }}
                              className="absolute -top-2 -right-2 bg-red-100 text-red-600 rounded-full p-1 hover:bg-red-200"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <ImageIcon className="mx-auto h-12 w-12 text-stone-400" />
                            <div className="flex text-sm text-stone-600">
                              <label htmlFor="photo-upload" className="relative cursor-pointer bg-white rounded-md font-medium text-emerald-600 hover:text-emerald-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-emerald-500">
                                <span>Télécharger un fichier</span>
                                <input id="photo-upload" name="photo-upload" type="file" accept="image/*" className="sr-only" onChange={handlePhotoChange} />
                              </label>
                            </div>
                            <p className="text-xs text-stone-500">PNG, JPG, GIF jusqu'à 5MB</p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-stone-700 mb-1">Commentaires</label>
                    <textarea
                      value={newTree.comments || ''}
                      onChange={e => setNewTree({...newTree, comments: e.target.value})}
                      rows={3}
                      className="w-full px-4 py-2 rounded-xl border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
                    />
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingTree(false);
                        setToolMode('select');
                        setPendingPlacementNotice(null);
                        setNewTree({});
                        setPhotoPreview(null);
                      }}
                      className="flex-1 px-4 py-2 text-stone-600 bg-stone-100 hover:bg-stone-200 rounded-xl font-medium transition-colors"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingTree}
                      className="flex-1 px-4 py-2 text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl font-medium transition-colors"
                    >
                      {isSavingTree ? 'Enregistrement...' : 'Placer sur le plan'}
                    </button>
                  </div>
                  </div>
                </form>
              </div>
            )}

            {selectedTreeDetails && !isAddingTree && (
              <>
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-stone-200/60 overflow-hidden">
                  {isEditingTree ? (
                    <form
                      onSubmit={handleUpdateTree}
                      className={detailsPanelPosition === 'bottom' ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-start' : 'space-y-4'}
                    >
                      <div className={`flex justify-between items-center gap-2 ${detailsPanelPosition === 'bottom' ? 'lg:col-span-2 mb-0 pb-3 border-b border-stone-100' : 'mb-2'}`}>
                        <h3 className="font-medium text-stone-900">Modifier l'arbre</h3>
                        <div className="flex items-center gap-2">
                          {renderPanelLayoutToggle()}
                          <button 
                            type="button"
                            onClick={() => setIsEditingTree(false)}
                            className="text-stone-400 hover:text-stone-600 p-1 rounded-lg hover:bg-stone-100 cursor-pointer"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                      <div className="space-y-4">
                      
                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Espèce (du catalogue)</label>
                        <select
                          required
                          value={editTreeData.species || ''}
                          onChange={e => {
                            const val = e.target.value;
                            const existing = encyclopedia?.find((c: any) => (c.name || '').toLowerCase() === val.toLowerCase());
                            const spCatalog = fruitTreeCatalog.find(s => s.name.toLowerCase() === val.toLowerCase());
                            const allowedVars = getCatalogVarietiesForSpecies(val);
                            const keepVar = allowedVars.find(v => v.toLowerCase() === (editTreeData.variety || '').toLowerCase()) || '';
                            const varObjs = getCatalogVarietyObjectsForSpecies(val);
                            const varObj = keepVar ? varObjs.find((v: any) => (v.value || '').toLowerCase() === keepVar.toLowerCase()) : undefined;
                            const nextSpacing = resolveVarietySpacingCm({
                              speciesSpacing: existing?.spacing ?? spCatalog?.spacing,
                              variety: varObj,
                              rootstock: editTreeData.rootstock,
                              config,
                            });
                            setEditTreeData({
                              ...editTreeData,
                              species: existing?.name || val,
                              variety: keepVar,
                              color: existing?.color || editTreeData.color,
                              icon: existing?.icon || editTreeData.icon,
                              spacing: nextSpacing
                            });
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                        >
                          {(() => {
                            const optionsMap = new Map<string, string>();
                            fruitTreeCatalog.forEach(sp => optionsMap.set(sp.name.toLowerCase(), sp.name));
                            if (editTreeData.species && !optionsMap.has(editTreeData.species.toLowerCase())) {
                              optionsMap.set(editTreeData.species.toLowerCase(), editTreeData.species);
                            }
                            return Array.from(optionsMap.values())
                              .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
                              .map(name => (
                                <option key={name} value={name}>{name}</option>
                              ));
                          })()}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Variété (du catalogue)</label>
                        <select
                          value={editTreeData.variety || ''}
                          onChange={e => {
                            const nextVar = e.target.value;
                            const enc = encyclopedia?.find((c: any) => (c.name || '').toLowerCase() === (editTreeData.species || '').toLowerCase());
                            const spCatalog = fruitTreeCatalog.find(s => s.name.toLowerCase() === (editTreeData.species || '').toLowerCase());
                            const varObjs = getCatalogVarietyObjectsForSpecies(editTreeData.species || '');
                            const varObj = nextVar
                              ? varObjs.find((v: any) => (v.value || '').toLowerCase().trim() === nextVar.toLowerCase().trim())
                              : undefined;
                            const varPlantings = varObj ? getVarietyPlantings(varObj.attributes) : [];
                            const nextRs = editTreeData.rootstock || varPlantings.find((p) => (p.rootstock || '').trim())?.rootstock || varObj?.attributes?.rootstock || '';
                            const nextSpacing = resolveVarietySpacingCm({
                              speciesSpacing: enc?.spacing ?? spCatalog?.spacing,
                              variety: varObj,
                              rootstock: nextRs,
                              config,
                            });
                            setEditTreeData({
                              ...editTreeData,
                              variety: varObj?.value || nextVar,
                              varietyId: varObj?.id || '',
                              rootstock: nextRs,
                              spacing: nextSpacing
                            });
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                        >
                          <option value="">Aucune variété spécifique</option>
                          {(() => {
                            const catalogVars = getCatalogVarietiesForSpecies(editTreeData.species || '');
                            const list = [...catalogVars];
                            const hasCurrentInCatalog = editTreeData.variety && list.some(v => v.toLowerCase() === editTreeData.variety.toLowerCase());
                            if (editTreeData.variety && !hasCurrentInCatalog) {
                              list.unshift(editTreeData.variety);
                            }
                            return list.map(v => {
                              const isLegacy = editTreeData.variety === v && !catalogVars.some(cv => cv.toLowerCase() === v.toLowerCase());
                              return (
                                <option key={v} value={v}>
                                  {isLegacy ? `${v} (actuelle — hors catalogue)` : v}
                                </option>
                              );
                            });
                          })()}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Porte-greffe</label>
                        <select
                          value={editTreeData.rootstock || ''}
                          onChange={e => {
                            const nextRs = e.target.value;
                            const enc = encyclopedia?.find((c: any) => (c.name || '').toLowerCase() === (editTreeData.species || '').toLowerCase());
                            const spCatalog = fruitTreeCatalog.find(s => s.name.toLowerCase() === (editTreeData.species || '').toLowerCase());
                            const varObjs = getCatalogVarietyObjectsForSpecies(editTreeData.species || '');
                            const varObj = editTreeData.variety
                              ? varObjs.find((v: any) => (v.value || '').toLowerCase().trim() === (editTreeData.variety || '').toLowerCase().trim())
                              : undefined;
                            const nextSpacing = resolveVarietySpacingCm({
                              speciesSpacing: enc?.spacing ?? spCatalog?.spacing,
                              variety: varObj,
                              rootstock: nextRs,
                              config,
                            });
                            setEditTreeData({
                              ...editTreeData,
                              rootstock: nextRs,
                              spacing: nextSpacing
                            });
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                        >
                          <option value="">— Non défini —</option>
                          {editTreeData.rootstock && !rootstockOptions.includes(editTreeData.rootstock) && (
                            <option value={editTreeData.rootstock}>{editTreeData.rootstock}</option>
                          )}
                          {rootstockOptions.map(opt => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-stone-600 mb-1">Date de plantation</label>
                          <input
                            type="date"
                            value={editTreeData.datePlanted || ''}
                            onChange={e => setEditTreeData({...editTreeData, datePlanted: e.target.value})}
                            className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-stone-600 mb-1">Envergure (cm)</label>
                          <NumericInput
                            integer
                            min={40}
                            value={editTreeData.spacing || 200}
                            onValueChange={(val) => {
                              if (val !== undefined) setEditTreeData({ ...editTreeData, spacing: val });
                            }}
                            className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                          <p className="mt-1 text-[10px] text-stone-500">
                            Modifier ici met à jour la référence du Catalogue.
                          </p>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-medium text-stone-600">Hauteur adulte (cm)</label>
                          {editTreeData.heightCm !== undefined && (
                            <button
                              type="button"
                              onClick={() => setEditTreeData({ ...editTreeData, heightCm: undefined })}
                              className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                            >
                              Réinitialiser Auto ({getTreeAutoHeightCm(editTreeData.species, editTreeData.rootstock, editTreeData.spacing)} cm)
                            </button>
                          )}
                        </div>
                        <NumericInput
                          integer
                          min={40}
                          allowEmpty
                          value={editTreeData.heightCm}
                          placeholder={`Auto : ${getTreeAutoHeightCm(editTreeData.species, editTreeData.rootstock, editTreeData.spacing)} cm`}
                          onValueChange={(val) => setEditTreeData({ ...editTreeData, heightCm: val })}
                          className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      </div>

                      <div className="space-y-4">
                      {editTreeData.positionX !== undefined && (() => {
                        const posX = Number(editTreeData.positionX) || 0;
                        const posY = Number(editTreeData.positionY) || 0;
                        const bounds = getTerrainBoundsAtPoint(posX, posY);
                        const distG = Math.round(posX - bounds.minX);
                        const distH = Math.round(posY - bounds.minY);
                        const radius = (parsePositiveSpacingCm(editTreeData.spacing) ?? resolveTreeSpacingCm(editTreeData, encyclopedia, config, placedTrees)) / 2;
                        const prox = computeProximityAnalysis(posX, posY, radius, placedTrees, structuresInCurrentTerrain, encyclopedia, editingTreeId || selectedTreeId || undefined, config);

                        return (
                          <div className="bg-stone-50 p-3 rounded-xl border border-stone-200 space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="text-xs font-semibold text-stone-700 flex items-center gap-1.5">
                                <Ruler className="w-3.5 h-3.5 text-emerald-600" />
                                Coordonnées exactes (cm)
                              </span>
                              {editTreeData.isLocked ? (
                                <span className="text-[10px] text-amber-700 font-medium">Arbre figé</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openSurveyForTarget({ kind: 'editTree' })}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                                >
                                  <Compass className="w-3 h-3" />
                                  <span>Recaler par cotes</span>
                                </button>
                              )}
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] text-stone-500 mb-0.5">Bord gauche / X (cm)</label>
                                <NumericInput
                                  integer
                                  disabled={Boolean(editTreeData.isLocked)}
                                  value={distG}
                                  onValueChange={(val) => {
                                    if (val !== undefined) {
                                      setEditTreeData({ ...editTreeData, positionX: Math.round(bounds.minX + val) });
                                    }
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono disabled:bg-stone-100"
                                />
                                <span className="text-[10px] text-stone-400">{(distG / 100).toFixed(2).replace('.', ',')} m</span>
                              </div>
                              <div>
                                <label className="block text-[11px] text-stone-500 mb-0.5">Bord haut / Y (cm)</label>
                                <NumericInput
                                  integer
                                  disabled={Boolean(editTreeData.isLocked)}
                                  value={distH}
                                  onValueChange={(val) => {
                                    if (val !== undefined) {
                                      setEditTreeData({ ...editTreeData, positionY: Math.round(bounds.minY + val) });
                                    }
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono disabled:bg-stone-100"
                                />
                                <span className="text-[10px] text-stone-400">{(distH / 100).toFixed(2).replace('.', ',')} m</span>
                              </div>
                            </div>
                            {prox.nearestTrees[0] && (
                              <div className={`text-[11px] px-2 py-1 rounded border ${
                                prox.nearestTrees[0].isOverlapping
                                  ? 'bg-red-50 border-red-200 text-red-800'
                                  : 'bg-white border-stone-200 text-stone-700'
                              }`}>
                                Plus proche : <strong>{prox.nearestTrees[0].name}</strong> · Entraxe {formatMetersLabel(prox.nearestTrees[0].centerDist)} ({prox.nearestTrees[0].isOverlapping ? `chevauchement ${prox.nearestTrees[0].edgeGap} cm` : `+${prox.nearestTrees[0].edgeGap} cm`})
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Commentaires</label>
                        <textarea
                          value={editTreeData.comments || ''}
                          onChange={e => setEditTreeData({...editTreeData, comments: e.target.value})}
                          rows={3}
                          className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Photo</label>
                        <div className="mt-1 flex justify-center px-4 py-4 border-2 border-stone-200 border-dashed rounded-xl hover:border-emerald-500 transition-colors">
                          <div className="space-y-1 text-center">
                            {editTreeData.photo ? (
                              <div className="relative">
                                <img src={editTreeData.photo} alt="Preview" className="mx-auto h-24 object-cover rounded-lg" />
                                <button
                                  type="button"
                                  onClick={() => setEditTreeData({...editTreeData, photo: undefined})}
                                  className="absolute -top-2 -right-2 bg-red-100 text-red-600 rounded-full p-1 hover:bg-red-200"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center">
                                <ImageIcon className="mx-auto h-8 w-8 text-stone-400 mb-1" />
                                <label className="relative cursor-pointer bg-white rounded-md font-medium text-emerald-600 hover:text-emerald-500 text-xs">
                                  <span>Télécharger une photo</span>
                                  <input 
                                    type="file" 
                                    accept="image/*" 
                                    className="sr-only" 
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      if (file) {
                                        try {
                                          const compressedBase64 = await compressImage(file, 800, 800, 0.7);
                                          setEditTreeData({ ...editTreeData, photo: compressedBase64 });
                                        } catch (error) {
                                          console.error("Failed to compress image:", error);
                                        }
                                      }
                                    }} 
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-3 bg-stone-50 rounded-xl border border-stone-200">
                        <div className="flex items-center gap-2">
                          {editTreeData.isLocked ? <Lock className="w-4 h-4 text-amber-600" /> : <Unlock className="w-4 h-4 text-stone-400" />}
                          <span className="text-sm font-medium text-stone-700">Figer l'arbre</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditTreeData({...editTreeData, isLocked: !editTreeData.isLocked})}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${editTreeData.isLocked ? 'bg-amber-500' : 'bg-stone-200'}`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${editTreeData.isLocked ? 'translate-x-6' : 'translate-x-1'}`}
                          />
                        </button>
                      </div>

                      <div className="flex gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingTree(false);
                            setShowSpeciesCustomization(false);
                          }}
                          className="flex-1 px-4 py-2 text-stone-600 bg-stone-100 hover:bg-stone-200 rounded-xl font-medium transition-colors"
                        >
                          Annuler
                        </button>
                        <button
                          type="submit"
                          className="flex-1 px-4 py-2 text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl font-medium transition-colors"
                        >
                          Enregistrer
                        </button>
                      </div>
                      </div>
                    </form>
                  ) : showPollinationLayer ? (
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2 pb-3 border-b border-pink-100">
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-pink-700 mb-1">
                            <Flower2 className="w-3.5 h-3.5 text-pink-600" />
                            <span>Fiche Pollinisation</span>
                          </div>
                          <h2 className="text-xl font-medium text-stone-900 break-words">
                            {selectedTreeDetails.species}
                          </h2>
                          {selectedTreeDetails.variety ? (
                            <p className="text-stone-600 font-medium text-sm break-words">
                              {selectedTreeDetails.variety}
                            </p>
                          ) : (
                            <p className="text-amber-700 italic text-xs">
                              Variété non renseignée (compatibilité estimée par espèce)
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {renderPanelLayoutToggle()}
                          <button
                            type="button"
                            onClick={() => setSelectedTreeId(null)}
                            className="p-1 rounded-lg text-stone-400 hover:text-stone-600 hover:bg-stone-100 transition-colors shrink-0 cursor-pointer"
                            title="Fermer la sélection"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {selectedTreePollinationAnalysis ? (() => {
                        const {
                          targetProfile,
                          pollinatedBy,
                          pollinates,
                          sameFamilyIncompatibles,
                        } = selectedTreePollinationAnalysis;
                        const isMissingPollinator =
                          targetProfile.needsCrossPollinator &&
                          pollinatedBy.filter((p) => p.distanceQuality !== 'too_far').length === 0;

                        return (
                          <div className={detailsPanelPosition === 'bottom' ? 'grid grid-cols-1 lg:grid-cols-3 gap-4 items-start text-xs' : 'space-y-3 text-xs'}>
                            <div className="space-y-3">
                            <div className="bg-pink-50/70 rounded-xl p-3 border border-pink-200/80 space-y-2">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                    targetProfile.fertility === 'triploid_sterile_pollen'
                                      ? 'bg-amber-100 text-amber-900'
                                      : targetProfile.fertility === 'self_sterile' ||
                                          targetProfile.fertility === 'female_needs_male'
                                        ? 'bg-purple-100 text-purple-900'
                                        : 'bg-emerald-100 text-emerald-900'
                                  }`}
                                >
                                  {targetProfile.fertilityLabel}
                                </span>
                                <span className="text-[11px] text-stone-700">
                                  Floraison : <strong>{targetProfile.bloomLabel}</strong>
                                </span>
                              </div>
                              <div className="text-[11px] text-stone-600">
                                Groupe botanique : <strong className="text-stone-800">{targetProfile.botanicalGroupLabel}</strong>
                              </div>
                              {targetProfile.notes && (
                                <p className="text-[11px] text-stone-700 leading-snug pt-0.5">
                                  {targetProfile.notes}
                                </p>
                              )}
                            </div>

                            {isMissingPollinator && (
                              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-1">
                                <div className="font-semibold flex items-center gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span>Aucun pollinisateur compatible à bonne distance sur ce terrain</span>
                                </div>
                                {targetProfile.goodPollinatorSuggestions.length > 0 && (
                                  <div className="text-amber-800">
                                    Conseillés : {targetProfile.goodPollinatorSuggestions.join(', ')}
                                  </div>
                                )}
                              </div>
                            )}
                            </div>

                            <div className="space-y-1.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-purple-900">
                                Qui le pollinise ({pollinatedBy.length})
                              </div>
                              {pollinatedBy.length === 0 ? (
                                <p className="text-[11px] text-stone-500 italic">
                                  {targetProfile.fertility === 'self_fertile'
                                    ? 'Autofertile (fructifie seul, aucun compagnon indispensable).'
                                    : targetProfile.fertility === 'male_pollinator'
                                      ? 'Pied mâle pollinisateur.'
                                      : 'Aucun partenaire compatible trouvé sur ce terrain.'}
                                </p>
                              ) : (
                                <div className="space-y-1.5">
                                  {pollinatedBy.map((lnk) => (
                                    <button
                                      key={`poll-only-pby-${lnk.otherTreeId}`}
                                      type="button"
                                      onMouseEnter={() => setHoveredPollinationId(lnk.otherTreeId)}
                                      onMouseLeave={() => setHoveredPollinationId(null)}
                                      onClick={() => handleLocateTreeOnPlan(lnk.otherTree)}
                                      className="w-full text-left px-2.5 py-2 rounded-lg bg-white hover:bg-pink-50 border border-stone-200/80 transition-colors cursor-pointer space-y-1"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <span className="min-w-0 flex-1 font-semibold text-stone-900 break-words leading-snug">
                                          <span className="mr-1 font-bold text-purple-700">
                                            {lnk.direction === 'mutual' ? '↔' : '→'}
                                          </span>
                                          {lnk.otherTree.variety || lnk.otherTree.species}
                                          {lnk.otherTree.variety &&
                                            lnk.otherTree.species &&
                                            lnk.otherTree.species !== selectedTreeDetails?.species && (
                                              <span className="font-normal text-stone-500 ml-1">
                                                ({lnk.otherTree.species})
                                              </span>
                                            )}
                                        </span>
                                        <span
                                          className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                            lnk.distanceQuality === 'optimal'
                                              ? 'bg-emerald-100 text-emerald-800'
                                              : lnk.distanceQuality === 'good'
                                                ? 'bg-teal-100 text-teal-800'
                                                : lnk.distanceQuality === 'weak'
                                                  ? 'bg-amber-100 text-amber-800'
                                                  : 'bg-slate-100 text-slate-600'
                                          }`}
                                        >
                                          {lnk.distanceQualityLabel}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-2 text-[11px] text-stone-600">
                                        <span className="font-mono">{formatMetersLabel(lnk.distanceCm)}</span>
                                        {lnk.timingOverlap !== 'incompatible' && (
                                          <span className="text-[10px] text-stone-500">
                                            {lnk.timingOverlap === 'exact'
                                              ? 'Floraison simultanée'
                                              : 'Floraison proche'}
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="space-y-3">
                            <div className="space-y-1.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-900">
                                Qui il pollinise ({pollinates.length})
                              </div>
                              {!targetProfile.canGivePollen ? (
                                <p className="text-[11px] text-amber-800 italic">
                                  {targetProfile.fertility === 'triploid_sterile_pollen'
                                    ? 'Pollen stérile (triploïde) : ne peut pas polliniser les autres variétés.'
                                    : 'Pied femelle : ne fournit pas de pollen aux autres arbres.'}
                                </p>
                              ) : pollinates.length === 0 ? (
                                <p className="text-[11px] text-stone-500 italic">
                                  Aucun autre arbre compatible sur ce terrain.
                                </p>
                              ) : (
                                <div className="space-y-1.5">
                                  {pollinates.map((lnk) => (
                                    <button
                                      key={`poll-only-pout-${lnk.otherTreeId}`}
                                      type="button"
                                      onMouseEnter={() => setHoveredPollinationId(lnk.otherTreeId)}
                                      onMouseLeave={() => setHoveredPollinationId(null)}
                                      onClick={() => handleLocateTreeOnPlan(lnk.otherTree)}
                                      className="w-full text-left px-2.5 py-2 rounded-lg bg-white hover:bg-sky-50 border border-stone-200/80 transition-colors cursor-pointer space-y-1"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <span className="min-w-0 flex-1 font-semibold text-stone-900 break-words leading-snug">
                                          <span className="mr-1 font-bold text-sky-700">
                                            {lnk.direction === 'mutual' ? '↔' : '→'}
                                          </span>
                                          {lnk.otherTree.variety || lnk.otherTree.species}
                                          {lnk.otherTree.variety &&
                                            lnk.otherTree.species &&
                                            lnk.otherTree.species !== selectedTreeDetails?.species && (
                                              <span className="font-normal text-stone-500 ml-1">
                                                ({lnk.otherTree.species})
                                              </span>
                                            )}
                                        </span>
                                        <span
                                          className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                            lnk.distanceQuality === 'optimal'
                                              ? 'bg-emerald-100 text-emerald-800'
                                              : lnk.distanceQuality === 'good'
                                                ? 'bg-teal-100 text-teal-800'
                                                : lnk.distanceQuality === 'weak'
                                                  ? 'bg-amber-100 text-amber-800'
                                                  : 'bg-slate-100 text-slate-600'
                                          }`}
                                        >
                                          {lnk.distanceQualityLabel}
                                        </span>
                                      </div>
                                      <div className="flex items-center justify-between gap-2 text-[11px] text-stone-600">
                                        <span className="font-mono">{formatMetersLabel(lnk.distanceCm)}</span>
                                        {lnk.timingOverlap !== 'incompatible' && (
                                          <span className="text-[10px] text-stone-500">
                                            {lnk.timingOverlap === 'exact'
                                              ? 'Floraison simultanée'
                                              : 'Floraison proche'}
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            {sameFamilyIncompatibles.length > 0 && (
                              <div className="pt-2 border-t border-pink-100 space-y-1.5">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                                  Même famille non compatibles ({sameFamilyIncompatibles.length})
                                </div>
                                {sameFamilyIncompatibles.map((lnk) => (
                                  <button
                                    key={`poll-only-pincomp-${lnk.otherTreeId}`}
                                    type="button"
                                    onMouseEnter={() => setHoveredPollinationId(lnk.otherTreeId)}
                                    onMouseLeave={() => setHoveredPollinationId(null)}
                                    onClick={() => handleLocateTreeOnPlan(lnk.otherTree)}
                                    className="w-full text-left px-2.5 py-1.5 rounded-lg bg-rose-50/50 hover:bg-rose-50 border border-rose-200/70 transition-colors cursor-pointer space-y-0.5"
                                  >
                                    <div className="flex items-start justify-between gap-2 text-[11px]">
                                      <span className="min-w-0 flex-1 font-semibold text-stone-800 break-words leading-snug">
                                        {lnk.otherTree.variety || lnk.otherTree.species}
                                      </span>
                                      <span className="font-mono text-stone-600 shrink-0">
                                        {formatMetersLabel(lnk.distanceCm)}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-rose-700 font-medium leading-snug break-words">
                                      {lnk.reason}
                                    </div>
                                  </button>
                                ))}
                              </div>
                            )}
                            </div>
                          </div>
                        );
                      })() : (
                        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-600">
                          Positionnez cet arbre sur le plan pour analyser ses distances et partenaires de pollinisation.
                        </div>
                      )}

                      <div className={`pt-2 border-t border-stone-100 ${detailsPanelPosition === 'bottom' ? 'flex flex-wrap gap-2' : 'space-y-2'}`}>
                        <button
                          type="button"
                          onClick={() => openPollinationPrint(selectedTreeDetails.id)}
                          className={`${detailsPanelPosition === 'bottom' ? 'px-4' : 'w-full px-3'} py-2 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5`}
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Imprimer pollinisation (variété ou verger)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPollinationLayer(false)}
                          className={`${detailsPanelPosition === 'bottom' ? 'px-4' : 'w-full px-3'} py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-medium transition-colors cursor-pointer`}
                        >
                          Quitter le filtre Pollinisation (fiche complète &amp; cotes)
                        </button>
                      </div>
                    </div>
                  ) : (() => {
                    const resolvedCatalogSpacing = resolveTreeSpacingCm(selectedTreeDetails, encyclopedia, config, placedTrees);
                    const isEditingInline = inlineSpacingEdit?.treeId === selectedTreeDetails.id;
                    const notesCount = selectedTreeDetails.notes?.length || 0;

                    const infosBlock = (
                      <div className="space-y-3">
                        {/* Catalog vs Legacy Status Banner + Validated Re-attachment */}
                        {selectedTreeLinkInfo && (
                          <div className={`rounded-xl border p-3 text-xs space-y-2.5 ${
                            selectedTreeLinkInfo.status === 'catalog'
                              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                              : 'bg-amber-50/90 border-amber-300 text-amber-950'
                          }`}>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2 min-w-0">
                                {selectedTreeLinkInfo.status === 'catalog' ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                ) : (
                                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-bold flex items-center gap-1.5 flex-wrap">
                                    <span>
                                      {selectedTreeLinkInfo.status === 'catalog'
                                        ? 'Lié au Catalogue des Plantes'
                                        : selectedTreeLinkInfo.status === 'category_disabled'
                                          ? 'Catégorie exclue du plan'
                                          : 'Ancienne fiche (hors catalogue)'}
                                    </span>
                                  </div>
                                  <p className={`text-[11px] mt-0.5 leading-snug ${
                                    selectedTreeLinkInfo.status === 'catalog' ? 'text-emerald-800' : 'text-amber-800'
                                  }`}>
                                    {selectedTreeLinkInfo.reason}
                                  </p>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              {selectedTreeLinkInfo.matchedEnc && setCurrentView && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPlantInCatalog(
                                      selectedTreeLinkInfo.matchedEnc.name,
                                      selectedTreeLinkInfo.matchedEnc.id,
                                      'varieties'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 font-medium transition-colors cursor-pointer"
                                >
                                  <BookOpen className="w-3 h-3 text-emerald-600" />
                                  <span>Voir la fiche Catalogue</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setShowReattachPanel(prev => !prev)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                                  selectedTreeLinkInfo.status === 'catalog'
                                    ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
                                    : 'bg-amber-600 hover:bg-amber-700 text-white shadow-2xs'
                                }`}
                              >
                                <Link2 className="w-3 h-3" />
                                <span>
                                  {showReattachPanel
                                    ? 'Masquer le rattachement'
                                    : selectedTreeLinkInfo.status === 'catalog'
                                      ? 'Changer de variété Catalogue'
                                      : 'Rattacher au Catalogue'}
                                </span>
                              </button>
                              {unlinkedTreesInTerrain.length > 0 && (
                                <button
                                  type="button"
                                  onClick={selectNextUnlinkedTree}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold transition-colors cursor-pointer"
                                  title="Passer à l'arbre suivant à rattacher sur ce terrain"
                                >
                                  <span>Suivant ({unlinkedTreesInTerrain.length})</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            {reattachFeedback && (
                              <div className="p-2 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 font-semibold flex items-center gap-1.5">
                                <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                <span>{reattachFeedback}</span>
                              </div>
                            )}

                            {showReattachPanel && (
                              <div className="pt-2.5 border-t border-stone-200/80 space-y-2.5 bg-white/90 rounded-xl p-2.5">
                                <div className="font-semibold text-stone-800 text-[11px] uppercase tracking-wider">
                                  Attribution & Validation Catalogue
                                </div>

                                <div>
                                  <label className="block text-[11px] font-medium text-stone-600 mb-1">
                                    1. Espèce du Catalogue
                                  </label>
                                  <select
                                    value={reattachSpecies}
                                    onChange={(e) => {
                                      const nextSp = e.target.value;
                                      setReattachSpecies(nextSp);
                                      const nextVars = getCatalogVarietyObjectsForSpecies(nextSp);
                                      const exactVar = selectedTreeDetails.variety
                                        ? nextVars.find(
                                            (v: any) =>
                                              (v.value || '').toLowerCase().trim() ===
                                              selectedTreeDetails.variety.toLowerCase().trim()
                                          )
                                        : undefined;
                                      setReattachVariety(exactVar?.value || '');
                                    }}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs bg-white text-stone-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                                  >
                                    <option value="">-- Sélectionner une espèce du Catalogue --</option>
                                    {catalogOrchardSpecies.map((sp) => (
                                      <option key={sp.id} value={sp.name}>
                                        {sp.name} ({sp.category})
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                {reattachSpecies && (() => {
                                  const catalogVars = getCatalogVarietyObjectsForSpecies(reattachSpecies);
                                  const targetSp = catalogOrchardSpecies.find(
                                    (s) => s.name.toLowerCase() === reattachSpecies.toLowerCase()
                                  );
                                  const bestFuzzyVar =
                                    selectedTreeDetails.variety && !reattachVariety
                                      ? catalogVars
                                          .map((v: any) => ({
                                            item: v,
                                            score: computeVarietySimilarity(
                                              selectedTreeDetails.variety,
                                              v.value || ''
                                            ),
                                          }))
                                          .sort((a, b) => b.score - a.score)
                                          .find((r) => r.score >= 60)
                                      : undefined;

                                  const selectedVarObj = reattachVariety
                                    ? catalogVars.find(
                                        (v: any) =>
                                          (v.value || '').toLowerCase() === reattachVariety.toLowerCase()
                                      )
                                    : undefined;

                                  const canValidate =
                                    Boolean(targetSp) &&
                                    (catalogVars.length === 0 || Boolean(selectedVarObj));

                                  const alreadyPlacedForVar = selectedVarObj
                                    ? treesInCurrentTerrain.filter(
                                        (t: any) =>
                                          t.id !== selectedTreeDetails.id &&
                                          (t.species || '').toLowerCase().trim() ===
                                            reattachSpecies.toLowerCase().trim() &&
                                          (t.variety || '').toLowerCase().trim() ===
                                            (selectedVarObj.value || '').toLowerCase().trim()
                                      ).length
                                    : 0;
                                  const declaredQty = selectedVarObj
                                    ? Math.max(1, Number(selectedVarObj.attributes?.quantity ?? 1) || 1)
                                    : 1;
                                  const varPlantings = selectedVarObj
                                    ? getVarietyPlantings(selectedVarObj.attributes)
                                    : [];
                                  const firstRootstock = varPlantings.find((p) => p.rootstock)?.rootstock;
                                  const firstDate = varPlantings.find((p) => p.datePlanted)?.datePlanted;

                                  return (
                                    <>
                                      <div>
                                        <label className="block text-[11px] font-medium text-stone-600 mb-1">
                                          2. Variété du Catalogue ({catalogVars.length} disponible{catalogVars.length > 1 ? 's' : ''})
                                        </label>
                                        {catalogVars.length > 0 ? (
                                          <select
                                            value={reattachVariety}
                                            onChange={(e) => setReattachVariety(e.target.value)}
                                            className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs bg-white text-stone-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                                          >
                                            <option value="">-- Choisir la variété exacte --</option>
                                            {catalogVars.map((v: any) => (
                                              <option key={v.id} value={v.value}>
                                                {v.value}
                                              </option>
                                            ))}
                                          </select>
                                        ) : (
                                          <div className="p-2 rounded-lg bg-stone-50 border border-stone-200 text-[11px] text-stone-600">
                                            Aucune variété enregistrée pour « {reattachSpecies} » dans le Catalogue.
                                          </div>
                                        )}

                                        {bestFuzzyVar && (
                                          <button
                                            type="button"
                                            onClick={() => setReattachVariety(bestFuzzyVar.item.value)}
                                            className="mt-1.5 w-full text-left px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] flex items-center justify-between gap-2 cursor-pointer"
                                          >
                                            <span>
                                              Suggestion proche : <strong>{bestFuzzyVar.item.value}</strong> ({bestFuzzyVar.score}%)
                                            </span>
                                            <span className="font-bold underline shrink-0">Sélectionner</span>
                                          </button>
                                        )}

                                        {setCurrentView && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openPlantInCatalog(
                                                reattachSpecies,
                                                targetSp?.encyclopediaId,
                                                'varieties'
                                              )
                                            }
                                            className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                                          >
                                            <Plus className="w-3 h-3" />
                                            <span>Variété manquante ? Ajouter dans le Catalogue des Plantes</span>
                                          </button>
                                        )}
                                      </div>

                                      {canValidate && (
                                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 space-y-2">
                                          <div className="text-[11px] font-bold text-emerald-900">
                                            Vérification avant validation :
                                          </div>
                                          <div className="grid grid-cols-1 gap-1 text-[11px] bg-white rounded-md p-2 border border-emerald-100">
                                            <div className="text-stone-500">
                                              <span className="font-semibold text-stone-700">Actuel sur plan :</span>{' '}
                                              {selectedTreeDetails.species} —{' '}
                                              {selectedTreeDetails.variety || <em className="text-stone-400">(aucune)</em>}
                                            </div>
                                            <div className="text-emerald-800 font-semibold">
                                              <span>Cible Catalogue :</span>{' '}
                                              {targetSp?.name} — {selectedVarObj ? selectedVarObj.value : '(fiche espèce)'}
                                            </div>
                                          </div>

                                          {selectedVarObj && (
                                            <div className="text-[11px] text-stone-700 space-y-0.5">
                                              <div>
                                                • Quantité catalogue : <strong>{declaredQty}</strong> • Déjà sur le plan (autres) :{' '}
                                                <strong>{alreadyPlacedForVar}</strong> → après validation :{' '}
                                                <strong className={alreadyPlacedForVar + 1 > declaredQty ? 'text-amber-700' : 'text-emerald-700'}>
                                                  {alreadyPlacedForVar + 1} / {declaredQty}
                                                </strong>
                                              </div>
                                              {firstRootstock && (
                                                <div>
                                                  • Porte-greffe catalogue : <strong>{firstRootstock}</strong>
                                                </div>
                                              )}
                                              {firstDate && (
                                                <div>
                                                  • Date catalogue : <strong>{formatDateShortFR(firstDate) || firstDate}</strong>
                                                </div>
                                              )}
                                            </div>
                                          )}

                                          <button
                                            type="button"
                                            onClick={handleValidateReattach}
                                            className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                                          >
                                            <CheckCircle2 className="w-4 h-4" />
                                            <span>Valider ce rattachement au Catalogue</span>
                                          </button>
                                        </div>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                            )}
                          </div>
                        )}

                        {selectedTreeDetails.photo && (
                          <img src={selectedTreeDetails.photo} alt={selectedTreeDetails.species} className="w-full h-44 object-cover rounded-xl" />
                        )}

                        <div className="space-y-2 text-sm">
                          {selectedTreeDetails.datePlanted && (
                            <div className="flex justify-between py-2 border-b border-stone-100">
                              <span className="text-stone-500">Planté le</span>
                              <span className="font-medium text-stone-900">
                                {new Date(selectedTreeDetails.datePlanted).toLocaleDateString('fr-FR')}
                              </span>
                            </div>
                          )}
                          {(() => {
                            const catPlantings = selectedTreeLinkInfo?.matchedVar
                              ? getVarietyPlantings(selectedTreeLinkInfo.matchedVar.attributes)
                              : [];
                            const displayedRootstock =
                              (selectedTreeDetails.rootstock || '').trim() ||
                              (catPlantings.length === 1 ? catPlantings[0]?.rootstock : '') ||
                              '';
                            if (!displayedRootstock) return null;
                            return (
                              <div className="flex justify-between gap-2 py-2 border-b border-stone-100">
                                <span className="text-stone-500 shrink-0">Porte-greffe</span>
                                <span className="font-medium text-emerald-800 text-right truncate">
                                  {displayedRootstock}
                                </span>
                              </div>
                            );
                          })()}
                          <div className="flex items-center justify-between gap-2 py-2 border-b border-stone-100 flex-wrap">
                            <span className="text-stone-500">Envergure (Catalogue)</span>
                            {isEditingInline ? (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const parsed = parsePositiveSpacingCm(inlineSpacingEdit.value);
                                  if (!parsed) return;
                                  await saveTreeCatalogSpacing(selectedTreeDetails, parsed);
                                  setInlineSpacingEdit(null);
                                }}
                                className="flex items-center gap-1"
                              >
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  autoFocus
                                  value={inlineSpacingEdit.value}
                                  onChange={(e) => setInlineSpacingEdit({ treeId: selectedTreeDetails.id, value: e.target.value })}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') setInlineSpacingEdit(null);
                                  }}
                                  className="w-20 px-2 py-1 text-xs font-semibold rounded-md border border-emerald-300 focus:ring-2 focus:ring-emerald-500 outline-none bg-white text-right"
                                />
                                <span className="text-xs text-stone-500">cm</span>
                                <button
                                  type="submit"
                                  className="p-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                  title="Enregistrer dans le Catalogue"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineSpacingEdit(null)}
                                  className="p-1 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-600 cursor-pointer"
                                  title="Annuler"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            ) : isReadOnly ? (
                              <span className="font-medium text-stone-900">{resolvedCatalogSpacing} cm</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setInlineSpacingEdit({ treeId: selectedTreeDetails.id, value: String(resolvedCatalogSpacing) })}
                                className="inline-flex items-center gap-1.5 font-medium text-stone-900 hover:text-emerald-700 px-2 py-0.5 rounded-md hover:bg-emerald-50 border border-transparent hover:border-emerald-200 transition-colors cursor-pointer"
                                title="Cliquer pour modifier l'envergure directement dans le Catalogue"
                              >
                                <span>{resolvedCatalogSpacing} cm</span>
                                <Edit2 className="w-3 h-3 text-stone-400" />
                              </button>
                            )}
                          </div>
                          {(() => {
                            const hInfo = getTreeHeightInfo(selectedTreeDetails, encyclopedia, config, placedTrees);
                            const isEditingInlineHeight = inlineHeightEdit?.treeId === selectedTreeDetails.id;
                            const sourceLabel =
                              hInfo.source === 'tree'
                                ? 'personnalisée'
                                : hInfo.source === 'catalog'
                                  ? 'catalogue'
                                  : 'auto';
                            return (
                              <div className="flex items-center justify-between gap-2 py-2 border-b border-stone-100 flex-wrap">
                                <span className="text-stone-500">Hauteur adulte</span>
                                {isEditingInlineHeight && !isReadOnly ? (
                                  <form
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      const parsed = parsePositiveSpacingCm(inlineHeightEdit.value);
                                      if (!parsed) return;
                                      await fb.update('trees', selectedTreeDetails.id, { heightCm: parsed });
                                      setInlineHeightEdit(null);
                                    }}
                                    className="flex items-center gap-1 flex-wrap"
                                  >
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      autoFocus
                                      value={inlineHeightEdit.value}
                                      onChange={(e) =>
                                        setInlineHeightEdit({ treeId: selectedTreeDetails.id, value: e.target.value })
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Escape') setInlineHeightEdit(null);
                                      }}
                                      className="w-20 px-2 py-1 text-xs font-semibold rounded-md border border-emerald-300 focus:ring-2 focus:ring-emerald-500 outline-none bg-white text-right"
                                    />
                                    <span className="text-xs text-stone-500">cm</span>
                                    <button
                                      type="submit"
                                      className="p-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                      title="Enregistrer la hauteur pour cet arbre"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                    {selectedTreeDetails.heightCm !== undefined && (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await fb.update('trees', selectedTreeDetails.id, { heightCm: undefined });
                                          setInlineHeightEdit(null);
                                        }}
                                        className="px-1.5 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold cursor-pointer"
                                        title="Revenir à la hauteur du Catalogue / Auto"
                                      >
                                        Auto
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setInlineHeightEdit(null)}
                                      className="p-1 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-600 cursor-pointer"
                                      title="Annuler"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </form>
                                ) : isReadOnly ? (
                                  <span className="font-medium text-stone-900">
                                    {hInfo.heightCm} cm{' '}
                                    <span className="text-xs text-stone-500">({sourceLabel})</span>
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInlineHeightEdit({
                                          treeId: selectedTreeDetails.id,
                                          value: String(hInfo.heightCm),
                                        })
                                      }
                                      className="inline-flex items-center gap-1.5 font-medium text-stone-900 hover:text-emerald-700 px-2 py-0.5 rounded-md hover:bg-emerald-50 border border-transparent hover:border-emerald-200 transition-colors cursor-pointer"
                                      title="Cliquer pour modifier la hauteur adulte de cet arbre"
                                    >
                                      <span>
                                        {hInfo.heightCm} cm{' '}
                                        <span className="text-xs text-stone-500">({sourceLabel})</span>
                                      </span>
                                      <Edit2 className="w-3 h-3 text-stone-400" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                          {!isReadOnly && isVineSpecies(selectedTreeDetails.species) && (() => {
                            const currentDeg =
                              typeof selectedTreeDetails.rotation === 'number' && Number.isFinite(selectedTreeDetails.rotation)
                                ? Math.round(((selectedTreeDetails.rotation % 180) + 180) % 180) % 180
                                : 0;
                            const nearestBorderDeg =
                              selectedTreeDetails.positionX !== undefined && selectedTreeDetails.positionY !== undefined
                                ? computeNearestBorderAngleDeg(
                                    selectedTreeDetails.positionX,
                                    selectedTreeDetails.positionY,
                                    terrainGeometry
                                  )
                                : null;
                            const setRot = async (rawDeg: number) => {
                              const deg = Math.round(((rawDeg % 180) + 180) % 180) % 180;
                              await fb.update('trees', selectedTreeDetails.id, { rotation: deg });
                            };
                            return (
                              <div className="py-2.5 border-b border-stone-100 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-stone-500">
                                    <RotateCw className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Orientation du palissage</span>
                                  </span>
                                  <span className="font-mono text-xs font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 tabular-nums">
                                    {currentDeg}°
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void setRot(currentDeg - 15)}
                                    className="px-1.5 py-1 rounded-md text-[11px] font-semibold bg-stone-100 hover:bg-emerald-50 text-stone-700 border border-stone-200 cursor-pointer"
                                  >
                                    -15°
                                  </button>
                                  <input
                                    type="range"
                                    min={0}
                                    max={179}
                                    step={1}
                                    value={currentDeg}
                                    onChange={(e) => void setRot(Number(e.target.value))}
                                    className="flex-1 accent-emerald-600 cursor-pointer"
                                    aria-label="Angle du palissage en degrés"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void setRot(currentDeg + 15)}
                                    className="px-1.5 py-1 rounded-md text-[11px] font-semibold bg-stone-100 hover:bg-emerald-50 text-stone-700 border border-stone-200 cursor-pointer"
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
                                      onClick={() => void setRot(preset.deg)}
                                      className={`py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                                        currentDeg === preset.deg
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-white text-stone-700 border-stone-200 hover:bg-emerald-50 hover:border-emerald-300'
                                      }`}
                                    >
                                      {preset.label}
                                    </button>
                                  ))}
                                </div>
                                {nearestBorderDeg !== null && (
                                  <button
                                    type="button"
                                    onClick={() => void setRot(nearestBorderDeg)}
                                    className="w-full py-1 px-2 rounded-md text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 transition-colors cursor-pointer"
                                  >
                                    Aligner sur le mur/bord proche ({nearestBorderDeg}°)
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                          {(() => {
                            const risk = shadeRiskMap.get(selectedTreeDetails.id);
                            if (!risk) return null;
                            const badgeCls =
                              risk.riskLevel === 'critical'
                                ? 'bg-red-600 text-white'
                                : risk.riskLevel === 'high'
                                  ? 'bg-orange-500 text-white'
                                  : risk.riskLevel === 'moderate'
                                    ? 'bg-amber-400 text-stone-950'
                                    : risk.riskLevel === 'low'
                                      ? 'bg-yellow-200 text-yellow-950'
                                      : 'bg-emerald-600 text-white';
                            const boxCls =
                              risk.riskLevel === 'critical'
                                ? 'bg-red-50/75 border-red-200'
                                : risk.riskLevel === 'high'
                                  ? 'bg-orange-50/75 border-orange-200'
                                  : risk.riskLevel === 'moderate'
                                    ? 'bg-amber-50/75 border-amber-200'
                                    : 'bg-emerald-50/55 border-emerald-200/80';
                            return (
                              <div className={`rounded-xl border p-3 space-y-2 text-xs ${boxCls}`}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-stone-800 flex items-center gap-1.5">
                                    <Sun className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                    <span>Ensoleillement : {risk.sunExposurePct}%</span>
                                  </span>
                                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${badgeCls}`}>
                                    {risk.riskLabel}
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-1 text-[10px] font-medium text-stone-600">
                                  <span className="px-1.5 py-0.5 rounded bg-white/90 border border-stone-200/80">
                                    Matin {risk.periodExposure.morningPct}%
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-white/90 border border-stone-200/80">
                                    Midi {risk.periodExposure.noonPct}%
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-white/90 border border-stone-200/80">
                                    Ap.-midi {risk.periodExposure.afternoonPct}%
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-white/90 border border-stone-200/80">
                                    Cible ≥ {risk.recommendedMinSunPct}%
                                  </span>
                                </div>
                                <p className="text-[11px] text-stone-800 leading-snug bg-white/80 rounded-lg px-2 py-1.5 border border-stone-200/70">
                                  <span className="font-semibold text-stone-900">Explication : </span>
                                  {risk.reasonSummary}
                                </p>
                                <p className="text-[11px] text-stone-600 leading-snug">{risk.advice}</p>
                                {risk.mainSources.length > 0 && (
                                  <div className="text-[11px] text-stone-700 space-y-0.5 pt-0.5 border-t border-stone-200/60">
                                    <div className="text-[10.5px] font-semibold text-stone-500">
                                      Détail des obstacles (H {formatMetersLabel(risk.targetHeightCm)} pour cet arbre) :
                                    </div>
                                    {risk.mainSources.map((s) => (
                                      <div key={s.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                                        <span className="truncate">
                                          • {s.label} — H {formatMetersLabel(s.heightCm)} · à {formatMetersLabel(s.distanceCm)} · {s.periods.join('/')}
                                        </span>
                                        <span className="font-mono font-semibold text-stone-800 shrink-0">
                                          -{s.contributionPct}%
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {selectedTreeShadowFocusAnalysis && (
                                  <div className="text-[11px] text-stone-700 space-y-1 pt-1 border-t border-stone-200/60">
                                    <div className="text-[10.5px] font-semibold text-stone-500">
                                      Ombre portée par cet arbre sur ses voisins :
                                    </div>
                                    {selectedTreeShadowFocusAnalysis.affectedTreesByCast.length === 0 ? (
                                      <div className="text-[10.5px] text-stone-500">
                                        N’ombre aucun autre fruitier actuellement placé.
                                      </div>
                                    ) : (
                                      <div className="space-y-0.5">
                                        {selectedTreeShadowFocusAnalysis.affectedTreesByCast.map((imp) => {
                                          const neighbor = placedTrees.find((t: any) => t.id === imp.treeId);
                                          return (
                                            <div key={imp.treeId} className="flex items-center justify-between gap-2 text-[10.5px]">
                                              <span className="truncate">• {imp.label}</span>
                                              <div className="flex items-center gap-1.5 shrink-0">
                                                <span className="font-mono font-semibold text-violet-700">
                                                  -{imp.shadeImpactPct}%
                                                </span>
                                                {neighbor && (
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setSelectedTreeId(neighbor.id);
                                                      centerOnTree(neighbor);
                                                    }}
                                                    className="text-[10px] underline text-stone-500 hover:text-stone-800 cursor-pointer"
                                                  >
                                                    Voir
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedTreeShadowFocus((prev) => (prev === 'cast' ? 'none' : 'cast'))
                                        }
                                        className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer transition-colors ${
                                          selectedTreeShadowFocus === 'cast'
                                            ? 'bg-violet-600 border-violet-600 text-white'
                                            : 'bg-white border-stone-200 text-violet-700 hover:bg-violet-50'
                                        }`}
                                      >
                                        {selectedTreeShadowFocus === 'cast' ? '✓ Ombre qu’il porte' : 'Ombre qu’il porte'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedTreeShadowFocus((prev) => (prev === 'received' ? 'none' : 'received'))
                                        }
                                        className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer transition-colors ${
                                          selectedTreeShadowFocus === 'received'
                                            ? 'bg-amber-600 border-amber-600 text-white'
                                            : 'bg-white border-stone-200 text-amber-800 hover:bg-amber-50'
                                        }`}
                                      >
                                        {selectedTreeShadowFocus === 'received' ? '✓ Ombre des autres' : 'Ombre des autres'}
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedTreeShadowFocus((prev) => (prev === 'both' ? 'none' : 'both'))
                                      }
                                      className={`w-full px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer transition-colors ${
                                        selectedTreeShadowFocus === 'both'
                                          ? 'bg-indigo-600 border-indigo-600 text-white'
                                          : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                                      }`}
                                    >
                                      {selectedTreeShadowFocus === 'both'
                                        ? '✓ Les deux (portée + reçue)'
                                        : 'Voir les deux (portée + reçue)'}
                                    </button>
                                  </div>
                                )}
                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedTreeShadowFocus('none');
                                      setShowShadowsLayer((v) => !v);
                                    }}
                                    className="px-2 py-1 rounded-md bg-white border border-stone-200 hover:bg-stone-50 text-[11px] font-semibold text-stone-700 cursor-pointer"
                                  >
                                    {showShadowsLayer ? 'Masquer ombres globales' : 'Ombres globales'}
                                  </button>
                                  {(risk.riskLevel === 'moderate' ||
                                    risk.riskLevel === 'high' ||
                                    risk.riskLevel === 'critical') &&
                                    !selectedTreeDetails.isLocked &&
                                    !isPlanLocked && (
                                      <button
                                        type="button"
                                        onClick={() => setIsMovingTree(true)}
                                        className="px-2 py-1 rounded-md bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-semibold cursor-pointer"
                                      >
                                        Déplacer l’arbre
                                      </button>
                                    )}
                                </div>
                              </div>
                            );
                          })()}
                          {selectedTreeDetails.comments && (
                            <div className="py-2">
                              <span className="text-stone-500 block mb-1">Commentaires</span>
                              <p className="text-stone-900 whitespace-pre-wrap">{selectedTreeDetails.comments}</p>
                            </div>
                          )}
                        </div>

                        {selectedTreePollinationAnalysis && (() => {
                          const {
                            targetProfile,
                            pollinatedBy,
                            pollinates,
                            sameFamilyIncompatibles,
                          } = selectedTreePollinationAnalysis;
                          const isMissingPollinator =
                            targetProfile.needsCrossPollinator &&
                            pollinatedBy.filter((p) => p.distanceQuality !== 'too_far').length === 0;

                          return (
                            <div className="bg-pink-50/60 rounded-xl border border-pink-200/80 p-3 space-y-2.5 text-xs">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-pink-900 flex items-center gap-1.5">
                                  <Flower2 className="w-3.5 h-3.5 text-pink-600" />
                                  Pollinisation
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openPollinationPrint(selectedTreeDetails.id)}
                                    className="px-2 py-1 rounded-lg border border-pink-200 bg-white text-pink-700 hover:bg-pink-100 text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                                    title="Imprimer la liste de pollinisation"
                                  >
                                    <Printer className="w-3 h-3" />
                                    <span>Imprimer</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPollinationScope('selected');
                                      setShowPollinationLayer((v) => !v);
                                    }}
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                      showPollinationLayer
                                        ? 'bg-pink-600 border-pink-600 text-white'
                                        : 'bg-white border-pink-200 text-pink-700 hover:bg-pink-100'
                                    }`}
                                  >
                                    {showPollinationLayer ? 'Calque : ON' : 'Voir sur le plan'}
                                  </button>
                                </div>
                              </div>

                              <div className="bg-white rounded-lg p-2 border border-pink-100 space-y-1">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                      targetProfile.fertility === 'triploid_sterile_pollen'
                                        ? 'bg-amber-100 text-amber-900'
                                        : targetProfile.fertility === 'self_sterile' ||
                                            targetProfile.fertility === 'female_needs_male'
                                          ? 'bg-purple-100 text-purple-900'
                                          : 'bg-emerald-100 text-emerald-900'
                                    }`}
                                  >
                                    {targetProfile.fertilityLabel}
                                  </span>
                                  <span className="text-[11px] text-stone-600">
                                    Floraison : <strong>{targetProfile.bloomLabel}</strong>
                                  </span>
                                </div>
                                {targetProfile.notes && (
                                  <p className="text-[11px] text-stone-600 leading-snug pt-0.5">
                                    {targetProfile.notes}
                                  </p>
                                )}
                              </div>

                              {isMissingPollinator && (
                                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] space-y-1">
                                  <div className="font-semibold flex items-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                    <span>Aucun pollinisateur compatible à bonne distance sur ce terrain</span>
                                  </div>
                                  {targetProfile.goodPollinatorSuggestions.length > 0 && (
                                    <div className="text-amber-800">
                                      Conseillés : {targetProfile.goodPollinatorSuggestions.join(', ')}
                                    </div>
                                  )}
                                </div>
                              )}

                              <div className="space-y-1.5">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-purple-900">
                                  Qui le pollinise ({pollinatedBy.length})
                                </div>
                                {pollinatedBy.length === 0 ? (
                                  <p className="text-[11px] text-stone-500 italic">
                                    {targetProfile.fertility === 'self_fertile'
                                      ? 'Autofertile (fructifie seul, aucun compagnon indispensable).'
                                      : targetProfile.fertility === 'male_pollinator'
                                        ? 'Pied mâle pollinisateur.'
                                        : 'Aucun partenaire compatible trouvé sur ce terrain.'}
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {pollinatedBy.map((lnk) => (
                                      <button
                                        key={`pby-${lnk.otherTreeId}`}
                                        type="button"
                                        onMouseEnter={() => setHoveredPollinationId(lnk.otherTreeId)}
                                        onMouseLeave={() => setHoveredPollinationId(null)}
                                        onClick={() => handleLocateTreeOnPlan(lnk.otherTree)}
                                        className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white hover:bg-pink-50 border border-stone-200/80 transition-colors cursor-pointer space-y-1"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <span className="min-w-0 flex-1 font-semibold text-stone-900 break-words leading-snug">
                                            <span className="mr-1 font-bold text-purple-700">
                                              {lnk.direction === 'mutual' ? '↔' : '→'}
                                            </span>
                                            {lnk.otherTree.variety || lnk.otherTree.species}
                                            {lnk.otherTree.variety &&
                                              lnk.otherTree.species &&
                                              lnk.otherTree.species !== selectedTreeDetails?.species && (
                                                <span className="font-normal text-stone-500 ml-1">
                                                  ({lnk.otherTree.species})
                                                </span>
                                              )}
                                          </span>
                                          <span
                                            className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                              lnk.distanceQuality === 'optimal'
                                                ? 'bg-emerald-100 text-emerald-800'
                                                : lnk.distanceQuality === 'good'
                                                  ? 'bg-teal-100 text-teal-800'
                                                  : lnk.distanceQuality === 'weak'
                                                    ? 'bg-amber-100 text-amber-800'
                                                    : 'bg-slate-100 text-slate-600'
                                            }`}
                                          >
                                            {lnk.distanceQualityLabel}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2 text-[11px] text-stone-600">
                                          <span className="font-mono">{formatMetersLabel(lnk.distanceCm)}</span>
                                          {lnk.timingOverlap !== 'incompatible' && (
                                            <span className="text-[10px] text-stone-500">
                                              {lnk.timingOverlap === 'exact'
                                                ? 'Floraison simultanée'
                                                : 'Floraison proche'}
                                            </span>
                                          )}
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1.5">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-sky-900">
                                  Qui il pollinise ({pollinates.length})
                                </div>
                                {!targetProfile.canGivePollen ? (
                                  <p className="text-[11px] text-amber-800 italic">
                                    {targetProfile.fertility === 'triploid_sterile_pollen'
                                      ? 'Pollen stérile (triploïde) : ne peut pas polliniser les autres variétés.'
                                      : 'Pied femelle : ne fournit pas de pollen aux autres arbres.'}
                                  </p>
                                ) : pollinates.length === 0 ? (
                                  <p className="text-[11px] text-stone-500 italic">
                                    Aucun autre arbre compatible sur ce terrain.
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {pollinates.map((lnk) => (
                                      <button
                                        key={`pout-${lnk.otherTreeId}`}
                                        type="button"
                                        onMouseEnter={() => setHoveredPollinationId(lnk.otherTreeId)}
                                        onMouseLeave={() => setHoveredPollinationId(null)}
                                        onClick={() => handleLocateTreeOnPlan(lnk.otherTree)}
                                        className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white hover:bg-sky-50 border border-stone-200/80 transition-colors cursor-pointer space-y-1"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <span className="min-w-0 flex-1 font-semibold text-stone-900 break-words leading-snug">
                                            <span className="mr-1 font-bold text-sky-700">
                                              {lnk.direction === 'mutual' ? '↔' : '→'}
                                            </span>
                                            {lnk.otherTree.variety || lnk.otherTree.species}
                                            {lnk.otherTree.variety &&
                                              lnk.otherTree.species &&
                                              lnk.otherTree.species !== selectedTreeDetails?.species && (
                                                <span className="font-normal text-stone-500 ml-1">
                                                  ({lnk.otherTree.species})
                                                </span>
                                              )}
                                          </span>
                                          <span
                                            className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                              lnk.distanceQuality === 'optimal'
                                                ? 'bg-emerald-100 text-emerald-800'
                                                : lnk.distanceQuality === 'good'
                                                  ? 'bg-teal-100 text-teal-800'
                                                  : lnk.distanceQuality === 'weak'
                                                    ? 'bg-amber-100 text-amber-800'
                                                    : 'bg-slate-100 text-slate-600'
                                            }`}
                                          >
                                            {lnk.distanceQualityLabel}
                                          </span>
                                        </div>
                                        <div className="flex items-center justify-between gap-2 text-[11px] text-stone-600">
                                          <span className="font-mono">{formatMetersLabel(lnk.distanceCm)}</span>
                                          {lnk.timingOverlap !== 'incompatible' && (
                                            <span className="text-[10px] text-stone-500">
                                              {lnk.timingOverlap === 'exact'
                                                ? 'Floraison simultanée'
                                                : 'Floraison proche'}
                                            </span>
                                          )}
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              {sameFamilyIncompatibles.length > 0 && (
                                <div className="pt-1.5 border-t border-pink-200/70 space-y-1.5">
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                                    Même famille non compatibles ({sameFamilyIncompatibles.length})
                                  </div>
                                  {sameFamilyIncompatibles.map((lnk) => (
                                    <button
                                      key={`pincomp-${lnk.otherTreeId}`}
                                      type="button"
                                      onMouseEnter={() => setHoveredPollinationId(lnk.otherTreeId)}
                                      onMouseLeave={() => setHoveredPollinationId(null)}
                                      onClick={() => handleLocateTreeOnPlan(lnk.otherTree)}
                                      className="w-full text-left px-2.5 py-1.5 rounded-lg bg-rose-50/50 hover:bg-rose-50 border border-rose-200/70 transition-colors cursor-pointer space-y-0.5"
                                    >
                                      <div className="flex items-start justify-between gap-2 text-[11px]">
                                        <span className="min-w-0 flex-1 font-semibold text-stone-800 break-words leading-snug">
                                          {lnk.otherTree.variety || lnk.otherTree.species}
                                        </span>
                                        <span className="font-mono text-stone-600 shrink-0">
                                          {formatMetersLabel(lnk.distanceCm)}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-rose-700 font-medium leading-snug break-words">
                                        {lnk.reason}
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );

                    const cotesBlock = selectedTreeDetails.positionX !== undefined ? (() => {
                      const posX = Number(selectedTreeDetails.positionX) || 0;
                      const posY = Number(selectedTreeDetails.positionY) || 0;
                      const radius = getTreeRadiusCm(selectedTreeDetails, encyclopedia, config, placedTrees);
                      const survey = computeTreeFullSurvey(
                        posX,
                        posY,
                        radius,
                        terrainGeometry,
                        placedTrees,
                        structuresInCurrentTerrain,
                        encyclopedia,
                        selectedTreeDetails.id,
                        config
                      );
                      return (
                        <div className="bg-stone-50/90 rounded-xl border border-stone-200/80 p-3 space-y-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-semibold text-stone-800 flex items-center gap-1.5">
                              <Ruler className="w-3.5 h-3.5 text-emerald-600" />
                              Relevé des cotes actuelles
                            </span>
                            {!isReadOnly && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                disabled={Boolean(selectedTreeDetails.isLocked)}
                                onClick={() =>
                                  openSurveyForTarget({
                                    kind: 'selectedTree',
                                    treeId: selectedTreeDetails.id,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-stone-300 text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
                                title={
                                  selectedTreeDetails.isLocked
                                    ? "Déverrouillez l'arbre pour le recaler"
                                    : 'Vérifier ou recalculer sa position à partir de nouvelles cotes'
                                }
                              >
                                <Compass className="w-3 h-3" />
                                <span>Vérifier / Recaler</span>
                              </button>
                            </div>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono bg-white rounded-lg p-2 border border-stone-200/70">
                            <div>G : <strong>{formatMetersLabel(survey.borders.left)}</strong></div>
                            <div>D : <strong>{formatMetersLabel(survey.borders.right)}</strong></div>
                            <div>H : <strong>{formatMetersLabel(survey.borders.top)}</strong></div>
                            <div>B : <strong>{formatMetersLabel(survey.borders.bottom)}</strong></div>
                          </div>

                          {survey.structures.length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-800">
                                Éléments fixes proches
                              </div>
                              {survey.structures.map((st) => (
                                <div key={st.id} className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="text-stone-700 truncate">{st.name}</span>
                                  <span className="font-mono font-medium text-sky-800 shrink-0">
                                    {st.isLandmark
                                      ? `${formatMetersLabel(st.centerDistCm)}`
                                      : `bord ${formatMetersLabel(st.edgeDistCm)}`}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {survey.trees.length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                                Arbres voisins (entraxe)
                              </div>
                              {survey.trees.map((tr) => (
                                <div key={tr.id} className="flex items-center justify-between gap-2 text-[11px]">
                                  <span className="text-stone-700 truncate">{tr.name}</span>
                                  <span className="font-mono shrink-0">
                                    <strong>{formatMetersLabel(tr.centerDistCm)}</strong>{' '}
                                    <span className={tr.isOverlapping ? 'text-red-600 font-semibold' : 'text-emerald-700'}>
                                      ({tr.isOverlapping ? `${tr.edgeGapCm}cm` : `+${tr.edgeGapCm}cm`})
                                    </span>
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })() : (
                      <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-500 italic">
                        Positionnez cet arbre sur le plan pour afficher ses cotes.
                      </div>
                    );

                    const notesBlock = (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-serif font-medium text-base text-stone-900">Notes & Suivi</h3>
                          {!isReadOnly && (
                          <button 
                            type="button"
                            onClick={() => setShowNoteForm(!showNoteForm)}
                            className="text-emerald-600 hover:text-emerald-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Ajouter une note
                          </button>
                          )}
                        </div>

                        {!isReadOnly && showNoteForm && (
                          <form onSubmit={handleAddNote} className="bg-stone-50 p-3.5 rounded-xl border border-emerald-200 border-dashed space-y-3">
                            <textarea 
                              value={newNoteText}
                              onChange={e => setNewNoteText(e.target.value)}
                              rows={2}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 bg-white focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
                              placeholder="Comment se porte cet arbre ?"
                            />
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <label className="flex items-center gap-1.5 text-xs text-stone-600 hover:text-stone-900 cursor-pointer transition-colors">
                                  <Camera className="w-4 h-4" />
                                  <span>{newNotePhotos.length > 0 ? `${newNotePhotos.length} photo(s)` : 'Photo'}</span>
                                  <input type="file" accept="image/*" className="hidden" onChange={handleNotePhotoUpload} />
                                </label>
                                {newNotePhotos.length > 0 && (
                                  <button type="button" onClick={() => setNewNotePhotos([])} className="text-red-500 text-[10px] hover:underline">
                                    Retirer tout
                                  </button>
                                )}
                              </div>
                              <div className="flex gap-2">
                                <button type="button" onClick={() => setShowNoteForm(false)} className="px-3 py-1 text-xs font-medium text-stone-600 hover:bg-stone-200 rounded-lg">
                                  Annuler
                                </button>
                                <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 rounded-lg text-xs font-medium shadow-sm">
                                  Enregistrer
                                </button>
                              </div>
                            </div>
                          </form>
                        )}

                        <div className="space-y-3">
                          {(!selectedTreeDetails.notes || selectedTreeDetails.notes.length === 0) ? (
                            <p className="text-stone-400 italic text-xs text-center py-4 bg-stone-50/70 rounded-xl border border-stone-100">Aucune note pour cet arbre.</p>
                          ) : (
                            [...selectedTreeDetails.notes].sort((a, b) => {
                              const ta = parseSafeDate(getNoteLatestDate(a.date, a.updates))?.getTime() ?? 0;
                              const tb = parseSafeDate(getNoteLatestDate(b.date, b.updates))?.getTime() ?? 0;
                              return tb - ta;
                            }).map((note) => {
                              const sortedUpdates = getSortedUpdates(note.updates);
                              const latestDate = getNoteLatestDate(note.date, sortedUpdates);
                              const hasUpdates = sortedUpdates.length > 0;
                              return (
                                <div key={note.id} className="bg-stone-50/80 p-3.5 rounded-xl border border-stone-200/70">
                                  <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      {hasUpdates ? (
                                        <>
                                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                                            <History className="w-3 h-3 text-amber-600" />
                                            MÀJ : {formatDateShortFR(latestDate)} ({sortedUpdates.length})
                                          </span>
                                          <time className="text-[11px] font-medium text-stone-500">
                                            Orig. : {formatDateShortFR(note.date) || new Date(note.date).toLocaleDateString('fr-FR')}
                                          </time>
                                        </>
                                      ) : (
                                        <time className="text-xs font-medium text-emerald-600">
                                          {formatDateShortFR(note.date) || new Date(note.date).toLocaleDateString('fr-FR')}
                                        </time>
                                      )}
                                      {!isReadOnly && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const curr = note.successStatus || 'none';
                                          const next: 'none' | 'success' | 'failure' = curr === 'none' ? 'success' : curr === 'success' ? 'failure' : 'none';
                                          handleSetTreeNoteSuccess(note.id, next);
                                        }}
                                        title="Cliquer pour changer le statut (Réussite / Échec / Sans statut)"
                                        className={`text-[10px] px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1 transition-all cursor-pointer ${
                                          note.successStatus === 'success'
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                            : note.successStatus === 'failure'
                                            ? 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                                            : 'bg-white text-stone-500 border border-stone-200 hover:bg-stone-100'
                                        }`}
                                      >
                                        {note.successStatus === 'success' && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                                        {note.successStatus === 'failure' && <XCircle className="w-3 h-3 text-red-600" />}
                                        {note.successStatus === 'success' ? 'Réussite' : note.successStatus === 'failure' ? 'Échec' : 'Sans statut'}
                                      </button>
                                      )}
                                    </div>
                                    {!isReadOnly && (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setFollowUpNoteId(note.id)}
                                        className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors inline-flex items-center gap-1"
                                        title="Ajouter ou consulter le suivi daté"
                                      >
                                        <History className="w-3 h-3" />
                                        <span>+ Suivi</span>
                                      </button>
                                      <button 
                                        onClick={() => {
                                          setConfirmState({
                                            isOpen: true,
                                            title: 'Supprimer la note',
                                            message: 'Voulez-vous vraiment supprimer cette note ?',
                                            isDanger: true,
                                            onConfirm: async () => {
                                              await fb.update("trees", selectedTreeId!, {
                                                notes: selectedTreeDetails.notes!.filter(n => n.id !== note.id)
                                              });
                                            }
                                          });
                                        }}
                                        className="text-stone-400 hover:text-red-500 transition-colors p-0.5"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    )}
                                  </div>
                                  {note.text && <p className="text-stone-700 text-sm whitespace-pre-wrap mb-2">{note.text}</p>}
                                  {hasUpdates && (
                                    <div className="mt-2 pt-2 border-t border-amber-100 space-y-1.5 border-l-2 border-amber-300 pl-2.5 ml-0.5 mb-2">
                                      {sortedUpdates.map(u => (
                                        <div key={u.id} className="text-xs text-stone-700 bg-amber-50/60 rounded-lg px-2 py-1.5 border border-amber-100">
                                          <span className="inline-block font-bold text-amber-900 bg-amber-100/80 px-1.5 py-0.5 rounded text-[10px] mr-1.5">
                                            {formatDateShortFR(u.date) || u.date}
                                          </span>
                                          <span className="whitespace-pre-wrap">{u.text}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {note.photos && note.photos.length > 0 && (
                                    <div className="grid grid-cols-2 gap-2">
                                      {note.photos.map((photo, index) => (
                                        <img key={index} src={photo} alt="Note" className="rounded-lg border border-stone-100" />
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );

                    return (
                      <>
                        <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-stone-100">
                          {totalRemainingPlantsToPlace > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTreeId(null);
                                setIsEditingTree(false);
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                            >
                              <Sprout className="w-3.5 h-3.5 shrink-0" />
                              <span>← Liste à positionner ({totalRemainingPlantsToPlace})</span>
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                              Fiche arbre
                            </span>
                          )}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {renderPanelLayoutToggle()}
                            <button
                              type="button"
                              onClick={() => setSelectedTreeId(null)}
                              className="p-1 rounded-lg text-stone-400 hover:text-stone-600 hover:bg-stone-100 transition-colors cursor-pointer"
                              title="Fermer la fiche"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className={detailsPanelPosition === 'bottom' ? 'flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-stone-100' : 'space-y-3 mb-3'}>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                              <h2 className="text-xl font-medium text-stone-900 break-words">{selectedTreeDetails.species}</h2>
                              {(() => {
                                const speciesKey = (selectedTreeDetails.species || '').toLowerCase().trim();
                                const sameSpeciesCount = placedTrees.filter(
                                  (t: any) => (t.species || '').toLowerCase().trim() === speciesKey
                                ).length;
                                if (sameSpeciesCount === 0) return null;
                                const isActiveFilter =
                                  legendHighlightFilter?.kind === 'species' &&
                                  legendHighlightFilter.species.toLowerCase().trim() === speciesKey;
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLegendHighlightFilter(
                                        isActiveFilter
                                          ? null
                                          : { kind: 'species', species: selectedTreeDetails.species }
                                      )
                                    }
                                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                                      isActiveFilter
                                        ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                    }`}
                                    title={
                                      isActiveFilter
                                        ? 'Réafficher tous les arbres sur le plan'
                                        : `Mettre en évidence tous les ${selectedTreeDetails.species} sur le plan`
                                    }
                                  >
                                    <Layers className="w-2.5 h-2.5" />
                                    <span>
                                      {isActiveFilter
                                        ? `Filtré (${sameSpeciesCount}) · Tout voir`
                                        : `Voir les ${sameSpeciesCount} sur le plan`}
                                    </span>
                                  </button>
                                );
                              })()}
                              {selectedTreeDetails.isLocked && (
                                <span className="px-2 py-0.5 bg-amber-50 text-amber-600 text-[10px] font-bold uppercase tracking-wider rounded-full border border-amber-100 flex items-center gap-1 shrink-0">
                                  <Lock className="w-2.5 h-2.5" />
                                  Figé
                                </span>
                              )}
                            </div>
                            {selectedTreeDetails.variety ? (
                              <p className="text-stone-600 font-medium text-sm break-words">{selectedTreeDetails.variety}</p>
                            ) : (
                              <p className="text-stone-400 italic text-xs">Aucune variété attribuée</p>
                            )}
                          </div>

                          {!isReadOnly && (
                          <div className={`flex items-center justify-between gap-1 bg-stone-50 p-1 rounded-xl border border-stone-200/70 ${detailsPanelPosition === 'bottom' ? 'lg:w-auto lg:min-w-[300px] shrink-0' : ''}`}>
                            <button
                              type="button"
                              onClick={() => {
                                const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (selectedTreeDetails.species || '').toLowerCase().trim());
                                const varPlantings = selectedTreeLinkInfo?.matchedVar
                                  ? getVarietyPlantings(selectedTreeLinkInfo.matchedVar.attributes)
                                  : [];
                                const distinctRs = Array.from(new Set(varPlantings.map(p => (p.rootstock || '').trim()).filter(Boolean)));
                                const fallbackRootstock = distinctRs.length === 1 ? distinctRs[0] : '';
                                setIsEditingTree(true);
                                setEditTreeData({
                                  ...selectedTreeDetails,
                                  rootstock: selectedTreeDetails.rootstock || fallbackRootstock,
                                  spacing: resolveTreeSpacingCm(selectedTreeDetails, encyclopedia, config, placedTrees),
                                  color: encEntry?.color || '#10b981',
                                  icon: encEntry?.icon || 'Trees'
                                });
                              }}
                              className="flex-1 flex items-center justify-center text-stone-500 hover:text-emerald-600 py-1.5 px-2 rounded-lg hover:bg-white transition-colors cursor-pointer"
                              title="Modifier l'arbre"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await fb.update("trees", selectedTreeDetails.id, { isLocked: !selectedTreeDetails.isLocked });
                              }}
                              className={`flex-1 flex items-center justify-center py-1.5 px-2 rounded-lg transition-colors cursor-pointer ${selectedTreeDetails.isLocked ? 'text-amber-600 bg-amber-100/80' : 'text-stone-500 hover:text-amber-600 hover:bg-white'}`}
                              title={selectedTreeDetails.isLocked ? "Déverrouiller l'arbre" : "Verrouiller l'arbre"}
                            >
                              {selectedTreeDetails.isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsMovingTree(true);
                                setIsCopyingTree(false);
                              }}
                              className={`flex-1 flex items-center justify-center py-1.5 px-2 rounded-lg transition-colors cursor-pointer ${isMovingTree ? 'bg-emerald-600 text-white shadow-sm' : 'text-stone-500 hover:text-emerald-600 hover:bg-white'}`}
                              title="Déplacer l'arbre"
                            >
                              <MapIcon className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveTreeFromPlan(selectedTreeDetails)}
                              className="flex-1 flex items-center justify-center gap-1 text-stone-500 hover:text-amber-700 py-1.5 px-2 rounded-lg hover:bg-amber-50 transition-colors cursor-pointer text-xs font-medium"
                              title="Retirer du plan (la variété reste disponible dans le catalogue pour être replacée)"
                            >
                              <MapPinOff className="w-4 h-4 shrink-0" />
                              <span className="hidden sm:inline">Retirer</span>
                            </button>
                          </div>
                          )}
                        </div>

                        {detailsPanelPosition === 'right' ? (
                          <div className="space-y-4">
                            <div className="grid grid-cols-3 gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200/70">
                              <button
                                type="button"
                                onClick={() => setDetailsTab('infos')}
                                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                  detailsTab === 'infos'
                                    ? 'bg-white text-emerald-700 shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                                }`}
                              >
                                <Info className="w-3.5 h-3.5" />
                                <span>Infos</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDetailsTab('cotes')}
                                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                  detailsTab === 'cotes'
                                    ? 'bg-white text-emerald-700 shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                                }`}
                              >
                                <Ruler className="w-3.5 h-3.5" />
                                <span>Cotes</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDetailsTab('notes')}
                                className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                  detailsTab === 'notes'
                                    ? 'bg-white text-emerald-700 shadow-xs'
                                    : 'text-stone-600 hover:text-stone-900'
                                }`}
                              >
                                <ClipboardList className="w-3.5 h-3.5" />
                                <span>Notes{notesCount > 0 ? ` (${notesCount})` : ''}</span>
                              </button>
                            </div>

                            {detailsTab === 'infos' && infosBlock}
                            {detailsTab === 'cotes' && cotesBlock}
                            {detailsTab === 'notes' && notesBlock}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start pt-4">
                            <div className="min-w-0 space-y-3">{infosBlock}</div>
                            <div className="min-w-0 space-y-3">{cotesBlock}</div>
                            <div className="min-w-0 space-y-3">{notesBlock}</div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </>
            )}

            {!isAddingTree && !selectedTreeDetails && (() => {
              const totalOnPlanCount = placedTrees.length + allStructuresInCurrentTerrain.length;
              const effectiveTab: 'toPlace' | 'onPlan' =
                isPlanFullscreen && showPlanElementsDrawer ? 'onPlan' : sideListMode;
              const qPlan = onPlanSearch.trim().toLowerCase();

              const sortedStructuresList = [...allStructuresInCurrentTerrain]
                .sort((a, b) =>
                  String(a.name || '').localeCompare(String(b.name || ''), 'fr', {
                    sensitivity: 'base',
                    numeric: true,
                  })
                )
                .filter((s) => {
                  if (!qPlan) return true;
                  const meta = getStructureVisualMeta(s, false);
                  return (
                    (s.name || '').toLowerCase().includes(qPlan) ||
                    meta.typeLabel.toLowerCase().includes(qPlan)
                  );
                });

              const sortedTreesList = [...placedTrees]
                .sort((a, b) => {
                  const la = `${a.species || ''} ${a.variety || ''}`.trim();
                  const lb = `${b.species || ''} ${b.variety || ''}`.trim();
                  return la.localeCompare(lb, 'fr', { sensitivity: 'base', numeric: true });
                })
                .filter((t) => {
                  if (!qPlan) return true;
                  return (
                    (t.species || '').toLowerCase().includes(qPlan) ||
                    (t.variety || '').toLowerCase().includes(qPlan)
                  );
                });

              return (
              <div className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden">
                <div className="p-3.5 border-b border-stone-100 bg-emerald-50/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 grid grid-cols-2 gap-1 bg-white/90 p-1 rounded-xl border border-stone-200/80">
                      <button
                        type="button"
                        onClick={() => {
                          setSideListMode('toPlace');
                          if (isPlanFullscreen) setShowPlanElementsDrawer(false);
                        }}
                        className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          effectiveTab === 'toPlace'
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'text-stone-600 hover:bg-stone-50'
                        }`}
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">À placer ({totalRemainingPlantsToPlace})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSideListMode('onPlan')}
                        className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          effectiveTab === 'onPlan'
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'text-stone-600 hover:bg-stone-50'
                        }`}
                      >
                        <Layers className="w-3 h-3 shrink-0" />
                        <span className="truncate">Sur le plan ({totalOnPlanCount})</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {renderPanelLayoutToggle()}
                      {isPlanFullscreen && showPlanElementsDrawer && (
                        <button
                          type="button"
                          onClick={() => setShowPlanElementsDrawer(false)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-white cursor-pointer"
                          title="Fermer la liste"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {effectiveTab === 'toPlace' ? (
                    <>
                      <p className="text-[11px] text-stone-500">
                        {totalRemainingPlantsToPlace > 0
                          ? `${totalRemainingPlantsToPlace} plant${totalRemainingPlantsToPlace > 1 ? 's' : ''} (${remainingToPlaceItems.length} variété${remainingToPlaceItems.length > 1 ? 's' : ''}) du Catalogue`
                          : 'Tout le catalogue verger est placé'}
                      </p>
                      {remainingToPlaceItems.length > 5 && (
                        <div className={`relative ${detailsPanelPosition === 'bottom' ? 'max-w-md' : ''}`}>
                          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={toPlaceSearch}
                            onChange={(e) => setToPlaceSearch(e.target.value)}
                            placeholder="Filtrer espèce ou variété..."
                            className="w-full pl-8 pr-7 py-1.5 text-xs bg-white rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
                          />
                          {toPlaceSearch && (
                            <button
                              type="button"
                              onClick={() => setToPlaceSearch('')}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-2">
                      <div className={`relative ${detailsPanelPosition === 'bottom' ? 'max-w-md' : ''}`}>
                        <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={onPlanSearch}
                          onChange={(e) => setOnPlanSearch(e.target.value)}
                          placeholder="Rechercher un arbre ou élément fixe..."
                          className="w-full pl-8 pr-7 py-1.5 text-xs bg-white rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
                        />
                        {onPlanSearch && (
                          <button
                            type="button"
                            onClick={() => setOnPlanSearch('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        {(
                          [
                            { id: 'all', label: `Tout (${totalOnPlanCount})` },
                            { id: 'structures', label: `Éléments (${allStructuresInCurrentTerrain.length})` },
                            { id: 'trees', label: `Arbres (${placedTrees.length})` },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setOnPlanTypeFilter(f.id)}
                            className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                              onPlanTypeFilter === f.id
                                ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                                : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10.5px] text-stone-500">
                        Astuce : clic droit (ou <kbd className="px-1 bg-white border border-stone-200 rounded text-[9.5px]">Alt</kbd> + clic) sur une superposition du plan pour choisir l’élément caché.
                      </p>
                    </div>
                  )}
                </div>

                {effectiveTab === 'toPlace' ? (
                  <>
                    {remainingToPlaceItems.length === 0 ? (
                      <div className="p-5 text-center space-y-3">
                        <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                        <p className="text-xs text-stone-600 leading-relaxed">
                          Tous les plants enregistrés dans vos catégories de verger sont déjà positionnés sur le plan.
                        </p>
                      </div>
                    ) : filteredRemainingToPlace.length === 0 ? (
                      <div className="p-5 text-center text-xs text-stone-500 italic">
                        Aucun plant à positionner ne correspond à « {toPlaceSearch} ».
                      </div>
                    ) : (
                      <div className={detailsPanelPosition === 'bottom' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 p-3 max-h-[380px] overflow-y-auto' : 'divide-y divide-stone-100 max-h-[460px] overflow-y-auto'}>
                        {filteredRemainingToPlace.map((item) => {
                          const spColor = item.speciesData.color || '#10b981';
                          const SpIcon = ICON_MAP[item.speciesData.icon] || Trees;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() =>
                                handleStartPlaceTreeOnPlan(
                                  item.speciesData,
                                  item.variety,
                                  item.varietyId,
                                  item.datePlanted,
                                  item.rootstock,
                                  item.spacingCm
                                )
                              }
                              className={`w-full text-left p-3 hover:bg-emerald-50/70 transition-colors flex items-center justify-between gap-2.5 group cursor-pointer ${detailsPanelPosition === 'bottom' ? 'rounded-xl border border-stone-200/80 bg-white' : ''}`}
                              title={`Cliquer pour placer ${item.speciesData.name}${item.variety ? ` (${item.variety})` : ''} sur le plan`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div
                                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 border"
                                  style={{
                                    backgroundColor: `${spColor}20`,
                                    borderColor: spColor,
                                  }}
                                >
                                  {isEmoji(item.speciesData.icon) ? (
                                    <span className="text-sm leading-none">{item.speciesData.icon}</span>
                                  ) : (
                                    <SpIcon className="w-3.5 h-3.5" style={{ color: spColor }} />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-stone-900 truncate group-hover:text-emerald-800">
                                    {item.speciesData.name}
                                  </div>
                                  <div className="text-[11px] font-medium text-stone-600 truncate">
                                    {item.variety || (
                                      <span className="italic text-stone-400">Sans variété définie</span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200">
                                      {item.remainingCount} à placer
                                    </span>
                                    {!item.isSpeciesOnly && (
                                      <span className="text-[10px] text-stone-400">
                                        ({item.placedCount}/{item.declaredQty} placé{item.placedCount > 1 ? 's' : ''})
                                      </span>
                                    )}
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200/80">
                                      Ø {item.spacingCm} cm
                                    </span>
                                    {item.rootstock && (
                                      <span className="text-[10px] text-stone-500 truncate max-w-[130px]">
                                        • {item.rootstock}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <span className="px-2 py-1 rounded-lg bg-emerald-600 group-hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 shadow-2xs">
                                <Plus className="w-3 h-3" />
                                <span>Placer</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="max-h-[480px] overflow-y-auto divide-y divide-stone-100">
                    {totalOnPlanCount === 0 ? (
                      <div className="p-5 text-center text-xs text-stone-500 italic">
                        Aucun arbre ni élément fixe sur ce terrain.
                      </div>
                    ) : (
                      <>
                        {(onPlanTypeFilter === 'all' || onPlanTypeFilter === 'structures') &&
                          sortedStructuresList.length > 0 && (
                            <div>
                              <div className="px-3 py-1.5 bg-stone-50/90 text-[10px] font-bold uppercase tracking-wider text-stone-500 sticky top-0 z-10 border-b border-stone-100">
                                Éléments fixes ({sortedStructuresList.length})
                              </div>
                              <div className="divide-y divide-stone-100">
                                {sortedStructuresList.map((s) => {
                                  const meta = getStructureVisualMeta(s, false);
                                  const pos = s.positions?.[0];
                                  const dir = pos ? getCompassDirection(pos.x, pos.y) : null;
                                  return (
                                    <div
                                      key={`list-struct-${s.id}`}
                                      className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-emerald-50/60 transition-colors"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => {
                                          centerOnStructure(s);
                                          setEditingStructureId(s.id);
                                        }}
                                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                                        title="Centrer et modifier cet élément"
                                      >
                                        <span
                                          className="w-4 h-4 rounded shrink-0 border border-stone-300"
                                          style={{ backgroundColor: s.color || '#78716c' }}
                                        />
                                        <div className="min-w-0 flex-1">
                                          <div className="text-xs font-semibold text-stone-900 truncate flex items-center gap-1.5">
                                            <span className="truncate">{s.name || meta.typeLabel}</span>
                                            {s.isBackground && (
                                              <span className="text-[9px] px-1 py-0.2 rounded bg-stone-100 text-stone-600 shrink-0">
                                                Fond
                                              </span>
                                            )}
                                          </div>
                                          <div className="text-[10.5px] text-stone-500 truncate">
                                            {meta.typeLabel} · {Math.round(s.width || 200)}×{Math.round(s.height || 200)} cm
                                            {dir ? ` · ${dir.short}` : ''}
                                          </div>
                                        </div>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => centerOnStructure(s)}
                                        className="p-1.5 rounded-lg text-stone-400 hover:text-emerald-700 hover:bg-white cursor-pointer shrink-0"
                                        title="Centrer le plan sur cet élément"
                                      >
                                        <Crosshair className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                        {(onPlanTypeFilter === 'all' || onPlanTypeFilter === 'trees') &&
                          sortedTreesList.length > 0 && (
                            <div>
                              <div className="px-3 py-1.5 bg-stone-50/90 text-[10px] font-bold uppercase tracking-wider text-stone-500 sticky top-0 z-10 border-b border-stone-100">
                                Arbres placés ({sortedTreesList.length})
                              </div>
                              <div className="divide-y divide-stone-100">
                                {sortedTreesList.map((t) => {
                                  const encEntry = encyclopedia?.find(
                                    (e) =>
                                      (e.name || '').toLowerCase().trim() ===
                                      (t.species || '').toLowerCase().trim()
                                  );
                                  const cColor = encEntry?.color || '#10b981';
                                  const SpIcon = ICON_MAP[encEntry?.icon || ''] || Trees;
                                  const spacing = resolveTreeSpacingCm(t, encyclopedia, config, placedTrees);
                                  const dir = getCompassDirection(Number(t.positionX) || 0, Number(t.positionY) || 0);
                                  return (
                                    <button
                                      key={`list-tree-${t.id}`}
                                      type="button"
                                      onClick={() => {
                                        setSurveyTarget(null);
                                        setIsAddingTree(false);
                                        setIsEditingTree(false);
                                        setSelectedTreeId(t.id);
                                        centerOnTree(t);
                                      }}
                                      className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 hover:bg-emerald-50/60 transition-colors cursor-pointer"
                                      title="Sélectionner et centrer le plan sur cet arbre"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                        <span
                                          className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 border border-white shadow-2xs"
                                          style={{ backgroundColor: cColor }}
                                        >
                                          {isEmoji(encEntry?.icon || '') ? (
                                            <span className="text-xs leading-none">{encEntry?.icon}</span>
                                          ) : (
                                            <SpIcon className="w-3 h-3 text-white" />
                                          )}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                          <div className="text-xs font-semibold text-stone-900 truncate flex items-center gap-1">
                                            <span className="truncate">{t.species}</span>
                                            {t.isLocked && <Lock className="w-2.5 h-2.5 text-amber-600 shrink-0" />}
                                          </div>
                                          <div className="text-[10.5px] text-stone-500 truncate">
                                            {t.variety || 'Sans variété'} · Ø {formatMetersLabel(spacing)} · {dir.short}
                                          </div>
                                        </div>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                        {((onPlanTypeFilter === 'structures' && sortedStructuresList.length === 0) ||
                          (onPlanTypeFilter === 'trees' && sortedTreesList.length === 0) ||
                          (onPlanTypeFilter === 'all' &&
                            sortedStructuresList.length === 0 &&
                            sortedTreesList.length === 0)) && (
                          <div className="p-5 text-center text-xs text-stone-500 italic">
                            Aucun élément ne correspond à « {onPlanSearch} ».
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                <div className="p-3 bg-stone-50 border-t border-stone-100 space-y-2">
                  <p className="text-[11px] text-stone-500 text-center">
                    Cliquez sur un arbre existant du plan pour consulter sa fiche, ou ajoutez de nouvelles variétés dans le Catalogue.
                  </p>
                  {setCurrentView && (
                    <button
                      type="button"
                      onClick={() => setCurrentView('encyclopedia')}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Ouvrir le Catalogue des Plantes</span>
                    </button>
                  )}
                </div>
              </div>
              );
            })()}
              </>
            )}
          </div>
        </div>

        {/* Planned Trees (Wishlist) */}
        {plannedTrees.length > 0 && (
          <div className="bg-amber-50 p-6 rounded-2xl shadow-sm border border-amber-200/60 mb-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif text-xl font-medium text-amber-900 flex items-center gap-2">
                <List className="w-5 h-5 text-amber-600" />
                Projets de plantation
              </h3>
              <div className="text-[10px] font-bold text-amber-600/60 uppercase tracking-widest">En attente</div>
            </div>
            <p className="text-sm text-amber-700/80 mb-4">Ces arbres ont été planifiés depuis le calendrier des récoltes. Cliquez sur "Placer" pour les ajouter au verger.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {plannedTrees.map(tree => {
                const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim());
                const color = encEntry?.color || '#f59e0b';
                const Icon = ICON_MAP[encEntry?.icon || ''] || Trees;
                
                return (
                  <div key={tree.id} className="flex flex-col bg-white p-4 rounded-2xl border border-amber-100 shadow-sm">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full flex items-center justify-center bg-amber-100 text-amber-600">
                          {isEmoji(encEntry?.icon || '') ? <span className="text-xl">{encEntry?.icon}</span> : <Icon className="w-5 h-5" />}
                        </div>
                        <div>
                          <h4 className="font-medium text-stone-900 leading-tight">{tree.species}</h4>
                          {tree.variety && <p className="text-xs text-stone-500 mt-0.5">{tree.variety}</p>}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => handlePlacePlannedTree(tree)}
                      className="w-full py-2 bg-amber-100 hover:bg-amber-200 text-amber-800 text-sm font-medium rounded-xl transition"
                    >
                      Placer sur le plan
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Recapitulatif & Légende */}
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-stone-200/60">
          <div className="flex items-center justify-between mb-6">
            <h3 className="font-serif text-xl font-medium text-stone-900">Légende et Récapitulatif</h3>
            <div className="text-[10px] font-bold text-stone-400 uppercase tracking-widest">Verger</div>
          </div>
          
          {treesInCurrentTerrain.length === 0 ? (
            <p className="text-sm text-stone-500 italic text-center py-8 bg-stone-50 rounded-xl border border-dashed border-stone-200">Aucun arbre sur ce terrain.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(
                treesInCurrentTerrain.reduce((acc, tree) => {
                  if (!acc[tree.species]) {
                    acc[tree.species] = { species: tree.species, count: 0, varieties: new Set<string>() };
                  }
                  acc[tree.species].count++;
                  if (tree.variety) acc[tree.species].varieties.add(tree.variety);
                  return acc;
                }, {} as Record<string, { species: string, count: number, varieties: Set<string> }>)
              ).map(([species, data]: [string, any]) => {
                const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (species || '').toLowerCase().trim());
                const color = encEntry?.color || '#10b981';
                const Icon = ICON_MAP[encEntry?.icon || ''] || Trees;
                
                return (
                  <div key={species} className="flex items-center gap-4 bg-stone-50/50 p-4 rounded-2xl border border-stone-100 shadow-sm transition-all hover:shadow-md hover:bg-white">
                    <div 
                      className="w-12 h-12 rounded-full flex items-center justify-center shadow-inner shrink-0" 
                      style={{ 
                        background: `radial-gradient(circle at 30% 30%, ${color}, ${color}dd)`,
                        boxShadow: `0 4px 6px ${color}30`
                      }}
                    >
                      {isEmoji(encEntry?.icon || '') ? (
                        <span className="text-2xl">{encEntry?.icon}</span>
                      ) : (
                        <Icon className="w-6 h-6 text-white drop-shadow-sm" />
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-stone-900 font-bold text-base leading-tight truncate">{species}</span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-emerald-600 text-xs font-bold bg-emerald-50 px-2 py-0.5 rounded-full">{data.count} arbre{data.count > 1 ? 's' : ''}</span>
                        {data.varieties.size > 0 && (
                          <span className="text-stone-400 text-[10px] font-medium truncate italic">
                            {Array.from(data.varieties).slice(0, 2).join(', ')}{data.varieties.size > 2 ? '...' : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </div>
      ) : (
        <div className="space-y-6" id="orchard-list-print-area">
          {/* Summary Stats Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 print:hidden">
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200/70 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-100">
                <Trees className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-serif font-bold text-stone-900">{fruitTreeCatalog.length}</div>
                <div className="text-xs font-medium text-stone-500">Espèces fruitières au catalogue</div>
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200/70 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 border border-amber-100">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-serif font-bold text-stone-900">{totalCatalogVarieties}</div>
                <div className="text-xs font-medium text-stone-500">Variétés répertoriées</div>
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200/70 flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0 border border-blue-100">
                <MapPin className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-serif font-bold text-stone-900">{treesInCurrentTerrain.length}</div>
                <div className="text-xs font-medium text-stone-500">Arbres sur {selectedTerrain?.value || 'ce terrain'}</div>
              </div>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="bg-white p-4 rounded-2xl shadow-sm border border-stone-200/70 flex flex-wrap items-center justify-between gap-4 print:hidden">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  placeholder="Rechercher une espèce (ex: Pommier, Cerisier...) ou une variété..."
                  className="w-full pl-10 pr-8 py-2 bg-stone-50 rounded-xl border border-stone-200 text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition-all"
                />
                {listSearch && (
                  <button
                    onClick={() => setListSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200">
                <button
                  onClick={() => setListFilterStatus('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    listFilterStatus === 'all'
                      ? 'bg-white text-emerald-700 shadow-xs font-semibold'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  Tous ({fruitTreeCatalog.length})
                </button>
                <button
                  onClick={() => setListFilterStatus('placed')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                    listFilterStatus === 'placed'
                      ? 'bg-white text-emerald-700 shadow-xs font-semibold'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  Sur le plan ({speciesOnPlanCount})
                </button>
                <button
                  onClick={() => setListFilterStatus('unplaced')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                    listFilterStatus === 'unplaced'
                      ? 'bg-white text-emerald-700 shadow-xs font-semibold'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <MapPinOff className="w-3.5 h-3.5 text-stone-400" />
                  Non placés ({speciesNotOnPlanCount})
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {setCurrentView && (
                <button
                  onClick={() => setCurrentView('encyclopedia')}
                  className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="Ouvrir le catalogue des plantes pour gérer les fiches"
                >
                  <BookOpen className="w-4 h-4 text-emerald-600" />
                  <span>Catalogue des Plantes</span>
                  <ExternalLink className="w-3 h-3 text-emerald-600/70" />
                </button>
              )}

              <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200">
                <button
                  onClick={() => setListLayout('catalog')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                    listLayout === 'catalog' ? 'bg-white text-emerald-700 shadow-xs font-semibold' : 'text-stone-600 hover:text-stone-900'
                  }`}
                  title="Vue fiches catalogue"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Fiches</span>
                </button>
                <button
                  onClick={() => setListLayout('table')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                    listLayout === 'table' ? 'bg-white text-emerald-700 shadow-xs font-semibold' : 'text-stone-600 hover:text-stone-900'
                  }`}
                  title="Vue tableau d'inventaire"
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Tableau</span>
                </button>
              </div>
            </div>
          </div>

          {unlinkedTreesInTerrain.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap print:hidden">
              <div className="flex items-center gap-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>{unlinkedTreesInTerrain.length} arbre{unlinkedTreesInTerrain.length > 1 ? 's' : ''}</strong> sur ce terrain proviennent d'une ancienne fiche ou ne sont pas encore rattachés à une variété du Catalogue des Plantes.
                </span>
              </div>
              <button
                type="button"
                onClick={selectNextUnlinkedTree}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <span>Vérifier & rattacher sur le plan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Catalog Layout: Rich Species Cards with Variety Trees & Badges */}
          {listLayout === 'catalog' ? (
            filteredCatalogSpecies.length === 0 ? (
              <div className="bg-white rounded-2xl p-12 text-center border border-stone-200 shadow-sm">
                <Trees className="w-12 h-12 text-stone-300 mx-auto mb-3" />
                <h3 className="text-lg font-medium text-stone-800 mb-1">Aucun arbre fruitier trouvé</h3>
                <p className="text-sm text-stone-500 max-w-md mx-auto mb-4">
                  {listSearch 
                    ? `Aucun résultat pour "${listSearch}". Essayez un autre terme de recherche.`
                    : 'Aucun arbre fruitier ne correspond aux filtres sélectionnés.'}
                </p>
                {listSearch && (
                  <button
                    onClick={() => setListSearch('')}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-medium transition-colors"
                  >
                    Effacer la recherche
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {filteredCatalogSpecies.map((species) => {
                  const varieties = getVarietiesForSpecies(species.name);
                  const speciesPlacedTrees = treesInCurrentTerrain.filter((t: any) => 
                    (t.species || '').toLowerCase().trim() === species.name.toLowerCase().trim()
                  );
                  const isPlacedOnTerrain = speciesPlacedTrees.length > 0;
                  const Icon = ICON_MAP[species.icon] || Trees;
                  const isExpanded = expandedSpecies[species.name] !== false; // Default expanded

                  return (
                    <div 
                      key={species.id || species.name}
                      className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden transition-all hover:border-stone-300"
                    >
                      {/* Species Header */}
                      <div className="p-5 flex items-center justify-between flex-wrap gap-4 border-b border-stone-100 bg-stone-50/50">
                        <div className="flex items-center gap-3.5">
                          <div 
                            className="w-12 h-12 rounded-2xl flex items-center justify-center shadow-inner shrink-0"
                            style={{ 
                              background: `radial-gradient(circle at 30% 30%, ${species.color}, ${species.color}dd)`,
                              boxShadow: `0 4px 6px ${species.color}30`
                            }}
                          >
                            {isEmoji(species.icon) ? (
                              <span className="text-2xl">{species.icon}</span>
                            ) : (
                              <Icon className="w-6 h-6 text-white drop-shadow-sm" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-serif text-lg font-bold text-stone-900">{species.name}</h3>
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-stone-100 text-stone-600 border border-stone-200">
                                {species.category}
                              </span>
                              {species.spacing && (
                                <span className="text-[11px] text-stone-400 font-medium">
                                  Envergure: {species.spacing}cm
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              {isPlacedOnTerrain ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                                  {speciesPlacedTrees.length} arbre{speciesPlacedTrees.length > 1 ? 's' : ''} sur le plan
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-500 border border-stone-200">
                                  <MapPinOff className="w-3.5 h-3.5 text-stone-400" />
                                  Non placé sur ce terrain
                                </span>
                              )}
                              <span className="text-xs text-stone-400">
                                • {varieties.length} variété{varieties.length > 1 ? 's' : ''} répertoriée{varieties.length > 1 ? 's' : ''}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleStartPlaceTreeOnPlan(species)}
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
                            title={`Placer un exemplaire de ${species.name} sur le plan`}
                          >
                            <Plus className="w-4 h-4" />
                            <span>Placer sur le plan</span>
                          </button>
                          
                          <button
                            onClick={() => setExpandedSpecies(prev => ({ ...prev, [species.name]: !isExpanded }))}
                            className="p-2 hover:bg-stone-200/60 rounded-xl text-stone-400 hover:text-stone-600 transition-colors cursor-pointer"
                            title={isExpanded ? "Replier les variétés" : "Déplier les variétés"}
                          >
                            {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                          </button>
                        </div>
                      </div>

                      {/* Species Varieties & Placed Instances */}
                      {isExpanded && (
                        <div className="p-5 space-y-4">
                          {varieties.length === 0 ? (
                            <div className="bg-stone-50 rounded-xl p-4 border border-stone-200/60 text-center">
                              <p className="text-sm text-stone-500 mb-2">Aucune variété spécifique cataloguée pour cette espèce.</p>
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  onClick={() => handleStartPlaceTreeOnPlan(species)}
                                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Placer sans variété spécifique
                                </button>
                                {setCurrentView && (
                                  <button
                                    onClick={() => setCurrentView('encyclopedia')}
                                    className="px-3 py-1.5 bg-white hover:bg-stone-50 text-stone-600 border border-stone-200 rounded-lg text-xs font-medium transition-all cursor-pointer"
                                  >
                                    Ajouter des variétés dans le catalogue
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {(() => {
                                const spCatalogVars = getCatalogVarietyObjectsForSpecies(species.name);
                                return varieties.map((variety) => {
                                  const varietyPlacedTrees = speciesPlacedTrees.filter((t: any) => 
                                    (t.variety || '').toLowerCase().trim() === variety.toLowerCase().trim()
                                  );
                                  const varietyCount = varietyPlacedTrees.length;
                                  const varObj = spCatalogVars.find(
                                    (v: any) => (v.value || '').toLowerCase().trim() === variety.toLowerCase().trim()
                                  );
                                  const varSpacings = varObj
                                    ? getVarietyEffectiveSpacings({
                                        speciesSpacing: species.spacing,
                                        variety: varObj,
                                        config,
                                      })
                                    : [];
                                  const displayVarSpacing = varSpacings.length > 0
                                    ? varSpacings.map(s => `${s}cm`).join(' / ')
                                    : null;

                                  return (
                                    <div 
                                      key={variety}
                                      className={`p-4 rounded-xl border transition-all ${
                                        varietyCount > 0 
                                          ? 'bg-emerald-50/40 border-emerald-200/80 shadow-xs' 
                                          : 'bg-stone-50/50 border-stone-200/70 hover:bg-stone-50'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2 mb-2">
                                        <div>
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-semibold text-stone-900 text-sm">{variety}</span>
                                            {varietyCount > 0 ? (
                                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                                <MapPin className="w-3 h-3 text-emerald-600" />
                                                {varietyCount} sur le plan
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-stone-100 text-stone-400 border border-stone-200">
                                                <MapPinOff className="w-2.5 h-2.5" />
                                                Non placé
                                              </span>
                                            )}
                                            {displayVarSpacing && (
                                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-sky-50 text-sky-800 border border-sky-200/80">
                                                Ø {displayVarSpacing}
                                              </span>
                                            )}
                                          </div>
                                          <div className="text-[11px] text-stone-500 mt-0.5">
                                            {varietyCount > 0 
                                              ? `${varietyCount} exemplaire${varietyCount > 1 ? 's' : ''} planté${varietyCount > 1 ? 's' : ''} sur ce terrain`
                                              : 'Prêt à être ajouté au plan'}
                                          </div>
                                        </div>

                                        <button
                                          onClick={() => handleStartPlaceTreeOnPlan(species, variety, varObj?.id)}
                                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center gap-1 transition-all shrink-0 cursor-pointer"
                                          title={`Ajouter un exemplaire de ${variety} sur le plan`}
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                          <span>+ Placer</span>
                                        </button>
                                      </div>

                                      {/* Sublist of placed trees for this variety */}
                                      {varietyPlacedTrees.length > 0 && (
                                        <div className="mt-3 pt-2 border-t border-emerald-200/60 space-y-1.5">
                                          <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                                            Emplacement{varietyPlacedTrees.length > 1 ? 's' : ''} :
                                          </div>
                                          {varietyPlacedTrees.map((tree, idx) => {
                                            const catalogTreeSpacing = resolveTreeSpacingCm(tree, encyclopedia, config, placedTrees);
                                            return (
                                            <div 
                                              key={tree.id}
                                              className="bg-white/80 p-2 rounded-lg border border-emerald-100 flex items-center justify-between text-xs gap-2"
                                            >
                                              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                                <span className="font-mono text-emerald-700 font-bold">#{idx + 1}</span>
                                                <span className="text-stone-600 truncate font-mono text-[11px]">
                                                  X: {tree.positionX}cm, Y: {tree.positionY}cm
                                                </span>
                                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded text-sky-700 bg-sky-50">
                                                  Ø {catalogTreeSpacing} cm
                                                </span>
                                                {tree.rootstock && (
                                                  <span className="text-[10px] text-emerald-800 truncate max-w-[140px]">
                                                    {tree.rootstock}
                                                  </span>
                                                )}
                                                {tree.datePlanted && (
                                                  <span className="text-stone-400 text-[10px] hidden sm:inline">
                                                    ({new Date(tree.datePlanted).toLocaleDateString()})
                                                  </span>
                                                )}
                                              </div>

                                            <div className="flex items-center gap-1 shrink-0">
                                              <button
                                                onClick={() => handleLocateTreeOnPlan(tree)}
                                                className="p-1 hover:bg-emerald-100 text-emerald-700 rounded-md transition-colors"
                                                title="Voir et centrer sur le plan"
                                              >
                                                <MapPin className="w-3.5 h-3.5" />
                                              </button>
                                              {!isReadOnly && (
                                              <button
                                                onClick={() => handleEditTreeFromList(tree)}
                                                className="p-1 hover:bg-stone-100 text-stone-600 rounded-md transition-colors"
                                                title="Modifier cet arbre"
                                              >
                                                <Edit2 className="w-3.5 h-3.5" />
                                              </button>
                                              )}
                                              {!isReadOnly && (
                                              <button
                                                onClick={() => {
                                                  setConfirmState({
                                                    isOpen: true,
                                                    title: "Supprimer l'arbre",
                                                    message: `Voulez-vous vraiment supprimer cet exemplaire de ${tree.species} (${tree.variety || 'Sans variété'}) ?`,
                                                    isDanger: true,
                                                    onConfirm: async () => {
                                                      await fb.delete("trees", tree.id);
                                                    }
                                                  });
                                                }}
                                                className="p-1 hover:bg-red-50 text-stone-400 hover:text-red-600 rounded-md transition-colors"
                                                title="Supprimer du verger"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                              )}
                                            </div>
                                            </div>
                                            );
                                          })}
                                        </div>
                                    )}
                                  </div>
                                );
                              });
                            })()}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            /* Table Layout: Printable Table View */
            <div className="bg-white rounded-2xl shadow-sm border border-stone-200/60 overflow-hidden">
              <div className="p-4 border-b border-stone-100 bg-stone-50 flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-stone-900 text-sm">Inventaire du Verger : {selectedTerrain?.value}</h3>
                  <p className="text-xs text-stone-500">{treesInCurrentTerrain.length} arbre(s) planté(s)</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50/80 border-b border-stone-200">
                      <th className="px-6 py-4 text-xs font-semibold text-stone-500 uppercase tracking-wider">Espèce</th>
                      <th className="px-6 py-4 text-xs font-semibold text-stone-500 uppercase tracking-wider">Variété</th>
                      <th className="px-6 py-4 text-xs font-semibold text-stone-500 uppercase tracking-wider">Date de plantation</th>
                      <th className="px-6 py-4 text-xs font-semibold text-stone-500 uppercase tracking-wider">Position</th>
                      <th className="px-6 py-4 text-xs font-semibold text-stone-500 uppercase tracking-wider text-right print:hidden">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {treesInCurrentTerrain.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-stone-400 text-sm italic">
                          Aucun arbre placé sur ce terrain pour le moment.
                        </td>
                      </tr>
                    ) : (
                      treesInCurrentTerrain
                        .sort((a, b) => (a.species || '').localeCompare(b.species || ''))
                        .map(tree => {
                          const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim());
                          const color = encEntry?.color || tree.color || '#10b981';
                          const Icon = ICON_MAP[encEntry?.icon || tree.icon || ''] || Trees;

                          return (
                            <tr key={tree.id} className="hover:bg-stone-50/80 transition-colors group">
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-3">
                                  <div 
                                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                                    style={{ backgroundColor: `${color}25`, border: `1.5px solid ${color}` }}
                                  >
                                    {isEmoji(encEntry?.icon || tree.icon) ? (
                                      <span className="text-sm">{encEntry?.icon || tree.icon}</span>
                                    ) : (
                                      <Icon className="w-4 h-4" style={{ color }} />
                                    )}
                                  </div>
                                  <span className="font-semibold text-stone-900">{tree.species}</span>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-medium text-stone-700">{tree.variety || 'Variété non spécifiée'}</span>
                                  {getTreeCatalogLinkInfo(tree).status === 'catalog' ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                      Catalogue
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleLocateTreeOnPlan(tree)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                                      title={getTreeCatalogLinkInfo(tree).reason}
                                    >
                                      <AlertTriangle className="w-2.5 h-2.5" />
                                      Ancienne fiche
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <span className="text-sm text-stone-600">
                                  {tree.datePlanted ? new Date(tree.datePlanted).toLocaleDateString() : '-'}
                                </span>
                              </td>
                              <td className="px-6 py-4">
                                <span className="text-xs font-mono font-medium bg-stone-100 text-stone-700 px-2 py-1 rounded-md">
                                  {tree.positionX}cm, {tree.positionY}cm
                                </span>
                              </td>
                              <td className="px-6 py-4 text-right print:hidden">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    onClick={() => handleLocateTreeOnPlan(tree)}
                                    className="p-1.5 hover:bg-emerald-50 text-emerald-700 rounded-lg transition-colors"
                                    title="Voir sur le plan"
                                  >
                                    <MapPin className="w-4 h-4" />
                                  </button>
                                  {!isReadOnly && (
                                  <button
                                    onClick={() => handleEditTreeFromList(tree)}
                                    className="p-1.5 hover:bg-stone-100 text-stone-600 rounded-lg transition-colors"
                                    title="Modifier"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                  )}
                                  {!isReadOnly && (
                                  <button
                                    onClick={() => {
                                      setConfirmState({
                                        isOpen: true,
                                        title: "Supprimer l'arbre",
                                        message: `Voulez-vous vraiment supprimer cet exemplaire de ${tree.species} ?`,
                                        isDanger: true,
                                        onConfirm: async () => {
                                          await fb.delete("trees", tree.id);
                                        }
                                      });
                                    }}
                                    className="p-1.5 hover:bg-red-50 text-stone-400 hover:text-red-600 rounded-lg transition-colors"
                                    title="Supprimer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {(() => {
        const activeFollowUpNote = followUpNoteId && selectedTreeDetails?.notes
          ? selectedTreeDetails.notes.find((n: Note) => n.id === followUpNoteId)
          : null;
        if (!activeFollowUpNote || !selectedTreeDetails) return null;
        return (
          <NoteFollowUpModal
            isOpen={true}
            onClose={() => setFollowUpNoteId(null)}
            sourceLabel={`${selectedTreeDetails.species}${selectedTreeDetails.variety ? ` (${selectedTreeDetails.variety})` : ''}`}
            originDate={activeFollowUpNote.date}
            originText={activeFollowUpNote.text || ''}
            updates={activeFollowUpNote.updates || []}
            onSaveUpdates={(nextUpdates) => handleSaveTreeNoteUpdates(activeFollowUpNote.id, nextUpdates)}
            successStatus={activeFollowUpNote.successStatus || 'none'}
            onChangeSuccessStatus={(next) => handleSetTreeNoteSuccess(activeFollowUpNote.id, next)}
          />
        );
      })()}
      <OrchardFieldPrintSheet
        isOpen={showFieldPrintSheet}
        onClose={() => setShowFieldPrintSheet(false)}
        terrainName={selectedTerrain?.value || 'Terrain'}
        terrainGeometry={terrainGeometry}
        placedTrees={placedTrees}
        structures={structuresInCurrentTerrain}
        encyclopedia={encyclopedia || []}
        config={config || []}
        toPlaceItems={fieldToPlaceItems}
      />
      <OrchardPollinationPrintSheet
        isOpen={showPollinationPrintSheet}
        onClose={() => setShowPollinationPrintSheet(false)}
        terrainName={selectedTerrain?.value || 'Terrain'}
        placedTrees={placedTrees}
        config={config || []}
        encyclopedia={encyclopedia || []}
        initialSelectedTreeId={pollinationPrintInitialTreeId}
        initialSelectedSpecies={pollinationPrintInitialSpecies}
      />
      {is3DViewOpen && (
        <React.Suspense
          fallback={
            <div className="fixed inset-0 z-[100] bg-sky-50 flex items-center justify-center text-stone-700 text-sm font-medium">
              Chargement de la balade 3D...
            </div>
          }
        >
          <Orchard3DView
            terrainName={selectedTerrain?.value || 'Verger'}
            terrain={terrainGeometry}
            trees={treesFor3D}
            shadeTrees={shadeTreesInCurrentTerrain}
            structures={structuresInCurrentTerrain}
            borderHedges={borderHedges}
            northAngle={northAngle}
            backgroundImageUrl={activeBgImage || undefined}
            config={config || []}
            encyclopedia={encyclopedia || []}
            isReadOnly={isReadOnly}
            initialPreset={initial3DPreset}
            onUpdateTreeRotations={
              isReadOnly
                ? undefined
                : (updates) => {
                    void Promise.all(
                      updates.map(({ id, rotation }) =>
                        fb.update('trees', id, { rotation })
                      )
                    );
                  }
            }
            onClose={() => setIs3DViewOpen(false)}
          />
        </React.Suspense>
      )}
    </div>
  );
}
