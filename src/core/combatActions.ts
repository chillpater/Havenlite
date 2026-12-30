import { SKILL_TREES } from '../data/skillTrees';
import type { HudActionButton } from '../ui/combatHud';
import type { TimelineEventChip } from '../ui/timelineBar';
import type { AttackOutcome, SkillAttackSpec } from './combat';
import type { BossEncounterMeta } from './encounters';
import { getNearestOccupiedTile, getUnitOccupiedTiles } from './footprints';
import { isTileWalkableKind, manhattanDistance } from './grid';
import { hasLineOfSight } from './los';
import { SEND_SAFE_AP_COST } from './objectives';
import { getAvailableActiveSkillsForHero, getCarryOverPassivesForHero } from './progression';
import type {
  CombatUnit,
  DungeonObject,
  GridPos,
  Hero,
  ItemTreeId,
  MagicTreeId,
  MapState,
  SkillNodeDef,
  VillageState,
} from './types';

export const DEFAULT_MELEE_SPEC: SkillAttackSpec = {
  id: 'strike',
  apCost: 25,
  cooldown: 0,
  range: 2,
  baseDamage: 9,
  baseAccuracy: 88,
  critChance: 15,
  forcesDrop: true,
};

export const DEFAULT_RANGED_SPEC: SkillAttackSpec = {
  id: 'bow',
  apCost: 30,
  cooldown: 0,
  range: 5,
  baseDamage: 8,
  baseAccuracy: 85,
  critChance: 20,
};

export const OVERWATCH_AP_COST = 30;
export const INTERACT_AP_COST = 15;
export const CONSUMABLE_AP_COST = 20;

export interface HeroCombatActionSet {
  buttons: HudActionButton[];
  attackSpecs: Map<string, SkillAttackSpec>;
}

export interface ContextualInteraction {
  id: string;
  label: string;
  apCost: number;
  kind: 'send_safe' | 'chest' | 'shrine' | 'stairs' | 'entrance';
  targetUnitId?: string;
  targetObjectId?: string;
}

function getWeaponBaseRange(itemTreeId?: ItemTreeId): number {
  switch (itemTreeId) {
    case 'bow':
      return 6;
    case 'blunderbuss':
      return 3;
    case 'polearm':
      return 2;
    case 'heavy':
    case 'sword':
    case 'knife':
    default:
      return 1;
  }
}

/**
 * Aggregates Hero stat bonuses (Might / Intellect / Agility) and Carry-Over Passives
 * from ALL skill trees (remaining active even when switching weapons).
 */
export function computeHeroCombatBonuses(
  hero: Hero | null,
  isMagic: boolean,
): { bonusDamage: number; passiveBonusPct: number; evadeBonus: number } {
  if (!hero) return { bonusDamage: 0, passiveBonusPct: 0, evadeBonus: 0 };
  const passives = getCarryOverPassivesForHero(hero);
  const passiveBonusPct = passives.reduce((sum, p) => sum + p.bonusPct, 0);
  const statVal = isMagic ? hero.baseStats.intellect : hero.baseStats.might;
  const statBonus = Math.max(0, Math.floor((statVal - 5) / 2));
  const passiveDmg = Math.floor(passiveBonusPct / 15);
  const evadeBonus = Math.max(0, Math.floor((hero.baseStats.agility - 5) * 2));
  return {
    bonusDamage: statBonus + passiveDmg,
    passiveBonusPct,
    evadeBonus,
  };
}

function buildSkillSpecFromNode(
  node: SkillNodeDef,
  rank: number,
  scalingMultiplier: number,
  isMagic: boolean,
  weaponTree?: ItemTreeId,
): SkillAttackSpec {
  const meta = node.activeSkill;
  const baseDmg = isMagic ? 10 : weaponTree === 'heavy' ? 12 : weaponTree === 'knife' ? 8 : 9;
  const spec: SkillAttackSpec = {
    id: node.id,
    apCost: meta?.apCost ?? (isMagic ? 30 : 25),
    cooldown: meta?.cooldown ?? 0,
    range: meta?.range ?? (isMagic ? 5 : getWeaponBaseRange(weaponTree)),
    baseDamage: Math.max(1, Math.round(baseDmg * scalingMultiplier)),
    baseAccuracy: isMagic ? 92 : 86 + Math.min(10, rank),
    critChance: weaponTree === 'knife' ? 25 : 15,
    isMagic,
    forcesDrop: !isMagic,
  };
  if (isMagic) {
    spec.elementalSchool = node.treeId as MagicTreeId;
  }
  return spec;
}

/**
 * Builds the 4-tab combat Action Dock buttons (Weapon, Magic, Items, Utility)
 * directly from a hero's equipped gear and unlocked 2-hub skill tree actives.
 */
export function buildHeroCombatActions(
  unit: CombatUnit,
  hero: Hero | null,
  village: VillageState | null,
  selectedActionId: string | null,
  isIntroBattle: boolean,
): HeroCombatActionSet {
  const buttons: HudActionButton[] = [];
  const attackSpecs = new Map<string, SkillAttackSpec>();
  const isPlayer = unit.faction === 'player' || unit.faction === 'summon';
  let hotkeyCounter = 2;
  const assignHotkey = (btn: HudActionButton): HudActionButton => {
    if (hotkeyCounter <= 9) {
      btn.hotkey = String(hotkeyCounter++);
    }
    return btn;
  };

  // --- 1. WEAPON TAB ---
  if (hero) {
    const weapon = hero.equipment.weapon;
    const weaponTree = weapon?.itemTreeId;

    // Baseline weapon attack reflects the hero's exact equipped weapon (no fake ranged for melee units)
    const baseWeaponSpec: SkillAttackSpec = {
      ...DEFAULT_MELEE_SPEC,
      id: 'basic_weapon',
      range: getWeaponBaseRange(weaponTree),
      apCost: weaponTree === 'bow' || weaponTree === 'blunderbuss' ? 30 : 25,
      baseDamage: weaponTree === 'heavy' ? 11 : weapon ? 9 : 6,
      baseAccuracy: weaponTree === 'blunderbuss' ? 80 : 88,
    };
    attackSpecs.set(baseWeaponSpec.id, baseWeaponSpec);
    buttons.push(
      assignHotkey({
        id: baseWeaponSpec.id,
        label: weapon ? weapon.name : 'Unarmed Strike',
        apCost: baseWeaponSpec.apCost,
        range: baseWeaponSpec.range,
        tab: 'weapon',
        active: selectedActionId === baseWeaponSpec.id,
        disabled: !isPlayer || unit.apRemaining < baseWeaponSpec.apCost,
      }),
    );

    if (village && !isIntroBattle) {
      // Unlocked active weapon skills from Hub 1 (weapon-bound)
      const activeSkills = getAvailableActiveSkillsForHero(hero);
      for (const unlocked of activeSkills) {
        const { node, rank, scalingMultiplier } = unlocked;
        const tree = SKILL_TREES[node.treeId];
        if (!tree || tree.category !== 'item') continue;
        if (node.treeId === 'potions') continue; // Potions go under Items tab
        const spec = buildSkillSpecFromNode(node, rank, scalingMultiplier, false, weaponTree);
        const cd = unit.cooldowns[spec.id] ?? 0;
        attackSpecs.set(spec.id, spec);
        buttons.push(
          assignHotkey({
            id: spec.id,
            label: node.name,
            apCost: spec.apCost,
            range: spec.range,
            tab: 'weapon',
            active: selectedActionId === spec.id,
            cooldownRemaining: cd,
            disabled: !isPlayer || unit.apRemaining < spec.apCost || cd > 0,
          }),
        );
      }

      // --- 2. MAGIC TAB (Unlocked learned spells from Hub 2) ---
      for (const unlocked of activeSkills) {
        const { node, rank, scalingMultiplier } = unlocked;
        const tree = SKILL_TREES[node.treeId];
        if (!tree || tree.category !== 'magic') continue;
        const spec = buildSkillSpecFromNode(node, rank, scalingMultiplier, true);
        const cd = unit.cooldowns[spec.id] ?? 0;
        attackSpecs.set(spec.id, spec);
        buttons.push({
          id: spec.id,
          label: node.name,
          apCost: spec.apCost,
          range: spec.range,
          tab: 'magic',
          active: selectedActionId === spec.id,
          cooldownRemaining: cd,
          disabled: !isPlayer || unit.apRemaining < spec.apCost || cd > 0,
        });
      }
    }

    // --- 3. ITEMS (ITEM USE) TAB: Potions, Magic Scrolls, Waystone Escape ---
    const cons = hero.equipment.consumable;
    if (cons && (cons.charges === undefined || cons.charges > 0)) {
      const isScroll = Boolean(cons.magicScrollTreeId);
      const cost = isScroll ? 30 : CONSUMABLE_AP_COST;
      if (isScroll && cons.magicScrollTreeId) {
        attackSpecs.set('use_consumable', {
          id: 'use_consumable',
          apCost: cost,
          cooldown: 0,
          range: 5,
          baseDamage: 11,
          baseAccuracy: 95,
          critChance: 10,
          isMagic: true,
          elementalSchool: cons.magicScrollTreeId,
        });
      }
      const itemBtn: HudActionButton = {
        id: 'use_consumable',
        label: cons.name,
        apCost: cost,
        tab: 'items',
        active: selectedActionId === 'use_consumable',
        disabled: !isPlayer || unit.apRemaining < cost,
      };
      if (isScroll) itemBtn.range = 5;
      if (typeof cons.charges === 'number') {
        itemBtn.chargesRemaining = cons.charges;
      }
      buttons.push(itemBtn);
    }

    // Waystone Escape lives in the Items (Item Use) tab
    const waystone = hero.equipment.trinket?.waystone;
    if (waystone && !isIntroBattle) {
      const cost = waystone.escapeApCost;
      buttons.push({
        id: 'waystone_escape',
        label: 'Waystone Escape',
        apCost: cost,
        tab: 'items',
        active: selectedActionId === 'waystone_escape',
        disabled: !isPlayer || unit.apRemaining < cost,
      });
    }
  } else {
    // Fallback only if no hero record is attached
    attackSpecs.set(DEFAULT_MELEE_SPEC.id, DEFAULT_MELEE_SPEC);
    buttons.push(
      assignHotkey({
        id: DEFAULT_MELEE_SPEC.id,
        label: 'Strike',
        apCost: DEFAULT_MELEE_SPEC.apCost,
        range: DEFAULT_MELEE_SPEC.range,
        tab: 'weapon',
        active: selectedActionId === DEFAULT_MELEE_SPEC.id,
        disabled: !isPlayer || unit.apRemaining < DEFAULT_MELEE_SPEC.apCost,
      }),
    );
  }

  // --- 4. UTILITY TAB (Overwatch & Interact) ---
  buttons.push({
    id: 'overwatch',
    label: 'Overwatch',
    apCost: OVERWATCH_AP_COST,
    tab: 'utility',
    disabled: !isPlayer || unit.apRemaining < OVERWATCH_AP_COST || Boolean(unit.reaction),
  });

  if (isIntroBattle) {
    buttons.push({
      id: 'send_safe',
      label: 'Send Safe',
      apCost: SEND_SAFE_AP_COST,
      tab: 'utility',
      active: selectedActionId === 'send_safe',
      disabled: !isPlayer || unit.apRemaining < SEND_SAFE_AP_COST,
    });
  } else {
    buttons.push({
      id: 'interact',
      label: 'Interact',
      apCost: INTERACT_AP_COST,
      tab: 'utility',
      active: selectedActionId === 'interact',
      disabled: !isPlayer || unit.apRemaining < INTERACT_AP_COST,
    });
  }

  return { buttons, attackSpecs };
}

/**
 * Finds the highest-priority contextual interaction adjacent to (or under) the active hero.
 */
export function findContextualInteraction(
  map: MapState,
  active: CombatUnit | null,
  units: readonly CombatUnit[],
  isIntroBattle: boolean,
): ContextualInteraction | null {
  if (!active || active.faction !== 'player' || active.hp <= 0 || active.downed) return null;

  // 1. Intro battle: adjacent cowering NPC villager
  if (isIntroBattle) {
    const npc = units.find(
      (u) =>
        u.faction === 'npc' &&
        u.hp > 0 &&
        !u.downed &&
        !u.fleeingToSafety &&
        manhattanDistance(active.pos, u.pos) <= 1,
    );
    if (npc) {
      return {
        id: 'ctx_send_safe',
        label: `Rescue ${npc.name}`,
        apCost: SEND_SAFE_AP_COST,
        kind: 'send_safe',
        targetUnitId: npc.id,
      };
    }
    return null;
  }

  // 2. Adjacent chest or shrine
  const adjObj: DungeonObject | undefined = map.objects.find(
    (o) =>
      !o.consumed &&
      o.revealed &&
      (o.kind === 'chest' || o.kind === 'dropped_loot' || o.kind === 'shrine') &&
      manhattanDistance(active.pos, o.pos) <= 1,
  );
  if (adjObj) {
    return {
      id: `ctx_obj_${adjObj.id}`,
      label: adjObj.kind === 'shrine' ? 'Use Shrine' : 'Open Chest',
      apCost: INTERACT_AP_COST,
      kind: adjObj.kind === 'shrine' ? 'shrine' : 'chest',
      targetObjectId: adjObj.id,
    };
  }

  // 3. Standing on or adjacent to Stairs / Entrance
  const curTile = map.tiles[active.pos.y]?.[active.pos.x];
  if (curTile?.kind === 'stairs') {
    return {
      id: 'ctx_stairs',
      label: 'Stage at Stairs',
      apCost: 0,
      kind: 'stairs',
    };
  }
  if (curTile?.kind === 'entrance') {
    return {
      id: 'ctx_entrance',
      label: 'Extract Hero',
      apCost: 0,
      kind: 'entrance',
    };
  }

  return null;
}

/**
 * Builds inline Boss & Countdown event chips for the top Timeline Bar
 * (replaces any separate floating boss HUD banner).
 */
export function buildBossTimelineEvents(
  bossMeta: BossEncounterMeta | null,
  units: readonly CombatUnit[],
): TimelineEventChip[] {
  if (!bossMeta) return [];
  const boss = units.find((u) => u.id === bossMeta.bossUnitId);
  if (!boss || boss.hp <= 0) return [];

  const events: TimelineEventChip[] = [];
  if (bossMeta.archetype === 'eldritch_ritual' && bossMeta.ritualRoundsRemaining !== undefined) {
    events.push({
      id: 'boss-ritual-timer',
      label: 'Ritual',
      detail: `${bossMeta.ritualRoundsRemaining}r`,
      ct: boss.ct + 1,
      kind: 'boss_countdown',
      targetUnitId: boss.id,
    });
  } else if (bossMeta.archetype === 'dungeon_core') {
    events.push({
      id: 'boss-core-spawn',
      label: 'Core Spawn',
      detail: 'Next Rnd',
      ct: boss.ct + 1,
      kind: 'boss_countdown',
      targetUnitId: boss.id,
    });
  } else if (bossMeta.archetype === 'troll_queen_burst') {
    events.push({
      id: 'boss-troll-phase',
      label: bossMeta.phase === 1 ? 'Burst' : 'Phase 2',
      detail:
        bossMeta.phase === 1
          ? `${bossMeta.nonMagicalDamageTaken}/${bossMeta.burstThresholdHp}`
          : 'ACTIVE',
      ct: boss.ct + 1,
      kind: 'boss_phase',
      targetUnitId: boss.id,
    });
  }
  return events;
}

/**
 * Formats floating combat hit text, appending `(Weak)` or `(Resist)` only on successful hits.
 */
export function formatHitFloatingText(outcome: AttackOutcome): { text: string; color: string } {
  if (!outcome.hit) {
    return { text: 'MISS', color: '#94a3b8' };
  }
  const affinityTag =
    outcome.affinity === 'weak' ? ' (Weak)' : outcome.affinity === 'resist' ? ' (Resist)' : '';
  const base = outcome.crit ? `CRIT -${outcome.damage}!` : `-${outcome.damage}`;
  const color = outcome.crit
    ? '#fbbf24'
    : outcome.affinity === 'weak'
      ? '#fde047'
      : outcome.affinity === 'resist'
        ? '#cbd5e1'
        : '#ef4444';
  return { text: `${base}${affinityTag}`, color };
}

/**
 * Computes clean attack range overlay tiles:
 * - `rangeTiles`: visible, walkable floor tiles within weapon/spell range & LOS
 * - `targetTiles`: occupied tiles of valid living enemy/unaligned targets in range & LOS
 */
export function computeAttackRangeOverlay(
  map: MapState,
  attacker: CombatUnit,
  units: readonly CombatUnit[],
  range: number,
  includeUnaligned: boolean,
): { rangeTiles: GridPos[]; targetTiles: GridPos[] } {
  const rangeTiles: GridPos[] = [];
  const targetTiles: GridPos[] = [];
  if (range <= 0) return { rangeTiles, targetTiles };

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = map.tiles[y]?.[x];
      if (!tile || tile.fog !== 'visible' || !isTileWalkableKind(tile.kind)) continue;
      const p = { x, y };
      const d = manhattanDistance(attacker.pos, p);
      if (d > 0 && d <= range && (d <= 1 || hasLineOfSight(map, attacker.pos, p))) {
        rangeTiles.push(p);
      }
    }
  }

  for (const u of units) {
    if (u.hp <= 0 || u.downed) continue;
    const isValidTarget = u.faction === 'enemy' || (includeUnaligned && u.faction === 'unaligned');
    if (!isValidTarget) continue;
    const nearest = getNearestOccupiedTile(attacker.pos, u);
    if (
      nearest.distance > 0 &&
      nearest.distance <= range &&
      (nearest.distance <= 1 || hasLineOfSight(map, attacker.pos, nearest.pos))
    ) {
      for (const occ of getUnitOccupiedTiles(u)) {
        targetTiles.push(occ);
      }
    }
  }

  return { rangeTiles, targetTiles };
}
