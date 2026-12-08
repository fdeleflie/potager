import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, Tree, Note, NoteUpdate, Structure, ConfigItem, SureCoteRecord } from '../db';
import { useFirebaseData, fb } from '../hooks/useFirebaseData';
import { StructureEditor } from '../components/StructureEditor';
import { 
  Trees, Plus, Map as MapIcon, Image as ImageIcon, Trash2, Edit2, 
  Camera, CheckCircle2, XCircle, Sprout, Leaf, Flower2, Apple, Grape, Carrot, 
  Cherry, Citrus, Wheat, Shrub, Palmtree, TreePine, List, Printer, 
  Home, Square, Save, X, Palette, ZoomIn, ZoomOut, Magnet, Lock, Unlock,
  MousePointer2, MapPin, Grid3X3, Ruler, MapPinOff, Search, Sparkles,
  BookOpen, ChevronDown, ChevronUp, Check, ExternalLink, Filter, Layers, Info, History,
  AlertTriangle, ArrowRight, Link2, Crosshair, Compass, ShieldCheck, ClipboardList, RotateCw
} from 'lucide-react';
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
import { computeVarietySimilarity } from '../utils/varietyUtils';
import { getVarietyPlantings } from '../utils/varietyUtils';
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
  computeAlignmentAndSnap,
  computeDeportedCoteLabels,
  computeProximityAnalysis,
  computeTreeFullSurvey,
  findNearestSnapPoint,
  formatMetersLabel,
  getNearestPointOnStructureEdge,
  getOrchardSnapPoints,
  getRotatedHalfExtents,
  getTerrainBoundsAt,
  getTreeRadiusCm,
  solveSurveyPosition,
} from '../utils/orchardGeometry';

export function Orchard({ setCurrentView }: { setCurrentView?: (view: string) => void } = {}) {
  const { data: config, error: configError } = useFirebaseData<any>('config');
  const terrains = useMemo(() => {
    return (config || []).filter((t:any) => t.type === 'terrain').sort((a:any, b:any) => String(a.value).localeCompare(String(b.value), undefined, { numeric: true, sensitivity: 'base' })) || [];
  }, [config]);

  const { data: rawTrees, error: treesError } = useFirebaseData<any>('trees');
  const trees = rawTrees;
  const { data: structures, error: structuresError } = useFirebaseData<any>('structures');
  const { data: encyclopedia, error: encError } = useFirebaseData<any>('encyclopedia');

  const error = configError || treesError || structuresError || encError;

  const [selectedTerrainId, setSelectedTerrainId] = useState<string>(() => localStorage.getItem('orchard_selected_terrain') || '');
  const [viewMode, setViewMode] = useState<'plan' | 'list'>('plan');
  const [zoom, setZoom] = useState<number>(() => {
    const savedZoom = localStorage.getItem('orchard_zoom');
    return savedZoom ? parseFloat(savedZoom) : 2;
  }); // 1cm = 2px by default
  const [mousePos, setMousePos] = useState<{x: number, y: number} | null>(null);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [alignGuidesEnabled, setAlignGuidesEnabled] = useState<boolean>(true);
  const [isPlanLocked, setIsPlanLocked] = useState<boolean>(true);
  const [toolMode, setToolMode] = useState<'select' | 'add'>('select');
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measureStart, setMeasureStart] = useState<{ x: number; y: number; label?: string } | null>(null);
  const [savedMeasurements, setSavedMeasurements] = useState<SavedMeasurement[]>([]);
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
  const [showSelectedCotes, setShowSelectedCotes] = useState<boolean>(true);
  const [showPollinationLayer, setShowPollinationLayer] = useState<boolean>(false);
  const [pollinationScope, setPollinationScope] = useState<'selected' | 'all'>('selected');
  const [hoveredPollinationId, setHoveredPollinationId] = useState<string | null>(null);
  const [showFieldPrintSheet, setShowFieldPrintSheet] = useState<boolean>(false);
  const [showPollinationPrintSheet, setShowPollinationPrintSheet] = useState<boolean>(false);
  const [pollinationPrintInitialTreeId, setPollinationPrintInitialTreeId] = useState<string | null>(null);
  const [activeEmojiCategory, setActiveEmojiCategory] = useState(GARDEN_EMOJI_CATEGORIES[0].id);
  const [printScale, setPrintScale] = useState<number>(100);
  const containerRef = useRef<HTMLDivElement>(null);
  const planScrollRef = useRef<HTMLDivElement>(null);
  const wasDraggingRef = useRef(false);
  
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

  // List view specific states
  const [listSearch, setListSearch] = useState('');
  const [listFilterStatus, setListFilterStatus] = useState<'all' | 'placed' | 'unplaced'>('all');
  const [listLayout, setListLayout] = useState<'catalog' | 'table'>('catalog');
  const [expandedSpecies, setExpandedSpecies] = useState<Record<string, boolean>>({});

  const [isAddingStructure, setIsAddingStructure] = useState(false);
  const [structurePlacementMode, setStructurePlacementMode] = useState<'point' | 'twoPoints'>('point');
  const [structureLineStart, setStructureLineStart] = useState<{ x: number; y: number } | null>(null);
  const [redrawingStructureId, setRedrawingStructureId] = useState<string | null>(null);
  const [newStructure, setNewStructure] = useState<{ name: string, type: string, color: string, width: number, height: number, rotation: number, icon?: string }>({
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
  const structuresInCurrentTerrain = useMemo(() => {
    const filtered = structures?.filter(s => s.terrainId === selectedTerrainId) || [];
    return Array.from(new Map<string, any>(filtered.map(s => [s.id, s])).values());
  }, [structures, selectedTerrainId]);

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
    datePlanted?: string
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
    const resolvedDate =
      datePlanted ||
      varPlantings.find((p) => p.datePlanted)?.datePlanted ||
      resolvedVarObj?.attributes?.datePlanted ||
      '';

    const defaultX = Math.round((selectedTerrain?.attributes?.width || 800) / 2);
    const defaultY = Math.round((selectedTerrain?.attributes?.height || 600) / 2);

    setNewTree({
      species: speciesData.name,
      variety: resolvedVarObj?.value || varietyName,
      encyclopediaId: speciesData.encyclopediaId || undefined,
      varietyId: resolvedVarObj?.id || varietyId || undefined,
      datePlanted: resolvedDate,
      color: speciesData.color || '#10b981',
      icon: speciesData.icon || 'Trees',
      spacing: speciesData.spacing || 200,
      positionX: defaultX,
      positionY: defaultY
    });

    const displayVar = resolvedVarObj?.value || varietyName;
    setPendingPlacementNotice(`🌿 Vous placez "${speciesData.name}${displayVar ? ` (${displayVar})` : ''}". Cliquez sur le terrain pour fixer son emplacement.`);
  };

  const handleLocateTreeOnPlan = (tree: any) => {
    setSelectedTreeId(tree.id);
    setViewMode('plan');
    setToolMode('select');
    if (containerRef.current && containerRef.current.parentElement) {
      const parent = containerRef.current.parentElement;
      const targetLeft = (tree.positionX * zoom) - (parent.clientWidth / 2);
      const targetTop = (tree.positionY * zoom) - (parent.clientHeight / 2);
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
    setEditTreeData({
      ...tree,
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

  // Persist zoom
  useEffect(() => {
    localStorage.setItem('orchard_zoom', zoom.toString());
  }, [zoom]);

  useEffect(() => {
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

  const surveyTreeOptions = useMemo(
    () =>
      placedTrees
        .filter((t: any) => t.id !== surveyExcludedId)
        .map((t: any) => ({
          id: t.id,
          label: `${t.species}${t.variety ? ` (${t.variety})` : ''}`,
          x: Number(t.positionX),
          y: Number(t.positionY),
        })),
    [placedTrees, surveyExcludedId]
  );

  const surveyStructureOptions = useMemo(
    () =>
      structuresInCurrentTerrain
        .filter((s: any) => s.id !== surveyExcludedId && s.positions?.[0])
        .map((s: any) => ({
          id: s.id,
          label: s.name || 'Repère',
          x: Number(s.positions[0].x),
          y: Number(s.positions[0].y),
          width: Number(s.width) || 200,
          height: Number(s.height) || 200,
          rotation: Number(s.rotation) || 0,
          isLandmark: s.type === 'landmark',
        })),
    [structuresInCurrentTerrain, surveyExcludedId]
  );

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
    const radius = getTreeRadiusCm(treeObj, encyclopedia);
    return computeTreeFullSurvey(
      pos.x,
      pos.y,
      radius,
      terrainGeometry,
      placedTrees,
      structuresInCurrentTerrain,
      encyclopedia,
      treeId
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
      await fb.add('structures', {
        id: uuidv4(),
        terrainId: selectedTerrainId,
        name:
          newStructure.name ||
          (newStructure.type === 'landmark'
            ? 'Repère'
            : newStructure.type === 'fence'
              ? 'Clôture'
              : 'Élément fixe'),
        type: newStructure.type,
        positions: [{ x, y }],
        width: newStructure.width,
        height: newStructure.height,
        rotation: newStructure.type === 'landmark' ? 0 : (Number(newStructure.rotation) || 0),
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

  const commitMeasurePoint = (pt: { x: number; y: number; label?: string }) => {
    if (!measureStart) {
      setMeasureStart(pt);
    } else {
      if (Math.hypot(pt.x - measureStart.x, pt.y - measureStart.y) >= 1) {
        persistMeasurements([
          ...savedMeasurements,
          { id: uuidv4(), start: measureStart, end: pt },
        ]);
      }
      setMeasureStart(null);
    }
  };

  const handleCanvasClick = async (e: React.MouseEvent) => {
    if (!selectedTerrainId || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    
    const rawCmX = clickX / zoom;
    const rawCmY = clickY / zoom;

    if (isMeasuring) {
      const snapTarget = findNearestSnapPoint(
        rawCmX,
        rawCmY,
        snapPoints,
        Math.max(18, 22 / Math.max(0.1, zoom))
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

    const isTwoPointStructureDraw =
      Boolean(redrawingStructureId) ||
      (isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints');

    if (isTwoPointStructureDraw) {
      const snapTarget = findNearestSnapPoint(
        rawCmX,
        rawCmY,
        snapPoints,
        Math.max(16, 20 / Math.max(0.1, zoom)),
        redrawingStructureId || undefined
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
        return;
      }

      const dx = ptX - structureLineStart.x;
      const dy = ptY - structureLineStart.y;
      const len = Math.round(Math.hypot(dx, dy));
      if (len < 5) return;

      const cx = Math.round((structureLineStart.x + ptX) / 2);
      const cy = Math.round((structureLineStart.y + ptY) / 2);
      const angleDeg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10;

      if (redrawingStructureId) {
        await fb.update('structures', redrawingStructureId, {
          positions: [{ x: cx, y: cy }],
          width: len,
          rotation: angleDeg,
        });
        setRedrawingStructureId(null);
        setStructureLineStart(null);
        setActiveSnapTarget(null);
        setMousePos(null);
        return;
      }

      await fb.add('structures', {
        id: uuidv4(),
        terrainId: selectedTerrainId,
        name:
          newStructure.name ||
          (newStructure.type === 'fence' ? 'Clôture' : 'Élément fixe'),
        type: newStructure.type,
        positions: [{ x: cx, y: cy }],
        width: len,
        height: Math.max(5, Number(newStructure.height) || 15),
        rotation: angleDeg,
        color: newStructure.color,
        icon: newStructure.icon,
      } as any);
      setIsAddingStructure(false);
      setStructureLineStart(null);
      setActiveSnapTarget(null);
      setMousePos(null);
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
      await fb.add("structures", {
        id: uuidv4(),
        terrainId: selectedTerrainId,
        name:
          newStructure.name ||
          (newStructure.type === 'landmark'
            ? 'Repère'
            : newStructure.type === 'fence'
              ? 'Clôture'
              : 'Élément fixe'),
        type: newStructure.type,
        positions: [{ x: cmX, y: cmY }],
        width: newStructure.width,
        height: newStructure.height,
        rotation: newStructure.type === 'landmark' ? 0 : (Number(newStructure.rotation) || 0),
        color: newStructure.color,
        icon: newStructure.icon
      } as any);
      setIsAddingStructure(false);
      setStructureLineStart(null);
      setMousePos(null);
      return;
    }

    if (isMovingTree && selectedTreeId) {
      await fb.update("trees", selectedTreeId, { positionX: cmX, positionY: cmY, status: 'planted', terrainId: selectedTerrainId, sureCotes: [] });
      setIsMovingTree(false);
      return;
    }

    if (isCopyingTree && selectedTreeId) {
      const sourceTree = treesInCurrentTerrain.find(t => t.id === selectedTreeId);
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
      setIsCopyingTree(false);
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
      const pointerX = e.clientX - rect.left;
      const pointerY = e.clientY - rect.top;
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

  const openPollinationPrint = (treeId?: string | null) => {
    setPollinationPrintInitialTreeId(treeId ?? null);
    setShowPollinationPrintSheet(true);
  };

  const zoomToFit = () => {
    if (!containerRef.current || !selectedTerrain) return;
    const container = containerRef.current.parentElement;
    if (!container) return;
    
    const containerRect = container.getBoundingClientRect();
    
    let terrainWidth = selectedTerrain.attributes?.width || 1000;
    let terrainHeight = selectedTerrain.attributes?.height || 1000;

    if (selectedTerrain.attributes?.shape === 'polygon' && Array.isArray(selectedTerrain.attributes.points)) {
      terrainWidth = Math.max(...selectedTerrain.attributes.points.map((p: any) => p.x), 0) || 1000;
      terrainHeight = Math.max(...selectedTerrain.attributes.points.map((p: any) => p.y), 0) || 1000;
    }
    
    const padding = 60;
    const availableWidth = Math.max(200, containerRect.width - padding);
    const availableHeight = Math.max(200, containerRect.height - padding);
    
    const zoomX = availableWidth / terrainWidth;
    const zoomY = availableHeight / terrainHeight;
    
    const optimalZoom = Math.min(zoomX, zoomY);
    setZoom(Math.max(0.05, Math.min(5, optimalZoom)));
  };

  const centerOnOrchardContent = () => {
    const parent = containerRef.current?.parentElement;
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
    const fitZoom = Math.max(0.08, Math.min(2, Math.min((rect.width - 40) / contentW, (rect.height - 40) / contentH)));
    setZoom(fitZoom);
    requestAnimationFrame(() => {
      const centerX = ((minX + maxX) / 2) * fitZoom;
      const centerY = ((minY + maxY) / 2) * fitZoom;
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
      const r = getTreeRadiusCm(tree, encyclopedia);
      return { kind: 'tree' as const, excludeId: draggingTreeId, radiusX: r, radiusY: r };
    }
    if (draggingStructureId) {
      const structure = structures?.find(s => s.id === draggingStructureId);
      const { halfW, halfH } =
        structure?.type === 'landmark'
          ? { halfW: 0, halfH: 0 }
          : getRotatedHalfExtents(
              Number(structure?.width) || 200,
              Number(structure?.height) || 200,
              Number(structure?.rotation) || 0
            );
      return {
        kind: 'structure' as const,
        excludeId: draggingStructureId,
        radiusX: halfW,
        radiusY: halfH,
      };
    }
    if (isAddingStructure) {
      const { halfW, halfH } =
        newStructure.type === 'landmark'
          ? { halfW: 0, halfH: 0 }
          : getRotatedHalfExtents(
              Number(newStructure.width) || 200,
              Number(newStructure.height) || 200,
              Number(newStructure.rotation) || 0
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
    const r = getTreeRadiusCm(treeRef, encyclopedia);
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
    if (draggingTreeId || draggingStructureId || isAddingStructure || redrawingStructureId || isAddingTree || isMovingTree || isCopyingTree) {
      const scrollThreshold = 50;
      const scrollSpeed = 10;
      const parent = containerRef.current.parentElement;
      if (parent) {
        const parentRect = parent.getBoundingClientRect();
        if (e.clientX < parentRect.left + scrollThreshold) parent.scrollLeft -= scrollSpeed;
        if (e.clientX > parentRect.right - scrollThreshold) parent.scrollLeft += scrollSpeed;
        if (e.clientY < parentRect.top + scrollThreshold) parent.scrollTop -= scrollSpeed;
        if (e.clientY > parentRect.bottom - scrollThreshold) parent.scrollTop += scrollSpeed;
      }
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

    if (draggingStructureId && dragStartMousePos) {
      const dist = Math.sqrt(Math.pow(mouseX - dragStartMousePos.x, 2) + Math.pow(mouseY - dragStartMousePos.y, 2));
      if (!isActuallyDragging && dist > 5) {
        setIsActuallyDragging(true);
      }
      
      if (isActuallyDragging || dist > 5) {
        const rawCmX = (mouseX - dragOffset.x) / zoom;
        const rawCmY = (mouseY - dragOffset.y) / zoom;
        const cmX = snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX);
        const cmY = snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY);
        setActiveSnapTarget(null);
        setActiveAlignGuides([]);
        setMousePos({
          x: cmX * zoom,
          y: cmY * zoom
        });
      }
      return;
    }

    if (isMeasuring) {
      const rawCmX = mouseX / zoom;
      const rawCmY = mouseY / zoom;
      const snapTarget = findNearestSnapPoint(
        rawCmX,
        rawCmY,
        snapPoints,
        Math.max(18, 22 / Math.max(0.1, zoom))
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

    if (toolMode === 'add' || isAddingTree || isAddingStructure || redrawingStructureId || isMovingTree || isCopyingTree) {
      const rawCmX = mouseX / zoom;
      const rawCmY = mouseY / zoom;
      const isTwoPointDraw =
        Boolean(redrawingStructureId) ||
        (isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints');

      if (isTwoPointDraw) {
        const snapTarget = findNearestSnapPoint(
          rawCmX,
          rawCmY,
          snapPoints,
          Math.max(16, 20 / Math.max(0.1, zoom)),
          redrawingStructureId || undefined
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

    if (draggingStructureId && containerRef.current) {
      if (isActuallyDragging) {
        const rect = containerRef.current.getBoundingClientRect();
        let cmX = Math.round((e.clientX - rect.left - dragOffset.x) / zoom);
        let cmY = Math.round((e.clientY - rect.top - dragOffset.y) / zoom);
        
        if (snapToGrid) {
          cmX = Math.round(cmX / snapStep) * snapStep;
          cmY = Math.round(cmY / snapStep) * snapStep;
        }

        await fb.update("structures", draggingStructureId, {
          positions: [{ x: cmX, y: cmY }]
        });
      }
      setDraggingStructureId(null);
      setIsActuallyDragging(false);
      setDragStartMousePos(null);
      setMousePos(null);
      setActiveAlignGuides([]);
      return;
    }
    
    setIsActuallyDragging(false);
    setDragStartMousePos(null);
  };

  const handleMouseLeave = () => {
    setMousePos(null);
    setActiveSnapTarget(null);
    setActiveAlignGuides([]);
    setDraggingStructureId(null);
    setDraggingTreeId(null);
    setIsActuallyDragging(false);
    setDragStartMousePos(null);
  };

  const handleTreeMouseDown = (e: React.MouseEvent, treeId: string) => {
    e.stopPropagation();
    if (isMeasuring || isMovingTree || isCopyingTree || isAddingStructure || Boolean(redrawingStructureId)) return;
    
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
    e.stopPropagation();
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
    if (isAddingStructure || Boolean(redrawingStructureId)) {
      return;
    }
    e.stopPropagation();
    if (isMeasuring) {
      if (activeSnapTarget) {
        commitMeasurePoint({ x: activeSnapTarget.x, y: activeSnapTarget.y, label: activeSnapTarget.label });
      } else {
        const structure = structuresInCurrentTerrain.find(s => s.id === structureId);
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
    if (!selectedTerrainId || !newTree.species || newTree.positionX === undefined) return;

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
      spacing: newTree.spacing || (encEntry?.spacing ? parseInt(encEntry.spacing) : 200) || 200,
      isDeleted: false,
      notes: []
    };

    await fb.add("trees", tree);
    setIsAddingTree(false);
    setToolMode('select');
    setPendingPlacementNotice(null);
    setNewTree({});
    setPhotoPreview(null);
    setSelectedTreeId(newId);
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

    await fb.update("trees", id, {
      species: canonicalSpecies,
      variety: canonicalVariety,
      encyclopediaId: encEntry?.id || '',
      varietyId: matchedVarietyObj?.id || '',
      datePlanted: editTreeData.datePlanted,
      comments: editTreeData.comments,
      photo: editTreeData.photo,
      spacing: editTreeData.spacing || 200,
      isLocked: editTreeData.isLocked,
      ...(typeof editTreeData.positionX === 'number' && Number.isFinite(editTreeData.positionX)
        ? { positionX: Math.round(editTreeData.positionX) }
        : {}),
      ...(typeof editTreeData.positionY === 'number' && Number.isFinite(editTreeData.positionY)
        ? { positionY: Math.round(editTreeData.positionY) }
        : {}),
    });

    setEditingTreeId(null);
    setIsEditingTree(false);
    setEditTreeData(null);
    setShowSpeciesCustomization(false);
  };

  const handleDeleteTree = async (id: string) => {
    setConfirmState({
      isOpen: true,
      title: 'Supprimer l\'arbre',
      message: 'Voulez-vous vraiment supprimer cet arbre du verger ?',
      isDanger: true,
      onConfirm: async () => {
        await fb.delete("trees", id);
        setSelectedTreeId(null);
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

  const unlinkedTreesInTerrain = useMemo(
    () => placedTrees.filter((t: any) => getTreeCatalogLinkInfo(t).status !== 'catalog'),
    [placedTrees, encyclopedia, config]
  );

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

  const allPollinationEdges = useMemo(() => {
    if (!showPollinationLayer || pollinationScope !== 'all') return [];
    return analyzeAllOrchardPollination(placedTrees, config, encyclopedia);
  }, [showPollinationLayer, pollinationScope, placedTrees, config, encyclopedia]);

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
      declaredQty: number;
      placedCount: number;
      remainingCount: number;
      datePlanted: string;
      rootstock: string;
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
            const datePlanted =
              plantings.find((p) => p.datePlanted)?.datePlanted ||
              v.attributes?.datePlanted ||
              '';
            const rootstock = plantings.find((p) => p.rootstock)?.rootstock || '';

            items.push({
              key: `${sp.id}_${v.id}`,
              speciesData: sp,
              variety: varName,
              varietyId: v.id,
              declaredQty,
              placedCount,
              remainingCount,
              datePlanted,
              rootstock,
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
      for (let k = 0; k < item.remainingCount; k++) {
        rows.push({
          key: `${item.key}_inst_${k}`,
          code: `P${idx++}`,
          species: item.speciesData.name,
          variety: item.variety,
          rootstock: item.rootstock || undefined,
          spacingCm: item.speciesData.spacing || 200,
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
          spacingCm: Number(t.spacing) || 200,
          source: 'planned',
        });
      });
    return rows;
  }, [remainingToPlaceItems, plannedTrees, selectedTerrainId]);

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

    await fb.update('trees', selectedTreeDetails.id, {
      species: targetSp.name,
      variety: targetVarObj?.value || '',
      encyclopediaId: targetSp.encyclopediaId || targetSp.id || '',
      varietyId: targetVarObj?.id || '',
    });

    setReattachFeedback(
      `Rattachement validé : ${targetSp.name}${targetVarObj?.value ? ` → ${targetVarObj.value}` : ''}`
    );
    setShowReattachPanel(false);
  };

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
    <div className="space-y-6">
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
                            setRedrawingStructureId(structure.id);
                            setStructureLineStart(null);
                          }
                    }
                  />
                );
              })()}
            </div>
          </div>
        </div>
      )}

      <header className="flex justify-between items-center flex-wrap gap-4 print:hidden">
        <div>
          <h1 className="text-3xl font-serif font-medium text-stone-900 flex items-center gap-3">
            <Trees className="w-8 h-8 text-emerald-600" />
            Mon Verger
          </h1>
          <p className="text-stone-500 mt-2">Gérez vos arbres fruitiers et arbustes sur votre terrain.</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-stone-200">
            <Grid3X3 className="w-4 h-4 text-stone-400" />
            <select
              value={gridSize}
              onChange={async (e) => {
                const newSize = Number(e.target.value);
                if (selectedTerrainId) {
                  const updatedAttributes = { ...selectedTerrain.attributes, scale: newSize };
                  await fb.update("config", selectedTerrainId, { attributes: updatedAttributes });
                }
              }}
              className="text-sm border-none bg-transparent outline-none text-stone-600 font-medium cursor-pointer"
            >
              <option value={5}>Grille 5cm</option>
              <option value={10}>Grille 10cm</option>
              <option value={20}>Grille 20cm</option>
              <option value={50}>Grille 50cm</option>
              <option value={100}>Grille 1m</option>
            </select>
          </div>
          <button
            onClick={() => setSnapToGrid(!snapToGrid)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors ${snapToGrid ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-white border-stone-200 text-stone-600'}`}
            title={snapToGrid ? "Magnétisme activé" : "Magnétisme désactivé"}
          >
            <Magnet className="w-4 h-4" />
            <span className="text-sm font-medium hidden sm:inline">Magnétisme</span>
          </button>
          <button
            onClick={() => setIsPlanLocked(!isPlanLocked)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-colors ${isPlanLocked ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-white border-stone-200 text-stone-600'}`}
            title={isPlanLocked ? "Plan verrouillé (clic pour sélectionner uniquement)" : "Plan déverrouillé (glisser-déposer activé)"}
          >
            {isPlanLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            <span className="text-sm font-medium hidden sm:inline">{isPlanLocked ? 'Verrouillé' : 'Édition'}</span>
          </button>

          <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-stone-200">
            <button
              onClick={() => {
                setToolMode('select');
                setIsAddingTree(false);
                setPendingPlacementNotice(null);
              }}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-md transition-colors ${toolMode === 'select' ? 'bg-emerald-600 text-white shadow-sm' : 'text-stone-600 hover:bg-stone-50'}`}
              title="Mode Sélection"
            >
              <MousePointer2 className="w-4 h-4" />
              <span className="text-sm font-medium hidden sm:inline">Sélection</span>
            </button>
            {toolMode === 'add' ? (
              <button
                onClick={() => {
                  setToolMode('select');
                  setIsAddingTree(false);
                  setPendingPlacementNotice(null);
                  setNewTree({});
                }}
                className="flex items-center gap-2 px-3 py-1.5 rounded-md transition-colors bg-amber-500 text-white shadow-sm hover:bg-amber-600"
                title="Annuler le placement en cours"
              >
                <X className="w-4 h-4" />
                <span className="text-sm font-medium hidden sm:inline">Annuler placement</span>
              </button>
            ) : setCurrentView ? (
              <button
                onClick={() => setCurrentView('encyclopedia')}
                className="flex items-center gap-2 px-3 py-1.5 rounded-md transition-colors text-emerald-700 hover:bg-emerald-50 font-medium cursor-pointer"
                title="Ajouter ou choisir un arbre depuis le Catalogue des Plantes (évite les doublons)"
              >
                <BookOpen className="w-4 h-4" />
                <span className="text-sm font-medium hidden sm:inline">Ajouter via Catalogue</span>
              </button>
            ) : null}
          </div>
          <div
            className="flex items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-lg border border-stone-200"
            title="Zoom fin (1% par 1% avec le curseur ou Ctrl + Molette sur le plan ; Maj + clic pour ±1%)"
          >
            <button
              type="button"
              onClick={(e) => stepZoom(-1, e.shiftKey)}
              className="p-1 hover:bg-stone-100 rounded text-stone-600 cursor-pointer"
              title="Zoom arrière fin"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={5}
              max={400}
              step={1}
              value={Math.min(400, Math.max(5, Math.round(zoom * 100)))}
              onChange={(e) => setZoom(Math.max(0.05, Math.min(5, Number(e.target.value) / 100)))}
              className="w-20 sm:w-24 accent-emerald-600 cursor-pointer hidden md:block"
              aria-label="Curseur de zoom fin"
            />
            <div className="flex items-center text-xs font-semibold text-stone-700">
              <input
                type="number"
                min={5}
                max={500}
                step={1}
                value={Math.round(zoom * 100)}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) {
                    setZoom(Math.max(0.05, Math.min(5, val / 100)));
                  }
                }}
                className="w-10 text-right bg-transparent outline-none focus:bg-stone-100 rounded px-0.5 tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                aria-label="Pourcentage de zoom"
              />
              <span>%</span>
            </div>
            <button
              type="button"
              onClick={(e) => stepZoom(1, e.shiftKey)}
              className="p-1 hover:bg-stone-100 rounded text-stone-600 cursor-pointer"
              title="Zoom avant fin"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button 
              type="button"
              onClick={zoomToFit}
              className="p-1 hover:bg-stone-100 rounded text-emerald-600 border border-emerald-100 ml-0.5 cursor-pointer"
              title="Zoom optimal (ajuster au terrain)"
            >
              <MapIcon className="w-4 h-4" />
            </button>
          </div>
          <div className="flex bg-stone-100 p-1 rounded-xl border border-stone-200">
            <button 
              onClick={() => setViewMode('plan')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${viewMode === 'plan' ? 'bg-white text-emerald-600 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}
            >
              <MapIcon className="w-4 h-4" />
              Plan
            </button>
            <button 
              onClick={() => setViewMode('list')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${viewMode === 'list' ? 'bg-white text-emerald-600 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}
            >
              <List className="w-4 h-4" />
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
            }}
            className="px-4 py-2 rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white font-medium"
          >
            {terrains.map(t => (
              <option key={t.id} value={t.id}>{t.value}</option>
            ))}
          </select>
          
          <div className="flex items-center gap-2 bg-white rounded-lg border border-stone-200 px-2 py-1 h-[42px]">
            <span className="text-xs text-stone-500 font-medium whitespace-nowrap hidden sm:inline">Échelle impression:</span>
            <select 
              value={printScale}
              onChange={e => setPrintScale(Number(e.target.value))}
              className="text-sm font-medium text-stone-700 bg-transparent outline-none cursor-pointer"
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
            className="p-2 text-stone-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors border border-stone-200 bg-white h-[42px] w-[42px] flex items-center justify-center cursor-pointer"
            title="Imprimer le plan actuel"
          >
            <Printer className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowFieldPrintSheet(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors h-[42px] cursor-pointer"
            title="Préparer et imprimer la fiche de relevé de cotes pour aller sur le terrain"
          >
            <ClipboardList className="w-4 h-4" />
            <span className="hidden sm:inline">Fiche terrain</span>
          </button>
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

      {orphanPlacedTrees.length > 0 && selectedTerrain && (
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
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6" id="orchard-plan-print-area">
            <div className="lg:col-span-3 bg-white p-6 rounded-2xl shadow-sm border border-stone-200/60 overflow-x-auto print:border-none print:shadow-none print:p-0">
            <div className="mb-4 flex justify-between items-start flex-wrap gap-4 print:hidden">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-medium text-stone-900">Plan du terrain: {selectedTerrain?.value}</h3>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                    {placedTrees.length} arbre{placedTrees.length > 1 ? 's' : ''} • {structuresInCurrentTerrain.length} élément{structuresInCurrentTerrain.length > 1 ? 's' : ''}
                  </span>
                  {catalogOrchardSpecies.length > 0 && (
                    totalRemainingPlantsToPlace > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTreeId(null);
                          setIsAddingTree(false);
                          setIsEditingTree(false);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-colors cursor-pointer shadow-2xs"
                        title="Afficher la liste des plants du Catalogue restants à positionner sur le plan"
                      >
                        <Sprout className="w-3.5 h-3.5" />
                        <span>{totalRemainingPlantsToPlace} à positionner</span>
                      </button>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium"
                        title="Tous les plants du Catalogue (catégories activées) sont positionnés sur le plan"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Tout est positionné</span>
                      </span>
                    )
                  )}
                  {placedTrees.length > 0 && (
                    unlinkedTreesInTerrain.length > 0 ? (
                      <button
                        type="button"
                        onClick={selectNextUnlinkedTree}
                        className="inline-flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-semibold transition-colors cursor-pointer"
                        title="Cliquer pour sélectionner le prochain arbre à rattacher au Catalogue des Plantes"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        <span>{unlinkedTreesInTerrain.length} ancienne{unlinkedTreesInTerrain.length > 1 ? 's' : ''} fiche{unlinkedTreesInTerrain.length > 1 ? 's' : ''} à rattacher</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium"
                        title="Tous les arbres de ce terrain sont rattachés au Catalogue des Plantes"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>100% lié au Catalogue</span>
                      </span>
                    )
                  )}
                  {placedTrees.length > 0 && (
                    <button
                      type="button"
                      onClick={centerOnOrchardContent}
                      className="text-xs px-2.5 py-0.5 rounded-full bg-stone-100 hover:bg-emerald-50 text-stone-700 hover:text-emerald-700 border border-stone-200 font-medium transition-colors cursor-pointer"
                      title="Ajuster le zoom et centrer sur vos arbres"
                    >
                      Centrer sur mes arbres
                    </button>
                  )}
                </div>
                <p className="text-sm text-stone-500">Tout nouvel arbre se place depuis le Catalogue des Plantes (« Placer au verger ») pour éviter les doublons.</p>
              </div>
              {(isMovingTree || isCopyingTree) && (
                <div className="bg-emerald-100 text-emerald-800 px-4 py-2 rounded-xl flex items-center gap-3 animate-pulse border border-emerald-200">
                  <span className="text-sm font-medium">
                    {isMovingTree ? "Mode déplacement : Cliquez sur le plan" : "Mode copie : Cliquez sur le plan"}
                  </span>
                  <button 
                    onClick={() => { setIsMovingTree(false); setIsCopyingTree(false); }}
                    className="p-1 hover:bg-emerald-200 rounded-full transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-stone-200">
                  <Grid3X3 className="w-4 h-4 text-stone-400" />
                  <select
                    value={gridSize}
                    onChange={async (e) => {
                      const newSize = Number(e.target.value);
                      if (selectedTerrainId) {
                        const updatedAttributes = { ...selectedTerrain.attributes, scale: newSize };
                        await fb.update("config", selectedTerrainId, { attributes: updatedAttributes });
                      }
                    }}
                    className="text-sm border-none bg-transparent outline-none text-stone-600 font-medium cursor-pointer"
                  >
                    <option value={2}>Grille 2cm</option>
                    <option value={5}>Grille 5cm</option>
                    <option value={10}>Grille 10cm</option>
                    <option value={20}>Grille 20cm</option>
                    <option value={25}>Grille 25cm</option>
                    <option value={50}>Grille 50cm</option>
                    <option value={100}>Grille 1m</option>
                  </select>
                </div>
                <button
                  onClick={() => setIsPlanLocked(!isPlanLocked)}
                  className={`p-2 rounded-xl border transition-all ${isPlanLocked ? 'bg-amber-50 border-amber-200 text-amber-600' : 'bg-white border-stone-200 text-stone-400 hover:text-stone-600'}`}
                  title={isPlanLocked ? "Plan verrouillé (cliquez pour déverrouiller)" : "Plan déverrouillé (cliquez pour verrouiller)"}
                >
                  {isPlanLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setShowGrid(!showGrid)}
                  className={`p-2 rounded-xl border transition-all ${showGrid ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-white border-stone-200 text-stone-400 hover:text-stone-600'}`}
                  title={showGrid ? "Grille affichée" : "Grille masquée"}
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    const next = !isMeasuring;
                    setIsMeasuring(next);
                    if (!next) {
                      setMeasureStart(null);
                      setActiveSnapTarget(null);
                    }
                  }}
                  className={`p-2 rounded-xl border transition-all ${isMeasuring ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-stone-200 text-stone-400 hover:text-stone-600'}`}
                  title={isMeasuring ? "Règle aimantée activée (cliquez pour quitter)" : "Règle aimantée (troncs & repères)"}
                >
                  <Ruler className="w-4 h-4" />
                </button>
                {savedMeasurements.length > 0 && (
                  <button
                    onClick={() => persistMeasurements([])}
                    className="px-2.5 py-2 rounded-xl border border-blue-200 bg-blue-50/70 text-blue-700 hover:bg-blue-100 text-xs font-medium flex items-center gap-1 transition-all"
                    title="Effacer toutes les mesures affichées sur ce terrain"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Mesures ({savedMeasurements.length})</span>
                  </button>
                )}
                <button
                  onClick={() => setShowCoordinates(!showCoordinates)}
                  className={`p-2 rounded-xl border transition-all ${showCoordinates ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-white border-stone-200 text-stone-400 hover:text-stone-600'}`}
                  title={showCoordinates ? "Coordonnées affichées" : "Coordonnées masquées"}
                >
                  <MapPin className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSnapToGrid(!snapToGrid)}
                  className={`p-2 rounded-xl border transition-all ${snapToGrid ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-white border-stone-200 text-stone-400 hover:text-stone-600'}`}
                  title={snapToGrid ? "Magnétisme grille activé" : "Magnétisme grille désactivé"}
                >
                  <Magnet className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setAlignGuidesEnabled(!alignGuidesEnabled)}
                  className={`p-2 rounded-xl border transition-all ${alignGuidesEnabled ? 'bg-fuchsia-50 border-fuchsia-200 text-fuchsia-600' : 'bg-white border-stone-200 text-stone-400 hover:text-stone-600'}`}
                  title={alignGuidesEnabled ? "Guides d'alignement activés" : "Guides d'alignement désactivés"}
                >
                  <Crosshair className="w-4 h-4" />
                </button>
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
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    showPollinationLayer
                      ? 'bg-pink-50 border-pink-300 text-pink-700 shadow-xs'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-pink-50/40 hover:text-pink-700'
                  }`}
                  title={
                    showPollinationLayer
                      ? 'Masquer le calque de pollinisation'
                      : 'Afficher le calque de pollinisation (qui pollinise qui selon la distance)'
                  }
                >
                  <Flower2 className="w-4 h-4" />
                  <span>Pollinisation</span>
                </button>
                {placedTrees.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openPollinationPrint(pollinationScope === 'selected' ? selectedTreeId : null)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-pink-200 bg-white text-pink-700 hover:bg-pink-50 text-xs font-semibold transition-all cursor-pointer"
                    title="Imprimer la liste de pollinisation (tout le verger ou par sélection de variété)"
                  >
                    <Printer className="w-4 h-4" />
                    <span className="hidden md:inline">Imprimer pollinisation</span>
                  </button>
                )}
                <label className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-stone-100 text-stone-600 hover:bg-stone-200 cursor-pointer transition-all">
                  <ImageIcon className="w-4 h-4" />
                  {selectedTerrain?.attributes?.backgroundImage ? 'Changer le fond' : 'Ajouter un fond'}
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file && selectedTerrainId) {
                        try {
                          const base64 = await compressImage(file, 2048, 2048, 0.7);
                          const updatedAttributes = { ...selectedTerrain.attributes, backgroundImage: base64 };
                          await fb.update("config", selectedTerrainId, { attributes: updatedAttributes });
                        } catch (error) {
                          console.error("Failed to compress background:", error);
                        }
                      }
                    }}
                  />
                </label>
                {selectedTerrain?.attributes?.backgroundImage && (
                  <button
                    onClick={async () => {
                      if (selectedTerrainId) {
                        const updatedAttributes = { ...selectedTerrain.attributes, backgroundImage: undefined };
                        await fb.update("config", selectedTerrainId, { attributes: updatedAttributes });
                      }
                    }}
                    className="p-2 text-red-500 hover:bg-red-50 rounded-xl border border-stone-200 bg-white"
                    title="Supprimer l'image de fond"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => {
                    const next = !isAddingStructure;
                    setIsAddingStructure(next);
                    setRedrawingStructureId(null);
                    setStructureLineStart(null);
                    setActiveSnapTarget(null);
                    setIsAddingTree(false);
                    setSelectedTreeId(null);
                  }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                    isAddingStructure 
                      ? 'bg-emerald-600 text-white' 
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  <Home className="w-4 h-4" />
                  {isAddingStructure ? 'Annuler l\'ajout' : 'Ajouter un élément fixe'}
                </button>
              </div>
            </div>

            {isMeasuring && (
              <div className="mb-3 px-4 py-2.5 bg-blue-50 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
                <div className="flex items-center gap-2">
                  <Ruler className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    {measureStart
                      ? `Point de départ fixé${measureStart.label ? ` (${measureStart.label})` : ` (${measureStart.x}cm, ${measureStart.y}cm)`}. Cliquez sur un arbre, un repère ou un point pour enregistrer la mesure.`
                      : 'Règle aimantée active : cliquez sur un tronc, un repère (centre ou coin) ou un point du terrain pour démarrer une mesure.'}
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
                    onClick={() => openPollinationPrint(pollinationScope === 'selected' ? selectedTreeId : null)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-[11px] font-semibold shadow-2xs transition-colors cursor-pointer"
                    title="Imprimer la liste de pollinisation (tout le verger ou par variété)"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimer liste</span>
                  </button>
                </div>
              </div>
            )}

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
              const isLinearType = newStructure.type === 'fence';
              return (
                <div className="mb-4 p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <h4 className="text-sm font-medium text-emerald-800">Ajouter un élément fixe</h4>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setStructurePlacementMode('point');
                          setNewStructure({
                            ...newStructure,
                            type: 'building',
                            icon: 'Home',
                            color: newStructure.type === 'landmark' ? '#78716c' : newStructure.color,
                            width: newStructure.type === 'fence' ? 200 : newStructure.width,
                            height: newStructure.type === 'fence' ? 200 : newStructure.height,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'building' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <Home className="w-3.5 h-3.5" /> Bâtiment
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setStructurePlacementMode('twoPoints');
                          setNewStructure({
                            ...newStructure,
                            type: 'fence',
                            icon: 'Square',
                            color: '#44403c',
                            width: 400,
                            height: 15,
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'fence' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <Ruler className="w-3.5 h-3.5" /> Clôture / Mur
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructureLineStart(null);
                          setStructurePlacementMode('point');
                          setNewStructure({
                            ...newStructure,
                            type: 'landmark',
                            icon: 'MapPin',
                            color: 'transparent',
                            rotation: 0,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${newStructure.type === 'landmark' ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'}`}
                      >
                        <MapIcon className="w-3.5 h-3.5" /> Repère visuel
                      </button>
                    </div>
                  </div>

                  {newStructure.type !== 'landmark' && (
                    <div className="flex flex-wrap items-center gap-2 bg-white/80 p-2 rounded-lg border border-emerald-200/80">
                      <span className="text-xs font-medium text-stone-700 mr-1">Mode de pose :</span>
                      <button
                        type="button"
                        onClick={() => {
                          setStructurePlacementMode('twoPoints');
                          setStructureLineStart(null);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          structurePlacementMode === 'twoPoints'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        Tracer en diagonale (2 clics)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStructurePlacementMode('point');
                          setStructureLineStart(null);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          structurePlacementMode === 'point'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        Placement simple (1 clic + angle)
                      </button>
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
                          {['#78716c', '#44403c', '#0c4a6e', '#1e3a8a', '#701a75', '#831843', '#059669', '#b45309'].map(c => (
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
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {!(newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints') && (
                          <div>
                            <label className="block text-xs font-medium text-stone-600 mb-1">
                              {isLinearType ? 'Longueur (cm)' : 'Largeur (cm)'}
                            </label>
                            <input
                              type="number"
                              min="1"
                              value={newStructure.width}
                              onChange={e => setNewStructure({...newStructure, width: Number(e.target.value)})}
                              className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-xs font-medium text-stone-600 mb-1">
                            {isLinearType || structurePlacementMode === 'twoPoints' ? 'Épaisseur (cm)' : 'Hauteur (cm)'}
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={newStructure.height}
                            onChange={e => setNewStructure({...newStructure, height: Number(e.target.value)})}
                            className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white"
                          />
                        </div>
                        {newStructure.type !== 'landmark' && structurePlacementMode === 'point' && (
                          <div>
                            <label className="block text-xs font-medium text-stone-600 mb-1">Angle (°)</label>
                            <input
                              type="number"
                              min="-180"
                              max="180"
                              step="0.5"
                              value={newStructure.rotation}
                              onChange={e => setNewStructure({...newStructure, rotation: parseFloat(e.target.value) || 0})}
                              className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm bg-white font-mono"
                            />
                          </div>
                        )}
                      </div>

                      {newStructure.type !== 'landmark' && structurePlacementMode === 'point' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-stone-500 mr-1">Angle rapide :</span>
                          {[-45, -30, 0, 30, 45, 90].map((deg) => (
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

                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Nom de l'élément</label>
                        <input
                          type="text"
                          placeholder={isLinearType ? 'Ex: Clôture Est, Haie...' : 'Ex: Maison, Portail...'}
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
                      {newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints'
                        ? structureLineStart
                          ? 'Cliquez maintenant sur le point d’arrivée de la clôture / élément sur le plan.'
                          : 'Cliquez sur le point de départ, puis sur le point d’arrivée pour tracer en diagonale (aimanté aux repères et à la grille).'
                        : 'Cliquez sur le plan pour placer l’élément.'}
                    </p>
                    <div className="flex items-center gap-2">
                      {structurePlacementMode === 'twoPoints' && structureLineStart && (
                        <button
                          type="button"
                          onClick={() => setStructureLineStart(null)}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-medium hover:bg-emerald-100 cursor-pointer"
                        >
                          Annuler le 1er point
                        </button>
                      )}
                      {structurePlacementMode === 'point' && (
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

            <div className="print:block hidden mb-8">
              <h1 className="text-2xl font-serif font-bold text-stone-900 mb-2">Plan du Verger: {selectedTerrain?.value}</h1>
              <p className="text-stone-500 text-sm">Généré le {new Date().toLocaleDateString()}</p>
            </div>

            <div
              ref={planScrollRef}
              className="flex-1 overflow-auto max-h-[75vh] min-h-[420px] bg-stone-100 rounded-xl border border-stone-200 relative print:max-h-none"
            >
              {/* Compass */}
              <div className="absolute top-4 right-4 z-10 flex flex-col items-center bg-white/80 backdrop-blur-sm p-2 rounded-full shadow-sm border border-stone-200 pointer-events-none select-none">
                <div className="text-[10px] font-bold text-red-600 mb-1">N</div>
                <div className="w-0.5 h-8 bg-gradient-to-b from-red-500 to-stone-300 rounded-full"></div>
                <div className="text-[10px] font-bold text-stone-400 mt-1">S</div>
              </div>

              <div 
                ref={containerRef}
                onClick={handleCanvasClick}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseLeave}
                className="relative cursor-crosshair"
                style={{ 
                  width: (() => {
                    if (selectedTerrain?.attributes?.shape === 'polygon' && Array.isArray(selectedTerrain.attributes.points)) {
                      const maxX = Math.max(...selectedTerrain.attributes.points.map((p: any) => p.x), 0);
                      return (maxX || 1000) * zoom;
                    }
                    return (selectedTerrain?.attributes?.width || 1000) * zoom;
                  })(), 
                  height: (() => {
                    if (selectedTerrain?.attributes?.shape === 'polygon' && Array.isArray(selectedTerrain.attributes.points)) {
                      const maxY = Math.max(...selectedTerrain.attributes.points.map((p: any) => p.y), 0);
                      return (maxY || 1000) * zoom;
                    }
                    return (selectedTerrain?.attributes?.height || 1000) * zoom;
                  })()
                }}
              >
                {/* Terrain surface & grid (clipPath isolated here so labels/callouts are never clipped) */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    backgroundSize: [
                      showGrid ? `${(selectedTerrain?.attributes?.scale || 100) * zoom}px ${(selectedTerrain?.attributes?.scale || 100) * zoom}px` : null,
                      showGrid ? `${(selectedTerrain?.attributes?.scale || 100) * zoom}px ${(selectedTerrain?.attributes?.scale || 100) * zoom}px` : null,
                      selectedTerrain?.attributes?.backgroundImage ? 'contain' : null
                    ].filter(Boolean).join(', '),
                    backgroundPosition: [
                      showGrid ? '0 0' : null,
                      showGrid ? '0 0' : null,
                      selectedTerrain?.attributes?.backgroundImage ? 'center' : null
                    ].filter(Boolean).join(', '),
                    backgroundRepeat: [
                      showGrid ? 'repeat' : null,
                      showGrid ? 'repeat' : null,
                      selectedTerrain?.attributes?.backgroundImage ? 'no-repeat' : null
                    ].filter(Boolean).join(', '),
                    backgroundImage: [
                      showGrid ? `linear-gradient(to right, rgba(0,0,0,0.2) 1px, transparent 1px)` : null,
                      showGrid ? `linear-gradient(to bottom, rgba(0,0,0,0.2) 1px, transparent 1px)` : null,
                      selectedTerrain?.attributes?.backgroundImage ? `url(${selectedTerrain.attributes.backgroundImage})` : null
                    ].filter(Boolean).join(', '),
                    backgroundColor: '#f5f5f4',
                    clipPath: selectedTerrain?.attributes?.shape === 'polygon' && Array.isArray(selectedTerrain.attributes?.points) && selectedTerrain.attributes.points.length >= 3
                      ? `polygon(${selectedTerrain.attributes.points.map((p: any) => `${p.x * zoom}px ${p.y * zoom}px`).join(', ')})`
                      : 'none'
                  }}
                />
                {/* Render structures */}
                {structuresInCurrentTerrain.map(structure => {
                  return structure.positions.map((p, idx) => {
                    const width = (structure.width || 200) * zoom;
                    const height = (structure.height || 200) * zoom;
                    const isLandmark = structure.type === 'landmark';
                    const rotation = isLandmark ? 0 : (Number(structure.rotation) || 0);
                    const isThin = !isLandmark && height < 22;
                    const hitWidth = isLandmark ? width : Math.max(18, width);
                    const hitHeight = isLandmark ? height : Math.max(18, height);
                    const visualHeight = isLandmark ? height : Math.max(5, height);
                    const isDragging = draggingStructureId === structure.id;
                    const Icon = (isLandmark && structure.icon && ICON_MAP[structure.icon as keyof typeof ICON_MAP]) ? ICON_MAP[structure.icon as keyof typeof ICON_MAP] : null;

                    const centerX = isDragging && mousePos ? mousePos.x : p.x * zoom;
                    const centerY = isDragging && mousePos ? mousePos.y : p.y * zoom;
                    const left = centerX - hitWidth / 2;
                    const top = centerY - hitHeight / 2;

                    return (
                      <div
                        key={`${structure.id}-${idx}`}
                        onMouseDown={(e) => {
                          if (isAddingStructure || Boolean(redrawingStructureId)) return;
                          e.stopPropagation();
                          if (e.button !== 0) return; // Only left click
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
                          setIsActuallyDragging(false);
                        }}
                        onClick={(e) => handleStructureClick(e, structure.id)}
                        className={`absolute flex items-center justify-center cursor-move hover:z-10 group ${isDragging ? 'z-30 opacity-70' : ''}`}
                        style={{
                          left,
                          top,
                          width: hitWidth,
                          height: hitHeight,
                          transform: rotation ? `rotate(${rotation}deg)` : undefined,
                          transformOrigin: 'center center',
                        }}
                        title={`${structure.name}\n${structure.width}x${structure.height}cm${rotation ? ` · ${rotation}°` : ''}\nGlissez pour déplacer, Cliquez pour modifier`}
                      >
                        {isLandmark ? (
                          Icon ? (
                            <Icon className="w-1/2 h-1/2 text-stone-600 opacity-80" />
                          ) : (
                            <span className="text-xs font-medium text-stone-700 px-1 text-center leading-tight">{structure.name}</span>
                          )
                        ) : (
                          <div
                            className={`relative flex items-center justify-center shadow-sm transition-shadow group-hover:ring-2 group-hover:ring-emerald-400 ${isDragging ? 'ring-2 ring-emerald-500' : ''}`}
                            style={{
                              width,
                              height: visualHeight,
                              backgroundColor: `${structure.color || '#78716c'}85`,
                              border: `${isThin ? 1.5 : 2}px solid ${structure.color || '#78716c'}`,
                              borderRadius: isThin ? '4px' : '8px',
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
                              <span className="text-xs font-medium text-white drop-shadow-md px-1 text-center leading-tight">
                                {structure.name}
                              </span>
                            )}
                          </div>
                        )}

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
                          activeMeta.excludeId
                        )
                      : null;

                  return (
                    <>
                      {placedTrees.map(tree => {
                        const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim());
                        const spacing = tree.spacing || (encEntry?.spacing ? parseInt(encEntry.spacing) : 200);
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
                        const isPollinationDimmed =
                          showPollinationLayer &&
                          pollinationScope === 'selected' &&
                          Boolean(selectedTreeDetails) &&
                          !isSelected &&
                          !partnerInfo;
                        const partnerRingClass =
                          partnerInfo && partnerInfo.direction !== 'incompatible'
                            ? partnerInfo.direction === 'incoming'
                              ? 'ring-2 ring-purple-500 ring-offset-1 z-10'
                              : partnerInfo.direction === 'outgoing'
                                ? 'ring-2 ring-sky-500 ring-offset-1 z-10'
                                : 'ring-2 ring-emerald-500 ring-offset-1 z-10'
                            : '';
                        
                        return (
                          <div
                            key={tree.id}
                            onMouseDown={(e) => handleTreeMouseDown(e, tree.id)}
                            onClick={(e) => handleTreeClick(e, tree.id)}
                            className={`absolute rounded-full flex items-center justify-center shadow-md cursor-pointer hover:ring-2 hover:ring-emerald-400 hover:z-10 transition-all group ${isSelected ? 'ring-2 ring-emerald-500 ring-offset-1 z-10 scale-110' : partnerRingClass} ${isOverlappingWithGhost ? 'ring-2 ring-red-500 ring-offset-1 z-20 animate-pulse' : ''} ${draggingTreeId === tree.id ? 'opacity-0' : ''}`}
                            style={{
                              left,
                              top,
                              width: spacing * zoom,
                              height: spacing * zoom,
                              opacity: isPollinationDimmed ? 0.38 : 1,
                              backgroundColor: isOverlappingWithGhost ? 'rgba(239, 68, 68, 0.22)' : `${customColor}30`,
                              border: isOverlappingWithGhost
                                ? '2px dashed #ef4444'
                                : isLegacyTree
                                ? '2px dashed #d97706'
                                : `2px solid ${customColor}`,
                              boxShadow: isSelected ? `0 0 15px ${customColor}60` : 'none'
                            }}
                            title={`${tree.species} - ${tree.variety || 'Sans variété'}\nStatut: ${isLegacyTree ? `Ancienne fiche (${linkInfo.reason})` : 'Lié au Catalogue des Plantes'}\nEspacement: ${spacing}cm\nPosition: ${tree.positionX}cm, ${tree.positionY}cm\n${tree.isLocked ? 'Verrouillé' : 'Cliquez pour sélectionner'}`}
                          >
                            {showCoordinates && !showPollinationLayer && (
                              <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 bg-emerald-800/90 text-white text-[9px] px-1.5 py-0.5 rounded-md shadow-sm whitespace-nowrap pointer-events-none z-20 font-mono border border-emerald-600">
                                {Math.round(tree.positionX)}, {Math.round(tree.positionY)}
                              </div>
                            )}
                            {isLegacyTree && (
                              <div
                                className="absolute -top-1 -left-1 bg-amber-500 text-white w-4 h-4 rounded-full shadow-sm z-20 flex items-center justify-center border border-white"
                                title="Ancienne fiche / hors catalogue : cliquez sur l'arbre pour le rattacher au Catalogue"
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                              </div>
                            )}
                            {tree.isLocked && (
                              <div className="absolute -top-1 -right-1 bg-amber-500 text-white p-0.5 rounded-full shadow-sm z-20">
                                <Lock className="w-2.5 h-2.5" />
                              </div>
                            )}
                            <div 
                              className="w-8 h-8 rounded-full flex items-center justify-center opacity-90 group-hover:opacity-100 transition-opacity overflow-hidden shadow-inner" 
                              style={{ 
                                background: `radial-gradient(circle at 30% 30%, ${customColor}, ${customColor}dd)`,
                                boxShadow: `0 2px 4px rgba(0,0,0,0.2)`
                              }}
                            >
                              {tree.photo ? (
                                <img src={tree.photo} alt={tree.species} className="w-full h-full object-cover" />
                              ) : isEmoji(encEntry?.icon || '') ? (
                                <span className="text-xl">{encEntry?.icon}</span>
                              ) : (
                                <IconComponent className="w-5 h-5 text-white drop-shadow-sm" />
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Render preview of tree being added */}
                      {isAddingTree && newTree.positionX !== undefined && (
                        <div
                          className="absolute rounded-full flex items-center justify-center shadow-md opacity-70 ring-2 ring-emerald-400 ring-dashed z-20 pointer-events-none"
                          style={{
                            left: (newTree.positionX * zoom) - ((newTree.spacing || 200) / 2) * zoom,
                            top: (newTree.positionY * zoom) - ((newTree.spacing || 200) / 2) * zoom,
                            width: (newTree.spacing || 200) * zoom,
                            height: (newTree.spacing || 200) * zoom,
                            backgroundColor: `${newTree.color || '#10b981'}40`,
                            border: `2px dashed ${newTree.color || '#10b981'}`,
                          }}
                        >
                          <div 
                            className="w-8 h-8 rounded-full flex items-center justify-center" 
                            style={{ backgroundColor: newTree.color || '#10b981' }}
                          >
                            {isEmoji(newTree.icon) ? (
                              <span className="text-xl">{newTree.icon}</span>
                            ) : (
                              React.createElement(ICON_MAP[newTree.icon || 'Trees'] || Trees, { className: "w-5 h-5 text-white" })
                            )}
                          </div>
                        </div>
                      )}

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
                            {savedMeasurements.map((m) => (
                              <g key={`saved-m-${m.id}`}>
                                <line
                                  x1={m.start.x * zoom}
                                  y1={m.start.y * zoom}
                                  x2={m.end.x * zoom}
                                  y2={m.end.y * zoom}
                                  stroke="#2563eb"
                                  strokeWidth="2"
                                />
                                <circle cx={m.start.x * zoom} cy={m.start.y * zoom} r="4" fill="#2563eb" />
                                <circle cx={m.end.x * zoom} cy={m.end.y * zoom} r="4" fill="#2563eb" />
                              </g>
                            ))}
                          </svg>
                          {savedMeasurements.map((m) => {
                            const dist = Math.round(Math.hypot(m.end.x - m.start.x, m.end.y - m.start.y));
                            const dx = Math.round(Math.abs(m.end.x - m.start.x));
                            const dy = Math.round(Math.abs(m.end.y - m.start.y));
                            return (
                              <div
                                key={`saved-m-lbl-${m.id}`}
                                className="absolute pointer-events-auto bg-blue-600 text-white text-[10px] pl-2 pr-1 py-0.5 rounded-full shadow-md font-mono whitespace-nowrap flex items-center gap-1 border border-blue-700"
                                style={{
                                  left: ((m.start.x + m.end.x) / 2) * zoom,
                                  top: ((m.start.y + m.end.y) / 2) * zoom - 12,
                                  transform: 'translate(-50%, -50%)',
                                }}
                                title={`${m.start.label || 'Point 1'} → ${m.end.label || 'Point 2'} (ΔX: ${dx}cm, ΔY: ${dy}cm)`}
                              >
                                <span>{formatMetersLabel(dist)}</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    persistMeasurements(savedMeasurements.filter((x) => x.id !== m.id));
                                  }}
                                  className="hover:bg-blue-700 rounded-full p-0.5 leading-none"
                                  title="Supprimer cette mesure"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Active Snapped Ruler or Diagonal Structure Tool */}
                      {(isMeasuring ||
                        Boolean(redrawingStructureId) ||
                        (isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints')) &&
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

                      {/* Render ghost element */}
                      {mousePos &&
                        !isMeasuring &&
                        !redrawingStructureId &&
                        !(isAddingStructure && newStructure.type !== 'landmark' && structurePlacementMode === 'twoPoints') && (() => {
                        const hasOverlap = Boolean(activeProximity && activeProximity.overlappingTreeIds.size > 0);

                        return (
                          <div
                            className="absolute pointer-events-none z-20 flex items-center justify-center"
                            style={
                              draggingTreeId ? (() => {
                                const tree = trees?.find(t => t.id === draggingTreeId);
                                const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (tree?.species || '').toLowerCase().trim());
                                const spacing = tree?.spacing || (encEntry?.spacing ? parseInt(encEntry.spacing) : 200);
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
                              })() : draggingStructureId ? (() => {
                                const structure = structures?.find(s => s.id === draggingStructureId);
                                const wPx = (structure?.width || 200) * zoom;
                                const hPx = Math.max(5, (structure?.height || 200) * zoom);
                                const rot = structure?.type === 'landmark' ? 0 : (Number(structure?.rotation) || 0);
                                return {
                                  left: mousePos.x - wPx / 2,
                                  top: mousePos.y - hPx / 2,
                                  width: wPx,
                                  height: hPx,
                                  backgroundColor: `${structure?.color || '#78716c'}60`,
                                  border: `2px dashed ${structure?.color || '#78716c'}`,
                                  borderRadius: hPx < 22 ? '4px' : '8px',
                                  transform: rot ? `rotate(${rot}deg)` : undefined,
                                  transformOrigin: 'center center',
                                };
                              })() : isAddingStructure ? (() => {
                                const wPx = (newStructure.width || 200) * zoom;
                                const hPx = Math.max(5, (newStructure.height || 200) * zoom);
                                const rot = newStructure.type === 'landmark' ? 0 : (Number(newStructure.rotation) || 0);
                                return {
                                  left: mousePos.x - wPx / 2,
                                  top: mousePos.y - hPx / 2,
                                  width: wPx,
                                  height: hPx,
                                  backgroundColor: `${newStructure.color}60`,
                                  border: `2px dashed ${newStructure.color}`,
                                  borderRadius: hPx < 22 ? '4px' : '8px',
                                  transform: rot ? `rotate(${rot}deg)` : undefined,
                                  transformOrigin: 'center center',
                                };
                              })() : (toolMode === 'add' || isAddingTree || isMovingTree || isCopyingTree) ? (() => {
                                const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (newTree.species || '').toLowerCase().trim());
                                const spacing = newTree.spacing || (encEntry?.spacing ? parseInt(encEntry.spacing) : 200);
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
                                      c.isLandmark ? 'center' : c.mode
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
                              const rawName = lnk.otherTree.variety || lnk.otherTree.species || 'Arbre';
                              const trimmedVar = rawName.length > 22 ? `${rawName.slice(0, 21)}…` : rawName;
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

                          if (pollinationScope === 'all') {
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
                          const radius = getTreeRadiusCm(selectedTreeDetails, encyclopedia);
                          const survey = computeTreeFullSurvey(
                            posX,
                            posY,
                            radius,
                            terrainGeometry,
                            placedTrees,
                            structuresInCurrentTerrain,
                            encyclopedia,
                            selectedTreeDetails.id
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
                              const tRadius = getTreeRadiusCm(trObj, encyclopedia);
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
                            const tr = getTreeRadiusCm(t, encyclopedia);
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
              </div>
            </div>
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
                        activeMeta.excludeId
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
                  return (
                    <div key={`print-legend-${species}-${idx}`} className="flex items-center gap-3">
                      <div className="w-6 h-6 rounded-full flex items-center justify-center" style={{ backgroundColor: customColor }}>
                        {isEmoji(encEntry?.icon || '') ? (
                          <span className="text-sm">{encEntry?.icon}</span>
                        ) : (
                          <IconComponent className="w-4 h-4 text-white" />
                        )}
                      </div>
                      <span className="text-stone-700 font-medium">{species}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-6 print:hidden">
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
              );
            })()}

            {!surveyTarget && (
              <>
            {isAddingTree && newTree.positionX !== undefined && (
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-stone-200/60">
                <h2 className="text-lg font-medium text-stone-900 mb-1 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-emerald-600" />
                  Placer un arbre du catalogue
                </h2>
                <p className="text-xs text-stone-500 mb-4">
                  Sélection strictement liée au Catalogue des Plantes pour éviter tout doublon.
                </p>
                <form onSubmit={handleSaveTree} className="space-y-4">
                  {(() => {
                    const posX = Number(newTree.positionX) || 0;
                    const posY = Number(newTree.positionY) || 0;
                    const radius = getTreeRadiusCm(newTree, encyclopedia);
                    const bounds = getTerrainBoundsAtPoint(posX, posY);
                    const distG = Math.round(posX - bounds.minX);
                    const distH = Math.round(posY - bounds.minY);
                    const distD = Math.round(bounds.maxX - posX);
                    const distB = Math.round(bounds.maxY - posY);
                    const prox = computeProximityAnalysis(posX, posY, radius, placedTrees, structuresInCurrentTerrain, encyclopedia);
                    const refOptions = [
                      ...placedTrees.map((t: any) => ({
                        key: `tree:${t.id}`,
                        label: `${t.species}${t.variety ? ` (${t.variety})` : ''} — ${Math.round(t.positionX)}cm, ${Math.round(t.positionY)}cm`,
                        x: Number(t.positionX),
                        y: Number(t.positionY),
                        suggestedDist: Math.round(getTreeRadiusCm(t, encyclopedia) + radius),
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
                              <input
                                type="number"
                                step="1"
                                value={distG}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (Number.isFinite(val)) {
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
                              <input
                                type="number"
                                step="1"
                                value={distH}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (Number.isFinite(val)) {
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
                                    <input
                                      type="number"
                                      min="10"
                                      step="10"
                                      value={relDistanceCm}
                                      onChange={(e) => setRelDistanceCm(Number(e.target.value) || 0)}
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
                        const allowedVars = getCatalogVarietiesForSpecies(val);
                        const keepVariety = allowedVars.find(v => v.toLowerCase() === (newTree.variety || '').toLowerCase()) || '';
                        setNewTree({
                          ...newTree,
                          species: existing?.name || val,
                          variety: keepVariety,
                          color: existing?.color || '#10b981',
                          icon: existing?.icon || 'Trees',
                          spacing: existing?.spacing ? parseInt(existing.spacing) : (newTree.spacing || 200)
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
                    <select
                      value={newTree.variety || ''}
                      onChange={e => setNewTree({ ...newTree, variety: e.target.value })}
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
                                  onClick={() => setNewTree({ ...newTree, variety: v })}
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
                      className="flex-1 px-4 py-2 text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl font-medium transition-colors"
                    >
                      Placer sur le plan
                    </button>
                  </div>
                </form>
              </div>
            )}

            {selectedTreeDetails && !isAddingTree && (
              <>
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-stone-200/60 overflow-hidden">
                  {isEditingTree ? (
                    <form onSubmit={handleUpdateTree} className="space-y-4">
                      <div className="flex justify-between items-center mb-2">
                        <h3 className="font-medium text-stone-900">Modifier l'arbre</h3>
                        <button 
                          type="button"
                          onClick={() => setIsEditingTree(false)}
                          className="text-stone-400 hover:text-stone-600"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>
                      
                      <div>
                        <label className="block text-xs font-medium text-stone-600 mb-1">Espèce (du catalogue)</label>
                        <select
                          required
                          value={editTreeData.species || ''}
                          onChange={e => {
                            const val = e.target.value;
                            const existing = encyclopedia?.find((c: any) => (c.name || '').toLowerCase() === val.toLowerCase());
                            const allowedVars = getCatalogVarietiesForSpecies(val);
                            const keepVar = allowedVars.find(v => v.toLowerCase() === (editTreeData.variety || '').toLowerCase()) || '';
                            setEditTreeData({
                              ...editTreeData,
                              species: existing?.name || val,
                              variety: keepVar,
                              color: existing?.color || editTreeData.color,
                              icon: existing?.icon || editTreeData.icon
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
                          onChange={e => setEditTreeData({ ...editTreeData, variety: e.target.value })}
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
                          <input
                            type="number"
                            min="50"
                            step="10"
                            value={editTreeData.spacing || 200}
                            onChange={e => setEditTreeData({...editTreeData, spacing: parseInt(e.target.value) || 200})}
                            className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>

                      {editTreeData.positionX !== undefined && (() => {
                        const posX = Number(editTreeData.positionX) || 0;
                        const posY = Number(editTreeData.positionY) || 0;
                        const bounds = getTerrainBoundsAtPoint(posX, posY);
                        const distG = Math.round(posX - bounds.minX);
                        const distH = Math.round(posY - bounds.minY);
                        const radius = getTreeRadiusCm(editTreeData, encyclopedia);
                        const prox = computeProximityAnalysis(posX, posY, radius, placedTrees, structuresInCurrentTerrain, encyclopedia, editingTreeId || selectedTreeId || undefined);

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
                                <input
                                  type="number"
                                  disabled={Boolean(editTreeData.isLocked)}
                                  value={distG}
                                  onChange={e => {
                                    const val = Number(e.target.value);
                                    if (Number.isFinite(val)) {
                                      setEditTreeData({ ...editTreeData, positionX: Math.round(bounds.minX + val) });
                                    }
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono disabled:bg-stone-100"
                                />
                                <span className="text-[10px] text-stone-400">{(distG / 100).toFixed(2).replace('.', ',')} m</span>
                              </div>
                              <div>
                                <label className="block text-[11px] text-stone-500 mb-0.5">Bord haut / Y (cm)</label>
                                <input
                                  type="number"
                                  disabled={Boolean(editTreeData.isLocked)}
                                  value={distH}
                                  onChange={e => {
                                    const val = Number(e.target.value);
                                    if (Number.isFinite(val)) {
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
                        <button
                          type="button"
                          onClick={() => setSelectedTreeId(null)}
                          className="p-1 rounded-lg text-stone-400 hover:text-stone-600 hover:bg-stone-100 transition-colors shrink-0 cursor-pointer"
                          title="Fermer la sélection"
                        >
                          <X className="w-4 h-4" />
                        </button>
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
                          <div className="space-y-3 text-xs">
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
                        );
                      })() : (
                        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-600">
                          Positionnez cet arbre sur le plan pour analyser ses distances et partenaires de pollinisation.
                        </div>
                      )}

                      <div className="pt-2 border-t border-stone-100 space-y-2">
                        <button
                          type="button"
                          onClick={() => openPollinationPrint(selectedTreeDetails.id)}
                          className="w-full py-2 px-3 rounded-xl bg-pink-600 hover:bg-pink-700 text-white text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Imprimer pollinisation (variété ou verger)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPollinationLayer(false)}
                          className="w-full py-2 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-medium transition-colors cursor-pointer"
                        >
                          Quitter le filtre Pollinisation (fiche complète &amp; cotes)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {totalRemainingPlantsToPlace > 0 && (
                        <div className="pb-2.5 mb-3 border-b border-stone-100">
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
                        </div>
                      )}

                      <div className="space-y-3 mb-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                            <h2 className="text-xl font-medium text-stone-900 break-words">{selectedTreeDetails.species}</h2>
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

                        <div className="flex items-center justify-between gap-1 bg-stone-50 p-1 rounded-xl border border-stone-200/70">
                          <button
                            type="button"
                            onClick={() => {
                              const encEntry = encyclopedia?.find(e => (e.name || '').toLowerCase().trim() === (selectedTreeDetails.species || '').toLowerCase().trim());
                              setIsEditingTree(true);
                              setEditTreeData({
                                ...selectedTreeDetails,
                                color: encEntry?.color || '#10b981',
                                icon: encEntry?.icon || 'Trees'
                              });
                            }}
                            className="flex-1 flex items-center justify-center text-stone-500 hover:text-emerald-600 py-1.5 rounded-lg hover:bg-white transition-colors cursor-pointer"
                            title="Modifier l'arbre"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await fb.update("trees", selectedTreeDetails.id, { isLocked: !selectedTreeDetails.isLocked });
                            }}
                            className={`flex-1 flex items-center justify-center py-1.5 rounded-lg transition-colors cursor-pointer ${selectedTreeDetails.isLocked ? 'text-amber-600 bg-amber-100/80' : 'text-stone-500 hover:text-amber-600 hover:bg-white'}`}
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
                            className={`flex-1 flex items-center justify-center py-1.5 rounded-lg transition-colors cursor-pointer ${isMovingTree ? 'bg-emerald-600 text-white shadow-sm' : 'text-stone-500 hover:text-emerald-600 hover:bg-white'}`}
                            title="Déplacer l'arbre"
                          >
                            <MapIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsCopyingTree(true);
                              setIsMovingTree(false);
                            }}
                            className={`flex-1 flex items-center justify-center py-1.5 rounded-lg transition-colors cursor-pointer ${isCopyingTree ? 'bg-emerald-600 text-white shadow-sm' : 'text-stone-500 hover:text-emerald-600 hover:bg-white'}`}
                            title="Copier l'arbre"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTree(selectedTreeDetails.id)}
                            className="flex-1 flex items-center justify-center text-stone-500 hover:text-red-500 py-1.5 rounded-lg hover:bg-white transition-colors cursor-pointer"
                            title="Supprimer l'arbre"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Catalog vs Legacy Status Banner + Validated Re-attachment */}
                      {selectedTreeLinkInfo && (
                        <div className={`mb-4 rounded-xl border p-3 text-xs space-y-2.5 ${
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

                                    {/* Before / After Validation Summary */}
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
                        <img src={selectedTreeDetails.photo} alt={selectedTreeDetails.species} className="w-full h-48 object-cover rounded-xl mb-4" />
                      )}

                      <div className="space-y-3 text-sm">
                        {selectedTreeDetails.datePlanted && (
                          <div className="flex justify-between py-2 border-b border-stone-100">
                            <span className="text-stone-500">Planté le</span>
                            <span className="font-medium text-stone-900">
                              {new Date(selectedTreeDetails.datePlanted).toLocaleDateString('fr-FR')}
                            </span>
                          </div>
                        )}
                        {selectedTreeDetails.spacing && (
                          <div className="flex justify-between py-2 border-b border-stone-100">
                            <span className="text-stone-500">Envergure</span>
                            <span className="font-medium text-stone-900">
                              {selectedTreeDetails.spacing} cm
                            </span>
                          </div>
                        )}
                        {selectedTreeDetails.positionX !== undefined && (() => {
                          const posX = Number(selectedTreeDetails.positionX) || 0;
                          const posY = Number(selectedTreeDetails.positionY) || 0;
                          const radius = getTreeRadiusCm(selectedTreeDetails, encyclopedia);
                          const survey = computeTreeFullSurvey(
                            posX,
                            posY,
                            radius,
                            terrainGeometry,
                            placedTrees,
                            structuresInCurrentTerrain,
                            encyclopedia,
                            selectedTreeDetails.id
                          );
                          return (
                            <div className="bg-stone-50/90 rounded-xl border border-stone-200/80 p-3 space-y-2.5 text-xs">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-semibold text-stone-800 flex items-center gap-1.5">
                                  <Ruler className="w-3.5 h-3.5 text-emerald-600" />
                                  Relevé des cotes actuelles
                                </span>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => setShowSelectedCotes((v) => !v)}
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                                      showSelectedCotes
                                        ? 'bg-teal-50 border-teal-300 text-teal-800'
                                        : 'bg-white border-stone-200 text-stone-500 hover:bg-stone-100'
                                    }`}
                                    title="Afficher ou masquer les flèches de cotes sur le plan"
                                  >
                                    {showSelectedCotes ? 'Flèches : ON' : 'Flèches : OFF'}
                                  </button>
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
                        })()}

                        {/* Pollination — Who pollinates whom */}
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
                                  Pollinisation (qui pollinise qui)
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

                              {/* Section 1: Who pollinates this tree */}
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

                              {/* Section 2: Whom this tree pollinates */}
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

                              {/* Section 3: Same-species non-compatible */}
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
                        {selectedTreeDetails.comments && (
                          <div className="py-2">
                            <span className="text-stone-500 block mb-1">Commentaires</span>
                            <p className="text-stone-900 whitespace-pre-wrap">{selectedTreeDetails.comments}</p>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Notes Section (hidden in Pollination-only view) */}
                {!showPollinationLayer && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-serif font-medium text-lg text-stone-900">Notes & Suivi</h3>
                    <button 
                      onClick={() => setShowNoteForm(!showNoteForm)}
                      className="text-emerald-600 hover:text-emerald-700 text-sm font-medium flex items-center gap-1"
                    >
                      <Plus className="w-4 h-4" />
                      Ajouter une note
                    </button>
                  </div>

                  {showNoteForm && (
                    <form onSubmit={handleAddNote} className="bg-white p-4 rounded-xl shadow-sm border border-emerald-200 border-dashed space-y-3">
                      <textarea 
                        value={newNoteText}
                        onChange={e => setNewNoteText(e.target.value)}
                        rows={2}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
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
                          <button type="button" onClick={() => setShowNoteForm(false)} className="px-3 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-lg">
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
                      <p className="text-stone-400 italic text-sm text-center py-4">Aucune note pour cet arbre.</p>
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
                        <div key={note.id} className="bg-white p-4 rounded-xl shadow-sm border border-stone-200/60">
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
                                    : 'bg-stone-100 text-stone-500 hover:bg-stone-200/60'
                                }`}
                              >
                                {note.successStatus === 'success' && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                                {note.successStatus === 'failure' && <XCircle className="w-3 h-3 text-red-600" />}
                                {note.successStatus === 'success' ? 'Réussite' : note.successStatus === 'failure' ? 'Échec' : 'Sans statut'}
                              </button>
                            </div>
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
                )}
              </>
            )}

            {!isAddingTree && !selectedTreeDetails && (
              <div className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-stone-100 bg-emerald-50/60">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 shrink-0">
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-serif font-semibold text-sm text-stone-900">
                          À positionner sur le plan
                        </h3>
                        <p className="text-[11px] text-stone-500">
                          {totalRemainingPlantsToPlace > 0
                            ? `${totalRemainingPlantsToPlace} plant${totalRemainingPlantsToPlace > 1 ? 's' : ''} (${remainingToPlaceItems.length} variété${remainingToPlaceItems.length > 1 ? 's' : ''}) du Catalogue`
                            : 'Tout le catalogue verger est placé'}
                        </p>
                      </div>
                    </div>
                    {totalRemainingPlantsToPlace > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-600 text-white shrink-0">
                        {totalRemainingPlantsToPlace}
                      </span>
                    )}
                  </div>

                  {remainingToPlaceItems.length > 5 && (
                    <div className="relative mt-2.5">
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
                </div>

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
                  <div className="divide-y divide-stone-100 max-h-[460px] overflow-y-auto">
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
                              item.datePlanted
                            )
                          }
                          className="w-full text-left p-3 hover:bg-emerald-50/70 transition-colors flex items-center justify-between gap-2.5 group cursor-pointer"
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
            )}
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
                              {varieties.map((variety) => {
                                const varietyPlacedTrees = speciesPlacedTrees.filter((t: any) => 
                                  (t.variety || '').toLowerCase().trim() === variety.toLowerCase().trim()
                                );
                                const varietyCount = varietyPlacedTrees.length;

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
                                        <div className="flex items-center gap-2">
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
                                        </div>
                                        <div className="text-[11px] text-stone-500 mt-0.5">
                                          {varietyCount > 0 
                                            ? `${varietyCount} exemplaire${varietyCount > 1 ? 's' : ''} planté${varietyCount > 1 ? 's' : ''} sur ce terrain`
                                            : 'Prêt à être ajouté au plan'}
                                        </div>
                                      </div>

                                      <button
                                        onClick={() => handleStartPlaceTreeOnPlan(species, variety)}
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
                                        {varietyPlacedTrees.map((tree, idx) => (
                                          <div 
                                            key={tree.id}
                                            className="bg-white/80 p-2 rounded-lg border border-emerald-100 flex items-center justify-between text-xs gap-2"
                                          >
                                            <div className="flex items-center gap-2 min-w-0">
                                              <span className="font-mono text-emerald-700 font-bold">#{idx + 1}</span>
                                              <span className="text-stone-600 truncate font-mono text-[11px]">
                                                X: {tree.positionX}cm, Y: {tree.positionY}cm
                                              </span>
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
                                              <button
                                                onClick={() => handleEditTreeFromList(tree)}
                                                className="p-1 hover:bg-stone-100 text-stone-600 rounded-md transition-colors"
                                                title="Modifier cet arbre"
                                              >
                                                <Edit2 className="w-3.5 h-3.5" />
                                              </button>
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
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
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
                                  <button
                                    onClick={() => handleEditTreeFromList(tree)}
                                    className="p-1.5 hover:bg-stone-100 text-stone-600 rounded-lg transition-colors"
                                    title="Modifier"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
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
      />
    </div>
  );
}
