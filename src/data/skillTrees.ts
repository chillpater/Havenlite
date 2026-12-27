import type {
  ItemTreeId,
  MagicTreeId,
  RaceId,
  SkillNodeDef,
  SkillTreeDef,
  SkillTreeId,
  StatKey,
} from '../core/types';

function buildStandardBranchNodes(
  treeId: ItemTreeId | MagicTreeId,
  label: string,
  exclusiveRace?: RaceId,
): SkillNodeDef[] {
  const p = (suffix: string): string => `${treeId}_${suffix}`;
  const isMagic =
    treeId === 'frost' ||
    treeId === 'fire' ||
    treeId === 'earth' ||
    treeId === 'air' ||
    treeId === 'light' ||
    treeId === 'dark' ||
    treeId === 'animal_summoning';

  const nodes: SkillNodeDef[] = [
    {
      id: p('basics'),
      treeId,
      name: `${label} Basics`,
      description: `Core proficiency with ${label}.`,
      maxRank: 10,
      prerequisites: [],
      grantsSkillId: p('skill_basic'),
    },
    {
      id: p('power'),
      treeId,
      name: `${label} Power`,
      description: `Increases ${label} damage or potency per rank.`,
      maxRank: 10,
      prerequisites: [p('basics')],
    },
    {
      id: p('tempo'),
      treeId,
      name: `${label} Tempo`,
      description: `Reduces AP cost or cooldown for ${label} actions.`,
      maxRank: 5,
      prerequisites: [p('basics')],
    },
    {
      id: p('precision'),
      treeId,
      name: `${label} Precision`,
      description: `Improves accuracy and critical chance for ${label}.`,
      maxRank: 5,
      prerequisites: [p('power')],
    },
    {
      id: p('reaction'),
      treeId,
      name: isMagic ? `${label} Ward` : `${label} Overwatch`,
      description: isMagic
        ? `Unlocks an AP+cooldown ${label} reactive ward.`
        : `Unlocks an Othercide-style Reaction/Overwatch interrupt for ${label}.`,
      maxRank: 5,
      prerequisites: [p('tempo')],
      grantsSkillId: p('skill_reaction'),
    },
    {
      id: p('technique'),
      treeId,
      name: `${label} Technique`,
      description: `Unlocks an advanced tactical ${label} active skill.`,
      maxRank: 8,
      prerequisites: [p('power'), p('tempo')],
      grantsSkillId: p('skill_advanced'),
    },
    {
      id: p('racial_branch'),
      treeId,
      name:
        exclusiveRace === 'dwarf'
          ? 'Dwarven Blackpowder'
          : exclusiveRace === 'elf'
            ? 'Elven Wildbond'
            : `Ancestral ${label}`,
      description:
        exclusiveRace === 'dwarf'
          ? 'Dwarf-only heavy scatter mastery.'
          : exclusiveRace === 'elf'
            ? 'Elf-only summon synergy & spirit bond.'
            : 'Race-attuned specialization node.',
      maxRank: 5,
      prerequisites: [p('precision')],
      allowedRaces: exclusiveRace ? [exclusiveRace] : ['dwarf', 'elf'],
    },
    {
      id: p('mastery'),
      treeId,
      name: `${label} Mastery`,
      description: `Apex mastery of ${label}, unlocking capstone scaling.`,
      maxRank: 10,
      prerequisites: [p('technique'), p('reaction')],
      grantsSkillId: p('skill_capstone'),
    },
  ];

  return nodes;
}

const STAT_NODES: SkillNodeDef[] = (
  [
    ['vitality', 'Vitality', 'Increases Max HP per rank.'],
    ['might', 'Might', 'Increases melee damage and carry capacity per rank.'],
    ['agility', 'Agility', 'Increases accuracy, evade, and critical chance per rank.'],
    ['intellect', 'Intellect', 'Increases magic potency and summon strength per rank.'],
    ['resolve', 'Resolve', 'Increases miasma and status resistance per rank.'],
    ['perception', 'Perception', 'Increases ranged accuracy and Fog of War vision per rank.'],
  ] as ReadonlyArray<[StatKey, string, string]>
).map(([stat, name, desc]) => ({
  id: `stat_${stat}`,
  treeId: 'stats',
  name,
  description: desc,
  maxRank: 10,
  prerequisites: [],
}));

const ITEM_TREE_SPECS: ReadonlyArray<[ItemTreeId, string, RaceId | undefined]> = [
  ['polearm', 'Polearm', undefined],
  ['bow', 'Bow', undefined],
  ['heavy', 'Heavy (Axe/Mace)', undefined],
  ['sword', 'Sword', undefined],
  ['knife', 'Knife', undefined],
  ['potions', 'Potions', undefined],
  ['blunderbuss', 'Blunderbuss', 'dwarf'],
];

const MAGIC_TREE_SPECS: ReadonlyArray<[MagicTreeId, string, RaceId | undefined]> = [
  ['frost', 'Frost Magic', undefined],
  ['fire', 'Fire Magic', undefined],
  ['earth', 'Earth Magic', undefined],
  ['air', 'Air Magic', undefined],
  ['light', 'Light Magic', undefined],
  ['dark', 'Dark Magic', undefined],
  ['animal_summoning', 'Animal Summoning', 'elf'],
];

/**
 * Full v1.0 skill tree catalog (T4.3):
 * - 1 always-open 6-Stat tree
 * - 7 Item trees (8 nodes each, 5–10 ranks/node)
 * - 7 Magic trees (8 nodes each, 5–10 ranks/node)
 */
export const SKILL_TREES: Readonly<Record<SkillTreeId, SkillTreeDef>> = {
  stats: {
    id: 'stats',
    name: 'Core Stats',
    category: 'stats',
    nodes: STAT_NODES,
  },
  ...(Object.fromEntries(
    ITEM_TREE_SPECS.map(([id, name, exclusiveRace]) => [
      id,
      {
        id,
        name,
        category: 'item' as const,
        ...(exclusiveRace ? { exclusiveRace } : {}),
        nodes: buildStandardBranchNodes(id, name, exclusiveRace),
      },
    ]),
  ) as Record<ItemTreeId, SkillTreeDef>),
  ...(Object.fromEntries(
    MAGIC_TREE_SPECS.map(([id, name, exclusiveRace]) => [
      id,
      {
        id,
        name,
        category: 'magic' as const,
        ...(exclusiveRace ? { exclusiveRace } : {}),
        nodes: buildStandardBranchNodes(id, name, exclusiveRace),
      },
    ]),
  ) as Record<MagicTreeId, SkillTreeDef>),
};

export const ALL_SKILL_TREES: readonly SkillTreeDef[] = Object.values(SKILL_TREES);

export function getSkillNode(nodeId: string): SkillNodeDef | undefined {
  for (const tree of ALL_SKILL_TREES) {
    const found = tree.nodes.find((n) => n.id === nodeId);
    if (found) return found;
  }
  return undefined;
}
