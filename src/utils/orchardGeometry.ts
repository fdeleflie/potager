import {
  getConfiguredRootstockSpacingCm,
  getVarietyPlantings,
  parsePositiveSpacingCm,
  resolveVarietySpacingCm,
} from './varietyUtils';

export interface SnapPoint {
  id: string;
  x: number;
  y: number;
  kind: 'tree' | 'structure' | 'corner' | 'endpoint';
  label: string;
}

export interface AlignmentGuide {
  axis: 'x' | 'y';
  coord: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  targetLabel: string;
  trunkDistance: number;
}

export interface NeighborProximity {
  id: string;
  name: string;
  kind: 'tree' | 'structure';
  x: number;
  y: number;
  centerDist: number;
  edgeGap: number;
  isOverlapping: boolean;
}

export interface SavedMeasurement {
  id: string;
  start: { x: number; y: number; label?: string };
  end: { x: number; y: number; label?: string };
}

export function formatMetersLabel(cm: number): string {
  const rounded = Math.round(cm);
  if (Math.abs(rounded) < 100) return `${rounded} cm`;
  const meters = (rounded / 100).toFixed(2).replace('.', ',');
  return `${rounded} cm (${meters} m)`;
}

export function resolveTreeSpacingCm(
  tree: any,
  encyclopedia?: any[],
  config?: any[],
  allTrees?: any[]
): number {
  if (!tree) return 200;
  const rawSpecies = (tree.species || '').trim();
  const speciesLower = rawSpecies.toLowerCase();
  const rawVariety = (tree.variety || '').trim();
  const varietyLower = rawVariety.toLowerCase();

  const matchedEnc = encyclopedia?.find(
    (e: any) =>
      (tree.encyclopediaId && e.id === tree.encyclopediaId && (e.name || '').toLowerCase().trim() === speciesLower) ||
      (speciesLower && (e.name || '').toLowerCase().trim() === speciesLower)
  );
  const matchedConfigVeg = config?.find(
    (c: any) =>
      c?.type === 'vegetable' &&
      ((tree.encyclopediaId && c.id === tree.encyclopediaId && (c.value || '').toLowerCase().trim() === speciesLower) ||
        (speciesLower && (c.value || '').toLowerCase().trim() === speciesLower))
  );

  const speciesSpacing = matchedEnc?.spacing ?? matchedConfigVeg?.attributes?.spacing;

  const parentIds = new Set<string>(
    [matchedEnc?.id, matchedConfigVeg?.id].filter(Boolean) as string[]
  );
  const matchedVar =
    rawVariety && Array.isArray(config) && parentIds.size > 0
      ? (tree.varietyId
          ? config.find(
              (v: any) =>
                v?.type === 'variety' &&
                parentIds.has(v.parentId) &&
                v.id === tree.varietyId &&
                (v.value || '').toLowerCase().trim() === varietyLower
            )
          : undefined) ||
        config.find(
          (v: any) =>
            v?.type === 'variety' &&
            parentIds.has(v.parentId) &&
            (v.value || '').toLowerCase().trim() === varietyLower
        )
      : undefined;

  if (!tree.id && parsePositiveSpacingCm(tree.spacing) !== undefined) {
    return parsePositiveSpacingCm(tree.spacing)!;
  }

  if (matchedVar) {
    const varPlantings = getVarietyPlantings(matchedVar.attributes);
    let plantingIndex: number | undefined;
    if (varPlantings.length > 1 && Array.isArray(allTrees) && tree.id) {
      const canonicalSpLower = (matchedEnc?.name || matchedConfigVeg?.value || rawSpecies).toLowerCase().trim();
      const varValLower = (matchedVar.value || rawVariety).toLowerCase().trim();
      const sameVarTrees = allTrees.filter(
        (t: any) =>
          (matchedVar.id && t.varietyId === matchedVar.id) ||
          ((t.species || '').toLowerCase().trim() === canonicalSpLower &&
            (t.variety || '').toLowerCase().trim() === varValLower)
      );
      const idx = sameVarTrees.findIndex((t: any) => t.id === tree.id);
      if (idx >= 0 && idx < varPlantings.length) {
        plantingIndex = idx;
      }
    }
    const effRootstock =
      (tree.rootstock || '').trim() ||
      (plantingIndex !== undefined ? varPlantings[plantingIndex]?.rootstock : undefined) ||
      (varPlantings.length === 1 ? varPlantings[0]?.rootstock : undefined) ||
      '';
    return resolveVarietySpacingCm({
      speciesSpacing,
      variety: matchedVar,
      rootstock: effRootstock,
      plantingIndex,
      config,
    });
  }

  if (matchedEnc || matchedConfigVeg) {
    if (!rawVariety) {
      return resolveVarietySpacingCm({
        speciesSpacing,
        rootstock: tree.rootstock,
        config,
      });
    }
    const rsSpacing = getConfiguredRootstockSpacingCm(tree.rootstock, config);
    if (rsSpacing !== undefined) return rsSpacing;
    return parsePositiveSpacingCm(tree.spacing) ?? parsePositiveSpacingCm(speciesSpacing) ?? 200;
  }

  return parsePositiveSpacingCm(tree.spacing) ?? 200;
}

export function getTreeRadiusCm(
  tree: any,
  encyclopedia?: any[],
  config?: any[],
  allTrees?: any[]
): number {
  return resolveTreeSpacingCm(tree, encyclopedia, config, allTrees) / 2;
}

export function getRotatedHalfExtents(
  width: number,
  height: number,
  rotationDeg = 0
): { halfW: number; halfH: number } {
  if (!rotationDeg) {
    return { halfW: (width || 0) / 2, halfH: (height || 0) / 2 };
  }
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    halfW: ((width || 0) * c + (height || 0) * s) / 2,
    halfH: ((width || 0) * s + (height || 0) * c) / 2,
  };
}

export function getRotatedRectCorners(
  cx: number,
  cy: number,
  width: number,
  height: number,
  rotationDeg = 0
): Array<{ x: number; y: number; suffix: string }> {
  const hw = (width || 200) / 2;
  const hh = (height || 200) / 2;
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rot = (dx: number, dy: number) => ({
    x: Math.round(cx + dx * cos - dy * sin),
    y: Math.round(cy + dx * sin + dy * cos),
  });
  return [
    { ...rot(-hw, -hh), suffix: 'coin HG' },
    { ...rot(hw, -hh), suffix: 'coin HD' },
    { ...rot(-hw, hh), suffix: 'coin BG' },
    { ...rot(hw, hh), suffix: 'coin BD' },
  ];
}

const LINEAR_LABEL_REGEX = /(clôture|cloture|barrière|barriere|portail|grillage|piquet|palissade|mur|muret|parpaing|brique|soutènement|soutenement|haie|allée|allee|bordure)/i;

export function isLinearStructure(s: any): boolean {
  if (!s) return false;
  if (s.type === 'landmark' || s.type === 'shade_tree' || s.isCircular) return false;
  if (Array.isArray(s.shapePoints) && s.shapePoints.length >= 3) return false;
  const pos = s.positions?.[0];
  if (!pos || pos.x === undefined || pos.y === undefined) return false;
  const w = Math.max(1, Number(s.width) || 0);
  const h = Math.max(1, Number(s.height) || 0);
  if (s.type === 'fence') return true;
  const label = String(s.name || '');
  if (LINEAR_LABEL_REGEX.test(label) && Math.max(w, h) >= Math.min(w, h) * 1.8) return true;
  return Math.max(w, h) >= Math.min(w, h) * 3;
}

export interface LinearStructureEndpoints {
  start: { x: number; y: number };
  end: { x: number; y: number };
  thickness: number;
  length: number;
  isHorizontalLocal: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getLinearStructureEndpoints(s: any): LinearStructureEndpoints | null {
  if (!isLinearStructure(s)) return null;
  const pos = s.positions?.[0];
  if (!pos || pos.x === undefined || pos.y === undefined) return null;
  const cx = Number(pos.x);
  const cy = Number(pos.y);
  const w = Number(s.width) || 200;
  const h = Number(s.height) || 15;
  const rotation = Number(s.rotation) || 0;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const isHorizontalLocal = w >= h;
  const length = isHorizontalLocal ? w : h;
  const thickness = isHorizontalLocal ? h : w;
  const halfSpan = length / 2;

  const start = isHorizontalLocal
    ? { x: round2(cx - halfSpan * cos), y: round2(cy - halfSpan * sin) }
    : { x: round2(cx + halfSpan * sin), y: round2(cy - halfSpan * cos) };
  const end = isHorizontalLocal
    ? { x: round2(cx + halfSpan * cos), y: round2(cy + halfSpan * sin) }
    : { x: round2(cx - halfSpan * sin), y: round2(cy + halfSpan * cos) };

  return { start, end, thickness, length, isHorizontalLocal };
}

export function computeLinearSegmentGeometry(
  p1: { x: number; y: number },
  p2: { x: number; y: number }
): { cx: number; cy: number; width: number; rotation: number } {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const length = Math.round(Math.hypot(dx, dy) * 10) / 10;
  const cx = Math.round(((p1.x + p2.x) / 2) * 10) / 10;
  const cy = Math.round(((p1.y + p2.y) / 2) * 10) / 10;
  const rotation = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 100) / 100;
  return { cx, cy, width: Math.max(5, length), rotation };
}

export interface LinearJointNeighborUpdate {
  id: string;
  movedEnd: 'start' | 'end';
  newStart: { x: number; y: number };
  newEnd: { x: number; y: number };
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotation: number;
}

export function computeConnectedNeighborUpdatesForSegmentMove(
  structures: any[],
  movedId: string,
  oldStart: { x: number; y: number },
  oldEnd: { x: number; y: number },
  newStart: { x: number; y: number },
  newEnd: { x: number; y: number },
  toleranceCm: number = 22
): LinearJointNeighborUpdate[] {
  const updates: LinearJointNeighborUpdate[] = [];
  for (const s of structures || []) {
    if (!s || s.id === movedId) continue;
    const ep = getLinearStructureEndpoints(s);
    if (!ep) continue;

    const dStartToOldStart = Math.hypot(ep.start.x - oldStart.x, ep.start.y - oldStart.y);
    const dStartToOldEnd = Math.hypot(ep.start.x - oldEnd.x, ep.start.y - oldEnd.y);
    const dEndToOldStart = Math.hypot(ep.end.x - oldStart.x, ep.end.y - oldStart.y);
    const dEndToOldEnd = Math.hypot(ep.end.x - oldEnd.x, ep.end.y - oldEnd.y);

    const bestDist = Math.min(dStartToOldStart, dStartToOldEnd, dEndToOldStart, dEndToOldEnd);
    if (bestDist > toleranceCm) continue;

    let updatedStart = ep.start;
    let updatedEnd = ep.end;
    let movedEnd: 'start' | 'end' = 'start';

    if (bestDist === dStartToOldStart) {
      updatedStart = newStart;
      movedEnd = 'start';
    } else if (bestDist === dStartToOldEnd) {
      updatedStart = newEnd;
      movedEnd = 'start';
    } else if (bestDist === dEndToOldStart) {
      updatedEnd = newStart;
      movedEnd = 'end';
    } else {
      updatedEnd = newEnd;
      movedEnd = 'end';
    }

    if (Math.hypot(updatedEnd.x - updatedStart.x, updatedEnd.y - updatedStart.y) < 5) continue;
    const geom = computeLinearSegmentGeometry(updatedStart, updatedEnd);
    updates.push({
      id: s.id,
      movedEnd,
      newStart: updatedStart,
      newEnd: updatedEnd,
      cx: geom.cx,
      cy: geom.cy,
      width: geom.width,
      height: ep.thickness,
      rotation: geom.rotation,
    });
  }
  return updates;
}

export function computeConnectedNeighborUpdatesForJointMove(
  structures: any[],
  oldJointPoint: { x: number; y: number },
  newJointPoint: { x: number; y: number },
  toleranceCm: number = 22
): LinearJointNeighborUpdate[] {
  const updates: LinearJointNeighborUpdate[] = [];
  for (const s of structures || []) {
    const ep = getLinearStructureEndpoints(s);
    if (!ep) continue;

    const dStart = Math.hypot(ep.start.x - oldJointPoint.x, ep.start.y - oldJointPoint.y);
    const dEnd = Math.hypot(ep.end.x - oldJointPoint.x, ep.end.y - oldJointPoint.y);
    if (Math.min(dStart, dEnd) > toleranceCm) continue;

    const movedEnd: 'start' | 'end' = dStart <= dEnd ? 'start' : 'end';
    const updatedStart = movedEnd === 'start' ? newJointPoint : ep.start;
    const updatedEnd = movedEnd === 'end' ? newJointPoint : ep.end;
    if (Math.hypot(updatedEnd.x - updatedStart.x, updatedEnd.y - updatedStart.y) < 5) continue;

    const geom = computeLinearSegmentGeometry(updatedStart, updatedEnd);
    updates.push({
      id: s.id,
      movedEnd,
      newStart: updatedStart,
      newEnd: updatedEnd,
      cx: geom.cx,
      cy: geom.cy,
      width: geom.width,
      height: ep.thickness,
      rotation: geom.rotation,
    });
  }
  return updates;
}

export function getLinearStructureConnectedEnds(
  structures: any[],
  target: any,
  toleranceCm: number = 12
): { startConnected: boolean; endConnected: boolean } {
  const ep = getLinearStructureEndpoints(target);
  if (!ep) return { startConnected: false, endConnected: false };

  let startConnected = false;
  let endConnected = false;

  for (const s of structures || []) {
    if (!s || s.id === target.id) continue;
    const other = getLinearStructureEndpoints(s);
    if (!other) continue;

    if (
      !startConnected &&
      (Math.hypot(ep.start.x - other.start.x, ep.start.y - other.start.y) <= toleranceCm ||
        Math.hypot(ep.start.x - other.end.x, ep.start.y - other.end.y) <= toleranceCm)
    ) {
      startConnected = true;
    }
    if (
      !endConnected &&
      (Math.hypot(ep.end.x - other.start.x, ep.end.y - other.start.y) <= toleranceCm ||
        Math.hypot(ep.end.x - other.end.x, ep.end.y - other.end.y) <= toleranceCm)
    ) {
      endConnected = true;
    }
    if (startConnected && endConnected) break;
  }

  return { startConnected, endConnected };
}

export function getOrchardSnapPoints(trees: any[], structures: any[]): SnapPoint[] {
  const points: SnapPoint[] = [];

  (trees || []).forEach((t) => {
    if (t.positionX === undefined || t.positionY === undefined) return;
    const label = t.variety ? `${t.species} (${t.variety})` : t.species || 'Arbre';
    points.push({
      id: t.id,
      x: Number(t.positionX),
      y: Number(t.positionY),
      kind: 'tree',
      label,
    });
  });

  (structures || []).forEach((s) => {
    const pos = s.positions?.[0];
    if (!pos || pos.x === undefined || pos.y === undefined) return;
    const cx = Number(pos.x);
    const cy = Number(pos.y);
    const name = s.name || 'Repère';
    points.push({
      id: `${s.id}-center`,
      x: cx,
      y: cy,
      kind: 'structure',
      label: name,
    });

    if (s.type !== 'landmark') {
      const w = Number(s.width) || 200;
      const h = Number(s.height) || 200;
      const rotation = Number(s.rotation) || 0;
      if (Array.isArray(s.shapePoints) && s.shapePoints.length >= 3) {
        const rad = (rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        s.shapePoints.forEach((pt: { x: number; y: number }, idx: number) => {
          const px = Number(pt.x) || 0;
          const py = Number(pt.y) || 0;
          points.push({
            id: `${s.id}-poly-${idx}`,
            x: Math.round(cx + px * cos - py * sin),
            y: Math.round(cy + px * sin + py * cos),
            kind: 'endpoint',
            label: `${name} (sommet ${idx + 1})`,
          });
        });
      } else {
        const linearEp = getLinearStructureEndpoints(s);
        if (linearEp) {
          points.push(
            {
              id: `${s.id}-end-1`,
              x: linearEp.start.x,
              y: linearEp.start.y,
              kind: 'endpoint',
              label: `${name} (extrémité 1)`,
            },
            {
              id: `${s.id}-end-2`,
              x: linearEp.end.x,
              y: linearEp.end.y,
              kind: 'endpoint',
              label: `${name} (extrémité 2)`,
            }
          );
        }

        const corners = getRotatedRectCorners(cx, cy, w, h, rotation);
        corners.forEach((c, idx) => {
          points.push({
            id: `${s.id}-corner-${idx}`,
            x: c.x,
            y: c.y,
            kind: 'corner',
            label: `${name} (${c.suffix})`,
          });
        });
      }
    }
  });

  return points;
}

export function findNearestSnapPoint(
  cmX: number,
  cmY: number,
  snapPoints: SnapPoint[],
  maxDistCm: number,
  excludeId?: string,
  options?: { preferEndpoints?: boolean }
): SnapPoint | null {
  const preferEndpoints = options?.preferEndpoints ?? false;
  let bestEndpoint: SnapPoint | null = null;
  let bestEndpointDist = maxDistCm;
  let bestOther: SnapPoint | null = null;
  let bestOtherDist = maxDistCm;

  for (const pt of snapPoints) {
    if (excludeId && (pt.id === excludeId || pt.id.startsWith(`${excludeId}-`))) continue;
    const d = Math.hypot(pt.x - cmX, pt.y - cmY);
    if (d > maxDistCm) continue;
    if (preferEndpoints && pt.kind === 'endpoint') {
      if (d <= bestEndpointDist) {
        bestEndpointDist = d;
        bestEndpoint = pt;
      }
    } else if (d <= bestOtherDist) {
      bestOtherDist = d;
      bestOther = pt;
    }
  }

  return bestEndpoint || bestOther;
}

export function computeAlignmentAndSnap(
  rawCmX: number,
  rawCmY: number,
  snapStep: number,
  snapToGrid: boolean,
  alignEnabled: boolean,
  zoom: number,
  placedTrees: any[],
  structures: any[],
  excludeId?: string
): { x: number; y: number; guides: AlignmentGuide[] } {
  let x = snapToGrid ? Math.round(rawCmX / snapStep) * snapStep : Math.round(rawCmX);
  let y = snapToGrid ? Math.round(rawCmY / snapStep) * snapStep : Math.round(rawCmY);
  const guides: AlignmentGuide[] = [];

  if (!alignEnabled) {
    return { x, y, guides };
  }

  const threshold = Math.max(10, Math.round(14 / Math.max(0.1, zoom)));
  const targets: Array<{ id: string; x: number; y: number; label: string }> = [];

  placedTrees.forEach((t) => {
    if (t.id === excludeId || t.positionX === undefined || t.positionY === undefined) return;
    targets.push({
      id: t.id,
      x: Number(t.positionX),
      y: Number(t.positionY),
      label: t.variety ? `${t.species} (${t.variety})` : t.species || 'Arbre',
    });
  });

  structures.forEach((s) => {
    if (s.id === excludeId) return;
    const pos = s.positions?.[0];
    if (!pos) return;
    targets.push({
      id: s.id,
      x: Number(pos.x),
      y: Number(pos.y),
      label: s.name || 'Repère',
    });
  });

  // Find closest X alignment (vertical line)
  let bestXTarget: (typeof targets)[number] | null = null;
  let bestXDelta = threshold + 1;
  for (const tgt of targets) {
    const delta = Math.abs(tgt.x - rawCmX);
    if (delta <= threshold && delta < bestXDelta) {
      bestXDelta = delta;
      bestXTarget = tgt;
    }
  }
  if (bestXTarget) {
    x = Math.round(bestXTarget.x);
  }

  // Find closest Y alignment (horizontal line)
  let bestYTarget: (typeof targets)[number] | null = null;
  let bestYDelta = threshold + 1;
  for (const tgt of targets) {
    const delta = Math.abs(tgt.y - rawCmY);
    if (delta <= threshold && delta < bestYDelta) {
      bestYDelta = delta;
      bestYTarget = tgt;
    }
  }
  if (bestYTarget) {
    y = Math.round(bestYTarget.y);
  }

  if (bestXTarget) {
    guides.push({
      axis: 'x',
      coord: x,
      from: { x, y },
      to: { x: bestXTarget.x, y: bestXTarget.y },
      targetLabel: bestXTarget.label,
      trunkDistance: Math.round(Math.hypot(x - bestXTarget.x, y - bestXTarget.y)),
    });
  }

  if (bestYTarget) {
    guides.push({
      axis: 'y',
      coord: y,
      from: { x, y },
      to: { x: bestYTarget.x, y: bestYTarget.y },
      targetLabel: bestYTarget.label,
      trunkDistance: Math.round(Math.hypot(x - bestYTarget.x, y - bestYTarget.y)),
    });
  }

  return { x, y, guides };
}

export function computeProximityAnalysis(
  cmX: number,
  cmY: number,
  currentRadiusCm: number,
  placedTrees: any[],
  structures: any[],
  encyclopedia?: any[],
  excludeId?: string,
  config?: any[]
): {
  nearestTrees: NeighborProximity[];
  nearestStructure: NeighborProximity | null;
  overlappingTreeIds: Set<string>;
} {
  const treeDistances: NeighborProximity[] = [];
  const overlappingTreeIds = new Set<string>();

  placedTrees.forEach((t) => {
    if (t.id === excludeId || t.positionX === undefined || t.positionY === undefined) return;
    const tx = Number(t.positionX);
    const ty = Number(t.positionY);
    const centerDist = Math.round(Math.hypot(tx - cmX, ty - cmY));
    const tRadius = getTreeRadiusCm(t, encyclopedia, config, placedTrees);
    const edgeGap = Math.round(centerDist - tRadius - currentRadiusCm);
    const isOverlapping = edgeGap < 0;
    if (isOverlapping) overlappingTreeIds.add(t.id);

    treeDistances.push({
      id: t.id,
      name: t.variety ? `${t.species} (${t.variety})` : t.species || 'Arbre',
      kind: 'tree',
      x: tx,
      y: ty,
      centerDist,
      edgeGap,
      isOverlapping,
    });
  });

  treeDistances.sort((a, b) => a.centerDist - b.centerDist);

  let nearestStructure: NeighborProximity | null = null;
  structures.forEach((s) => {
    if (s.id === excludeId) return;
    (s.positions || []).forEach((p: any) => {
      if (p?.x === undefined || p?.y === undefined) return;
      const sx = Number(p.x);
      const sy = Number(p.y);
      const sw = Number(s.width) || 200;
      const sh = Number(s.height) || 200;
      const sRot = Number(s.rotation) || 0;
      const isLandmark = s.type === 'landmark';
      const mode = isLandmark ? 'center' : 'edge';
      const shapePts = Array.isArray(s.shapePoints) && s.shapePoints.length >= 3 ? s.shapePoints : undefined;
      const edgePt = getNearestPointOnStructureEdge(cmX, cmY, sx, sy, sw, sh, mode, sRot, shapePts);
      const edgeDist = Math.round(getStructureDistanceFromPoint(cmX, cmY, sx, sy, sw, sh, mode, sRot, shapePts));
      const edgeGap = Math.round(edgeDist - currentRadiusCm);
      if (!nearestStructure || edgeDist < nearestStructure.centerDist) {
        nearestStructure = {
          id: s.id,
          name: s.name || 'Repère',
          kind: 'structure',
          x: edgePt.x,
          y: edgePt.y,
          centerDist: edgeDist,
          edgeGap,
          isOverlapping: edgeGap < 0,
        };
      }
    });
  });

  return {
    nearestTrees: treeDistances.slice(0, 2),
    nearestStructure,
    overlappingTreeIds,
  };
}

export interface TerrainGeometry {
  width: number;
  height: number;
  shape?: string;
  points?: Array<{ x: number; y: number }>;
}

export function getTerrainBoundingBox(terrain: TerrainGeometry): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  if (terrain.shape === 'polygon' && Array.isArray(terrain.points) && terrain.points.length > 0) {
    return {
      minX: Math.min(...terrain.points.map((p) => Number(p.x) || 0)),
      maxX: Math.max(...terrain.points.map((p) => Number(p.x) || 0)),
      minY: Math.min(...terrain.points.map((p) => Number(p.y) || 0)),
      maxY: Math.max(...terrain.points.map((p) => Number(p.y) || 0)),
    };
  }
  return {
    minX: 0,
    maxX: Number(terrain.width) || 1000,
    minY: 0,
    maxY: Number(terrain.height) || 1000,
  };
}

export function getTerrainBoundsAt(
  cmX: number,
  cmY: number,
  terrain: TerrainGeometry
): { minX: number; maxX: number; minY: number; maxY: number } {
  const bbox = getTerrainBoundingBox(terrain);
  if (terrain.shape === 'polygon' && Array.isArray(terrain.points) && terrain.points.length > 2) {
    const points = terrain.points;
    let minX = bbox.minX;
    let maxX = bbox.maxX;
    let minY = bbox.minY;
    let maxY = bbox.maxY;

    const xIntersects: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      if ((p1.y <= cmY && p2.y > cmY) || (p2.y <= cmY && p1.y > cmY)) {
        xIntersects.push(p1.x + ((cmY - p1.y) * (p2.x - p1.x)) / (p2.y - p1.y));
      } else if (p1.y === cmY && p2.y === cmY) {
        xIntersects.push(p1.x, p2.x);
      }
    }
    xIntersects.sort((a, b) => a - b);
    let foundX = false;
    for (let i = 0; i < xIntersects.length; i += 2) {
      if (xIntersects[i + 1] !== undefined && cmX >= xIntersects[i] && cmX <= xIntersects[i + 1]) {
        minX = xIntersects[i];
        maxX = xIntersects[i + 1];
        foundX = true;
        break;
      }
    }
    if (!foundX && xIntersects.length >= 2) {
      minX = xIntersects[0];
      maxX = xIntersects[xIntersects.length - 1];
    }

    const yIntersects: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      if ((p1.x <= cmX && p2.x > cmX) || (p2.x <= cmX && p1.x > cmX)) {
        yIntersects.push(p1.y + ((cmX - p1.x) * (p2.y - p1.y)) / (p2.x - p1.x));
      } else if (p1.x === cmX && p2.x === cmX) {
        yIntersects.push(p1.y, p2.y);
      }
    }
    yIntersects.sort((a, b) => a - b);
    let foundY = false;
    for (let i = 0; i < yIntersects.length; i += 2) {
      if (yIntersects[i + 1] !== undefined && cmY >= yIntersects[i] && cmY <= yIntersects[i + 1]) {
        minY = yIntersects[i];
        maxY = yIntersects[i + 1];
        foundY = true;
        break;
      }
    }
    if (!foundY && yIntersects.length >= 2) {
      minY = yIntersects[0];
      maxY = yIntersects[yIntersects.length - 1];
    }

    return { minX, maxX, minY, maxY };
  }
  return bbox;
}

export function isPointInsideTerrain(
  x: number,
  y: number,
  terrain: TerrainGeometry,
  toleranceCm = 2
): boolean {
  if (terrain.shape === 'polygon' && Array.isArray(terrain.points) && terrain.points.length >= 3) {
    const pts = terrain.points;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x;
      const yi = pts[i].y;
      const xj = pts[j].x;
      const yj = pts[j].y;
      const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi;
      if (intersect) inside = !inside;
      // Boundary tolerance
      const dx = xj - xi;
      const dy = yj - yi;
      const lenSq = dx * dx + dy * dy;
      if (lenSq > 0) {
        const t = Math.max(0, Math.min(1, ((x - xi) * dx + (y - yi) * dy) / lenSq));
        if (Math.hypot(x - (xi + t * dx), y - (yi + t * dy)) <= toleranceCm) return true;
      }
    }
    return inside;
  }
  const w = Number(terrain.width) || 1000;
  const h = Number(terrain.height) || 1000;
  return x >= -toleranceCm && x <= w + toleranceCm && y >= -toleranceCm && y <= h + toleranceCm;
}

export function isPointInLocalPolygon(
  lx: number,
  ly: number,
  poly: Array<{ x: number; y: number }>,
  toleranceCm = 0
): boolean {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = Number(poly[i].x) || 0;
    const yi = Number(poly[i].y) || 0;
    const xj = Number(poly[j].x) || 0;
    const yj = Number(poly[j].y) || 0;
    const intersect = yi > ly !== yj > ly && lx < ((xj - xi) * (ly - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
    if (toleranceCm > 0) {
      const dx = xj - xi;
      const dy = yj - yi;
      const lenSq = dx * dx + dy * dy;
      if (lenSq > 0) {
        const t = Math.max(0, Math.min(1, ((lx - xi) * dx + (ly - yi) * dy) / lenSq));
        if (Math.hypot(lx - (xi + t * dx), ly - (yi + t * dy)) <= toleranceCm) return true;
      }
    }
  }
  return inside;
}

export function normalizePolygonToStructureBox(
  worldPoints: Array<{ x: number; y: number }>
): {
  center: { x: number; y: number };
  width: number;
  height: number;
  shapePoints: Array<{ x: number; y: number }>;
} {
  const xs = worldPoints.map((p) => Number(p.x) || 0);
  const ys = worldPoints.map((p) => Number(p.y) || 0);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const cx = Math.round((minX + maxX) / 2);
  const cy = Math.round((minY + maxY) / 2);
  return {
    center: { x: cx, y: cy },
    width: Math.max(20, Math.round(maxX - minX)),
    height: Math.max(20, Math.round(maxY - minY)),
    shapePoints: worldPoints.map((p) => ({
      x: Math.round((Number(p.x) || 0) - cx),
      y: Math.round((Number(p.y) || 0) - cy),
    })),
  };
}

function getNearestPolygonEdgeLocal(
  lx: number,
  ly: number,
  poly: Array<{ x: number; y: number }>
): { x: number; y: number; dist: number } {
  if (isPointInLocalPolygon(lx, ly, poly, 0)) {
    return { x: lx, y: ly, dist: 0 };
  }
  let bestX = Number(poly[0]?.x) || 0;
  let bestY = Number(poly[0]?.y) || 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ax = Number(a.x) || 0;
    const ay = Number(a.y) || 0;
    const bx = Number(b.x) || 0;
    const by = Number(b.y) || 0;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((lx - ax) * dx + (ly - ay) * dy) / lenSq)) : 0;
    const px = ax + t * dx;
    const py = ay + t * dy;
    const d = Math.hypot(lx - px, ly - py);
    if (d < bestDist) {
      bestDist = d;
      bestX = px;
      bestY = py;
    }
  }
  return { x: bestX, y: bestY, dist: bestDist };
}

export function getStructureDistanceFromPoint(
  x: number,
  y: number,
  sx: number,
  sy: number,
  width: number,
  height: number,
  mode: 'edge' | 'center',
  rotationDeg = 0,
  shapePoints?: Array<{ x: number; y: number }>
): number {
  if (mode === 'center') {
    return Math.hypot(x - sx, y - sy);
  }
  if (Array.isArray(shapePoints) && shapePoints.length >= 3) {
    const rad = (rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = x - sx;
    const dy = y - sy;
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    return getNearestPolygonEdgeLocal(lx, ly, shapePoints).dist;
  }
  const hw = (width || 200) / 2;
  const hh = (height || 200) / 2;
  if (!rotationDeg) {
    const dx = Math.max(sx - hw - x, 0, x - (sx + hw));
    const dy = Math.max(sy - hh - y, 0, y - (sy + hh));
    return Math.hypot(dx, dy);
  }
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - sx;
  const dy = y - sy;
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  return Math.hypot(lx - cx, ly - cy);
}

export function getNearestPointOnStructureEdge(
  x: number,
  y: number,
  sx: number,
  sy: number,
  width: number,
  height: number,
  mode: 'edge' | 'center',
  rotationDeg = 0,
  shapePoints?: Array<{ x: number; y: number }>
): { x: number; y: number } {
  if (mode === 'center') return { x: sx, y: sy };
  if (Array.isArray(shapePoints) && shapePoints.length >= 3) {
    const rad = (rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = x - sx;
    const dy = y - sy;
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    const nearest = getNearestPolygonEdgeLocal(lx, ly, shapePoints);
    return {
      x: sx + nearest.x * cos - nearest.y * sin,
      y: sy + nearest.x * sin + nearest.y * cos,
    };
  }
  const hw = (width || 200) / 2;
  const hh = (height || 200) / 2;
  if (!rotationDeg) {
    return {
      x: Math.max(sx - hw, Math.min(sx + hw, x)),
      y: Math.max(sy - hh, Math.min(sy + hh, y)),
    };
  }
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - sx;
  const dy = y - sy;
  const lx = dx * cos + dy * sin;
  const ly = -dx * sin + dy * cos;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  return {
    x: sx + cx * cos - cy * sin,
    y: sy + cx * sin + cy * cos,
  };
}

export type SurveyBorderSide = 'left' | 'right' | 'top' | 'bottom';

export type SurveyConstraint =
  | { id: string; kind: 'border'; side: SurveyBorderSide; distanceCm: number }
  | { id: string; kind: 'treeDist'; treeId: string; label: string; x: number; y: number; distanceCm: number }
  | {
      id: string;
      kind: 'structDist';
      structureId: string;
      label: string;
      x: number;
      y: number;
      width: number;
      height: number;
      rotation?: number;
      shapePoints?: Array<{ x: number; y: number }>;
      isLandmark: boolean;
      mode: 'edge' | 'center';
      distanceCm: number;
    }
  | { id: string; kind: 'align'; axis: 'x' | 'y'; targetId: string; label: string; coord: number };

export interface SurveyDiagnostic {
  id: string;
  label: string;
  targetCm: number;
  actualCm: number;
  diffCm: number;
}

export interface SurveyCandidate {
  x: number;
  y: number;
  maxErrorCm: number;
  rmsErrorCm: number;
  insideTerrain: boolean;
  diagnostics: SurveyDiagnostic[];
}

export interface SurveySolveResult {
  status: 'empty' | 'insufficient' | 'solved' | 'ambiguous' | 'conflict';
  message: string;
  best: SurveyCandidate | null;
  candidates: SurveyCandidate[];
}

function evaluateConstraintAt(
  x: number,
  y: number,
  c: SurveyConstraint,
  terrain: TerrainGeometry,
  subjectHalfW = 0,
  subjectHalfH = 0
): { error: number; targetCm: number; actualCm: number; label: string } {
  const bounds = getTerrainBoundsAt(x, y, terrain);
  switch (c.kind) {
    case 'border': {
      let actual = 0;
      let label = 'Bord gauche';
      if (c.side === 'left') {
        actual = x - subjectHalfW - bounds.minX;
        label = 'Bord gauche';
      } else if (c.side === 'right') {
        actual = bounds.maxX - (x + subjectHalfW);
        label = 'Bord droit';
      } else if (c.side === 'top') {
        actual = y - subjectHalfH - bounds.minY;
        label = 'Bord haut';
      } else {
        actual = bounds.maxY - (y + subjectHalfH);
        label = 'Bord bas';
      }
      return {
        error: Math.abs(actual - c.distanceCm),
        targetCm: c.distanceCm,
        actualCm: Math.round(actual),
        label,
      };
    }
    case 'treeDist': {
      const actual = Math.hypot(x - c.x, y - c.y);
      return {
        error: Math.abs(actual - c.distanceCm),
        targetCm: c.distanceCm,
        actualCm: Math.round(actual),
        label: `Arbre ${c.label}`,
      };
    }
    case 'structDist': {
      const actual = getStructureDistanceFromPoint(
        x,
        y,
        c.x,
        c.y,
        c.width,
        c.height,
        c.isLandmark ? 'center' : c.mode,
        c.rotation || 0,
        c.shapePoints
      );
      return {
        error: Math.abs(actual - c.distanceCm),
        targetCm: c.distanceCm,
        actualCm: Math.round(actual),
        label: `${c.label} (${c.isLandmark || c.mode === 'center' ? 'centre' : 'bord'})`,
      };
    }
    case 'align': {
      const actual = c.axis === 'x' ? x : y;
      return {
        error: Math.abs(actual - c.coord),
        targetCm: Math.round(c.coord),
        actualCm: Math.round(actual),
        label: `Aligné ${c.axis === 'x' ? 'verticalement' : 'horizontalement'} (${c.label})`,
      };
    }
  }
}

function solveCost(
  x: number,
  y: number,
  constraints: SurveyConstraint[],
  terrain: TerrainGeometry,
  subjectHalfW: number,
  subjectHalfH: number
): number {
  let sumSq = 0;
  for (const c of constraints) {
    const { error } = evaluateConstraintAt(x, y, c, terrain, subjectHalfW, subjectHalfH);
    sumSq += error * error;
  }
  return sumSq;
}

function refineCandidate(
  startX: number,
  startY: number,
  constraints: SurveyConstraint[],
  terrain: TerrainGeometry,
  subjectHalfW: number,
  subjectHalfH: number
): { x: number; y: number; cost: number } {
  let cx = startX;
  let cy = startY;
  let bestCost = solveCost(cx, cy, constraints, terrain, subjectHalfW, subjectHalfH);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.7071, 0.7071],
    [-0.7071, 0.7071],
    [0.7071, -0.7071],
    [-0.7071, -0.7071],
  ];
  const steps = [60, 25, 10, 4, 1.5, 0.5];

  for (const step of steps) {
    for (let iter = 0; iter < 18; iter++) {
      let improved = false;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx * step;
        const ny = cy + dy * step;
        const nc = solveCost(nx, ny, constraints, terrain, subjectHalfW, subjectHalfH);
        if (nc + 1e-6 < bestCost) {
          cx = nx;
          cy = ny;
          bestCost = nc;
          improved = true;
        }
      }
      if (!improved) break;
    }
  }
  return { x: cx, y: cy, cost: bestCost };
}

export function solveSurveyPosition(
  constraints: SurveyConstraint[],
  terrain: TerrainGeometry,
  subjectHalfW = 0,
  subjectHalfH = 0,
  anchorHint?: { x: number; y: number } | null
): SurveySolveResult {
  if (constraints.length === 0) {
    return {
      status: 'empty',
      message: 'Renseignez au moins 2 cotes (bords du terrain, éléments fixes ou arbres) pour calculer la position exacte.',
      best: null,
      candidates: [],
    };
  }

  const bbox = getTerrainBoundingBox(terrain);
  const localBounds = anchorHint ? getTerrainBoundsAt(anchorHint.x, anchorHint.y, terrain) : bbox;
  const xSpecs: number[] = [];
  const ySpecs: number[] = [];
  const radialSpecs: Array<{ x: number; y: number; r: number }> = [];

  const structOffsetSeeds: Array<{ x: number; y: number }> = [];

  for (const c of constraints) {
    if (c.kind === 'border') {
      if (c.side === 'left') {
        xSpecs.push(localBounds.minX + subjectHalfW + c.distanceCm);
        if (bbox.minX !== localBounds.minX) xSpecs.push(bbox.minX + subjectHalfW + c.distanceCm);
      } else if (c.side === 'right') {
        xSpecs.push(localBounds.maxX - subjectHalfW - c.distanceCm);
        if (bbox.maxX !== localBounds.maxX) xSpecs.push(bbox.maxX - subjectHalfW - c.distanceCm);
      } else if (c.side === 'top') {
        ySpecs.push(localBounds.minY + subjectHalfH + c.distanceCm);
        if (bbox.minY !== localBounds.minY) ySpecs.push(bbox.minY + subjectHalfH + c.distanceCm);
      } else {
        ySpecs.push(localBounds.maxY - subjectHalfH - c.distanceCm);
        if (bbox.maxY !== localBounds.maxY) ySpecs.push(bbox.maxY - subjectHalfH - c.distanceCm);
      }
    } else if (c.kind === 'align') {
      if (c.axis === 'x') xSpecs.push(c.coord);
      else ySpecs.push(c.coord);
    } else if (c.kind === 'treeDist') {
      radialSpecs.push({ x: c.x, y: c.y, r: c.distanceCm });
    } else if (c.kind === 'structDist') {
      const effectiveR =
        c.isLandmark || c.mode === 'center'
          ? c.distanceCm
          : c.distanceCm + Math.min(c.width || 200, c.height || 200) / 2;
      radialSpecs.push({ x: c.x, y: c.y, r: effectiveR });

      if (!c.isLandmark && c.mode === 'edge') {
        const hw = (c.width || 200) / 2;
        const hh = (c.height || 200) / 2;
        const rad = ((c.rotation || 0) * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const offsetLong = hw + c.distanceCm;
        const offsetShort = hh + c.distanceCm;
        for (const t of [-0.75, -0.4, 0, 0.4, 0.75]) {
          for (const side of [-1, 1]) {
            const lx = t * hw;
            const ly = side * offsetShort;
            structOffsetSeeds.push({
              x: c.x + lx * cos - ly * sin,
              y: c.y + lx * sin + ly * cos,
            });
          }
          for (const side of [-1, 1]) {
            const lx = side * offsetLong;
            const ly = t * hh;
            structOffsetSeeds.push({
              x: c.x + lx * cos - ly * sin,
              y: c.y + lx * sin + ly * cos,
            });
          }
        }
      }
    }
  }

  const buildCandidate = (pt: { x: number; y: number }): SurveyCandidate => {
    const rx = Math.round(pt.x);
    const ry = Math.round(pt.y);
    const diagnostics: SurveyDiagnostic[] = constraints.map((c) => {
      const ev = evaluateConstraintAt(rx, ry, c, terrain, subjectHalfW, subjectHalfH);
      return {
        id: c.id,
        label: ev.label,
        targetCm: ev.targetCm,
        actualCm: ev.actualCm,
        diffCm: Math.round(ev.actualCm - ev.targetCm),
      };
    });
    const maxErrorCm = diagnostics.reduce((m, d) => Math.max(m, Math.abs(d.diffCm)), 0);
    const rmsErrorCm = Math.round(
      Math.sqrt(diagnostics.reduce((sum, d) => sum + d.diffCm * d.diffCm, 0) / Math.max(1, diagnostics.length))
    );
    return {
      x: rx,
      y: ry,
      maxErrorCm,
      rmsErrorCm,
      insideTerrain: isPointInsideTerrain(rx, ry, terrain, 4),
      diagnostics,
    };
  };

  const projectFromAnchor = (): SurveyCandidate | null => {
    if (!anchorHint) return null;
    let sx = anchorHint.x;
    let sy = anchorHint.y;
    const first = constraints[0];
    if (first && (first.kind === 'treeDist' || first.kind === 'structDist')) {
      const dx = sx - first.x;
      const dy = sy - first.y;
      const d = Math.hypot(dx, dy);
      if (d < 1) {
        sx = first.x + first.distanceCm;
        sy = first.y;
      } else {
        const targetR =
          first.kind === 'treeDist'
            ? first.distanceCm
            : first.isLandmark || first.mode === 'center'
              ? first.distanceCm
              : first.distanceCm + Math.min(first.width || 200, first.height || 200) / 2;
        sx = first.x + (dx / d) * targetR;
        sy = first.y + (dy / d) * targetR;
      }
    }
    const refined = refineCandidate(sx, sy, constraints, terrain, subjectHalfW, subjectHalfH);
    return buildCandidate(refined);
  };

  if (constraints.length === 1) {
    const only = constraints[0];
    const projected = projectFromAnchor();
    if (only.kind === 'border' || only.kind === 'align') {
      const isX =
        (only.kind === 'border' && (only.side === 'left' || only.side === 'right')) ||
        (only.kind === 'align' && only.axis === 'x');
      return {
        status: 'insufficient',
        message: projected
          ? isX
            ? '1 cote sûre (axe X) appliquée : les autres cotes ont été recalculées. Ajoutez une cote sûre verticale ou une distance à un repère pour trianguler.'
            : '1 cote sûre (axe Y) appliquée : les autres cotes ont été recalculées. Ajoutez une cote sûre horizontale ou une distance à un repère pour trianguler.'
          : isX
            ? 'Position horizontale (X) fixée. Ajoutez une cote verticale (bord haut/bas ou distance à un arbre/élément) pour trouver Y.'
            : 'Position verticale (Y) fixée. Ajoutez une cote horizontale (bord gauche/droit ou distance à un arbre/élément) pour trouver X.',
        best: projected,
        candidates: projected ? [projected] : [],
      };
    }
    return {
      status: 'insufficient',
      message: projected
        ? '1 cote sûre appliquée (projetée au plus près) : les autres cotes ont été recalculées. Ajoutez une 2ᵉ cote sûre pour trianguler précisément.'
        : '1 seule distance forme un cercle autour de ce repère. Ajoutez au moins 1 autre distance ou 1 bord du terrain.',
      best: projected,
      candidates: projected ? [projected] : [],
    };
  }

  // Check if all constraints only lock X or only lock Y
  if (radialSpecs.length === 0) {
    if (xSpecs.length > 0 && ySpecs.length === 0) {
      const projected = projectFromAnchor();
      return {
        status: 'insufficient',
        message: projected
          ? 'Vos cotes sûres fixent uniquement l’axe horizontal (G/D) — les autres cotes ont été recalculées. Ajoutez une cote verticale ou un repère pour fixer Y.'
          : 'Toutes vos cotes fixent uniquement l’axe horizontal (G/D). Ajoutez un bord haut/bas, un alignement horizontal ou une distance à un repère.',
        best: projected,
        candidates: projected ? [projected] : [],
      };
    }
    if (ySpecs.length > 0 && xSpecs.length === 0) {
      const projected = projectFromAnchor();
      return {
        status: 'insufficient',
        message: projected
          ? 'Vos cotes sûres fixent uniquement l’axe vertical (H/B) — les autres cotes ont été recalculées. Ajoutez une cote horizontale ou un repère pour fixer X.'
          : 'Toutes vos cotes fixent uniquement l’axe vertical (H/B). Ajoutez un bord gauche/droit, un alignement vertical ou une distance à un repère.',
        best: projected,
        candidates: projected ? [projected] : [],
      };
    }
  }

  // Build candidate seeds analytically + grid
  const seeds: Array<{ x: number; y: number }> = [];
  if (anchorHint) {
    seeds.push({ x: anchorHint.x, y: anchorHint.y });
  }
  structOffsetSeeds.forEach((pt) => seeds.push(pt));

  for (const x of xSpecs) {
    for (const y of ySpecs) {
      seeds.push({ x, y });
    }
  }

  // X line + circle intersections
  for (const x of xSpecs) {
    for (const c of radialSpecs) {
      const dx = x - c.x;
      const rem = c.r * c.r - dx * dx;
      if (rem >= -100) {
        const dy = Math.sqrt(Math.max(0, rem));
        seeds.push({ x, y: c.y + dy });
        if (dy > 1) seeds.push({ x, y: c.y - dy });
      }
    }
  }

  // Y line + circle intersections
  for (const y of ySpecs) {
    for (const c of radialSpecs) {
      const dy = y - c.y;
      const rem = c.r * c.r - dy * dy;
      if (rem >= -100) {
        const dx = Math.sqrt(Math.max(0, rem));
        seeds.push({ x: c.x + dx, y });
        if (dx > 1) seeds.push({ x: c.x - dx, y });
      }
    }
  }

  // Circle-circle intersections
  for (let i = 0; i < radialSpecs.length; i++) {
    for (let j = i + 1; j < radialSpecs.length; j++) {
      const c1 = radialSpecs[i];
      const c2 = radialSpecs[j];
      const dx = c2.x - c1.x;
      const dy = c2.y - c1.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-3 && d <= c1.r + c2.r + 50 && d >= Math.abs(c1.r - c2.r) - 50) {
        const clampedD = Math.max(Math.abs(c1.r - c2.r), Math.min(c1.r + c2.r, d));
        const a = (c1.r * c1.r - c2.r * c2.r + clampedD * clampedD) / (2 * clampedD);
        const h = Math.sqrt(Math.max(0, c1.r * c1.r - a * a));
        const px = c1.x + (a * dx) / d;
        const py = c1.y + (a * dy) / d;
        seeds.push({ x: px + (h * -dy) / d, y: py + (h * dx) / d });
        if (h > 1) {
          seeds.push({ x: px - (h * -dy) / d, y: py - (h * dx) / d });
        }
      }
    }
  }

  // Coarse grid over terrain bounding box for robustness (especially rectangular buildings & polygons)
  const gridN = 20;
  const spanX = Math.max(100, bbox.maxX - bbox.minX);
  const spanY = Math.max(100, bbox.maxY - bbox.minY);
  const gridCandidates: Array<{ x: number; y: number; cost: number }> = [];
  for (let ix = 0; ix <= gridN; ix++) {
    const gx = bbox.minX + (spanX * ix) / gridN;
    for (let iy = 0; iy <= gridN; iy++) {
      const gy = bbox.minY + (spanY * iy) / gridN;
      gridCandidates.push({
        x: gx,
        y: gy,
        cost: solveCost(gx, gy, constraints, terrain, subjectHalfW, subjectHalfH),
      });
    }
  }
  gridCandidates.sort((a, b) => a.cost - b.cost);
  for (let i = 0; i < Math.min(16, gridCandidates.length); i++) {
    seeds.push({ x: gridCandidates[i].x, y: gridCandidates[i].y });
  }

  // Refine and deduplicate
  const refinedRaw: Array<{ x: number; y: number; cost: number }> = [];
  for (const s of seeds) {
    refinedRaw.push(refineCandidate(s.x, s.y, constraints, terrain, subjectHalfW, subjectHalfH));
  }
  refinedRaw.sort((a, b) => a.cost - b.cost);

  const clusters: Array<{ x: number; y: number; cost: number }> = [];
  for (const r of refinedRaw) {
    if (!clusters.some((cl) => Math.hypot(cl.x - r.x, cl.y - r.y) < 18)) {
      clusters.push(r);
    }
  }

  const candidates = clusters.slice(0, 6).map(buildCandidate);
  const validInside = candidates.filter((c) => c.insideTerrain && c.maxErrorCm <= 25);

  if (validInside.length >= 2) {
    // Check if the best candidate is clearly superior to the 2nd (e.g., 3rd constraint broke the tie)
    const sortedAmbiguous = anchorHint
      ? [...validInside].sort((a, b) => {
          if (Math.abs(a.maxErrorCm - b.maxErrorCm) <= 4) {
            return Math.hypot(a.x - anchorHint.x, a.y - anchorHint.y) - Math.hypot(b.x - anchorHint.x, b.y - anchorHint.y);
          }
          return a.maxErrorCm - b.maxErrorCm;
        })
      : validInside;
    const first = sortedAmbiguous[0];
    const second = sortedAmbiguous[1];
    if (second.maxErrorCm <= Math.max(12, first.maxErrorCm + 8)) {
      return {
        status: 'ambiguous',
        message: '2 positions possibles dans le terrain correspondent à vos cotes sûres. Choisissez A ou B (ou ajoutez une cote sûre supplémentaire).',
        best: first,
        candidates: [first, second],
      };
    }
  }

  if (validInside.length >= 1) {
    const best = validInside[0];
    return {
      status: 'solved',
      message:
        best.maxErrorCm <= 2
          ? 'Position exacte déterminée avec précision (autres cotes recalculées).'
          : `Position calculée (écart max de ${best.maxErrorCm} cm entre vos cotes sûres).`,
      best,
      candidates: [best],
    };
  }

  const bestAny = candidates[0] || null;
  if (bestAny && bestAny.maxErrorCm <= 25 && !bestAny.insideTerrain) {
    return {
      status: 'conflict',
      message: 'La position calculée sort des limites du terrain. Vérifiez une des cotes saisies.',
      best: bestAny,
      candidates: [bestAny],
    };
  }

  return {
    status: 'conflict',
    message: bestAny
      ? `Vos cotes sûres présentent un écart de ${bestAny.maxErrorCm} cm (vérifiez les mesures en rouge).`
      : 'Impossible de trouver une position cohérente avec ces cotes.',
    best: bestAny,
    candidates: bestAny ? [bestAny] : [],
  };
}

export interface TreeFullSurvey {
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  borders: { left: number; right: number; top: number; bottom: number };
  structures: Array<{
    id: string;
    name: string;
    isLandmark: boolean;
    edgeDistCm: number;
    centerDistCm: number;
    targetX: number;
    targetY: number;
  }>;
  trees: Array<{
    id: string;
    name: string;
    x: number;
    y: number;
    centerDistCm: number;
    edgeGapCm: number;
    isOverlapping: boolean;
  }>;
}

export function computeTreeFullSurvey(
  cmX: number,
  cmY: number,
  radiusCm: number,
  terrain: TerrainGeometry,
  placedTrees: any[],
  structures: any[],
  encyclopedia?: any[],
  excludeTreeId?: string,
  config?: any[]
): TreeFullSurvey {
  const bounds = getTerrainBoundsAt(cmX, cmY, terrain);
  const borders = {
    left: Math.round(cmX - bounds.minX),
    right: Math.round(bounds.maxX - cmX),
    top: Math.round(cmY - bounds.minY),
    bottom: Math.round(bounds.maxY - cmY),
  };

  const structList: TreeFullSurvey['structures'] = [];
  (structures || []).forEach((s) => {
    const pos = s.positions?.[0];
    if (!pos || pos.x === undefined || pos.y === undefined) return;
    const sx = Number(pos.x);
    const sy = Number(pos.y);
    const w = Number(s.width) || 200;
    const h = Number(s.height) || 200;
    const rot = Number(s.rotation) || 0;
    const isLandmark = s.type === 'landmark';
    const mode = isLandmark ? 'center' : 'edge';
    const shapePts = Array.isArray(s.shapePoints) && s.shapePoints.length >= 3 ? s.shapePoints : undefined;
    const edgeDistCm = Math.round(
      getStructureDistanceFromPoint(cmX, cmY, sx, sy, w, h, mode, rot, shapePts)
    );
    const targetPt = getNearestPointOnStructureEdge(cmX, cmY, sx, sy, w, h, mode, rot, shapePts);
    const centerDistCm = Math.round(Math.hypot(cmX - sx, cmY - sy));
    structList.push({
      id: s.id,
      name: s.name || 'Repère',
      isLandmark,
      edgeDistCm,
      centerDistCm,
      targetX: targetPt.x,
      targetY: targetPt.y,
    });
  });
  structList.sort((a, b) => a.edgeDistCm - b.edgeDistCm);

  const treeList: TreeFullSurvey['trees'] = [];
  (placedTrees || []).forEach((t) => {
    if (t.id === excludeTreeId || t.positionX === undefined || t.positionY === undefined) return;
    const tx = Number(t.positionX);
    const ty = Number(t.positionY);
    const centerDistCm = Math.round(Math.hypot(cmX - tx, cmY - ty));
    const tRadius = getTreeRadiusCm(t, encyclopedia, config, placedTrees);
    const edgeGapCm = Math.round(centerDistCm - tRadius - radiusCm);
    treeList.push({
      id: t.id,
      name: t.variety ? `${t.species} (${t.variety})` : t.species || 'Arbre',
      x: tx,
      y: ty,
      centerDistCm,
      edgeGapCm,
      isOverlapping: edgeGapCm < 0,
    });
  });
  treeList.sort((a, b) => a.centerDistCm - b.centerDistCm);

  return {
    bounds,
    borders,
    structures: structList.slice(0, 4),
    trees: treeList.slice(0, 5),
  };
}

export interface CoteCalloutInput {
  id: string;
  kind: 'border' | 'struct' | 'tree';
  anchorX: number;
  anchorY: number;
  preferX: number;
  preferY: number;
  label: string;
  widthPx: number;
  heightPx: number;
  color: string;
  isOverlapping?: boolean;
}

export interface CoteCalloutPlaced extends CoteCalloutInput {
  labelX: number;
  labelY: number;
  needsLeader: boolean;
}

export interface ObstacleBoxPx {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rectOverlapArea(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  pad = 0
): number {
  const ox = Math.max(0, Math.min(ax + aw / 2 + pad, bx + bw / 2 + pad) - Math.max(ax - aw / 2 - pad, bx - bw / 2 - pad));
  const oy = Math.max(0, Math.min(ay + ah / 2 + pad, by + bh / 2 + pad) - Math.max(ay - ah / 2 - pad, by - bh / 2 - pad));
  return ox * oy;
}

export function computeDeportedCoteLabels(
  items: CoteCalloutInput[],
  obstacles: ObstacleBoxPx[],
  originPx: { x: number; y: number },
  canvasWpx: number,
  canvasHpx: number
): CoteCalloutPlaced[] {
  const sorted = [...items].sort((a, b) => {
    const order = { border: 0, struct: 1, tree: 2 };
    return order[a.kind] - order[b.kind];
  });

  const placedBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
  const results: CoteCalloutPlaced[] = [];
  const edgePad = 10;

  for (const item of sorted) {
    const minCx = Math.min(canvasWpx - edgePad, item.widthPx / 2 + edgePad);
    const maxCx = Math.max(minCx, canvasWpx - item.widthPx / 2 - edgePad);
    const minCy = Math.min(canvasHpx - edgePad, item.heightPx / 2 + edgePad);
    const maxCy = Math.max(minCy, canvasHpx - item.heightPx / 2 - edgePad);

    const clampPt = (px: number, py: number) => ({
      x: Math.max(minCx, Math.min(maxCx, px)),
      y: Math.max(minCy, Math.min(maxCy, py)),
    });

    const candidates: Array<{ x: number; y: number }> = [];
    candidates.push(clampPt(item.preferX, item.preferY));

    if (item.kind === 'border') {
      const dx = item.preferX - originPx.x;
      const dy = item.preferY - originPx.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      for (const t of [0.85, 0.7, 0.55, 0.35, 1.0]) {
        const bx = originPx.x + dx * t;
        const by = originPx.y + dy * t;
        for (const perp of [0, 22, -22, 44, -44, 68, -68]) {
          candidates.push(clampPt(bx + px * perp, by + py * perp));
        }
      }
    } else {
      const dx = item.anchorX - originPx.x;
      const dy = item.anchorY - originPx.y;
      const baseAngle = Math.atan2(dy, dx);
      const dists = [0, 48, 90, 135, 185, 240, 300];
      const angles = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.57, -1.57, 2.1, -2.1, 2.6, -2.6, Math.PI];

      for (const r of dists) {
        if (r === 0) {
          candidates.push(clampPt(item.anchorX, item.anchorY));
          continue;
        }
        for (const aOff of angles) {
          const ang = baseAngle + aOff;
          candidates.push(
            clampPt(item.anchorX + Math.cos(ang) * r, item.anchorY + Math.sin(ang) * r)
          );
        }
      }
    }

    let bestPt = candidates[0];
    let bestScore = Number.POSITIVE_INFINITY;

    for (const cand of candidates) {
      let score = 0;

      // Avoid overlapping previously placed labels
      for (const pb of placedBoxes) {
        const area = rectOverlapArea(
          cand.x,
          cand.y,
          item.widthPx,
          item.heightPx,
          pb.x,
          pb.y,
          pb.w,
          pb.h,
          6
        );
        if (area > 0) score += 200000 + area * 100;
      }

      // Avoid overlapping trees and fixed structures
      for (const ob of obstacles) {
        const area = rectOverlapArea(
          cand.x,
          cand.y,
          item.widthPx,
          item.heightPx,
          ob.x,
          ob.y,
          ob.w,
          ob.h,
          5
        );
        if (area > 0) score += 15000 + area * 20;
      }

      // Prefer staying reasonably close to preferred point / anchor
      score += Math.hypot(cand.x - item.preferX, cand.y - item.preferY) * 1.1;
      score += Math.hypot(cand.x - item.anchorX, cand.y - item.anchorY) * 0.4;

      if (score < bestScore) {
        bestScore = score;
        bestPt = cand;
      }
    }

    placedBoxes.push({ x: bestPt.x, y: bestPt.y, w: item.widthPx, h: item.heightPx });
    results.push({
      ...item,
      labelX: Math.round(bestPt.x),
      labelY: Math.round(bestPt.y),
      needsLeader: Math.hypot(bestPt.x - item.anchorX, bestPt.y - item.anchorY) > 18,
    });
  }

  return results;
}


