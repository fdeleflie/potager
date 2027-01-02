import React from 'react';
import { fb } from '../../hooks/useFirebaseData';
import {
  Trees,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  List,
  X,
  MapPin,
  MapPinOff,
  Search,
  Sparkles,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Layers,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { ICON_MAP, isEmoji } from '../../constants';
import { getVarietyEffectiveSpacings } from '../../utils/varietyUtils';
import { resolveTreeSpacingCm } from '../../utils/orchardGeometry';

export interface OrchardPlanSummaryFooterProps {
  encyclopedia: any;
  handlePlacePlannedTree: any;
  plannedTrees: any;
  treesInCurrentTerrain: any;
}

export function OrchardPlanSummaryFooter({
  encyclopedia,
  handlePlacePlannedTree,
  plannedTrees,
  treesInCurrentTerrain,
}: OrchardPlanSummaryFooterProps) {
  return (
    <>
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
              {plannedTrees.map((tree: any) => {
                const encEntry = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim());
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
                treesInCurrentTerrain.reduce((acc: Record<string, { species: string; count: number; varieties: Set<string> }>, tree: any) => {
                  if (!acc[tree.species]) {
                    acc[tree.species] = { species: tree.species, count: 0, varieties: new Set<string>() };
                  }
                  acc[tree.species].count++;
                  if (tree.variety) acc[tree.species].varieties.add(tree.variety);
                  return acc;
                }, {} as Record<string, { species: string; count: number; varieties: Set<string> }>)
              ).map(([species, data]: [string, any]) => {
                const encEntry = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === (species || '').toLowerCase().trim());
                const color = encEntry?.color || '#10b981';
                const Icon = ICON_MAP[encEntry?.icon || ''] || Trees;

                return (
                  <div key={species} className="flex items-center gap-4 bg-stone-50/50 p-4 rounded-2xl border border-stone-100 shadow-sm transition-all hover:shadow-md hover:bg-white">
                    <div
                      className="w-12 h-12 rounded-full flex items-center justify-center shadow-inner shrink-0"
                      style={{
                        background: `radial-gradient(circle at 30% 30%, ${color}, ${color}dd)`,
                        boxShadow: `0 4px 6px ${color}30`,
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
    </>
  );
}

export interface OrchardListViewProps {
  config: any;
  encyclopedia: any;
  expandedSpecies: any;
  filteredCatalogSpecies: any;
  fruitTreeCatalog: any;
  getCatalogVarietyObjectsForSpecies: any;
  getTreeCatalogLinkInfo: any;
  getVarietiesForSpecies: any;
  handleEditTreeFromList: any;
  handleLocateTreeOnPlan: any;
  handleStartPlaceTreeOnPlan: any;
  isReadOnly: any;
  listFilterStatus: any;
  listLayout: any;
  listSearch: any;
  placedTrees: any;
  selectNextUnlinkedTree: any;
  selectedTerrain: any;
  setConfirmState: any;
  setCurrentView: any;
  setExpandedSpecies: any;
  setListFilterStatus: any;
  setListLayout: any;
  setListSearch: any;
  speciesNotOnPlanCount: any;
  speciesOnPlanCount: any;
  totalCatalogVarieties: any;
  treesInCurrentTerrain: any;
  unlinkedTreesInTerrain: any;
}

export function OrchardListView({
  config,
  encyclopedia,
  expandedSpecies,
  filteredCatalogSpecies,
  fruitTreeCatalog,
  getCatalogVarietyObjectsForSpecies,
  getTreeCatalogLinkInfo,
  getVarietiesForSpecies,
  handleEditTreeFromList,
  handleLocateTreeOnPlan,
  handleStartPlaceTreeOnPlan,
  isReadOnly,
  listFilterStatus,
  listLayout,
  listSearch,
  placedTrees,
  selectNextUnlinkedTree,
  selectedTerrain,
  setConfirmState,
  setCurrentView,
  setExpandedSpecies,
  setListFilterStatus,
  setListLayout,
  setListSearch,
  speciesNotOnPlanCount,
  speciesOnPlanCount,
  totalCatalogVarieties,
  treesInCurrentTerrain,
  unlinkedTreesInTerrain,
}: OrchardListViewProps) {
  return (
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
                {filteredCatalogSpecies.map((species: any) => {
                  const varieties = getVarietiesForSpecies(species.name);
                  const speciesPlacedTrees = treesInCurrentTerrain.filter((t: any) =>
                    (t.species || '').toLowerCase().trim() === species.name.toLowerCase().trim()
                  );
                  const isPlacedOnTerrain = speciesPlacedTrees.length > 0;
                  const Icon = ICON_MAP[species.icon] || Trees;
                  const isExpanded = expandedSpecies[species.name] !== false;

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
                              boxShadow: `0 4px 6px ${species.color}30`,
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
                            onClick={() => setExpandedSpecies((prev: any) => ({ ...prev, [species.name]: !isExpanded }))}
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
                                return varieties.map((variety: string) => {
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
                                    ? varSpacings.map((s) => `${s}cm`).join(' / ')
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
                                          {varietyPlacedTrees.map((tree: any, idx: number) => {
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
                                                    },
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
                      [...treesInCurrentTerrain]
                        .sort((a: any, b: any) => (a.species || '').localeCompare(b.species || ''))
                        .map((tree: any) => {
                          const encEntry = encyclopedia?.find((e: any) => (e.name || '').toLowerCase().trim() === (tree.species || '').toLowerCase().trim());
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
                                        },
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
  );
}
