import { ALL_SKILL_TREES, getSkillNode, SKILL_TREES } from '../data/skillTrees';
import {
  RETIREMENT_TREE_UNLOCK_POINTS,
  type Hero,
  type ItemTreeId,
  type MagicTreeId,
  type SkillTreeId,
  type StatKey,
  type VillageState,
} from './types';

export function xpRequiredForNextLevel(currentLevel: number): number {
  return 100 + currentLevel * 60;
}

/**
 * Grants XP to `hero` (with Human +10% Adaptable trait), leveling up and awarding
 * 1 Skill Point per level gained. Pure function.
 */
export function grantHeroXp(hero: Hero, baseXp: number): { hero: Hero; levelsGained: number } {
  const multiplier = hero.race === 'human' ? 1.1 : 1.0;
  let xp = hero.xp + Math.round(Math.max(0, baseXp) * multiplier);
  let level = hero.level;
  let unspentSkillPoints = hero.unspentSkillPoints;
  let levelsGained = 0;

  while (xp >= xpRequiredForNextLevel(level)) {
    xp -= xpRequiredForNextLevel(level);
    level += 1;
    unspentSkillPoints += 1;
    levelsGained += 1;
  }

  return {
    hero: { ...hero, level, xp, unspentSkillPoints },
    levelsGained,
  };
}

/** Checks whether `treeId` is currently unlocked and accessible for `hero`. */
export function isTreeUnlockedForHero(
  hero: Hero,
  village: VillageState,
  treeId: SkillTreeId,
): boolean {
  const tree = SKILL_TREES[treeId];
  if (tree.exclusiveRace && tree.exclusiveRace !== hero.race) {
    return false;
  }
  if (tree.category === 'stats') {
    return true;
  }
  if (tree.category === 'item') {
    const id = treeId as ItemTreeId;
    return (
      village.unlockedItemTrees.includes(id) ||
      hero.skillProgress.battleUnlockedItemTrees.includes(id)
    );
  }
  // Magic trees require Magic Tower built (level >= 1)
  if (village.buildingLevels.magic_tower < 1) {
    return false;
  }
  const magicId = treeId as MagicTreeId;
  return (
    village.unlockedMagicTrees.includes(magicId) ||
    hero.skillProgress.scrollUnlockedMagicTrees.includes(magicId)
  );
}

/** Unlocks an item skill tree on `hero` after using that item type in battle. */
export function recordBattleItemUse(hero: Hero, itemTreeId: ItemTreeId): Hero {
  const tree = SKILL_TREES[itemTreeId];
  if (tree.exclusiveRace && tree.exclusiveRace !== hero.race) return hero;
  if (hero.skillProgress.battleUnlockedItemTrees.includes(itemTreeId)) return hero;

  return {
    ...hero,
    skillProgress: {
      ...hero.skillProgress,
      battleUnlockedItemTrees: [...hero.skillProgress.battleUnlockedItemTrees, itemTreeId],
    },
  };
}

/** Unlocks a magic skill tree on `hero` after using the matching magic scroll in battle. */
export function recordMagicScrollUse(
  hero: Hero,
  village: VillageState,
  magicTreeId: MagicTreeId,
): Hero {
  if (village.buildingLevels.magic_tower < 1) return hero;
  const tree = SKILL_TREES[magicTreeId];
  if (tree.exclusiveRace && tree.exclusiveRace !== hero.race) return hero;
  if (hero.skillProgress.scrollUnlockedMagicTrees.includes(magicTreeId)) return hero;

  return {
    ...hero,
    skillProgress: {
      ...hero.skillProgress,
      scrollUnlockedMagicTrees: [...hero.skillProgress.scrollUnlockedMagicTrees, magicTreeId],
    },
  };
}

/** Total skill points invested by `hero` across all nodes in `treeId`. */
export function getPointsInvestedInTree(hero: Hero, treeId: SkillTreeId): number {
  const tree = SKILL_TREES[treeId];
  return tree.nodes.reduce((sum, node) => sum + (hero.skillProgress.nodeRanks[node.id] ?? 0), 0);
}

/** Returns item/magic tree IDs where `hero` has invested >= 5 points (eligible for retirement unlock). */
export function getRetirementUnlockableTrees(
  hero: Hero,
  category: 'item' | 'magic',
): Array<ItemTreeId | MagicTreeId> {
  return ALL_SKILL_TREES.filter(
    (t) =>
      t.category === category &&
      getPointsInvestedInTree(hero, t.id) >= RETIREMENT_TREE_UNLOCK_POINTS,
  ).map((t) => t.id as ItemTreeId | MagicTreeId);
}

export interface InvestCheck {
  canInvest: boolean;
  reason?: string;
}

export function canInvestSkillNode(hero: Hero, village: VillageState, nodeId: string): InvestCheck {
  if (hero.unspentSkillPoints < 1) {
    return { canInvest: false, reason: 'No unspent skill points.' };
  }
  const node = getSkillNode(nodeId);
  if (!node) {
    return { canInvest: false, reason: `Unknown skill node: ${nodeId}` };
  }
  if (!isTreeUnlockedForHero(hero, village, node.treeId)) {
    return {
      canInvest: false,
      reason:
        SKILL_TREES[node.treeId].category === 'magic'
          ? 'Requires Magic Tower & matching scroll use (or Magic Tower retirement unlock).'
          : 'Use this item in battle or retire a hero with 5 pts to Training Yard.',
    };
  }
  if (node.allowedRaces && !node.allowedRaces.includes(hero.race)) {
    return { canInvest: false, reason: `Restricted to ${node.allowedRaces.join('/')} heroes.` };
  }
  const currentRank = hero.skillProgress.nodeRanks[node.id] ?? 0;
  if (currentRank >= node.maxRank) {
    return { canInvest: false, reason: 'Node already at max rank.' };
  }
  for (const prereq of node.prerequisites) {
    if ((hero.skillProgress.nodeRanks[prereq] ?? 0) < 1) {
      return { canInvest: false, reason: `Requires prerequisite node ${prereq}.` };
    }
  }
  return { canInvest: true };
}

/**
 * Permanently invests 1 Skill Point into `nodeId` (no respec).
 * Automatically updates `baseStats` (and `maxHp` for Vitality) when investing in Stat nodes.
 */
export function investSkillPoint(hero: Hero, village: VillageState, nodeId: string): Hero {
  const check = canInvestSkillNode(hero, village, nodeId);
  if (!check.canInvest) {
    throw new Error(check.reason ?? 'Cannot invest skill point.');
  }

  const nextRank = (hero.skillProgress.nodeRanks[nodeId] ?? 0) + 1;
  const nextStats = { ...hero.baseStats };
  let nextMaxHp = hero.maxHp;
  let nextCurrentHp = hero.currentHp;

  if (nodeId.startsWith('stat_')) {
    const statKey = nodeId.slice('stat_'.length) as StatKey;
    nextStats[statKey] = (nextStats[statKey] ?? 0) + 1;
    if (statKey === 'vitality') {
      nextMaxHp += 3;
      nextCurrentHp += 3;
    }
  }

  return {
    ...hero,
    unspentSkillPoints: hero.unspentSkillPoints - 1,
    baseStats: nextStats,
    maxHp: nextMaxHp,
    currentHp: nextCurrentHp,
    skillProgress: {
      ...hero.skillProgress,
      nodeRanks: {
        ...hero.skillProgress.nodeRanks,
        [nodeId]: nextRank,
      },
    },
  };
}

/** Validates all skill tree graphs for broken prerequisites or dependency cycles. */
export function validateSkillTreeGraphs(): string[] {
  const errors: string[] = [];
  for (const tree of ALL_SKILL_TREES) {
    const ids = new Set(tree.nodes.map((n) => n.id));
    for (const node of tree.nodes) {
      if (node.maxRank < 5 || node.maxRank > 10) {
        errors.push(`Node ${node.id} maxRank ${node.maxRank} outside [5..10]`);
      }
      for (const pre of node.prerequisites) {
        if (!ids.has(pre)) {
          errors.push(`Node ${node.id} references missing prerequisite ${pre}`);
        }
        if (pre === node.id) {
          errors.push(`Node ${node.id} has self-cycle prerequisite`);
        }
      }
    }
  }
  return errors;
}
