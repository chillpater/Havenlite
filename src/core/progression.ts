import {
  ALL_SKILL_TREES,
  getMagicSpokesForRace,
  getMartialSpokesForRace,
  getSkillNode,
  SKILL_TREES,
} from '../data/skillTrees';
import {
  RETIREMENT_TREE_UNLOCK_POINTS,
  type Hero,
  type ItemTreeId,
  type MagicTreeId,
  type RaceId,
  type SkillNodeDef,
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

/** Checks race compatibility for a tree (enforces Dwarf Blunderbuss<->Bow & Elf Summoning<->Dark). */
export function isTreeAllowedForRace(race: RaceId, treeId: SkillTreeId): boolean {
  const tree = SKILL_TREES[treeId];
  if (tree.exclusiveRace && tree.exclusiveRace !== race) return false;
  if (tree.excludedRaces?.includes(race)) return false;
  return true;
}

/** Checks whether `treeId` is currently unlocked and accessible for `hero`. */
export function isTreeUnlockedForHero(
  hero: Hero,
  village: VillageState,
  treeId: SkillTreeId,
): boolean {
  if (!isTreeAllowedForRace(hero.race, treeId)) {
    return false;
  }
  const tree = SKILL_TREES[treeId];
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
  if (!isTreeAllowedForRace(hero.race, itemTreeId)) return hero;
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
  if (!isTreeAllowedForRace(hero.race, magicTreeId)) return hero;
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

/**
 * Pure numerical scaling multiplier for a node at `rank` (Rank 1 = 1.0x; Ranks 2..10 add steady %).
 */
export function getNodeScalingMultiplier(node: SkillNodeDef, rank: number): number {
  if (rank <= 1) return 1.0;
  const pct = node.scalingPerRankPct ?? 0;
  return 1 + ((rank - 1) * pct) / 100;
}

export interface UnlockedActiveSkill {
  node: SkillNodeDef;
  rank: number;
  scalingMultiplier: number;
}

/**
 * Weapon-bound Actives + Always-On Magic/Potions Actives (GAME_DESIGN.md §8):
 * - Weapon tree active skills require that matching weapon type equipped.
 * - Magic trees and Potions active skills are always available once ranked.
 */
export function getAvailableActiveSkillsForHero(hero: Hero): UnlockedActiveSkill[] {
  const equippedWeaponTree = hero.equipment.weapon?.itemTreeId;
  const results: UnlockedActiveSkill[] = [];

  for (const [nodeId, rank] of Object.entries(hero.skillProgress.nodeRanks)) {
    if (rank < 1) continue;
    const node = getSkillNode(nodeId);
    if (!node || node.nodeKind !== 'active') continue;
    const tree = SKILL_TREES[node.treeId];
    if (tree.category === 'item' && tree.id !== 'potions' && tree.id !== equippedWeaponTree) {
      continue;
    }
    results.push({
      node,
      rank,
      scalingMultiplier: getNodeScalingMultiplier(node, rank),
    });
  }

  return results;
}

export interface CarryOverPassive {
  node: SkillNodeDef;
  rank: number;
  bonusPct: number;
}

/**
 * Carry-Over Passives (GAME_DESIGN.md §8):
 * Passive nodes from ANY Item or Magic tree remain active even when switching weapons.
 */
export function getCarryOverPassivesForHero(hero: Hero): CarryOverPassive[] {
  const results: CarryOverPassive[] = [];
  for (const [nodeId, rank] of Object.entries(hero.skillProgress.nodeRanks)) {
    if (rank < 1) continue;
    const node = getSkillNode(nodeId);
    if (!node || node.nodeKind !== 'passive') continue;
    results.push({
      node,
      rank,
      bonusPct: rank * (node.scalingPerRankPct ?? 0),
    });
  }
  return results;
}

export interface InvestCheck {
  canInvest: boolean;
  reason?: string;
}

/**
 * 1-Rank Pass-Through prerequisite check (GAME_DESIGN.md §8):
 * Investing 1 point in each parent immediately unlocks its children; Ranks 2..maxRank scale numerically.
 */
export function canInvestSkillNode(hero: Hero, village: VillageState, nodeId: string): InvestCheck {
  if (hero.unspentSkillPoints < 1) {
    return { canInvest: false, reason: 'No unspent skill points.' };
  }
  const node = getSkillNode(nodeId);
  if (!node) {
    return { canInvest: false, reason: `Unknown skill node: ${nodeId}` };
  }
  if (!isTreeUnlockedForHero(hero, village, node.treeId)) {
    if (!isTreeAllowedForRace(hero.race, node.treeId)) {
      return { canInvest: false, reason: `Not available to ${hero.race} heroes.` };
    }
    return {
      canInvest: false,
      reason:
        SKILL_TREES[node.treeId].category === 'magic'
          ? 'Requires Magic Tower & matching scroll use (or Magic Tower retirement unlock).'
          : 'Use this item in battle or retire a hero with 5 pts to Training Yard.',
    };
  }
  const currentRank = hero.skillProgress.nodeRanks[node.id] ?? 0;
  if (currentRank >= node.maxRank) {
    return { canInvest: false, reason: 'Node already at max rank.' };
  }
  for (const prereq of node.prerequisites) {
    if ((hero.skillProgress.nodeRanks[prereq] ?? 0) < 1) {
      return { canInvest: false, reason: `Requires Rank 1 in ${prereq}.` };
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

/** Validates all 15 skill tree graphs, 9-node active/passive ratios, and 6-spoke racial hub symmetry. */
export function validateSkillTreeGraphs(): string[] {
  const errors: string[] = [];

  for (const race of ['human', 'dwarf', 'elf'] as const) {
    if (getMartialSpokesForRace(race).length !== 6) {
      errors.push(`Race ${race} does not have 6 Martial spokes`);
    }
    if (getMagicSpokesForRace(race).length !== 6) {
      errors.push(`Race ${race} does not have 6 Magic spokes`);
    }
  }

  for (const tree of ALL_SKILL_TREES) {
    const ids = new Set(tree.nodes.map((n) => n.id));
    if (tree.category !== 'stats') {
      if (tree.nodes.length !== 9) {
        errors.push(`Tree ${tree.id} has ${tree.nodes.length} nodes (expected 9)`);
      }
      const actives = tree.nodes.filter((n) => n.nodeKind === 'active').length;
      const passives = tree.nodes.filter((n) => n.nodeKind === 'passive').length;
      if (actives < 5 || actives > 6) {
        errors.push(`Tree ${tree.id} has ${actives} actives (expected 5–6)`);
      }
      if (passives < 3 || passives > 4) {
        errors.push(`Tree ${tree.id} has ${passives} passives (expected 3–4)`);
      }
    }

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
