import { describe, expect, it } from 'vitest';
import { getItemTemplate, ITEM_TEMPLATES, MAX_CRAFTED_POWER_SCORE } from '../data/items';
import { generateBossLoot, generateChestLoot } from './loot';
import { SeededRng } from './rng';

describe('depth-scaled loot and boss drop tables', () => {
  it('enforces that Smithy-crafted gear never exceeds top dungeon-found gear', () => {
    const crafted = ITEM_TEMPLATES.filter((t) => t.source === 'crafted');
    const dungeonTop = Math.max(
      ...ITEM_TEMPLATES.filter((t) => t.source === 'dungeon').map((t) => t.powerScore),
    );
    for (const c of crafted) {
      expect(c.powerScore).toBeLessThanOrEqual(MAX_CRAFTED_POWER_SCORE);
      expect(c.powerScore).toBeLessThan(dungeonTop);
    }
  });

  it('scales chest gold and materials with dungeon depth', () => {
    const shallow = generateChestLoot(1, new SeededRng(42));
    const deep = generateChestLoot(40, new SeededRng(42));
    expect(deep.gold).toBeGreaterThan(shallow.gold);
    expect(deep.materials['miasma_shard'] ?? 0).toBeGreaterThan(0);
  });

  it('guarantees high-tier dungeon gear drops from deep bosses', () => {
    const bossDrop = generateBossLoot(45, new SeededRng(77));
    expect(bossDrop.items.length).toBeGreaterThanOrEqual(1);
    const tpl = getItemTemplate(bossDrop.items[0]?.templateId ?? '');
    expect(tpl?.source).toBe('dungeon');
    expect(tpl?.powerScore ?? 0).toBeGreaterThan(MAX_CRAFTED_POWER_SCORE);
  });
});
