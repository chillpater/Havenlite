import { describe, expect, it } from 'vitest';
import { createEmptyMap, getTile } from './grid';
import { interactWithDungeonObject, resolveStepOnTrap, tickMiasmaVents } from './interactions';
import { MAX_AP_PER_TURN, type CombatUnit, type PersonalBag } from './types';

function makeHeroUnit(x: number, y: number, hp = 20): CombatUnit {
  return {
    id: 'hero-1',
    name: 'Bram',
    faction: 'player',
    pos: { x, y },
    hp,
    maxHp: 30,
    ct: 0,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
  };
}

describe('interactive dungeon objects (traps, chests, shrines, miasma vents)', () => {
  it('triggers floor traps on movement and consumes them', () => {
    const map = createEmptyMap(5, 5);
    map.objects.push({
      id: 'trap-1',
      kind: 'trap',
      pos: { x: 2, y: 2 },
      consumed: false,
      revealed: false,
    });

    const hero = makeHeroUnit(2, 2, 25);
    const res = resolveStepOnTrap(map, hero, 12);
    expect(res.triggered).toBe(true);
    expect(res.damage).toBeGreaterThan(0);
    expect(res.unit.hp).toBeLessThan(25);
    expect(map.objects[0]?.consumed).toBe(true);
  });

  it('loots chests into personal bag and heals via shrines', () => {
    const map = createEmptyMap(5, 5);
    map.objects.push(
      {
        id: 'chest-1',
        kind: 'chest',
        pos: { x: 2, y: 2 },
        consumed: false,
        revealed: true,
        loot: { gold: 40, materials: { iron: 2 }, items: [] },
      },
      {
        id: 'shrine-1',
        kind: 'shrine',
        pos: { x: 3, y: 2 },
        consumed: false,
        revealed: true,
      },
    );

    const bag: PersonalBag = { capacity: 4, loot: { gold: 0, materials: {}, items: [] } };
    const hero = makeHeroUnit(2, 2, 10);

    const looted = interactWithDungeonObject(map, hero, 'chest-1', bag);
    expect(looted.bag?.loot.gold).toBe(40);
    expect(looted.object.consumed).toBe(true);

    const healed = interactWithDungeonObject(map, looted.unit, 'shrine-1');
    expect(healed.unit.hp).toBeGreaterThan(10);
    expect(healed.object.consumed).toBe(true);
  });

  it('spreads miasma from active miasma vents until sealed', () => {
    const map = createEmptyMap(5, 5);
    map.objects.push({
      id: 'vent-1',
      kind: 'miasma_vent',
      pos: { x: 2, y: 2 },
      consumed: false,
      revealed: true,
    });

    const spread = tickMiasmaVents(map);
    expect(spread).toBe(4);
    expect(getTile(map, { x: 2, y: 1 })?.kind).toBe('miasma');

    // Sealing stops further spread
    interactWithDungeonObject(map, makeHeroUnit(2, 2), 'vent-1');
    expect(tickMiasmaVents(map)).toBe(0);
  });
});
