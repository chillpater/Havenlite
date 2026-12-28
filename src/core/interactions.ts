import { applyStatusEffect } from './combat';
import { CARDINAL_DIRS, getTile, isTileWalkableKind, samePos, setTile } from './grid';
import { addLootToPersonalBag } from './inventory';
import type { CombatUnit, DungeonObject, MapState, PersonalBag } from './types';

export interface TrapTriggerResult {
  triggered: boolean;
  unit: CombatUnit;
  damage: number;
  trapId?: string;
}

/**
 * Checks if `unit` stepped onto an unconsumed floor trap; if so, reveals & consumes the trap,
 * applies piercing damage (and miasma burn on deeper floors), and returns the updated unit.
 */
export function resolveStepOnTrap(
  map: MapState,
  unit: CombatUnit,
  floor: number,
): TrapTriggerResult {
  const trap = map.objects.find(
    (o) => o.kind === 'trap' && !o.consumed && samePos(o.pos, unit.pos),
  );
  if (!trap) {
    return { triggered: false, unit, damage: 0 };
  }

  trap.revealed = true;
  trap.consumed = true;

  const damage = 6 + Math.floor(floor / 8) * 2;
  let updated: CombatUnit = {
    ...unit,
    hp: Math.max(0, unit.hp - damage),
  };
  if (floor >= 10 && updated.hp > 0) {
    updated = applyStatusEffect(updated, 'miasma_burn', 2, 2);
  }

  return { triggered: true, unit: updated, damage, trapId: trap.id };
}

/**
 * Interacts with a Chest (`kind: 'chest'`) or Shrine (`kind: 'shrine'`) or seals a Miasma Vent.
 */
export function interactWithDungeonObject(
  map: MapState,
  unit: CombatUnit,
  objectId: string,
  personalBag?: PersonalBag,
): {
  unit: CombatUnit;
  object: DungeonObject;
  bag?: PersonalBag;
  message: string;
} {
  const obj = map.objects.find((o) => o.id === objectId);
  if (!obj || obj.consumed) {
    throw new Error(`Dungeon object ${objectId} unavailable`);
  }

  const apCost = obj.kind === 'miasma_vent' ? 25 : 20;
  if (unit.apRemaining < apCost) {
    throw new Error(`Insufficient AP (${apCost} needed)`);
  }

  let nextUnit: CombatUnit = {
    ...unit,
    apRemaining: unit.apRemaining - apCost,
    apSpentThisTurn: unit.apSpentThisTurn + apCost,
  };

  if (obj.kind === 'chest' && obj.loot && personalBag) {
    const res = addLootToPersonalBag(personalBag, obj.loot);
    obj.consumed = res.overflowItems.length === 0;
    obj.loot = { gold: 0, materials: {}, items: res.overflowItems };
    return {
      unit: nextUnit,
      object: obj,
      bag: res.bag,
      message: obj.consumed ? 'Looted chest!' : 'Chest looted (some items left — bag full).',
    };
  }

  if (obj.kind === 'shrine') {
    const heal = Math.round(nextUnit.maxHp * 0.45);
    nextUnit = { ...nextUnit, hp: Math.min(nextUnit.maxHp, nextUnit.hp + heal) };
    obj.consumed = true;
    return {
      unit: nextUnit,
      object: obj,
      message: `Shrine restored +${heal} HP!`,
    };
  }

  if (obj.kind === 'miasma_vent') {
    obj.consumed = true;
    return {
      unit: nextUnit,
      object: obj,
      message: 'Sealed miasma vent!',
    };
  }

  // Disarm revealed trap
  if (obj.kind === 'trap') {
    obj.consumed = true;
    return {
      unit: nextUnit,
      object: obj,
      message: 'Disarmed trap!',
    };
  }

  return { unit: nextUnit, object: obj, message: 'Interacted.' };
}

/**
 * Spreads miasma onto adjacent walkable floor tiles from every active (unsealed) Miasma Vent.
 */
export function tickMiasmaVents(map: MapState): number {
  let tilesAffected = 0;
  for (const obj of map.objects) {
    if (obj.kind !== 'miasma_vent' || obj.consumed) continue;
    for (const dir of CARDINAL_DIRS) {
      const p = { x: obj.pos.x + dir.x, y: obj.pos.y + dir.y };
      const tile = getTile(map, p);
      if (tile && isTileWalkableKind(tile.kind) && tile.kind === 'floor') {
        setTile(map, p, { kind: 'miasma', miasmaIntensity: Math.max(1, tile.miasmaIntensity) });
        tilesAffected += 1;
      }
    }
  }
  return tilesAffected;
}
