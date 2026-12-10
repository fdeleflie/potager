import React from 'react';
import { X, Trash2, Ruler, Compass, RotateCw } from 'lucide-react';
import { getRotatedHalfExtents } from '../utils/orchardGeometry';

interface Structure {
  id: string;
  name: string;
  type: string;
  color?: string;
  width?: number;
  height?: number;
  rotation?: number;
  isBackground?: boolean;
  positions?: Array<{ x: number; y: number }>;
  shapePoints?: Array<{ x: number; y: number }>;
}

interface StructureEditorProps {
  structure: Structure;
  onUpdate: (data: Partial<Structure>) => void;
  onClose: () => void;
  onRemove: (e: React.MouseEvent) => void;
  terrainBounds?: { minX: number; maxX: number; minY: number; maxY: number };
  onOpenSurvey?: () => void;
  onRedrawDiagonal?: () => void;
  onRedrawPolygon?: () => void;
}

export const StructureEditor = ({
  structure,
  onUpdate,
  onClose,
  onRemove,
  terrainBounds,
  onOpenSurvey,
  onRedrawDiagonal,
  onRedrawPolygon,
}: StructureEditorProps) => {
  const [name, setName] = React.useState(structure.name);
  const [width, setWidth] = React.useState(structure.width || 50);
  const [height, setHeight] = React.useState(structure.height || 50);
  const [rotation, setRotation] = React.useState(Number(structure.rotation) || 0);

  React.useEffect(() => {
    setName(structure.name);
    setWidth(structure.width || 50);
    setHeight(structure.height || 50);
    setRotation(Number(structure.rotation) || 0);
  }, [structure.id, structure.width, structure.height, structure.rotation]);

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setName(e.target.value);
    onUpdate({ name: e.target.value });
  };

  const hasPolygon = Array.isArray(structure.shapePoints) && structure.shapePoints.length >= 3;

  const handleWidthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value) || 0;
    const prevW = width || 1;
    setWidth(val);
    if (hasPolygon && val > 0 && structure.shapePoints) {
      const sx = val / prevW;
      onUpdate({
        width: val,
        shapePoints: structure.shapePoints.map((pt) => ({
          x: Math.round(pt.x * sx),
          y: pt.y,
        })),
      });
    } else {
      onUpdate({ width: val });
    }
  };

  const handleHeightChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value) || 0;
    const prevH = height || 1;
    setHeight(val);
    if (hasPolygon && val > 0 && structure.shapePoints) {
      const sy = val / prevH;
      onUpdate({
        height: val,
        shapePoints: structure.shapePoints.map((pt) => ({
          x: pt.x,
          y: Math.round(pt.y * sy),
        })),
      });
    } else {
      onUpdate({ height: val });
    }
  };

  const handleRotationChange = (deg: number) => {
    const normalized = Math.max(-180, Math.min(180, Math.round(deg * 10) / 10));
    setRotation(normalized);
    onUpdate({ rotation: normalized });
  };

  const pos = structure.positions?.[0];
  const isLandmark = structure.type === 'landmark';
  const isLinear = structure.type === 'fence' || structure.type === 'path' || structure.type === 'hedge';
  const { halfW, halfH } = isLandmark
    ? { halfW: 0, halfH: 0 }
    : getRotatedHalfExtents(width || 0, height || 0, rotation);

  return (
    <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1">
      <div className="flex justify-between items-center mb-2">
        <h4 className="font-medium text-stone-900">Modifier l'élément</h4>
        <button 
          onClick={onClose}
          className="text-stone-400 hover:text-stone-600"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Nom</label>
        <input
          type="text"
          value={name}
          onChange={handleNameChange}
          className="w-full px-3 py-2 rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Type</label>
        <select
          value={structure.type}
          onChange={(e) => onUpdate({ type: e.target.value })}
          className="w-full px-3 py-2 rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white"
        >
          <option value="building">Bâtiment / Abri</option>
          <option value="fence">Clôture / Mur</option>
          <option value="hedge">Haie végétale</option>
          <option value="path">Allée / Terrasse</option>
          <option value="water">Point d'eau</option>
          <option value="landmark">Repère visuel</option>
          <option value="other">Autre</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">
            {isLinear ? 'Longueur (cm)' : 'Largeur (cm)'}
          </label>
          <input
            type="number"
            min="1"
            value={width}
            onChange={handleWidthChange}
            className="w-full px-3 py-2 rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">
            {isLinear ? 'Épaisseur (cm)' : 'Hauteur (cm)'}
          </label>
          <input
            type="number"
            min="1"
            value={height}
            onChange={handleHeightChange}
            className="w-full px-3 py-2 rounded-lg border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
          />
        </div>
      </div>

      {!isLandmark && (
        <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200/80 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-stone-800 flex items-center gap-1.5">
              <RotateCw className="w-3.5 h-3.5 text-amber-700" />
              Orientation / Diagonale (°)
            </span>
            <div className="flex items-center gap-1">
              {[-45, 0, 45, 90].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleRotationChange(preset)}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                    Math.abs(rotation - preset) < 0.2
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {preset > 0 ? `+${preset}°` : `${preset}°`}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <input
              type="range"
              min="-180"
              max="180"
              step="0.5"
              value={rotation}
              onChange={(e) => handleRotationChange(parseFloat(e.target.value) || 0)}
              className="flex-1 accent-amber-600"
            />
            <div className="flex items-center gap-1 shrink-0">
              <input
                type="number"
                min="-180"
                max="180"
                step="0.5"
                value={rotation}
                onChange={(e) => handleRotationChange(parseFloat(e.target.value) || 0)}
                className="w-16 px-2 py-1 rounded-lg border border-stone-200 bg-white text-xs font-mono text-right"
              />
              <span className="text-xs text-stone-500">°</span>
            </div>
          </div>

          {hasPolygon && (
            <div className="text-[11px] text-amber-900 bg-white/80 border border-amber-200 rounded-lg px-2.5 py-1.5">
              Forme libre / en U ou L ({structure.shapePoints!.length} sommets) — la rotation pivote toute la forme d’un seul bloc.
            </div>
          )}

          {onRedrawPolygon && (
            <button
              type="button"
              onClick={onRedrawPolygon}
              className="w-full py-1.5 px-2.5 rounded-lg bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-900 text-xs font-semibold transition-colors cursor-pointer"
            >
              {hasPolygon
                ? 'Redessiner le contour libre (maison en U, L…)'
                : 'Convertir / redessiner en forme libre (U, L, polygone)'}
            </button>
          )}

          {onRedrawDiagonal && !hasPolygon && (
            <button
              type="button"
              onClick={onRedrawDiagonal}
              className="w-full py-1.5 px-2.5 rounded-lg bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-900 text-xs font-semibold transition-colors cursor-pointer"
            >
              Redessiner entre 2 points (diagonale) sur le plan
            </button>
          )}
        </div>
      )}

      {terrainBounds && pos && (
        <div className="bg-stone-50 p-3 rounded-xl border border-stone-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-stone-800 flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5 text-emerald-600" />
              Position depuis les bords (cm)
            </span>
            {onOpenSurvey && (
              <button
                type="button"
                onClick={onOpenSurvey}
                className="text-[11px] font-semibold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Compass className="w-3 h-3" />
                Assistant par cotes
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-stone-500 mb-0.5">Bord gauche</label>
              <input
                type="number"
                value={Math.round(pos.x - halfW - terrainBounds.minX)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    onUpdate({ positions: [{ x: Math.round(terrainBounds.minX + halfW + val), y: pos.y }] });
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-500 mb-0.5">Bord droit</label>
              <input
                type="number"
                value={Math.round(terrainBounds.maxX - (pos.x + halfW))}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    onUpdate({ positions: [{ x: Math.round(terrainBounds.maxX - halfW - val), y: pos.y }] });
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-500 mb-0.5">Bord haut</label>
              <input
                type="number"
                value={Math.round(pos.y - halfH - terrainBounds.minY)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    onUpdate({ positions: [{ x: pos.x, y: Math.round(terrainBounds.minY + halfH + val) }] });
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-500 mb-0.5">Bord bas</label>
              <input
                type="number"
                value={Math.round(terrainBounds.maxY - (pos.y + halfH))}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    onUpdate({ positions: [{ x: pos.x, y: Math.round(terrainBounds.maxY - halfH - val) }] });
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-mono"
              />
            </div>
          </div>
          <p className="text-[10px] text-stone-500">
            {isLandmark
              ? 'Mesuré depuis le centre du repère.'
              : rotation !== 0
                ? 'Mesuré depuis l’encombrement extérieur de l’élément orienté.'
                : 'Mesuré depuis les bords extérieurs de l’élément.'}
          </p>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-stone-700 mb-1">Couleur</label>
        <div className="flex flex-wrap gap-2">
          {['#78716c', '#059669', '#0284c7', '#7c3aed', '#db2777', '#ea580c', '#ca8a04'].map(c => (
            <button
              key={c}
              onClick={() => onUpdate({ color: c })}
              className={`w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 ${structure.color === c ? 'border-stone-900 scale-110' : 'border-transparent'}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 mt-4">
        <input 
          type="checkbox"
          id="isBackground-edit"
          checked={!!structure.isBackground}
          onChange={e => onUpdate({ isBackground: e.target.checked })}
          className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
        />
        <label htmlFor="isBackground-edit" className="text-sm font-medium text-stone-700">Définir comme zone de culture (fond non bloquant)</label>
      </div>

      <div className="pt-4 flex gap-3">
        <button
          onClick={onRemove}
          className="flex-1 px-4 py-2 bg-rose-50 text-rose-600 rounded-xl font-medium hover:bg-rose-100 transition-colors flex items-center justify-center gap-2"
        >
          <Trash2 className="w-4 h-4" />
          Supprimer
        </button>
        <button
          onClick={onClose}
          className="flex-1 px-4 py-2 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 transition-colors"
        >
          Fermer
        </button>
      </div>
    </div>
  );
};
