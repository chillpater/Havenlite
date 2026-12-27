import { getTile } from './grid';
import { hasLineOfSight } from './los';
import type { GridPos, MapState } from './types';

export const BASE_VISION_RADIUS = 6;

export interface VisionObserver {
  id: string;
  pos: GridPos;
  visionRadius: number;
}

export function computeVisionRadius(perceptionStat: number): number {
  return BASE_VISION_RADIUS + Math.floor(Math.max(0, perceptionStat) / 4);
}

/**
 * Recomputes Fog of War in place for `map` based on current squad observers.
 * Previously `visible` tiles demote to `explored`; `unseen` tiles stay `unseen`
 * until sighted via radius + line of sight.
 */
export function recomputeFogOfWar(map: MapState, observers: readonly VisionObserver[]): void {
  for (let y = 0; y < map.height; y++) {
    const row = map.tiles[y];
    if (!row) continue;
    for (let x = 0; x < map.width; x++) {
      const tile = row[x];
      if (tile && tile.fog === 'visible') {
        tile.fog = 'explored';
      }
    }
  }

  for (const obs of observers) {
    const r = Math.max(1, obs.visionRadius);
    const rSq = r * r;
    const minX = Math.max(0, obs.pos.x - r);
    const maxX = Math.min(map.width - 1, obs.pos.x + r);
    const minY = Math.max(0, obs.pos.y - r);
    const maxY = Math.min(map.height - 1, obs.pos.y + r);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - obs.pos.x;
        const dy = y - obs.pos.y;
        if (dx * dx + dy * dy > rSq) continue;

        const target: GridPos = { x, y };
        if (hasLineOfSight(map, obs.pos, target)) {
          const tile = getTile(map, target);
          if (tile) tile.fog = 'visible';
        }
      }
    }
  }

  // Reveal non-trap interactive objects on visible tiles.
  for (const obj of map.objects) {
    if (obj.revealed) continue;
    if (obj.kind === 'trap') continue;
    const tile = getTile(map, obj.pos);
    if (tile?.fog === 'visible') {
      obj.revealed = true;
    }
  }
}

export function isPosVisible(map: MapState, pos: GridPos): boolean {
  return getTile(map, pos)?.fog === 'visible';
}

export interface FogMoveResult {
  /** Final position reached (may be earlier than path end if interrupted). */
  finalPos: GridPos;
  /** Number of steps actually taken along `path`. */
  stepsTaken: number;
  /** True if movement stopped early because a previously unseen enemy was spotted. */
  interruptedByEnemy: boolean;
  /** IDs of newly spotted enemies on the interrupting step. */
  newlySpottedEnemyIds: string[];
}

/**
 * Walks a unit step-by-step along `path`, recomputing Fog of War at each tile.
 * Interrupts movement immediately when any enemy that was previously hidden
 * enters a `visible` tile.
 */
export function advancePathWithFogInterrupt(
  map: MapState,
  startPos: GridPos,
  path: readonly GridPos[],
  movingObserverId: string,
  observers: readonly VisionObserver[],
  enemies: ReadonlyArray<{ id: string; pos: GridPos }>,
): FogMoveResult {
  const mutableObservers = observers.map((o) => ({ ...o, pos: { ...o.pos } }));
  const mover = mutableObservers.find((o) => o.id === movingObserverId);

  const alreadyVisibleEnemies = new Set<string>();
  for (const enemy of enemies) {
    if (isPosVisible(map, enemy.pos)) {
      alreadyVisibleEnemies.add(enemy.id);
    }
  }

  let currentPos: GridPos = { ...startPos };
  let stepsTaken = 0;

  for (const step of path) {
    currentPos = { ...step };
    stepsTaken += 1;
    if (mover) {
      mover.pos = { ...step };
    }
    recomputeFogOfWar(map, mutableObservers);

    const newlySpotted: string[] = [];
    for (const enemy of enemies) {
      if (!alreadyVisibleEnemies.has(enemy.id) && isPosVisible(map, enemy.pos)) {
        newlySpotted.push(enemy.id);
      }
    }

    if (newlySpotted.length > 0) {
      return {
        finalPos: currentPos,
        stepsTaken,
        interruptedByEnemy: true,
        newlySpottedEnemyIds: newlySpotted,
      };
    }
  }

  return {
    finalPos: currentPos,
    stepsTaken,
    interruptedByEnemy: false,
    newlySpottedEnemyIds: [],
  };
}
