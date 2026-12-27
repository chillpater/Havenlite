import { describe, expect, it } from 'vitest';
import {
  advancePathWithFogInterrupt,
  computeVisionRadius,
  isPosVisible,
  recomputeFogOfWar,
} from './fog';
import { createEmptyMap, getTile, setTile } from './grid';

describe('Fog of War vision system', () => {
  it('hides tiles behind walls and demotes previously visible tiles to explored', () => {
    const map = createEmptyMap(8, 5);
    setTile(map, { x: 4, y: 2 }, { kind: 'wall' });

    recomputeFogOfWar(map, [{ id: 'hero-1', pos: { x: 2, y: 2 }, visionRadius: 5 }]);

    expect(isPosVisible(map, { x: 3, y: 2 })).toBe(true);
    // Tile directly behind the wall is unseen
    expect(getTile(map, { x: 6, y: 2 })?.fog).toBe('unseen');

    // Move hero far away; previously visible tile becomes explored
    recomputeFogOfWar(map, [{ id: 'hero-1', pos: { x: 0, y: 0 }, visionRadius: 1 }]);
    expect(getTile(map, { x: 3, y: 2 })?.fog).toBe('explored');
  });

  it('reveals chests when visible while keeping traps hidden by default', () => {
    const map = createEmptyMap(5, 5);
    map.objects.push(
      { id: 'c1', kind: 'chest', pos: { x: 2, y: 2 }, consumed: false, revealed: false },
      { id: 't1', kind: 'trap', pos: { x: 2, y: 3 }, consumed: false, revealed: false },
    );

    recomputeFogOfWar(map, [{ id: 'hero-1', pos: { x: 1, y: 2 }, visionRadius: 4 }]);
    expect(map.objects[0]?.revealed).toBe(true);
    expect(map.objects[1]?.revealed).toBe(false);
  });

  it('interrupts movement immediately when a previously unseen enemy is spotted', () => {
    const map = createEmptyMap(10, 5);
    // Wall dividing the room with a doorway at y=1
    for (let y = 0; y < 5; y++) {
      if (y !== 1) setTile(map, { x: 4, y }, { kind: 'wall' });
    }

    const observers = [{ id: 'h1', pos: { x: 2, y: 3 }, visionRadius: 6 }];
    const enemyPos = { x: 6, y: 1 };
    const enemies = [{ id: 'goblin-1', pos: enemyPos }];

    recomputeFogOfWar(map, observers);
    expect(isPosVisible(map, enemyPos)).toBe(false);

    // Hero walks up to doorway y=1 and through x=4, x=5
    const path = [
      { x: 2, y: 2 },
      { x: 2, y: 1 }, // Spots goblin-1 through doorway at (4,1)!
      { x: 3, y: 1 },
      { x: 4, y: 1 },
    ];

    const res = advancePathWithFogInterrupt(map, { x: 2, y: 3 }, path, 'h1', observers, enemies);
    expect(res.interruptedByEnemy).toBe(true);
    expect(res.finalPos).toEqual({ x: 2, y: 1 });
    expect(res.stepsTaken).toBe(2);
    expect(res.newlySpottedEnemyIds).toEqual(['goblin-1']);
  });

  it('scales vision radius cleanly with Perception', () => {
    expect(computeVisionRadius(0)).toBe(6);
    expect(computeVisionRadius(8)).toBe(8);
  });
});
