import { describe, expect, it } from 'vitest';
import { SeededRng } from './rng';

describe('SeededRng', () => {
  it('produces identical sequences for the same seed', () => {
    const a = new SeededRng(123456);
    const b = new SeededRng(123456);

    const seqA = Array.from({ length: 20 }, () => a.nextFloat());
    const seqB = Array.from({ length: 20 }, () => b.nextFloat());

    expect(seqA).toEqual(seqB);
  });

  it('serializes and restores exact internal state for Ironman saves', () => {
    const original = new SeededRng(987654321);
    for (let i = 0; i < 15; i++) original.nextFloat();

    const savedState = original.getState();
    const restored = SeededRng.fromState(savedState);

    for (let i = 0; i < 10; i++) {
      expect(restored.nextInt(1, 100)).toBe(original.nextInt(1, 100));
    }
  });

  it('respects inclusive bounds in nextInt and shuffle immutability', () => {
    const rng = new SeededRng(42);
    for (let i = 0; i < 50; i++) {
      const val = rng.nextInt(3, 7);
      expect(val).toBeGreaterThanOrEqual(3);
      expect(val).toBeLessThanOrEqual(7);
    }

    const input = [1, 2, 3, 4, 5];
    const shuffled = rng.shuffle(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
    expect([...shuffled].sort((x, y) => x - y)).toEqual(input);
  });
});
