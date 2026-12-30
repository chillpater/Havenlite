import { describe, expect, it } from 'vitest';
import { SKILL_TREES } from '../data/skillTrees';
import { resolveAttack } from './combat';
import {
  buildBossTimelineEvents,
  buildHeroCombatActions,
  computeHeroCombatBonuses,
  findContextualInteraction,
  formatHitFloatingText,
} from './combatActions';
import { createEmptyMap, setTile } from './grid';
import { buildInitialVillageFromIntro } from './introFlow';
import { SeededRng } from './rng';
import { MAX_AP_PER_TURN, type CombatUnit, type Hero } from './types';

const FIRST_POLEARM_ACTIVE =
  SKILL_TREES.polearm.nodes.find((n) => n.nodeKind === 'active')?.id ?? 'polearm_thrust';
const FIRST_FIRE_ACTIVE =
  SKILL_TREES.fire.nodes.find((n) => n.nodeKind === 'active')?.id ?? 'fire_bolt';

function makeHero(): Hero {
  return {
    id: 'h1',
    name: 'Alden',
    race: 'human',
    status: 'active',
    level: 2,
    xp: 0,
    unspentSkillPoints: 0,
    baseStats: {
      vitality: 5,
      might: 5,
      agility: 5,
      intellect: 5,
      resolve: 5,
      perception: 5,
    },
    currentHp: 30,
    maxHp: 30,
    equipment: {
      weapon: {
        instanceId: 'w1',
        templateId: 'iron_spear',
        name: 'Iron Spear',
        slot: 'weapon',
        rarity: 'common',
        source: 'starter',
        itemTreeId: 'polearm',
      },
      armor: null,
      trinket: {
        instanceId: 't1',
        templateId: 'waystone',
        name: 'Waystone',
        slot: 'trinket',
        rarity: 'rare',
        source: 'crafted',
        waystone: { rememberedFloors: [1, 5], escapeApCost: 70 },
      },
      consumable: {
        instanceId: 'c1',
        templateId: 'scroll_fire',
        name: 'Fire Scroll',
        slot: 'consumable',
        rarity: 'uncommon',
        source: 'dungeon',
        magicScrollTreeId: 'fire',
        charges: 2,
      },
    },
    skillProgress: {
      nodeRanks: { [FIRST_POLEARM_ACTIVE]: 1, [FIRST_FIRE_ACTIVE]: 1 },
      battleUnlockedItemTrees: ['polearm'],
      scrollUnlockedMagicTrees: ['fire'],
    },
    personalBag: { capacity: 4, loot: { gold: 0, materials: {}, items: [] } },
    expeditionsCompleted: 0,
    kills: 0,
  };
}

function makeUnit(overrides: Partial<CombatUnit> = {}): CombatUnit {
  return {
    id: 'unit-h1',
    sourceHeroId: 'h1',
    name: 'Alden',
    faction: 'player',
    pos: { x: 2, y: 2 },
    hp: 30,
    maxHp: 30,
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

describe('Combat UI Action Dock, Boss Timeline & Elemental Affinity', () => {
  it('places Weapon skills, Magic spells, Scrolls + Waystone Escape (Items), and Overwatch/Interact (Utility) into their locked tabs', () => {
    const { village } = buildInitialVillageFromIntro([], {
      survivingHeroIds: [],
      rescuedNpcIds: [],
      lostVillagerIds: [],
    });
    village.buildingLevels.magic_tower = 1;
    const hero = makeHero();
    const unit = makeUnit();

    const { buttons } = buildHeroCombatActions(unit, hero, village, null, false);

    const byTab = (tab: string) => buttons.filter((b) => b.tab === tab).map((b) => b.id);
    expect(byTab('weapon')).toContain('basic_weapon');
    expect(byTab('weapon')).toContain(FIRST_POLEARM_ACTIVE);
    expect(byTab('magic')).toContain(FIRST_FIRE_ACTIVE);
    expect(byTab('items')).toContain('use_consumable');
    expect(byTab('items')).toContain('waystone_escape');
    expect(byTab('utility')).toContain('overwatch');
    expect(byTab('utility')).toContain('interact');
  });

  it('tracks boss countdown events directly on the top timeline bar', () => {
    const boss = makeUnit({
      id: 'boss-1',
      name: 'Eldritch Ritualist',
      faction: 'enemy',
      role: 'boss',
      ct: 30,
    });
    const events = buildBossTimelineEvents(
      {
        bossUnitId: 'boss-1',
        archetype: 'eldritch_ritual',
        phase: 1,
        nonMagicalDamageTaken: 0,
        burstThresholdHp: 0,
        ritualRoundsRemaining: 3,
      },
      [boss],
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.label).toBe('Ritual');
    expect(events[0]?.detail).toBe('3r');
  });

  it('applies ±30% elemental affinity and appends (Weak) or (Resist) only on hit', () => {
    const map = createEmptyMap(6, 6);
    const caster = makeUnit({ pos: { x: 1, y: 1 } });
    const fungoloid = makeUnit({
      id: 'e1',
      name: 'Spore Walker',
      faction: 'enemy',
      family: 'fungoloids', // weak to fire
      pos: { x: 2, y: 1 },
      hp: 40,
      maxHp: 40,
    });
    const outcome = resolveAttack(
      map,
      caster,
      fungoloid,
      {
        id: 'fire_1',
        apCost: 25,
        cooldown: 0,
        range: 5,
        baseDamage: 10,
        baseAccuracy: 100,
        critChance: 0,
        isMagic: true,
        elementalSchool: 'fire',
      },
      new SeededRng(42),
    );
    expect(outcome.hit).toBe(true);
    expect(outcome.affinity).toBe('weak');
    expect(outcome.damage).toBe(13);
    expect(formatHitFloatingText(outcome).text).toBe('-13 (Weak)');
  });

  it('surfaces contextual interactions for adjacent chests and stairs', () => {
    const map = createEmptyMap(6, 6);
    map.objects.push({
      id: 'chest-1',
      kind: 'chest',
      pos: { x: 3, y: 2 },
      revealed: true,
      consumed: false,
    });
    const heroUnit = makeUnit({ pos: { x: 2, y: 2 } });
    const ctxChest = findContextualInteraction(map, heroUnit, [heroUnit], false);
    expect(ctxChest?.kind).toBe('chest');

    const firstObj = map.objects[0];
    if (firstObj) firstObj.consumed = true;
    setTile(map, { x: 2, y: 2 }, { kind: 'stairs' });
    const ctxStairs = findContextualInteraction(map, heroUnit, [heroUnit], false);
    expect(ctxStairs?.kind).toBe('stairs');
  });

  it('uses authored activeSkill AP/range/cooldown and applies Carry-Over Passives from other weapon trees', () => {
    const hero = makeHero();
    const swordPassive = SKILL_TREES.sword.nodes.find((n) => n.nodeKind === 'passive');
    expect(swordPassive).toBeDefined();
    if (swordPassive) {
      // Hero has Iron Spear (polearm) equipped, plus a Sword Carry-Over Passive at rank 5
      hero.skillProgress.nodeRanks[swordPassive.id] = 5;
    }
    const bonuses = computeHeroCombatBonuses(hero, false);
    expect(bonuses.passiveBonusPct).toBeGreaterThan(0);
    expect(bonuses.bonusDamage).toBeGreaterThan(0);

    const polearmNode = SKILL_TREES.polearm.nodes.find((n) => n.id === FIRST_POLEARM_ACTIVE);
    const { village } = buildInitialVillageFromIntro([], {
      survivingHeroIds: [],
      rescuedNpcIds: [],
      lostVillagerIds: [],
    });
    const { attackSpecs } = buildHeroCombatActions(makeUnit(), hero, village, null, false);
    const spec = attackSpecs.get(FIRST_POLEARM_ACTIVE);
    expect(spec?.apCost).toBe(polearmNode?.activeSkill?.apCost);
    expect(spec?.range).toBe(polearmNode?.activeSkill?.range);
    expect(spec?.cooldown).toBe(polearmNode?.activeSkill?.cooldown);
  });

  it('shows exact equipped weapon name in town siege and omits ranged attack for melee villagers', () => {
    const hero = makeHero();
    hero.equipment.weapon = {
      instanceId: 'w-hatchet',
      templateId: 'hatchet',
      name: 'Hatchet',
      slot: 'weapon',
      rarity: 'common',
      source: 'starter',
      itemTreeId: 'heavy',
    };
    const { buttons, attackSpecs } = buildHeroCombatActions(makeUnit(), hero, null, null, true);
    const weaponBtns = buttons.filter((b) => b.tab === 'weapon');
    expect(weaponBtns).toHaveLength(1);
    expect(weaponBtns[0]?.label).toBe('Hatchet');
    expect(attackSpecs.get('basic_weapon')?.range).toBe(1);
  });
});
