import type { SeededRng } from '../core/rng';
import type { ElementalTier, ElementType, FootprintShape, UndeadTemplateKind } from '../core/types';
import type { MonsterTemplate } from './enemies';

const CORE_ELEMENTAL_SCHOOLS = ['earth', 'air', 'fire', 'frost'] as const;
const ALL_SIX_ELEMENTS: readonly Exclude<ElementType, 'physical'>[] = [
  'frost',
  'fire',
  'earth',
  'air',
  'light',
  'dark',
];

const OPPOSING_ELEMENT: Readonly<
  Record<Exclude<ElementType, 'physical'>, Exclude<ElementType, 'physical'>>
> = {
  fire: 'frost',
  frost: 'fire',
  earth: 'air',
  air: 'earth',
  light: 'dark',
  dark: 'light',
};

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * 12 Elementals: Earth, Air, Fire, Frost × Lesser (1x1), Normal (2x2), Greater (3x3).
 */
export const ELEMENTAL_TEMPLATES: readonly MonsterTemplate[] = CORE_ELEMENTAL_SCHOOLS.flatMap(
  (element) => {
    const tiers: ReadonlyArray<{
      tier: ElementalTier;
      footprint: FootprintShape;
      hp: number;
      dmg: number;
      ap: number;
      xp: number;
      rarity: 1 | 2 | 3;
      abilities: string[];
    }> = [
      {
        tier: 'lesser',
        footprint: '1x1',
        hp: 26,
        dmg: 10,
        ap: 26,
        xp: 35,
        rarity: 1,
        abilities: [`${element}_bolt`],
      },
      {
        tier: 'normal',
        footprint: '2x2',
        hp: 62,
        dmg: 18,
        ap: 28,
        xp: 80,
        rarity: 2,
        abilities: [`${element}_bolt`, `${element}_nova`],
      },
      {
        tier: 'greater',
        footprint: '3x3',
        hp: 135,
        dmg: 30,
        ap: 30,
        xp: 180,
        rarity: 3,
        abilities: [`${element}_bolt`, `${element}_nova`, `${element}_cataclysm`],
      },
    ];

    return tiers.map<MonsterTemplate>((t) => ({
      id: `elem_${t.tier}_${element}`,
      name: `${cap(t.tier)} ${cap(element)} Elemental`,
      family: 'elemental',
      role: 'caster',
      uniqueRole: `${t.tier}_elemental`,
      footprint: t.footprint,
      elementalTier: t.tier,
      elementalSchool: element,
      rarityTier: t.rarity,
      canBurst: t.tier === 'greater',
      baseHp: t.hp,
      baseDamage: t.dmg,
      attackRange: 5,
      attackApCost: t.ap,
      xpReward: t.xp,
      resistances: [element],
      weaknesses: [OPPOSING_ELEMENT[element]],
      abilities: t.abilities,
      trait: `Unaligned ${cap(t.tier)} ${cap(element)} Elemental; turns hostile when magic is cast`,
    }));
  },
);

/**
 * Slime Family (3 sub-species):
 * - Splitting Slime (1x1 and 2x2)
 * - Elemental Non-Splitting Slimes across ALL 6 elements (1x1 and 2x2)
 * - Amorphous Ooze (per-square HP, feeds on corpses at attackDamage rate, uncapped growth)
 * - Gelatinous Cube (2x2 and 3x3, must touch a wall, Acid + Engulf)
 */
export const SLIME_FAMILY_TEMPLATES: readonly MonsterTemplate[] = [
  // Splitting Slimes (1x1 and 2x2)
  {
    id: 'slime_split_1x1',
    name: 'Splitting Slime',
    family: 'slime',
    role: 'minion',
    uniqueRole: 'splitting_slime',
    footprint: '1x1',
    slimeSubspecies: 'splitting',
    rarityTier: 1,
    baseHp: 22,
    baseDamage: 8,
    attackRange: 1,
    attackApCost: 28,
    xpReward: 28,
    weaknesses: ['fire', 'frost'],
    abilities: ['acid_splash', 'split_on_hit'],
    trait: 'Normal splitting slime (1×1); ignores Fungoloids; aggros on proximity',
  },
  {
    id: 'slime_split_2x2',
    name: 'Giant Splitting Slime',
    family: 'slime',
    role: 'brute',
    uniqueRole: 'splitting_slime',
    footprint: '2x2',
    slimeSubspecies: 'splitting',
    rarityTier: 2,
    baseHp: 58,
    baseDamage: 14,
    attackRange: 1,
    attackApCost: 30,
    xpReward: 68,
    weaknesses: ['fire', 'frost'],
    abilities: ['acid_splash', 'split_into_smaller'],
    trait: 'Giant splitting slime (2×2); divides when damaged; ignores Fungoloids',
  },

  // Elemental Non-Splitting Slimes across ALL 6 elemental schools (1x1 and 2x2)
  ...ALL_SIX_ELEMENTS.flatMap((el): MonsterTemplate[] => [
    {
      id: `slime_${el}_1x1`,
      name: `${cap(el)} Slime`,
      family: 'slime',
      role: 'minion',
      uniqueRole: 'elemental_slime',
      footprint: '1x1',
      slimeSubspecies: 'elemental',
      elementalSchool: el,
      rarityTier: 1,
      baseHp: 26,
      baseDamage: 10,
      attackRange: 2,
      attackApCost: 26,
      xpReward: 34,
      resistances: [el],
      weaknesses: [OPPOSING_ELEMENT[el]],
      abilities: [`${el}_glob`],
      trait: `Non-splitting ${cap(el)} Slime (1×1); ignores Fungoloids; aggros on proximity`,
    },
    {
      id: `slime_${el}_2x2`,
      name: `Giant ${cap(el)} Slime`,
      family: 'slime',
      role: 'brute',
      uniqueRole: 'elemental_slime',
      footprint: '2x2',
      slimeSubspecies: 'elemental',
      elementalSchool: el,
      rarityTier: 2,
      baseHp: 64,
      baseDamage: 16,
      attackRange: 2,
      attackApCost: 28,
      xpReward: 78,
      resistances: [el],
      weaknesses: [OPPOSING_ELEMENT[el]],
      abilities: [`${el}_glob`, `${el}_surge`],
      trait: `Non-splitting ${cap(el)} Slime (2×2); ignores Fungoloids; aggros on proximity`,
    },
  ]),

  // Amorphous Ooze (per-square HP, corpse feeding at attackDamage rate, uncapped growth)
  {
    id: 'slime_amorphous_ooze',
    name: 'Creeping Ooze',
    family: 'slime',
    role: 'brute',
    uniqueRole: 'amorphous_ooze',
    footprint: 'amorphous',
    slimeSubspecies: 'ooze',
    rarityTier: 2,
    baseHp: 18,
    baseDamage: 10,
    attackRange: 1,
    attackApCost: 28,
    xpReward: 55,
    weaknesses: ['fire'],
    abilities: ['corpse_absorb', 'amorphous_creep'],
    trait:
      'Amorphous Ooze — per-square HP; consumes corpses at attack-damage rate, healing first then growing new squares (uncapped)',
  },

  // Gelatinous Cubes (2x2 & 3x3, must touch a wall, Acid + Engulf)
  {
    id: 'slime_cube_2x2',
    name: 'Gelatinous Cube',
    family: 'slime',
    role: 'brute',
    uniqueRole: 'gelatinous_cube',
    footprint: '2x2',
    slimeSubspecies: 'cube',
    mustTouchWall: true,
    rarityTier: 2,
    baseHp: 74,
    baseDamage: 16,
    attackRange: 1,
    attackApCost: 30,
    xpReward: 95,
    weaknesses: ['fire'],
    abilities: ['engulf_acid'],
    trait: '2×2 Gelatinous Cube — must stay touching a wall; Acid + Engulf stun',
  },
  {
    id: 'slime_cube_3x3',
    name: 'Colossal Gelatinous Cube',
    family: 'slime',
    role: 'brute',
    uniqueRole: 'gelatinous_cube',
    footprint: '3x3',
    slimeSubspecies: 'cube',
    mustTouchWall: true,
    rarityTier: 3,
    baseHp: 155,
    baseDamage: 26,
    attackRange: 1,
    attackApCost: 32,
    xpReward: 210,
    weaknesses: ['fire'],
    abilities: ['engulf_acid', 'acidic_sweep'],
    trait: '3×3 Gelatinous Cube — must stay touching a wall; massive Acid + Engulf',
  },
];

/**
 * Generates a Skeleton (fast, low HP) or Zombie (slow, strong, high resistance to everything except Fire)
 * Undead variant of any living dungeon monster.
 */
export function createUndeadVariantTemplate(
  base: MonsterTemplate,
  kind: UndeadTemplateKind,
): MonsterTemplate {
  const isSkeleton = kind === 'skeleton';
  const baseRarity = base.footprint === '3x3' ? 3 : base.footprint === '2x2' ? 2 : 1;
  return {
    ...base,
    id: `undead_${kind}_${base.id}`,
    name: `${isSkeleton ? 'Skeleton' : 'Zombie'} ${base.name}`,
    family: 'undead',
    undeadKind: kind,
    rarityTier: baseRarity,
    baseHp: Math.max(6, Math.round(base.baseHp * (isSkeleton ? 0.55 : 1.35))),
    baseDamage: Math.max(3, Math.round(base.baseDamage * (isSkeleton ? 1.0 : 1.3))),
    attackApCost: Math.max(14, Math.round(base.attackApCost * (isSkeleton ? 0.72 : 1.35))),
    weaknesses: isSkeleton ? ['light', 'fire'] : ['fire'],
    resistances: isSkeleton ? ['dark'] : ['physical', 'frost', 'earth', 'air', 'light', 'dark'],
    trait: isSkeleton
      ? `Fast, low-HP Skeleton variant of ${base.name}; unaligned, hostile to everything`
      : `Slow, strong Zombie variant of ${base.name} with high resistance to everything except Fire; unaligned, hostile to everything`,
  };
}

/**
 * Depth-Weighted Rarity selector for 3rd-party monsters (GAME_DESIGN.md §8):
 * Any variety and size can appear on ANY floor, but Tier 2 and especially Tier 3
 * (Greater Elementals, 3×3 Cubes, giant Undead) are increasingly rare on early floors.
 */
export function rollThirdPartyRarityTier(floor: number, rng: SeededRng): 1 | 2 | 3 {
  const clamped = Math.max(1, Math.min(100, floor));
  // Tier 3 (largest/strongest): 0.8% on F1 -> 22% by F100 (extremely rare early)
  const tier3Chance = 0.008 + ((clamped - 1) / 99) * 0.212;
  // Tier 2 (normal/2x2/ooze): 10% on F1 -> 45% by F100
  const tier2Chance = 0.1 + ((clamped - 1) / 99) * 0.35;

  const roll = rng.nextFloat();
  if (roll < tier3Chance) return 3;
  if (roll < tier3Chance + tier2Chance) return 2;
  return 1;
}

/**
 * Picks a depth-weighted 3rd-party monster template (Elemental, Slime/Ooze/Cube, or Skeleton/Zombie variant).
 */
export function pickDepthWeightedThirdParty(
  floor: number,
  livingDungeonPool: readonly MonsterTemplate[],
  rng: SeededRng,
): { kind: 'slime' | 'undead' | 'elemental'; template: MonsterTemplate } {
  const kind = rng.pick(['slime', 'undead', 'elemental'] as const);
  const tier = rollThirdPartyRarityTier(floor, rng);

  if (kind === 'elemental') {
    const matches = ELEMENTAL_TEMPLATES.filter((t) => (t.rarityTier ?? 1) === tier);
    const tpl = rng.pick(matches.length > 0 ? matches : ELEMENTAL_TEMPLATES);
    return { kind, template: tpl };
  }

  if (kind === 'slime') {
    const matches = SLIME_FAMILY_TEMPLATES.filter((t) => (t.rarityTier ?? 1) === tier);
    const tpl = rng.pick(matches.length > 0 ? matches : SLIME_FAMILY_TEMPLATES);
    return { kind, template: tpl };
  }

  // Undead: Skeleton (fast) or Zombie (strong) variant of a living dungeon monster
  const undeadKind: UndeadTemplateKind = rng.chance(0.5) ? 'skeleton' : 'zombie';
  const eligible = livingDungeonPool.filter((m) => {
    const mTier = m.footprint === '3x3' ? 3 : m.footprint === '2x2' ? 2 : 1;
    return mTier <= tier;
  });
  const base = rng.pick(eligible.length > 0 ? eligible : livingDungeonPool);
  return { kind: 'undead', template: createUndeadVariantTemplate(base, undeadKind) };
}
