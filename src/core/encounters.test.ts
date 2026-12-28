import { describe, expect, it } from 'vitest';
import { getElementalMultiplier, getFamilyBandForFloor, MONSTER_FAMILIES } from '../data/enemies';
import {
  applyTrollQueenNonMagicalDamage,
  evaluateThirdPartyAggro,
  isBossFloor,
  isFloorClearedOfHostiles,
  spawnDungeonCoreRoundSummon,
  spawnFloorEncounter,
  tickEldritchRitual,
  type ThirdPartyUnitMeta,
} from './encounters';
import { SeededRng } from './rng';
import { MAX_AP_PER_TURN, type CombatUnit, type GridPos } from './types';

const SPAWNS: GridPos[] = Array.from({ length: 10 }, (_, i) => ({ x: 5 + i, y: 5 }));

function makeUnit(
  id: string,
  faction: CombatUnit['faction'],
  x: number,
  y: number,
  family?: CombatUnit['family'],
): CombatUnit {
  return {
    id,
    name: id,
    faction,
    ...(family ? { family } : {}),
    pos: { x, y },
    hp: 20,
    maxHp: 20,
    ct: 0,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
  };
}

describe('10 monster families, 3rd-party aggro, and unique bosses', () => {
  it('rotates through all 10 locked monster families every 10 floors and applies ±30% elemental multipliers', () => {
    expect(MONSTER_FAMILIES).toHaveLength(10);
    expect(getFamilyBandForFloor(1).family).toBe('goblinoids');
    expect(getFamilyBandForFloor(15).family).toBe('werebeasts');
    expect(getFamilyBandForFloor(25).family).toBe('reptiles');
    expect(getFamilyBandForFloor(35).family).toBe('fungoloids');
    expect(getFamilyBandForFloor(45).family).toBe('trolls_hags');
    expect(getFamilyBandForFloor(55).family).toBe('spiders');
    expect(getFamilyBandForFloor(65).family).toBe('dragon_spawn');
    expect(getFamilyBandForFloor(75).family).toBe('fiends');
    expect(getFamilyBandForFloor(85).family).toBe('aberrations');
    expect(getFamilyBandForFloor(95).family).toBe('core_mix');

    const troll = getFamilyBandForFloor(45).units[0];
    expect(troll && getElementalMultiplier(troll, 'fire')).toBe(1.3);
    const fiend = getFamilyBandForFloor(75).units[0];
    expect(fiend && getElementalMultiplier(fiend, 'fire')).toBe(0.7);
  });

  it('spawns Dragon Spawn solo titan alone, Troll Queen burst, Eldritch timer, and Floor 100 Dungeon Core', () => {
    // Dragon Spawn boss (Floor 66) is a solo titan with 0 escort minions
    const dragonBoss = spawnFloorEncounter(66, 'normal', 'story', SPAWNS, new SeededRng(10));
    expect(dragonBoss.isBossFloor).toBe(true);
    expect(dragonBoss.bossMeta?.archetype).toBe('solo_titan');
    expect(dragonBoss.units).toHaveLength(1);

    // Troll Queen (Floor 48) bursts into Phase 2 when taking excessive non-magical damage
    const trollBoss = spawnFloorEncounter(48, 'normal', 'story', SPAWNS, new SeededRng(11));
    expect(trollBoss.bossMeta?.archetype).toBe('troll_queen_burst');
    if (trollBoss.bossMeta) {
      const burst = applyTrollQueenNonMagicalDamage(trollBoss.bossMeta, 150);
      expect(burst.didBurst).toBe(true);
      expect(burst.bossMeta.phase).toBe(2);
    }

    // Eldritch Boss (Floor 84) ticks down ritual timer
    const eldritch = spawnFloorEncounter(84, 'normal', 'story', SPAWNS, new SeededRng(12));
    expect(eldritch.bossMeta?.archetype).toBe('eldritch_ritual');
    if (eldritch.bossMeta) {
      let meta = eldritch.bossMeta;
      let triggered = false;
      for (let i = 0; i < 6; i++) {
        const res = tickEldritchRitual(meta);
        meta = res.bossMeta;
        triggered = res.megaBossTriggered;
      }
      expect(triggered).toBe(true);
    }

    // Floor 100 Dungeon Core spawns random monsters aligned as 'enemy' against heroes
    expect(isBossFloor(100, 'story', 'normal')).toBe(true);
    const coreSummon = spawnDungeonCoreRoundSummon(
      100,
      'normal',
      { x: 4, y: 4 },
      new SeededRng(99),
      1,
    );
    expect(coreSummon.faction).toBe('enemy');
  });

  it('handles 3rd-party Slime (ignores Fungoloids), Elemental (magic aggro), and floor-clear rules', () => {
    const slime = makeUnit('slime-1', 'unaligned', 5, 5);
    const fungoloid = makeUnit('fung-1', 'enemy', 6, 5, 'fungoloids');
    const elemental = makeUnit('elem-1', 'unaligned', 10, 10);
    const hero = makeUnit('hero-1', 'player', 1, 1);

    const initialMeta: ThirdPartyUnitMeta[] = [
      { unitId: 'slime-1', kind: 'slime', hostile: false, controlledByEnemy: false },
      { unitId: 'elem-1', kind: 'elemental', hostile: false, controlledByEnemy: false },
    ];

    // Slime ignores adjacent Fungoloid; Elemental stays peaceful without magic
    const afterCalm = evaluateThirdPartyAggro([slime, fungoloid, elemental, hero], initialMeta, {
      magicCastThisTurn: false,
    });
    expect(afterCalm[0]?.hostile).toBe(false);
    expect(afterCalm[1]?.hostile).toBe(false);

    // Peaceful Slimes & Elementals do NOT block floor clear when regular enemies are dead
    expect(isFloorClearedOfHostiles([slime, elemental, hero], afterCalm)).toBe(true);

    // Casting magic triggers Elemental; hero getting close triggers Slime
    const closeHero = makeUnit('hero-1', 'player', 5, 6);
    const afterAggro = evaluateThirdPartyAggro([slime, elemental, closeHero], afterCalm, {
      magicCastThisTurn: true,
    });
    expect(afterAggro[0]?.hostile).toBe(true);
    expect(afterAggro[1]?.hostile).toBe(true);
    expect(isFloorClearedOfHostiles([slime, elemental, closeHero], afterAggro)).toBe(false);
  });
});
