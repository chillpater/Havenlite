import { describe, expect, it } from 'vitest';
import {
  applyStatusEffect,
  canUseSkill,
  resolveAttack,
  summonAnimalCompanion,
  tickUnitTurnEnd,
} from './combat';
import { createEmptyMap, setTile } from './grid';
import { SeededRng } from './rng';
import { MAX_AP_PER_TURN, type CombatUnit } from './types';

function makeUnit(
  id: string,
  faction: CombatUnit['faction'],
  x: number,
  y: number,
  hp = 20,
): CombatUnit {
  return {
    id,
    name: id,
    faction,
    pos: { x, y },
    hp,
    maxHp: hp,
    ct: 0,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
  };
}

describe('combat resolution, spells, status ticks, and Elf Animal Summoning', () => {
  it('resolves attacks with cover, guard mitigation, cooldowns, and force-drop', () => {
    const map = createEmptyMap(6, 4);
    const hero = makeUnit('hero', 'player', 1, 1);
    let goblin: CombatUnit = {
      ...makeUnit('goblin', 'enemy', 2, 1, 15),
      carryingUnitId: 'villager-1',
    };
    goblin = applyStatusEffect(goblin, 'guard', 2, 3);

    const outcome = resolveAttack(
      map,
      hero,
      goblin,
      {
        id: 'spear_thrust',
        apCost: 30,
        cooldown: 2,
        range: 2,
        baseDamage: 10,
        baseAccuracy: 100,
        critChance: 0,
        forcesDrop: true,
      },
      new SeededRng(1),
    );

    expect(outcome.hit).toBe(true);
    expect(outcome.damage).toBe(7); // 10 - 3 guard
    expect(outcome.forcedDrop).toBe(true);
    expect(outcome.defender.carryingUnitId).toBeUndefined();
    expect(outcome.attacker.apRemaining).toBe(70);
    expect(outcome.attacker.cooldowns['spear_thrust']).toBe(2);
    expect(canUseSkill(outcome.attacker, 'spear_thrust', 30)).toBe(false);
  });

  it('ticks cooldowns, DoT statuses, and miasma hazards at turn end', () => {
    const map = createEmptyMap(4, 4);
    setTile(map, { x: 1, y: 1 }, { kind: 'miasma', miasmaIntensity: 1 }); // 4 raw dmg

    let unit = makeUnit('hero', 'player', 1, 1, 20);
    unit = applyStatusEffect(unit, 'poison', 2, 3);
    unit.cooldowns['fireball'] = 2;

    const { unit: after, hazardDamage } = tickUnitTurnEnd(map, unit, 0);
    expect(hazardDamage).toBe(7); // 3 poison + 4 miasma
    expect(after.hp).toBe(13);
    expect(after.cooldowns['fireball']).toBe(1);
    expect(after.statuses[0]?.remainingTurns).toBe(1);
  });

  it('spawns a player-controlled Elf animal summon and enforces max 1 active summon per caster', () => {
    const elf = makeUnit('elf-1', 'player', 2, 2);

    const first = summonAnimalCompanion({
      caster: elf,
      existingUnits: [elf],
      spawnPos: { x: 3, y: 2 },
      animalName: 'Timber Wolf',
      apCost: 40,
      cooldown: 0,
      intellectStat: 5,
      nodeRank: 2,
      summonId: 'wolf-1',
    });

    expect(first.summon.faction).toBe('summon');
    expect(first.summon.ownerUnitId).toBe('elf-1');
    expect(first.summon.maxHp).toBe(12 + 10 + 6);
    expect(first.units.filter((u) => u.faction === 'summon')).toHaveLength(1);

    // Summoning a second animal replaces the first summon for this caster
    const second = summonAnimalCompanion({
      caster: first.caster,
      existingUnits: first.units,
      spawnPos: { x: 2, y: 3 },
      animalName: 'Great Stag',
      apCost: 40,
      cooldown: 2,
      intellectStat: 5,
      nodeRank: 2,
      summonId: 'stag-1',
    });

    const summons = second.units.filter((u) => u.faction === 'summon');
    expect(summons).toHaveLength(1);
    expect(summons[0]?.id).toBe('stag-1');
  });
});
