import {
  BURST_AP_THRESHOLD,
  BURST_CT_PENALTY,
  MAX_AP_PER_TURN,
  type CombatUnit,
  type TimelineEntry,
} from './types';

export interface TurnDelayResult {
  apSpent: number;
  isBurst: boolean;
  ctDelay: number;
}

/**
 * Locked 100-AP timeline formula (GAME_DESIGN.md §7):
 * - Linear CT delay equal to AP spent (clamped to [0, 100]).
 * - Spending > 50 AP triggers Burst, adding a flat +35 CT penalty.
 */
export function calculateTurnDelay(apSpent: number): TurnDelayResult {
  const clamped = Math.max(0, Math.min(MAX_AP_PER_TURN, Math.round(apSpent)));
  const isBurst = clamped > BURST_AP_THRESHOLD;
  const ctDelay = clamped + (isBurst ? BURST_CT_PENALTY : 0);
  return { apSpent: clamped, isBurst, ctDelay };
}

/** Minimum CT delay when a unit ends turn with 0 AP spent (wait/pass). */
export const MIN_PASS_CT_DELAY = 25;

export function getEffectiveEndTurnDelay(apSpent: number): TurnDelayResult {
  if (apSpent <= 0) {
    return { apSpent: 0, isBurst: false, ctDelay: MIN_PASS_CT_DELAY };
  }
  return calculateTurnDelay(apSpent);
}

/** Filters to active (alive, non-downed) units ordered by CT ascending, then ID ascending. */
export function getOrderedActiveUnits(units: readonly CombatUnit[]): CombatUnit[] {
  return units
    .filter((u) => u.hp > 0 && !u.downed)
    .sort((a, b) => (a.ct !== b.ct ? a.ct - b.ct : a.id.localeCompare(b.id)));
}

export interface AdvanceTurnResult {
  units: CombatUnit[];
  nextActiveUnitId: string | null;
  delayApplied: TurnDelayResult;
}

/**
 * Ends `activeUnitId`'s turn by applying linear AP delay (+35 CT if Burst),
 * resetting their turn AP pool to 100, normalizing the timeline baseline so the
 * next acting unit starts at CT 0, and returning the next active unit ID.
 * Pure function — does not mutate input units.
 */
export function advanceTurn(
  units: readonly CombatUnit[],
  activeUnitId: string,
  apSpentOverride?: number,
): AdvanceTurnResult {
  const active = units.find((u) => u.id === activeUnitId);
  if (!active) {
    throw new Error(`Active unit not found: ${activeUnitId}`);
  }

  const apSpent = apSpentOverride ?? active.apSpentThisTurn;
  const delayApplied = getEffectiveEndTurnDelay(apSpent);

  const updated: CombatUnit[] = units.map((u) => {
    if (u.id !== activeUnitId) {
      return { ...u };
    }
    return {
      ...u,
      ct: u.ct + delayApplied.ctDelay,
      apRemaining: MAX_AP_PER_TURN,
      apSpentThisTurn: 0,
    };
  });

  const ordered = getOrderedActiveUnits(updated);
  const next = ordered[0] ?? null;

  // Normalize CT relative to the next acting unit so CT stays bounded around 0.
  const minCt = next ? next.ct : 0;
  const normalized =
    minCt > 0
      ? updated.map((u) => (u.hp > 0 && !u.downed ? { ...u, ct: Math.max(0, u.ct - minCt) } : u))
      : updated;

  return {
    units: normalized,
    nextActiveUnitId: next ? next.id : null,
    delayApplied,
  };
}

/**
 * Pure non-mutating helper for the Timeline Bar UI:
 * returns ordered timeline entries including a ghost marker showing where
 * `activeUnitId` will land after spending `additionalApCost` and ending their turn.
 */
export function previewTimelineAfterAction(
  units: readonly CombatUnit[],
  activeUnitId: string,
  additionalApCost: number,
): TimelineEntry[] {
  const ordered = getOrderedActiveUnits(units);
  const active = ordered.find((u) => u.id === activeUnitId);

  const entries: TimelineEntry[] = ordered.map((u) => ({
    unitId: u.id,
    ct: u.ct,
    isGhost: false,
  }));

  if (!active) return entries;

  const projectedAp = Math.min(
    MAX_AP_PER_TURN,
    active.apSpentThisTurn + Math.max(0, additionalApCost),
  );
  const delay = getEffectiveEndTurnDelay(projectedAp);
  const ghostEntry: TimelineEntry = {
    unitId: active.id,
    ct: active.ct + delay.ctDelay,
    isGhost: true,
    isBurst: delay.isBurst,
  };

  entries.push(ghostEntry);
  entries.sort((a, b) => {
    if (a.ct !== b.ct) return a.ct - b.ct;
    // Place real entries before ghost entries on exact CT tie.
    if (Boolean(a.isGhost) !== Boolean(b.isGhost)) return a.isGhost ? 1 : -1;
    return a.unitId.localeCompare(b.unitId);
  });

  return entries;
}
