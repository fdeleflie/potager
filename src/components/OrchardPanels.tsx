import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, Compass, Crosshair, Flower2, Home, Info, Plus, RotateCcw, Ruler, ShieldCheck, Trash2, Trees, AlertTriangle, X, ClipboardList, MapPin, Printer } from 'lucide-react';
import { formatMetersLabel, SurveySolveResult, TreeFullSurvey, TerrainGeometry, computeTreeFullSurvey, getRotatedHalfExtents, getTerrainBoundingBox, getTerrainBoundsAt, getTreeRadiusCm } from '../utils/orchardGeometry';
import { SureCoteRecord } from '../db';
import { printElement } from '../utils/common';
import { analyzeOrchardPollinationForTree, OrchardTreePollinationAnalysis } from '../utils/harvestStorageData';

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
                    <div className="space-y-1.5">
                      <select
                        value={item.treeId}
                        onChange={(e) => onUpdateExtra(item.id, { treeId: e.target.value })}
                        className="w-full px-2 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs"
                      >
                        {placedTrees.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-stone-600 font-medium shrink-0">Distance :</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={placeholderAttr}
                          value={item.value}
                          onChange={(e) => onUpdateExtra(item.id, { value: e.target.value })}
                          className="w-full px-2 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs font-mono outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <span className="text-[10px] text-stone-500 font-medium shrink-0">{unit}</span>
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

export interface FieldToPlaceItem {
  key: string;
  code: string;
  species: string;
  variety: string;
  rootstock?: string;
  spacingCm: number;
  instanceLabel?: string; // e.g. "1/2" if multiple plants of same variety
  source: 'catalog' | 'planned';
}

interface OrchardFieldPrintSheetProps {
  isOpen: boolean;
  onClose: () => void;
  terrainName: string;
  terrainGeometry: TerrainGeometry;
  placedTrees: any[];
  structures: any[];
  encyclopedia: any[];
  config?: any[];
  toPlaceItems: FieldToPlaceItem[];
}

export const OrchardFieldPrintSheet: React.FC<OrchardFieldPrintSheetProps> = ({
  isOpen,
  onClose,
  terrainName,
  terrainGeometry,
  placedTrees,
  structures,
  encyclopedia,
  config,
  toPlaceItems,
}) => {
  const [includePlan, setIncludePlan] = useState(true);
  const [includeStructures, setIncludeStructures] = useState(true);
  const [includePlacedTrees, setIncludePlacedTrees] = useState(true);
  const [onlyUnverifiedPlaced, setOnlyUnverifiedPlaced] = useState(false);
  const [includeToPlace, setIncludeToPlace] = useState(true);
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');

  const bbox = useMemo(() => getTerrainBoundingBox(terrainGeometry), [terrainGeometry]);

  const indexedStructures = useMemo(() => {
    return (structures || [])
      .filter((s) => Array.isArray(s.positions) && s.positions[0])
      .map((s, idx) => {
        const pos = s.positions[0];
        const x = Number(pos.x) || 0;
        const y = Number(pos.y) || 0;
        const width = Number(s.width) || 200;
        const height = Number(s.height) || 200;
        const isLandmark = s.type === 'landmark';
        const rotation = isLandmark ? 0 : (Number(s.rotation) || 0);
        const { halfW, halfH } = isLandmark
          ? { halfW: 0, halfH: 0 }
          : getRotatedHalfExtents(width, height, rotation);
        const bounds = getTerrainBoundsAt(x, y, terrainGeometry);
        return {
          code: `E${idx + 1}`,
          id: s.id,
          name: s.name || (isLandmark ? 'Repère' : 'Élément fixe'),
          typeLabel: isLandmark
            ? 'Repère'
            : s.type === 'fence'
              ? 'Clôture / Mur'
              : s.type === 'building'
                ? 'Bâtiment'
                : 'Élément',
          isLandmark,
          x,
          y,
          width,
          height,
          rotation,
          shapePoints: Array.isArray(s.shapePoints) && s.shapePoints.length >= 3 ? s.shapePoints : undefined,
          color: s.color || '#78716c',
          borders: {
            left: Math.max(0, Math.round(x - halfW - bounds.minX)),
            right: Math.max(0, Math.round(bounds.maxX - (x + halfW))),
            top: Math.max(0, Math.round(y - halfH - bounds.minY)),
            bottom: Math.max(0, Math.round(bounds.maxY - (y + halfH))),
          },
        };
      });
  }, [structures, terrainGeometry]);

  const structureCodeById = useMemo(() => {
    const map = new Map<string, string>();
    indexedStructures.forEach((s) => map.set(s.id, s.code));
    return map;
  }, [indexedStructures]);

  const indexedPlacedTrees = useMemo(() => {
    const sorted = [...(placedTrees || [])].sort((a, b) => {
      const dy = (Number(a.positionY) || 0) - (Number(b.positionY) || 0);
      if (Math.abs(dy) > 80) return dy;
      return (Number(a.positionX) || 0) - (Number(b.positionX) || 0);
    });
    const treeCodeMap = new Map<string, string>();
    sorted.forEach((t, idx) => treeCodeMap.set(t.id, `A${idx + 1}`));

    return sorted.map((t, idx) => {
      const x = Number(t.positionX) || 0;
      const y = Number(t.positionY) || 0;
      const radius = getTreeRadiusCm(t, encyclopedia, config, sorted);
      const survey = computeTreeFullSurvey(
        x,
        y,
        radius,
        terrainGeometry,
        sorted,
        structures,
        encyclopedia,
        t.id,
        config
      );
      const sureCotes: SureCoteRecord[] = Array.isArray(t.sureCotes) ? t.sureCotes : [];
      const hasEnoughSure = sureCotes.length >= 2;
      const encEntry = encyclopedia?.find(
        (e) => (e.name || '').toLowerCase().trim() === (t.species || '').toLowerCase().trim()
      );
      return {
        code: `A${idx + 1}`,
        id: t.id,
        species: t.species || 'Arbre',
        variety: t.variety || '',
        x,
        y,
        radius,
        color: encEntry?.color || '#10b981',
        survey,
        sureCotes,
        hasEnoughSure,
        nearestStructs: survey.structures.slice(0, 3).map((st) => ({
          ...st,
          code: structureCodeById.get(st.id) || 'E?',
          isSure: sureCotes.some((sc) => sc.kind === 'structDist' && sc.key === st.id),
        })),
        nearestTrees: survey.trees.slice(0, 3).map((tr) => ({
          ...tr,
          code: treeCodeMap.get(tr.id) || 'A?',
          isSure: sureCotes.some((sc) => sc.kind === 'treeDist' && sc.key === tr.id),
        })),
      };
    });
  }, [placedTrees, encyclopedia, config, terrainGeometry, structures, structureCodeById]);

  const displayedPlacedTrees = useMemo(
    () =>
      onlyUnverifiedPlaced
        ? indexedPlacedTrees.filter((t) => !t.hasEnoughSure)
        : indexedPlacedTrees,
    [indexedPlacedTrees, onlyUnverifiedPlaced]
  );

  if (!isOpen) return null;

  const terrainW = Math.max(100, bbox.maxX - bbox.minX);
  const terrainH = Math.max(100, bbox.maxY - bbox.minY);

  // SVG viewport in cm coordinates with generous margin for edge dimension labels
  const svgPadX = Math.max(250, terrainW * 0.14);
  const svgPadY = Math.max(250, terrainH * 0.14);
  const viewBox = `${bbox.minX - svgPadX} ${bbox.minY - svgPadY} ${terrainW + svgPadX * 2} ${terrainH + svgPadY * 2}`;

  const polygonPoints: Array<{ x: number; y: number }> =
    terrainGeometry.shape === 'polygon' &&
    Array.isArray(terrainGeometry.points) &&
    terrainGeometry.points.length >= 3
      ? terrainGeometry.points
      : [
          { x: bbox.minX, y: bbox.minY },
          { x: bbox.maxX, y: bbox.minY },
          { x: bbox.maxX, y: bbox.maxY },
          { x: bbox.minX, y: bbox.maxY },
        ];

  const markerFontPx = Math.max(18, Math.min(terrainW, terrainH) * 0.022);
  const markerRadiusPx = Math.max(24, Math.min(terrainW, terrainH) * 0.026);
  const gridStepCm = terrainW > 5000 || terrainH > 5000 ? 500 : 100;

  const handlePrint = () => {
    printElement(
      'orchard-field-survey-print-area',
      `Relevé terrain — ${terrainName}`,
      {
        orientation,
        scale: 100,
        hideHeader: true,
        extraStyles: `
          @page { size: ${orientation}; margin: 8mm; }
          body { padding: 0; font-size: 11px; }
          table { font-size: 10px; }
          .field-write-line { border-bottom: 1px dashed #78716c; display: inline-block; min-width: 52px; height: 13px; }
        `,
      }
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-stone-100 rounded-2xl shadow-2xl border border-stone-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div className="bg-white px-5 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-emerald-600" />
              <span>Dossier d’impression pour relevé terrain — {terrainName}</span>
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Plan repéré, cotes existantes (fixes & arbres posés) et fiches vierges pour relever vos mesures au stylo.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as 'landscape' | 'portrait')}
              className="px-2.5 py-2 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-700"
            >
              <option value="landscape">Format Paysage (Recommandé)</option>
              <option value="portrait">Format Portrait</option>
            </select>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimer / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg cursor-pointer"
              title="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Section Filter Toggles */}
        <div className="bg-stone-50 px-5 py-2.5 border-b border-stone-200 flex flex-wrap items-center gap-3 text-xs shrink-0">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-medium text-stone-700">
            <input
              type="checkbox"
              checked={includePlan}
              onChange={(e) => setIncludePlan(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500"
            />
            <span>Plan numéroté (E1, A1…)</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-medium text-stone-700">
            <input
              type="checkbox"
              checked={includeStructures}
              onChange={(e) => setIncludeStructures(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500"
            />
            <span>Éléments fixes ({indexedStructures.length})</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-medium text-stone-700">
            <input
              type="checkbox"
              checked={includePlacedTrees}
              onChange={(e) => setIncludePlacedTrees(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500"
            />
            <span>Arbres déjà posés à vérifier ({indexedPlacedTrees.length})</span>
          </label>
          {includePlacedTrees && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] bg-amber-50 border border-amber-200 text-amber-900 px-2 py-0.5 rounded-full">
              <input
                type="checkbox"
                checked={onlyUnverifiedPlaced}
                onChange={(e) => setOnlyUnverifiedPlaced(e.target.checked)}
                className="rounded text-amber-600 focus:ring-amber-500"
              />
              <span>Uniquement ceux sans ≥2 cotes Sûr</span>
            </label>
          )}
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-medium text-stone-700">
            <input
              type="checkbox"
              checked={includeToPlace}
              onChange={(e) => setIncludeToPlace(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500"
            />
            <span>Arbres restants à positionner ({toPlaceItems.length})</span>
          </label>
        </div>

        {/* Printable Document Preview */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div
            id="orchard-field-survey-print-area"
            className="bg-white rounded-xl shadow-sm border border-stone-200 p-6 space-y-6 text-stone-900 max-w-5xl mx-auto"
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-stone-800 pb-3">
              <div>
                <h1 className="text-xl font-bold text-stone-900">
                  Fiche de relevé terrain — {terrainName}
                </h1>
                <p className="text-xs text-stone-600 mt-0.5">
                  Édité le {new Date().toLocaleDateString('fr-FR')} · Dimensions globales :{' '}
                  <strong>{formatMetersLabel(terrainW)}</strong> ×{' '}
                  <strong>{formatMetersLabel(terrainH)}</strong> ·{' '}
                  {indexedStructures.length} élément(s) fixe(s) · {indexedPlacedTrees.length} arbre(s) posé(s) ·{' '}
                  {toPlaceItems.length} à positionner
                </p>
              </div>
              <div className="text-[11px] bg-stone-50 border border-stone-300 rounded-lg px-3 py-1.5 max-w-sm">
                <strong>Mode d’emploi terrain :</strong> Notez vos mesures en <strong>m</strong> ou{' '}
                <strong>cm</strong>. Utilisez les codes <strong>E1, E2…</strong> (éléments fixes) et{' '}
                <strong>A1, A2…</strong> (arbres déjà posés) comme repères.
              </div>
            </div>

            {/* SECTION 1: Numbered SVG Terrain Map */}
            {includePlan && (
              <div className="space-y-3 page-break-inside-avoid">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-emerald-700" />
                    <span>1. Plan de repérage du terrain</span>
                  </h2>
                  <div className="flex items-center gap-3 text-[10px] text-stone-600">
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block w-3 h-3 rounded-xs bg-stone-300 border border-stone-700" />
                      E1… = Élément fixe
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block w-3 h-3 rounded-full bg-emerald-600" />
                      A1… = Arbre calibré (≥2 cotes Sûr)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block w-3 h-3 rounded-full bg-amber-500" />
                      A1… = Arbre posé à vérifier
                    </span>
                  </div>
                </div>

                <div className="border border-stone-300 rounded-lg bg-stone-50/50 p-2">
                  <svg
                    viewBox={viewBox}
                    className="w-full max-h-[420px] block mx-auto"
                    preserveAspectRatio="xMidYMid meet"
                  >
                    <defs>
                      <pattern
                        id="field-sheet-grid"
                        width={gridStepCm}
                        height={gridStepCm}
                        patternUnits="userSpaceOnUse"
                      >
                        <path
                          d={`M ${gridStepCm} 0 L 0 0 0 ${gridStepCm}`}
                          fill="none"
                          stroke="#d6d3d1"
                          strokeWidth={Math.max(2, terrainW * 0.0012)}
                        />
                      </pattern>
                    </defs>

                    {/* Terrain Polygon / Rectangle */}
                    <polygon
                      points={polygonPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="url(#field-sheet-grid)"
                      stroke="#1c1917"
                      strokeWidth={Math.max(4, terrainW * 0.003)}
                    />

                    {/* Edge Dimension Labels on every terrain segment */}
                    {polygonPoints.map((p1, i) => {
                      const p2 = polygonPoints[(i + 1) % polygonPoints.length];
                      const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
                      if (segLen < 20) return null;
                      const mx = (p1.x + p2.x) / 2;
                      const my = (p1.y + p2.y) / 2;
                      const dx = p2.x - p1.x;
                      const dy = p2.y - p1.y;
                      // Outward normal estimate (assuming clockwise polygon, flip if needed via centroid test)
                      let nx = dy / segLen;
                      let ny = -dx / segLen;
                      const cx = bbox.minX + terrainW / 2;
                      const cy = bbox.minY + terrainH / 2;
                      if ((mx + nx * 10 - cx) ** 2 + (my + ny * 10 - cy) ** 2 < (mx - cx) ** 2 + (my - cy) ** 2) {
                        nx = -nx;
                        ny = -ny;
                      }
                      const offset = Math.max(55, Math.min(terrainW, terrainH) * 0.045);
                      return (
                        <text
                          key={`edge-dim-${i}`}
                          x={mx + nx * offset}
                          y={my + ny * offset}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fontSize={markerFontPx * 0.9}
                          fontWeight="700"
                          fill="#0f766e"
                        >
                          {formatMetersLabel(Math.round(segLen))}
                        </text>
                      );
                    })}

                    {/* North Indicator */}
                    <g transform={`translate(${bbox.maxX + svgPadX * 0.45}, ${bbox.minY + svgPadY * 0.35})`}>
                      <circle
                        cx={0}
                        cy={0}
                        r={markerRadiusPx * 1.1}
                        fill="#ffffff"
                        stroke="#78716c"
                        strokeWidth={Math.max(2, terrainW * 0.0015)}
                      />
                      <text
                        x={0}
                        y={2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={markerFontPx * 1.05}
                        fontWeight="800"
                        fill="#dc2626"
                      >
                        N ↑
                      </text>
                    </g>

                    {/* Fixed Structures (E1, E2...) */}
                    {indexedStructures.map((st) => (
                      <g key={`print-st-${st.id}`}>
                        {st.isLandmark ? (
                          <circle
                            cx={st.x}
                            cy={st.y}
                            r={markerRadiusPx * 1.05}
                            fill="#e0f2fe"
                            stroke="#0369a1"
                            strokeWidth={Math.max(3, terrainW * 0.002)}
                          />
                        ) : st.shapePoints ? (
                          <polygon
                            points={st.shapePoints.map((pt: any) => `${st.x + Number(pt.x)},${st.y + Number(pt.y)}`).join(' ')}
                            transform={st.rotation ? `rotate(${st.rotation} ${st.x} ${st.y})` : undefined}
                            fill="#e7e5e4"
                            stroke="#44403c"
                            strokeWidth={Math.max(3, terrainW * 0.002)}
                            strokeLinejoin="round"
                          />
                        ) : (
                          <rect
                            x={st.x - st.width / 2}
                            y={st.y - Math.max(st.height, Math.max(12, terrainW * 0.008)) / 2}
                            width={st.width}
                            height={Math.max(st.height, Math.max(12, terrainW * 0.008))}
                            rx={Math.min(st.height / 2, Math.max(8, terrainW * 0.005))}
                            transform={st.rotation ? `rotate(${st.rotation} ${st.x} ${st.y})` : undefined}
                            fill="#e7e5e4"
                            stroke="#44403c"
                            strokeWidth={Math.max(3, terrainW * 0.002)}
                          />
                        )}
                        <text
                          x={st.x}
                          y={st.y - markerFontPx * 0.25}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fontSize={markerFontPx * 0.95}
                          fontWeight="800"
                          fill="#0c4a6e"
                        >
                          {st.code}
                        </text>
                        <text
                          x={st.x}
                          y={st.y + markerFontPx * 0.85}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fontSize={markerFontPx * 0.68}
                          fontWeight="600"
                          fill="#1c1917"
                        >
                          {st.name.length > 14 ? `${st.name.slice(0, 13)}…` : st.name}
                        </text>
                      </g>
                    ))}

                    {/* Placed Trees (A1, A2...) */}
                    {indexedPlacedTrees.map((tr) => (
                      <g key={`print-tr-${tr.id}`}>
                        <circle
                          cx={tr.x}
                          cy={tr.y}
                          r={Math.max(markerRadiusPx * 1.2, tr.radius)}
                          fill={tr.color}
                          fillOpacity={0.14}
                          stroke={tr.color}
                          strokeWidth={Math.max(2, terrainW * 0.0012)}
                          strokeDasharray={`${Math.max(8, terrainW * 0.005)} ${Math.max(6, terrainW * 0.004)}`}
                        />
                        <circle
                          cx={tr.x}
                          cy={tr.y}
                          r={markerRadiusPx}
                          fill={tr.hasEnoughSure ? '#059669' : '#d97706'}
                          stroke="#ffffff"
                          strokeWidth={Math.max(3, terrainW * 0.002)}
                        />
                        <text
                          x={tr.x}
                          y={tr.y + 1}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fontSize={markerFontPx * 0.92}
                          fontWeight="800"
                          fill="#ffffff"
                        >
                          {tr.code}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              </div>
            )}

            {/* SECTION 2: Fixed Structures Dimensions & Border Cotes */}
            {includeStructures && indexedStructures.length > 0 && (
              <div className="space-y-2 page-break-inside-avoid">
                <h2 className="text-sm font-bold uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                  <Home className="w-4 h-4 text-sky-700" />
                  <span>2. Cotes des éléments fixes déjà présents ({indexedStructures.length})</span>
                </h2>
                <table className="w-full border border-stone-300 text-left border-collapse">
                  <thead className="bg-sky-50 text-sky-950 text-[10px] uppercase">
                    <tr>
                      <th className="border border-stone-300 px-2 py-1.5 w-12">Code</th>
                      <th className="border border-stone-300 px-2 py-1.5">Élément</th>
                      <th className="border border-stone-300 px-2 py-1.5 w-28">Dimensions</th>
                      <th className="border border-stone-300 px-2 py-1.5 w-20">Bord G</th>
                      <th className="border border-stone-300 px-2 py-1.5 w-20">Bord D</th>
                      <th className="border border-stone-300 px-2 py-1.5 w-20">Bord H</th>
                      <th className="border border-stone-300 px-2 py-1.5 w-20">Bord B</th>
                      <th className="border border-stone-300 px-2 py-1.5">Correction / Note terrain</th>
                    </tr>
                  </thead>
                  <tbody>
                    {indexedStructures.map((st) => (
                      <tr key={`st-row-${st.id}`} className="text-[11px]">
                        <td className="border border-stone-300 px-2 py-1.5 font-bold text-sky-900">
                          {st.code}
                        </td>
                        <td className="border border-stone-300 px-2 py-1.5 font-medium">
                          {st.name}{' '}
                          <span className="text-[10px] text-stone-500">({st.typeLabel})</span>
                        </td>
                        <td className="border border-stone-300 px-2 py-1.5 font-mono text-[10px]">
                          {st.isLandmark
                            ? 'Point repère'
                            : `${formatMetersLabel(st.width)} × ${formatMetersLabel(st.height)}${st.rotation ? ` · ${st.rotation}°` : ''}`}
                        </td>
                        <td className="border border-stone-300 px-2 py-1.5 font-mono">
                          {formatMetersLabel(st.borders.left)}
                        </td>
                        <td className="border border-stone-300 px-2 py-1.5 font-mono">
                          {formatMetersLabel(st.borders.right)}
                        </td>
                        <td className="border border-stone-300 px-2 py-1.5 font-mono">
                          {formatMetersLabel(st.borders.top)}
                        </td>
                        <td className="border border-stone-300 px-2 py-1.5 font-mono">
                          {formatMetersLabel(st.borders.bottom)}
                        </td>
                        <td className="border border-stone-300 px-2 py-1.5 text-stone-400">
                          &nbsp;
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* SECTION 3: Already Placed Trees (Verify / Recalibrate on site) */}
            {includePlacedTrees && displayedPlacedTrees.length > 0 && (
              <div className="space-y-2 page-break-after-always">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                    <Trees className="w-4 h-4 text-amber-700" />
                    <span>
                      3. Arbres déjà posés — Vérification & relevé terrain ({displayedPlacedTrees.length})
                    </span>
                  </h2>
                  <span className="text-[10px] text-stone-500">
                    Valeurs affichées = plan actuel · Écrivez vos mesures corrigées dans les cases libres.
                  </span>
                </div>
                <table className="w-full border border-stone-300 text-left border-collapse">
                  <thead className="bg-amber-50 text-amber-950 text-[10px] uppercase">
                    <tr>
                      <th className="border border-stone-300 px-2 py-1.5 w-14">Réf</th>
                      <th className="border border-stone-300 px-2 py-1.5 w-44">Arbre (Espèce / Variété)</th>
                      <th className="border border-stone-300 px-2 py-1.5">Bords (Plan → Terrain)</th>
                      <th className="border border-stone-300 px-2 py-1.5">Éléments fixes proches (Plan → Terrain)</th>
                      <th className="border border-stone-300 px-2 py-1.5">Arbres voisins (Plan → Terrain)</th>
                      <th className="border border-stone-300 px-2 py-1.5 w-28">Remarques</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedPlacedTrees.map((tr) => {
                      const isBorderSure = (side: string) =>
                        tr.sureCotes.some((sc) => sc.kind === 'border' && sc.key === side);
                      return (
                        <tr key={`tr-row-${tr.id}`} className="text-[10px] align-top page-break-inside-avoid">
                          <td className="border border-stone-300 px-2 py-2">
                            <div className="font-bold text-stone-900 text-xs">{tr.code}</div>
                            <div
                              className={`text-[9px] font-semibold mt-0.5 ${
                                tr.hasEnoughSure ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {tr.hasEnoughSure ? '✓ Sûr' : 'À vérifier'}
                            </div>
                          </td>
                          <td className="border border-stone-300 px-2 py-2">
                            <div className="font-semibold text-stone-900">{tr.species}</div>
                            {tr.variety && <div className="text-stone-600">{tr.variety}</div>}
                          </td>
                          <td className="border border-stone-300 px-2 py-2 font-mono space-y-1">
                            {([
                              { k: 'left', lbl: 'G', val: tr.survey.borders.left },
                              { k: 'right', lbl: 'D', val: tr.survey.borders.right },
                              { k: 'top', lbl: 'H', val: tr.survey.borders.top },
                              { k: 'bottom', lbl: 'B', val: tr.survey.borders.bottom },
                            ] as const).map((b) => (
                              <div key={b.k} className="flex items-center justify-between gap-1">
                                <span className={isBorderSure(b.k) ? 'font-bold text-emerald-800' : ''}>
                                  {isBorderSure(b.k) ? '✓' : ''}
                                  {b.lbl}: {formatMetersLabel(b.val)}
                                </span>
                                <span className="field-write-line text-stone-400">_________</span>
                              </div>
                            ))}
                          </td>
                          <td className="border border-stone-300 px-2 py-2 font-mono space-y-1">
                            {tr.nearestStructs.length > 0 ? (
                              tr.nearestStructs.map((st) => (
                                <div key={st.id} className="flex items-center justify-between gap-1">
                                  <span className={st.isSure ? 'font-bold text-emerald-800' : ''}>
                                    {st.isSure ? '✓' : ''}
                                    {st.code} ({st.name.slice(0, 10)}):{' '}
                                    {formatMetersLabel(st.isLandmark ? st.centerDistCm : st.edgeDistCm)}
                                  </span>
                                  <span className="field-write-line text-stone-400">________</span>
                                </div>
                              ))
                            ) : (
                              <div className="text-stone-400">E__ : ________</div>
                            )}
                          </td>
                          <td className="border border-stone-300 px-2 py-2 font-mono space-y-1">
                            {tr.nearestTrees.length > 0 ? (
                              tr.nearestTrees.map((nt) => (
                                <div key={nt.id} className="flex items-center justify-between gap-1">
                                  <span className={nt.isSure ? 'font-bold text-emerald-800' : ''}>
                                    {nt.isSure ? '✓' : ''}
                                    {nt.code}: {formatMetersLabel(nt.centerDistCm)}
                                  </span>
                                  <span className="field-write-line text-stone-400">________</span>
                                </div>
                              ))
                            ) : (
                              <div className="text-stone-400">A__ : ________</div>
                            )}
                          </td>
                          <td className="border border-stone-300 px-2 py-2">&nbsp;</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* SECTION 4: Remaining Trees To Position (Blank Field Survey Forms) */}
            {includeToPlace && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-emerald-700" />
                    <span>
                      {includePlacedTrees ? '4.' : '3.'} Arbres restants à positionner — Fiches de relevé ({toPlaceItems.length})
                    </span>
                  </h2>
                  <span className="text-[10px] text-stone-600">
                    Relevez au moins 2 cotes sûres par arbre (idéalement 3–4 pour trianguler avec précision).
                  </span>
                </div>

                {/* Quick Reference Strip so codes E1.. and A1.. are readable on every page */}
                {(indexedStructures.length > 0 || indexedPlacedTrees.length > 0) && (
                  <div className="bg-stone-50 border border-stone-300 rounded-lg p-2 text-[9px] text-stone-700 space-y-1">
                    {indexedStructures.length > 0 && (
                      <div>
                        <strong>Repères fixes :</strong>{' '}
                        {indexedStructures.map((s) => `${s.code} = ${s.name}`).join(' · ')}
                      </div>
                    )}
                    {indexedPlacedTrees.length > 0 && (
                      <div>
                        <strong>Arbres déjà placés :</strong>{' '}
                        {indexedPlacedTrees
                          .map((t) => `${t.code} = ${t.species}${t.variety ? ` (${t.variety})` : ''}`)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {toPlaceItems.length === 0 ? (
                  <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Tous les arbres du catalogue sont déjà positionnés sur vos plans !</span>
                  </div>
                ) : (
                  <table className="w-full border border-stone-300 text-left border-collapse">
                    <thead className="bg-emerald-50 text-emerald-950 text-[10px] uppercase">
                      <tr>
                        <th className="border border-stone-300 px-2 py-1.5 w-12">N°</th>
                        <th className="border border-stone-300 px-2 py-1.5 w-48">Arbre à positionner</th>
                        <th className="border border-stone-300 px-2 py-1.5 w-44">Cotes aux 4 bords (G / D / H / B)</th>
                        <th className="border border-stone-300 px-2 py-1.5 w-48">Distances aux éléments fixes (E…)</th>
                        <th className="border border-stone-300 px-2 py-1.5 w-48">Distances aux arbres voisins (A…)</th>
                        <th className="border border-stone-300 px-2 py-1.5">Alignements / Repères / Notes terrain</th>
                      </tr>
                    </thead>
                    <tbody>
                      {toPlaceItems.map((item) => (
                        <tr key={item.key} className="text-[10px] align-top page-break-inside-avoid">
                          <td className="border border-stone-300 px-2 py-2.5 font-bold text-emerald-900">
                            {item.code}
                          </td>
                          <td className="border border-stone-300 px-2 py-2.5">
                            <div className="font-semibold text-stone-900 text-[11px]">
                              {item.species}
                              {item.instanceLabel ? ` (${item.instanceLabel})` : ''}
                            </div>
                            {item.variety && <div className="text-stone-700">{item.variety}</div>}
                            <div className="text-[9px] text-stone-500 mt-0.5">
                              {item.rootstock ? `PG: ${item.rootstock} · ` : ''}Ø {item.spacingCm} cm
                            </div>
                          </td>
                          <td className="border border-stone-300 px-2 py-2.5 font-mono space-y-1.5 text-stone-700">
                            <div>G : _______________</div>
                            <div>D : _______________</div>
                            <div>H : _______________</div>
                            <div>B : _______________</div>
                          </td>
                          <td className="border border-stone-300 px-2 py-2.5 font-mono space-y-1.5 text-stone-700">
                            {indexedStructures.length > 0 && indexedStructures.length <= 3 ? (
                              <>
                                {indexedStructures.map((s) => (
                                  <div key={s.id}>
                                    {s.code} ({s.name.slice(0, 9)}) : _________
                                  </div>
                                ))}
                                {indexedStructures.length < 3 && <div>E___ : ____________</div>}
                              </>
                            ) : (
                              <>
                                <div>E___ : ____________</div>
                                <div>E___ : ____________</div>
                                <div>E___ : ____________</div>
                              </>
                            )}
                          </td>
                          <td className="border border-stone-300 px-2 py-2.5 font-mono space-y-1.5 text-stone-700">
                            <div>A___ : ____________</div>
                            <div>A___ : ____________</div>
                            <div>A___ : ____________</div>
                          </td>
                          <td className="border border-stone-300 px-2 py-2.5 text-stone-400">
                            <div className="h-14" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface OrchardPollinationPrintSheetProps {
  isOpen: boolean;
  onClose: () => void;
  terrainName: string;
  placedTrees: any[];
  config: any[];
  encyclopedia: any[];
  initialSelectedTreeId?: string | null;
  initialSelectedSpecies?: string | null;
}

export const OrchardPollinationPrintSheet: React.FC<OrchardPollinationPrintSheetProps> = ({
  isOpen,
  onClose,
  terrainName,
  placedTrees,
  config,
  encyclopedia,
  initialSelectedTreeId,
  initialSelectedSpecies,
}) => {
  const [scopeMode, setScopeMode] = useState<'all' | 'species' | 'selection'>('all');
  const [selectedSpeciesKeys, setSelectedSpeciesKeys] = useState<string[]>([]);
  const [selectedVarietyKeys, setSelectedVarietyKeys] = useState<string[]>([]);
  const [hideTooFar, setHideTooFar] = useState(false);
  const [includeIncompatibles, setIncludeIncompatibles] = useState(false);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');

  const getSpeciesKey = (t: any) => (t?.species || 'Arbre').trim().toLowerCase();
  const getVarietyKey = (t: any) =>
    `${(t?.species || 'Arbre').trim().toLowerCase()}||${(t?.variety || '').trim().toLowerCase()}`;

  useEffect(() => {
    if (!isOpen) return;
    if (initialSelectedSpecies && initialSelectedSpecies.trim()) {
      setScopeMode('species');
      setSelectedSpeciesKeys([initialSelectedSpecies.trim().toLowerCase()]);
      return;
    }
    if (initialSelectedTreeId) {
      const target = (placedTrees || []).find((t) => t.id === initialSelectedTreeId);
      if (target) {
        setScopeMode('selection');
        setSelectedVarietyKeys([getVarietyKey(target)]);
        return;
      }
    }
    setScopeMode('all');
  }, [isOpen, initialSelectedTreeId, initialSelectedSpecies, placedTrees]);

  const treeAnalyses = useMemo(() => {
    const valid = [...(placedTrees || [])]
      .filter((t) => t && t.positionX !== undefined && t.positionY !== undefined)
      .sort((a, b) => {
        const sp = (a.species || '').localeCompare(b.species || '', 'fr');
        if (sp !== 0) return sp;
        const vr = (a.variety || '').localeCompare(b.variety || '', 'fr');
        if (vr !== 0) return vr;
        const dy = (Number(a.positionY) || 0) - (Number(b.positionY) || 0);
        if (Math.abs(dy) > 50) return dy;
        return (Number(a.positionX) || 0) - (Number(b.positionX) || 0);
      });

    const keyCounts = new Map<string, number>();
    valid.forEach((t) => {
      const k = getVarietyKey(t);
      keyCounts.set(k, (keyCounts.get(k) || 0) + 1);
    });
    const keySeen = new Map<string, number>();

    return valid.map((tree): {
      tree: any;
      varietyKey: string;
      instanceIndex: number;
      hasDuplicates: boolean;
      analysis: OrchardTreePollinationAnalysis;
    } => {
      const varietyKey = getVarietyKey(tree);
      const nextIdx = (keySeen.get(varietyKey) || 0) + 1;
      keySeen.set(varietyKey, nextIdx);
      const hasDuplicates = (keyCounts.get(varietyKey) || 1) > 1;
      return {
        tree,
        varietyKey,
        instanceIndex: nextIdx,
        hasDuplicates,
        analysis: analyzeOrchardPollinationForTree(tree, valid, config, encyclopedia),
      };
    });
  }, [placedTrees, config, encyclopedia]);

  const speciesOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    treeAnalyses.forEach(({ tree }) => {
      const key = getSpeciesKey(tree);
      const label = (tree.species || 'Arbre').trim() || 'Arbre';
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { key, label, count: 1 });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [treeAnalyses]);

  const varietyOptions = useMemo(() => {
    const map = new Map<
      string,
      { key: string; species: string; variety: string; label: string; count: number }
    >();
    treeAnalyses.forEach(({ tree, varietyKey }) => {
      const existing = map.get(varietyKey);
      if (existing) {
        existing.count += 1;
      } else {
        const species = tree.species || 'Arbre';
        const variety = tree.variety || '';
        map.set(varietyKey, {
          key: varietyKey,
          species,
          variety,
          label: variety ? `${variety} (${species})` : `${species} (sans variété)`,
          count: 1,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [treeAnalyses]);

  const displayedAnalyses = useMemo(() => {
    if (scopeMode === 'all') return treeAnalyses;
    if (scopeMode === 'species') {
      const speciesSet = new Set(selectedSpeciesKeys);
      return treeAnalyses.filter((item) => speciesSet.has(getSpeciesKey(item.tree)));
    }
    const selectedSet = new Set(selectedVarietyKeys);
    return treeAnalyses.filter((item) => selectedSet.has(item.varietyKey));
  }, [treeAnalyses, scopeMode, selectedSpeciesKeys, selectedVarietyKeys]);

  const stats = useMemo(() => {
    let missingCount = 0;
    displayedAnalyses.forEach(({ analysis }) => {
      if (
        analysis.targetProfile.needsCrossPollinator &&
        analysis.pollinatedBy.filter((p) => p.distanceQuality !== 'too_far').length === 0
      ) {
        missingCount += 1;
      }
    });
    return {
      total: displayedAnalyses.length,
      missingCount,
    };
  }, [displayedAnalyses]);

  if (!isOpen) return null;

  const toggleSpeciesKey = (key: string) => {
    setSelectedSpeciesKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleVarietyKey = (key: string) => {
    setSelectedVarietyKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handlePrint = () => {
    printElement(
      'orchard-pollination-print-area',
      `Pollinisation — ${terrainName}`,
      {
        orientation,
        scale: 100,
        hideHeader: true,
        extraStyles: `
          @page { size: ${orientation}; margin: 9mm; }
          body { padding: 0; font-size: 11px; }
          table { font-size: 10px; }
        `,
      }
    );
  };

  const formatPartnerDisplay = (otherTree: any, targetSpecies: string) => {
    const varName = otherTree?.variety || '';
    const spName = otherTree?.species || 'Arbre';
    if (varName) {
      return spName !== targetSpecies ? `${varName} (${spName})` : varName;
    }
    return spName;
  };

  const qualityBadgeStyle = (q: string) =>
    q === 'optimal'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : q === 'good'
        ? 'bg-teal-100 text-teal-800 border-teal-200'
        : q === 'weak'
          ? 'bg-amber-100 text-amber-800 border-amber-200'
          : 'bg-slate-100 text-slate-600 border-slate-200';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-stone-100 rounded-2xl shadow-2xl border border-stone-200 w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div className="bg-white px-5 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
              <Flower2 className="w-5 h-5 text-pink-600" />
              <span>Impression Pollinisation — {terrainName}</span>
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Liste détaillée « qui pollinise qui » avec variétés et distances exactes pour tout le verger ou une sélection.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={orientation}
              onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
              className="px-2.5 py-2 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-700"
            >
              <option value="portrait">Format Portrait</option>
              <option value="landscape">Format Paysage</option>
            </select>
            <button
              type="button"
              onClick={handlePrint}
              disabled={displayedAnalyses.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-pink-600 hover:bg-pink-700 disabled:bg-stone-300 text-white text-xs font-semibold shadow-sm cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimer / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg cursor-pointer"
              title="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter & Variety Selector Bar */}
        <div className="bg-stone-50 px-5 py-3 border-b border-stone-200 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap bg-white p-0.5 rounded-xl border border-stone-200">
              <button
                type="button"
                onClick={() => setScopeMode('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  scopeMode === 'all'
                    ? 'bg-pink-600 text-white'
                    : 'text-stone-600 hover:bg-pink-50'
                }`}
              >
                Tout le verger ({treeAnalyses.length})
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('species')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  scopeMode === 'species'
                    ? 'bg-pink-600 text-white'
                    : 'text-stone-600 hover:bg-pink-50'
                }`}
              >
                Par espèce ({selectedSpeciesKeys.length})
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('selection')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  scopeMode === 'selection'
                    ? 'bg-pink-600 text-white'
                    : 'text-stone-600 hover:bg-pink-50'
                }`}
              >
                Par sélection de variété ({selectedVarietyKeys.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-stone-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hideTooFar}
                  onChange={(e) => setHideTooFar(e.target.checked)}
                  className="rounded text-pink-600 focus:ring-pink-500"
                />
                <span>Masquer « Trop éloigné » (&gt;50m)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeIncompatibles}
                  onChange={(e) => setIncludeIncompatibles(e.target.checked)}
                  className="rounded text-pink-600 focus:ring-pink-500"
                />
                <span>Inclure même famille non compatibles</span>
              </label>
            </div>
          </div>

          {scopeMode === 'species' && (
            <div className="bg-white rounded-xl border border-stone-200 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-stone-700">
                  Choisissez les espèces à inclure (ex. tous les Pruniers) :
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedSpeciesKeys(speciesOptions.map((s) => s.key))}
                    className="text-pink-700 hover:underline font-medium cursor-pointer"
                  >
                    Tout cocher
                  </button>
                  <span className="text-stone-300">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedSpeciesKeys([])}
                    className="text-stone-500 hover:underline font-medium cursor-pointer"
                  >
                    Tout décocher
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {speciesOptions.map((opt) => {
                  const checked = selectedSpeciesKeys.includes(opt.key);
                  return (
                    <label
                      key={opt.key}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                        checked
                          ? 'bg-pink-50 border-pink-300 text-pink-900 font-semibold'
                          : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSpeciesKey(opt.key)}
                        className="rounded text-pink-600 focus:ring-pink-500"
                      />
                      <span>{opt.label}</span>
                      <span className="text-[10px] px-1 rounded bg-white/80 border border-stone-200 text-stone-600">
                        ×{opt.count}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {scopeMode === 'selection' && (
            <div className="bg-white rounded-xl border border-stone-200 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-stone-700">
                  Choisissez les variétés à inclure dans l’impression :
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedVarietyKeys(varietyOptions.map((v) => v.key))}
                    className="text-pink-700 hover:underline font-medium cursor-pointer"
                  >
                    Tout cocher
                  </button>
                  <span className="text-stone-300">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedVarietyKeys([])}
                    className="text-stone-500 hover:underline font-medium cursor-pointer"
                  >
                    Tout décocher
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {varietyOptions.map((opt) => {
                  const checked = selectedVarietyKeys.includes(opt.key);
                  return (
                    <label
                      key={opt.key}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                        checked
                          ? 'bg-pink-50 border-pink-300 text-pink-900 font-semibold'
                          : 'bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleVarietyKey(opt.key)}
                        className="rounded text-pink-600 focus:ring-pink-500"
                      />
                      <span>{opt.label}</span>
                      {opt.count > 1 && (
                        <span className="text-[10px] px-1 rounded bg-white/80 border border-stone-200 text-stone-600">
                          ×{opt.count}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Printable Document Preview */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div
            id="orchard-pollination-print-area"
            className="bg-white rounded-xl shadow-sm border border-stone-200 p-6 space-y-5 text-stone-900 max-w-5xl mx-auto"
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-stone-800 pb-3">
              <div>
                <h1 className="text-xl font-bold text-stone-900">
                  Plan de pollinisation — {terrainName}
                </h1>
                <p className="text-xs text-stone-600 mt-0.5">
                  Édité le {new Date().toLocaleDateString('fr-FR')} ·{' '}
                  {scopeMode === 'all'
                    ? 'Tout le verger'
                    : scopeMode === 'species'
                      ? `Espèce(s) : ${speciesOptions
                          .filter((o) => selectedSpeciesKeys.includes(o.key))
                          .map((o) => o.label)
                          .join(', ') || 'aucune'}`
                      : 'Sélection de variétés'}{' '}
                  · <strong>{stats.total}</strong> arbre{stats.total > 1 ? 's' : ''} analysé
                  {stats.total > 1 ? 's' : ''}
                  {stats.missingCount > 0 && (
                    <span className="text-amber-700 font-semibold">
                      {' '}
                      · {stats.missingCount} sans pollinisateur à bonne distance
                    </span>
                  )}
                </p>
              </div>
              <div className="text-[10px] bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-1.5 text-stone-600 space-y-0.5">
                <div>
                  <strong>Distances :</strong> Optimale ≤15m · Bonne 15–30m · Limite 30–50m · Trop éloigné &gt;50m
                </div>
                <div>
                  <strong>Sens :</strong> ↔ Pollinisation mutuelle · → Sens unique
                </div>
              </div>
            </div>

            {displayedAnalyses.length === 0 ? (
              <div className="py-12 text-center text-sm text-stone-500 italic">
                {treeAnalyses.length === 0
                  ? 'Aucun arbre positionné sur ce terrain.'
                  : scopeMode === 'species'
                    ? 'Sélectionnez au moins une espèce ci-dessus pour afficher sa fiche de pollinisation.'
                    : 'Sélectionnez au moins une variété ci-dessus pour afficher sa fiche de pollinisation.'}
              </div>
            ) : (
              <div className="space-y-4">
                {displayedAnalyses.map(({ tree, instanceIndex, hasDuplicates, analysis }) => {
                  const { targetProfile, pollinatedBy, pollinates, sameFamilyIncompatibles } = analysis;
                  const visiblePby = hideTooFar
                    ? pollinatedBy.filter((l) => l.distanceQuality !== 'too_far')
                    : pollinatedBy;
                  const visiblePout = hideTooFar
                    ? pollinates.filter((l) => l.distanceQuality !== 'too_far')
                    : pollinates;
                  const isMissing =
                    targetProfile.needsCrossPollinator &&
                    pollinatedBy.filter((l) => l.distanceQuality !== 'too_far').length === 0;

                  return (
                    <div
                      key={tree.id}
                      className="border border-stone-300 rounded-xl p-3.5 space-y-2.5 break-inside-avoid"
                    >
                      {/* Tree Card Header */}
                      <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-stone-200">
                        <div>
                          <div className="text-sm font-bold text-stone-900">
                            {tree.variety ? (
                              <>
                                {tree.variety}{' '}
                                <span className="font-normal text-stone-600">({tree.species})</span>
                              </>
                            ) : (
                              tree.species || 'Arbre'
                            )}
                            {hasDuplicates && (
                              <span className="ml-1.5 text-xs font-mono text-stone-500">
                                #{instanceIndex}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-600 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>
                              Floraison : <strong>{targetProfile.bloomLabel}</strong>
                            </span>
                            <span>
                              Groupe : <strong>{targetProfile.botanicalGroupLabel}</strong>
                            </span>
                            <span className="font-mono text-stone-500">
                              Pos : ({Math.round(tree.positionX)} ; {Math.round(tree.positionY)}) cm
                            </span>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                            targetProfile.fertility === 'triploid_sterile_pollen'
                              ? 'bg-amber-50 text-amber-900 border-amber-200'
                              : targetProfile.fertility === 'self_sterile' ||
                                  targetProfile.fertility === 'female_needs_male'
                                ? 'bg-purple-50 text-purple-900 border-purple-200'
                                : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                          }`}
                        >
                          {targetProfile.fertilityLabel}
                        </span>
                      </div>

                      {isMissing && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                          <strong>Attention :</strong> Aucun pollinisateur compatible à bonne distance sur ce terrain.
                          {targetProfile.goodPollinatorSuggestions.length > 0 && (
                            <span className="ml-1">
                              Conseillés : {targetProfile.goodPollinatorSuggestions.join(', ')}.
                            </span>
                          )}
                        </div>
                      )}

                      {/* Two-column Who pollinates / Whom it pollinates */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Who pollinates this tree */}
                        <div className="border border-purple-200/80 rounded-lg p-2.5 bg-purple-50/20">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-purple-900 mb-1.5">
                            Qui le pollinise ({visiblePby.length})
                          </div>
                          {visiblePby.length === 0 ? (
                            <p className="text-[11px] text-stone-500 italic">
                              {targetProfile.fertility === 'self_fertile'
                                ? 'Autofertile (aucun compagnon indispensable).'
                                : targetProfile.fertility === 'male_pollinator'
                                  ? 'Pied mâle pollinisateur.'
                                  : 'Aucun partenaire compatible retenu.'}
                            </p>
                          ) : (
                            <table className="w-full text-[11px] border-collapse">
                              <thead>
                                <tr className="text-left text-[10px] text-stone-500 border-b border-stone-200">
                                  <th className="py-1 pr-2 font-semibold">Variété</th>
                                  <th className="py-1 pr-2 font-semibold">Distance</th>
                                  <th className="py-1 font-semibold text-right">Qualité</th>
                                </tr>
                              </thead>
                              <tbody>
                                {visiblePby.map((lnk) => (
                                  <tr key={`pr-pby-${tree.id}-${lnk.otherTreeId}`} className="border-b border-stone-100 last:border-b-0">
                                    <td className="py-1 pr-2 font-medium text-stone-800">
                                      <span className="text-purple-700 font-bold mr-1">
                                        {lnk.direction === 'mutual' ? '↔' : '→'}
                                      </span>
                                      {formatPartnerDisplay(lnk.otherTree, tree.species)}
                                    </td>
                                    <td className="py-1 pr-2 font-mono text-stone-700 whitespace-nowrap">
                                      {formatMetersLabel(lnk.distanceCm)}
                                    </td>
                                    <td className="py-1 text-right whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${qualityBadgeStyle(lnk.distanceQuality)}`}>
                                        {lnk.distanceQualityLabel}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>

                        {/* Whom this tree pollinates */}
                        <div className="border border-sky-200/80 rounded-lg p-2.5 bg-sky-50/20">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-900 mb-1.5">
                            Qui il pollinise ({visiblePout.length})
                          </div>
                          {!targetProfile.canGivePollen ? (
                            <p className="text-[11px] text-amber-800 italic">
                              {targetProfile.fertility === 'triploid_sterile_pollen'
                                ? 'Pollen stérile (triploïde) : ne pollinise pas les autres variétés.'
                                : 'Pied femelle : ne fournit pas de pollen.'}
                            </p>
                          ) : visiblePout.length === 0 ? (
                            <p className="text-[11px] text-stone-500 italic">
                              Aucun autre arbre compatible retenu.
                            </p>
                          ) : (
                            <table className="w-full text-[11px] border-collapse">
                              <thead>
                                <tr className="text-left text-[10px] text-stone-500 border-b border-stone-200">
                                  <th className="py-1 pr-2 font-semibold">Variété</th>
                                  <th className="py-1 pr-2 font-semibold">Distance</th>
                                  <th className="py-1 font-semibold text-right">Qualité</th>
                                </tr>
                              </thead>
                              <tbody>
                                {visiblePout.map((lnk) => (
                                  <tr key={`pr-pout-${tree.id}-${lnk.otherTreeId}`} className="border-b border-stone-100 last:border-b-0">
                                    <td className="py-1 pr-2 font-medium text-stone-800">
                                      <span className="text-sky-700 font-bold mr-1">
                                        {lnk.direction === 'mutual' ? '↔' : '→'}
                                      </span>
                                      {formatPartnerDisplay(lnk.otherTree, tree.species)}
                                    </td>
                                    <td className="py-1 pr-2 font-mono text-stone-700 whitespace-nowrap">
                                      {formatMetersLabel(lnk.distanceCm)}
                                    </td>
                                    <td className="py-1 text-right whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${qualityBadgeStyle(lnk.distanceQuality)}`}>
                                        {lnk.distanceQualityLabel}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </div>
                      </div>

                      {includeIncompatibles && sameFamilyIncompatibles.length > 0 && (
                        <div className="pt-1.5 border-t border-stone-200 text-[10px] text-stone-600">
                          <span className="font-bold uppercase tracking-wider text-stone-500 mr-1.5">
                            Non compatibles ({sameFamilyIncompatibles.length}) :
                          </span>
                          {sameFamilyIncompatibles
                            .map(
                              (lnk) =>
                                `${formatPartnerDisplay(lnk.otherTree, tree.species)} (${formatMetersLabel(lnk.distanceCm)} — ${lnk.reason})`
                            )
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
