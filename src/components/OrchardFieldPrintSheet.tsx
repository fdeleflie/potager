import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Compass,
  Home,
  MapPin,
  Printer,
  Ruler,
  Trees,
  X,
} from 'lucide-react';
import { SureCoteRecord } from '../db';
import { printElement } from '../utils/print';
import {
  TerrainGeometry,
  computeTreeFullSurvey,
  formatMetersLabel,
  getRotatedHalfExtents,
  getTerrainBoundingBox,
  getTerrainBoundsAt,
  getTreeRadiusCm,
} from '../utils/orchardGeometry';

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
      const radius = getTreeRadiusCm(t, encyclopedia);
      const survey = computeTreeFullSurvey(
        x,
        y,
        radius,
        terrainGeometry,
        sorted,
        structures,
        encyclopedia,
        t.id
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
  }, [placedTrees, encyclopedia, terrainGeometry, structures, structureCodeById]);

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
