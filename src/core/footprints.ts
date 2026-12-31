import { getTile, isTileWalkableKind, manhattanDistance, posKey, samePos } from './grid';
import type {
  CombatUnit,
  CorpseMarker,
  FootprintShape,
  GridPos,
  MapState,
  OozeCell,
  Tile,
} from './types';

function isTilePassable(tile: Tile): boolean {
  return isTileWalkableKind(tile.kind);
}

const CARDINAL_DIRS: readonly GridPos[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

const FOOTPRINT_OFFSETS: Readonly<
  Record<Exclude<FootprintShape, 'amorphous'>, readonly GridPos[]>
> = {
  '1x1': [{ x: 0, y: 0 }],
  '1x2': [
    { x: 0, y: 0 },
    { x: 0, y: 1 },
  ],
  '2x2': [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
  ],
  '3x3': [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
    { x: 0, y: 2 },
    { x: 1, y: 2 },
    { x: 2, y: 2 },
  ],
  // 4x4 circle = 4x4 minus the 4 outer corners (12 tiles)
  '4x4_circle': [
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
    { x: 1, y: 1 },
    { x: 2, y: 1 },
    { x: 3, y: 1 },
    { x: 0, y: 2 },
    { x: 1, y: 2 },
    { x: 2, y: 2 },
    { x: 3, y: 2 },
    { x: 1, y: 3 },
    { x: 2, y: 3 },
  ],
};

export function getFootprintOffsets(shape: FootprintShape): readonly GridPos[] {
  if (shape === 'amorphous') return FOOTPRINT_OFFSETS['1x1'];
  return FOOTPRINT_OFFSETS[shape];
}

/** Returns all grid tiles currently occupied by `unit`. */
export function getUnitOccupiedTiles(unit: CombatUnit): GridPos[] {
  if (unit.footprint === 'amorphous' && unit.oozeCells && unit.oozeCells.length > 0) {
    return unit.oozeCells.map((c) => ({ ...c.pos }));
  }
  const offsets = getFootprintOffsets(unit.footprint ?? '1x1');
  return offsets.map((o) => ({ x: unit.pos.x + o.x, y: unit.pos.y + o.y }));
}

/** Finds the living unit occupying `tile` (works for 1x1, 2x2, 3x3, 4x4_circle, and amorphous Oozes). */
export function findUnitAtTile(
  units: readonly CombatUnit[],
  tile: GridPos,
): CombatUnit | undefined {
  return units.find((u) => {
    if (u.hp <= 0 && !u.downed) return false;
    return getUnitOccupiedTiles(u).some((p) => samePos(p, tile));
  });
}

/** Measures nearest occupied tile of `target` from `from` (used for multi-tile range & LOS). */
export function getNearestOccupiedTile(
  from: GridPos,
  target: CombatUnit,
): { pos: GridPos; distance: number } {
  const tiles = getUnitOccupiedTiles(target);
  let best = tiles[0] ?? target.pos;
  let bestDist = manhattanDistance(from, best);
  for (let i = 1; i < tiles.length; i++) {
    const candidate = tiles[i];
    if (!candidate) continue;
    const d = manhattanDistance(from, candidate);
    if (d < bestDist) {
      bestDist = d;
      best = candidate;
    }
  }
  return { pos: best, distance: bestDist };
}

/** True if at least one tile in `tiles` is 4-directionally adjacent to a `'wall'` tile. */
export function touchesWall(map: MapState, tiles: readonly GridPos[]): boolean {
  for (const p of tiles) {
    for (const d of CARDINAL_DIRS) {
      const neighbor = getTile(map, { x: p.x + d.x, y: p.y + d.y });
      if (neighbor?.kind === 'wall') return true;
    }
  }
  return false;
}

/**
 * Pure Choke-Point Physics: verifies that every tile of `shape` anchored at `anchor`
 * is walkable and unblocked, plus enforces `mustTouchWall` for Gelatinous Cubes.
 */
export function canFootprintFitAt(
  map: MapState,
  anchor: GridPos,
  shape: FootprintShape,
  blockedKeys: ReadonlySet<string>,
  options?: { mustTouchWall?: boolean },
): boolean {
  const tiles = getFootprintOffsets(shape).map((o) => ({
    x: anchor.x + o.x,
    y: anchor.y + o.y,
  }));
  for (const t of tiles) {
    const tile = getTile(map, t);
    if (!tile || !isTilePassable(tile)) return false;
    if (blockedKeys.has(posKey(t))) return false;
  }
  if (options?.mustTouchWall && !touchesWall(map, tiles)) {
    return false;
  }
  return true;
}

/** Checks 4-directional contiguity of a set of tiles (invariant for Amorphous Oozes). */
export function isContiguous(tiles: readonly GridPos[]): boolean {
  if (tiles.length <= 1) return true;
  const remaining = new Set(tiles.map(posKey));
  const first = tiles[0];
  if (!first) return true;
  const queue: GridPos[] = [first];
  remaining.delete(posKey(first));

  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) break;
    for (const d of CARDINAL_DIRS) {
      const n = { x: cur.x + d.x, y: cur.y + d.y };
      const key = posKey(n);
      if (remaining.has(key)) {
        remaining.delete(key);
        queue.push(n);
      }
    }
  }
  return remaining.size === 0;
}

function syncOozeTotals(ooze: CombatUnit, cells: OozeCell[]): CombatUnit {
  const totalHp = cells.reduce((sum, c) => sum + c.hp, 0);
  const totalMaxHp = cells.reduce((sum, c) => sum + c.maxHp, 0);
  const first = cells[0];
  return {
    ...ooze,
    pos: first ? { ...first.pos } : { ...ooze.pos },
    oozeCells: cells,
    hp: totalHp,
    maxHp: Math.max(1, totalMaxHp),
  };
}

/**
 * Amorphous Ooze movement:
 * - If 1x1, steps into an adjacent walkable tile.
 * - If >1x1, occupies a neighboring tile (`addPos`) while giving up an edge tile (`dropPos`)
 *   provided the resulting shape remains 4-directionally contiguous.
 */
export function stepAmorphousOoze(
  map: MapState,
  ooze: CombatUnit,
  addPos: GridPos,
  dropPos: GridPos | null,
  blockedKeys: ReadonlySet<string>,
): CombatUnit | null {
  const cells = ooze.oozeCells ?? [{ pos: { ...ooze.pos }, hp: ooze.hp, maxHp: ooze.maxHp }];
  const addTile = getTile(map, addPos);
  if (!addTile || !isTilePassable(addTile) || blockedKeys.has(posKey(addPos))) return null;
  if (cells.some((c) => samePos(c.pos, addPos))) return null;

  // Must be adjacent to at least one existing Ooze square
  if (!cells.some((c) => manhattanDistance(c.pos, addPos) === 1)) return null;

  if (cells.length === 1) {
    const only = cells[0];
    if (!only) return null;
    return syncOozeTotals(ooze, [{ ...only, pos: { ...addPos } }]);
  }

  if (!dropPos) return null;
  const dropIdx = cells.findIndex((c) => samePos(c.pos, dropPos));
  if (dropIdx === -1) return null;
  const dropped = cells[dropIdx];
  if (!dropped) return null;

  const nextCells: OozeCell[] = [
    ...cells.filter((_, idx) => idx !== dropIdx),
    { pos: { ...addPos }, hp: dropped.hp, maxHp: dropped.maxHp },
  ];
  if (!isContiguous(nextCells.map((c) => c.pos))) return null;
  return syncOozeTotals(ooze, nextCells);
}

/**
 * Per-Square Ooze Damage:
 * Applies `damage` to the specific Ooze square at `hitTile` (or nearest square).
 * If that square's HP reaches 0, that square is destroyed and removed from the Ooze.
 */
export function damageOozeAtTile(
  ooze: CombatUnit,
  hitTile: GridPos,
  damage: number,
): { ooze: CombatUnit; squareDestroyed: boolean; killed: boolean } {
  const cells = ooze.oozeCells;
  if (!cells || cells.length === 0) {
    const nextHp = Math.max(0, ooze.hp - damage);
    return { ooze: { ...ooze, hp: nextHp }, squareDestroyed: nextHp === 0, killed: nextHp === 0 };
  }

  let idx = cells.findIndex((c) => samePos(c.pos, hitTile));
  if (idx === -1) {
    // Fallback to nearest cell
    let bestDist = Infinity;
    cells.forEach((c, i) => {
      const d = manhattanDistance(c.pos, hitTile);
      if (d < bestDist) {
        bestDist = d;
        idx = i;
      }
    });
  }

  const targetCell = cells[idx];
  if (!targetCell) {
    return { ooze, squareDestroyed: false, killed: false };
  }

  const nextCellHp = Math.max(0, targetCell.hp - damage);
  const squareDestroyed = nextCellHp === 0;
  const nextCells = squareDestroyed
    ? cells.filter((_, i) => i !== idx)
    : cells.map((c, i) => (i === idx ? { ...c, hp: nextCellHp } : c));

  const updated = syncOozeTotals(ooze, nextCells);
  return {
    ooze: updated,
    squareDestroyed,
    killed: nextCells.length === 0,
  };
}

/**
 * Walkable Corpse Marker creation for slain living monsters (stores original maxHp).
 */
export function spawnCorpseFromUnit(map: MapState, slain: CombatUnit): CorpseMarker | null {
  if (slain.slimeSubspecies || slain.elementalAffinity || slain.undeadKind) return null;
  if (slain.role === 'boss' && slain.family === 'core_mix') return null;

  const corpse: CorpseMarker = {
    id: `corpse-${slain.id}-${Date.now()}`,
    sourceUnitName: slain.name,
    pos: { ...slain.pos },
    originalMaxHp: slain.maxHp,
    remainingHp: slain.maxHp,
  };
  if (slain.templateId) corpse.sourceTemplateId = slain.templateId;
  if (slain.family) corpse.family = slain.family;

  if (!map.corpses) map.corpses = [];
  map.corpses.push(corpse);
  return corpse;
}

/**
 * Ooze Corpse Consumption:
 * - Absorbs up to `ooze.attackDamage` HP per feeding action from an occupied/adjacent corpse
 *   (capped by the corpse's remaining HP pool, which starts at the slain monster's original maxHp).
 * - First heals existing damage across current Ooze squares.
 * - Any overflow starts a new HP bar in a newly grown adjacent walkable square (uncapped growth).
 */
export function feedOozeOnCorpse(
  map: MapState,
  ooze: CombatUnit,
  corpseId: string,
  blockedKeys: ReadonlySet<string>,
  cellMaxHp = 12,
): { ooze: CombatUnit; absorbedHp: number; squaresGrown: number; corpseDepleted: boolean } {
  const corpses = map.corpses ?? [];
  const corpseIdx = corpses.findIndex((c) => c.id === corpseId);
  const corpse = corpses[corpseIdx];
  if (!corpse || corpse.remainingHp <= 0) {
    return { ooze, absorbedHp: 0, squaresGrown: 0, corpseDepleted: false };
  }

  const cells: OozeCell[] = (
    ooze.oozeCells ?? [{ pos: { ...ooze.pos }, hp: ooze.hp, maxHp: ooze.maxHp }]
  ).map((c) => ({ pos: { ...c.pos }, hp: c.hp, maxHp: c.maxHp }));

  // Must be on or adjacent to the corpse
  const canReach = cells.some((c) => manhattanDistance(c.pos, corpse.pos) <= 1);
  if (!canReach) {
    return { ooze, absorbedHp: 0, squaresGrown: 0, corpseDepleted: false };
  }

  const rate = Math.max(1, ooze.attackDamage ?? 6);
  const absorbedHp = Math.min(corpse.remainingHp, rate);
  let pool = absorbedHp;

  // Step 1: Heal existing damaged squares first
  for (const cell of cells) {
    if (pool <= 0) break;
    const missing = cell.maxHp - cell.hp;
    if (missing > 0) {
      const heal = Math.min(missing, pool);
      cell.hp += heal;
      pool -= heal;
    }
  }

  // Step 2: Overflow spills into a new HP bar on a newly grown adjacent walkable square (uncapped)
  let squaresGrown = 0;
  const occupiedKeys = new Set(cells.map((c) => posKey(c.pos)));
  while (pool > 0) {
    // Prefer expanding onto the corpse tile first if not already occupied, else any adjacent walkable tile
    let growPos: GridPos | null = null;
    if (
      !occupiedKeys.has(posKey(corpse.pos)) &&
      !blockedKeys.has(posKey(corpse.pos)) &&
      cells.some((c) => manhattanDistance(c.pos, corpse.pos) === 1)
    ) {
      const ct = getTile(map, corpse.pos);
      if (ct && isTilePassable(ct)) growPos = { ...corpse.pos };
    }

    if (!growPos) {
      outer: for (const cell of cells) {
        for (const d of CARDINAL_DIRS) {
          const cand = { x: cell.pos.x + d.x, y: cell.pos.y + d.y };
          const key = posKey(cand);
          if (occupiedKeys.has(key) || blockedKeys.has(key)) continue;
          const t = getTile(map, cand);
          if (t && isTilePassable(t)) {
            growPos = cand;
            break outer;
          }
        }
      }
    }

    if (!growPos) break;
    const newHp = Math.min(cellMaxHp, pool);
    cells.push({ pos: growPos, hp: newHp, maxHp: cellMaxHp });
    occupiedKeys.add(posKey(growPos));
    pool -= newHp;
    squaresGrown += 1;
  }

  corpse.remainingHp = Math.max(0, corpse.remainingHp - absorbedHp);
  const corpseDepleted = corpse.remainingHp === 0;
  if (corpseDepleted) {
    corpses.splice(corpseIdx, 1);
  }

  return {
    ooze: syncOozeTotals(ooze, cells),
    absorbedHp,
    squaresGrown,
    corpseDepleted,
  };
}
