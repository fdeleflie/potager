import React, { useState, useMemo, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, X, RefreshCw, Layers, Check, ArrowRight, Info, Filter, Trash2, TreePine, HelpCircle, SlidersHorizontal, ShieldAlert, Sprout, Download, Copy, FileSpreadsheet, FileJson, Eye, Stethoscope, Leaf } from 'lucide-react';
import { SimilarVarietyGroup, detectSimilarVarieties, VarietyVariantItem } from '../utils/varietyUtils';
import { fb } from '../hooks/useFirebaseData';
import {
  ExportPlantItem,
  ExportHealthItem,
  buildPlantsSummaryRows,
  buildPlantVarietiesDetailedRows,
  generatePlantsSummaryCSV,
  generatePlantVarietiesDetailedCSV,
  generateHealthIssuesCSV,
  generateCatalogJSON,
  downloadPlantsSummaryXLSX,
  downloadPlantVarietiesDetailedXLSX,
  downloadFile
} from '../utils/harvestStorageData';

interface DuplicateDetectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: any[] | undefined;
  encyclopedia: any[] | undefined;
  trees: any[] | undefined;
  seedlings: any[] | undefined;
  initialPlantFilter?: string;
  onSuccessToast?: (msg: string) => void;
}

export function DuplicateDetectorModal({
  isOpen,
  onClose,
  config,
  encyclopedia,
  trees,
  seedlings,
  initialPlantFilter,
  onSuccessToast,
}: DuplicateDetectorModalProps) {
  const [selectedPlant, setSelectedPlant] = useState<string>(initialPlantFilter || '');
  const [filterType, setFilterType] = useState<'all' | 'exact' | 'fuzzy'>('all');
  const [sensitivity, setSensitivity] = useState<number>(75);
  const [customCanonicalNames, setCustomCanonicalNames] = useState<Record<string, string>>({});
  const [selectedVariantIds, setSelectedVariantIds] = useState<Record<string, string>>({});
  const [mergingGroupId, setMergingGroupId] = useState<string | null>(null);
  const [isBulkMerging, setIsBulkMerging] = useState(false);
  const [ignoredGroupIds, setIgnoredGroupIds] = useState<Set<string>>(new Set());

  // Detect similar and exact duplicate groups
  const groups: SimilarVarietyGroup[] = useMemo(() => {
    if (!isOpen) return [];
    return detectSimilarVarieties(
      config,
      encyclopedia,
      trees,
      seedlings,
      sensitivity,
      selectedPlant || undefined
    ).filter(g => !ignoredGroupIds.has(g.id));
  }, [isOpen, config, encyclopedia, trees, seedlings, sensitivity, selectedPlant, ignoredGroupIds]);

  // Unique plant names in detected groups for quick filtering
  const availablePlants = useMemo(() => {
    const set = new Set<string>();
    groups.forEach(g => set.add(g.plantName));
    return Array.from(set).sort();
  }, [groups]);

  // Filtered groups by match type
  const displayedGroups = useMemo(() => {
    return groups.filter(g => {
      if (filterType === 'exact') return g.isExactMatch;
      if (filterType === 'fuzzy') return !g.isExactMatch;
      return true;
    });
  }, [groups, filterType]);

  const exactCount = useMemo(() => groups.filter(g => g.isExactMatch).length, [groups]);
  const fuzzyCount = useMemo(() => groups.filter(g => !g.isExactMatch).length, [groups]);

  if (!isOpen) return null;

  // Handles merging a single cluster of varieties into a single canonical variety
  const handleMergeGroup = async (group: SimilarVarietyGroup) => {
    setMergingGroupId(group.id);
    try {
      const canonicalName = (customCanonicalNames[group.id] || group.suggestedName).trim();
      const chosenVariantId = selectedVariantIds[group.id] || group.variants[0].id;
      
      // Combine attributes from all variants
      const mergedAttributes: any = {};
      group.variants.forEach(v => {
        if (v.attributes && typeof v.attributes === 'object') {
          Object.assign(mergedAttributes, v.attributes);
        }
      });

      // 1. Keep or update the primary config entry
      const primaryVariant = group.variants.find(v => v.id === chosenVariantId) || group.variants[0];
      await fb.update('config', primaryVariant.id, {
        value: canonicalName,
        parentId: group.canonicalParentId || primaryVariant.parentId,
        attributes: Object.keys(mergedAttributes).length > 0 ? mergedAttributes : undefined,
      });

      // 2. Delete all other redundant duplicate config entries
      const idsToDelete = group.variants
        .map(v => v.id)
        .filter(id => id !== primaryVariant.id);

      if (idsToDelete.length > 0) {
        await fb.batchDelete('config', idsToDelete);
      }

      // 3. Update any trees referencing variant names that were merged
      const variantNamesToMigrate = new Set(
        group.variants
          .map(v => v.name.trim())
          .filter(name => name.toLowerCase() !== canonicalName.toLowerCase())
      );

      if (trees && trees.length > 0 && variantNamesToMigrate.size > 0) {
        for (const tree of trees) {
          if (
            tree.species?.trim().toLowerCase() === group.plantName.toLowerCase() &&
            tree.variety &&
            variantNamesToMigrate.has(tree.variety.trim())
          ) {
            await fb.update('trees', tree.id, { variety: canonicalName });
          }
        }
      }

      // 4. Update any seedlings referencing variant names that were merged
      if (seedlings && seedlings.length > 0 && variantNamesToMigrate.size > 0) {
        for (const seedling of seedlings) {
          if (
            seedling.vegetable?.trim().toLowerCase() === group.plantName.toLowerCase() &&
            seedling.variety &&
            variantNamesToMigrate.has(seedling.variety.trim())
          ) {
            await fb.update('seedlings', seedling.id, { variety: canonicalName });
          }
        }
      }

      if (onSuccessToast) {
        onSuccessToast(`Variété « ${canonicalName} » (${group.plantName}) fusionnée avec succès (${group.variants.length} variantes consolidées).`);
      }
    } catch (err) {
      console.error('Error merging variety group:', err);
      alert('Une erreur est survenue lors de la fusion du groupe.');
    } finally {
      setMergingGroupId(null);
    }
  };

  // Bulk merge all exact matches and high-similarity matches (>= 90%)
  const handleBulkMergeEvident = async () => {
    const highConfidenceGroups = groups.filter(g => g.isExactMatch || g.maxSimilarity >= 90);
    if (highConfidenceGroups.length === 0) return;

    setIsBulkMerging(true);
    try {
      let mergedCount = 0;
      for (const group of highConfidenceGroups) {
        await handleMergeGroup(group);
        mergedCount++;
      }
      if (onSuccessToast) {
        onSuccessToast(`${mergedCount} groupe(s) de doublons et variantes fusionnés avec succès !`);
      }
    } catch (err) {
      console.error('Error bulk merging:', err);
      alert('Une erreur est survenue lors de la fusion automatique.');
    } finally {
      setIsBulkMerging(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        
        {/* Modal Header */}
        <div className="p-6 border-b border-stone-100 flex items-center justify-between bg-stone-50/70">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-100 text-amber-700 rounded-2xl shadow-xs">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-serif font-semibold text-stone-900 flex items-center gap-2">
                Détecteur de Doublons & Variantes Proches
              </h2>
              <p className="text-xs text-stone-500">
                Identifie les orthographes proches (ex: Reine Claude d'Oullins), accents, tirets et doublons exacts pour les fusionner proprement.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters & Controls Bar */}
        <div className="p-4 border-b border-stone-100 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Filter by plant */}
            <div className="flex items-center gap-1.5 bg-stone-100 px-3 py-1.5 rounded-xl border border-stone-200">
              <TreePine className="w-3.5 h-3.5 text-stone-500" />
              <select
                value={selectedPlant}
                onChange={e => setSelectedPlant(e.target.value)}
                className="bg-transparent text-stone-800 font-medium focus:outline-none cursor-pointer"
              >
                <option value="">Toutes les plantes ({availablePlants.length})</option>
                {availablePlants.map(plant => (
                  <option key={plant} value={plant}>{plant}</option>
                ))}
              </select>
            </div>

            {/* Filter by duplicate type */}
            <div className="flex bg-stone-100 p-0.5 rounded-xl border border-stone-200">
              <button
                onClick={() => setFilterType('all')}
                className={`px-3 py-1 rounded-lg font-medium transition-all ${
                  filterType === 'all' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Tous ({groups.length})
              </button>
              <button
                onClick={() => setFilterType('exact')}
                className={`px-3 py-1 rounded-lg font-medium transition-all ${
                  filterType === 'exact' ? 'bg-white text-emerald-700 shadow-xs' : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Exacts ({exactCount})
              </button>
              <button
                onClick={() => setFilterType('fuzzy')}
                className={`px-3 py-1 rounded-lg font-medium transition-all ${
                  filterType === 'fuzzy' ? 'bg-white text-amber-700 shadow-xs' : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                Orthographe proche ({fuzzyCount})
              </button>
            </div>
          </div>

          {/* Sensitivity Setting */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-stone-500 text-[11px]">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Sensibilité :</span>
              <select
                value={sensitivity}
                onChange={e => setSensitivity(Number(e.target.value))}
                className="bg-stone-50 border border-stone-200 rounded-lg px-2 py-0.5 text-stone-700 font-medium cursor-pointer"
              >
                <option value={90}>Stricte (≥90%)</option>
                <option value={75}>Équilibrée (≥75%)</option>
                <option value={65}>Large (≥65%)</option>
              </select>
            </div>

            {/* Bulk merge button */}
            {groups.length > 0 && (
              <button
                type="button"
                disabled={isBulkMerging}
                onClick={handleBulkMergeEvident}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-medium rounded-xl transition-all shadow-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                title="Fusionne automatiquement tous les doublons évidents en conservant la meilleure orthographe"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isBulkMerging ? 'animate-spin' : ''}`} />
                <span>{isBulkMerging ? 'Fusion en cours...' : 'Fusionner les évidences'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-stone-50/50 custom-scrollbar">
          {displayedGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center text-stone-400 space-y-3">
              <div className="p-4 bg-emerald-50 text-emerald-600 rounded-full">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <p className="text-base font-serif font-medium text-stone-800">
                Aucun doublon ou variante proche détecté
              </p>
              <p className="text-xs text-stone-500 max-w-md">
                {selectedPlant 
                  ? `Les variétés pour « ${selectedPlant} » sont parfaitement propres et sans ambiguïté.`
                  : "Votre catalogue de plantes et variétés ne comporte actuellement aucun doublon ou variation d'orthographe."}
              </p>
            </div>
          ) : (
            displayedGroups.map((group) => {
              const currentCanonical = customCanonicalNames[group.id] || group.suggestedName;
              const isMergingThis = mergingGroupId === group.id;

              return (
                <div 
                  key={group.id} 
                  className="bg-white rounded-2xl border border-stone-200/80 p-5 shadow-xs hover:border-amber-300 transition-all space-y-4"
                >
                  {/* Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 bg-stone-100 text-stone-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-stone-200/60">
                        <TreePine className="w-3.5 h-3.5 text-stone-500" />
                        {group.plantName}
                      </span>
                      {group.isExactMatch ? (
                        <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-[11px] font-medium flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          Doublons exacts ({group.variants.length} copies)
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-medium flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-amber-600" />
                          Orthographe proche ({group.maxSimilarity}% de similarité)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIgnoredGroupIds(prev => new Set(prev).add(group.id))}
                        className="text-stone-400 hover:text-stone-600 text-xs px-2 py-1 rounded-lg hover:bg-stone-100 transition-colors"
                        title="Considérer comme des variétés distinctes"
                      >
                        Ignorer
                      </button>
                    </div>
                  </div>

                  {/* Variants List & Selection */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-stone-700">
                      Variantes identifiées dans votre base :
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {group.variants.map((v) => {
                        const isChosen = currentCanonical.toLowerCase() === v.name.toLowerCase();
                        return (
                          <div
                            key={v.id}
                            onClick={() => {
                              setCustomCanonicalNames(prev => ({ ...prev, [group.id]: v.name }));
                              setSelectedVariantIds(prev => ({ ...prev, [group.id]: v.id }));
                            }}
                            className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-2 ${
                              isChosen 
                                ? 'bg-amber-50/70 border-amber-400 text-amber-950 ring-2 ring-amber-400/20' 
                                : 'bg-stone-50/60 border-stone-200 text-stone-700 hover:bg-stone-100/70'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="radio"
                                  name={`canonical-${group.id}`}
                                  checked={isChosen}
                                  onChange={() => {}}
                                  className="text-amber-600 focus:ring-amber-500 w-3.5 h-3.5"
                                />
                                <span className="text-xs font-bold truncate">{v.name}</span>
                              </div>
                              <div className="text-[11px] text-stone-500 mt-1 pl-5 space-x-2">
                                {v.treesCount > 0 && (
                                  <span className="text-emerald-700 font-medium">
                                    🌳 {v.treesCount} arbre(s)
                                  </span>
                                )}
                                {v.seedlingsCount > 0 && (
                                  <span className="text-teal-700 font-medium">
                                    🌱 {v.seedlingsCount} semis
                                  </span>
                                )}
                                {v.attributes && Object.keys(v.attributes).length > 0 && (
                                  <span className="text-stone-600">
                                    ✨ Fiche renseignée
                                  </span>
                                )}
                              </div>
                            </div>
                            {isChosen && (
                              <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider bg-amber-200/70 px-1.5 py-0.5 rounded">
                                Retenu
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Canonical Name Editor & Merge Trigger */}
                  <div className="pt-2 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-stone-50/50 p-3 rounded-xl">
                    <div className="flex-1 flex items-center gap-2">
                      <span className="text-xs text-stone-500 whitespace-nowrap font-medium">
                        Orthographe finale :
                      </span>
                      <input
                        type="text"
                        value={currentCanonical}
                        onChange={e => setCustomCanonicalNames(prev => ({ ...prev, [group.id]: e.target.value }))}
                        className="flex-1 px-3 py-1.5 bg-white border border-stone-200 rounded-lg text-xs font-semibold text-stone-900 focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                        placeholder="Nom final après fusion"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={isMergingThis || !currentCanonical.trim()}
                      onClick={() => handleMergeGroup(group)}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-medium rounded-xl text-xs transition-all shadow-xs flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Check className={`w-3.5 h-3.5 ${isMergingThis ? 'animate-spin' : ''}`} />
                      <span>{isMergingThis ? 'Fusion...' : `Fusionner les ${group.variants.length} variantes`}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-stone-100 bg-stone-50/70 flex items-center justify-between text-xs text-stone-500">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-stone-400" />
            <span>
              La fusion met à jour automatiquement les arbres du verger et les semis associés à cette variété.
            </span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-medium rounded-xl transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

interface DeletePlantModalProps {
  isOpen: boolean;
  onClose: () => void;
  plant: any | null;
  allPlants: any[];
  trees: any[] | undefined;
  seedlings: any[] | undefined;
  config: any[] | undefined;
  encyclopedia: any[] | undefined;
  onDeleted?: (plantName: string, actionDesc: string) => void;
}

export function DeletePlantModal({
  isOpen,
  onClose,
  plant,
  allPlants,
  trees,
  seedlings,
  config,
  encyclopedia,
  onDeleted,
}: DeletePlantModalProps) {
  const [deleteMode, setDeleteMode] = useState<'reassign' | 'cascade' | 'catalog_only'>('cascade');
  const [targetPlantName, setTargetPlantName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);

  // Identify matching trees and seedlings
  const plantName = plant?.name?.trim() || '';
  const plantNameLower = plantName.toLowerCase();

  const matchingTrees = useMemo(() => {
    if (!plantNameLower || !trees) return [];
    return trees.filter(t => (t.species || '').trim().toLowerCase() === plantNameLower);
  }, [plantNameLower, trees]);

  const matchingSeedlings = useMemo(() => {
    if (!plantNameLower || !seedlings) return [];
    return seedlings.filter(s => (s.vegetable || '').trim().toLowerCase() === plantNameLower);
  }, [plantNameLower, seedlings]);

  const matchingVarieties = useMemo(() => {
    if (!plant || !config) return [];
    const parentIds = new Set([plant.configId, plant.encyclopediaId, plant.id].filter(Boolean));
    return config.filter(c => c.type === 'variety' && parentIds.has(c.parentId));
  }, [plant, config]);

  // Candidates for reassignment (exclude the plant itself)
  const reassignmentCandidates = useMemo(() => {
    return allPlants
      .filter(p => (p.name || '').trim().toLowerCase() !== plantNameLower)
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [allPlants, plantNameLower]);

  const hasDependencies = matchingTrees.length > 0 || matchingSeedlings.length > 0;

  // Auto-pick intelligent target and default delete mode to deletion (cascade or catalog_only)
  React.useEffect(() => {
    if (!isOpen || !plantNameLower) return;
    
    setDeleteMode(hasDependencies ? 'cascade' : 'catalog_only');

    if (['mirabellier', 'mirabelier', 'quetschier', 'reine-claude', 'reine claude'].includes(plantNameLower)) {
      const prunier = reassignmentCandidates.find(p => p.name.toLowerCase().includes('prunier'));
      if (prunier) {
        setTargetPlantName(prunier.name);
      }
    } else if (reassignmentCandidates.length > 0) {
      setTargetPlantName(reassignmentCandidates[0].name);
    }
  }, [isOpen, plantNameLower, reassignmentCandidates, hasDependencies]);

  if (!isOpen || !plant) return null;

  const handleConfirm = async () => {
    setIsProcessing(true);
    try {
      // 1. Find all encyclopedia and config entries for this plant
      const encEntries = (encyclopedia || []).filter(
        e => (e.name || '').trim().toLowerCase() === plantNameLower
      );
      const confVegetables = (config || []).filter(
        c => c.type === 'vegetable' && (c.value || '').trim().toLowerCase() === plantNameLower
      );

      const allParentIds = new Set([
        plant.configId,
        plant.encyclopediaId,
        plant.id,
        ...encEntries.map(e => e.id),
        ...confVegetables.map(c => c.id),
      ].filter(Boolean));

      // 2. Handle trees and seedlings depending on chosen mode
      if (deleteMode === 'reassign' && targetPlantName) {
        const targetPlantObj = allPlants.find(
          p => p.name.trim().toLowerCase() === targetPlantName.trim().toLowerCase()
        );
        const targetParentId = targetPlantObj?.encyclopediaId || targetPlantObj?.configId;

        // Reassign trees to target plant
        for (const t of matchingTrees) {
          await fb.update('trees', t.id, { 
            species: targetPlantName.trim(),
            // If tree variety is empty, use plantName as variety (e.g. Mirabellier -> Prunier, variety Mirabelle)
            variety: t.variety?.trim() ? t.variety.trim() : plantName
          });
        }

        // Reassign seedlings to target plant
        for (const s of matchingSeedlings) {
          await fb.update('seedlings', s.id, {
            vegetable: targetPlantName.trim(),
            variety: s.variety?.trim() ? s.variety.trim() : plantName
          });
        }

        // Reassign varieties to target plant's parent ID in config
        if (targetParentId) {
          for (const v of matchingVarieties) {
            await fb.update('config', v.id, { parentId: targetParentId });
          }
        }
      } else if (deleteMode === 'cascade') {
        // Delete all matching trees
        for (const t of matchingTrees) {
          await fb.delete('trees', t.id);
        }
        // Delete all matching seedlings
        for (const s of matchingSeedlings) {
          await fb.delete('seedlings', s.id);
        }
        // Delete varieties
        for (const v of matchingVarieties) {
          await fb.delete('config', v.id);
        }
      } else if (deleteMode === 'catalog_only') {
        // Delete varieties from catalog
        for (const v of matchingVarieties) {
          await fb.delete('config', v.id);
        }
      }

      // 3. Delete from encyclopedia
      for (const e of encEntries) {
        await fb.delete('encyclopedia', e.id);
      }

      // 4. Delete from config (type: 'vegetable')
      for (const c of confVegetables) {
        await fb.delete('config', c.id);
      }

      if (onDeleted) {
        const actionText = deleteMode === 'reassign' 
          ? `reclassée vers « ${targetPlantName} » et supprimée du catalogue`
          : 'supprimée définitivement';
        onDeleted(plantName, actionText);
      }

      onClose();
    } catch (err) {
      console.error('Error deleting plant:', err);
      alert('Une erreur est survenue lors de la suppression.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl border border-stone-200 w-full max-w-xl flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-6 border-b border-stone-100 flex items-center justify-between bg-stone-50/70">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-2xl shadow-xs ${
              hasDependencies ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
            }`}>
              {hasDependencies ? <Layers className="w-6 h-6" /> : <Trash2 className="w-6 h-6" />}
            </div>
            <div>
              <h2 className="text-xl font-serif font-semibold text-stone-900">
                Supprimer « {plantName} »
              </h2>
              <p className="text-xs text-stone-500">
                Gestion des dépendances (arbres, semis, variétés) du catalogue.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {hasDependencies ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-2 text-xs text-amber-900">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Cette plante est actuellement utilisée dans votre jardin / verger :</span>
              </div>
              <ul className="list-disc list-inside space-y-1 pl-1 text-amber-800">
                {matchingTrees.length > 0 && (
                  <li>
                    <strong>{matchingTrees.length} arbre(s)</strong> dans « Mon Verger » (ex: {matchingTrees.map(t => t.variety ? `${t.species} ${t.variety}` : t.species).slice(0, 3).join(', ')}{matchingTrees.length > 3 ? '...' : ''})
                  </li>
                )}
                {matchingSeedlings.length > 0 && (
                  <li>
                    <strong>{matchingSeedlings.length} semis</strong> enregistré(s)
                  </li>
                )}
                {matchingVarieties.length > 0 && (
                  <li>
                    <strong>{matchingVarieties.length} variété(s)</strong> enregistrée(s)
                  </li>
                )}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-stone-600">
              Voulez-vous vraiment supprimer <strong>« {plantName} »</strong> ?
              {matchingVarieties.length > 0 && (
                <span className="block mt-1 text-xs text-stone-500">
                  Ses {matchingVarieties.length} variété(s) associée(s) seront également retirées du catalogue.
                </span>
              )}
            </p>
          )}

          {hasDependencies && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-stone-700">
                Que souhaitez-vous faire des éléments existants ?
              </label>

              {/* Option 1: Reassign / Merge into another plant */}
              <div 
                onClick={() => setDeleteMode('reassign')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all space-y-2.5 ${
                  deleteMode === 'reassign'
                    ? 'bg-emerald-50/70 border-emerald-400 text-emerald-950 ring-2 ring-emerald-400/20'
                    : 'bg-stone-50/70 border-stone-200 text-stone-700 hover:bg-stone-100/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="deleteMode"
                      checked={deleteMode === 'reassign'}
                      onChange={() => setDeleteMode('reassign')}
                      className="text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-xs font-bold text-stone-900">
                      Reclasser & fusionner vers une autre plante (Recommandé)
                    </span>
                  </div>
                  <span className="text-[10px] uppercase font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    Sans perte
                  </span>
                </div>
                <p className="text-xs text-stone-600 pl-6">
                  Transfère les arbres, semis et variétés vers la plante cible (ex: transformer <em>Mirabellier</em> ou <em>Quetschier</em> en <em>Prunier</em>), puis supprime la fiche « {plantName} ».
                </p>

                {deleteMode === 'reassign' && (
                  <div className="pl-6 pt-1 flex items-center gap-2">
                    <span className="text-xs text-stone-500 font-medium">Plante cible :</span>
                    <select
                      value={targetPlantName}
                      onChange={e => setTargetPlantName(e.target.value)}
                      className="bg-white border border-stone-300 rounded-xl px-3 py-1.5 text-xs font-semibold text-stone-900 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 cursor-pointer"
                    >
                      {reassignmentCandidates.map(p => (
                        <option key={p.id} value={p.name}>{p.name} ({p.category})</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Option 2: Cascade Delete Everything */}
              <div 
                onClick={() => setDeleteMode('cascade')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all space-y-1.5 ${
                  deleteMode === 'cascade'
                    ? 'bg-red-50/70 border-red-400 text-red-950 ring-2 ring-red-400/20'
                    : 'bg-stone-50/70 border-stone-200 text-stone-700 hover:bg-stone-100/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="deleteMode"
                      checked={deleteMode === 'cascade'}
                      onChange={() => setDeleteMode('cascade')}
                      className="text-red-600 focus:ring-red-500"
                    />
                    <span className="text-xs font-bold text-stone-900">
                      Supprimer la plante ET tous les arbres/semis associés
                    </span>
                  </div>
                  <span className="text-[10px] uppercase font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                    Destructif
                  </span>
                </div>
                <p className="text-xs text-stone-600 pl-6">
                  Supprime définitivement la fiche de l'encyclopédie ainsi que les {matchingTrees.length} arbre(s) et {matchingSeedlings.length} semis existants.
                </p>
              </div>

              {/* Option 3: Catalog only */}
              <div 
                onClick={() => setDeleteMode('catalog_only')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all space-y-1.5 ${
                  deleteMode === 'catalog_only'
                    ? 'bg-amber-50/70 border-amber-400 text-amber-950 ring-2 ring-amber-400/20'
                    : 'bg-stone-50/70 border-stone-200 text-stone-700 hover:bg-stone-100/60'
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="deleteMode"
                    checked={deleteMode === 'catalog_only'}
                    onChange={() => setDeleteMode('catalog_only')}
                    className="text-amber-600 focus:ring-amber-500"
                  />
                  <span className="text-xs font-bold text-stone-900">
                    Supprimer uniquement la fiche du catalogue
                  </span>
                </div>
                <p className="text-xs text-stone-600 pl-6">
                  Retire la plante du catalogue des plantes sans toucher aux arbres existants dans le verger.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-stone-100 bg-stone-50/70 flex items-center justify-end gap-2 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-medium rounded-xl transition-colors cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleConfirm}
            className={`px-5 py-2 text-white font-medium rounded-xl transition-all shadow-xs flex items-center gap-2 disabled:opacity-50 cursor-pointer ${
              deleteMode === 'reassign' 
                ? 'bg-emerald-600 hover:bg-emerald-700' 
                : 'bg-red-600 hover:bg-red-700'
            }`}
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Traitement en cours...</span>
              </>
            ) : deleteMode === 'reassign' ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Reclasser vers {targetPlantName}</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirmer la suppression</span>
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
}

export interface PlantCatalogExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  plants: ExportPlantItem[];
  filteredPlants: ExportPlantItem[];
  selectedPlant: ExportPlantItem | null;
  healthIssues: ExportHealthItem[];
  attributeTypes?: Array<{ id: string; value: string }>;
  activeFilterCategory?: string | string[];
  searchTerm?: string;
}

type ExportType = 'summary_xlsx' | 'detailed_xlsx' | 'summary_csv' | 'detailed_csv' | 'json' | 'health_csv';
type ExportScope = 'all' | 'filtered' | 'selected';

export function PlantCatalogExportModal({
  isOpen,
  onClose,
  plants,
  filteredPlants,
  selectedPlant,
  healthIssues,
  attributeTypes = [],
  activeFilterCategory,
  searchTerm
}: PlantCatalogExportModalProps) {
  const [exportType, setExportType] = useState<ExportType>('summary_xlsx');
  const [exportScope, setExportScope] = useState<ExportScope>('all');
  const [delimiter, setDelimiter] = useState<';' | ','>(';');
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const isExcelExport = exportType === 'summary_xlsx' || exportType === 'detailed_xlsx';
  const isCsvExport = exportType === 'summary_csv' || exportType === 'detailed_csv' || exportType === 'health_csv';

  // Determine target plants based on scope
  const targetPlants = useMemo(() => {
    if (exportScope === 'selected' && selectedPlant) {
      return [selectedPlant];
    }
    if (exportScope === 'filtered') {
      return filteredPlants;
    }
    return plants;
  }, [exportScope, selectedPlant, filteredPlants, plants]);

  // Tabular rows for Excel export preview
  const excelRows = useMemo(() => {
    if (exportType === 'summary_xlsx') {
      return buildPlantsSummaryRows(targetPlants);
    }
    if (exportType === 'detailed_xlsx') {
      return buildPlantVarietiesDetailedRows(targetPlants, attributeTypes);
    }
    return [];
  }, [exportType, targetPlants, attributeTypes]);

  // Generate exported content according to selections (used for CSV/JSON download & clipboard copy)
  const generatedContent = useMemo(() => {
    if (exportType === 'summary_xlsx') {
      return excelRows
        .map(row => row.map(cell => String(cell ?? '').replace(/\t|\r?\n/g, ' ')).join('\t'))
        .join('\n');
    }
    if (exportType === 'detailed_xlsx') {
      return excelRows
        .map(row => row.map(cell => String(cell ?? '').replace(/\t|\r?\n/g, ' ')).join('\t'))
        .join('\n');
    }
    if (exportType === 'summary_csv') {
      return generatePlantsSummaryCSV(targetPlants, delimiter);
    }
    if (exportType === 'detailed_csv') {
      return generatePlantVarietiesDetailedCSV(targetPlants, attributeTypes, delimiter);
    }
    if (exportType === 'health_csv') {
      return generateHealthIssuesCSV(healthIssues, delimiter);
    }
    if (exportType === 'json') {
      return generateCatalogJSON(targetPlants, exportScope === 'all' ? healthIssues : [], attributeTypes);
    }
    return '';
  }, [exportType, excelRows, targetPlants, healthIssues, attributeTypes, delimiter, exportScope]);

  if (!isOpen) return null;

  const totalVarietiesCount = targetPlants.reduce((acc, p) => acc + (p.varieties?.length || 0), 0);

  const getSuggestedFilename = () => {
    const dateStr = new Date().toISOString().split('T')[0];
    const catStr = Array.isArray(activeFilterCategory) ? activeFilterCategory.join('_') : activeFilterCategory;
    const categorySuffix = catStr && exportScope === 'filtered' 
      ? `_${catStr.toLowerCase().replace(/[^a-z0-9]/g, '_')}` 
      : '';
    
    if (exportType === 'summary_xlsx') {
      return `catalogue_plantes_synthese${categorySuffix}_${dateStr}.xlsx`;
    }
    if (exportType === 'detailed_xlsx') {
      return `catalogue_varietes_detaille${categorySuffix}_${dateStr}.xlsx`;
    }
    if (exportType === 'summary_csv') {
      return `catalogue_plantes_synthese${categorySuffix}_${dateStr}.csv`;
    }
    if (exportType === 'detailed_csv') {
      return `catalogue_varietes_detaille${categorySuffix}_${dateStr}.csv`;
    }
    if (exportType === 'health_csv') {
      return `catalogue_fiches_sante_${dateStr}.csv`;
    }
    if (exportType === 'json') {
      return `catalogue_plantes_complet${categorySuffix}_${dateStr}.json`;
    }
    return `export_catalogue_${dateStr}.txt`;
  };

  const handleDownload = () => {
    const filename = getSuggestedFilename();
    if (exportType === 'summary_xlsx') {
      downloadPlantsSummaryXLSX(targetPlants, filename);
      return;
    }
    if (exportType === 'detailed_xlsx') {
      downloadPlantVarietiesDetailedXLSX(targetPlants, attributeTypes, filename);
      return;
    }
    const mimeType = exportType === 'json' 
      ? 'application/json;charset=utf-8;' 
      : 'text/csv;charset=utf-8;';
    downloadFile(generatedContent, filename, mimeType);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif text-lg font-medium text-stone-900">
                Exporter le Catalogue des Plantes
              </h3>
              <p className="text-xs text-stone-500">
                Transférez vos données vers Excel (.xlsx), CSV, Google Sheets ou JSON
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-600 rounded-lg hover:bg-stone-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 custom-scrollbar">
          
          {/* Format selection */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-stone-500 uppercase tracking-wider">
              1. Format d'exportation
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              
              <button
                type="button"
                onClick={() => setExportType('summary_xlsx')}
                className={`p-3.5 text-left rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                  exportType === 'summary_xlsx'
                    ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className={`w-4 h-4 shrink-0 ${exportType === 'summary_xlsx' ? 'text-emerald-700' : 'text-emerald-600'}`} />
                  <span className="text-sm font-semibold text-stone-900">Excel Synthétique (.xlsx)</span>
                  <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full ml-auto shrink-0">Recommandé</span>
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Classeur Excel prêt à l'emploi (filtres auto, colonnes ajustées) : 1 ligne par plante avec ses variétés regroupées, calendrier et conseils.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setExportType('detailed_xlsx')}
                className={`p-3.5 text-left rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                  exportType === 'detailed_xlsx'
                    ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Layers className={`w-4 h-4 shrink-0 ${exportType === 'detailed_xlsx' ? 'text-emerald-700' : 'text-emerald-600'}`} />
                  <span className="text-sm font-semibold text-stone-900">Excel Complet par Variété (.xlsx)</span>
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Classeur Excel détaillé : 1 ligne par variété avec quantité, dates, porte-greffes, emplacements, hauteurs, envergures et tous les attributs.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setExportType('summary_csv')}
                className={`p-3.5 text-left rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                  exportType === 'summary_csv'
                    ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className={`w-4 h-4 shrink-0 ${exportType === 'summary_csv' ? 'text-emerald-600' : 'text-stone-500'}`} />
                  <span className="text-sm font-semibold text-stone-900">Tableur CSV Synthétique</span>
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  1 ligne par plante au format texte universel (CSV) pour Google Sheets, Notion ou import externe.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setExportType('detailed_csv')}
                className={`p-3.5 text-left rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                  exportType === 'detailed_csv'
                    ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Layers className={`w-4 h-4 shrink-0 ${exportType === 'detailed_csv' ? 'text-emerald-600' : 'text-stone-500'}`} />
                  <span className="text-sm font-semibold text-stone-900">Tableur CSV Complet par Variété</span>
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  1 ligne par variété au format CSV avec tout le détail et les attributs dynamiques.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setExportType('json')}
                className={`p-3.5 text-left rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                  exportType === 'json'
                    ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileJson className={`w-4 h-4 shrink-0 ${exportType === 'json' ? 'text-emerald-600' : 'text-stone-500'}`} />
                  <span className="text-sm font-semibold text-stone-900">Sauvegarde Complète JSON</span>
                  <span className="text-[10px] font-bold bg-sky-100 text-sky-800 px-1.5 py-0.5 rounded-full ml-auto shrink-0">Archive</span>
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Sauvegarde intégrale du catalogue (plantes, variétés, exemplaires, attributs nommés, périodes, hauteurs, envergures et fiches santé).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setExportType('health_csv')}
                className={`p-3.5 text-left rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                  exportType === 'health_csv'
                    ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Stethoscope className={`w-4 h-4 shrink-0 ${exportType === 'health_csv' ? 'text-rose-600' : 'text-stone-500'}`} />
                  <span className="text-sm font-semibold text-stone-900">Santé & Ravageurs (CSV)</span>
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Export des fiches ravageurs, maladies, symptômes et solutions naturelles ({healthIssues.length} fiches).
                </p>
              </button>

            </div>
          </div>

          {/* Scope selection (if not health_csv) */}
          {exportType !== 'health_csv' && (
            <div className="space-y-2.5">
              <label className="block text-xs font-bold text-stone-500 uppercase tracking-wider">
                2. Périmètre des données à exporter
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setExportScope('all')}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-medium transition-all text-left flex items-center justify-between ${
                    exportScope === 'all'
                      ? 'border-emerald-500 bg-emerald-50/60 text-emerald-900 font-semibold'
                      : 'border-stone-200 text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <Leaf className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Tout le catalogue</span>
                  </div>
                  <span className="text-[10px] bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded-full shrink-0">
                    {plants.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setExportScope('filtered')}
                  disabled={filteredPlants.length === plants.length && !activeFilterCategory && !searchTerm}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-medium transition-all text-left flex items-center justify-between ${
                    exportScope === 'filtered'
                      ? 'border-emerald-500 bg-emerald-50/60 text-emerald-900 font-semibold'
                      : 'border-stone-200 text-stone-700 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <Filter className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">
                      {activeFilterCategory ? `Catégorie : ${activeFilterCategory}` : (searchTerm ? `Recherche : "${searchTerm}"` : 'Filtre actuel')}
                    </span>
                  </div>
                  <span className="text-[10px] bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded-full shrink-0">
                    {filteredPlants.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setExportScope('selected')}
                  disabled={!selectedPlant}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-medium transition-all text-left flex items-center justify-between ${
                    exportScope === 'selected'
                      ? 'border-emerald-500 bg-emerald-50/60 text-emerald-900 font-semibold'
                      : 'border-stone-200 text-stone-700 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">{selectedPlant ? selectedPlant.name : 'Plante ouverte'}</span>
                  </div>
                  <span className="text-[10px] bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded-full shrink-0">
                    {selectedPlant ? '1' : '0'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* CSV Delimiter (only for CSV exports) */}
          {isCsvExport && (
            <div className="space-y-2">
              <label className="block text-xs font-bold text-stone-500 uppercase tracking-wider">
                3. Séparateur CSV
              </label>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="radio"
                    name="csv_delimiter"
                    checked={delimiter === ';'}
                    onChange={() => setDelimiter(';')}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Point-virgule (<strong>;</strong>) — Recommandé pour Excel français</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="radio"
                    name="csv_delimiter"
                    checked={delimiter === ','}
                    onChange={() => setDelimiter(',')}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Virgule (<strong>,</strong>) — Recommandé pour Google Sheets / Notion</span>
                </label>
              </div>
            </div>
          )}

          {/* Quick Summary Info Box */}
          <div className="p-3.5 bg-stone-50 border border-stone-200/80 rounded-xl flex items-center justify-between text-xs text-stone-600">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <span>
                Export prêt : <strong>{exportType === 'health_csv' ? healthIssues.length : targetPlants.length}</strong> {exportType === 'health_csv' ? 'fiches santé' : 'espèces'}
                {exportType !== 'health_csv' && ` (${totalVarietiesCount} variétés répertoriées)`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPreview(!showPreview)}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-900 flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{showPreview ? 'Masquer l\'aperçu' : 'Aperçu des données'}</span>
            </button>
          </div>

          {/* Preview */}
          {showPreview && (
            <div className="space-y-1.5 animate-in fade-in duration-200">
              <label className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                {isExcelExport
                  ? `Aperçu Excel (${Math.max(excelRows.length - 1, 0)} lignes — extrait)`
                  : 'Aperçu brut (extrait)'}
              </label>
              {isExcelExport && excelRows.length > 0 ? (
                <div className="border border-stone-200 rounded-xl overflow-auto max-h-56 custom-scrollbar bg-white">
                  <table className="w-full text-[11px] text-left border-collapse whitespace-nowrap">
                    <thead className="bg-emerald-50 text-emerald-900 sticky top-0">
                      <tr>
                        {excelRows[0].map((header, idx) => (
                          <th key={idx} className="px-2.5 py-1.5 font-semibold border-b border-r border-emerald-200/70 last:border-r-0">
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 text-stone-700">
                      {excelRows.slice(1, 13).map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-stone-50">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-2.5 py-1 border-r border-stone-100 last:border-r-0 max-w-[200px] truncate" title={String(cell ?? '')}>
                              {String(cell ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {excelRows.length > 13 && (
                    <div className="px-3 py-1.5 text-[10px] text-stone-500 bg-stone-50 border-t border-stone-100">
                      ... et {excelRows.length - 13} autre(s) ligne(s) dans le classeur .xlsx téléchargé
                    </div>
                  )}
                </div>
              ) : (
                <pre className="p-3 bg-stone-900 text-stone-100 rounded-xl text-[11px] font-mono overflow-x-auto max-h-48 custom-scrollbar whitespace-pre">
                  {generatedContent.split('\n').slice(0, 15).join('\n')}
                  {generatedContent.split('\n').length > 15 ? '\n... (suite dans le fichier téléchargé)' : ''}
                </pre>
              )}
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-stone-50 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 text-xs font-medium rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-700 font-semibold">Copié dans le presse-papier !</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-stone-500" />
                <span>Copier dans le presse-papier</span>
              </>
            )}
          </button>

          <div className="flex gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 text-xs font-medium rounded-xl transition-colors"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex-1 sm:flex-none px-5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-semibold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {isExcelExport
                  ? 'Télécharger (.xlsx)'
                  : exportType === 'json'
                    ? 'Télécharger (.json)'
                    : 'Télécharger (.csv)'}
              </span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

export type ExactDuplicateKind = 'encyclopedia_plant' | 'config_vegetable' | 'config_variety';

export interface ExactDuplicateEntryDetail {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface ExactDuplicateEntry {
  id: string;
  name: string;
  subtitle?: string;
  categories?: string[];
  color?: string;
  score: number;
  linkedVarietiesCount?: number;
  linkedItemsCount?: number;
  tipsPreview?: string;
  details: ExactDuplicateEntryDetail[];
}

export interface ExactDuplicateGroup {
  key: string;
  kind: ExactDuplicateKind;
  title: string;
  plantName?: string;
  recommendedKeepId: string;
  entries: ExactDuplicateEntry[];
}

export interface ExactDuplicateReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: any[] | undefined;
  encyclopedia: any[] | undefined;
  trees: any[] | undefined;
  seedlings: any[] | undefined;
  initialPlantFilter?: string;
  onSuccessToast?: (msg: string) => void;
}

function formatShortId(id: string): string {
  if (!id) return '';
  if (id.length <= 12) return id;
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}

function formatCategoriesList(raw: any): string[] {
  if (Array.isArray(raw?.categories) && raw.categories.length > 0) {
    return raw.categories.filter(Boolean).map(String);
  }
  if (raw?.category) return [String(raw.category)];
  return [];
}

function getKindMeta(kind: ExactDuplicateKind) {
  if (kind === 'encyclopedia_plant') {
    return {
      label: 'Plante (Encyclopédie)',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    };
  }
  if (kind === 'config_vegetable') {
    return {
      label: 'Plante (Catalogue)',
      badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    };
  }
  return {
    label: 'Variété',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
  };
}

export function ExactDuplicateReviewModal({
  isOpen,
  onClose,
  config,
  encyclopedia,
  trees,
  seedlings,
  initialPlantFilter,
  onSuccessToast,
}: ExactDuplicateReviewModalProps) {
  const [selectedGroupKeys, setSelectedGroupKeys] = useState<Set<string>>(new Set());
  const [keepIdByGroup, setKeepIdByGroup] = useState<Record<string, string>>({});
  const [isProcessing, setIsProcessing] = useState(false);

  const groups: ExactDuplicateGroup[] = useMemo(() => {
    if (!isOpen) return [];
    const result: ExactDuplicateGroup[] = [];
    const normalizedPlantFilter = initialPlantFilter?.trim().toLowerCase() || '';

    const configList = config || [];
    const encycList = encyclopedia || [];
    const treeList = trees || [];
    const seedlingList = seedlings || [];

    const varietiesByParentId = new Map<string, any[]>();
    configList.filter((c: any) => c.type === 'variety').forEach((v: any) => {
      if (!v.parentId) return;
      if (!varietiesByParentId.has(v.parentId)) varietiesByParentId.set(v.parentId, []);
      varietiesByParentId.get(v.parentId)!.push(v);
    });

    const parentIdToPlantName = new Map<string, string>();
    encycList.forEach((e: any) => {
      if (e.id && e.name) parentIdToPlantName.set(e.id, String(e.name).trim());
    });
    configList.filter((c: any) => c.type === 'vegetable').forEach((c: any) => {
      if (c.id && c.value) parentIdToPlantName.set(c.id, String(c.value).trim());
    });

    // 1. Duplicate plant entries in encyclopedia (skip when filtering for a single plant's varieties)
    if (!normalizedPlantFilter) {
      const encycGroups = new Map<string, any[]>();
      encycList.forEach((e: any) => {
        const k = (e.name || '').trim().toLowerCase();
        if (!k) return;
        if (!encycGroups.has(k)) encycGroups.set(k, []);
        encycGroups.get(k)!.push(e);
      });

      encycGroups.forEach((entries, k) => {
        if (entries.length < 2) return;
        const mapped: ExactDuplicateEntry[] = entries.map((e: any) => {
          const linkedVars = varietiesByParentId.get(e.id)?.length || 0;
          const tipsStr = e.tips ? String(e.tips).trim() : '';
          const goodCount = Array.isArray(e.goodCompanions) ? e.goodCompanions.filter(Boolean).length : 0;
          const badCount = Array.isArray(e.badCompanions) ? e.badCompanions.filter(Boolean).length : 0;
          const score =
            linkedVars * 20 +
            tipsStr.length +
            (e.plantingPeriod ? 15 : 0) +
            (e.harvestPeriod ? 15 : 0) +
            (e.sowingPeriod ? 12 : 0) +
            (e.exposure ? 6 : 0) +
            (e.waterNeeds ? 6 : 0) +
            (e.spacing ? 8 : 0) +
            (e.heightCm ? 8 : 0) +
            (e.pricePerKg ? 6 : 0) +
            (goodCount + badCount) * 3;

          const details: ExactDuplicateEntryDetail[] = [];
          if (linkedVars > 0) details.push({ label: 'Variétés rattachées', value: String(linkedVars), highlight: true });
          if (e.sowingPeriod) details.push({ label: 'Semis', value: String(e.sowingPeriod) });
          if (e.plantingPeriod) details.push({ label: 'Plantation', value: String(e.plantingPeriod) });
          if (e.harvestPeriod) details.push({ label: 'Récolte', value: String(e.harvestPeriod) });
          if (e.exposure) details.push({ label: 'Exposition', value: String(e.exposure) });
          if (e.waterNeeds) details.push({ label: 'Eau', value: String(e.waterNeeds) });
          if (e.spacing) details.push({ label: 'Espacement', value: `${e.spacing} cm` });
          if (e.heightCm) details.push({ label: 'Hauteur', value: `${e.heightCm} cm` });
          if (e.pricePerKg) details.push({ label: 'Prix', value: `${e.pricePerKg} €/kg` });
          if (goodCount > 0 || badCount > 0) {
            details.push({ label: 'Compagnons', value: `${goodCount} bon(s) / ${badCount} mauvais` });
          }

          return {
            id: e.id,
            name: e.name || '(Sans nom)',
            categories: formatCategoriesList(e),
            color: e.color,
            score,
            linkedVarietiesCount: linkedVars,
            tipsPreview: tipsStr ? (tipsStr.length > 140 ? `${tipsStr.slice(0, 140)}…` : tipsStr) : undefined,
            details,
          };
        });

        mapped.sort((a, b) => b.score - a.score);
        result.push({
          key: `encyc:${k}`,
          kind: 'encyclopedia_plant',
          title: mapped[0].name,
          recommendedKeepId: mapped[0].id,
          entries: mapped,
        });
      });

      // 2. Duplicate vegetable entries in config
      const cfgVegGroups = new Map<string, any[]>();
      configList.filter((c: any) => c.type === 'vegetable').forEach((c: any) => {
        const k = (c.value || '').trim().toLowerCase();
        if (!k) return;
        if (!cfgVegGroups.has(k)) cfgVegGroups.set(k, []);
        cfgVegGroups.get(k)!.push(c);
      });

      cfgVegGroups.forEach((entries, k) => {
        if (entries.length < 2) return;
        const mapped: ExactDuplicateEntry[] = entries.map((c: any) => {
          const linkedVars = varietiesByParentId.get(c.id)?.length || 0;
          const score =
            linkedVars * 25 +
            (c.category || (c.categories?.length || 0) > 0 ? 10 : 0) +
            (c.color ? 5 : 0) +
            (c.icon ? 5 : 0) +
            (c.plantingPeriod ? 10 : 0) +
            (c.harvestPeriod ? 10 : 0) +
            (c.sowingPeriod ? 8 : 0) +
            (c.spacing ? 6 : 0) +
            (c.heightCm ? 6 : 0) +
            (c.tips ? String(c.tips).length : 0);

          const details: ExactDuplicateEntryDetail[] = [];
          details.push({ label: 'Variétés rattachées', value: String(linkedVars), highlight: linkedVars > 0 });
          if (c.sowingPeriod) details.push({ label: 'Semis', value: String(c.sowingPeriod) });
          if (c.plantingPeriod) details.push({ label: 'Plantation', value: String(c.plantingPeriod) });
          if (c.harvestPeriod) details.push({ label: 'Récolte', value: String(c.harvestPeriod) });
          if (c.spacing) details.push({ label: 'Espacement', value: `${c.spacing} cm` });
          if (c.heightCm) details.push({ label: 'Hauteur', value: `${c.heightCm} cm` });
          if (c.icon) details.push({ label: 'Icône', value: String(c.icon) });

          return {
            id: c.id,
            name: c.value || '(Sans nom)',
            categories: formatCategoriesList(c),
            color: c.color,
            score,
            linkedVarietiesCount: linkedVars,
            tipsPreview: c.tips ? String(c.tips).slice(0, 120) : undefined,
            details,
          };
        });

        mapped.sort((a, b) => b.score - a.score);
        result.push({
          key: `cfgveg:${k}`,
          kind: 'config_vegetable',
          title: mapped[0].name,
          recommendedKeepId: mapped[0].id,
          entries: mapped,
        });
      });
    }

    // 3. Duplicate variety entries in config
    const varGroups = new Map<string, any[]>();
    configList.filter((c: any) => c.type === 'variety').forEach((v: any) => {
      const varName = (v.value || '').trim().toLowerCase();
      if (!varName) return;
      const plantDisplay = parentIdToPlantName.get(v.parentId) || '';
      const plantKey = plantDisplay ? plantDisplay.toLowerCase() : (v.parentId || 'orphan');
      if (normalizedPlantFilter && plantKey !== normalizedPlantFilter) return;

      const key = `${plantKey}___${varName}`;
      if (!varGroups.has(key)) varGroups.set(key, []);
      varGroups.get(key)!.push(v);
    });

    varGroups.forEach((entries, key) => {
      if (entries.length < 2) return;
      const plantLabel = parentIdToPlantName.get(entries[0].parentId) || 'Plante inconnue';
      const mapped: ExactDuplicateEntry[] = entries.map((v: any) => {
        const attrs = v.attributes && typeof v.attributes === 'object' ? v.attributes : {};
        const nonEmptyAttrKeys = Object.keys(attrs).filter(
          (ak) => attrs[ak] !== undefined && attrs[ak] !== null && String(attrs[ak]).trim() !== ''
        );
        const linkedTrees = treeList.filter(
          (t: any) =>
            t.varietyConfigId === v.id ||
            (t.variety && String(t.variety).trim().toLowerCase() === String(v.value || '').trim().toLowerCase() &&
              (t.species && String(t.species).trim().toLowerCase() === plantLabel.toLowerCase()))
        ).length;
        const linkedSeedlings = seedlingList.filter(
          (s: any) =>
            s.varietyConfigId === v.id ||
            (s.variety && String(s.variety).trim().toLowerCase() === String(v.value || '').trim().toLowerCase() &&
              (s.vegetable && String(s.vegetable).trim().toLowerCase() === plantLabel.toLowerCase()))
        ).length;

        const score =
          nonEmptyAttrKeys.length * 10 +
          (attrs.comment ? 8 : 0) +
          (attrs.quantity ? Number(attrs.quantity) : 0) +
          linkedTrees * 5 +
          linkedSeedlings * 5;

        const details: ExactDuplicateEntryDetail[] = [];
        if (attrs.quantity !== undefined && attrs.quantity !== '') {
          details.push({ label: 'Quantité', value: String(attrs.quantity), highlight: true });
        }
        if (attrs.isTemporary || attrs.status === 'temporary') {
          details.push({ label: 'Statut', value: 'En projet (temporaire)' });
        }
        if (attrs.datePlanted) details.push({ label: 'Date plantation', value: String(attrs.datePlanted) });
        if (attrs.location) details.push({ label: 'Emplacement', value: String(attrs.location) });
        if (attrs.rootstock) details.push({ label: 'Porte-greffe', value: String(attrs.rootstock) });
        if (attrs.heightCm) details.push({ label: 'Hauteur', value: `${attrs.heightCm} cm` });
        if (attrs.spacingCm || attrs.spacing) details.push({ label: 'Envergure', value: `${attrs.spacingCm || attrs.spacing} cm` });
        if (attrs.harvestMonths && Array.isArray(attrs.harvestMonths) && attrs.harvestMonths.length > 0) {
          details.push({ label: 'Récolte', value: `${attrs.harvestMonths.length} mois renseigné(s)` });
        }
        details.push({ label: 'Attributs remplis', value: String(nonEmptyAttrKeys.length), highlight: nonEmptyAttrKeys.length > 0 });
        if (linkedTrees > 0 || linkedSeedlings > 0) {
          details.push({ label: 'Liens verger / semis', value: `${linkedTrees} arbre(s), ${linkedSeedlings} semis` });
        }

        const commentStr = attrs.comment ? String(attrs.comment).trim() : '';

        return {
          id: v.id,
          name: v.value || '(Sans nom)',
          subtitle: plantLabel,
          score,
          linkedItemsCount: linkedTrees + linkedSeedlings,
          tipsPreview: commentStr ? (commentStr.length > 140 ? `${commentStr.slice(0, 140)}…` : commentStr) : undefined,
          details,
        };
      });

      mapped.sort((a, b) => b.score - a.score);
      result.push({
        key: `var:${key}`,
        kind: 'config_variety',
        title: `${plantLabel} — ${mapped[0].name}`,
        plantName: plantLabel,
        recommendedKeepId: mapped[0].id,
        entries: mapped,
      });
    });

    return result;
  }, [isOpen, config, encyclopedia, trees, seedlings, initialPlantFilter]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedGroupKeys(new Set(groups.map((g) => g.key)));
    const defaults: Record<string, string> = {};
    groups.forEach((g) => {
      defaults[g.key] = g.recommendedKeepId;
    });
    setKeepIdByGroup(defaults);
  }, [isOpen, groups]);

  if (!isOpen) return null;

  const toggleGroupSelection = (groupKey: string) => {
    setSelectedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const selectAllGroups = () => setSelectedGroupKeys(new Set(groups.map((g) => g.key)));
  const deselectAllGroups = () => setSelectedGroupKeys(new Set());

  const selectedGroups = groups.filter((g) => selectedGroupKeys.has(g.key));
  const selectedEncycDeleteCount = selectedGroups
    .filter((g) => g.kind === 'encyclopedia_plant')
    .reduce((acc, g) => acc + Math.max(g.entries.length - 1, 0), 0);
  const selectedConfigVegDeleteCount = selectedGroups
    .filter((g) => g.kind === 'config_vegetable')
    .reduce((acc, g) => acc + Math.max(g.entries.length - 1, 0), 0);
  const selectedVarietyDeleteCount = selectedGroups
    .filter((g) => g.kind === 'config_variety')
    .reduce((acc, g) => acc + Math.max(g.entries.length - 1, 0), 0);
  const totalSelectedToDelete =
    selectedEncycDeleteCount + selectedConfigVegDeleteCount + selectedVarietyDeleteCount;

  const handleConfirm = async () => {
    if (totalSelectedToDelete === 0 || isProcessing) return;
    setIsProcessing(true);
    try {
      const encycIdsToDelete: string[] = [];
      const configIdsToDelete: string[] = [];
      let reassignedVarietiesCount = 0;

      const allVarieties = (config || []).filter((c: any) => c.type === 'variety');

      for (const group of selectedGroups) {
        const keepId =
          keepIdByGroup[group.key] && group.entries.some((e) => e.id === keepIdByGroup[group.key])
            ? keepIdByGroup[group.key]
            : group.recommendedKeepId;
        const toDelete = group.entries.filter((e) => e.id !== keepId);

        if (group.kind === 'encyclopedia_plant' || group.kind === 'config_vegetable') {
          for (const delEntry of toDelete) {
            const linkedChildren = allVarieties.filter((v: any) => v.parentId === delEntry.id);
            for (const childVar of linkedChildren) {
              await fb.update('config', childVar.id, { parentId: keepId });
              reassignedVarietiesCount++;
            }
          }
        }

        if (group.kind === 'encyclopedia_plant') {
          encycIdsToDelete.push(...toDelete.map((e) => e.id));
        } else {
          configIdsToDelete.push(...toDelete.map((e) => e.id));
        }
      }

      if (encycIdsToDelete.length > 0) {
        await fb.batchDelete('encyclopedia', encycIdsToDelete);
      }
      if (configIdsToDelete.length > 0) {
        await fb.batchDelete('config', configIdsToDelete);
      }

      const plantDeleted = selectedEncycDeleteCount + selectedConfigVegDeleteCount;
      const summaryParts: string[] = [];
      if (plantDeleted > 0) summaryParts.push(`${plantDeleted} plante(s)`);
      if (selectedVarietyDeleteCount > 0) summaryParts.push(`${selectedVarietyDeleteCount} variété(s)`);
      const reassignNote =
        reassignedVarietiesCount > 0
          ? ` ${reassignedVarietiesCount} variété(s) rattachée(s) transférée(s) vers l'exemplaire conservé.`
          : '';

      if (onSuccessToast) {
        onSuccessToast(
          `Nettoyage terminé : ${totalSelectedToDelete} doublon(s) supprimé(s) (${summaryParts.join(', ')}).${reassignNote}`
        );
      }
      onClose();
    } catch (err) {
      console.error('Error cleaning selected duplicates:', err);
      alert('Une erreur est survenue lors du nettoyage des doublons.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 border-b border-stone-100 flex items-center justify-between bg-amber-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-amber-100 text-amber-700 rounded-xl shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-lg font-medium text-stone-900 truncate">
                Vérifier et nettoyer les doublons
              </h3>
              <p className="text-xs text-stone-600 mt-0.5">
                {initialPlantFilter
                  ? `Doublons de variétés pour « ${initialPlantFilter} » — choisissez l'exemplaire à conserver.`
                  : 'Comparez chaque doublon, choisissez l’exemplaire à conserver et cochez uniquement ce que vous souhaitez supprimer.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="p-1.5 text-stone-400 hover:text-stone-600 rounded-lg hover:bg-white/80 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls Bar */}
        {groups.length > 0 && (
          <div className="px-5 py-3 border-b border-stone-100 bg-stone-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-stone-700 font-medium">
              <span>
                <strong>{groups.length}</strong> groupe(s) de doublons détecté(s)
              </span>
              <span className="text-stone-300">•</span>
              <span className="text-stone-600">
                <strong>{selectedGroups.length}</strong> coché(s)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllGroups}
                className="px-2.5 py-1 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 rounded-lg font-medium transition-colors cursor-pointer"
              >
                Tout cocher
              </button>
              <button
                type="button"
                onClick={deselectAllGroups}
                className="px-2.5 py-1 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 rounded-lg font-medium transition-colors cursor-pointer"
              >
                Tout décocher
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 custom-scrollbar">
          {groups.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <p className="text-sm font-semibold text-stone-800">Aucun doublon exact détecté</p>
              <p className="text-xs text-stone-500">Votre catalogue est propre.</p>
            </div>
          ) : (
            groups.map((group) => {
              const isGroupChecked = selectedGroupKeys.has(group.key);
              const keepId = keepIdByGroup[group.key] || group.recommendedKeepId;
              const kindMeta = getKindMeta(group.kind);
              const reassignedCount =
                group.kind === 'encyclopedia_plant' || group.kind === 'config_vegetable'
                  ? group.entries
                      .filter((e) => e.id !== keepId)
                      .reduce((acc, e) => acc + (e.linkedVarietiesCount || 0), 0)
                  : 0;

              return (
                <div
                  key={group.key}
                  className={`rounded-2xl border transition-all overflow-hidden ${
                    isGroupChecked
                      ? 'border-amber-200 bg-white shadow-xs'
                      : 'border-stone-200 bg-stone-50/70 opacity-75'
                  }`}
                >
                  {/* Group Header */}
                  <div className="px-4 py-3 bg-stone-50/90 border-b border-stone-100 flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none min-w-0">
                      <input
                        type="checkbox"
                        checked={isGroupChecked}
                        onChange={() => toggleGroupSelection(group.key)}
                        className="w-4 h-4 rounded border-stone-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                      />
                      <span
                        className={`px-2 py-0.5 text-[10px] font-bold rounded-full border shrink-0 ${kindMeta.badgeClass}`}
                      >
                        {kindMeta.label}
                      </span>
                      <span className="text-sm font-semibold text-stone-900 truncate">
                        {group.title}
                      </span>
                      <span className="text-[11px] text-stone-500 shrink-0">
                        ({group.entries.length} exemplaires)
                      </span>
                    </label>
                    <span className="text-[11px] font-medium text-stone-500">
                      {isGroupChecked
                        ? `${group.entries.length - 1} doublon(s) à supprimer`
                        : 'Ignoré — aucune suppression'}
                    </span>
                  </div>

                  {/* Entries Comparison Grid */}
                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {group.entries.map((entry) => {
                      const isKept = entry.id === keepId;
                      const isRecommended = entry.id === group.recommendedKeepId;

                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() =>
                            setKeepIdByGroup((prev) => ({
                              ...prev,
                              [group.key]: entry.id,
                            }))
                          }
                          className={`p-3.5 text-left rounded-xl border-2 transition-all flex flex-col gap-2.5 cursor-pointer ${
                            isKept
                              ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/15'
                              : isGroupChecked
                                ? 'border-rose-200 bg-rose-50/25 hover:border-rose-300'
                                : 'border-stone-200 bg-white hover:border-stone-300'
                          }`}
                        >
                          {/* Entry Top Row */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                  isKept ? 'border-emerald-600 bg-emerald-600' : 'border-stone-300 bg-white'
                                }`}
                              >
                                {isKept && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                              </span>
                              {entry.color && (
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                                  style={{ backgroundColor: entry.color }}
                                />
                              )}
                              <span className="text-sm font-semibold text-stone-900 truncate">
                                {entry.name}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                              {isRecommended && (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 rounded-md">
                                  Recommandé
                                </span>
                              )}
                              {isKept ? (
                                <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-600 text-white rounded-full">
                                  À conserver
                                </span>
                              ) : isGroupChecked ? (
                                <span className="px-2 py-0.5 text-[10px] font-bold bg-rose-100 text-rose-700 rounded-full">
                                  Sera supprimé
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 text-[10px] font-medium bg-stone-200 text-stone-600 rounded-full">
                                  Conservé
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Subtitle / ID / Categories */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                            <span className="font-mono text-[10px] bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded">
                              ID : {formatShortId(entry.id)}
                            </span>
                            {entry.categories && entry.categories.length > 0 && (
                              <span className="px-1.5 py-0.5 bg-white border border-stone-200 text-stone-700 rounded text-[10px] font-medium">
                                {entry.categories.join(', ')}
                              </span>
                            )}
                          </div>

                          {/* Details */}
                          {entry.details.length > 0 ? (
                            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] pt-1 border-t border-stone-200/60">
                              {entry.details.map((d, idx) => (
                                <div key={idx} className="truncate" title={`${d.label} : ${d.value}`}>
                                  <span className="text-stone-400">{d.label} : </span>
                                  <span className={d.highlight ? 'font-semibold text-stone-900' : 'text-stone-700'}>
                                    {d.value}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] italic text-stone-400 pt-1 border-t border-stone-200/60">
                              Fiche vide (aucun détail supplémentaire renseigné)
                            </p>
                          )}

                          {/* Tips / Comment Preview */}
                          {entry.tipsPreview && (
                            <p className="text-[11px] text-stone-600 bg-white/80 border border-stone-200/70 rounded-lg px-2.5 py-1.5 leading-snug line-clamp-2">
                              {entry.tipsPreview}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Safe reassignment notice */}
                  {isGroupChecked && reassignedCount > 0 && (
                    <div className="px-4 py-2 bg-sky-50/80 border-t border-sky-100 text-[11px] text-sky-800 flex items-center gap-2">
                      <Info className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      <span>
                        <strong>{reassignedCount}</strong> variété(s) rattachée(s) à l'exemplaire supprimé seront automatiquement transférées vers l'exemplaire conservé.
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-stone-50 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs text-stone-600">
            {totalSelectedToDelete > 0 ? (
              <>
                Sélection : <strong className="text-rose-700">{totalSelectedToDelete} doublon(s)</strong> à supprimer
                {(selectedEncycDeleteCount + selectedConfigVegDeleteCount) > 0 &&
                  ` (${selectedEncycDeleteCount + selectedConfigVegDeleteCount} plante(s)`}
                {(selectedEncycDeleteCount + selectedConfigVegDeleteCount) > 0 && selectedVarietyDeleteCount > 0 &&
                  `, ${selectedVarietyDeleteCount} variété(s))`}
                {(selectedEncycDeleteCount + selectedConfigVegDeleteCount) > 0 && selectedVarietyDeleteCount === 0 &&
                  `)`}
                {(selectedEncycDeleteCount + selectedConfigVegDeleteCount) === 0 && selectedVarietyDeleteCount > 0 &&
                  ` (${selectedVarietyDeleteCount} variété(s))`}
              </>
            ) : (
              'Aucun doublon sélectionné pour suppression.'
            )}
          </p>

          <div className="flex gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="flex-1 sm:flex-none px-4 py-2 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 text-xs font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={totalSelectedToDelete === 0 || isProcessing}
              className="flex-1 sm:flex-none px-5 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white text-xs font-semibold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Suppression...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {totalSelectedToDelete > 0
                      ? `Supprimer ${totalSelectedToDelete} doublon(s)`
                      : 'Rien à supprimer'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
