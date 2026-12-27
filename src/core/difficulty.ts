import { MAX_SQUAD_SIZE, STORY_TARGET_FLOOR, type Difficulty, type GameMode } from './types';

export interface DifficultyPreset {
  id: Difficulty;
  label: string;
  description: string;
  startingMusterPoints: number;
  introGoblinCount: number;
  enemyHpMultiplier: number;
  enemyDamageMultiplier: number;
  storyTargetFloor: number;
}

export const VILLAGER_ACTIVATION_COST = 10;

export const DIFFICULTY_PRESETS: Readonly<Record<Difficulty, DifficultyPreset>> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    description: '100 muster pts, 5 intro goblins. Story ends at Floor 50 → Normal transition.',
    startingMusterPoints: 100,
    introGoblinCount: 5,
    enemyHpMultiplier: 0.85,
    enemyDamageMultiplier: 0.85,
    storyTargetFloor: STORY_TARGET_FLOOR.easy,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    description:
      '80 muster pts (4 villagers + weapon + item each), 7 goblins. Story ends at Floor 100.',
    startingMusterPoints: 80,
    introGoblinCount: 7,
    enemyHpMultiplier: 1.0,
    enemyDamageMultiplier: 1.0,
    storyTargetFloor: STORY_TARGET_FLOOR.normal,
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    description: '62 muster pts, 10 intro goblins, deadlier foes. Story ends at Floor 100.',
    startingMusterPoints: 62,
    introGoblinCount: 10,
    enemyHpMultiplier: 1.2,
    enemyDamageMultiplier: 1.15,
    storyTargetFloor: STORY_TARGET_FLOOR.hard,
  },
};

export interface LockedPlaythroughConfig {
  readonly mode: GameMode;
  readonly difficulty: Difficulty;
  readonly locked: true;
  readonly targetFloor: number | null;
}

export function getStoryTargetFloor(mode: GameMode, difficulty: Difficulty): number | null {
  return mode === 'story' ? STORY_TARGET_FLOOR[difficulty] : null;
}

/** Creates an immutable, permanently locked playthrough configuration. */
export function createLockedPlaythroughConfig(
  mode: GameMode,
  difficulty: Difficulty,
): LockedPlaythroughConfig {
  return Object.freeze({
    mode,
    difficulty,
    locked: true as const,
    targetFloor: getStoryTargetFloor(mode, difficulty),
  });
}

export interface MusterSelectionEntry {
  villagerId: string;
  weaponCost: number;
  itemCost: number;
}

export interface MusterBudgetValidation {
  valid: boolean;
  spentPoints: number;
  remainingPoints: number;
  error?: string;
}

/**
 * Validates a muster selection against the locked difficulty's point budget
 * and maximum squad size (1..4 villagers).
 */
export function validateMusterBudget(
  difficulty: Difficulty,
  selections: readonly MusterSelectionEntry[],
): MusterBudgetValidation {
  const budget = DIFFICULTY_PRESETS[difficulty].startingMusterPoints;
  const spentPoints = selections.reduce(
    (sum, s) => sum + VILLAGER_ACTIVATION_COST + s.weaponCost + s.itemCost,
    0,
  );
  const remainingPoints = budget - spentPoints;

  if (selections.length < 1) {
    return {
      valid: false,
      spentPoints,
      remainingPoints,
      error: 'Activate at least 1 villager to defend the village.',
    };
  }
  if (selections.length > MAX_SQUAD_SIZE) {
    return {
      valid: false,
      spentPoints,
      remainingPoints,
      error: `Maximum squad size is ${MAX_SQUAD_SIZE} villagers.`,
    };
  }
  if (remainingPoints < 0) {
    return {
      valid: false,
      spentPoints,
      remainingPoints,
      error: `Over muster budget by ${Math.abs(remainingPoints)} pts.`,
    };
  }

  return { valid: true, spentPoints, remainingPoints };
}
