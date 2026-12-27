import { describe, expect, it } from 'vitest';
import { createEmptyMap, setTile } from './grid';
import {
  createFallenHeroLootDrop,
  forceDropCarriedUnit,
  isAbductionEscaped,
  pickupDownedUnit,
  recoverDroppedLoot,
  SEND_SAFE_AP_COST,
  stepFleeingNpc,
  syncCarriedUnitPosition,
  triggerNpcSendSafe,
} from './objectives';
import { MAX_AP_PER_TURN, type CombatUnit, type Hero, type PersonalBag } from './types';

function makeUnit(
  id: string,
  faction: CombatUnit['faction'],
  x: number,
  y: number,
  downed = false,
): CombatUnit {
  return {
    id,
    name: id,
    faction,
    pos: { x, y },
    hp: downed ? 0 : 20,
    maxHp: 20,
    ct: 0,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed,
  };
}

describe('abduction, NPC rescue, and fallen-hero gear recovery', () => {
  it('handles goblin pickup, carry sync, force-drop, and escape detection', () => {
    const map = createEmptyMap(6, 3);
    setTile(map, { x: 5, y: 1 }, { kind: 'escape' });

    const goblin = makeUnit('goblin', 'enemy', 2, 1);
    const villager = makeUnit('villager', 'npc', 3, 1, true);

    const picked = pickupDownedUnit(goblin, villager);
    expect(picked.carrier.carryingUnitId).toBe('villager');
    expect(picked.target.pos).toEqual({ x: 2, y: 1 });

    // Move goblin to escape tile and sync victim position
    const movedGoblin: CombatUnit = { ...picked.carrier, pos: { x: 5, y: 1 } };
    const synced = syncCarriedUnitPosition([movedGoblin, picked.target], 'goblin');
    expect(synced.find((u) => u.id === 'villager')?.pos).toEqual({ x: 5, y: 1 });
    expect(isAbductionEscaped(map, movedGoblin)).toBe(true);

    const dropped = forceDropCarriedUnit(movedGoblin);
    expect(dropped.carryingUnitId).toBeUndefined();
    expect(isAbductionEscaped(map, dropped)).toBe(false);
  });

  it('sends a cowering NPC to safety and steps them into a safe_zone', () => {
    const map = createEmptyMap(6, 3);
    setTile(map, { x: 5, y: 1 }, { kind: 'safe_zone' });

    const hero = makeUnit('hero', 'player', 1, 1);
    const npc = makeUnit('hilda', 'npc', 2, 1);

    const sent = triggerNpcSendSafe(hero, npc);
    expect(sent.hero.apRemaining).toBe(MAX_AP_PER_TURN - SEND_SAFE_AP_COST);
    expect(sent.npc.fleeingToSafety).toBe(true);

    const stepped = stepFleeingNpc(map, sent.npc, new Set(), 4);
    expect(stepped.reachedSafety).toBe(true);
    expect(stepped.npc.pos).toEqual({ x: 5, y: 1 });
  });

  it('drops fallen hero gear + personal bag and respects rescuer bag capacity', () => {
    const fallenHero: Hero = {
      id: 'h1',
      name: 'Bram',
      race: 'human',
      status: 'fallen',
      level: 3,
      xp: 0,
      unspentSkillPoints: 0,
      baseStats: { vitality: 5, might: 5, agility: 5, intellect: 5, resolve: 5, perception: 5 },
      currentHp: 0,
      maxHp: 30,
      equipment: {
        weapon: {
          instanceId: 'w1',
          templateId: 'iron_spear',
          name: 'Iron Spear',
          slot: 'weapon',
          rarity: 'rare',
          source: 'dungeon',
        },
        armor: null,
        trinket: {
          instanceId: 'way1',
          templateId: 'waystone',
          name: 'Waystone',
          slot: 'trinket',
          rarity: 'uncommon',
          source: 'crafted',
          waystone: { rememberedFloors: [1, 5, 10], escapeApCost: 70 },
        },
        consumable: null,
      },
      skillProgress: { nodeRanks: {}, battleUnlockedItemTrees: [], scrollUnlockedMagicTrees: [] },
      personalBag: {
        capacity: 4,
        loot: { gold: 50, materials: { iron: 3 }, items: [] },
      },
      expeditionsCompleted: 2,
      kills: 7,
    };

    const drop = createFallenHeroLootDrop(fallenHero, { x: 3, y: 3 }, 'drop-1');
    expect(drop.loot?.items).toHaveLength(2); // Iron Spear + Waystone

    // Rescuer bag only has room for 1 item
    const rescuerBag: PersonalBag = {
      capacity: 1,
      loot: { gold: 10, materials: { iron: 1 }, items: [] },
    };

    const recovered = recoverDroppedLoot(rescuerBag, drop);
    expect(recovered.recoveredItems).toBe(1);
    expect(recovered.bag.loot.gold).toBe(60);
    expect(recovered.bag.loot.materials['iron']).toBe(4);
    expect(recovered.bag.loot.items).toHaveLength(1);
    // Overflow item stays on the ground
    expect(recovered.drop.consumed).toBe(false);
    expect(recovered.drop.loot?.items).toHaveLength(1);
  });
});
