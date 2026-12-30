import { describe, expect, it } from 'vitest';
import { MONSTER_FAMILIES } from '../data/enemies';
import {
  collectAoeTargets,
  computeAttackPreview,
  resolveGreatHobCharge,
  resolveMountedTarget,
  SMOKE_SCREEN_PROJECTILE_PENALTY,
} from './combat';
import { spawnFloorEncounter, spawnGoblinWolfRiderPair } from './encounters';
import { addTileEffect, createEmptyMap, findPath, getTile, setTile } from './grid';
import { SeededRng } from './rng';
import { MAX_AP_PER_TURN, type CombatUnit } from './types';

function makeHeroUnit(pos = { x: 1, y: 1 }): CombatUnit {
  return {
    id: 'h1',
    name: 'Alden',
    faction: 'player',
    pos,
    hp: 30,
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

describe('Goblinoids: Wolf-Rider (Raid-Only), 2x2 Great Hob & Goblin Alchemist', () => {
  it('spawns Wolf-Rider as 2 separate enemies on 1 tile, splits single-target 75/25, hits both with AoE, and never spawns on dungeon floors', () => {
    const [wolf, rider] = spawnGoblinWolfRiderPair(1, { x: 4, y: 4 }, 'normal');
    expect(wolf.id).not.toBe(rider.id);
    expect(wolf.pos).toEqual(rider.pos);
    expect(wolf.mountedPairId).toBe(rider.id);
    expect(rider.mountedPairId).toBe(wolf.id);

    // Targeted attacks roll ~75% Wolf / ~25% Goblin
    const rng = new SeededRng(42);
    let wolfHits = 0;
    let riderHits = 0;
    for (let i = 0; i < 400; i++) {
      const picked = resolveMountedTarget(rider, [wolf, rider], rng);
      if (picked.id === wolf.id) wolfHits += 1;
      else if (picked.id === rider.id) riderHits += 1;
    }
    expect(wolfHits).toBeGreaterThan(260);
    expect(riderHits).toBeGreaterThan(60);
    expect(wolfHits + riderHits).toBe(400);

    // AoE affects BOTH Wolf and Goblin
    const aoeTargets = collectAoeTargets([wolf, rider], [{ x: 4, y: 4 }]);
    expect(aoeTargets.map((u) => u.id).sort()).toEqual([rider.id, wolf.id].sort());

    // Never spawns on standard dungeon floors (raidOnly)
    const dungeonRng = new SeededRng(777);
    const spawns = [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 4, y: 2 },
      { x: 5, y: 2 },
      { x: 6, y: 2 },
    ];
    for (let f = 1; f <= 10; f++) {
      const enc = spawnFloorEncounter(f, 'normal', 'story', spawns, dungeonRng);
      expect(enc.units.some((u) => u.templateId?.startsWith('goblin_wolf_rider'))).toBe(false);
    }
  });

  it('defines 2x2 Great Hob (dumb/no Burst) with Charge that smashes through destructible cover', () => {
    const goblinBand = MONSTER_FAMILIES.find((b) => b.family === 'goblinoids');
    const greatHobTpl = goblinBand?.units.find((u) => u.id === 'great_hob');
    expect(greatHobTpl?.footprint).toBe('2x2');
    expect(greatHobTpl?.canBurst).toBe(false);

    const map = createEmptyMap(10, 10);
    setTile(map, { x: 3, y: 2 }, { kind: 'half_cover' });
    setTile(map, { x: 4, y: 3 }, { kind: 'full_cover' });

    const greatHob: CombatUnit = {
      id: 'gh-1',
      name: 'Great Hob',
      faction: 'enemy',
      role: 'brute',
      family: 'goblinoids',
      footprint: '2x2',
      canBurst: false,
      pos: { x: 1, y: 2 },
      hp: 46,
      maxHp: 46,
      ct: 20,
      apRemaining: MAX_AP_PER_TURN,
      apSpentThisTurn: 0,
      cooldowns: {},
      statuses: [],
      reaction: null,
      downed: false,
    };

    const res = resolveGreatHobCharge(map, greatHob, [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
    ]);
    expect(res.charger.pos).toEqual({ x: 3, y: 2 });
    expect(res.smashedTiles).toHaveLength(2);
    expect(getTile(map, { x: 3, y: 2 })?.kind).toBe('floor');
    expect(getTile(map, { x: 4, y: 3 })?.kind).toBe('floor');
  });

  it('replaces Sapper with Goblin Alchemist whose Smoke Screen penalizes projectiles and Trip Vine doubles AP into & out of the square', () => {
    const goblinBand = MONSTER_FAMILIES.find((b) => b.family === 'goblinoids');
    expect(goblinBand?.units.some((u) => u.id === 'goblin_sapper')).toBe(false);
    const alchemist = goblinBand?.units.find((u) => u.id === 'goblin_alchemist');
    expect(alchemist?.abilities).toEqual(['alchemist_smoke', 'alchemist_trip_vine']);

    const map = createEmptyMap(8, 8);
    // 1. Smoke Screen severely reduces ranged projectile hit chance
    const archer = makeHeroUnit({ x: 1, y: 2 });
    const target = makeHeroUnit({ x: 5, y: 2 });
    target.id = 'e1';
    target.faction = 'enemy';
    const bowSpec = {
      id: 'bow',
      apCost: 30,
      cooldown: 0,
      range: 6,
      baseDamage: 8,
      baseAccuracy: 90,
      critChance: 10,
    };
    const clearPrev = computeAttackPreview(map, archer, target, bowSpec);
    addTileEffect(map, { x: 5, y: 2 }, 'smoke_screen', 3);
    const smokePrev = computeAttackPreview(map, archer, target, bowSpec);
    expect(clearPrev.hitChance - smokePrev.hitChance).toBe(SMOKE_SCREEN_PROJECTILE_PENALTY);

    // 2. Trip Vine doubles movement AP INTO and OUT OF the affected square
    // Clear path (1,1) -> (2,1) -> (3,1) costs 10 + 10 = 20 AP normally.
    // With Trip Vine on (2,1): stepping INTO (2,1) costs 20 AP, and stepping OUT OF (2,1) to (3,1) costs 20 AP => 40 AP total!
    addTileEffect(map, { x: 2, y: 1 }, 'trip_vine', 3);
    const intoCost = findPath(map, { x: 1, y: 1 }, { x: 2, y: 1 });
    expect(intoCost?.totalApCost).toBe(20);
    const outOfCost = findPath(map, { x: 2, y: 1 }, { x: 3, y: 1 });
    expect(outOfCost?.totalApCost).toBe(20);
  });
});
