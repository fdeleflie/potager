import React, { useMemo, useState } from 'react';
import { CombinedEntry } from '../views/Journal';
import { NoteUpdate, PerpetualTask } from '../db';
import { formatDateShortFR, getNoteLatestDate, getSortedUpdates, parseSafeDate, toDateKey } from '../utils/notes';
import { ChevronLeft, ChevronRight, CheckCircle2, XCircle, Leaf, BookOpen, CalendarClock, CalendarPlus, ExternalLink, Edit, Trash2, X, TreePine, Plus, Calendar as CalendarIcon, Copy, History, ChevronDown, ChevronUp, Calendar, Sparkles, Image as ImageIcon } from 'lucide-react';

interface Props_0 {
  entries: CombinedEntry[];
  perpetualTasks: PerpetualTask[];
  onStartEdit: (entry: CombinedEntry) => void;
  onOpenFollowUp: (entry: CombinedEntry) => void;
  onDelete: (id: string, type: string) => void;
  onCycleSuccess: (entry: CombinedEntry) => void;
  onOpenPerpetualModal: (entry: CombinedEntry) => void;
  onEditPerpetual: (task: PerpetualTask) => void;
  onDeletePerpetual: (perpetualId: string) => void;
  setCurrentView: (view: string) => void;
  onSelectDateForNewEntry?: (date: string) => void;
}

interface CalendarDayItem {
  entry: CombinedEntry;
  isUpdateReminder: boolean;
  matchedUpdates?: NoteUpdate[];
}

export function JournalCalendarView({ 
  entries, 
  perpetualTasks,
  onStartEdit,
  onOpenFollowUp,
  onDelete,
  onCycleSuccess,
  onOpenPerpetualModal,
  onEditPerpetual,
  onDeletePerpetual,
  setCurrentView,
  onSelectDateForNewEntry
}: Props_0) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedEntrySnapshot, setSelectedEntrySnapshot] = useState<CombinedEntry | null>(null);

  const selectedEntry = useMemo(() => {
    if (!selectedEntrySnapshot) return null;
    return entries.find(e => e.id === selectedEntrySnapshot.id) || selectedEntrySnapshot;
  }, [entries, selectedEntrySnapshot]);

  const currentYear = currentDate.getFullYear();
  const currentMonth = currentDate.getMonth();

  const prevMonth = () => setCurrentDate(new Date(currentYear, currentMonth - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(currentYear, currentMonth + 1, 1));
  const goToToday = () => setCurrentDate(new Date());

  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayOfMonth = new Date(currentYear, currentMonth, 1).getDay();

  // Adjust for Monday as first day of week
  const startOffset = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;

  const monthName = currentDate.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const formattedMonthName = monthName.charAt(0).toUpperCase() + monthName.slice(1);

  // Group entries and dated follow-up reminders by day
  const itemsByDay = useMemo(() => {
    const map = new Map<number, CalendarDayItem[]>();

    const pushItem = (day: number, item: CalendarDayItem) => {
      if (!map.has(day)) map.set(day, []);
      map.get(day)!.push(item);
    };

    entries.forEach(entry => {
      const originParsed = parseSafeDate(entry.date);
      const originKey = toDateKey(entry.date);

      if (originParsed && originParsed.getFullYear() === currentYear && originParsed.getMonth() === currentMonth) {
        pushItem(originParsed.getDate(), { entry, isUpdateReminder: false });
      }

      const sortedUpdates = getSortedUpdates(entry.updates);
      if (sortedUpdates.length > 0) {
        const updatesByDayInMonth = new Map<number, NoteUpdate[]>();
        sortedUpdates.forEach(u => {
          const uDate = parseSafeDate(u.date);
          if (!uDate) return;
          if (uDate.getFullYear() === currentYear && uDate.getMonth() === currentMonth) {
            // Only add a separate [Suivi] reminder card when the update is on a different date than origin
            if (toDateKey(u.date) !== originKey) {
              const dayNum = uDate.getDate();
              if (!updatesByDayInMonth.has(dayNum)) updatesByDayInMonth.set(dayNum, []);
              updatesByDayInMonth.get(dayNum)!.push(u);
            }
          }
        });

        updatesByDayInMonth.forEach((dayUpdates, dayNum) => {
          pushItem(dayNum, {
            entry,
            isUpdateReminder: true,
            matchedUpdates: dayUpdates
          });
        });
      }
    });

    return map;
  }, [entries, currentYear, currentMonth]);

  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const blanks = Array.from({ length: startOffset }, (_, i) => i);

  const today = new Date();
  const isCurrentMonth = today.getFullYear() === currentYear && today.getMonth() === currentMonth;

  const selectedLinkedPerpetual = useMemo(() => {
    if (!selectedEntry) return null;
    return perpetualTasks.find(p => 
      p.sourceNoteId === selectedEntry.id || 
      (p.sourceNoteDate === selectedEntry.date && p.description === selectedEntry.content)
    ) || null;
  }, [selectedEntry, perpetualTasks]);

  const formatDayDateString = (day: number) => {
    const m = String(currentMonth + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `${currentYear}-${m}-${d}`;
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-stone-200 overflow-hidden flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 bg-stone-50">
        <h3 className="font-semibold text-stone-800 text-sm">{formattedMonthName}</h3>
        <div className="flex items-center gap-2">
          <button
            onClick={goToToday}
            className="px-2.5 py-1 text-xs font-medium text-stone-600 hover:bg-stone-200 rounded-md transition-colors"
          >
            Aujourd'hui
          </button>
          <div className="flex items-center gap-1">
            <button
              onClick={prevMonth}
              className="p-1 rounded-md text-stone-500 hover:bg-stone-200 hover:text-stone-800 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={nextMonth}
              className="p-1 rounded-md text-stone-500 hover:bg-stone-200 hover:text-stone-800 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Grid Days Header */}
      <div className="grid grid-cols-7 border-b border-stone-200 bg-stone-50/50">
        {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(day => (
          <div key={day} className="py-2 text-center text-xs font-semibold text-stone-500">
            {day}
          </div>
        ))}
      </div>

      {/* Grid Days */}
      <div className="grid grid-cols-7 bg-stone-100 gap-px">
        {blanks.map(blank => (
          <div key={`blank-${blank}`} className="bg-white min-h-[110px]" />
        ))}
        {days.map(day => {
          const dayItems = itemsByDay.get(day) || [];
          const isToday = isCurrentMonth && today.getDate() === day;
          const dayDateStr = formatDayDateString(day);

          return (
            <div 
              key={day} 
              className={`bg-white min-h-[110px] p-1.5 sm:p-2 border-stone-100 flex flex-col gap-1 transition-colors group/day ${isToday ? 'bg-emerald-50/20' : ''}`}
            >
              <div className="flex justify-between items-center">
                <span className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full ${isToday ? 'bg-emerald-600 text-white shadow-sm' : 'text-stone-700'}`}>
                  {day}
                </span>

                <div className="flex items-center gap-1">
                  {dayItems.length > 0 && (
                    <span className="text-[10px] text-stone-400 font-medium px-1 bg-stone-100 rounded">
                      {dayItems.length}
                    </span>
                  )}
                  {onSelectDateForNewEntry && (
                    <button
                      type="button"
                      onClick={() => onSelectDateForNewEntry(dayDateStr)}
                      className="opacity-0 group-hover/day:opacity-100 p-0.5 text-stone-400 hover:text-emerald-700 hover:bg-emerald-50 rounded transition-all"
                      title={`Ajouter une observation le ${dayDateStr}`}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
              
              <div className="flex-1 flex flex-col gap-1.5 overflow-y-auto max-h-[150px] scrollbar-thin">
                {dayItems.map((item, idx) => {
                  const { entry, isUpdateReminder, matchedUpdates } = item;
                  const linkedPerpetual = perpetualTasks.find(p => 
                    p.sourceNoteId === entry.id || 
                    (p.sourceNoteDate === entry.date && p.description === entry.content)
                  );
                  const sortedUpdates = getSortedUpdates(entry.updates);
                  const canFollowUp = entry.type === 'journal' || Boolean(entry.noteId);

                  return (
                    <div 
                      key={`${entry.id}-${isUpdateReminder ? 'upd' : 'orig'}-${idx}`} 
                      onClick={() => setSelectedEntrySnapshot(entry)}
                      className={`text-[10px] sm:text-xs leading-tight p-2 rounded-lg border transition-all cursor-pointer shadow-2xs group/card relative ${
                        isUpdateReminder
                          ? 'border-amber-300 bg-amber-50/90 hover:border-amber-400 hover:bg-amber-100/70'
                          : 'border-stone-200/80 bg-stone-50/80 hover:border-emerald-300 hover:bg-emerald-50/40'
                      }`}
                      title={
                        isUpdateReminder
                          ? `Rappel de suivi de la note du ${formatDateShortFR(entry.date)}`
                          : 'Cliquer pour voir et gérer cette observation'
                      }
                    >
                      {/* Top row */}
                      <div className="flex items-center gap-1 mb-1">
                        {isUpdateReminder ? (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-200/90 text-amber-950 font-bold text-[9px] shrink-0">
                            <History className="w-2.5 h-2.5" />
                            <span>Suivi</span>
                          </span>
                        ) : entry.type === 'seedling' ? (
                          <Leaf className="w-3 h-3 text-emerald-600 shrink-0" />
                        ) : entry.type === 'tree' ? (
                          <TreePine className="w-3 h-3 text-amber-600 shrink-0" />
                        ) : (
                          <BookOpen className="w-3 h-3 text-stone-500 shrink-0" />
                        )}

                        <span className="font-semibold text-stone-800 truncate text-[11px]">
                          {entry.type === 'seedling' ? entry.sourceName : entry.type === 'tree' ? entry.sourceName : (entry.title || 'Journal')}
                        </span>

                        <div className="flex items-center gap-0.5 ml-auto shrink-0">
                          {!isUpdateReminder && sortedUpdates.length > 0 && (
                            <span
                              className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-bold"
                              title={`${sortedUpdates.length} mise(s) à jour de suivi`}
                            >
                              <History className="w-2.5 h-2.5" />
                              {sortedUpdates.length}
                            </span>
                          )}
                          {linkedPerpetual && (
                            <span title={`Au planning perpétuel : ${linkedPerpetual.title}`}>
                              <CalendarClock className="w-3 h-3 text-purple-600" />
                            </span>
                          )}
                          {entry.success === true && <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />}
                          {entry.success === false && <XCircle className="w-3 h-3 text-rose-500 shrink-0" />}
                        </div>
                      </div>

                      {/* Content snippet */}
                      {isUpdateReminder && matchedUpdates && matchedUpdates.length > 0 ? (
                        <>
                          <div className="text-amber-950 line-clamp-2 text-[10px] leading-relaxed font-medium">
                            {matchedUpdates.map(u => u.text).join(' • ')}
                          </div>
                          <div className="text-[9px] text-amber-700/90 mt-0.5 truncate">
                            Origine : {formatDateShortFR(entry.date)}
                          </div>
                        </>
                      ) : (
                        <>
                          {entry.title && entry.type !== 'journal' && (
                            <div className="font-semibold text-stone-900 text-[10px] truncate mb-0.5">
                              {entry.title}
                            </div>
                          )}
                          <div className="text-stone-600 line-clamp-2 text-[10px] leading-relaxed">
                            {entry.content}
                          </div>
                        </>
                      )}

                      {/* Hover action toolbar */}
                      <div 
                        className="mt-1.5 pt-1 border-t border-stone-200/60 flex items-center justify-between opacity-0 group-hover/card:opacity-100 transition-opacity"
                        onClick={e => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-0.5">
                          {canFollowUp && (
                            <button
                              type="button"
                              onClick={() => onOpenFollowUp(entry)}
                              className="p-1 text-amber-800 hover:bg-amber-100 rounded text-[10px] inline-flex items-center gap-0.5 font-semibold"
                              title="Ajouter ou gérer les suivis datés"
                            >
                              <History className="w-3 h-3" />
                              <span className="text-[9px]">+ Suivi</span>
                            </button>
                          )}
                          {linkedPerpetual ? (
                            <button
                              type="button"
                              onClick={() => onEditPerpetual(linkedPerpetual)}
                              className="p-1 text-purple-700 hover:bg-purple-100 rounded text-[10px] inline-flex items-center gap-0.5"
                              title="Modifier le geste perpétuel"
                            >
                              <CalendarClock className="w-3 h-3" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenPerpetualModal(entry)}
                              className="p-1 text-purple-700 hover:bg-purple-100 rounded text-[10px] inline-flex items-center gap-0.5"
                              title="Ajouter au planning perpétuel"
                            >
                              <CalendarPlus className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5">
                          {(entry.type === 'journal' || Boolean(entry.noteId && entry.sourceId)) && (
                            <button
                              type="button"
                              onClick={() => onStartEdit(entry)}
                              className="p-1 text-stone-500 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                              title="Modifier"
                            >
                              <Edit className="w-3 h-3" />
                            </button>
                          )}
                          {entry.type === 'journal' ? (
                            <button
                              type="button"
                              onClick={() => onDelete(entry.id, entry.type)}
                              className="p-1 text-stone-500 hover:text-red-700 hover:bg-red-50 rounded"
                              title="Supprimer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          ) : entry.type === 'seedling' ? (
                            <button
                              type="button"
                              onClick={() => setCurrentView(`seedling-detail-${entry.sourceId}`)}
                              className="p-1 text-emerald-700 hover:bg-emerald-100 rounded"
                              title="Voir la fiche semis"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        {/* Fill remaining spaces to complete the grid */}
        {Array.from({ length: (7 - ((blanks.length + days.length) % 7)) % 7 }).map((_, i) => (
          <div key={`end-blank-${i}`} className="bg-white min-h-[110px]" />
        ))}
      </div>

      {/* Entry Detail & Actions Modal */}
      {selectedEntry && (() => {
        const sortedUpdates = getSortedUpdates(selectedEntry.updates);
        const latestDateStr = getNoteLatestDate(selectedEntry.date, sortedUpdates);
        const canFollowUp = selectedEntry.type === 'journal' || Boolean(selectedEntry.noteId);

        return (
          <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150" onClick={() => setSelectedEntrySnapshot(null)}>
            <div 
              className="bg-white rounded-2xl shadow-xl border border-stone-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
              onClick={e => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200/80 bg-stone-50/50">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                    <CalendarIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-serif font-medium text-stone-900 text-base">
                      {(parseSafeDate(selectedEntry.date) || new Date(selectedEntry.date)).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    </h3>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {selectedEntry.type === 'seedling' ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                          <Leaf className="w-3 h-3" />
                          {selectedEntry.sourceName}
                        </span>
                      ) : selectedEntry.type === 'tree' ? (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-700 font-medium">
                          <TreePine className="w-3 h-3" />
                          {selectedEntry.sourceName}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-blue-700 font-medium">
                          <BookOpen className="w-3 h-3" />
                          Note du journal
                        </span>
                      )}
                      {sortedUpdates.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                          <History className="w-2.5 h-2.5" />
                          Dernière MÀJ : {formatDateShortFR(latestDateStr)}
                        </span>
                      )}
                      {selectedEntry.hasDuplicate && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[10px] font-semibold border border-amber-300">
                          <Copy className="w-2.5 h-2.5 text-amber-600" />
                          <span>Doublon</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedEntrySnapshot(null)}
                  className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Content */}
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {/* Status Section */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-stone-50 border border-stone-200/70">
                  <span className="text-xs font-semibold text-stone-700">Statut de culture :</span>
                  {(selectedEntry.type === 'journal' || Boolean(selectedEntry.noteId && selectedEntry.sourceId)) ? (
                    <button
                      type="button"
                      onClick={() => onCycleSuccess(selectedEntry)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                        selectedEntry.success === true
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold'
                          : selectedEntry.success === false
                          ? 'bg-red-100 text-red-800 border border-red-200 font-semibold'
                          : 'bg-white text-stone-600 border border-stone-300'
                      }`}
                      title="Cliquer pour basculer : Réussite / Échec / Sans statut"
                    >
                      {selectedEntry.success === true && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                      {selectedEntry.success === false && <XCircle className="w-3.5 h-3.5 text-red-600" />}
                      <span>
                        {selectedEntry.success === true ? 'Réussite' : selectedEntry.success === false ? 'Échec' : 'Sans statut (cliquer pour changer)'}
                      </span>
                    </button>
                  ) : (
                    <div>
                      {selectedEntry.success === true && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Réussite
                        </span>
                      )}
                      {selectedEntry.success === false && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 text-xs font-medium" title={selectedEntry.failureReason}>
                          <XCircle className="w-3.5 h-3.5 text-red-600" />
                          Échec{selectedEntry.failureReason ? ` (${selectedEntry.failureReason})` : ''}
                        </span>
                      )}
                      {selectedEntry.success === undefined && (
                        <span className="text-xs text-stone-500 italic">Sans bilan particulier</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Observation Content */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-xs font-semibold text-stone-700">Observation d'origine :</h4>
                    {canFollowUp && (
                      <button
                        type="button"
                        onClick={() => onOpenFollowUp(selectedEntry)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        <span>+ Ajouter / Gérer le suivi</span>
                      </button>
                    )}
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 space-y-1">
                    {selectedEntry.title && (
                      <h3 className="text-sm font-bold text-stone-900">
                        {selectedEntry.title}
                      </h3>
                    )}
                    {selectedEntry.tags && selectedEntry.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 my-1">
                        {selectedEntry.tags.map(tag => (
                          <span key={tag} className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-2xs">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {(selectedEntry.weatherCondition || selectedEntry.temperature !== undefined || selectedEntry.rainfall !== undefined) && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-50 text-blue-900 border border-blue-200 my-1">
                        {selectedEntry.weatherCondition && <span>{selectedEntry.weatherCondition}</span>}
                        {selectedEntry.temperature !== undefined && (
                          <span className={selectedEntry.temperature <= 0 ? 'text-cyan-700 font-bold' : selectedEntry.temperature >= 28 ? 'text-rose-600 font-bold' : 'text-stone-800 font-semibold'}>
                            {selectedEntry.temperature > 0 ? `+${selectedEntry.temperature}` : selectedEntry.temperature}°C
                          </span>
                        )}
                        {(selectedEntry.temperatureMin !== undefined || selectedEntry.temperatureMax !== undefined) && (
                          <span className="text-[11px] text-stone-500 font-normal">
                            ({selectedEntry.temperatureMin !== undefined ? `${selectedEntry.temperatureMin}°` : ''}{selectedEntry.temperatureMin !== undefined && selectedEntry.temperatureMax !== undefined ? ' / ' : ''}{selectedEntry.temperatureMax !== undefined ? `${selectedEntry.temperatureMax}°` : ''})
                          </span>
                        )}
                        {selectedEntry.rainfall !== undefined && selectedEntry.rainfall > 0 && (
                          <span className="text-blue-700 font-medium">🌧️ {selectedEntry.rainfall} mm</span>
                        )}
                      </div>
                    )}
                    <p className="text-xs sm:text-sm text-stone-800 whitespace-pre-wrap leading-relaxed">
                      {selectedEntry.content}
                    </p>
                  </div>
                </div>

                {/* Dated Updates Timeline */}
                {sortedUpdates.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-amber-600" />
                      <span>Mises à jour de suivi ({sortedUpdates.length}) :</span>
                    </h4>
                    <div className="border-l-2 border-amber-300 ml-1.5 pl-3 space-y-2">
                      {sortedUpdates.map(u => (
                        <div key={u.id} className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-200/70 text-xs space-y-1">
                          <span className="inline-block text-[10px] font-bold text-amber-900 bg-white border border-amber-200 px-1.5 py-0.5 rounded">
                            {formatDateShortFR(u.date)}
                          </span>
                          <p className="text-stone-800 whitespace-pre-wrap leading-relaxed">{u.text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Photos */}
                {selectedEntry.photos && selectedEntry.photos.length > 0 && (
                  <div>
                    <h4 className="text-xs font-semibold text-stone-700 mb-1.5">Photos :</h4>
                    <div className="grid grid-cols-2 gap-2">
                      {selectedEntry.photos.map((photo, index) => (
                        <img 
                          key={index} 
                          src={photo} 
                          alt="Photo observation" 
                          className="rounded-xl w-full h-36 object-cover border border-stone-200 shadow-xs" 
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Perpetual Task Integration Section */}
                <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-purple-900 font-semibold text-xs">
                      <CalendarClock className="w-4 h-4 text-purple-600" />
                      <span>Planning perpétuel des gestes récurrents</span>
                    </div>
                  </div>

                  {selectedLinkedPerpetual ? (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between bg-white p-2.5 rounded-lg border border-purple-200">
                        <div>
                          <div className="text-xs font-semibold text-purple-900">{selectedLinkedPerpetual.title}</div>
                          <div className="text-[11px] text-purple-700 mt-0.5">
                            Mois {selectedLinkedPerpetual.month} • Période : {selectedLinkedPerpetual.period}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onEditPerpetual(selectedLinkedPerpetual);
                              setSelectedEntrySnapshot(null);
                            }}
                            className="px-2 py-1 bg-purple-100 hover:bg-purple-200 text-purple-800 rounded-md text-xs font-medium transition-colors"
                          >
                            Modifier le geste
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentView('calendar-perpetual');
                              setSelectedEntrySnapshot(null);
                            }}
                            className="p-1 text-purple-700 hover:bg-purple-100 rounded-md"
                            title="Accéder au planning perpétuel"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeletePerpetual(selectedLinkedPerpetual.id);
                              setSelectedEntrySnapshot(null);
                            }}
                            className="p-1 text-purple-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                            title="Retirer ce geste du planning perpétuel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-1">
                      <p className="text-[11px] text-purple-800 leading-relaxed mb-2">
                        Enregistrez ce geste pour qu'il réapparaisse automatiquement chaque année dans votre calendrier perpétuel.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenPerpetualModal(selectedEntry);
                          setSelectedEntrySnapshot(null);
                        }}
                        className="w-full py-2 px-3 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        <span>Ajouter ce geste au planning perpétuel</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer Actions */}
              <div className="px-5 py-3.5 border-t border-stone-200 bg-stone-50/50 flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedEntry.type === 'journal' && (
                    <button
                      type="button"
                      onClick={() => {
                        const entryToDelete = selectedEntry;
                        setSelectedEntrySnapshot(null);
                        onDelete(entryToDelete.id, entryToDelete.type);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Supprimer
                    </button>
                  )}
                  {(selectedEntry.type === 'journal' || Boolean(selectedEntry.noteId && selectedEntry.sourceId)) && (
                    <button
                      type="button"
                      onClick={() => {
                        const entryToEdit = selectedEntry;
                        setSelectedEntrySnapshot(null);
                        onStartEdit(entryToEdit);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors inline-flex items-center gap-1"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      Modifier
                    </button>
                  )}
                  {selectedEntry.type === 'seedling' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentView(`seedling-detail-${selectedEntry.sourceId}`);
                        setSelectedEntrySnapshot(null);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Voir la fiche semis
                    </button>
                  )}
                  {canFollowUp && (
                    <button
                      type="button"
                      onClick={() => onOpenFollowUp(selectedEntry)}
                      className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors inline-flex items-center gap-1 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      + Suivi
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedEntrySnapshot(null)}
                  className="px-4 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-200 rounded-lg transition-colors"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

interface Props_1 {
  entries: CombinedEntry[];
  perpetualTasks: PerpetualTask[];
  onStartEdit: (entry: CombinedEntry) => void;
  onOpenFollowUp: (entry: CombinedEntry) => void;
  onDelete: (id: string, type: string) => void;
  onCycleSuccess: (entry: CombinedEntry) => void;
  onOpenPerpetualModal: (entry: CombinedEntry) => void;
  onEditPerpetual: (task: PerpetualTask) => void;
  onDeletePerpetual: (perpetualId: string) => void;
  setCurrentView: (view: string) => void;
}

export function JournalTableView({ 
  entries, 
  perpetualTasks,
  onStartEdit,
  onOpenFollowUp,
  onDelete,
  onCycleSuccess,
  onOpenPerpetualModal,
  onEditPerpetual,
  onDeletePerpetual,
  setCurrentView
}: Props_1) {
  const groupedEntries = useMemo(() => {
    const groups: Record<string, CombinedEntry[]> = {};
    
    entries.forEach(entry => {
      const effectiveDateStr = entry.latestDate || getNoteLatestDate(entry.date, entry.updates);
      const d = parseSafeDate(effectiveDateStr) || parseSafeDate(entry.date);
      if (!d) return;
      
      const monthYear = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      const formattedMonthYear = monthYear.charAt(0).toUpperCase() + monthYear.slice(1);
      
      if (!groups[formattedMonthYear]) {
        groups[formattedMonthYear] = [];
      }
      groups[formattedMonthYear].push(entry);
    });
    
    return groups;
  }, [entries]);

  if (entries.length === 0) {
    return (
      <div className="text-center py-8 bg-white rounded-xl border border-stone-200 border-dashed">
        <BookOpen className="w-8 h-8 text-stone-300 mx-auto mb-2" />
        <h3 className="text-sm font-medium text-stone-900">Aucune entrée trouvée</h3>
        <p className="text-xs text-stone-500 mt-1">Le registre est vide pour ces critères.</p>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-stone-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 font-medium text-xs uppercase tracking-wider">
            <tr>
              <th className="px-3 py-3 w-28">Date</th>
              <th className="px-3 py-3 max-w-[155px]">Plante / Type</th>
              <th className="px-3 py-3 w-28">Statut</th>
              <th className="px-3 py-3 whitespace-normal min-w-[220px]">Observation</th>
              <th className="px-3 py-3 w-44">Planning perpétuel</th>
              <th className="px-3 py-3 w-32 text-right">Actions</th>
            </tr>
          </thead>
          {Object.entries(groupedEntries).map(([monthYear, monthEntries]) => (
            <tbody key={monthYear} className="divide-y divide-stone-100">
              <tr className="bg-stone-50/70">
                <td colSpan={6} className="px-4 py-2 text-xs font-bold text-stone-700 bg-stone-100/60">
                  {monthYear} ({monthEntries.length})
                </td>
              </tr>
              {monthEntries.map(entry => {
                const linkedPerpetual = perpetualTasks.find(p => 
                  p.sourceNoteId === entry.id || 
                  (p.sourceNoteDate === entry.date && p.description === entry.content)
                );
                const sortedUpdates = getSortedUpdates(entry.updates);
                const latestDateStr = entry.latestDate || getNoteLatestDate(entry.date, sortedUpdates);
                const hasUpdates = sortedUpdates.length > 0;
                const datesDiffer = hasUpdates && toDateKey(latestDateStr) !== toDateKey(entry.date);
                const canFollowUp = entry.type === 'journal' || Boolean(entry.noteId);

                return (
                  <tr key={entry.id} className="hover:bg-stone-50/70 transition-colors group">
                    {/* Date */}
                    <td className="px-3.5 py-3 text-stone-600 text-xs font-medium align-top">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-stone-800">
                          {formatDateShortFR(latestDateStr) || formatDateShortFR(entry.date)}
                        </span>
                        {hasUpdates && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold w-fit">
                            <History className="w-2.5 h-2.5" />
                            <span>MÀJ ({sortedUpdates.length})</span>
                          </span>
                        )}
                        {datesDiffer && (
                          <span className="text-[10px] text-stone-400">
                            Orig. : {formatDateShortFR(entry.date)}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Plant / Type */}
                    <td className="px-3.5 py-3 align-top">
                      {entry.type === 'seedling' && (
                        <button
                          type="button"
                          onClick={() => setCurrentView(`seedling-detail-${entry.sourceId}`)}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium border border-emerald-200/80 transition-colors max-w-[180px] truncate"
                          title={`Voir la fiche du semis : ${entry.sourceName}`}
                        >
                          <Leaf className="w-3 h-3 shrink-0" />
                          <span className="truncate">{entry.sourceName || 'Semis'}</span>
                        </button>
                      )}

                      {entry.type === 'journal' && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-xs font-medium border border-blue-200/80">
                            <BookOpen className="w-3 h-3 shrink-0" />
                            <span>Journal</span>
                          </span>
                          {entry.hasDuplicate && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[10px] font-semibold border border-amber-300" title="Cette entrée possède des doublons identiques">
                              <Copy className="w-2.5 h-2.5 text-amber-600" />
                              <span>Doublon</span>
                            </span>
                          )}
                        </div>
                      )}

                      {entry.type === 'tree' && (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-xs font-medium border border-amber-200/80 max-w-[180px] truncate">
                          <TreePine className="w-3 h-3 shrink-0" />
                          <span className="truncate">{entry.sourceName || 'Arbre'}</span>
                        </span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-3 py-3 align-top">
                      {(entry.type === 'journal' || Boolean(entry.noteId && entry.sourceId)) ? (() => {
                        const statutLower = (entry.statut || '').toLowerCase();
                        const isSuccess = entry.success === true || statutLower.includes('réussi') || statutLower.includes('succès');
                        const isFailure = entry.success === false || statutLower.includes('échec') || statutLower.includes('raté');
                        const isInProgress = !isSuccess && !isFailure && statutLower.includes('cours');
                        const isTodo = !isSuccess && !isFailure && statutLower.includes('faire');
                        const isDone = !isSuccess && !isFailure && (statutLower.includes('fait') || statutLower.includes('terminé'));
                        const label =
                          entry.success === true ? 'Réussite' :
                          entry.success === false ? 'Échec' :
                          (entry.statut && entry.statut !== 'Neutre' ? entry.statut : 'Sans statut');

                        return (
                          <button
                            type="button"
                            onClick={() => onCycleSuccess(entry)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                              isSuccess
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : isFailure
                                ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                : isInProgress
                                ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                : isTodo
                                ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                : isDone
                                ? 'bg-stone-100 text-stone-700 border-stone-200 hover:bg-stone-200/70'
                                : 'bg-stone-100 text-stone-500 border-stone-200 hover:bg-stone-200/60'
                            }`}
                            title="Cliquer pour changer le statut (Réussite / Échec / Sans statut)"
                          >
                            {isSuccess && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                            {isFailure && <XCircle className="w-3.5 h-3.5 text-red-600" />}
                            {!isSuccess && !isFailure && (
                              <span className="w-2 h-2 rounded-full bg-stone-400 mr-0.5" />
                            )}
                            <span>{label}</span>
                          </button>
                        );
                      })() : (
                        <>
                          {entry.success === true && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{entry.statut || 'Réussite'}</span>
                            </span>
                          )}
                          {entry.success === false && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-xs font-medium" title={entry.failureReason ? `Raison : ${entry.failureReason}` : undefined}>
                              <XCircle className="w-3.5 h-3.5 text-red-600" />
                              <span>{entry.statut || 'Échec'}</span>
                            </span>
                          )}
                          {entry.success === undefined && (
                            <span className="text-stone-400 text-xs">{entry.statut || '-'}</span>
                          )}
                        </>
                      )}
                    </td>

                    {/* Observation text, updates & photos */}
                    <td className="px-3.5 py-3 whitespace-normal text-stone-700 align-top">
                      {(entry.description || entry.title) && (
                        <div className="font-semibold text-stone-900 text-xs mb-0.5">
                          {entry.description || entry.title}
                        </div>
                      )}
                      {entry.tags && entry.tags.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 mb-1">
                          {entry.tags.map(tag => (
                            <span key={tag} className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {(entry.weatherCondition || entry.temperature !== undefined || entry.rainfall !== undefined) && (
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-medium bg-blue-50/80 text-blue-900 border border-blue-200/80 mb-1">
                          {entry.weatherCondition && <span>{entry.weatherCondition}</span>}
                          {entry.temperature !== undefined && (
                            <span className={entry.temperature <= 0 ? 'text-cyan-700 font-bold' : entry.temperature >= 28 ? 'text-rose-600 font-bold' : 'text-stone-800 font-semibold'}>
                              {entry.temperature > 0 ? `+${entry.temperature}` : entry.temperature}°C
                            </span>
                          )}
                          {(entry.temperatureMin !== undefined || entry.temperatureMax !== undefined) && (
                            <span className="text-[9px] text-stone-500 font-normal">
                              ({entry.temperatureMin !== undefined ? `${entry.temperatureMin}°` : ''}{entry.temperatureMin !== undefined && entry.temperatureMax !== undefined ? '/' : ''}{entry.temperatureMax !== undefined ? `${entry.temperatureMax}°` : ''})
                            </span>
                          )}
                          {entry.rainfall !== undefined && entry.rainfall > 0 && (
                            <span className="text-blue-700 font-medium">🌧️ {entry.rainfall}mm</span>
                          )}
                        </div>
                      )}
                      <p className="line-clamp-2 group-hover:line-clamp-none transition-all text-xs leading-relaxed">
                        {entry.content}
                      </p>
                      {sortedUpdates.length > 0 && (
                        <div className="mt-2 pl-2.5 border-l-2 border-amber-300 space-y-1 bg-amber-50/40 py-1.5 pr-2 rounded-r-lg">
                          {sortedUpdates.map(u => (
                            <div key={u.id} className="text-[11px] leading-snug text-stone-700">
                              <span className="font-bold text-amber-900 mr-1.5">
                                [{formatDateShortFR(u.date)}]
                              </span>
                              <span className="whitespace-pre-wrap">{u.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {entry.photos && entry.photos.length > 0 && (
                        <div className="flex gap-1.5 mt-1.5 flex-wrap">
                          {entry.photos.map((p, i) => (
                            <img key={i} src={p} alt="" className="w-9 h-9 rounded-lg object-cover border border-stone-200 shadow-2xs" />
                          ))}
                        </div>
                      )}
                    </td>

                    {/* Perpetual planning action */}
                    <td className="px-3.5 py-3 align-top">
                      {linkedPerpetual ? (
                        <div className="inline-flex items-center">
                          <button
                            type="button"
                            onClick={() => onEditPerpetual(linkedPerpetual)}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-purple-50 text-purple-700 border border-purple-200 border-r-0 hover:bg-purple-100 rounded-l-lg text-xs font-medium transition-colors max-w-[140px] truncate"
                            title="Geste enregistré au planning perpétuel (cliquer pour modifier)"
                          >
                            <CalendarClock className="w-3 h-3 text-purple-600 shrink-0" />
                            <span className="truncate">{linkedPerpetual.title}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCurrentView('calendar-perpetual')}
                            className="inline-flex items-center px-1.5 py-1 bg-purple-50 text-purple-600 border border-purple-200 border-r-0 hover:bg-purple-200/80 transition-colors"
                            title="Accéder directement au planning perpétuel"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePerpetual(linkedPerpetual.id)}
                            className="inline-flex items-center px-1.5 py-1 bg-purple-50 text-purple-400 border border-purple-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 rounded-r-lg transition-colors"
                            title="Retirer ce geste du planning perpétuel"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenPerpetualModal(entry)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                            entry.success === true
                              ? 'bg-purple-50 text-purple-700 border border-purple-300 hover:bg-purple-100 font-semibold shadow-2xs'
                              : 'bg-stone-50 text-stone-600 border border-stone-200 hover:text-purple-700 hover:bg-purple-50 hover:border-purple-200'
                          }`}
                          title="Ajouter ce geste au planning perpétuel récurrent pour les années suivantes"
                        >
                          <CalendarPlus className="w-3.5 h-3.5 text-purple-600" />
                          <span>+ Au planning</span>
                        </button>
                      )}
                    </td>

                    {/* Follow-up, Edit & Delete / Navigate actions */}
                    <td className="px-3 py-3 text-right align-top">
                      <div className="flex items-center justify-end gap-1">
                        {canFollowUp && (
                          <button
                            type="button"
                            onClick={() => onOpenFollowUp(entry)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
                            title="Ajouter ou consulter les mises à jour de suivi datées"
                          >
                            <History className="w-3 h-3" />
                            <span>+ Suivi</span>
                          </button>
                        )}
                        {(entry.type === 'journal' || Boolean(entry.noteId && entry.sourceId)) && (
                          <button
                            type="button"
                            onClick={() => onStartEdit(entry)}
                            className="p-1.5 text-stone-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Modifier cette note"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {entry.type === 'journal' ? (
                          <button
                            type="button"
                            onClick={() => onDelete(entry.id, entry.type)}
                            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Supprimer cette note"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : entry.type === 'seedling' ? (
                          <button
                            type="button"
                            onClick={() => setCurrentView(`seedling-detail-${entry.sourceId}`)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors inline-flex items-center gap-1 text-xs font-medium cursor-pointer"
                            title="Consulter la fiche semis détaillée"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

interface JournalRetrospectiveProps {
  entries: CombinedEntry[];
  currentDate?: string;
  onSelectEntry?: (entry: CombinedEntry) => void;
  onOpenPerpetualModal?: (entry: CombinedEntry) => void;
}

export function JournalRetrospective({
  entries,
  currentDate = new Date().toISOString().split('T')[0],
  onSelectEntry,
  onOpenPerpetualModal
}: JournalRetrospectiveProps) {
  const [selectedDate, setSelectedDate] = useState<string>(currentDate);
  const [isExpanded, setIsExpanded] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('potager_journal_retrospective_open');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  const toggleExpanded = () => {
    setIsExpanded(prev => {
      const next = !prev;
      try {
        localStorage.setItem('potager_journal_retrospective_open', String(next));
      } catch (e) {
        console.warn(e);
      }
      return next;
    });
  };

  // Parse reference date
  const refDateObj = useMemo(() => {
    const d = new Date(selectedDate);
    return isNaN(d.getTime()) ? new Date() : d;
  }, [selectedDate]);

  const targetDay = refDateObj.getDate();
  const targetMonth = refDateObj.getMonth(); // 0-indexed
  const targetYear = refDateObj.getFullYear();

  // Find entries in past years matching day & month (exact or within +/- 3 days window)
  const retrospectiveData = useMemo(() => {
    if (!entries || entries.length === 0) return { exactMatches: [], nearbyMatches: [] };

    const exactMatches: { yearsAgo: number; entry: CombinedEntry; isExactDay: boolean; dayDiff: number }[] = [];
    const nearbyMatches: { yearsAgo: number; entry: CombinedEntry; isExactDay: boolean; dayDiff: number }[] = [];

    entries.forEach(entry => {
      if (entry.isDeleted) return;
      const d = new Date(entry.date);
      if (isNaN(d.getTime())) return;

      const entryYear = d.getFullYear();
      if (entryYear >= targetYear) return; // Only past years!

      const yearsAgo = targetYear - entryYear;
      const entryMonth = d.getMonth();
      const entryDay = d.getDate();

      // Check if exact day & month
      if (entryMonth === targetMonth && entryDay === targetDay) {
        exactMatches.push({
          yearsAgo,
          entry,
          isExactDay: true,
          dayDiff: 0
        });
      } else {
        // Check window of +/- 3 days in the same period of the past year
        // We calculate day of year difference
        const currentYearEquivalent = new Date(targetYear, entryMonth, entryDay);
        const diffMs = currentYearEquivalent.getTime() - new Date(targetYear, targetMonth, targetDay).getTime();
        const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

        if (Math.abs(diffDays) <= 3) {
          nearbyMatches.push({
            yearsAgo,
            entry,
            isExactDay: false,
            dayDiff: diffDays
          });
        }
      }
    });

    // Sort by yearsAgo asc (1 year ago first, then 2 years, etc.)
    exactMatches.sort((a, b) => a.yearsAgo - b.yearsAgo || new Date(b.entry.date).getTime() - new Date(a.entry.date).getTime());
    nearbyMatches.sort((a, b) => a.yearsAgo - b.yearsAgo || Math.abs(a.dayDiff) - Math.abs(b.dayDiff));

    return { exactMatches, nearbyMatches };
  }, [entries, targetDay, targetMonth, targetYear]);

  const hasMatches = retrospectiveData.exactMatches.length > 0 || retrospectiveData.nearbyMatches.length > 0;
  const totalCount = retrospectiveData.exactMatches.length + retrospectiveData.nearbyMatches.length;

  const handleStepDay = (step: number) => {
    const d = new Date(refDateObj);
    d.setDate(d.getDate() + step);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  const handleResetToday = () => {
    setSelectedDate(new Date().toISOString().split('T')[0]);
  };

  const formattedRefDate = refDateObj.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long'
  });

  return (
    <div className="bg-gradient-to-r from-amber-500/10 via-stone-50 to-emerald-500/10 rounded-2xl border border-amber-200/90 shadow-2xs overflow-hidden transition-all duration-200">
      {/* Header bar */}
      <div 
        onClick={toggleExpanded}
        className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-white/40 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center shrink-0 shadow-2xs">
            <History className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-semibold text-stone-900 flex items-center gap-1.5">
                <span>Rétrospective historique :</span>
                <span className="text-amber-800 font-serif capitalize">{formattedRefDate}</span>
              </h3>
              {hasMatches ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300/80">
                  {totalCount} observation{totalCount > 1 ? 's' : ''} passée{totalCount > 1 ? 's' : ''}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-stone-100 text-stone-600 border border-stone-200">
                  Aucune note ce jour-là
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 truncate hidden sm:block">
              {hasMatches 
                ? "Découvrez ce que vous faisiez et observiez au potager à cette même période les années précédentes." 
                : "Parcourez les saisons passées pour caler vos semis, plantations et récoltes."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0" onClick={e => e.stopPropagation()}>
          {/* Quick day switcher */}
          <div className="flex items-center bg-white/80 rounded-lg border border-stone-200 p-0.5 shadow-2xs text-xs">
            <button
              type="button"
              onClick={() => handleStepDay(-1)}
              className="p-1 hover:bg-stone-100 text-stone-600 rounded cursor-pointer"
              title="Jour précédent"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <input 
              type="date"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              className="px-1.5 py-0.5 text-[11px] font-medium text-stone-700 bg-transparent outline-none cursor-pointer"
              title="Changer la date de référence"
            />
            <button
              type="button"
              onClick={() => handleStepDay(1)}
              className="p-1 hover:bg-stone-100 text-stone-600 rounded cursor-pointer"
              title="Jour suivant"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {selectedDate !== new Date().toISOString().split('T')[0] && (
            <button
              type="button"
              onClick={handleResetToday}
              className="px-2 py-1 text-[11px] font-semibold text-amber-800 bg-amber-100/80 hover:bg-amber-200/80 rounded-lg transition-colors border border-amber-200 cursor-pointer hidden md:inline-flex"
              title="Revenir à aujourd'hui"
            >
              Aujourd'hui
            </button>
          )}

          <button
            type="button"
            onClick={toggleExpanded}
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg hover:bg-stone-200/60 transition-colors"
            title={isExpanded ? "Replier la rétrospective" : "Déplier la rétrospective"}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-1 border-t border-amber-200/60 space-y-3">
          {!hasMatches ? (
            <div className="py-6 px-4 bg-white/70 rounded-xl border border-stone-200/70 text-center">
              <Sparkles className="w-7 h-7 text-amber-400 mx-auto mb-2" />
              <p className="text-xs font-semibold text-stone-700">
                Aucune note enregistrée le {formattedRefDate} lors des saisons antérieures.
              </p>
              <p className="text-[11px] text-stone-500 max-w-md mx-auto mt-1">
                En enregistrant vos observations aujourd'hui, vous construirez l'historique précieux que vous retrouverez l'année prochaine !
              </p>
              <div className="mt-3 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStepDay(-7)}
                  className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-medium transition cursor-pointer"
                >
                  -7 jours
                </button>
                <button
                  type="button"
                  onClick={() => handleStepDay(7)}
                  className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-medium transition cursor-pointer"
                >
                  +7 jours
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Exact day matches */}
              {retrospectiveData.exactMatches.map(({ yearsAgo, entry }) => {
                const entryDate = new Date(entry.date);
                const dayName = entryDate.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

                return (
                  <div 
                    key={entry.id}
                    className="p-3.5 bg-white rounded-xl border border-amber-200/80 shadow-2xs space-y-2 hover:border-amber-400/80 transition-all flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px] uppercase tracking-wider flex items-center gap-1">
                          <History className="w-3 h-3 text-amber-700" />
                          <span>Il y a {yearsAgo} an{yearsAgo > 1 ? 's' : ''} ({entryDate.getFullYear()})</span>
                        </span>

                        {entry.success === true && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Réussite
                          </span>
                        )}
                        {entry.success === false && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-800 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                            <XCircle className="w-3 h-3 text-rose-600" />
                            Échec
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] font-medium text-stone-500 capitalize">
                        {dayName}
                      </div>

                      {/* Title if present */}
                      {entry.title && (
                        <h4 className="text-xs sm:text-sm font-bold text-stone-900 line-clamp-2">
                          {entry.title}
                        </h4>
                      )}

                      {/* Content preview */}
                      <p className="text-xs text-stone-700 whitespace-pre-wrap leading-relaxed line-clamp-4">
                        {entry.content}
                      </p>

                      {/* Photos if any */}
                      {entry.photos && entry.photos.length > 0 && (
                        <div className="flex gap-1.5 overflow-x-auto pt-1">
                          {entry.photos.map((p, idx) => (
                            <img 
                              key={idx} 
                              src={p} 
                              alt="Photo d'époque" 
                              className="w-12 h-12 rounded-lg object-cover border border-stone-200 shadow-2xs" 
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Bottom actions */}
                    <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-stone-500 flex items-center gap-1 font-medium">
                        {entry.type === 'journal' ? (
                          <>
                            <BookOpen className="w-3 h-3 text-blue-600" />
                            <span>Note du journal</span>
                          </>
                        ) : (
                          <>
                            <Leaf className="w-3 h-3 text-emerald-600" />
                            <span className="truncate max-w-[140px]">{entry.sourceName || 'Semis'}</span>
                          </>
                        )}
                      </span>

                      {onOpenPerpetualModal && (
                        <button
                          type="button"
                          onClick={() => onOpenPerpetualModal(entry)}
                          className="text-purple-700 hover:text-purple-900 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                          title="Planifier ce geste réussi pour les années suivantes"
                        >
                          <CalendarClock className="w-3 h-3 text-purple-600" />
                          <span>Au planning perpétuel</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Nearby matches (+/- 3 days) */}
              {retrospectiveData.nearbyMatches.map(({ yearsAgo, entry, dayDiff }) => {
                const entryDate = new Date(entry.date);
                const dayName = entryDate.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
                const diffLabel = dayDiff > 0 ? `+${dayDiff} jour${dayDiff > 1 ? 's' : ''}` : `${dayDiff} jour${Math.abs(dayDiff) > 1 ? 's' : ''}`;

                return (
                  <div 
                    key={entry.id}
                    className="p-3.5 bg-stone-50/80 rounded-xl border border-stone-200 shadow-2xs space-y-2 hover:border-stone-300 transition-all flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full bg-stone-200/80 text-stone-800 font-semibold text-[10px] flex items-center gap-1">
                          <History className="w-3 h-3 text-stone-600" />
                          <span>Il y a {yearsAgo} an{yearsAgo > 1 ? 's' : ''} ({diffLabel})</span>
                        </span>

                        {entry.success === true && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Réussite
                          </span>
                        )}
                        {entry.success === false && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-800 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                            <XCircle className="w-3 h-3 text-rose-600" />
                            Échec
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] font-medium text-stone-500 capitalize">
                        {dayName}
                      </div>

                      {entry.title && (
                        <h4 className="text-xs sm:text-sm font-bold text-stone-900 line-clamp-2">
                          {entry.title}
                        </h4>
                      )}

                      <p className="text-xs text-stone-700 whitespace-pre-wrap leading-relaxed line-clamp-4">
                        {entry.content}
                      </p>

                      {entry.photos && entry.photos.length > 0 && (
                        <div className="flex gap-1.5 overflow-x-auto pt-1">
                          {entry.photos.map((p, idx) => (
                            <img 
                              key={idx} 
                              src={p} 
                              alt="Photo d'époque" 
                              className="w-12 h-12 rounded-lg object-cover border border-stone-200 shadow-2xs" 
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-stone-200/60 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-stone-500 flex items-center gap-1 font-medium">
                        {entry.type === 'journal' ? (
                          <>
                            <BookOpen className="w-3 h-3 text-blue-600" />
                            <span>Note du journal</span>
                          </>
                        ) : (
                          <>
                            <Leaf className="w-3 h-3 text-emerald-600" />
                            <span className="truncate max-w-[140px]">{entry.sourceName || 'Semis'}</span>
                          </>
                        )}
                      </span>

                      {onOpenPerpetualModal && (
                        <button
                          type="button"
                          onClick={() => onOpenPerpetualModal(entry)}
                          className="text-purple-700 hover:text-purple-900 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                          title="Planifier ce geste réussi pour les années suivantes"
                        >
                          <CalendarClock className="w-3 h-3 text-purple-600" />
                          <span>Au planning perpétuel</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
