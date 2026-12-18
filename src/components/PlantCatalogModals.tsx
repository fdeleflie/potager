import React, { useState, useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, X, RefreshCw, Layers, Check, ArrowRight, Info, Filter, Trash2, TreePine, HelpCircle, SlidersHorizontal, ShieldAlert, Sprout, Download, Copy, FileSpreadsheet, FileJson, Eye, Stethoscope, Leaf } from 'lucide-react';
import { SimilarVarietyGroup, detectSimilarVarieties, VarietyVariantItem } from '../utils/varietyUtils';
import { fb } from '../hooks/useFirebaseData';
import { ExportPlantItem, ExportHealthItem, generatePlantsSummaryCSV, generatePlantVarietiesDetailedCSV, generateHealthIssuesCSV, generateCatalogJSON, downloadFile } from '../utils/harvestStorageData';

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

type ExportType = 'summary_csv' | 'detailed_csv' | 'json' | 'health_csv';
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
  const [exportType, setExportType] = useState<ExportType>('summary_csv');
  const [exportScope, setExportScope] = useState<ExportScope>('all');
  const [delimiter, setDelimiter] = useState<';' | ','>(';');
  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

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

  // Generate exported content according to selections
  const generatedContent = useMemo(() => {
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
  }, [exportType, targetPlants, healthIssues, attributeTypes, delimiter, exportScope]);

  if (!isOpen) return null;

  const totalVarietiesCount = targetPlants.reduce((acc, p) => acc + (p.varieties?.length || 0), 0);

  const getSuggestedFilename = () => {
    const dateStr = new Date().toISOString().split('T')[0];
    const catStr = Array.isArray(activeFilterCategory) ? activeFilterCategory.join('_') : activeFilterCategory;
    const categorySuffix = catStr && exportScope === 'filtered' 
      ? `_${catStr.toLowerCase().replace(/[^a-z0-9]/g, '_')}` 
      : '';
    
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
                Transférez vos données vers Excel, Google Sheets, Notion ou un autre outil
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
                onClick={() => setExportType('summary_csv')}
                className={`p-3.5 text-left rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                  exportType === 'summary_csv'
                    ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs'
                    : 'border-stone-200 hover:border-stone-300 bg-white hover:bg-stone-50/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className={`w-4 h-4 ${exportType === 'summary_csv' ? 'text-emerald-600' : 'text-stone-500'}`} />
                  <span className="text-sm font-semibold text-stone-900">Tableur CSV Synthétique</span>
                  <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded-full ml-auto">Recommandé</span>
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  1 ligne par plante avec ses variétés regroupées, calendrier, besoins, compagnonnage et conseils.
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
                  <Layers className={`w-4 h-4 ${exportType === 'detailed_csv' ? 'text-emerald-600' : 'text-stone-500'}`} />
                  <span className="text-sm font-semibold text-stone-900">Tableur CSV Complet par Variété</span>
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  1 ligne par variété avec tout le détail : quantité, dates, porte-greffes, emplacements, hauteurs, envergures, récolte/conservation et tous les attributs.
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
                  <FileJson className={`w-4 h-4 ${exportType === 'json' ? 'text-emerald-600' : 'text-stone-500'}`} />
                  <span className="text-sm font-semibold text-stone-900">Sauvegarde Complète JSON</span>
                  <span className="text-[10px] font-bold bg-sky-100 text-sky-800 px-1.5 py-0.2 rounded-full ml-auto">Archive</span>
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
                  <Stethoscope className={`w-4 h-4 ${exportType === 'health_csv' ? 'text-rose-600' : 'text-stone-500'}`} />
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
          {exportType !== 'json' && (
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

          {/* Code preview */}
          {showPreview && (
            <div className="space-y-1.5 animate-in fade-in duration-200">
              <label className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">Aperçu brut (extrait)</label>
              <pre className="p-3 bg-stone-900 text-stone-100 rounded-xl text-[11px] font-mono overflow-x-auto max-h-48 custom-scrollbar whitespace-pre">
                {generatedContent.split('\n').slice(0, 15).join('\n')}
                {generatedContent.split('\n').length > 15 ? '\n... (suite dans le fichier téléchargé)' : ''}
              </pre>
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
              <span>Télécharger le fichier</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
