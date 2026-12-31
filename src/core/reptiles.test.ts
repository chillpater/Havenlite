import { describe, expect, it } from 'vitest';
import { MONSTER_FAMILIES } from '../data/enemies';
import {
  canUseOncePerBattleAbility,
  collectSlainEnemyLoot,
  NAGA_VENOM_SPIT_ABILITY_ID,
  resolveNagaVenomSpit,
} from './combat';
import { spawnFloorEncounter } from './encounters';
import { findUnitAtTile, getUnitOccupiedTiles } from './footprints';
import { createEmptyMap } from './grid';
import { SeededRng } from './rng';
import { MAX_AP_PER_TURN, type CombatUnit } from './types';

function makeHero(pos = { x: 1, y: 1 }): CombatUnit {
  return {
    id: 'h1',
    name: 'Alden',
    faction: 'player',
    pos,
    hp: 40,
    maxHp: 40,
    ct: 0,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
  };
}

describe('Reptiles Evolutionary Naga Chain, 1x2 Footprint & Intelligent Enemy Gear', () => {
  it('defines Lesser Naga, Naga, and 1x2 Greater Naga with once-per-battle Venom Spit', () => {
    const reptiles = MONSTER_FAMILIES.find((b) => b.family === 'reptiles');
    expect(reptiles).toBeDefined();
    expect(reptiles?.units.some((u) => u.id === 'snakefolk_spitter')).toBe(false);

    const lesser = reptiles?.units.find((u) => u.id === 'lesser_naga');
    const naga = reptiles?.units.find((u) => u.id === 'naga');
    const greater = reptiles?.units.find((u) => u.id === 'greater_naga');

    expect(lesser?.oncePerBattleAbilities).toContain(NAGA_VENOM_SPIT_ABILITY_ID);
    expect(naga?.oncePerBattleAbilities).toContain(NAGA_VENOM_SPIT_ABILITY_ID);
    expect(greater?.oncePerBattleAbilities).toContain(NAGA_VENOM_SPIT_ABILITY_ID);
    expect(greater?.footprint).toBe('1x2');
    expect(reptiles?.boss.footprint).toBe('1x2');
    expect(reptiles?.boss.oncePerBattleAbilities).toContain(NAGA_VENOM_SPIT_ABILITY_ID);
  });

  it('tracks 1x2 Greater Naga across 2 occupied tiles and enforces once-per-battle Venom Spit', () => {
    const map = createEmptyMap(10, 10);
    const hero = makeHero({ x: 1, y: 2 });
    const greaterNaga: CombatUnit = {
      id: 'gn-1',
      templateId: 'greater_naga',
      name: 'Greater Naga',
      faction: 'enemy',
      role: 'brute',
      family: 'reptiles',
      footprint: '1x2',
      pos: { x: 4, y: 2 },
      hp: 68,
      maxHp: 68,
      ct: 10,
      apRemaining: MAX_AP_PER_TURN,
      apSpentThisTurn: 0,
      cooldowns: {},
      statuses: [],
      reaction: null,
      downed: false,
    };

    const occupied = getUnitOccupiedTiles(greaterNaga);
    expect(occupied).toEqual([
      { x: 4, y: 2 },
      { x: 4, y: 3 },
    ]);
    expect(findUnitAtTile([greaterNaga], { x: 4, y: 3 })?.id).toBe('gn-1');

    // First Venom Spit succeeds and marks ability spent
    expect(canUseOncePerBattleAbility(greaterNaga, NAGA_VENOM_SPIT_ABILITY_ID)).toBe(true);
    const rng = new SeededRng(101);
    const first = resolveNagaVenomSpit(map, greaterNaga, hero, rng);
    expect(canUseOncePerBattleAbility(first.attacker, NAGA_VENOM_SPIT_ABILITY_ID)).toBe(false);

    // Second Venom Spit in the same battle is blocked
    expect(() => resolveNagaVenomSpit(map, first.attacker, first.defender, rng)).toThrow(
      /already used Venom Spit/,
    );
  });

  it('spawns intelligent Reptiles with hero-style equipment slots and drops equipped gear on death', () => {
    const rng = new SeededRng(2026);
    const spawns = [
      { x: 2, y: 2 },
      { x: 4, y: 2 },
      { x: 6, y: 2 },
      { x: 8, y: 2 },
      { x: 2, y: 5 },
      { x: 4, y: 5 },
    ];
    // Floor 30 is a Reptiles boss floor (guarantees Scale-Lord Sseth + intelligent guards)
    const enc = spawnFloorEncounter(30, 'normal', 'story', spawns, rng);
    const boss = enc.units.find((u) => u.role === 'boss');
    expect(boss?.equipment?.weapon?.templateId).toBe('abyssal_halberd');
    expect(boss?.equipment?.armor?.templateId).toBe('warden_plate');

    const dropped = boss ? collectSlainEnemyLoot(boss) : [];
    expect(dropped.map((i) => i.templateId)).toContain('abyssal_halberd');
    expect(dropped.map((i) => i.templateId)).toContain('warden_plate');
  });
});
