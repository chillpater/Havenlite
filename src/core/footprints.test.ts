import { describe, expect, it } from 'vitest';
import { MONSTER_FAMILIES } from '../data/enemies';
import {
  createUndeadVariantTemplate,
  ELEMENTAL_TEMPLATES,
  rollThirdPartyRarityTier,
  SLIME_FAMILY_TEMPLATES,
} from '../data/thirdPartyMonsters';
import {
  canFootprintFitAt,
  damageOozeAtTile,
  feedOozeOnCorpse,
  findUnitAtTile,
  getFootprintOffsets,
  getNearestOccupiedTile,
  spawnCorpseFromUnit,
  stepAmorphousOoze,
} from './footprints';
import { createEmptyMap, setTile } from './grid';
import { SeededRng } from './rng';
import { MAX_AP_PER_TURN, type CombatUnit } from './types';

function makeUnit(overrides: Partial<CombatUnit> = {}): CombatUnit {
  return {
    id: 'u1',
    name: 'Test Unit',
    faction: 'enemy',
    pos: { x: 2, y: 2 },
    hp: 20,
    maxHp: 20,
    ct: 10,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
    ...overrides,
  };
}

describe('Multi-Tile Footprints, Gelatinous Cube & Amorphous Ooze Engine', () => {
  it('defines 1x1, 2x2, 3x3, and 12-tile 4x4_circle footprints and enforces choke-point physics', () => {
    expect(getFootprintOffsets('1x1')).toHaveLength(1);
    expect(getFootprintOffsets('2x2')).toHaveLength(4);
    expect(getFootprintOffsets('3x3')).toHaveLength(9);
    expect(getFootprintOffsets('4x4_circle')).toHaveLength(12);

    const map = createEmptyMap(8, 8);
    // Create a 1-tile corridor at x=4 by walling y=0..2 and y=4..7
    for (let y = 0; y < 8; y++) {
      if (y !== 3) setTile(map, { x: 4, y }, { kind: 'wall' });
    }
    // 1x1 fits in the 1-tile corridor, 2x2 cannot!
    expect(canFootprintFitAt(map, { x: 4, y: 3 }, '1x1', new Set())).toBe(true);
    expect(canFootprintFitAt(map, { x: 4, y: 3 }, '2x2', new Set())).toBe(false);
    expect(canFootprintFitAt(map, { x: 1, y: 1 }, '2x2', new Set())).toBe(true);
  });

  it('enforces Gelatinous Cube wall-hugging constraint (2x2 and 3x3 must touch a wall)', () => {
    const map = createEmptyMap(10, 10);
    for (let x = 0; x < 10; x++) {
      setTile(map, { x, y: 0 }, { kind: 'wall' });
    }
    // Touching top wall at y=1 -> valid
    expect(canFootprintFitAt(map, { x: 3, y: 1 }, '2x2', new Set(), { mustTouchWall: true })).toBe(
      true,
    );
    // Floating in open room at (4,4) -> invalid
    expect(canFootprintFitAt(map, { x: 4, y: 4 }, '2x2', new Set(), { mustTouchWall: true })).toBe(
      false,
    );
  });

  it('resolves nearest occupied tile and click-any-tile targeting for colossal 4x4_circle bosses', () => {
    const boss = makeUnit({
      id: 'ignis',
      name: 'Ignis, the Elder Wyrm',
      footprint: '4x4_circle',
      pos: { x: 2, y: 2 },
    });
    // (3,2) is top edge of 4x4_circle anchored at (2,2); (2,2) is omitted corner
    expect(findUnitAtTile([boss], { x: 3, y: 2 })?.id).toBe('ignis');
    expect(findUnitAtTile([boss], { x: 2, y: 2 })).toBeUndefined();
    const nearest = getNearestOccupiedTile({ x: 3, y: 0 }, boss);
    expect(nearest.pos).toEqual({ x: 3, y: 2 });
    expect(nearest.distance).toBe(2);
  });

  it('gives each Ooze square its own HP bar, feeds at attackDamage rate, heals first then grows new square', () => {
    const map = createEmptyMap(8, 8);
    const slain = makeUnit({ id: 'g1', name: 'Orc', pos: { x: 3, y: 2 }, hp: 0, maxHp: 24 });
    const corpse = spawnCorpseFromUnit(map, slain);
    expect(corpse).not.toBeNull();
    expect(corpse?.originalMaxHp).toBe(24);

    // Damaged 1x1 Ooze (8/12 HP) with attackDamage 10
    const ooze = makeUnit({
      id: 'ooze-1',
      name: 'Creeping Ooze',
      faction: 'unaligned',
      footprint: 'amorphous',
      slimeSubspecies: 'ooze',
      attackDamage: 10,
      pos: { x: 2, y: 2 },
      hp: 8,
      maxHp: 12,
      oozeCells: [{ pos: { x: 2, y: 2 }, hp: 8, maxHp: 12 }],
    });

    // Feed #1: absorbs 10 HP -> 4 HP heals existing square to 12/12, 6 HP starts new square at (3,2)!
    const fed1 = feedOozeOnCorpse(map, ooze, corpse?.id ?? '', new Set(), 12);
    expect(fed1.absorbedHp).toBe(10);
    expect(fed1.squaresGrown).toBe(1);
    expect(fed1.ooze.oozeCells).toHaveLength(2);
    expect(fed1.ooze.oozeCells?.[0]?.hp).toBe(12);
    expect(fed1.ooze.oozeCells?.[1]?.hp).toBe(6);
    expect(corpse?.remainingHp).toBe(14);

    // Amorphous creep: add (4,2), drop (2,2) -> stays contiguous!
    const moved = stepAmorphousOoze(map, fed1.ooze, { x: 4, y: 2 }, { x: 2, y: 2 }, new Set());
    expect(moved).not.toBeNull();
    expect(moved?.oozeCells).toHaveLength(2);

    // Destroy one square -> Ooze shrinks from 2 squares to 1 and survives
    const hit1 = damageOozeAtTile(fed1.ooze, { x: 3, y: 2 }, 10);
    expect(hit1.squareDestroyed).toBe(true);
    expect(hit1.killed).toBe(false);
    expect(hit1.ooze.oozeCells).toHaveLength(1);
  });

  it('provides 12 Elementals, 6-school Elemental Slimes, Skeleton/Zombie templates, and depth-weighted rarity', () => {
    expect(ELEMENTAL_TEMPLATES).toHaveLength(12);
    const elemSlimes = SLIME_FAMILY_TEMPLATES.filter((s) => s.slimeSubspecies === 'elemental');
    expect(elemSlimes).toHaveLength(12); // 6 schools × (1x1, 2x2)
    const cubes = SLIME_FAMILY_TEMPLATES.filter((s) => s.slimeSubspecies === 'cube');
    expect(cubes.every((c) => c.mustTouchWall)).toBe(true);

    const goblin = MONSTER_FAMILIES[0]?.units[0];
    expect(goblin).toBeDefined();
    if (goblin) {
      const skel = createUndeadVariantTemplate(goblin, 'skeleton');
      const zomb = createUndeadVariantTemplate(goblin, 'zombie');
      expect(skel.attackApCost).toBeLessThan(goblin.attackApCost); // Skeleton = fast
      expect(skel.baseHp).toBeLessThan(goblin.baseHp); // Skeleton = low HP
      expect(zomb.attackApCost).toBeGreaterThan(goblin.attackApCost); // Zombie = slow
      expect(zomb.baseHp).toBeGreaterThan(goblin.baseHp); // Zombie = strong HP
      expect(zomb.baseDamage).toBeGreaterThan(goblin.baseDamage); // Zombie = strong dmg
      expect(zomb.resistances).toContain('physical');
      expect(zomb.resistances).toContain('frost');
      expect(zomb.resistances).not.toContain('fire');
      expect(zomb.weaknesses).toEqual(['fire']);
    }

    // Tier 3 (largest) is rare on Floor 1 and much more frequent on Floor 95
    const rng1 = new SeededRng(101);
    const rng95 = new SeededRng(101);
    let f1Tier3 = 0;
    let f95Tier3 = 0;
    for (let i = 0; i < 400; i++) {
      if (rollThirdPartyRarityTier(1, rng1) === 3) f1Tier3 += 1;
      if (rollThirdPartyRarityTier(95, rng95) === 3) f95Tier3 += 1;
    }
    expect(f95Tier3).toBeGreaterThan(f1Tier3 * 3);
  });
});
