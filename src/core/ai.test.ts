import { describe, expect, it } from 'vitest';
import { decideAiAction, selectLeaderFocusTarget } from './ai';
import { createEmptyMap, setTile } from './grid';
import { MAX_AP_PER_TURN, type CombatUnit } from './types';

function makeUnit(
  id: string,
  faction: CombatUnit['faction'],
  x: number,
  y: number,
  extra?: Partial<CombatUnit>,
): CombatUnit {
  return {
    id,
    name: id,
    faction,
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
    ...extra,
  };
}

describe('role-based tactical AI controller', () => {
  it('snatcher picks up an adjacent downed villager and sprints toward escape tile', () => {
    const map = createEmptyMap(8, 3);
    setTile(map, { x: 7, y: 1 }, { kind: 'escape' });

    const snatcher = makeUnit('snatcher-1', 'enemy', 2, 1, { role: 'snatcher' });
    const downedVillager = makeUnit('villager-1', 'npc', 3, 1, { downed: true, hp: 0 });

    const pickAction = decideAiAction(map, snatcher, [snatcher, downedVillager]);
    expect(pickAction).toMatchObject({ type: 'pickup', targetId: 'villager-1' });

    const carryingSnatcher = makeUnit('snatcher-1', 'enemy', 2, 1, {
      role: 'snatcher',
      carryingUnitId: 'villager-1',
    });
    const sprintAction = decideAiAction(map, carryingSnatcher, [carryingSnatcher, downedVillager]);
    expect(sprintAction.type).toBe('move');
    if (sprintAction.type === 'move') {
      expect(sprintAction.path.at(-1)).toEqual({ x: 7, y: 1 });
    }
  });

  it('ranged enemy seeks directional cover with LOS before firing', () => {
    const map = createEmptyMap(8, 5);
    // Half cover at (4, 2) protects tile (5, 2) from hero at (1, 2)
    setTile(map, { x: 4, y: 2 }, { kind: 'half_cover' });

    const hero = makeUnit('hero-1', 'player', 1, 2);
    const slinger = makeUnit('slinger-1', 'enemy', 5, 3, { role: 'ranged' });

    const decision = decideAiAction(map, slinger, [hero, slinger]);
    expect(decision.type).toBe('move');
    if (decision.type === 'move') {
      expect(decision.path.at(-1)).toEqual({ x: 5, y: 2 });
    }
  });

  it('minion prioritizes the target designated by an intelligent leader', () => {
    const map = createEmptyMap(8, 5);
    const leader = makeUnit('leader-1', 'enemy', 4, 2, { role: 'leader' });
    const minion = makeUnit('minion-1', 'enemy', 3, 2, { role: 'minion' });
    const healthyHero = makeUnit('hero-full', 'player', 2, 2, { hp: 25 });
    const woundedHero = makeUnit('hero-low', 'player', 3, 1, { hp: 6 });

    const focusId = selectLeaderFocusTarget(leader, [leader, minion, healthyHero, woundedHero]);
    expect(focusId).toBe('hero-low');

    const minionDecision = decideAiAction(map, minion, [leader, minion, healthyHero, woundedHero], {
      leaderFocusTargetId: focusId,
    });
    expect(minionDecision).toMatchObject({ type: 'attack', targetId: 'hero-low' });
  });
});
