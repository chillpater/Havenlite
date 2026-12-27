import { instantiateItem, ITEM_TEMPLATES, MAX_CRAFTED_POWER_SCORE } from '../data/items';
import type { SeededRng } from './rng';
import type { ItemInstance, LootBundle } from './types';

let lootCounter = 1;

function nextLootId(prefix: string, floor: number): string {
  return `${prefix}-f${floor}-${lootCounter++}`;
}

/**
 * Generates depth-scaled dungeon chest loot (gold, materials, optional magic scroll or rare gear).
 */
export function generateChestLoot(floor: number, rng: SeededRng): LootBundle {
  const depth = Math.max(1, floor);
  const gold = rng.nextInt(12, 22) + depth * 4;
  const materials: Record<string, number> = {
    wood: rng.nextInt(1, 3) + Math.floor(depth / 10),
    iron: rng.nextInt(1, 3) + Math.floor(depth / 8),
    herbs: rng.nextInt(1, 2) + Math.floor(depth / 12),
  };
  if (depth >= 5) {
    materials['miasma_shard'] = rng.nextInt(1, 2) + Math.floor(depth / 15);
  }

  const items: ItemInstance[] = [];
  // 45% chance for a magic scroll or dungeon gear drop
  if (rng.chance(0.45)) {
    const eligible = ITEM_TEMPLATES.filter(
      (t) => t.source === 'dungeon' && (t.minFloor ?? 1) <= depth && t.rarity !== 'boss',
    );
    if (eligible.length > 0) {
      const tpl = rng.pick(eligible);
      items.push(instantiateItem(tpl.id, nextLootId('chest', depth)));
    }
  }

  return { gold, materials, items };
}

/**
 * Generates guaranteed high-tier milestone Boss loot (always includes rare/boss dungeon gear
 * that outscales Smithy-crafted items at higher floors).
 */
export function generateBossLoot(floor: number, rng: SeededRng): LootBundle {
  const depth = Math.max(1, floor);
  const gold = rng.nextInt(55, 90) + depth * 8;
  const materials: Record<string, number> = {
    iron: rng.nextInt(4, 8) + Math.floor(depth / 5),
    miasma_shard: rng.nextInt(3, 6) + Math.floor(depth / 8),
  };

  const items: ItemInstance[] = [];
  const superiorPool = ITEM_TEMPLATES.filter(
    (t) =>
      t.source === 'dungeon' &&
      (t.minFloor ?? 1) <= depth &&
      (t.rarity === 'boss' || t.rarity === 'epic' || t.powerScore > MAX_CRAFTED_POWER_SCORE),
  );
  const fallbackPool = ITEM_TEMPLATES.filter(
    (t) => t.source === 'dungeon' && (t.minFloor ?? 1) <= depth,
  );
  const pool = superiorPool.length > 0 ? superiorPool : fallbackPool;

  if (pool.length > 0) {
    const chosen = rng.pick(pool);
    items.push(instantiateItem(chosen.id, nextLootId('boss', depth)));
  }

  return { gold, materials, items };
}
