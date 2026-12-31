import { MONSTER_FAMILIES } from '../data/enemies';
import {
  damageOozeAtTile,
  getFootprintOffsets,
  getNearestOccupiedTile,
  getUnitOccupiedTiles,
} from './footprints';
import { getTile, hasTileEffect, samePos, setTile } from './grid';
import {
  COVER_DEFENSE_BONUS,
  evaluateMiasmaTick,
  getDirectionalCover,
  hasLineOfSight,
} from './los';
import type { SeededRng } from './rng';
import {
  MAX_AP_PER_TURN,
  type CombatUnit,
  type GridPos,
  type ItemInstance,
  type MagicTreeId,
  type MapState,
  type StatusEffectId,
} from './types';

/** Severe projectile hit-chance penalty from a Goblin Alchemist Smoke Screen potion. */
export const SMOKE_SCREEN_PROJECTILE_PENALTY = 45;

export type ElementalAffinityResult = 'weak' | 'resist' | 'neutral';

export interface SkillAttackSpec {
  id: string;
  apCost: number;
  cooldown: number;
  range: number;
  baseDamage: number;
  baseAccuracy: number; // e.g. 85 = 85%
  critChance: number; // e.g. 10 = 10%
  isMagic?: boolean;
  /** Optional elemental school for ±30% monster family affinity checks. */
  elementalSchool?: MagicTreeId;
  /** True if hitting forces an abductor to drop a carried unit. */
  forcesDrop?: boolean;
  appliesStatus?: {
    id: StatusEffectId;
    turns: number;
    magnitude: number;
  };
}

export interface AttackPreview {
  hitChance: number;
  minDamage: number;
  maxDamage: number;
}

export interface AttackOutcome {
  hit: boolean;
  crit: boolean;
  damage: number;
  hitChance: number;
  affinity: ElementalAffinityResult;
  forcedDrop: boolean;
  defenderDowned: boolean;
  defenderKilled: boolean;
  attacker: CombatUnit;
  defender: CombatUnit;
}

export function canUseSkill(unit: CombatUnit, skillId: string, apCost: number): boolean {
  if (unit.hp <= 0 || unit.downed) return false;
  if (unit.apRemaining < apCost) return false;
  if ((unit.cooldowns[skillId] ?? 0) > 0) return false;
  return true;
}

export function applyStatusEffect(
  unit: CombatUnit,
  id: StatusEffectId,
  turns: number,
  magnitude: number,
): CombatUnit {
  const filtered = unit.statuses.filter((s) => s.id !== id);
  return {
    ...unit,
    statuses: [...filtered, { id, remainingTurns: turns, magnitude }],
  };
}

export function getStatusMagnitude(unit: CombatUnit, id: StatusEffectId): number {
  return unit.statuses.find((s) => s.id === id)?.magnitude ?? 0;
}

export function evaluateElementalAffinity(
  school: MagicTreeId | undefined,
  defender: CombatUnit,
): ElementalAffinityResult {
  // Zombies have high damage resistance to everything except Fire
  if (defender.undeadKind === 'zombie') {
    return school === 'fire' ? 'weak' : 'resist';
  }
  if (!school || !defender.family || school === 'animal_summoning') return 'neutral';
  const band = MONSTER_FAMILIES.find((b) => b.family === defender.family);
  if (!band) return 'neutral';
  if (band.units.some((u) => u.weaknesses?.includes(school))) return 'weak';
  if (band.units.some((u) => u.resistances?.includes(school))) return 'resist';
  return 'neutral';
}

function getSmokeScreenPenalty(
  map: MapState,
  attackerPos: GridPos,
  targetPos: GridPos,
  dist: number,
  isMagic?: boolean,
): number {
  if (isMagic || dist <= 1) return 0;
  if (
    hasTileEffect(map, targetPos, 'smoke_screen') ||
    hasTileEffect(map, attackerPos, 'smoke_screen')
  ) {
    return SMOKE_SCREEN_PROJECTILE_PENALTY;
  }
  return 0;
}

/**
 * Computes minimal floating preview numbers (Hit % and non-crit..crit Damage range)
 * without spoiling elemental weakness/resistance before the attack hits.
 */
export function computeAttackPreview(
  map: MapState,
  attacker: CombatUnit,
  defender: CombatUnit,
  spec: SkillAttackSpec,
  options?: { bonusDamage?: number; defenderEvade?: number },
): AttackPreview {
  const nearest = getNearestOccupiedTile(attacker.pos, defender);
  const cover = spec.isMagic ? 'none' : getDirectionalCover(map, attacker.pos, nearest.pos);
  const coverPenalty = COVER_DEFENSE_BONUS[cover];
  const smokeScreenPenalty = getSmokeScreenPenalty(
    map,
    attacker.pos,
    nearest.pos,
    nearest.distance,
    spec.isMagic,
  );
  const smokeBonus = getStatusMagnitude(defender, 'smoke_evade');
  const evade = (options?.defenderEvade ?? 0) + smokeBonus + smokeScreenPenalty;
  const hitChance = Math.max(5, Math.min(100, spec.baseAccuracy - coverPenalty - evade));

  const rawDamage = spec.baseDamage + (options?.bonusDamage ?? 0);
  const guardReduction = getStatusMagnitude(defender, 'guard');
  const minDamage = Math.max(1, Math.round(rawDamage) - guardReduction);
  const maxDamage = Math.max(1, Math.round(rawDamage * 1.5) - guardReduction);
  return { hitChance, minDamage, maxDamage };
}

/**
 * Resolves a single attack or offensive AP+cooldown spell between `attacker` and `defender`.
 * Pure function — does not mutate inputs.
 */
export function resolveAttack(
  map: MapState,
  attacker: CombatUnit,
  defender: CombatUnit,
  spec: SkillAttackSpec,
  rng: SeededRng,
  options?: {
    /** If true (intro village fight), player units reaching 0 HP become downed instead of killed. */
    nonLethalDowned?: boolean;
    /** Optional bonus damage from Might/Intellect/Skill rank. */
    bonusDamage?: number;
    /** Optional defender evade stat bonus (from Agility). */
    defenderEvade?: number;
    /** Specific tile targeted on a multi-tile / Amorphous Ooze defender. */
    targetTile?: GridPos;
  },
): AttackOutcome {
  if (!canUseSkill(attacker, spec.id, spec.apCost)) {
    throw new Error(`Unit ${attacker.id} cannot use skill ${spec.id}`);
  }
  const nearest = getNearestOccupiedTile(attacker.pos, defender);
  const dist = nearest.distance;
  if (dist > spec.range) {
    throw new Error(`Target out of range (${dist} > ${spec.range})`);
  }
  if (dist > 1 && !hasLineOfSight(map, attacker.pos, nearest.pos)) {
    throw new Error(`No line of sight to target ${defender.id}`);
  }

  const nextCooldowns = { ...attacker.cooldowns };
  if (spec.cooldown > 0) {
    nextCooldowns[spec.id] = spec.cooldown;
  }

  const updatedAttacker: CombatUnit = {
    ...attacker,
    apRemaining: attacker.apRemaining - spec.apCost,
    apSpentThisTurn: attacker.apSpentThisTurn + spec.apCost,
    cooldowns: nextCooldowns,
  };

  const cover = spec.isMagic ? 'none' : getDirectionalCover(map, attacker.pos, nearest.pos);
  const coverPenalty = COVER_DEFENSE_BONUS[cover];
  const smokeScreenPenalty = getSmokeScreenPenalty(
    map,
    attacker.pos,
    nearest.pos,
    dist,
    spec.isMagic,
  );
  const smokeBonus = getStatusMagnitude(defender, 'smoke_evade');
  const evade = (options?.defenderEvade ?? 0) + smokeBonus + smokeScreenPenalty;
  const hitChance = Math.max(5, Math.min(100, spec.baseAccuracy - coverPenalty - evade));

  const roll = rng.nextInt(1, 100);
  const hit = roll <= hitChance;

  if (!hit) {
    return {
      hit: false,
      crit: false,
      damage: 0,
      hitChance,
      affinity: 'neutral',
      forcedDrop: false,
      defenderDowned: false,
      defenderKilled: false,
      attacker: updatedAttacker,
      defender: { ...defender },
    };
  }

  const critRoll = rng.nextInt(1, 100);
  const crit = critRoll <= spec.critChance;

  const affinity = evaluateElementalAffinity(spec.elementalSchool, defender);
  const affinityMultiplier =
    affinity === 'weak'
      ? 1.3
      : affinity === 'resist'
        ? defender.undeadKind === 'zombie'
          ? 0.5
          : 0.7
        : 1;

  const rawDamage = spec.baseDamage + (options?.bonusDamage ?? 0);
  const guardReduction = getStatusMagnitude(defender, 'guard');
  const critMultiplier = crit ? 1.5 : 1;
  const finalDamage = Math.max(
    1,
    Math.round(rawDamage * critMultiplier * affinityMultiplier) - guardReduction,
  );

  // Amorphous Ooze routes damage to the targeted square's own HP bar
  let updatedDefender: CombatUnit;
  let isZero = false;
  if (defender.footprint === 'amorphous' && defender.oozeCells && defender.oozeCells.length > 0) {
    const oozeHit = damageOozeAtTile(defender, options?.targetTile ?? nearest.pos, finalDamage);
    updatedDefender = oozeHit.ooze;
    isZero = oozeHit.killed;
  } else {
    const newHp = Math.max(0, defender.hp - finalDamage);
    isZero = newHp === 0;
    updatedDefender = {
      ...defender,
      hp: newHp,
    };
  }

  const defenderDowned = isZero && Boolean(options?.nonLethalDowned);
  const defenderKilled = isZero && !defenderDowned;
  const forcedDrop = Boolean(spec.forcesDrop && defender.carryingUnitId);

  updatedDefender = {
    ...updatedDefender,
    downed: defender.downed || defenderDowned,
  };

  if (forcedDrop || defenderKilled || defenderDowned) {
    delete updatedDefender.carryingUnitId;
  }

  if (spec.appliesStatus && !defenderKilled) {
    updatedDefender = applyStatusEffect(
      updatedDefender,
      spec.appliesStatus.id,
      spec.appliesStatus.turns,
      spec.appliesStatus.magnitude,
    );
  }

  return {
    hit: true,
    crit,
    damage: finalDamage,
    hitChance,
    affinity,
    forcedDrop,
    defenderDowned,
    defenderKilled,
    attacker: updatedAttacker,
    defender: updatedDefender,
  };
}

/**
 * Ticks down skill cooldowns, active status durations (poison/burning/miasma_burn damage),
 * and standing miasma tile hazards at the end of a unit's turn.
 */
export function tickUnitTurnEnd(
  map: MapState,
  unit: CombatUnit,
  resolveStat: number,
): { unit: CombatUnit; hazardDamage: number } {
  const nextCooldowns: Record<string, number> = {};
  for (const [skillId, cd] of Object.entries(unit.cooldowns)) {
    if (cd > 1) nextCooldowns[skillId] = cd - 1;
  }

  let dotDamage = 0;
  const nextStatuses = [];
  for (const st of unit.statuses) {
    if (st.id === 'poison' || st.id === 'burning' || st.id === 'miasma_burn') {
      dotDamage += st.magnitude;
    }
    if (st.remainingTurns > 1) {
      nextStatuses.push({ ...st, remainingTurns: st.remainingTurns - 1 });
    }
  }

  const miasma = evaluateMiasmaTick(map, unit.pos, resolveStat);
  const hazardDamage = dotDamage + miasma.damage;

  let updated: CombatUnit = {
    ...unit,
    hp: Math.max(0, unit.hp - hazardDamage),
    cooldowns: nextCooldowns,
    statuses: nextStatuses,
  };

  if (miasma.appliesBurn && updated.hp > 0) {
    updated = applyStatusEffect(updated, 'miasma_burn', 2, 2);
  }

  return { unit: updated, hazardDamage };
}

export interface SummonAnimalOptions {
  caster: CombatUnit;
  existingUnits: readonly CombatUnit[];
  spawnPos: GridPos;
  animalName: string;
  apCost: number;
  cooldown: number;
  intellectStat: number;
  nodeRank: number;
  summonId: string;
}

/**
 * Elf-only Animal Summoning (GAME_DESIGN.md §8):
 * - Spawns a player-controlled `faction: 'summon'` unit on the 100-AP timeline.
 * - Enforces max 1 active summon per caster (dismisses any previous summon owned by `caster`).
 * - Scales HP with `intellectStat` and `nodeRank`.
 */
export function summonAnimalCompanion(opts: SummonAnimalOptions): {
  caster: CombatUnit;
  summon: CombatUnit;
  units: CombatUnit[];
} {
  const skillId = 'elf_animal_summon';
  if (!canUseSkill(opts.caster, skillId, opts.apCost)) {
    throw new Error(`Caster ${opts.caster.id} cannot summon right now`);
  }

  const nextCooldowns = { ...opts.caster.cooldowns };
  if (opts.cooldown > 0) {
    nextCooldowns[skillId] = opts.cooldown;
  }

  const updatedCaster: CombatUnit = {
    ...opts.caster,
    apRemaining: opts.caster.apRemaining - opts.apCost,
    apSpentThisTurn: opts.caster.apSpentThisTurn + opts.apCost,
    cooldowns: nextCooldowns,
  };

  const maxHp = 12 + opts.intellectStat * 2 + opts.nodeRank * 3;
  const summon: CombatUnit = {
    id: opts.summonId,
    ownerUnitId: opts.caster.id,
    name: opts.animalName,
    faction: 'summon',
    pos: { ...opts.spawnPos },
    hp: maxHp,
    maxHp,
    ct: opts.caster.ct + 25,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
  };

  // Enforce max 1 active summon per caster by replacing any existing summon owned by this caster.
  const filtered = opts.existingUnits
    .filter((u) => !(u.faction === 'summon' && u.ownerUnitId === opts.caster.id))
    .map((u) => (u.id === opts.caster.id ? updatedCaster : u));

  return {
    caster: updatedCaster,
    summon,
    units: [...filtered, summon],
  };
}

/**
 * Goblin Wolf-Rider single-target resolution (Miasma Burst Town Raid):
 * When a targeted attack aims at a tile occupied by a living mounted Wolf + Goblin pair,
 * rolls 75% chance to target the Wolf (mount) and 25% chance to target the Goblin (rider).
 */
export function resolveMountedTarget(
  defender: CombatUnit,
  allUnits: readonly CombatUnit[],
  rng: SeededRng,
): CombatUnit {
  if (!defender.mountedPairId) return defender;
  const partner = allUnits.find(
    (u) => u.id === defender.mountedPairId && u.hp > 0 && !u.downed && samePos(u.pos, defender.pos),
  );
  if (!partner) return defender;

  const mount = defender.mountRole === 'mount' ? defender : partner;
  const rider = defender.mountRole === 'rider' ? defender : partner;
  return rng.chance(0.75) ? mount : rider;
}

/**
 * Collects all unique living units hit by an AoE covering `affectedTiles`.
 * - Multi-tile giants/bosses are hit once.
 * - Mounted pairs sharing a tile (Wolf + Goblin) are BOTH hit!
 */
export function collectAoeTargets(
  units: readonly CombatUnit[],
  affectedTiles: readonly GridPos[],
): CombatUnit[] {
  const hits: CombatUnit[] = [];
  for (const unit of units) {
    if (unit.hp <= 0 || unit.downed) continue;
    const occupied = getUnitOccupiedTiles(unit);
    if (occupied.some((occ) => affectedTiles.some((t) => samePos(occ, t)))) {
      hits.push(unit);
    }
  }
  return hits;
}

/**
 * Great Hob (2×2) Charge attack:
 * Charges to `destAnchor`, smashing through any destructible cover (`half_cover`, `full_cover`)
 * overlapped along the charge path (turning smashed tiles into `'floor'`).
 * Solid `'wall'` tiles cannot be smashed.
 */
export function resolveGreatHobCharge(
  map: MapState,
  charger: CombatUnit,
  pathAnchors: readonly GridPos[],
  apCost = 35,
): { charger: CombatUnit; smashedTiles: GridPos[] } {
  if (charger.apRemaining < apCost) {
    throw new Error(`Unit ${charger.id} lacks AP to Charge`);
  }
  const offsets = getFootprintOffsets(charger.footprint ?? '2x2');
  const smashedTiles: GridPos[] = [];
  let finalPos = { ...charger.pos };

  for (const anchor of pathAnchors) {
    const stepTiles = offsets.map((o) => ({ x: anchor.x + o.x, y: anchor.y + o.y }));
    // Cannot charge through solid outer/dungeon walls
    const hitsWall = stepTiles.some((p) => {
      const t = getTile(map, p);
      return !t || t.kind === 'wall';
    });
    if (hitsWall) break;

    // Smash any destructible cover (half_cover / full_cover) into open floor
    for (const p of stepTiles) {
      const t = getTile(map, p);
      if (t && (t.kind === 'half_cover' || t.kind === 'full_cover')) {
        setTile(map, p, { kind: 'floor' });
        smashedTiles.push(p);
      }
    }
    finalPos = { ...anchor };
  }

  return {
    charger: {
      ...charger,
      pos: finalPos,
      apRemaining: charger.apRemaining - apCost,
      apSpentThisTurn: charger.apSpentThisTurn + apCost,
    },
    smashedTiles,
  };
}

export const NAGA_VENOM_SPIT_ABILITY_ID = 'naga_venom_spit';

/** Returns true if `unit` has not yet spent the once-per-battle `abilityId` in this combat. */
export function canUseOncePerBattleAbility(unit: CombatUnit, abilityId: string): boolean {
  return !(unit.oncePerBattleUsed ?? []).includes(abilityId);
}

/**
 * Naga Venom Spit (1/battle): usable by all Naga tiers (Lesser Naga, Naga, Greater Naga, Boss).
 * Resolves a ranged venom attack that inflicts Poison on hit and marks `'naga_venom_spit'` spent
 * for the rest of the battle.
 */
export function resolveNagaVenomSpit(
  map: MapState,
  attacker: CombatUnit,
  defender: CombatUnit,
  rng: SeededRng,
  options: { apCost?: number; range?: number; baseDamage?: number } = {},
): AttackOutcome {
  if (!canUseOncePerBattleAbility(attacker, NAGA_VENOM_SPIT_ABILITY_ID)) {
    throw new Error(`Unit ${attacker.id} has already used Venom Spit in this battle`);
  }
  const spec: SkillAttackSpec = {
    id: NAGA_VENOM_SPIT_ABILITY_ID,
    apCost: options.apCost ?? 24,
    cooldown: 0,
    range: options.range ?? 5,
    baseDamage: options.baseDamage ?? 12,
    baseAccuracy: 85,
    critChance: 10,
    appliesStatus: { id: 'poison', turns: 2, magnitude: 4 },
  };
  const res = resolveAttack(map, attacker, defender, spec, rng);
  return {
    ...res,
    attacker: {
      ...res.attacker,
      oncePerBattleUsed: [...(res.attacker.oncePerBattleUsed ?? []), NAGA_VENOM_SPIT_ABILITY_ID],
    },
  };
}

/**
 * Extracts all equipped items from a slain intelligent enemy so heroes can loot their exact
 * weapon/armor/trinket/consumable directly on the map without clearing the entire floor.
 */
export function collectSlainEnemyLoot(unit: CombatUnit): ItemInstance[] {
  if (!unit.equipment) return [];
  const items: ItemInstance[] = [];
  for (const slot of ['weapon', 'armor', 'trinket', 'consumable'] as const) {
    const equipped = unit.equipment[slot];
    if (equipped) items.push(equipped);
  }
  return items;
}
