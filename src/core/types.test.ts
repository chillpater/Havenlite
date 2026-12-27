import { describe, expect, it } from 'vitest';
import {
  BURST_AP_THRESHOLD,
  BURST_CT_PENALTY,
  FLOORS_PER_MONSTER_FAMILY,
  MAX_AP_PER_TURN,
  MAX_SQUAD_SIZE,
  RETIREMENT_TREE_UNLOCK_POINTS,
  SAVE_SCHEMA_VERSION,
  SAVE_SLOT_COUNT,
  STORY_TARGET_FLOOR,
} from './types';

describe('core domain constants', () => {
  it('matches locked 100-AP timeline and Burst constants', () => {
    expect(MAX_AP_PER_TURN).toBe(100);
    expect(BURST_AP_THRESHOLD).toBe(50);
    expect(BURST_CT_PENALTY).toBe(35);
  });

  it('matches Story Mode floor caps per difficulty', () => {
    expect(STORY_TARGET_FLOOR.easy).toBe(50);
    expect(STORY_TARGET_FLOOR.normal).toBe(100);
    expect(STORY_TARGET_FLOOR.hard).toBe(100);
  });

  it('matches progression, squad, and save invariants', () => {
    expect(MAX_SQUAD_SIZE).toBe(4);
    expect(SAVE_SLOT_COUNT).toBe(3);
    expect(SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(1);
    expect(RETIREMENT_TREE_UNLOCK_POINTS).toBe(5);
    expect(FLOORS_PER_MONSTER_FAMILY).toBe(10);
  });
});
