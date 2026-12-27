import { describe, expect, it } from 'vitest';
import { createEmptyMap, setTile } from './grid';
import { armReactionStance, evaluateReactions, expireReactionOnTurnStart } from './reactions';
import { MAX_AP_PER_TURN, type CombatUnit } from './types';

function makeUnit(id: string, faction: CombatUnit['faction'], x: number, y: number): CombatUnit {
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
  };
}

describe('Reaction / Overwatch interrupt system', () => {
  it('arms a reaction stance, spends AP, and interrupts enemy movement in range & LOS', () => {
    const map = createEmptyMap(8, 5);
    const archer = armReactionStance(
      makeUnit('archer', 'player', 1, 2),
      {
        id: 'overwatch-1',
        skillId: 'bow_overwatch',
        trigger: 'enemy_enters_range',
        range: 5,
        remainingTriggers: 1,
      },
      30,
    );
    expect(archer.apRemaining).toBe(70);
    expect(archer.apSpentThisTurn).toBe(30);

    const goblin = makeUnit('goblin', 'enemy', 4, 2);
    const result = evaluateReactions(map, [archer, goblin], 'enemy_moves', 'goblin', {
      x: 4,
      y: 2,
    });

    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({
      reactorId: 'archer',
      targetId: 'goblin',
      skillId: 'bow_overwatch',
    });
    // Consumed single trigger
    expect(result.units.find((u) => u.id === 'archer')?.reaction).toBeNull();
  });

  it('does not trigger when blocked by a wall or out of range', () => {
    const map = createEmptyMap(8, 5);
    setTile(map, { x: 3, y: 2 }, { kind: 'wall' });

    const archer = armReactionStance(
      makeUnit('archer', 'player', 1, 2),
      {
        id: 'overwatch-1',
        skillId: 'bow_overwatch',
        trigger: 'enemy_enters_range',
        range: 5,
        remainingTriggers: 1,
      },
      25,
    );
    const goblin = makeUnit('goblin', 'enemy', 5, 2);

    const blocked = evaluateReactions(map, [archer, goblin], 'enemy_moves', 'goblin', {
      x: 5,
      y: 2,
    });
    expect(blocked.events).toHaveLength(0);
    expect(blocked.units.find((u) => u.id === 'archer')?.reaction).not.toBeNull();
  });

  it('triggers on ally-attack reaction and expires cleanly on turn start', () => {
    const map = createEmptyMap(6, 6);
    const guardian = armReactionStance(
      makeUnit('guardian', 'player', 2, 2),
      {
        id: 'guard-react',
        skillId: 'polearm_intercept',
        trigger: 'enemy_attacks_ally',
        range: 3,
        remainingTriggers: 1,
      },
      25,
    );
    const goblin = makeUnit('goblin', 'enemy', 3, 2);

    const triggered = evaluateReactions(map, [guardian, goblin], 'enemy_attacks_ally', 'goblin', {
      x: 3,
      y: 2,
    });
    expect(triggered.events).toHaveLength(1);

    const expired = expireReactionOnTurnStart(guardian);
    expect(expired.reaction).toBeNull();
  });
});
