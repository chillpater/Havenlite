import { describe, expect, it } from 'vitest';
import { findPath, getTile, isTileWalkableKind } from './grid';
import { generateDungeonFloor } from './procgen';
import { SeededRng } from './rng';

describe('procedural dungeon floor generator (500-seed fuzz test)', () => {
  it('guarantees 100% Entrance-to-Stairs connectivity and valid spawns across 500 random seeds', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const floor = ((seed - 1) % 100) + 1;
      const isBossFloor = floor % 5 === 0;
      const gen = generateDungeonFloor(floor, new SeededRng(seed * 7919), { isBossFloor });

      const path = findPath(gen.map, gen.entrancePos, gen.stairsPos);
      expect(path).not.toBeNull();
      expect(path?.path.length ?? 0).toBeGreaterThan(0);

      expect(gen.heroSpawns.length).toBeGreaterThanOrEqual(4);
      for (const sp of gen.heroSpawns) {
        const t = getTile(gen.map, sp);
        expect(t && isTileWalkableKind(t.kind)).toBe(true);
      }

      expect(gen.enemySpawns.length).toBeGreaterThan(0);
      for (const sp of gen.enemySpawns) {
        const t = getTile(gen.map, sp);
        expect(t && isTileWalkableKind(t.kind)).toBe(true);
      }
    }
  });
});
