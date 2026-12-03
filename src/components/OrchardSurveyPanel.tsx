import React from 'react';
import {
  Check,
  CheckCircle2,
  Compass,
  Crosshair,
  Home,
  Info,
  Plus,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Trash2,
  Trees,
  AlertTriangle,
  X,
} from 'lucide-react';
import { formatMetersLabel, SurveySolveResult, TreeFullSurvey } from '../utils/orchardGeometry';

export type SurveyExtraInput =
  | { id: string; kind: 'structDist'; structureId: string; mode: 'edge' | 'center'; value: string }
  | { id: string; kind: 'treeDist'; treeId: string; value: string }
  | { id: string; kind: 'align'; axis: 'x' | 'y'; targetKey: string };

interface OrchardSurveyPanelProps {
  title: string;
  subtitle?: string;
  unit: 'cm' | 'm';
  onUnitChange: (unit: 'cm' | 'm') => void;
  borderValues: { left: string; right: string; top: string; bottom: string };
  onBorderChange: (side: 'left' | 'right' | 'top' | 'bottom', value: string) => void;
  extraConstraints: SurveyExtraInput[];
  onAddExtra: (item: SurveyExtraInput) => void;
  onUpdateExtra: (id: string, patch: Partial<SurveyExtraInput>) => void;
  onRemoveExtra: (id: string) => void;
  onResetAll: () => void;
  onPrefillCurrent?: () => void;
  currentPosition?: { x: number; y: number } | null;
  sureIds?: Set<string>;
  onToggleSure?: (constraintId: string) => void;
  recalculatedSurvey?: TreeFullSurvey | null;
  placedTrees: Array<{ id: string; label: string; x: number; y: number }>;
  structures: Array<{
    id: string;
    label: string;
    x: number;
    y: number;
    width: number;
    height: number;
    isLandmark: boolean;
  }>;
  solveResult: SurveySolveResult;
  selectedCandidateIndex: number;
  onSelectCandidateIndex: (idx: number) => void;
  onApply: (x: number, y: number) => void;
  onCancel: () => void;
  applyLabel?: string;
  isSubjectStructure?: boolean;
}

export const OrchardSurveyPanel: React.FC<OrchardSurveyPanelProps> = ({
  title,
  subtitle,
  unit,
  onUnitChange,
  borderValues,
  onBorderChange,
  extraConstraints,
  onAddExtra,
  onUpdateExtra,
  onRemoveExtra,
  onResetAll,
  onPrefillCurrent,
  currentPosition,
  sureIds,
  onToggleSure,
  recalculatedSurvey,
  placedTrees,
  structures,
  solveResult,
  selectedCandidateIndex,
  onSelectCandidateIndex,
  onApply,
  onCancel,
  applyLabel = 'Positionner ici',
  isSubjectStructure = false,
}) => {
  const activeCandidate =
    solveResult.candidates[selectedCandidateIndex] || solveResult.best || null;

  const canApply = Boolean(activeCandidate);

  const isIdSure = (id: string) => (!sureIds ? true : sureIds.has(id));

  const renderSureToggle = (id: string, hasValue: boolean) => {
    if (!onToggleSure || !hasValue) return null;
    const active = isIdSure(id);
    return (
      <button
        type="button"
        onClick={() => onToggleSure(id)}
        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
          active
            ? 'bg-emerald-600 text-white border-emerald-700'
            : 'bg-white text-stone-500 border-stone-200 hover:bg-stone-100'
        }`}
        title={
          active
            ? 'Valeur marquée « Sûre » (prise en compte dans le calcul). Cliquer pour désactiver.'
            : 'Valeur non marquée « Sûr » (ignorée du calcul). Cliquer pour marquer Sûr.'
        }
      >
        <Check className="w-2.5 h-2.5" />
        <span>{active ? 'Sûr' : 'Non sûr'}</span>
      </button>
    );
  };

  const stepAttr = unit === 'm' ? '0.05' : '1';
  const placeholderAttr = unit === 'm' ? 'ex: 4.50' : 'ex: 450';

  const handleAddStructureDist = () => {
    if (structures.length === 0) return;
    const first = structures[0];
    onAddExtra({
      id: `extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'structDist',
      structureId: first.id,
      mode: first.isLandmark ? 'center' : 'edge',
      value: '',
    });
  };

  const handleAddTreeDist = () => {
    if (placedTrees.length === 0) return;
    onAddExtra({
      id: `extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'treeDist',
      treeId: placedTrees[0].id,
      value: '',
    });
  };

  const handleAddAlign = () => {
    const defaultTarget =
      placedTrees.length > 0
        ? `tree:${placedTrees[0].id}`
        : structures.length > 0
          ? `struct:${structures[0].id}`
          : '';
    if (!defaultTarget) return;
    onAddExtra({
      id: `extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'align',
      axis: 'y',
      targetKey: defaultTarget,
    });
  };

  const shiftFromCurrent =
    currentPosition && activeCandidate
      ? Math.round(Math.hypot(activeCandidate.x - currentPosition.x, activeCandidate.y - currentPosition.y))
      : null;

  return (
    <div className="bg-white p-5 rounded-2xl shadow-sm border border-emerald-200/80 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-stone-900 flex items-center gap-2">
            <Compass className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{title}</span>
          </h2>
          {subtitle && <p className="text-xs text-stone-500 mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg transition-colors"
          title="Fermer l'assistant"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {!isSubjectStructure && currentPosition && (
        <div className="flex items-start gap-2 px-2.5 py-2 rounded-xl bg-teal-50/80 border border-teal-200 text-[11px] text-teal-900">
          <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
          <span>
            Cliquez directement sur une <strong>flèche du plan</strong> pour modifier sa valeur et la marquer <strong>« Sûr »</strong> : toutes les autres cotes seront recalculées automatiquement.
          </span>
        </div>
      )}

      {/* Unit toggle + quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 p-2 rounded-xl border border-stone-200/70">
        <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-stone-200">
          <button
            type="button"
            onClick={() => onUnitChange('cm')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              unit === 'cm' ? 'bg-emerald-600 text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            Centimètres (cm)
          </button>
          <button
            type="button"
            onClick={() => onUnitChange('m')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              unit === 'm' ? 'bg-emerald-600 text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            Mètres (m)
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {onPrefillCurrent && (
            <button
              type="button"
              onClick={onPrefillCurrent}
              className="px-2 py-1 rounded-lg bg-white border border-stone-200 hover:bg-emerald-50 hover:border-emerald-200 text-[11px] font-medium text-stone-700 transition-colors cursor-pointer"
              title="Reprendre les cotes de la position actuelle sur le plan"
            >
              Cotes actuelles
            </button>
          )}
          <button
            type="button"
            onClick={onResetAll}
            className="p-1.5 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-stone-500 transition-colors cursor-pointer"
            title="Effacer toutes les cotes saisies"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Step 1: Terrain Borders */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-stone-800 flex items-center gap-1.5">
            <Ruler className="w-3.5 h-3.5 text-emerald-600" />
            1. Cotes depuis les bords du terrain ({unit})
          </span>
          <span className="text-[10px] text-stone-400">Laisser vide si non mesuré</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {([
            { side: 'left' as const, label: 'Bord gauche' },
            { side: 'right' as const, label: 'Bord droit' },
            { side: 'top' as const, label: 'Bord haut' },
            { side: 'bottom' as const, label: 'Bord bas' },
          ]).map(({ side, label }) => {
            const val = borderValues[side];
            const cid = `border-${side}`;
            const activeSure = Boolean(val.trim()) && isIdSure(cid);
            return (
              <div key={side}>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <label className="text-[11px] font-medium text-stone-600">{label}</label>
                  {renderSureToggle(cid, Boolean(val.trim()))}
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  step={stepAttr}
                  placeholder={placeholderAttr}
                  value={val}
                  onChange={(e) => onBorderChange(side, e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-mono focus:ring-2 focus:ring-emerald-500 outline-none ${
                    activeSure
                      ? 'border-emerald-300 bg-emerald-50/40 text-stone-900'
                      : 'border-stone-200 bg-white text-stone-600'
                  }`}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Step 2: Distances to Elements & Trees (unless positioning a structure before trees) */}
      <div className="space-y-2 pt-2 border-t border-stone-100">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-semibold text-stone-800">
            2. Cotes depuis éléments fixes & arbres
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {structures.length > 0 && (
            <button
              type="button"
              onClick={handleAddStructureDist}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <Home className="w-3 h-3" />
              <Plus className="w-3 h-3" />
              <span>Élément fixe</span>
            </button>
          )}
          {!isSubjectStructure && placedTrees.length > 0 && (
            <button
              type="button"
              onClick={handleAddTreeDist}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <Trees className="w-3 h-3" />
              <Plus className="w-3 h-3" />
              <span>Arbre voisin</span>
            </button>
          )}
          {(placedTrees.length > 0 || structures.length > 0) && (
            <button
              type="button"
              onClick={handleAddAlign}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-fuchsia-50 hover:bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-200 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <Crosshair className="w-3 h-3" />
              <Plus className="w-3 h-3" />
              <span>Alignement</span>
            </button>
          )}
        </div>

        {extraConstraints.length === 0 ? (
          <p className="text-[11px] text-stone-400 italic">
            Ajoutez ici vos mesures par rapport à un bâtiment, un repère, ou d’un arbre à l’autre.
          </p>
        ) : (
          <div className="space-y-2">
            {extraConstraints.map((item) => {
              if (item.kind === 'structDist') {
                const selectedStruct = structures.find((s) => s.id === item.structureId);
                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-sky-50/60 border border-sky-200/80 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-800 flex items-center gap-1">
                        <Home className="w-3 h-3" /> Élément fixe
                      </span>
                      <div className="flex items-center gap-1.5">
                        {renderSureToggle(item.id, Boolean(item.value.trim()))}
                        <button
                          type="button"
                          onClick={() => onRemoveExtra(item.id)}
                          className="text-stone-400 hover:text-red-600 p-0.5 cursor-pointer"
                          title="Retirer cette cote"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <select
                      value={item.structureId}
                      onChange={(e) => {
                        const nextS = structures.find((s) => s.id === e.target.value);
                        onUpdateExtra(item.id, {
                          structureId: e.target.value,
                          mode: nextS?.isLandmark ? 'center' : 'edge',
                        });
                      }}
                      className="w-full px-2 py-1.5 rounded-lg border border-sky-200 bg-white text-xs"
                    >
                      {structures.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={selectedStruct?.isLandmark ? 'center' : item.mode}
                        disabled={Boolean(selectedStruct?.isLandmark)}
                        onChange={(e) =>
                          onUpdateExtra(item.id, { mode: e.target.value as 'edge' | 'center' })
                        }
                        className="px-2 py-1.5 rounded-lg border border-sky-200 bg-white text-[11px] disabled:bg-stone-100"
                      >
                        <option value="edge">Depuis le bord / mur</option>
                        <option value="center">Depuis le centre</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={placeholderAttr}
                          value={item.value}
                          onChange={(e) => onUpdateExtra(item.id, { value: e.target.value })}
                          className="w-full px-2 py-1.5 rounded-lg border border-sky-200 bg-white text-xs font-mono outline-none focus:ring-2 focus:ring-sky-500"
                        />
                        <span className="text-[10px] text-stone-500 font-medium">{unit}</span>
                      </div>
                    </div>
                  </div>
                );
              }

              if (item.kind === 'treeDist') {
                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                        <Trees className="w-3 h-3" /> Distance à un arbre (tronc à tronc)
                      </span>
                      <div className="flex items-center gap-1.5">
                        {renderSureToggle(item.id, Boolean(item.value.trim()))}
                        <button
                          type="button"
                          onClick={() => onRemoveExtra(item.id)}
                          className="text-stone-400 hover:text-red-600 p-0.5 cursor-pointer"
                          title="Retirer cette cote"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      <select
                        value={item.treeId}
                        onChange={(e) => onUpdateExtra(item.id, { treeId: e.target.value })}
                        className="col-span-3 px-2 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs"
                      >
                        {placedTrees.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <div className="col-span-2 flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={placeholderAttr}
                          value={item.value}
                          onChange={(e) => onUpdateExtra(item.id, { value: e.target.value })}
                          className="w-full px-2 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <span className="text-[10px] text-stone-500 font-medium">{unit}</span>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-fuchsia-50/60 border border-fuchsia-200/80 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-800 flex items-center gap-1">
                      <Crosshair className="w-3 h-3" /> Alignement sur une ligne
                    </span>
                    <div className="flex items-center gap-1.5">
                      {renderSureToggle(item.id, true)}
                      <button
                        type="button"
                        onClick={() => onRemoveExtra(item.id)}
                        className="text-stone-400 hover:text-red-600 p-0.5 cursor-pointer"
                        title="Retirer cet alignement"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={item.axis}
                      onChange={(e) =>
                        onUpdateExtra(item.id, { axis: e.target.value as 'x' | 'y' })
                      }
                      className="px-2 py-1.5 rounded-lg border border-fuchsia-200 bg-white text-[11px]"
                    >
                      <option value="y">Même rangée horizontale (Y)</option>
                      <option value="x">Même colonne verticale (X)</option>
                    </select>
                    <select
                      value={item.targetKey}
                      onChange={(e) => onUpdateExtra(item.id, { targetKey: e.target.value })}
                      className="px-2 py-1.5 rounded-lg border border-fuchsia-200 bg-white text-[11px]"
                    >
                      {placedTrees.map((t) => (
                        <option key={`tree:${t.id}`} value={`tree:${t.id}`}>
                          {t.label}
                        </option>
                      ))}
                      {structures.map((s) => (
                        <option key={`struct:${s.id}`} value={`struct:${s.id}`}>
                          [Repère] {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Solver Status & Diagnostics */}
      <div
        className={`rounded-xl border p-3 text-xs space-y-2 ${
          solveResult.status === 'solved'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : solveResult.status === 'ambiguous'
              ? 'bg-blue-50 border-blue-200 text-blue-950'
              : solveResult.status === 'conflict'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-stone-50 border-stone-200 text-stone-700'
        }`}
      >
        <div className="flex items-start gap-2">
          {solveResult.status === 'solved' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : solveResult.status === 'conflict' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1 flex-1 min-w-0">
            <div className="font-semibold leading-snug">{solveResult.message}</div>
            {activeCandidate && (
              <div className="text-[11px] font-mono text-stone-700">
                Position calculée : <strong>X = {activeCandidate.x} cm</strong> ·{' '}
                <strong>Y = {activeCandidate.y} cm</strong>
                {shiftFromCurrent !== null && (
                  <span className="block text-emerald-800 font-sans font-medium mt-0.5">
                    Écart avec la position actuelle : {formatMetersLabel(shiftFromCurrent)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Ambiguous A / B candidate buttons */}
        {solveResult.status === 'ambiguous' && solveResult.candidates.length >= 2 && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            {solveResult.candidates.slice(0, 2).map((cand, idx) => {
              const letter = idx === 0 ? 'A' : 'B';
              const isSelected = selectedCandidateIndex === idx;
              return (
                <button
                  key={letter}
                  type="button"
                  onClick={() => onSelectCandidateIndex(idx)}
                  className={`px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                      : 'bg-white text-stone-800 border-blue-200 hover:bg-blue-100/60'
                  }`}
                >
                  <div className="font-bold text-xs">Option {letter}</div>
                  <div className={`text-[10px] font-mono ${isSelected ? 'text-blue-100' : 'text-stone-500'}`}>
                    {cand.x} cm, {cand.y} cm
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Per-cote diagnostics */}
        {activeCandidate && activeCandidate.diagnostics.length > 0 && (
          <div className="pt-1.5 border-t border-black/10 space-y-1">
            {activeCandidate.diagnostics.map((d) => {
              const absErr = Math.abs(d.diffCm);
              return (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="truncate text-stone-700">{d.label}</span>
                  <span
                    className={`font-mono font-semibold shrink-0 ${
                      absErr <= 2
                        ? 'text-emerald-700'
                        : absErr <= 15
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {d.actualCm} cm ({d.diffCm === 0 ? 'exact' : `${d.diffCm > 0 ? '+' : ''}${d.diffCm} cm`})
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Automatic recalculation summary of all other measurements */}
      {recalculatedSurvey && !isSubjectStructure && (
        <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 space-y-2 text-xs">
          <div className="font-semibold text-stone-800 flex items-center justify-between gap-2">
            <span>Toutes les cotes recalculées</span>
            {activeCandidate && (
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                Mise à jour auto
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono bg-white rounded-lg p-2 border border-stone-200/70">
            {([
              { key: 'left', label: 'G', dist: recalculatedSurvey.borders.left },
              { key: 'right', label: 'D', dist: recalculatedSurvey.borders.right },
              { key: 'top', label: 'H', dist: recalculatedSurvey.borders.top },
              { key: 'bottom', label: 'B', dist: recalculatedSurvey.borders.bottom },
            ] as const).map((b) => {
              const isSure = Boolean(borderValues[b.key].trim()) && isIdSure(`border-${b.key}`);
              return (
                <div key={b.key} className="flex items-center justify-between gap-1">
                  <span className={isSure ? 'text-emerald-800 font-semibold' : 'text-stone-600'}>
                    {isSure ? '✓ ' : ''}
                    {b.label} :
                  </span>
                  <strong className={isSure ? 'text-emerald-700' : 'text-stone-900'}>
                    {formatMetersLabel(b.dist)}
                  </strong>
                </div>
              );
            })}
          </div>
          {recalculatedSurvey.structures.length > 0 && (
            <div className="space-y-0.5">
              {recalculatedSurvey.structures.slice(0, 3).map((st) => {
                const isSure = extraConstraints.some(
                  (e) => e.kind === 'structDist' && e.structureId === st.id && e.value.trim() && isIdSure(e.id)
                );
                return (
                  <div key={st.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={`truncate ${isSure ? 'text-emerald-800 font-semibold' : 'text-stone-600'}`}>
                      {isSure ? '✓ Sûr · ' : ''}
                      {st.name}
                    </span>
                    <span className="font-mono font-medium text-sky-800 shrink-0">
                      {st.isLandmark
                        ? formatMetersLabel(st.centerDistCm)
                        : `bord ${formatMetersLabel(st.edgeDistCm)}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {recalculatedSurvey.trees.length > 0 && (
            <div className="space-y-0.5">
              {recalculatedSurvey.trees.slice(0, 3).map((tr) => {
                const isSure = extraConstraints.some(
                  (e) => e.kind === 'treeDist' && e.treeId === tr.id && e.value.trim() && isIdSure(e.id)
                );
                return (
                  <div key={tr.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={`truncate ${isSure ? 'text-emerald-800 font-semibold' : 'text-stone-600'}`}>
                      {isSure ? '✓ Sûr · ' : ''}
                      {tr.name}
                    </span>
                    <span className="font-mono font-medium text-emerald-800 shrink-0">
                      {formatMetersLabel(tr.centerDistCm)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-medium transition-colors cursor-pointer"
        >
          Annuler
        </button>
        <button
          type="button"
          disabled={!canApply}
          onClick={() => {
            if (activeCandidate) {
              onApply(activeCandidate.x, activeCandidate.y);
            }
          }}
          className={`flex-1 px-4 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
            canApply
              ? solveResult.status === 'conflict'
                ? 'bg-amber-600 hover:bg-amber-700 text-white cursor-pointer'
                : solveResult.status === 'insufficient'
                  ? 'bg-teal-600 hover:bg-teal-700 text-white cursor-pointer shadow-xs'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer shadow-xs'
              : 'bg-stone-200 text-stone-400 cursor-not-allowed'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>
            {solveResult.status === 'conflict'
              ? 'Appliquer ce compromis'
              : solveResult.status === 'insufficient'
                ? 'Appliquer cet ajustement'
                : applyLabel}
          </span>
        </button>
      </div>
    </div>
  );
};
