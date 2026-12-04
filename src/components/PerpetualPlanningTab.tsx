import React, { useState, useMemo, useEffect } from 'react';
import { CalendarClock, Plus, Search, Filter, Trash2, Edit, Check, AlertCircle, Sparkles, ArrowRight, CalendarPlus, CheckCircle2, ChevronRight, Image as ImageIcon, X, LayoutGrid, ListChecks, CalendarRange, Star, RefreshCw, Scissors, BookOpen, ChevronDown, ChevronUp, Clock, Calendar, Leaf, Layers } from 'lucide-react';
import { PerpetualTask, Task, Seedling, Tree, EncyclopediaEntry, JournalEntry, ConfigItem } from '../db';
import { fb, useFirebaseData, syncPriorityCollections } from '../hooks/useFirebaseData';
import { MONTH_NAMES, PERIOD_LABELS, PERIOD_SHORT_LABELS, usePerpetualCategories, CATEGORY_CONFIG, getPerpetualTaskMonths, formatPerpetualPeriod } from './PerpetualTaskModal';
import { ConfirmModal, AlertModal } from './Modals';
import { AddMultiplicationModal } from './MultiplicationModals';
import { BotanicalLibraryModal } from './MultiplicationModals';
import { MultiplicationRule } from '../data/multiplicationData';
import { matchUserPlantsWithMultiplications, detectMisclassifiedMultiplicationTasks, EnrichedMultiplicationItem } from '../utils/multiplicationMatcher';

interface PerpetualPlanningTabProps {
  currentYear: number;
  currentSeasonId?: string;
  onNewTask: () => void;
  onEditTask: (task: PerpetualTask) => void;
  initialSelectedMonth?: number | 'all';
  initialCategory?: string;
  setCurrentView?: (v: string) => void;
}

const SEASONS_CONFIG = {
  all: { label: 'Toute l\'année (12 mois)', icon: '🗓️', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  spring: { label: 'Printemps', icon: '🌸', months: [3, 4, 5], color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  summer: { label: 'Été', icon: '☀️', months: [6, 7, 8], color: 'bg-amber-50 text-amber-700 border-amber-200' },
  autumn: { label: 'Automne', icon: '🍂', months: [9, 10, 11], color: 'bg-orange-50 text-orange-700 border-orange-200' },
  winter: { label: 'Hiver', icon: '❄️', months: [12, 1, 2], color: 'bg-blue-50 text-blue-700 border-blue-200' }
};

export function PerpetualPlanningTab({
  currentYear,
  currentSeasonId,
  onNewTask,
  onEditTask,
  initialSelectedMonth = 'all',
  initialCategory,
  setCurrentView
}: PerpetualPlanningTabProps) {
  const { data: rawPerpetualTasks, error } = useFirebaseData<PerpetualTask>('perpetualTasks');
  const { data: rawSeedlings } = useFirebaseData<Seedling>('seedlings');
  const { data: rawTrees } = useFirebaseData<Tree>('trees');
  const { data: rawEncyclopedia } = useFirebaseData<EncyclopediaEntry>('encyclopedia');
  const { data: rawJournal } = useFirebaseData<JournalEntry>('journal');
  const { data: rawConfig } = useFirebaseData<ConfigItem>('config');

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory || 'all');
  const [selectedSeason, setSelectedSeason] = useState<keyof typeof SEASONS_CONFIG>('all');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>(initialSelectedMonth);
  const [viewMode, setViewMode] = useState<'timeline' | 'cards' | 'actions'>('timeline');
  const [scheduledToast, setScheduledToast] = useState<string | null>(null);
  const [isSyncingPriority, setIsSyncingPriority] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);

  // Modals for multiplication integration
  const [isAddMultiplicationOpen, setIsAddMultiplicationOpen] = useState(false);
  const [isBotanicalLibraryOpen, setIsBotanicalLibraryOpen] = useState(false);
  const [initialPlantName, setInitialPlantName] = useState<string | undefined>();
  const [expandedTechTaskIds, setExpandedTechTaskIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialCategory) {
      setSelectedCategory(initialCategory);
    }
  }, [initialCategory]);

  const handlePrioritySync = async () => {
    setIsSyncingPriority(true);
    setSyncToast(null);
    try {
      const res = await syncPriorityCollections();
      if (res.success) {
        setSyncToast(`Journal & Perpétuel synchronisés (${res.syncedCount} entrées à ${res.time})`);
      } else {
        setSyncToast(res.error || 'Erreur de synchro');
      }
    } catch (e: any) {
      setSyncToast(e.message || 'Erreur');
    } finally {
      setIsSyncingPriority(false);
      setTimeout(() => setSyncToast(null), 5000);
    }
  };

  const categories = usePerpetualCategories();

  const [confirmDelete, setConfirmDelete] = useState<{ isOpen: boolean; task?: PerpetualTask }>({ isOpen: false });
  const [alertState, setAlertState] = useState<{ isOpen: boolean; title: string; message: string }>({ isOpen: false, title: '', message: '' });
  const [zoomedPhoto, setZoomedPhoto] = useState<string | null>(null);

  const currentMonthIndex = new Date().getMonth() + 1; // 1-12

  // Custom multiplication rules saved by user
  const customRules: MultiplicationRule[] = useMemo(() => {
    return (rawConfig || [])
      .filter(c => c.type === 'custom_multiplication' && c.attributes)
      .map(c => ({
        ...c.attributes,
        customConfigId: c.id
      }));
  }, [rawConfig]);

  // Misclassified tasks in perpetual tasks (bouturage / marcottage but not in category multiplication)
  const misclassifiedTasks = useMemo(() => {
    return detectMisclassifiedMultiplicationTasks(rawPerpetualTasks || []);
  }, [rawPerpetualTasks]);
  const [isReclassifyingTasks, setIsReclassifyingTasks] = useState(false);
  const [reclassifyToast, setReclassifyToast] = useState<string | null>(null);

  const handleReclassifyAll = async () => {
    if (misclassifiedTasks.length === 0 || isReclassifyingTasks) return;
    setIsReclassifyingTasks(true);
    setReclassifyToast(null);
    try {
      let count = 0;
      for (const t of misclassifiedTasks) {
        await fb.update('perpetualTasks', t.id, { category: 'multiplication' });
        count++;
      }
      setReclassifyToast(`✓ ${count} geste(s) de bouturage ou marcottage ont été reclassés avec succès dans la rubrique « Multiplication » !`);
    } catch (e: any) {
      console.error('Erreur reclassement:', e);
      setReclassifyToast('Erreur lors du reclassement des gestes.');
    } finally {
      setIsReclassifyingTasks(false);
      setTimeout(() => setReclassifyToast(null), 5000);
    }
  };

  // Match plants user owns (seedlings, trees, encyclopedia, perpetual tasks) with multiplication rules
  const matchedMultiplications = useMemo(() => {
    return matchUserPlantsWithMultiplications(
      rawSeedlings || [],
      rawTrees || [],
      rawEncyclopedia || [],
      rawJournal || [],
      selectedMonth === 'all' ? currentMonthIndex : Number(selectedMonth),
      customRules,
      rawPerpetualTasks || [],
      rawConfig || []
    ).filter(item => item.isOwned);
  }, [rawSeedlings, rawTrees, rawEncyclopedia, rawJournal, selectedMonth, currentMonthIndex, customRules, rawPerpetualTasks, rawConfig]);

  // Unified allTasks: combines standard perpetual tasks + matched multiplication items
  const allTasks = useMemo(() => {
    const tasks: (PerpetualTask & {
      instructions?: {
        harvest?: string;
        substrate?: string;
        care?: string;
        followUp?: string;
      };
      rootingTimeWeeks?: number;
      multiplicationMethod?: string;
      isCustom?: boolean;
      journalHistory?: any[];
      successCount?: number;
      failureCount?: number;
    })[] = [...(rawPerpetualTasks || []).filter(t => !t.isDeleted)];

    // Integrate matched plant multiplications
    matchedMultiplications.forEach(m => {
      const plantNorm = (m.rule.commonName || '').toLowerCase().trim();
      const alreadyExists = tasks.some(t =>
        t.category === 'multiplication' &&
        ((t.plant && t.plant.toLowerCase().trim() === plantNorm) ||
         (t.title && t.title.toLowerCase().includes(plantNorm)))
      );

      if (!alreadyExists) {
        const firstOpt = m.rule.optimalMonths[0] || m.rule.possibleMonths[0] || 3;
        const lastOpt = m.rule.optimalMonths[m.rule.optimalMonths.length - 1] || firstOpt;

        tasks.push({
          id: m.rule.isCustom ? m.rule.id : `mult_${m.rule.id}`,
          title: `${m.rule.methodLabel} de ${m.rule.commonName}`,
          plant: m.rule.commonName,
          category: 'multiplication',
          month: firstOpt,
          period: 'debut',
          endMonth: lastOpt,
          endPeriod: 'fin',
          optimalMonth: firstOpt,
          optimalPeriod: 'mi',
          description: m.rule.summary,
          isDeleted: false,
          createdAt: new Date().toISOString(),
          isCustom: m.rule.isCustom,
          rootingTimeWeeks: m.rule.rootingTimeWeeks,
          multiplicationMethod: m.rule.methodLabel,
          instructions: m.rule.instructions,
          journalHistory: m.journalHistory,
          successCount: m.successCount,
          failureCount: m.failureCount
        });
      }
    });

    return tasks;
  }, [rawPerpetualTasks, matchedMultiplications]);

  // Detect catalog plants without multiplication methods
  const plantsWithoutRules = useMemo(() => {
    const matchedNames = new Set(
      matchedMultiplications.flatMap(item => item.ownedPlants.map(p => p.name.toLowerCase().trim()))
    );

    const candidates = new Map<string, string>();
    (rawEncyclopedia || []).forEach(e => {
      if (!e.name || typeof e.name !== 'string' || !e.name.trim()) return;
      const trimmed = e.name.trim();
      const cleanName = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
      const norm = cleanName.toLowerCase();
      const hasMatch = Array.from(matchedNames).some(m => m.includes(norm) || norm.includes(m));
      if (!hasMatch && !candidates.has(norm)) {
        candidates.set(norm, cleanName);
      }
    });

    return Array.from(candidates.values()).slice(0, 5);
  }, [matchedMultiplications, rawEncyclopedia]);

  // Split categories for 2-line display
  const allCategoryEntries = useMemo(() => {
    return Object.entries(categories);
  }, [categories]);

  const { row1Categories, row2Categories } = useMemo(() => {
    const total = allCategoryEntries.length + 1; // +1 for 'all'
    const mid = Math.ceil(total / 2);
    const row1 = allCategoryEntries.slice(0, Math.max(1, mid - 1));
    const row2 = allCategoryEntries.slice(Math.max(1, mid - 1));
    return { row1Categories: row1, row2Categories: row2 };
  }, [allCategoryEntries]);

  // Filter tasks
  const filteredTasks = useMemo(() => {
    return allTasks.filter(t => {
      // Search
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchTitle = t.title?.toLowerCase().includes(q);
        const matchPlant = t.plant?.toLowerCase().includes(q);
        const matchDesc = t.description?.toLowerCase().includes(q);
        if (!matchTitle && !matchPlant && !matchDesc) return false;
      }

      // Category
      if (selectedCategory !== 'all' && t.category !== selectedCategory) {
        return false;
      }

      const coveredMonths = getPerpetualTaskMonths(t);

      // Month
      if (selectedMonth !== 'all' && !coveredMonths.includes(Number(selectedMonth))) {
        return false;
      }

      // Season
      if (selectedSeason !== 'all') {
        const seasonMonths = SEASONS_CONFIG[selectedSeason].months;
        if (!coveredMonths.some(m => seasonMonths.includes(m))) return false;
      }

      return true;
    });
  }, [allTasks, search, selectedCategory, selectedMonth, selectedSeason]);

  // Group tasks by month (1 to 12)
  const tasksByMonth = useMemo(() => {
    const map: Record<number, typeof allTasks> = {};
    for (let m = 1; m <= 12; m++) {
      map[m] = [];
    }
    filteredTasks.forEach(t => {
      const coveredMonths = getPerpetualTaskMonths(t);
      coveredMonths.forEach(m => {
        if (map[m]) {
          map[m].push(t);
        }
      });
    });
    // Sort tasks in each month by period order
    const periodOrder: Record<string, number> = { debut: 1, mi: 2, fin: 3, mois_entier: 4 };
    for (let m = 1; m <= 12; m++) {
      map[m].sort((a, b) => {
        const aIsOpt = a.optimalMonth === m ? 0 : 1;
        const bIsOpt = b.optimalMonth === m ? 0 : 1;
        if (aIsOpt !== bIsOpt) return aIsOpt - bIsOpt;

        const aPeriod = m === a.endMonth && a.endPeriod ? a.endPeriod : a.period;
        const bPeriod = m === b.endMonth && b.endPeriod ? b.endPeriod : b.period;
        return (periodOrder[aPeriod] || 99) - (periodOrder[bPeriod] || 99);
      });
    }
    return map;
  }, [filteredTasks]);

  // Which months should be displayed?
  const visibleMonths = useMemo(() => {
    if (selectedMonth !== 'all') {
      return [Number(selectedMonth)];
    }
    if (selectedSeason !== 'all') {
      return SEASONS_CONFIG[selectedSeason].months;
    }
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  }, [selectedMonth, selectedSeason]);

  const handleDeleteConfirm = async () => {
    if (!confirmDelete.task) return;
    try {
      if (confirmDelete.task.id.startsWith('mult_')) {
        // If it's a generated rule from plant matcher, dismiss modal
        setConfirmDelete({ isOpen: false });
        return;
      }
      await fb.update('perpetualTasks', confirmDelete.task.id, { isDeleted: true });
      setConfirmDelete({ isOpen: false });
    } catch (err: any) {
      console.error('Erreur suppression tâche perpétuelle', err);
      setAlertState({
        isOpen: true,
        title: 'Erreur',
        message: 'Impossible de supprimer ce geste.'
      });
    }
  };

  const handleScheduleAsTask = async (task: PerpetualTask, targetMonth?: number) => {
    try {
      const chosenMonth = targetMonth || task.optimalMonth || task.month;
      const monthStr = String(chosenMonth).padStart(2, '0');

      let periodForChosen = task.period;
      if (task.optimalMonth && chosenMonth === task.optimalMonth && task.optimalPeriod) {
        periodForChosen = task.optimalPeriod;
      } else if (task.endMonth && chosenMonth === task.endMonth && task.endPeriod) {
        periodForChosen = task.endPeriod;
      } else if (chosenMonth !== task.month && chosenMonth !== task.endMonth) {
        periodForChosen = 'mi';
      }

      let dayStr = '15';
      if (periodForChosen === 'debut') dayStr = '05';
      else if (periodForChosen === 'fin') dayStr = '25';
      else if (periodForChosen === 'mois_entier') dayStr = '10';

      const dateDue = `${currentYear}-${monthStr}-${dayStr}`;
      const periodInfo = formatPerpetualPeriod(task);
      const descLines = [
        task.description,
        `[Action issue du planning perpétuel]`,
        periodInfo.isMultiMonth ? `Période d'intervention : ${periodInfo.summary}${periodInfo.optimalText ? ` (Moment idéal : ${periodInfo.optimalText})` : ''}` : ''
      ].filter(Boolean);

      await fb.add<any>('tasks', {
        title: task.plant ? `${task.title} (${task.plant})` : task.title,
        description: descLines.join('\n\n'),
        dateCreated: new Date().toISOString().split('T')[0],
        dateDue,
        isCompleted: false,
        priority: task.optimalMonth === chosenMonth ? 'high' : 'medium',
        type: 'manual',
        isDeleted: false,
        seasonId: currentSeasonId
      });

      // Follow-up automatic task for rooting check if multiplication
      if ((task as any).rootingTimeWeeks) {
        const weeks = (task as any).rootingTimeWeeks;
        const checkDate = new Date(dateDue);
        checkDate.setDate(checkDate.getDate() + weeks * 7);

        await fb.add<any>('tasks', {
          title: `Vérifier enracinement : ${task.plant || task.title}`,
          description: `Vérifier la reprise et les racines pour l'action réalisée le ${dateDue}.\n${(task as any).instructions?.followUp || ''}`,
          dateCreated: new Date().toISOString().split('T')[0],
          dateDue: checkDate.toISOString().split('T')[0],
          isCompleted: false,
          priority: 'medium',
          type: 'automatic',
          isDeleted: false,
          seasonId: currentSeasonId
        });
      }

      setScheduledToast(`Action "${task.title}" planifiée pour le ${new Date(dateDue).toLocaleDateString('fr-FR')} !`);
      setTimeout(() => setScheduledToast(null), 4500);
    } catch (err: any) {
      console.error('Erreur planification tâche', err);
      setAlertState({
        isOpen: true,
        title: 'Erreur',
        message: "Impossible de planifier l'action dans les tâches."
      });
    }
  };

  const getSeasonForMonth = (m: number) => {
    if ([12, 1, 2].includes(m)) return { name: 'Hiver', icon: '❄️', color: 'text-blue-600 bg-blue-50 border-blue-200' };
    if ([3, 4, 5].includes(m)) return { name: 'Printemps', icon: '🌸', color: 'text-emerald-600 bg-emerald-50 border-emerald-200' };
    if ([6, 7, 8].includes(m)) return { name: 'Été', icon: '☀️', color: 'text-amber-600 bg-amber-50 border-amber-200' };
    return { name: 'Automne', icon: '🍂', color: 'text-orange-600 bg-orange-50 border-orange-200' };
  };

  return (
    <div className="space-y-4">
      {/* Intro Banner */}
      <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-stone-50 p-4 rounded-2xl border border-purple-200/70 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-purple-600 text-white rounded-xl shadow-xs shrink-0 mt-0.5">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-serif font-medium text-stone-900 flex items-center gap-2">
              <span>Planning Perpétuel & Multiplications</span>
              <span className="text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-sans font-semibold">
                {allTasks.length} {allTasks.length > 1 ? 'gestes & multiplications' : 'geste'}
              </span>
            </h2>
            <p className="text-xs text-stone-600 mt-0.5 max-w-3xl leading-relaxed">
              Consignez vos gestes réussis observés au potager et au verger (tailles, bouturages, semis précoces, divisions, soins) pour anticiper et répéter exactement les mêmes actions chaque année aux dates idéales.
            </p>
          </div>
        </div>

        {/* Action Buttons in Banner */}
        <div className="flex items-center gap-2 self-start md:self-center flex-wrap">
          {/* Open Full Multiplications Calendar */}
          <button
            type="button"
            onClick={() => setCurrentView?.('calendar-multiplications')}
            className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
            title="Consulter le calendrier mensuel spécialisé des multiplications (boutures, marcottes)"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Rubrique Multiplications ✂️</span>
          </button>

          {/* Reference Botanical Models Library */}
          <button
            type="button"
            onClick={() => setIsBotanicalLibraryOpen(true)}
            className="px-3 py-2 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 rounded-xl text-xs font-semibold shadow-2xs transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
            title="Consulter et importer des modèles botaniques de référence (figuier, lavande, kiwi...)"
          >
            <BookOpen className="w-3.5 h-3.5 text-teal-600" />
            <span>Modèles de référence</span>
          </button>

          {/* Add Standard Perpetual Task */}
          <button
            type="button"
            onClick={onNewTask}
            className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter un geste</span>
          </button>

          {/* Sync */}
          <button
            type="button"
            onClick={handlePrioritySync}
            disabled={isSyncingPriority}
            className="px-2.5 py-2 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200/80 rounded-xl text-xs font-medium shadow-2xs transition-all flex items-center gap-1 shrink-0 hover:border-purple-300 cursor-pointer"
            title="Synchroniser le planning perpétuel avec Firestore"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingPriority ? 'animate-spin text-purple-600' : 'text-purple-700'}`} />
            <span className="hidden sm:inline">{isSyncingPriority ? 'Synchro...' : 'Synchro'}</span>
          </button>
        </div>
      </div>

      {/* Detection Banner for misclassified cutting / layering tasks */}
      {misclassifiedTasks.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 shadow-2xs space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 bg-amber-100 text-amber-800 rounded-xl shrink-0 mt-0.5">
                <Scissors className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                  <span>Gestes de bouturage & marcottage détectés ({misclassifiedTasks.length})</span>
                </h3>
                <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                  Certains gestes perpétuels ({misclassifiedTasks.slice(0, 3).map(t => `« ${t.title} »`).join(', ')}{misclassifiedTasks.length > 3 ? '...' : ''}) sont actuellement classés sous d'autres rubriques. Reclassez-les sous la rubrique <strong>« Multiplication »</strong> pour alimenter directement le calendrier mensuel spécialisé.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleReclassifyAll}
                disabled={isReclassifyingTasks}
                className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isReclassifyingTasks ? 'Reclassement...' : 'Reclasser en « Multiplication » en 1 clic'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {reclassifyToast && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-2 shadow-2xs animate-fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{reclassifyToast}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setReclassifyToast(null)}
            className="text-stone-400 hover:text-stone-600 p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {syncToast && (
        <div className="p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 text-xs flex items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-purple-600 shrink-0" />
            <span>{syncToast}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setSyncToast(null)}
            className="text-stone-400 hover:text-stone-600 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Toolbar: Search, Seasons, Months, Categories & Views */}
      <div className="bg-white p-4 rounded-2xl border border-stone-200/70 shadow-xs space-y-3">
        {/* Search & Month Filter */}
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher par geste ou plante (ex: groseillier, bouture, tomate, purin)..."
              className="w-full text-xs pl-9 pr-3 py-2 border border-stone-200 rounded-xl focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap sm:flex-nowrap justify-between sm:justify-end">
            <select
              value={selectedMonth}
              onChange={e => {
                const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                setSelectedMonth(val);
                if (val !== 'all') setSelectedSeason('all');
              }}
              className="text-xs px-3 py-2 border border-stone-200 rounded-xl bg-stone-50 font-medium text-stone-700 focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
            >
              <option value="all">🗓️ Tous les mois (12)</option>
              {MONTH_NAMES.map((name, idx) => (
                <option key={idx + 1} value={idx + 1}>
                  {name} {idx + 1 === currentMonthIndex ? '(Mois en cours)' : ''}
                </option>
              ))}
            </select>

            {/* View Mode Toggle Switcher */}
            <div className="flex items-center bg-stone-100 p-1 rounded-xl border border-stone-200">
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'timeline'
                    ? 'bg-purple-600 text-white shadow-xs font-semibold'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
                title="Frise annuelle matricielle (comme le calendrier des récoltes)"
              >
                <CalendarRange className="w-3.5 h-3.5" />
                <span>Frise annuelle</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-white text-stone-900 shadow-xs font-semibold'
                    : 'text-stone-500 hover:text-stone-700'
                }`}
                title="Affichage par mois en cartes"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Par mois</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('actions')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  viewMode === 'actions'
                    ? 'bg-white text-purple-700 shadow-xs font-semibold'
                    : 'text-stone-500 hover:text-purple-700'
                }`}
                title="Affichage optimisé pour la lecture des actions à mener"
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>Actions à mener</span>
              </button>
            </div>
          </div>
        </div>

        {/* Season Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
          <span className="text-[11px] font-medium text-stone-400 mr-1 shrink-0">Saison :</span>
          {(Object.entries(SEASONS_CONFIG) as [keyof typeof SEASONS_CONFIG, any][]).map(([key, cfg]) => {
            const isSelected = selectedSeason === key;
            return (
              <button
                key={key}
                onClick={() => {
                  setSelectedSeason(key);
                  setSelectedMonth('all');
                }}
                className={`px-3 py-1 text-xs font-medium rounded-xl border transition-all shrink-0 flex items-center gap-1 ${
                  isSelected
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                }`}
              >
                <span>{cfg.icon}</span>
                <span>{cfg.label}</span>
              </button>
            );
          })}
        </div>

        {/* Categories (2 Lines) */}
        <div className="space-y-1.5 pt-1 border-t border-stone-100">
          {/* Ligne 1 */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
            <span className="text-[11px] font-medium text-stone-400 mr-1 shrink-0">Geste :</span>
            <button
              onClick={() => setSelectedCategory('all')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-all shrink-0 flex items-center gap-1 ${
                selectedCategory === 'all'
                  ? 'bg-purple-600 text-white border-purple-600 shadow-2xs font-semibold'
                  : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
              }`}
            >
              <span>✨</span>
              <span>Tous ({allTasks.length})</span>
            </button>

            {row1Categories.map(([key, cfg]) => {
              const isSelected = selectedCategory === key;
              const count = allTasks.filter(t => t.category === key).length;
              return (
                <button
                  key={key}
                  onClick={() => setSelectedCategory(key)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-all shrink-0 flex items-center gap-1 ${
                    isSelected
                      ? `${cfg.badgeClass} ring-2 ring-purple-500 font-semibold shadow-2xs`
                      : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  <span>{cfg.icon}</span>
                  <span>{cfg.label}</span>
                  {count > 0 && <span className="text-[9px] opacity-70">({count})</span>}
                </button>
              );
            })}
          </div>

          {/* Ligne 2 */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar pl-[52px]">
            {row2Categories.map(([key, cfg]) => {
              const isSelected = selectedCategory === key;
              const count = allTasks.filter(t => t.category === key).length;
              return (
                <button
                  key={key}
                  onClick={() => setSelectedCategory(key)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-all shrink-0 flex items-center gap-1 ${
                    isSelected
                      ? `${cfg.badgeClass} ring-2 ring-purple-500 font-semibold shadow-2xs`
                      : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  <span>{cfg.icon}</span>
                  <span>{cfg.label}</span>
                  {count > 0 && <span className="text-[9px] opacity-70">({count})</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Suggestion prompt for plants in catalog without multiplication rules */}
      {plantsWithoutRules.length > 0 && (selectedCategory === 'all' || selectedCategory === 'multiplication') && (
        <div className="bg-stone-50 border border-stone-200 px-4 py-2.5 rounded-xl flex items-center justify-between gap-3 text-xs text-stone-700">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-stone-400">💡</span>
            <span>
              Plantes de votre catalogue sans fiche de multiplication : 
              <strong className="text-stone-900 ml-1">
                {plantsWithoutRules.join(', ')}
              </strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              setInitialPlantName(plantsWithoutRules[0]);
              setIsAddMultiplicationOpen(true);
            }}
            className="text-teal-800 hover:text-teal-950 font-bold shrink-0 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Définir pour {plantsWithoutRules[0]}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main View Area: Either Timeline, Actions View or Month Cards View */}
      {viewMode === 'timeline' ? (
        <PerpetualTimelineView
          tasks={filteredTasks}
          categories={categories}
          currentMonthIndex={currentMonthIndex}
          currentYear={currentYear}
          onEditTask={onEditTask}
          onDeleteTask={task => setConfirmDelete({ isOpen: true, task })}
          onScheduleAsTask={handleScheduleAsTask}
          onNewTask={onNewTask}
        />
      ) : viewMode === 'actions' ? (
        <PerpetualActionsView
          tasks={filteredTasks}
          categories={categories}
          currentMonthIndex={currentMonthIndex}
          currentYear={currentYear}
          onEditTask={onEditTask}
          onDeleteTask={task => setConfirmDelete({ isOpen: true, task })}
          onScheduleAsTask={handleScheduleAsTask}
          onZoomPhoto={url => setZoomedPhoto(url)}
          onNewTask={onNewTask}
        />
      ) : (
        /* Months Display Grid */
        <div className="space-y-6">
        {visibleMonths.map(monthNum => {
          const monthTasks = tasksByMonth[monthNum] || [];
          const monthName = MONTH_NAMES[monthNum - 1];
          const season = getSeasonForMonth(monthNum);
          const isCurrentMonth = monthNum === currentMonthIndex;

          return (
            <div 
              key={monthNum}
              className={`bg-white rounded-2xl border transition-all overflow-hidden ${
                isCurrentMonth 
                  ? 'border-purple-300 ring-2 ring-purple-100 shadow-md' 
                  : 'border-stone-200/70 shadow-xs'
              }`}
            >
              {/* Month Header */}
              <div className={`p-4 border-b flex items-center justify-between ${
                isCurrentMonth ? 'bg-purple-50/50 border-purple-200/60' : 'bg-stone-50/60 border-stone-200/60'
              }`}>
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shadow-xs ${
                    isCurrentMonth ? 'bg-purple-600 text-white' : 'bg-stone-200 text-stone-700'
                  }`}>
                    {monthNum}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-serif font-bold text-stone-900 text-base">
                        {monthName}
                      </h3>
                      {isCurrentMonth && (
                        <span className="text-[10px] bg-purple-600 text-white px-2 py-0.5 rounded-full font-semibold animate-pulse">
                          Mois en cours
                        </span>
                      )}
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${season.color}`}>
                        {season.name}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-stone-500 font-medium">
                    {monthTasks.length} {monthTasks.length > 1 ? 'gestes' : 'geste'}
                  </span>
                  <button
                    onClick={onNewTask}
                    className="p-1 text-stone-400 hover:text-purple-600 hover:bg-white rounded-lg transition-colors cursor-pointer"
                    title={`Ajouter un geste pour ${monthName}`}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Month Gestures List */}
              <div className="p-4">
                {monthTasks.length === 0 ? (
                  <div className="py-6 text-center text-stone-400 text-xs">
                    <p>Aucun geste perpétuel enregistré pour {monthName}.</p>
                    <button
                      onClick={onNewTask}
                      className="mt-2 text-purple-600 hover:text-purple-700 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ajouter un geste pour ce mois</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {monthTasks.map(task => {
                      const catConfig = categories[task.category] || CATEGORY_CONFIG.other;
                      const periodInfo = formatPerpetualPeriod(task);
                      const isOptimalMonth = task.optimalMonth === monthNum;
                      
                      // Determine period label for this specific month
                      let currentMonthTiming = '';
                      if (periodInfo.isMultiMonth) {
                        if (monthNum === task.month) {
                          currentMonthTiming = `Début période (${PERIOD_SHORT_LABELS[task.period] || 'Tout le mois'})`;
                        } else if (monthNum === task.endMonth) {
                          currentMonthTiming = `Fin période (${PERIOD_SHORT_LABELS[task.endPeriod || 'fin'] || 'Fin'})`;
                        } else {
                          currentMonthTiming = 'Période active';
                        }
                      } else {
                        currentMonthTiming = task.period === 'debut' ? 'Début (1-10)' : task.period === 'mi' ? 'Mi-mois (11-20)' : task.period === 'fin' ? 'Fin (21-31)' : 'Tout le mois';
                      }

                      return (
                        <div
                          key={`${monthNum}-${task.id}`}
                          className={`p-3.5 rounded-xl border transition-all hover:shadow-sm flex flex-col justify-between group ${
                            isOptimalMonth 
                              ? 'bg-amber-50/40 hover:bg-white border-amber-300 ring-1 ring-amber-200 shadow-2xs'
                              : 'bg-stone-50/50 hover:bg-white border-stone-200 hover:border-purple-200'
                          }`}
                        >
                          <div>
                            {/* Top Badges */}
                            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${catConfig.badgeClass}`}>
                                <span>{catConfig.icon}</span>
                                <span className="truncate">{catConfig.label}</span>
                              </span>

                              <div className="flex items-center gap-1 flex-wrap">
                                {isOptimalMonth && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-900 bg-amber-200/80 px-1.5 py-0.5 rounded-md border border-amber-300">
                                    <Star className="w-3 h-3 text-amber-600 fill-amber-500" />
                                    <span>Idéal !</span>
                                  </span>
                                )}
                                <span className="text-[10px] font-medium text-stone-500 bg-white px-2 py-0.5 rounded-md border border-stone-200">
                                  {currentMonthTiming}
                                </span>
                              </div>
                            </div>

                            {/* Multi-month span badge */}
                            {periodInfo.isMultiMonth && (
                              <div className="mb-2">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium text-purple-800 bg-purple-50/80 border border-purple-200/80">
                                  <CalendarRange className="w-3 h-3 text-purple-600 shrink-0" />
                                  <span>{periodInfo.summary}</span>
                                </span>
                              </div>
                            )}

                            {/* Title & Plant */}
                            <h4 className="text-sm font-semibold text-stone-900 leading-snug">
                              {task.title}
                            </h4>
                            {task.plant && (
                              <p className="text-xs text-purple-700 font-medium mt-0.5">
                                🌿 {task.plant}
                              </p>
                            )}

                            {/* Description / Conseils */}
                            {task.description && (
                              <p className="text-xs text-stone-600 mt-2 line-clamp-3 leading-relaxed whitespace-pre-wrap">
                                {task.description}
                              </p>
                            )}

                            {/* Technical multiplication steps toggle if available */}
                            {task.instructions && (
                              <div className="mt-2.5 pt-2 border-t border-stone-100">
                                <button
                                  type="button"
                                  onClick={() => setExpandedTechTaskIds(prev => ({ ...prev, [task.id]: !prev[task.id] }))}
                                  className="w-full flex items-center justify-between text-[11px] font-semibold text-teal-800 hover:text-teal-950 bg-teal-50/60 px-2.5 py-1.5 rounded-lg border border-teal-200/60 transition-colors cursor-pointer"
                                >
                                  <span className="flex items-center gap-1">
                                    <Scissors className="w-3 h-3 text-teal-600" />
                                    <span>Guide technique & étapes pas-à-pas</span>
                                  </span>
                                  {expandedTechTaskIds[task.id] ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>

                                {expandedTechTaskIds[task.id] && (
                                  <div className="mt-2 p-2.5 bg-stone-50 rounded-lg border border-stone-200/80 space-y-1.5 text-[11px] animate-fade-in">
                                    {task.rootingTimeWeeks && (
                                      <div className="text-[10px] text-stone-500 font-medium pb-1 flex items-center gap-1">
                                        <Clock className="w-3 h-3 text-stone-400" />
                                        <span>Temps d'enracinement : ~{task.rootingTimeWeeks} semaines</span>
                                      </div>
                                    )}
                                    {task.instructions.harvest && (
                                      <p><strong className="text-stone-800">1. Prélèvement : </strong>{task.instructions.harvest}</p>
                                    )}
                                    {task.instructions.substrate && (
                                      <p><strong className="text-stone-800">2. Substrat : </strong>{task.instructions.substrate}</p>
                                    )}
                                    {task.instructions.care && (
                                      <p><strong className="text-stone-800">3. Soins : </strong>{task.instructions.care}</p>
                                    )}
                                    {task.instructions.followUp && (
                                      <p><strong className="text-stone-800">4. Repiquage : </strong>{task.instructions.followUp}</p>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Photos */}
                            {task.photos && task.photos.length > 0 && (
                              <div className="flex items-center gap-1.5 mt-2.5 overflow-x-auto pb-1">
                                {task.photos.map((ph, idx) => (
                                  <img
                                    key={idx}
                                    src={ph}
                                    alt=""
                                    onClick={() => setZoomedPhoto(ph)}
                                    className="w-12 h-12 object-cover rounded-lg border border-stone-200 cursor-pointer hover:opacity-80 transition-opacity shrink-0"
                                    title="Cliquer pour agrandir"
                                  />
                                ))}
                              </div>
                            )}

                            {/* Validation Source Note Date */}
                            {task.sourceNoteDate && (
                              <div className="mt-2.5 flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50/70 border border-emerald-100 px-2 py-0.5 rounded-md">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span className="truncate">Validé le {new Date(task.sourceNoteDate).toLocaleDateString('fr-FR')}</span>
                              </div>
                            )}
                          </div>

                          {/* Footer Actions */}
                          <div className="mt-3 pt-2.5 border-t border-stone-200/70 flex items-center justify-between gap-1">
                            <button
                              onClick={() => handleScheduleAsTask(task, monthNum)}
                              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200/80 rounded-lg text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer"
                              title={`Planifier ce geste dans vos tâches pour ${monthName} ${currentYear}`}
                            >
                              <CalendarPlus className="w-3.5 h-3.5 text-purple-600" />
                              <span>Planifier en {currentYear}</span>
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => onEditTask(task)}
                                className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
                                title="Modifier ce geste"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setConfirmDelete({ isOpen: true, task })}
                                className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer opacity-0 group-hover:opacity-100"
                                title="Supprimer ce geste"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        </div>
      )}

      {/* Toast Notification */}
      {scheduledToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-700 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 border border-emerald-500 animate-in fade-in slide-in-from-bottom-4 duration-200 max-w-md">
          <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" />
          <span className="text-xs font-medium">{scheduledToast}</span>
          <button 
            type="button"
            onClick={() => setScheduledToast(null)}
            className="text-emerald-200 hover:text-white ml-2 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Lightbox / Zoom Photo Modal */}
      {zoomedPhoto && (
        <div 
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={() => setZoomedPhoto(null)}
        >
          <div className="relative max-w-3xl max-h-[90vh]">
            <img 
              src={zoomedPhoto} 
              alt="" 
              className="max-w-full max-h-[85vh] rounded-xl object-contain shadow-2xl border border-white/20" 
            />
            <button
              onClick={() => setZoomedPhoto(null)}
              className="absolute -top-3 -right-3 p-1.5 bg-white text-stone-800 rounded-full shadow-md hover:bg-stone-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={confirmDelete.isOpen}
        onClose={() => setConfirmDelete({ isOpen: false })}
        onConfirm={handleDeleteConfirm}
        title="Supprimer le geste perpétuel"
        message={`Voulez-vous vraiment supprimer le geste "${confirmDelete.task?.title}" du planning perpétuel ?`}
        isDanger={true}
      />

      {/* Alert Modal */}
      <AlertModal
        isOpen={alertState.isOpen}
        onClose={() => setAlertState({ isOpen: false, title: '', message: '' })}
        title={alertState.title}
        message={alertState.message}
      />

      {/* Add Multiplication Modal (with Catalog Sync) */}
      {isAddMultiplicationOpen && (
        <AddMultiplicationModal
          isOpen={isAddMultiplicationOpen}
          onClose={() => {
            setIsAddMultiplicationOpen(false);
            setInitialPlantName(undefined);
          }}
          existingEncyclopedia={rawEncyclopedia || []}
          existingTrees={rawTrees || []}
          existingSeedlings={rawSeedlings || []}
          initialPlantName={initialPlantName}
        />
      )}

      {/* Botanical Reference Library Modal */}
      {isBotanicalLibraryOpen && (
        <BotanicalLibraryModal
          isOpen={isBotanicalLibraryOpen}
          onClose={() => setIsBotanicalLibraryOpen(false)}
          existingEncyclopedia={rawEncyclopedia || []}
          existingTrees={rawTrees || []}
          existingSeedlings={rawSeedlings || []}
        />
      )}
    </div>
  );
}

interface PerpetualActionsViewProps {
  tasks: PerpetualTask[];
  categories: Record<string, { label: string; icon: string; badgeClass: string }>;
  currentMonthIndex: number;
  currentYear: number;
  onEditTask: (task: PerpetualTask) => void;
  onDeleteTask: (task: PerpetualTask) => void;
  onScheduleAsTask: (task: PerpetualTask, targetMonth?: number) => void;
  onZoomPhoto: (url: string) => void;
  onNewTask: () => void;
}

export function PerpetualActionsView({
  tasks,
  categories,
  currentMonthIndex,
  currentYear,
  onEditTask,
  onDeleteTask,
  onScheduleAsTask,
  onZoomPhoto,
  onNewTask
}: PerpetualActionsViewProps) {
  const [timingFilter, setTimingFilter] = useState<'all' | 'current_month' | 'next_month'>('all');
  const [expandedDescriptions, setExpandedDescriptions] = useState<Record<string, boolean>>({});

  const today = new Date();
  const currentDay = today.getDate();
  const currentPeriod = currentDay <= 10 ? 'debut' : currentDay <= 20 ? 'mi' : 'fin';
  const nextMonthIndex = (currentMonthIndex % 12) + 1;

  // Counts for timing filters
  const currentMonthTasksCount = useMemo(() => {
    return tasks.filter(t => getPerpetualTaskMonths(t).includes(currentMonthIndex)).length;
  }, [tasks, currentMonthIndex]);

  const nextMonthTasksCount = useMemo(() => {
    return tasks.filter(t => getPerpetualTaskMonths(t).includes(nextMonthIndex)).length;
  }, [tasks, nextMonthIndex]);

  // Group filtered actions by month for visual rhythm
  const groupedByMonth = useMemo(() => {
    const map = new Map<number, PerpetualTask[]>();
    const periodOrder: Record<string, number> = { debut: 1, mi: 2, fin: 3, mois_entier: 4 };

    tasks.forEach(task => {
      const covered = getPerpetualTaskMonths(task);
      covered.forEach(m => {
        if (timingFilter === 'current_month' && m !== currentMonthIndex) return;
        if (timingFilter === 'next_month' && m !== nextMonthIndex) return;

        if (!map.has(m)) {
          map.set(m, []);
        }
        map.get(m)!.push(task);
      });
    });

    const sortedMap = new Map<number, PerpetualTask[]>(
      Array.from(map.entries()).sort((a, b) => a[0] - b[0])
    );

    sortedMap.forEach((tasksInMonth, m) => {
      tasksInMonth.sort((a, b) => {
        const aIsOpt = a.optimalMonth === m ? 0 : 1;
        const bIsOpt = b.optimalMonth === m ? 0 : 1;
        if (aIsOpt !== bIsOpt) return aIsOpt - bIsOpt;

        const aPeriod = m === a.endMonth && a.endPeriod ? a.endPeriod : a.period;
        const bPeriod = m === b.endMonth && b.endPeriod ? b.endPeriod : b.period;
        return (periodOrder[aPeriod] || 99) - (periodOrder[bPeriod] || 99);
      });
    });

    return sortedMap;
  }, [tasks, timingFilter, currentMonthIndex, nextMonthIndex]);

  const totalDisplayedCount = useMemo(() => {
    let count = 0;
    groupedByMonth.forEach(list => { count += list.length; });
    return count;
  }, [groupedByMonth]);

  const toggleExpand = (id: string) => {
    setExpandedDescriptions(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const getPeriodBadge = (period: string) => {
    switch (period) {
      case 'debut':
        return { label: '1er - 10 du mois', badge: 'bg-amber-50 text-amber-700 border-amber-200' };
      case 'mi':
        return { label: '11 - 20 du mois', badge: 'bg-blue-50 text-blue-700 border-blue-200' };
      case 'fin':
        return { label: '21 - fin du mois', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
      default:
        return { label: 'Tout le mois', badge: 'bg-stone-100 text-stone-700 border-stone-200' };
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-toolbar: Timing Filters & Summary */}
      <div className="bg-white p-3 rounded-2xl border border-stone-200/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar w-full sm:w-auto">
          <span className="text-[11px] font-medium text-stone-400 mr-1 shrink-0">Focus temporel :</span>
          
          <button
            type="button"
            onClick={() => setTimingFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-all shrink-0 flex items-center gap-1.5 ${
              timingFilter === 'all'
                ? 'bg-purple-600 text-white border-purple-600 shadow-2xs font-semibold'
                : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
            }`}
          >
            <span>Toutes les actions</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${timingFilter === 'all' ? 'bg-purple-800 text-white' : 'bg-stone-200 text-stone-700'}`}>
              {tasks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTimingFilter('current_month')}
            className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-all shrink-0 flex items-center gap-1.5 ${
              timingFilter === 'current_month'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs font-semibold'
                : 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70'
            }`}
          >
            <span>⚡ Ce mois-ci ({MONTH_NAMES[currentMonthIndex - 1]})</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${timingFilter === 'current_month' ? 'bg-emerald-800 text-white' : 'bg-emerald-200 text-emerald-900'}`}>
              {currentMonthTasksCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTimingFilter('next_month')}
            className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-all shrink-0 flex items-center gap-1.5 ${
              timingFilter === 'next_month'
                ? 'bg-blue-600 text-white border-blue-600 shadow-2xs font-semibold'
                : 'bg-blue-50/70 text-blue-800 border-blue-200 hover:bg-blue-100/70'
            }`}
          >
            <span>🔜 Mois prochain ({MONTH_NAMES[nextMonthIndex - 1]})</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${timingFilter === 'next_month' ? 'bg-blue-800 text-white' : 'bg-blue-200 text-blue-900'}`}>
              {nextMonthTasksCount}
            </span>
          </button>
        </div>

        <div className="text-xs text-stone-500 shrink-0 self-end sm:self-center">
          {totalDisplayedCount} {totalDisplayedCount > 1 ? 'actions affichées' : 'action affichée'}
        </div>
      </div>

      {/* Empty State */}
      {totalDisplayedCount === 0 && (
        <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto border border-purple-100">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-stone-800">Aucune action trouvée</h3>
            <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
              {timingFilter !== 'all' 
                ? `Aucun geste perpétuel n'est programmé pour cette période. Vous pouvez en créer un ou afficher toutes les actions.`
                : `Aucun geste perpétuel ne correspond aux filtres sélectionnés.`}
            </p>
          </div>
          <div className="pt-2 flex items-center justify-center gap-2">
            {timingFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setTimingFilter('all')}
                className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-medium transition-colors"
              >
                Voir toutes les actions
              </button>
            )}
            <button
              type="button"
              onClick={onNewTask}
              className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-medium transition-colors inline-flex items-center gap-1.5 shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouveau geste</span>
            </button>
          </div>
        </div>
      )}

      {/* Actions List by Month */}
      {Array.from(groupedByMonth.entries()).map(([monthNum, monthActions]) => {
        const monthName = MONTH_NAMES[monthNum - 1];
        const isCurrentMonth = monthNum === currentMonthIndex;

        return (
          <div 
            key={monthNum}
            className={`bg-white rounded-2xl border transition-all overflow-hidden ${
              isCurrentMonth 
                ? 'border-emerald-300 ring-2 ring-emerald-100 shadow-md' 
                : 'border-stone-200/80 shadow-xs'
            }`}
          >
            {/* Month Header Banner */}
            <div className={`px-4 py-2.5 border-b flex items-center justify-between ${
              isCurrentMonth ? 'bg-emerald-50/80 border-emerald-100' : 'bg-stone-50/80 border-stone-100'
            }`}>
              <div className="flex items-center gap-2">
                <Calendar className={`w-4 h-4 ${isCurrentMonth ? 'text-emerald-700' : 'text-stone-500'}`} />
                <h3 className="text-sm font-serif font-bold text-stone-900">
                  {monthName}
                </h3>
                {isCurrentMonth && (
                  <span className="text-[10px] bg-emerald-600 text-white font-semibold px-2 py-0.5 rounded-full shadow-2xs">
                    Mois en cours
                  </span>
                )}
              </div>

              <span className="text-xs text-stone-500 font-medium">
                {monthActions.length} {monthActions.length > 1 ? 'actions à mener' : 'action à mener'}
              </span>
            </div>

            {/* Actions Table / List */}
            <div className="divide-y divide-stone-100">
              {monthActions.map(task => {
                const catConfig = categories[task.category] || { label: 'Autre', icon: '📌', badgeClass: 'bg-stone-50 text-stone-700 border-stone-200' };
                const periodFormatted = formatPerpetualPeriod(task);
                const isOptimalMonth = task.optimalMonth === monthNum;

                let periodInfo = getPeriodBadge(task.period);
                if (periodFormatted.isMultiMonth) {
                  if (monthNum === task.month) {
                    periodInfo = { label: `Début (${getPeriodBadge(task.period).label})`, badge: getPeriodBadge(task.period).badge };
                  } else if (monthNum === task.endMonth) {
                    const endP = task.endPeriod || 'fin';
                    periodInfo = { label: `Fin (${getPeriodBadge(endP).label})`, badge: getPeriodBadge(endP).badge };
                  } else {
                    periodInfo = { label: 'Période active', badge: 'bg-purple-50 text-purple-700 border-purple-200' };
                  }
                }

                const isNow = isCurrentMonth && (
                  !periodFormatted.isMultiMonth
                    ? (task.period === currentPeriod || task.period === 'mois_entier')
                    : (monthNum === task.month ? (task.period === currentPeriod || task.period === 'mois_entier') :
                       monthNum === task.endMonth ? (task.endPeriod === currentPeriod || task.endPeriod === 'mois_entier') : true)
                );
                const isExpanded = !!expandedDescriptions[task.id];
                const hasLongDesc = task.description && task.description.length > 130;

                return (
                  <div 
                    key={`${monthNum}-${task.id}`}
                    className={`p-4 transition-colors hover:bg-stone-50/60 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      isOptimalMonth ? 'bg-amber-50/30' : isNow ? 'bg-emerald-50/20' : ''
                    }`}
                  >
                    {/* Left: Timing badge + Action detail */}
                    <div className="flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Timing pill */}
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${periodInfo.badge}`}>
                          <Clock className="w-3.5 h-3.5" />
                          <span>{periodInfo.label}</span>
                        </div>

                        {/* Multi-month range pill */}
                        {periodFormatted.isMultiMonth && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-50 text-purple-800 border border-purple-200">
                            <CalendarRange className="w-3.5 h-3.5 text-purple-600" />
                            <span>{periodFormatted.summary}</span>
                          </div>
                        )}

                        {/* Optimal period recommendation */}
                        {isOptimalMonth && (
                          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 ring-1 ring-amber-400/40">
                            <Star className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                            <span>Moment idéal recommandé !</span>
                          </div>
                        )}

                        {/* Category badge */}
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${catConfig.badgeClass}`}>
                          <span>{catConfig.icon}</span>
                          <span>{catConfig.label}</span>
                        </span>

                        {/* Plant badge */}
                        {task.plant && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <Leaf className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{task.plant}</span>
                          </span>
                        )}

                        {/* Current Period Alert badge */}
                        {isNow && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow-2xs animate-pulse">
                            ⚡ À faire en ce moment !
                          </span>
                        )}
                      </div>

                      {/* Title */}
                      <div className="pt-0.5">
                        <h4 className="text-base font-semibold text-stone-900 leading-snug">
                          {task.title}
                        </h4>
                      </div>

                      {/* Description / Instructions */}
                      {task.description && (
                        <div className="bg-stone-50 p-3 rounded-xl border border-stone-200/70 text-xs text-stone-700 leading-relaxed max-w-4xl">
                          <p className={`whitespace-pre-wrap ${!isExpanded && hasLongDesc ? 'line-clamp-2' : ''}`}>
                            {task.description}
                          </p>
                          {hasLongDesc && (
                            <button
                              type="button"
                              onClick={() => toggleExpand(task.id)}
                              className="mt-1 text-purple-700 hover:text-purple-800 font-semibold inline-flex items-center gap-0.5 text-[11px]"
                            >
                              {isExpanded ? (
                                <>
                                  <span>Voir moins</span>
                                  <ChevronUp className="w-3 h-3" />
                                </>
                              ) : (
                                <>
                                  <span>Lire tout le mémo</span>
                                  <ChevronDown className="w-3 h-3" />
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Bottom details: Photos & Origin */}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {task.photos && task.photos.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            {task.photos.map((ph, idx) => (
                              <img
                                key={idx}
                                src={ph}
                                alt="Observation"
                                onClick={() => onZoomPhoto(ph)}
                                className="w-10 h-10 object-cover rounded-lg border border-stone-200 cursor-pointer hover:opacity-85 transition-opacity shadow-2xs"
                                title="Cliquer pour agrandir la photo"
                              />
                            ))}
                          </div>
                        )}

                        {task.sourceNoteDate && (
                          <div className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span>Validé par observation du {new Date(task.sourceNoteDate).toLocaleDateString('fr-FR')}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Quick Action Buttons */}
                    <div className="flex md:flex-col items-center md:items-end justify-between md:justify-center gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-stone-100 shrink-0">
                      <button
                        type="button"
                        onClick={() => onScheduleAsTask(task, monthNum)}
                        className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white rounded-xl text-xs font-semibold shadow-xs transition-all inline-flex items-center gap-1.5 hover:shadow-sm"
                        title={`Créer une tâche dans le potager pour ${monthName} ${currentYear}`}
                      >
                        <CalendarPlus className="w-4 h-4" />
                        <span>Planifier ({monthName.slice(0, 4)}.)</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          className="px-2.5 py-1.5 text-xs text-stone-600 hover:text-purple-700 hover:bg-purple-50 rounded-lg transition-colors inline-flex items-center gap-1 border border-stone-200/80 bg-white"
                          title="Modifier les détails de ce geste"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>Modifier</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteTask(task)}
                          className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors border border-stone-200/80 bg-white"
                          title="Supprimer ce geste"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface PerpetualTimelineViewProps {
  tasks: (PerpetualTask & {
    instructions?: {
      harvest?: string;
      substrate?: string;
      care?: string;
      followUp?: string;
    };
    rootingTimeWeeks?: number;
    multiplicationMethod?: string;
    isCustom?: boolean;
    journalHistory?: any[];
    successCount?: number;
    failureCount?: number;
  })[];
  categories: Record<string, { label: string; icon: string; badgeClass: string }>;
  currentMonthIndex: number;
  currentYear: number;
  onEditTask: (task: PerpetualTask) => void;
  onDeleteTask: (task: PerpetualTask) => void;
  onScheduleAsTask: (task: PerpetualTask, targetMonth?: number) => void;
  onNewTask: () => void;
}

const MONTH_ABBR = [
  'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 
  'Juil', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'
];

/**
 * Computes which quinzaines (1.0 = first half of month 1, 1.5 = second half of month 1, etc.)
 * are active and optimal for a perpetual task.
 */
export function getPerpetualTaskQuinzaines(task: PerpetualTask): {
  activeQuinzaines: Set<number>;
  optimalQuinzaines: Set<number>;
} {
  const active = new Set<number>();
  const optimal = new Set<number>();

  const startM = Number(task.month) || 1;
  const startP = task.period || 'mois_entier';
  const endM = task.endMonth ? Number(task.endMonth) : startM;
  const endP = task.endPeriod || (task.endMonth ? 'fin' : startP);
  const coveredMonths = getPerpetualTaskMonths(task);

  coveredMonths.forEach(m => {
    const q1 = m; // 1ère quinzaine (1-15)
    const q2 = m + 0.5; // 2ème quinzaine (16-31)

    // Single month task
    if (startM === endM) {
      if (startP === 'debut') {
        active.add(q1);
      } else if (startP === 'fin') {
        active.add(q2);
      } else if (startP === 'mi') {
        active.add(q1);
        active.add(q2);
      } else {
        // mois_entier
        active.add(q1);
        active.add(q2);
      }
    } else {
      // Multi-month task
      if (m === startM) {
        if (startP === 'debut' || startP === 'mois_entier') {
          active.add(q1);
          active.add(q2);
        } else if (startP === 'mi') {
          active.add(q1);
          active.add(q2);
        } else if (startP === 'fin') {
          active.add(q2);
        }
      } else if (m === endM) {
        if (endP === 'debut') {
          active.add(q1);
        } else if (endP === 'mi') {
          active.add(q1);
        } else {
          // fin or mois_entier
          active.add(q1);
          active.add(q2);
        }
      } else {
        // Intermediate month
        active.add(q1);
        active.add(q2);
      }
    }
  });

  // Optimal Period
  if (task.optimalMonth && task.optimalMonth >= 1 && task.optimalMonth <= 12) {
    const optM = Number(task.optimalMonth);
    const optP = task.optimalPeriod || 'mois_entier';
    const optQ1 = optM;
    const optQ2 = optM + 0.5;

    if (optP === 'debut') {
      optimal.add(optQ1);
      active.add(optQ1);
    } else if (optP === 'fin') {
      optimal.add(optQ2);
      active.add(optQ2);
    } else {
      // mi or mois_entier
      optimal.add(optQ1);
      optimal.add(optQ2);
      active.add(optQ1);
      active.add(optQ2);
    }
  }

  return { activeQuinzaines: active, optimalQuinzaines: optimal };
}

export function PerpetualTimelineView({
  tasks,
  categories,
  currentMonthIndex,
  currentYear,
  onEditTask,
  onDeleteTask,
  onScheduleAsTask,
  onNewTask
}: PerpetualTimelineViewProps) {
  const [groupByCategory, setGroupByCategory] = useState<boolean>(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (taskId: string) => {
    setExpandedTaskIds(prev => ({
      ...prev,
      [taskId]: !prev[taskId]
    }));
  };

  // Filter tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter(t => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const matchTitle = t.title?.toLowerCase().includes(q);
        const matchPlant = t.plant?.toLowerCase().includes(q);
        const matchDesc = t.description?.toLowerCase().includes(q);
        if (!matchTitle && !matchPlant && !matchDesc) return false;
      }
      return true;
    }).sort((a, b) => {
      // Sort by start month, then by period
      const aMonth = Number(a.optimalMonth || a.month);
      const bMonth = Number(b.optimalMonth || b.month);
      if (aMonth !== bMonth) return aMonth - bMonth;
      return (a.title || '').localeCompare(b.title || '');
    });
  }, [tasks, categoryFilter, search]);

  // Group by category if requested
  const groupedTasks = useMemo(() => {
    if (!groupByCategory) {
      return [{ categoryKey: 'all', title: 'Tous les gestes', tasks: filteredTasks }];
    }

    const groups: { categoryKey: string; title: string; icon: string; tasks: typeof tasks }[] = [];
    const map = new Map<string, typeof tasks>();

    filteredTasks.forEach(t => {
      const cat = t.category || 'other';
      if (!map.has(cat)) {
        map.set(cat, []);
      }
      map.get(cat)!.push(t);
    });

    Object.keys(categories).forEach(catKey => {
      const catTasks = map.get(catKey);
      if (catTasks && catTasks.length > 0) {
        groups.push({
          categoryKey: catKey,
          title: categories[catKey]?.label || catKey,
          icon: categories[catKey]?.icon || '🌱',
          tasks: catTasks
        });
      }
    });

    // Any remaining categories
    map.forEach((catTasks, catKey) => {
      if (!groups.some(g => g.categoryKey === catKey)) {
        groups.push({
          categoryKey: catKey,
          title: categories[catKey]?.label || catKey,
          icon: categories[catKey]?.icon || '🌱',
          tasks: catTasks
        });
      }
    });

    return groups;
  }, [filteredTasks, groupByCategory, categories]);

  // Render the interactive 12-month Quinzaine Timeline for a task
  const renderTaskTimeline = (task: PerpetualTask) => {
    const { activeQuinzaines, optimalQuinzaines } = getPerpetualTaskQuinzaines(task);
    const cat = categories[task.category] || { icon: '🌱', label: task.category };

    return (
      <div className="flex-1 flex h-8 bg-stone-100/70 rounded-xl p-0.5 border border-stone-200/60 overflow-hidden shadow-2xs">
        {MONTH_NAMES.map((monthName, mIdx) => {
          const mNum = mIdx + 1; // 1 to 12
          const q1 = mNum; // 1ère quinzaine (1-15)
          const q2 = mNum + 0.5; // 2ème quinzaine (16-31)

          const isQ1Active = activeQuinzaines.has(q1);
          const isQ2Active = activeQuinzaines.has(q2);
          const isQ1Optimal = optimalQuinzaines.has(q1);
          const isQ2Optimal = optimalQuinzaines.has(q2);
          const isCurrentMonth = mNum === currentMonthIndex;

          return (
            <div 
              key={mIdx} 
              className={`flex-1 flex border-r border-stone-200/50 last:border-r-0 relative group/month ${
                isCurrentMonth ? 'bg-purple-50/30' : ''
              }`}
            >
              {/* 1ère Quinzaine (1-15) */}
              <div
                title={`${monthName} (1-15 ${MONTH_ABBR[mIdx]}) : ${
                  isQ1Optimal ? '⭐ Moment idéal' : isQ1Active ? 'Période recommandée' : 'Hors période'
                }`}
                onClick={() => onEditTask(task)}
                className={`flex-1 h-full transition-all duration-150 relative flex items-center justify-center cursor-pointer border-r border-stone-200/30 ${
                  isQ1Optimal
                    ? 'bg-amber-400 hover:bg-amber-500 text-amber-950 font-bold shadow-2xs'
                    : isQ1Active
                      ? 'bg-purple-600 hover:bg-purple-700 text-white font-medium'
                      : 'hover:bg-purple-100/40 text-transparent hover:text-stone-300'
                }`}
              >
                {isQ1Optimal ? (
                  <Star className="w-2.5 h-2.5 fill-amber-950 text-amber-950" />
                ) : (
                  <span className="text-[9px] select-none opacity-0 group-hover/month:opacity-80 transition-opacity">1</span>
                )}
              </div>

              {/* 2ème Quinzaine (16-31) */}
              <div
                title={`${monthName} (16-31 ${MONTH_ABBR[mIdx]}) : ${
                  isQ2Optimal ? '⭐ Moment idéal' : isQ2Active ? 'Période recommandée' : 'Hors période'
                }`}
                onClick={() => onEditTask(task)}
                className={`flex-1 h-full transition-all duration-150 relative flex items-center justify-center cursor-pointer ${
                  isQ2Optimal
                    ? 'bg-amber-400 hover:bg-amber-500 text-amber-950 font-bold shadow-2xs'
                    : isQ2Active
                      ? 'bg-purple-600 hover:bg-purple-700 text-white font-medium'
                      : 'hover:bg-purple-100/40 text-transparent hover:text-stone-300'
                }`}
              >
                {isQ2Optimal ? (
                  <Star className="w-2.5 h-2.5 fill-amber-950 text-amber-950" />
                ) : (
                  <span className="text-[9px] select-none opacity-0 group-hover/month:opacity-80 transition-opacity">2</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Legend & Controls Bar */}
      <div className="bg-white p-3.5 rounded-2xl shadow-sm border border-stone-200/70 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Legend */}
          <div className="flex items-center gap-3 bg-stone-50 px-3 py-1.5 rounded-xl border border-stone-200/60 font-medium text-stone-700">
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-purple-600 inline-block shadow-2xs"></span>
              <span>Période recommandée</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-amber-400 inline-flex items-center justify-center shadow-2xs">
                <Star className="w-2.5 h-2.5 fill-amber-950 text-amber-950" />
              </span>
              <span className="font-semibold text-amber-900">Moment idéal (⭐)</span>
            </div>
            <div className="flex items-center gap-1 text-stone-400 hidden sm:flex">
              <span className="font-mono text-[10px]">1 = 1-15 / 2 = 16-31</span>
            </div>
          </div>

          {/* Grouping Toggle */}
          <button
            type="button"
            onClick={() => setGroupByCategory(!groupByCategory)}
            className={`px-3 py-1.5 rounded-xl border font-semibold transition flex items-center gap-1.5 cursor-pointer ${
              groupByCategory
                ? 'bg-purple-50 text-purple-900 border-purple-200 hover:bg-purple-100'
                : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-purple-600" />
            <span>{groupByCategory ? 'Groupé par catégorie' : 'Vue liste continue'}</span>
          </button>
        </div>

        {/* Quick filter by category */}
        <div className="flex items-center gap-2">
          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 font-medium text-stone-700 outline-none text-xs"
          >
            <option value="all">Toutes catégories ({tasks.length})</option>
            {Object.entries(categories).map(([key, cfg]) => (
              <option key={key} value={key}>{cfg.icon} {cfg.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Gantt Timeline Matrix (Matching HarvestCalendar view) */}
      <div className="bg-white rounded-2xl shadow-sm border border-stone-200/80 overflow-hidden flex flex-col">
        <div className="overflow-auto max-h-[calc(100vh-230px)] min-h-[420px] scroll-smooth custom-scrollbar">
          <div className="min-w-[920px] px-4 sm:px-6 pb-6">
            {/* Sticky Header with 12 Months & 24 Quinzaines Subdivisions */}
            <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md pt-4 pb-3 mb-2 border-b border-stone-200 px-2 flex items-end gap-3 shadow-[0_2px_8px_-2px_rgba(0,0,0,0.06)]">
              {/* Left Column Header */}
              <div className="w-64 pr-2 flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                  Action & Végétal
                </span>
                <span className="text-[10px] text-purple-700 font-semibold bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200/60">
                  {filteredTasks.length} action{filteredTasks.length > 1 ? 's' : ''}
                </span>
              </div>

              {/* 12 Months with 24 Quinzaines Header */}
              <div className="flex-1 flex gap-0.5">
                {MONTH_ABBR.map((m, idx) => {
                  const mNum = idx + 1;
                  const isCurrent = mNum === currentMonthIndex;
                  return (
                    <div 
                      key={idx} 
                      className={`flex-1 flex flex-col items-center py-0.5 rounded-lg transition-colors ${
                        isCurrent ? 'bg-purple-100/80 ring-1 ring-purple-300' : ''
                      }`}
                    >
                      <div className="flex items-center gap-1 mb-1">
                        <span className={`text-xs font-bold uppercase tracking-wider ${
                          isCurrent ? 'text-purple-950 font-extrabold' : 'text-stone-800'
                        }`}>
                          {m}
                        </span>
                        {isCurrent && (
                          <span className="w-1.5 h-1.5 rounded-full bg-purple-600 animate-pulse"></span>
                        )}
                      </div>
                      <div className="w-full flex text-[9px] font-mono text-stone-500 border-t border-stone-200/80 pt-0.5">
                        <span className="flex-1 text-center font-medium">1-15</span>
                        <span className="flex-1 text-center font-medium">16-31</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right actions spacer */}
              <div className="w-24 shrink-0 text-right pr-2">
                <span className="text-[10px] text-stone-400 font-semibold uppercase">Planifier</span>
              </div>
            </div>

            {/* Matrix Body: Rows of Perpetual Tasks */}
            {filteredTasks.length === 0 ? (
              <div className="text-center py-16 text-stone-400 space-y-2">
                <CalendarRange className="w-10 h-10 mx-auto text-stone-300" />
                <p className="font-medium text-stone-600">Aucun geste perpétuel ne correspond à ce filtre.</p>
                <button
                  type="button"
                  onClick={onNewTask}
                  className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Ajouter un geste perpétuel
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {groupedTasks.map(group => (
                  <div key={group.categoryKey} className="space-y-1">
                    {/* Category Group Header if grouped */}
                    {groupByCategory && group.categoryKey !== 'all' && (
                      <div className="flex items-center gap-2 pt-2.5 pb-1 px-2 border-b border-stone-100 text-xs font-bold text-stone-700">
                        <span className="text-sm">{(group as any).icon}</span>
                        <span>{group.title}</span>
                        <span className="text-[10px] font-normal text-stone-400">({group.tasks.length})</span>
                      </div>
                    )}

                    <div className="divide-y divide-stone-100">
                      {group.tasks.map(task => {
                        const cat = categories[task.category] || { icon: '🌱', label: task.category };
                        const periodInfo = formatPerpetualPeriod(task);
                        const isExpanded = !!expandedTaskIds[task.id];
                        const hasTechSteps = !!task.instructions;

                        return (
                          <div key={task.id} className="transition-colors group hover:bg-stone-50/70 rounded-xl">
                            <div className="flex items-center py-2.5 px-2 gap-3">
                              {/* Left Column: Task Info */}
                              <div 
                                className="w-64 pr-2 cursor-pointer"
                                onClick={() => toggleExpand(task.id)}
                              >
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center shrink-0 shadow-2xs font-semibold text-xs">
                                    {cat.icon || '🌱'}
                                  </div>
                                  <div className="truncate flex-1">
                                    <div className="font-semibold text-stone-900 text-xs truncate group-hover:text-purple-700 transition-colors flex items-center gap-1.5">
                                      <span className="truncate">{task.title}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[11px] text-stone-500 mt-0.5 truncate">
                                      {task.plant && (
                                        <span className="font-medium text-stone-700 truncate">
                                          {task.plant}
                                        </span>
                                      )}
                                      {task.plant && <span className="text-stone-300">•</span>}
                                      <span className="text-[10px] text-stone-400 truncate" title={periodInfo.summary}>
                                        {periodInfo.summary}
                                      </span>
                                    </div>
                                    {periodInfo.optimalText && (
                                      <div className="flex items-center gap-1 text-[10px] text-amber-700 font-semibold mt-0.5">
                                        <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500 shrink-0" />
                                        <span className="truncate">Idéal : {periodInfo.optimalText}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Center Column: 12-Month Gantt Quinzaine Timeline */}
                              {renderTaskTimeline(task)}

                              {/* Right Column: Actions (Schedule in Tasks, Details, Edit, Delete) */}
                              <div className="w-24 shrink-0 flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onScheduleAsTask(task);
                                  }}
                                  className="p-1.5 text-stone-500 hover:text-purple-700 hover:bg-purple-100/70 rounded-lg transition-colors cursor-pointer"
                                  title="Planifier cette action dans vos tâches pour cette année"
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(task.id)}
                                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    isExpanded ? 'bg-purple-100 text-purple-700 font-bold' : 'text-stone-400 hover:text-stone-700 hover:bg-stone-100'
                                  }`}
                                  title={isExpanded ? 'Masquer les détails' : 'Afficher les consignes & détails'}
                                >
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditTask(task);
                                  }}
                                  className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
                                  title="Modifier ce geste"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteTask(task);
                                  }}
                                  className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer opacity-0 group-hover:opacity-100"
                                  title="Supprimer ce geste"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Inline Expandable Details Box */}
                            {isExpanded && (
                              <div className="mx-2 mb-3 p-3.5 bg-stone-50 rounded-xl border border-stone-200/80 space-y-3 text-xs animate-fade-in">
                                {task.description && (
                                  <p className="text-stone-700 leading-relaxed whitespace-pre-wrap">
                                    {task.description}
                                  </p>
                                )}

                                {/* Technical multiplication steps */}
                                {hasTechSteps && task.instructions && (
                                  <div className="space-y-2 pt-1 border-t border-stone-200/60">
                                    <div className="flex items-center justify-between text-[11px] font-bold text-stone-800">
                                      <span className="flex items-center gap-1.5">
                                        <Scissors className="w-3.5 h-3.5 text-teal-600" />
                                        <span>Guide pas-à-pas de multiplication :</span>
                                      </span>
                                      {task.rootingTimeWeeks && (
                                        <span className="text-stone-500 font-normal flex items-center gap-1">
                                          <Clock className="w-3 h-3 text-stone-400" />
                                          <span>Enracinement : ~{task.rootingTimeWeeks} semaines</span>
                                        </span>
                                      )}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                                      {task.instructions.harvest && (
                                        <div className="p-2 bg-white rounded-lg border border-stone-200/70">
                                          <strong className="text-stone-800 block mb-0.5">1. Prélèvement :</strong>
                                          <p className="text-stone-600 leading-relaxed">{task.instructions.harvest}</p>
                                        </div>
                                      )}
                                      {task.instructions.substrate && (
                                        <div className="p-2 bg-white rounded-lg border border-stone-200/70">
                                          <strong className="text-stone-800 block mb-0.5">2. Substrat & Godet :</strong>
                                          <p className="text-stone-600 leading-relaxed">{task.instructions.substrate}</p>
                                        </div>
                                      )}
                                      {task.instructions.care && (
                                        <div className="p-2 bg-white rounded-lg border border-stone-200/70">
                                          <strong className="text-stone-800 block mb-0.5">3. Soins & Humidité :</strong>
                                          <p className="text-stone-600 leading-relaxed">{task.instructions.care}</p>
                                        </div>
                                      )}
                                      {task.instructions.followUp && (
                                        <div className="p-2 bg-white rounded-lg border border-stone-200/70">
                                          <strong className="text-stone-800 block mb-0.5">4. Repiquage :</strong>
                                          <p className="text-stone-600 leading-relaxed">{task.instructions.followUp}</p>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {/* Historical Notes from Journal */}
                                {task.journalHistory && task.journalHistory.length > 0 && (
                                  <div className="pt-2 border-t border-stone-200/60">
                                    <div className="flex items-center gap-2 mb-1.5 text-[11px] font-bold text-amber-950">
                                      <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                                      <span>Vos essais notés dans le Journal ({task.journalHistory.length})</span>
                                      {task.successCount && task.successCount > 0 && (
                                        <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                          {task.successCount} réussite{task.successCount > 1 ? 's' : ''}
                                        </span>
                                      )}
                                    </div>
                                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                                      {task.journalHistory.slice(0, 3).map((entry: any) => (
                                        <div key={entry.id} className="p-2 bg-white rounded-lg border border-stone-200/70 text-[11px]">
                                          <span className="font-semibold text-stone-700">📅 {entry.date} : </span>
                                          <span className="text-stone-600">{entry.content}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
