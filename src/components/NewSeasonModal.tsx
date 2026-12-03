import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, CheckSquare, MapPin, Search, Sprout, Square, X } from 'lucide-react';
import { useSeason } from '../contexts/SeasonContext';
import { useFirebaseData, fb } from '../hooks/useFirebaseData';
import { Seedling, Task } from '../db';

interface NewSeasonModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialName?: string;
  subtitle?: string;
  onSuccess?: (newSeasonId: string, transferredCount: number) => void;
}

export function NewSeasonModal({
  isOpen,
  onClose,
  initialName,
  subtitle,
  onSuccess,
}: NewSeasonModalProps) {
  const {
    seasons,
    currentSeasonId,
    createNewSeason,
    getSuggestedNextName,
    isItemInCurrentSeason,
  } = useSeason();

  const { data: rawSeedlings } = useFirebaseData<Seedling>('seedlings');
  const { data: rawTasks } = useFirebaseData<Task>('tasks');
  const { data: rawConfig } = useFirebaseData<any>('config');

  const [seasonName, setSeasonName] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<'all' | 'Démarrage' | 'Repiquage' | 'Mise en terre' | 'planted'>('all');
  const [includeOtherSeasons, setIncludeOtherSeasons] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [archiveUnchecked, setArchiveUnchecked] = useState(false);
  const [keepPlanPositions, setKeepPlanPositions] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const zoneNameById = useMemo(() => {
    const map: Record<string, string> = {};
    (rawConfig || [])
      .filter((c: any) => c.type === 'zone')
      .forEach((z: any) => {
        map[z.id] = z.value;
      });
    return map;
  }, [rawConfig]);

  const seasonNameById = useMemo(() => {
    const map: Record<string, string> = {};
    seasons.forEach((s) => {
      map[s.id] = s.name;
    });
    return map;
  }, [seasons]);

  const allActiveSeedlings = useMemo(() => {
    return (rawSeedlings || [])
      .filter((s) => !s.isDeleted && !s.isArchived && !s.isGlobalHarvestTracker)
      .sort((a, b) => {
        const vegCmp = (a.vegetable || '').localeCompare(b.vegetable || '', 'fr');
        if (vegCmp !== 0) return vegCmp;
        return (a.variety || '').localeCompare(b.variety || '', 'fr');
      });
  }, [rawSeedlings]);

  const otherSeasonsCount = useMemo(() => {
    if (!currentSeasonId || currentSeasonId === 'all') return 0;
    return allActiveSeedlings.filter((s) => !isItemInCurrentSeason(s)).length;
  }, [allActiveSeedlings, currentSeasonId, isItemInCurrentSeason]);

  const eligibleSeedlings = useMemo(() => {
    if (includeOtherSeasons || !currentSeasonId || currentSeasonId === 'all') {
      return allActiveSeedlings;
    }
    return allActiveSeedlings.filter((s) => isItemInCurrentSeason(s));
  }, [allActiveSeedlings, includeOtherSeasons, currentSeasonId, isItemInCurrentSeason]);

  const filteredSeedlings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return eligibleSeedlings.filter((s) => {
      if (stateFilter === 'planted') {
        if (!s.zoneId && !(s.positions && s.positions.length > 0)) return false;
      } else if (stateFilter !== 'all') {
        if (s.state !== stateFilter) return false;
      }
      if (!q) return true;
      const zoneName = s.zoneId ? (zoneNameById[s.zoneId] || '') : '';
      return (
        (s.vegetable || '').toLowerCase().includes(q) ||
        (s.variety || '').toLowerCase().includes(q) ||
        (s.state || '').toLowerCase().includes(q) ||
        zoneName.toLowerCase().includes(q)
      );
    });
  }, [eligibleSeedlings, searchTerm, stateFilter, zoneNameById]);

  // Initialize modal state whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setSeasonName((initialName && initialName.trim()) || getSuggestedNextName(seasons));
    setSearchTerm('');
    setStateFilter('all');
    setIncludeOtherSeasons(false);
    setArchiveUnchecked(false);
    setKeepPlanPositions(true);
    setErrorMsg(null);

    const initialPool =
      !currentSeasonId || currentSeasonId === 'all'
        ? allActiveSeedlings
        : allActiveSeedlings.filter((s) => isItemInCurrentSeason(s));

    // Pre-select ongoing seedlings (excluding sold/given or explicit failures by default)
    const defaults = new Set<string>();
    initialPool.forEach((s) => {
      const stateLower = (s.state || '').toLowerCase();
      const isSoldOrGiven = stateLower.includes('vendu') || stateLower.includes('donné');
      if (!isSoldOrGiven && s.success !== false) {
        defaults.add(s.id);
      }
    });
    setSelectedIds(defaults);
  }, [isOpen, initialName]);

  if (!isOpen) return null;

  const existingMatchingSeason = seasons.find(
    (s) => s.name.trim().toLowerCase() === seasonName.trim().toLowerCase()
  );

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredSeedlings.forEach((s) => next.add(s.id));
      return next;
    });
  };

  const handleDeselectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredSeedlings.forEach((s) => next.delete(s.id));
      return next;
    });
  };

  const selectedInPoolCount = eligibleSeedlings.filter((s) => selectedIds.has(s.id)).length;
  const uncheckedInPoolCount = eligibleSeedlings.length - selectedInPoolCount;

  const getStateBadgeClass = (state: string) => {
    switch (state) {
      case 'Démarrage':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'Repiquage':
        return 'bg-sky-50 text-sky-700 border-sky-200';
      case 'Mise en terre':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Vendu / Donné':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      default:
        return 'bg-stone-100 text-stone-700 border-stone-200';
    }
  };

  const getRemainingQty = (s: Seedling) => {
    if (typeof s.quantity !== 'number') return null;
    if (s.state === 'Mise en terre' && typeof s.quantityPlanted === 'number') {
      return s.quantityPlanted;
    }
    if (s.state === 'Repiquage' && typeof s.quantityTransplanted === 'number') {
      return s.quantityTransplanted;
    }
    const lost = (s.quantityLostSown || 0) + (s.quantityLostTransplanted || 0);
    return Math.max(0, s.quantity - lost);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = seasonName.trim();
    if (!trimmedName || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const newSeasonId = await createNewSeason(trimmedName);
      if (!newSeasonId) {
        throw new Error('Impossible de créer la nouvelle saison.');
      }

      const previousSeasonId =
        currentSeasonId && currentSeasonId !== 'all'
          ? currentSeasonId
          : seasons[seasons.length - 1]?.id;
      const knownSeasonIds = new Set(seasons.map((s) => s.id));

      const eligibleById = new Map(eligibleSeedlings.map((s) => [s.id, s]));
      const seedlingsToSave: Seedling[] = [];
      const transferredIds = new Set<string>();

      for (const s of eligibleSeedlings) {
        if (selectedIds.has(s.id)) {
          const needsSeasonUpdate = s.seasonId !== newSeasonId;
          const needsPlanReset = !keepPlanPositions && (Boolean(s.zoneId) || Boolean(s.positions && s.positions.length > 0));
          if (needsSeasonUpdate || needsPlanReset) {
            seedlingsToSave.push({
              ...s,
              seasonId: newSeasonId,
              ...(keepPlanPositions ? {} : { zoneId: undefined, positions: [] }),
            });
          }
          transferredIds.add(s.id);
        } else {
          const hasValidOldSeason = Boolean(s.seasonId && knownSeasonIds.has(s.seasonId));
          const shouldArchive = archiveUnchecked && !s.isArchived && s.seasonId !== newSeasonId;
          const shouldAnchorOldSeason = !hasValidOldSeason && Boolean(previousSeasonId && previousSeasonId !== newSeasonId);

          if (shouldArchive || shouldAnchorOldSeason) {
            seedlingsToSave.push({
              ...s,
              ...(shouldArchive ? { isArchived: true } : {}),
              ...(shouldAnchorOldSeason ? { seasonId: previousSeasonId } : {}),
            });
          }
        }
      }

      if (seedlingsToSave.length > 0) {
        await fb.batchPut('seedlings', seedlingsToSave);
      }

      // Also carry over any pending manual tasks linked to transferred seedlings
      if (transferredIds.size > 0 && rawTasks && rawTasks.length > 0) {
        const tasksToTransfer = rawTasks
          .filter(
            (t) =>
              !t.isDeleted &&
              !t.isCompleted &&
              t.seedlingId &&
              transferredIds.has(t.seedlingId) &&
              t.seasonId !== newSeasonId &&
              eligibleById.has(t.seedlingId)
          )
          .map((t) => ({ ...t, seasonId: newSeasonId }));

        if (tasksToTransfer.length > 0) {
          await fb.batchPut('tasks', tasksToTransfer);
        }
      }

      onSuccess?.(newSeasonId, transferredIds.size);
      onClose();
    } catch (err: any) {
      console.error('Failed to create season / transfer seedlings:', err);
      setErrorMsg(err?.message || 'Erreur lors de la création de la saison.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 backdrop-blur-[1px] p-4"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="bg-white text-stone-900 rounded-2xl border border-stone-200 w-full max-w-2xl max-h-[90vh] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-stone-100 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-stone-900 flex items-center gap-2 text-base">
              <Calendar className="w-4 h-4 text-emerald-600" />
              Nouvelle saison
            </h3>
            <p className="text-xs text-stone-500 mt-1 leading-relaxed">
              {subtitle ||
                "Vos planches, zones, catalogue et l'historique des saisons précédentes sont conservés. Choisissez ci-dessous les semis en cours à suivre sur la nouvelle saison."}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="text-stone-400 hover:text-stone-600 p-1 rounded-lg hover:bg-stone-100 transition-colors"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Nom de la nouvelle saison
              </label>
              <input
                type="text"
                value={seasonName}
                onChange={(e) => setSeasonName(e.target.value)}
                placeholder="ex: Saison 2026/2027"
                className="w-full px-3 py-2 text-sm bg-white border border-stone-200 rounded-lg text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                autoFocus
                required
              />
              {existingMatchingSeason && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-2">
                  La saison <strong>{existingMatchingSeason.name}</strong> existe déjà : elle sera activée et les semis cochés ci-dessous y seront basculés.
                </p>
              )}
            </div>

            <div className="border-t border-stone-100 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-stone-800 flex items-center gap-1.5">
                    <Sprout className="w-3.5 h-3.5 text-emerald-600" />
                    Semis en cours à basculer ({selectedInPoolCount}/{eligibleSeedlings.length})
                  </h4>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Les semis cochés conservent leurs notes et leur position sur le plan. Les autres restent dans leur saison actuelle.
                  </p>
                </div>
                {otherSeasonsCount > 0 && currentSeasonId && currentSeasonId !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setIncludeOtherSeasons((v) => !v)}
                    className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-colors ${
                      includeOtherSeasons
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {includeOtherSeasons
                      ? 'Saison actuelle uniquement'
                      : `+ Inclure ${otherSeasonsCount} actif(s) d'autres saisons`}
                  </button>
                )}
              </div>

              {eligibleSeedlings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 p-4 text-center text-xs text-stone-500">
                  Aucun semis en cours (non archivé) à basculer pour le moment. Vous pourrez toujours transférer des semis plus tard depuis « Mes Semis ».
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Filtrer par légume, variété, planche..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-500"
                      />
                    </div>
                    <select
                      value={stateFilter}
                      onChange={(e) => setStateFilter(e.target.value as any)}
                      className="px-2.5 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg text-stone-700 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="all">Tous les états</option>
                      <option value="Démarrage">Démarrage</option>
                      <option value="Repiquage">Repiquage</option>
                      <option value="Mise en terre">Mise en terre</option>
                      <option value="planted">Positionnés sur le plan</option>
                    </select>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleSelectAllFiltered}
                        className="px-2 py-1.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1 transition-colors"
                      >
                        <CheckSquare className="w-3 h-3" />
                        Tout cocher
                      </button>
                      <button
                        type="button"
                        onClick={handleDeselectAllFiltered}
                        className="px-2 py-1.5 text-[11px] font-medium text-stone-600 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg flex items-center gap-1 transition-colors"
                      >
                        <Square className="w-3 h-3" />
                        Tout décocher
                      </button>
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto border border-stone-200 rounded-xl divide-y divide-stone-100 bg-white">
                    {filteredSeedlings.length === 0 ? (
                      <div className="p-4 text-center text-xs text-stone-400 italic">
                        Aucun semis ne correspond à ce filtre.
                      </div>
                    ) : (
                      filteredSeedlings.map((s) => {
                        const checked = selectedIds.has(s.id);
                        const qty = getRemainingQty(s);
                        const zoneName = s.zoneId ? zoneNameById[s.zoneId] : null;
                        const isOnPlan = Boolean(s.zoneId || (s.positions && s.positions.length > 0));
                        const sourceSeason = s.seasonId ? seasonNameById[s.seasonId] : null;
                        const dateStr = s.dateSown
                          ? new Date(s.dateSown).toLocaleDateString('fr-FR')
                          : null;

                        return (
                          <label
                            key={s.id}
                            className={`flex items-center gap-3 px-3 py-2 cursor-pointer transition-colors ${
                              checked ? 'bg-emerald-50/40 hover:bg-emerald-50/70' : 'hover:bg-stone-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleItem(s.id)}
                              className="w-4 h-4 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-semibold text-stone-900 truncate">
                                  {s.vegetable}
                                </span>
                                {s.variety && (
                                  <span className="text-xs text-stone-600 truncate">
                                    · {s.variety}
                                  </span>
                                )}
                                {s.origin && s.origin !== 'Semis' && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">
                                    {s.origin}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 flex-wrap mt-0.5 text-[10px] text-stone-500">
                                {dateStr && <span>Semé le {dateStr}</span>}
                                {qty !== null && <span>· {qty} plant{qty > 1 ? 's' : ''}</span>}
                                {isOnPlan && (
                                  <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
                                    <MapPin className="w-2.5 h-2.5" />
                                    {zoneName ? zoneName : 'Sur le plan'}
                                  </span>
                                )}
                                {(includeOtherSeasons || currentSeasonId === 'all') && sourceSeason && (
                                  <span className="text-stone-400">({sourceSeason})</span>
                                )}
                              </div>
                            </div>
                            <span
                              className={`text-[10px] font-medium px-2 py-0.5 rounded-full border flex-shrink-0 ${getStateBadgeClass(
                                s.state
                              )}`}
                            >
                              {s.state || 'En cours'}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>

                  {selectedInPoolCount > 0 && (
                    <label className="flex items-start gap-2 text-xs text-stone-700 bg-emerald-50/60 border border-emerald-200 rounded-lg px-3 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keepPlanPositions}
                        onChange={(e) => setKeepPlanPositions(e.target.checked)}
                        className="mt-0.5 w-3.5 h-3.5 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span>
                        Conserver l'emplacement sur le plan du potager pour les semis basculés
                        <span className="block text-[10px] text-stone-500">
                          Décochez pour repartir d'un plan vierge tout en gardant ces semis dans « Mes Semis ».
                        </span>
                      </span>
                    </label>
                  )}

                  {uncheckedInPoolCount > 0 && (
                    <label className="flex items-start gap-2 text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={archiveUnchecked}
                        onChange={(e) => setArchiveUnchecked(e.target.checked)}
                        className="mt-0.5 w-3.5 h-3.5 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <span>
                        Archiver automatiquement les <strong>{uncheckedInPoolCount}</strong> semis non cochés dans l'ancienne saison
                        <span className="block text-[10px] text-stone-400">
                          Sinon, ils restent tels quels dans l'ancienne saison (consultables à tout moment).
                        </span>
                      </span>
                    </label>
                  )}
                </>
              )}
            </div>

            {errorMsg && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-stone-100 bg-stone-50/70 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-stone-600 hover:bg-stone-200/70 rounded-lg transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !seasonName.trim()}
              className="px-4 py-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
            >
              <Check className="w-3.5 h-3.5" />
              {isSubmitting
                ? 'Création en cours...'
                : selectedInPoolCount > 0
                ? `${existingMatchingSeason ? 'Basculer' : 'Créer et basculer'} (${selectedInPoolCount})`
                : existingMatchingSeason
                ? 'Activer la saison'
                : 'Créer la saison'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
