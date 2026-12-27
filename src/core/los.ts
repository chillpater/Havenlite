import { CARDINAL_DIRS, getTile, inBounds } from './grid';
import type { GridPos, MapState, TileKind } from './types';

export type CoverLevel = 'none' | 'half' | 'full';

/** Defense/evade bonus granted by directional cover. */
export const COVER_DEFENSE_BONUS: Readonly<Record<CoverLevel, number>> = {
  none: 0,
  half: 20,
  full: 40,
};

export function blocksLineOfSight(kind: TileKind): boolean {
  return kind === 'wall' || kind === 'full_cover';
}

/**
 * Supercover Bresenham line of sight between `from` and `to`.
 * Intermediate tiles that block LOS (`wall`, `full_cover`) obstruct sight.
 * The origin and target tiles themselves do not block LOS to each other.
 */
export function hasLineOfSight(map: MapState, from: GridPos, to: GridPos): boolean {
  if (!inBounds(map, from) || !inBounds(map, to)) return false;
  if (from.x === to.x && from.y === to.y) return true;

  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (x0 !== x1 || y0 !== y1) {
    const e2 = err * 2;
    const prevX = x0;
    const prevY = y0;

    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }

    // For diagonal steps, prevent peeking through touching corner walls.
    if (x0 !== prevX && y0 !== prevY) {
      const sideA = getTile(map, { x: x0, y: prevY });
      const sideB = getTile(map, { x: prevX, y: y0 });
      if (sideA && sideB && blocksLineOfSight(sideA.kind) && blocksLineOfSight(sideB.kind)) {
        return false;
      }
    }

    // Check if we reached target.
    if (x0 === x1 && y0 === y1) return true;

    const tile = getTile(map, { x: x0, y: y0 });
    if (!tile || blocksLineOfSight(tile.kind)) {
      return false;
    }
  }

  return true;
}

/**
 * Directional cover for `defender` against an attack coming from `attacker`.
 * Inspects adjacent cardinal cover tiles on the side(s) facing the attacker.
 * Adjacent melee attacks (Manhattan distance <= 1) ignore cover.
 */
export function getDirectionalCover(
  map: MapState,
  attacker: GridPos,
  defender: GridPos,
): CoverLevel {
  const dx = attacker.x - defender.x;
  const dy = attacker.y - defender.y;
  if (Math.abs(dx) + Math.abs(dy) <= 1) return 'none';

  let best: CoverLevel = 'none';

  for (const dir of CARDINAL_DIRS) {
    // Only consider cover tiles lying on a cardinal side toward the attacker.
    const facesAttacker =
      (dir.x !== 0 && Math.sign(dx) === dir.x) || (dir.y !== 0 && Math.sign(dy) === dir.y);
    if (!facesAttacker) continue;

    const adjTile = getTile(map, { x: defender.x + dir.x, y: defender.y + dir.y });
    if (!adjTile) continue;

    if (adjTile.kind === 'full_cover' || adjTile.kind === 'wall') {
      return 'full';
    }
    if (adjTile.kind === 'half_cover') {
      best = 'half';
    }
  }

  return best;
}

export interface MiasmaTickResult {
  inMiasma: boolean;
  damage: number;
  appliesBurn: boolean;
}

/**
 * Computes end-of-turn miasma hazard damage for a unit standing on `pos`,
 * mitigated by the unit's `resolve` stat.
 */
export function evaluateMiasmaTick(
  map: MapState,
  pos: GridPos,
  resolveStat: number,
): MiasmaTickResult {
  const tile = getTile(map, pos);
  if (!tile || (tile.kind !== 'miasma' && tile.miasmaIntensity <= 0)) {
    return { inMiasma: false, damage: 0, appliesBurn: false };
  }

  const intensity = Math.max(1, tile.miasmaIntensity);
  const rawDamage = intensity * 4;
  // Each 2 points of Resolve reduces miasma damage by 1 (minimum 1 damage).
  const mitigated = Math.max(1, rawDamage - Math.floor(Math.max(0, resolveStat) / 2));

  return {
    inMiasma: true,
    damage: mitigated,
    appliesBurn: intensity >= 2,
  };
}
