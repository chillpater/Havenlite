import type { HeroStats, ItemTreeId, MagicTreeId, RaceId } from '../core/types';

export interface RaceDefinition {
  id: RaceId;
  name: string;
  description: string;
  /** How this race is unlocked for Barracks recruitment. */
  unlockMethod: string;
  startingStats: HeroStats;
  baseMaxHp: number;
  exclusiveItemTree?: ItemTreeId;
  exclusiveMagicTree?: MagicTreeId;
  innateTrait: string;
}

/** 3 launch hero races for v1.0 (GAME_DESIGN.md §8). */
export const LAUNCH_RACES: Readonly<Record<RaceId, RaceDefinition>> = {
  human: {
    id: 'human',
    name: 'Human',
    description: 'Resilient villagers of Oakhaven; adaptable across every weapon and magic tree.',
    unlockMethod: 'Available from start',
    startingStats: { vitality: 5, might: 5, agility: 5, intellect: 5, resolve: 5, perception: 5 },
    baseMaxHp: 24,
    innateTrait: 'Adaptable (+10% XP gain)',
  },
  dwarf: {
    id: 'dwarf',
    name: 'Dwarf',
    description: 'Stout tunnel-fighters resistant to miasma with exclusive Blunderbuss mastery.',
    unlockMethod: 'Rescue a Dwarf captive on Floors 6–10',
    startingStats: { vitality: 7, might: 6, agility: 3, intellect: 4, resolve: 7, perception: 4 },
    baseMaxHp: 30,
    exclusiveItemTree: 'blunderbuss',
    innateTrait: 'Stoneblood (+2 Miasma Resolve & Blunderbuss access)',
  },
  elf: {
    id: 'elf',
    name: 'Elf',
    description: 'Keen-eyed rangers and mystics with exclusive Animal Summoning magic.',
    unlockMethod: 'Rescue an Elf captive on Floors 6–10',
    startingStats: { vitality: 4, might: 4, agility: 7, intellect: 6, resolve: 4, perception: 7 },
    baseMaxHp: 21,
    exclusiveMagicTree: 'animal_summoning',
    innateTrait: 'Wildbond (+1 Vision & Animal Summoning tree)',
  },
};

export const RACE_LIST: readonly RaceDefinition[] = [
  LAUNCH_RACES.human,
  LAUNCH_RACES.dwarf,
  LAUNCH_RACES.elf,
];
