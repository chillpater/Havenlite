import { getUnitOccupiedTiles } from './footprints';
import {
  BASE_MOVE_AP_COST,
  findPath,
  getReachableTiles,
  getTile,
  manhattanDistance,
  posKey,
} from './grid';
import { getDirectionalCover, hasLineOfSight } from './los';
import { PICKUP_DOWNED_AP_COST } from './objectives';
import { BURST_AP_THRESHOLD, type CombatUnit, type GridPos, type MapState } from './types';

export type AiDecision =
  | { type: 'move'; path: GridPos[]; apCost: number }
  | { type: 'attack'; targetId: string; apCost: number }
  | { type: 'pickup'; targetId: string; apCost: number }
  | { type: 'escape' }
  | { type: 'end_turn' };

export interface AiTurnContext {
  attackApCost?: number;
  attackRange?: number;
  /** Optional priority target ID designated by an intelligent leader of the same family. */
  leaderFocusTargetId?: string | undefined;
}

function buildBlockedSet(allUnits: readonly CombatUnit[], selfId: string): Set<string> {
  const blocked = new Set<string>();
  for (const u of allUnits) {
    if (u.id === selfId) continue;
    if (u.hp > 0 && !u.downed) {
      for (const occ of getUnitOccupiedTiles(u)) {
        blocked.add(posKey(occ));
      }
    }
  }
  return blocked;
}

function findEscapeTiles(map: MapState): GridPos[] {
  const out: GridPos[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (getTile(map, { x, y })?.kind === 'escape') {
        out.push({ x, y });
      }
    }
  }
  return out;
}

/**
 * Selects a priority target for an intelligent `leader` unit (lowest HP reachable hostile),
 * which minions of the same family can coordinate on.
 */
export function selectLeaderFocusTarget(
  leader: CombatUnit,
  allUnits: readonly CombatUnit[],
): string | undefined {
  const hostiles = allUnits.filter(
    (u) => (u.faction === 'player' || u.faction === 'summon') && u.hp > 0 && !u.downed,
  );
  if (hostiles.length === 0) return undefined;

  hostiles.sort((a, b) => {
    if (a.hp !== b.hp) return a.hp - b.hp;
    const da = manhattanDistance(leader.pos, a.pos);
    const db = manhattanDistance(leader.pos, b.pos);
    return da !== db ? da - db : a.id.localeCompare(b.id);
  });

  return hostiles[0]?.id;
}

/**
 * Role-based tactical AI controller supporting:
 * - `snatcher`: abducts downed villagers and sprints to `escape` tiles
 * - `ranged` / `caster`: seeks directional cover with LOS at range
 * - `leader` / `minion`: coordinates focus fire on the leader's designated target
 * - `brute` / `boss`: closes distance aggressively and attacks in melee
 * Respects 100-AP economy and Intelligence-Driven Burst (low-intelligence enemies stay ≤50 AP;
 * Leaders, Fiends, Aberrations, and Bosses with `canBurst` may Burst past 50 AP).
 */
export function decideAiAction(
  map: MapState,
  unit: CombatUnit,
  allUnits: readonly CombatUnit[],
  ctx?: AiTurnContext,
): AiDecision {
  if (unit.hp <= 0 || unit.downed || unit.apRemaining < BASE_MOVE_AP_COST) {
    return { type: 'end_turn' };
  }

  // Intelligence-Driven Burst: low-intelligence monsters stop at the 50-AP threshold
  if (!unit.canBurst && unit.apSpentThisTurn >= BURST_AP_THRESHOLD) {
    return { type: 'end_turn' };
  }

  const role = unit.role ?? 'brute';
  const attackApCost = ctx?.attackApCost ?? (role === 'ranged' || role === 'caster' ? 30 : 25);
  const attackRange = ctx?.attackRange ?? (role === 'ranged' || role === 'caster' ? 5 : 1);
  const blocked = buildBlockedSet(allUnits, unit.id);

  // 1. Snatcher carrying a victim: sprint to nearest escape tile!
  if (unit.carryingUnitId) {
    if (getTile(map, unit.pos)?.kind === 'escape') {
      return { type: 'escape' };
    }
    const escapes = findEscapeTiles(map);
    let bestEscapePath: { path: GridPos[]; totalApCost: number } | null = null;
    for (const esc of escapes) {
      const res = findPath(map, unit.pos, esc, { blockedKeys: blocked });
      if (res && (!bestEscapePath || res.totalApCost < bestEscapePath.totalApCost)) {
        bestEscapePath = res;
      }
    }
    if (bestEscapePath && bestEscapePath.path.length > 0) {
      // Take as many steps as affordable within AP remaining (willing to Burst to escape).
      const partial: GridPos[] = [];
      let spent = 0;
      for (const step of bestEscapePath.path) {
        const tile = getTile(map, step);
        const stepCost =
          tile && (tile.kind === 'miasma' || tile.miasmaIntensity > 0)
            ? BASE_MOVE_AP_COST + 2
            : BASE_MOVE_AP_COST;
        if (spent + stepCost > unit.apRemaining) break;
        partial.push(step);
        spent += stepCost;
      }
      if (partial.length > 0) {
        return { type: 'move', path: partial, apCost: spent };
      }
    }
    return { type: 'end_turn' };
  }

  // 2. Snatcher looking for a downed victim to abduct
  if (role === 'snatcher') {
    const downedVictims = allUnits.filter(
      (u) => (u.faction === 'player' || u.faction === 'npc') && u.downed,
    );
    downedVictims.sort(
      (a, b) => manhattanDistance(unit.pos, a.pos) - manhattanDistance(unit.pos, b.pos),
    );
    const victim = downedVictims[0];
    if (victim) {
      const dist = manhattanDistance(unit.pos, victim.pos);
      if (dist <= 1 && unit.apRemaining >= PICKUP_DOWNED_AP_COST) {
        return { type: 'pickup', targetId: victim.id, apCost: PICKUP_DOWNED_AP_COST };
      }
      // Move toward an adjacent tile of the downed victim
      const pathToVictim = findPath(map, unit.pos, victim.pos, { blockedKeys: blocked });
      if (pathToVictim && pathToVictim.path.length > 1) {
        const approach = pathToVictim.path.slice(0, -1);
        const partial: GridPos[] = [];
        let spent = 0;
        for (const step of approach) {
          const stepCost = BASE_MOVE_AP_COST;
          if (spent + stepCost > unit.apRemaining) break;
          partial.push(step);
          spent += stepCost;
        }
        if (partial.length > 0) {
          return { type: 'move', path: partial, apCost: spent };
        }
      }
    }
  }

  // 3. Identify hostile targets (prioritizing leaderFocusTargetId for minions)
  const hostiles = allUnits.filter(
    (u) =>
      (u.faction === 'player' ||
        u.faction === 'summon' ||
        (role === 'snatcher' && u.faction === 'npc')) &&
      u.hp > 0 &&
      !u.downed,
  );
  if (hostiles.length === 0) return { type: 'end_turn' };

  const leaderTarget =
    role === 'minion' && ctx?.leaderFocusTargetId
      ? hostiles.find((h) => h.id === ctx.leaderFocusTargetId)
      : undefined;

  hostiles.sort((a, b) => {
    if (leaderTarget) {
      if (a.id === leaderTarget.id) return -1;
      if (b.id === leaderTarget.id) return 1;
    }
    const da = manhattanDistance(unit.pos, a.pos);
    const db = manhattanDistance(unit.pos, b.pos);
    return da !== db ? da - db : a.hp - b.hp;
  });

  const primaryTarget = hostiles[0];
  if (!primaryTarget) return { type: 'end_turn' };

  const canAttackTarget = (from: GridPos, target: CombatUnit): boolean => {
    const d = manhattanDistance(from, target.pos);
    if (d > attackRange) return false;
    return d <= 1 || hasLineOfSight(map, from, target.pos);
  };

  // 4. Ranged / Caster: seek directional cover with LOS before firing if currently exposed
  if (role === 'ranged' || role === 'caster') {
    const currentCover = getDirectionalCover(map, primaryTarget.pos, unit.pos);
    const canFireNow = unit.apRemaining >= attackApCost && canAttackTarget(unit.pos, primaryTarget);

    if (canFireNow && currentCover !== 'none') {
      return { type: 'attack', targetId: primaryTarget.id, apCost: attackApCost };
    }

    // Look for a better cover tile within movement budget that still leaves AP to fire
    const moveBudget = Math.max(0, unit.apRemaining - attackApCost);
    if (moveBudget >= BASE_MOVE_AP_COST) {
      const reachable = getReachableTiles(map, unit.pos, moveBudget, blocked);
      let bestTile: { pos: GridPos; score: number } | null = null;
      for (const entry of reachable.values()) {
        if (!canAttackTarget(entry.pos, primaryTarget)) continue;
        const cov = getDirectionalCover(map, primaryTarget.pos, entry.pos);
        // If we can already fire from here, only spend AP moving to a tile that actually grants cover.
        if (canFireNow && cov === 'none') continue;
        const covScore = cov === 'full' ? 40 : cov === 'half' ? 20 : 0;
        const distScore = manhattanDistance(entry.pos, primaryTarget.pos) * 2;
        const score = covScore + distScore - entry.apCost * 0.2;
        if (!bestTile || score > bestTile.score) {
          bestTile = { pos: entry.pos, score };
        }
      }
      if (bestTile && (currentCover === 'none' || !canFireNow)) {
        const movePath = findPath(map, unit.pos, bestTile.pos, { blockedKeys: blocked });
        if (movePath && movePath.path.length > 0) {
          return { type: 'move', path: movePath.path, apCost: movePath.totalApCost };
        }
      }
    }

    if (canFireNow) {
      return { type: 'attack', targetId: primaryTarget.id, apCost: attackApCost };
    }
  }

  // 5. Direct attack if already in range & LOS
  if (unit.apRemaining >= attackApCost && canAttackTarget(unit.pos, primaryTarget)) {
    // Avoid entering Burst for a second swing unless it can finish the target or we haven't acted yet
    const wouldBurst = unit.apSpentThisTurn + attackApCost > BURST_AP_THRESHOLD;
    if (!wouldBurst || unit.apSpentThisTurn === 0 || primaryTarget.hp <= 10) {
      return { type: 'attack', targetId: primaryTarget.id, apCost: attackApCost };
    }
    return { type: 'end_turn' };
  }

  // 6. Close distance toward primary target without needlessly Burning past 50 AP if already moved
  const softMoveCap =
    unit.apSpentThisTurn === 0
      ? Math.min(unit.apRemaining, BURST_AP_THRESHOLD)
      : Math.max(0, BURST_AP_THRESHOLD - unit.apSpentThisTurn);

  if (softMoveCap < BASE_MOVE_AP_COST) {
    return { type: 'end_turn' };
  }

  // Find shortest path to any walkable tile adjacent to primaryTarget
  const adjCandidates: GridPos[] = [
    { x: primaryTarget.pos.x + 1, y: primaryTarget.pos.y },
    { x: primaryTarget.pos.x - 1, y: primaryTarget.pos.y },
    { x: primaryTarget.pos.x, y: primaryTarget.pos.y + 1 },
    { x: primaryTarget.pos.x, y: primaryTarget.pos.y - 1 },
  ];

  let bestApproach: { path: GridPos[]; totalApCost: number } | null = null;
  for (const adj of adjCandidates) {
    const res = findPath(map, unit.pos, adj, { blockedKeys: blocked });
    if (res && (!bestApproach || res.totalApCost < bestApproach.totalApCost)) {
      bestApproach = res;
    }
  }

  if (bestApproach && bestApproach.path.length > 0) {
    const partial: GridPos[] = [];
    let spent = 0;
    for (const step of bestApproach.path) {
      const tile = getTile(map, step);
      const stepCost =
        tile && (tile.kind === 'miasma' || tile.miasmaIntensity > 0)
          ? BASE_MOVE_AP_COST + 2
          : BASE_MOVE_AP_COST;
      if (spent + stepCost > softMoveCap) break;
      partial.push(step);
      spent += stepCost;
    }
    if (partial.length > 0) {
      return { type: 'move', path: partial, apCost: spent };
    }
  }

  return { type: 'end_turn' };
}
