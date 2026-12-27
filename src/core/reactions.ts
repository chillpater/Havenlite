import { manhattanDistance } from './grid';
import { hasLineOfSight } from './los';
import type { CombatUnit, GridPos, MapState, ReactionStance, UnitFaction } from './types';

export function areHostile(a: UnitFaction, b: UnitFaction): boolean {
  const aFriendly = a === 'player' || a === 'summon' || a === 'npc';
  const bFriendly = b === 'player' || b === 'summon' || b === 'npc';
  return aFriendly !== bFriendly;
}

/**
 * Arms an Othercide-style Reaction / Overwatch stance on `unit` by spending `apCost`.
 * Returns a new unit copy; throws if insufficient AP.
 */
export function armReactionStance(
  unit: CombatUnit,
  stance: ReactionStance,
  apCost: number,
): CombatUnit {
  if (apCost < 0 || apCost > unit.apRemaining) {
    throw new Error(`Insufficient AP to arm reaction (${apCost} > ${unit.apRemaining})`);
  }
  return {
    ...unit,
    apRemaining: unit.apRemaining - apCost,
    apSpentThisTurn: unit.apSpentThisTurn + apCost,
    reaction: { ...stance },
  };
}

/** Expires any active Reaction / Overwatch stance when a unit's own turn begins. */
export function expireReactionOnTurnStart(unit: CombatUnit): CombatUnit {
  if (!unit.reaction) return unit;
  return { ...unit, reaction: null };
}

export interface ReactionTriggerEvent {
  reactorId: string;
  targetId: string;
  skillId: string;
  trigger: ReactionStance['trigger'];
  targetPos: GridPos;
}

export interface ReactionCheckResult {
  units: CombatUnit[];
  events: ReactionTriggerEvent[];
}

/**
 * Checks all active opposing units' Reaction stances against a movement or attack event.
 * Consumes a trigger charge (and clears the stance when `remainingTriggers` reaches 0).
 * Pure function — does not mutate input units.
 */
export function evaluateReactions(
  map: MapState,
  units: readonly CombatUnit[],
  trigger: ReactionStance['trigger'],
  actorId: string,
  targetPos: GridPos,
): ReactionCheckResult {
  const actor = units.find((u) => u.id === actorId);
  if (!actor || actor.hp <= 0 || actor.downed) {
    return { units: [...units], events: [] };
  }

  const events: ReactionTriggerEvent[] = [];
  const nextUnits = units.map((unit) => {
    if (unit.id === actorId || unit.hp <= 0 || unit.downed || !unit.reaction) {
      return unit;
    }
    if (!areHostile(unit.faction, actor.faction)) return unit;

    const stance = unit.reaction;
    const triggerMatches =
      stance.trigger === trigger ||
      (stance.trigger === 'enemy_enters_range' && trigger === 'enemy_moves');
    if (!triggerMatches || stance.remainingTriggers <= 0) return unit;

    const dist = manhattanDistance(unit.pos, targetPos);
    if (dist > stance.range) return unit;
    if (!hasLineOfSight(map, unit.pos, targetPos)) return unit;

    events.push({
      reactorId: unit.id,
      targetId: actorId,
      skillId: stance.skillId,
      trigger: stance.trigger,
      targetPos: { ...targetPos },
    });

    const left = stance.remainingTriggers - 1;
    return {
      ...unit,
      reaction: left > 0 ? { ...stance, remainingTriggers: left } : null,
    };
  });

  return { units: nextUnits, events };
}
