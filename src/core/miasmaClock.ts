import type { VillageState } from './types';

export const MIASMA_RAID_THRESHOLD = 100;
export const MIASMA_REDUCTION_PER_FLOOR = 12;

export interface MiasmaAdvanceResult {
  village: VillageState;
  raidTriggered: boolean;
}

/**
 * Advances Miasma Pressure (e.g., village idle turn or full-squad early extraction).
 * Hitting 100 triggers a periodic Village Defense Raid.
 */
export function advanceMiasmaPressure(village: VillageState, amount: number): MiasmaAdvanceResult {
  const next = Math.max(0, Math.min(MIASMA_RAID_THRESHOLD, village.miasmaPressure + amount));
  return {
    village: { ...village, miasmaPressure: next },
    raidTriggered: next >= MIASMA_RAID_THRESHOLD,
  };
}

/**
 * Delving into the dungeon pushes back Miasma Pressure and clears any active raid output debuff.
 */
export function applyDelveMiasmaRelief(village: VillageState, floorsCleared: number): VillageState {
  if (floorsCleared <= 0) return village;
  const reduction = floorsCleared * MIASMA_REDUCTION_PER_FLOOR;
  return {
    ...village,
    miasmaPressure: Math.max(0, village.miasmaPressure - reduction),
    raidDebuffActive: false,
  };
}

/**
 * Resolves a periodic Village Defense Raid outcome (GAME_DESIGN.md §6):
 * - Victory: resets Miasma Pressure to 0 and clears any raid debuff.
 * - Loss: applies temporary `raidDebuffActive` until cleared by a dungeon delve,
 *   WITHOUT destroying buildings (building destruction only occurs in Easy Floor 50 story climax).
 */
export function resolveVillageRaidOutcome(village: VillageState, victory: boolean): VillageState {
  if (victory) {
    return {
      ...village,
      miasmaPressure: 0,
      raidDebuffActive: false,
    };
  }

  return {
    ...village,
    miasmaPressure: 35,
    raidDebuffActive: true,
  };
}
