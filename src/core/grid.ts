import type { GridPos, MapState, Tile, TileEffectKind, TileKind } from './types';

/** Default movement cost per orthogonal tile in the 100-AP economy. */
export const BASE_MOVE_AP_COST = 10;

export const CARDINAL_DIRS: readonly GridPos[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export function posKey(pos: GridPos): string {
  return `${pos.x},${pos.y}`;
}

export function samePos(a: GridPos, b: GridPos): boolean {
  return a.x === b.x && a.y === b.y;
}

export function manhattanDistance(a: GridPos, b: GridPos): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function inBounds(map: MapState, pos: GridPos): boolean {
  return pos.x >= 0 && pos.y >= 0 && pos.x < map.width && pos.y < map.height;
}

export function getTile(map: MapState, pos: GridPos): Tile | undefined {
  if (!inBounds(map, pos)) return undefined;
  return map.tiles[pos.y]?.[pos.x];
}

export function isTileWalkableKind(kind: TileKind): boolean {
  return kind !== 'wall' && kind !== 'full_cover' && kind !== 'half_cover';
}

export function addTileEffect(
  map: MapState,
  pos: GridPos,
  kind: TileEffectKind,
  remainingTurns = 3,
): void {
  if (!inBounds(map, pos)) return;
  if (!map.tileEffects) map.tileEffects = {};
  const key = posKey(pos);
  const existing = (map.tileEffects[key] ?? []).filter((e) => e.kind !== kind);
  map.tileEffects[key] = [...existing, { kind, remainingTurns }];
}

export function hasTileEffect(map: MapState, pos: GridPos, kind: TileEffectKind): boolean {
  const list = map.tileEffects?.[posKey(pos)];
  if (!list) return false;
  return list.some((e) => e.kind === kind && e.remainingTurns > 0);
}

export function getMoveCostForTile(tile: Tile): number {
  // Miasma tiles are walkable but slightly heavier to wade through (12 AP vs 10 AP).
  if (tile.kind === 'miasma' || tile.miasmaIntensity > 0) {
    return BASE_MOVE_AP_COST + 2;
  }
  return BASE_MOVE_AP_COST;
}

/**
 * Computes AP cost for a single step `from -> to`.
 * Trip Vine potions double movement AP cost when moving INTO OR OUT OF an affected square.
 */
export function getMoveCostForStep(map: MapState, from: GridPos, to: GridPos): number {
  const toTile = getTile(map, to);
  if (!toTile) return BASE_MOVE_AP_COST;
  const base = getMoveCostForTile(toTile);
  if (hasTileEffect(map, from, 'trip_vine') || hasTileEffect(map, to, 'trip_vine')) {
    return base * 2;
  }
  return base;
}

export function isWalkable(
  map: MapState,
  pos: GridPos,
  blockedKeys?: ReadonlySet<string>,
): boolean {
  const tile = getTile(map, pos);
  if (!tile || !isTileWalkableKind(tile.kind)) return false;
  if (blockedKeys?.has(posKey(pos))) return false;
  return true;
}

export interface PathResult {
  /** Sequence of tiles from start (exclusive) to goal (inclusive). */
  path: GridPos[];
  /** Total AP required to traverse `path`. */
  totalApCost: number;
}

/**
 * A* pathfinding on a 4-way tactical grid using exact 100-AP tile movement costs.
 * Returns null if `goal` is unreachable or exceeds `maxApCost` (when provided).
 */
export function findPath(
  map: MapState,
  start: GridPos,
  goal: GridPos,
  options?: {
    blockedKeys?: ReadonlySet<string>;
    maxApCost?: number;
  },
): PathResult | null {
  if (!inBounds(map, start) || !inBounds(map, goal)) return null;
  if (samePos(start, goal)) return { path: [], totalApCost: 0 };

  const blocked = options?.blockedKeys;
  if (!isWalkable(map, goal, blocked)) return null;

  const startKey = posKey(start);
  const goalKey = posKey(goal);

  const openSet = new Set<string>([startKey]);
  const posByKey = new Map<string, GridPos>([[startKey, start]]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const fScore = new Map<string, number>([
    [startKey, manhattanDistance(start, goal) * BASE_MOVE_AP_COST],
  ]);

  while (openSet.size > 0) {
    // Pick node in openSet with lowest fScore (deterministic tie-break by key).
    let currentKey: string | null = null;
    let bestF = Infinity;
    for (const key of openSet) {
      const f = fScore.get(key) ?? Infinity;
      if (f < bestF || (f === bestF && currentKey !== null && key < currentKey)) {
        bestF = f;
        currentKey = key;
      }
    }

    if (currentKey === null) break;
    if (currentKey === goalKey) {
      const totalApCost = gScore.get(goalKey) ?? 0;
      if (options?.maxApCost !== undefined && totalApCost > options.maxApCost) {
        return null;
      }
      const reversed: GridPos[] = [];
      let cursor: string | undefined = goalKey;
      while (cursor !== undefined && cursor !== startKey) {
        const p = posByKey.get(cursor);
        if (p) reversed.push(p);
        cursor = cameFrom.get(cursor);
      }
      reversed.reverse();
      return { path: reversed, totalApCost };
    }

    openSet.delete(currentKey);
    const currentPos = posByKey.get(currentKey);
    const currentG = gScore.get(currentKey) ?? Infinity;
    if (!currentPos) continue;

    for (const dir of CARDINAL_DIRS) {
      const nextPos: GridPos = { x: currentPos.x + dir.x, y: currentPos.y + dir.y };
      const nextTile = getTile(map, nextPos);
      if (!nextTile || !isTileWalkableKind(nextTile.kind)) continue;

      const nextKey = posKey(nextPos);
      if (blocked?.has(nextKey)) continue;

      const stepCost = getMoveCostForStep(map, currentPos, nextPos);
      const tentativeG = currentG + stepCost;
      if (options?.maxApCost !== undefined && tentativeG > options.maxApCost) continue;

      if (tentativeG < (gScore.get(nextKey) ?? Infinity)) {
        posByKey.set(nextKey, nextPos);
        cameFrom.set(nextKey, currentKey);
        gScore.set(nextKey, tentativeG);
        fScore.set(nextKey, tentativeG + manhattanDistance(nextPos, goal) * BASE_MOVE_AP_COST);
        openSet.add(nextKey);
      }
    }
  }

  return null;
}

export interface ReachableTile {
  pos: GridPos;
  apCost: number;
}

/**
 * Dijkstra flood-fill returning all tiles reachable from `start` within `maxApCost`,
 * keyed by `posKey(pos)`. Excludes the starting tile.
 */
export function getReachableTiles(
  map: MapState,
  start: GridPos,
  maxApCost: number,
  blockedKeys?: ReadonlySet<string>,
): Map<string, ReachableTile> {
  const result = new Map<string, ReachableTile>();
  if (!inBounds(map, start) || maxApCost <= 0) return result;

  const startKey = posKey(start);
  const bestCost = new Map<string, number>([[startKey, 0]]);
  const queue: Array<{ pos: GridPos; cost: number }> = [{ pos: start, cost: 0 }];

  while (queue.length > 0) {
    // Small tactical maps: sort/extract lowest cost for exact Dijkstra ordering.
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i++) {
      const curr = queue[i];
      const best = queue[bestIdx];
      if (curr && best && curr.cost < best.cost) {
        bestIdx = i;
      }
    }
    const [current] = queue.splice(bestIdx, 1);
    if (!current) continue;

    const currentKey = posKey(current.pos);
    if (current.cost > (bestCost.get(currentKey) ?? Infinity)) continue;

    for (const dir of CARDINAL_DIRS) {
      const nextPos: GridPos = { x: current.pos.x + dir.x, y: current.pos.y + dir.y };
      const nextTile = getTile(map, nextPos);
      if (!nextTile || !isTileWalkableKind(nextTile.kind)) continue;

      const nextKey = posKey(nextPos);
      if (blockedKeys?.has(nextKey)) continue;

      const nextCost = current.cost + getMoveCostForStep(map, current.pos, nextPos);
      if (nextCost > maxApCost) continue;

      if (nextCost < (bestCost.get(nextKey) ?? Infinity)) {
        bestCost.set(nextKey, nextCost);
        result.set(nextKey, { pos: nextPos, apCost: nextCost });
        queue.push({ pos: nextPos, cost: nextCost });
      }
    }
  }

  return result;
}

/** Helper to construct a clean open floor MapState (useful in tests and procgen). */
export function createEmptyMap(width: number, height: number): MapState {
  const tiles: Tile[][] = [];
  for (let y = 0; y < height; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < width; x++) {
      row.push({ x, y, kind: 'floor', fog: 'unseen', miasmaIntensity: 0 });
    }
    tiles.push(row);
  }
  return { width, height, tiles, objects: [] };
}

/** Safely mutates a tile in bounds with a partial patch. */
export function setTile(
  map: MapState,
  pos: GridPos,
  patch: Partial<Pick<Tile, 'kind' | 'fog' | 'miasmaIntensity'>>,
): void {
  const tile = getTile(map, pos);
  if (!tile) return;
  if (patch.kind !== undefined) tile.kind = patch.kind;
  if (patch.fog !== undefined) tile.fog = patch.fog;
  if (patch.miasmaIntensity !== undefined) tile.miasmaIntensity = patch.miasmaIntensity;
}
