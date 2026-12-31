import {
  ALL_SUMMONABLE_MONSTERS,
  getFamilyBandForFloor,
  MONSTER_FAMILIES,
  type MonsterTemplate,
} from '../data/enemies';
import { instantiateItem } from '../data/items';
import { LAUNCH_RACES } from '../data/races';
import { pickDepthWeightedThirdParty } from '../data/thirdPartyMonsters';
import { DIFFICULTY_PRESETS, getStoryTargetFloor } from './difficulty';
import { manhattanDistance } from './grid';
import type { SeededRng } from './rng';
import {
  MAX_AP_PER_TURN,
  type CombatUnit,
  type Difficulty,
  type GameMode,
  type GridPos,
  type HeroEquipment,
  type MonsterFamilyId,
  type RaceId,
  type ThirdPartyMonsterKind,
} from './types';

export interface ThirdPartyUnitMeta {
  unitId: string;
  kind: ThirdPartyMonsterKind;
  hostile: boolean;
  /** True if controlled by an enemy necromancer/summoner (acts as aligned enemy). */
  controlledByEnemy: boolean;
}

export interface BossEncounterMeta {
  bossUnitId: string;
  archetype: NonNullable<MonsterTemplate['bossArchetype']>;
  phase: 1 | 2;
  /** Tracks non-magical damage taken by Bloated Troll Queen toward burst threshold. */
  nonMagicalDamageTaken: number;
  burstThresholdHp: number;
  /** Countdown rounds for Eldritch Boss ritual summon. */
  ritualRoundsRemaining?: number;
}

export interface SpawnedEncounter {
  floor: number;
  isBossFloor: boolean;
  units: CombatUnit[];
  thirdPartyMeta: ThirdPartyUnitMeta[];
  bossMeta: BossEncounterMeta | null;
}

/**
 * Milestone bosses appear every 6 floors (within the 5–7 floor cadence),
 * plus guaranteed on the Story Mode climax floor (F50 Easy, F100 Normal/Hard).
 */
export function isBossFloor(floor: number, mode: GameMode, difficulty: Difficulty): boolean {
  const target = getStoryTargetFloor(mode, difficulty);
  if (target !== null && floor === target) return true;
  return floor > 0 && floor % 6 === 0;
}

function buildEnemyEquipment(tpl: MonsterTemplate, unitId: string): HeroEquipment | undefined {
  if (!tpl.isIntelligent && !tpl.defaultLoadout) return undefined;
  const loadout = tpl.defaultLoadout ?? {};
  return {
    weapon: loadout.weapon ? instantiateItem(loadout.weapon, `${unitId}-weapon`) : null,
    armor: loadout.armor ? instantiateItem(loadout.armor, `${unitId}-armor`) : null,
    trinket: loadout.trinket ? instantiateItem(loadout.trinket, `${unitId}-trinket`) : null,
    consumable: loadout.consumable
      ? instantiateItem(loadout.consumable, `${unitId}-consumable`)
      : null,
  };
}

function scaleTemplateToUnit(
  tpl: MonsterTemplate,
  id: string,
  pos: GridPos,
  floor: number,
  difficulty: Difficulty,
  ct: number,
  faction: CombatUnit['faction'] = 'enemy',
): CombatUnit {
  const preset = DIFFICULTY_PRESETS[difficulty];
  const endlessScale = floor > 100 ? 1 + (floor - 100) * 0.04 : 1;
  const maxHp = Math.max(8, Math.round(tpl.baseHp * preset.enemyHpMultiplier * endlessScale));
  const scaledDmg = Math.max(2, Math.round(tpl.baseDamage * endlessScale));

  const unit: CombatUnit = {
    id,
    templateId: tpl.id,
    name: tpl.name,
    faction,
    role: tpl.role,
    pos: { ...pos },
    footprint: tpl.footprint ?? '1x1',
    attackDamage: scaledDmg,
    hp: maxHp,
    maxHp,
    ct,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
  };

  if (tpl.uniqueRole) unit.uniqueRole = tpl.uniqueRole;
  if (tpl.mustTouchWall) unit.mustTouchWall = true;
  if (tpl.canBurst) unit.canBurst = true;
  if (tpl.slimeSubspecies) unit.slimeSubspecies = tpl.slimeSubspecies;
  if (tpl.elementalSchool) unit.elementalAffinity = tpl.elementalSchool;
  if (tpl.undeadKind) unit.undeadKind = tpl.undeadKind;

  const equipment = buildEnemyEquipment(tpl, id);
  if (equipment) {
    unit.equipment = equipment;
  }

  // Amorphous Ooze initializes its own per-square HP bar
  if (tpl.footprint === 'amorphous') {
    unit.oozeCells = [{ pos: { ...pos }, hp: maxHp, maxHp }];
  }

  if (tpl.family !== 'slime' && tpl.family !== 'undead' && tpl.family !== 'elemental') {
    unit.family = tpl.family as MonsterFamilyId;
  }

  return unit;
}

/**
 * Populates a dungeon floor with depth-banded Leader + Minion squads,
 * optional 3rd-party unaligned monsters (Slime / Undead / Elemental),
 * and Milestone / Climax Bosses (T5.5).
 */
export function spawnFloorEncounter(
  floor: number,
  difficulty: Difficulty,
  mode: GameMode,
  spawnPositions: readonly GridPos[],
  rng: SeededRng,
): SpawnedEncounter {
  const bossFloor = isBossFloor(floor, mode, difficulty);
  const band = getFamilyBandForFloor(floor);
  const units: CombatUnit[] = [];
  const thirdPartyMeta: ThirdPartyUnitMeta[] = [];
  let bossMeta: BossEncounterMeta | null = null;
  let spawnIdx = 0;

  const nextPos = (): GridPos | undefined => spawnPositions[spawnIdx++];

  if (bossFloor) {
    // Floor 100 is always The Dungeon Core; otherwise the current 10-floor band's boss
    const coreBand = MONSTER_FAMILIES[MONSTER_FAMILIES.length - 1];
    const bossTpl = floor === 100 && coreBand ? coreBand.boss : band.boss;
    const bossPos = nextPos();
    if (bossPos) {
      const bossUnit = scaleTemplateToUnit(
        bossTpl,
        `boss-f${floor}`,
        bossPos,
        floor,
        difficulty,
        15,
        'enemy',
      );
      units.push(bossUnit);

      const archetype = bossTpl.bossArchetype ?? 'leader_pod';
      bossMeta = {
        bossUnitId: bossUnit.id,
        archetype,
        phase: 1,
        nonMagicalDamageTaken: 0,
        burstThresholdHp: Math.round(bossUnit.maxHp * 0.35),
        ...(archetype === 'eldritch_ritual' ? { ritualRoundsRemaining: 6 } : {}),
      };

      // Solo Titan (Dragon Spawn boss) fights alone; other bosses bring escort minions
      if (archetype !== 'solo_titan') {
        const escortCount = archetype === 'dungeon_core' ? 2 : 3;
        const escortPool = band.units.filter((u) => !u.raidOnly);
        for (let i = 0; i < escortCount; i++) {
          const p = nextPos();
          if (!p) break;
          const minionTpl = rng.pick(escortPool.length > 0 ? escortPool : band.units);
          units.push(
            scaleTemplateToUnit(
              minionTpl,
              `escort-f${floor}-${i + 1}`,
              p,
              floor,
              difficulty,
              25 + i * 8,
              'enemy',
            ),
          );
        }
      }
    }
  } else {
    // Standard floor: Full Chaos Mix past Floor 100, else current 10-floor family band (excluding raidOnly units)
    const pool: MonsterTemplate[] = (
      floor > 100 ? MONSTER_FAMILIES.flatMap((b) => b.units) : [...band.units]
    ).filter((u) => !u.raidOnly);
    const leaders = pool.filter((u) => u.role === 'leader');
    const nonLeaders = pool.filter((u) => u.role !== 'leader');

    const totalEnemies = Math.min(
      spawnPositions.length,
      3 + Math.floor(floor / 18) + (difficulty === 'hard' ? 1 : 0),
    );

    // Spawn 1 Intelligent Leader if available
    if (leaders.length > 0 && totalEnemies >= 2) {
      const p = nextPos();
      if (p) {
        units.push(
          scaleTemplateToUnit(rng.pick(leaders), `leader-f${floor}`, p, floor, difficulty, 18),
        );
      }
    }

    while (units.length < totalEnemies) {
      const p = nextPos();
      if (!p) break;
      const tpl = rng.pick(nonLeaders.length > 0 ? nonLeaders : pool);
      units.push(
        scaleTemplateToUnit(
          tpl,
          `enemy-f${floor}-${units.length + 1}`,
          p,
          floor,
          difficulty,
          22 + units.length * 6,
        ),
      );
    }

    // 35% chance to spawn a depth-weighted 3rd-party unaligned monster (Elemental, Slime/Ooze/Cube, or Undead variant)
    if (rng.chance(0.35)) {
      const p = nextPos();
      if (p) {
        const picked = pickDepthWeightedThirdParty(floor, pool, rng);
        const unitId = `third-f${floor}-${picked.kind}`;
        units.push(
          scaleTemplateToUnit(picked.template, unitId, p, floor, difficulty, 32, 'unaligned'),
        );
        thirdPartyMeta.push({
          unitId,
          kind: picked.kind,
          hostile: picked.kind === 'undead', // Undead are always hostile to everything
          controlledByEnemy: false,
        });
      }
    }
  }

  return {
    floor,
    isBossFloor: bossFloor,
    units,
    thirdPartyMeta,
    bossMeta,
  };
}

/**
 * Evaluates 3rd-party aggro triggers (GAME_DESIGN.md §8):
 * - Slime: ignores Fungoloids; turns hostile if any non-fungoloid unit gets within distance <= 2.
 * - Undead: always hostile to everything unless controlled.
 * - Elemental: turns hostile whenever magic is cast on the floor.
 */
export function evaluateThirdPartyAggro(
  units: readonly CombatUnit[],
  meta: readonly ThirdPartyUnitMeta[],
  event: { magicCastThisTurn?: boolean },
): ThirdPartyUnitMeta[] {
  return meta.map((m) => {
    if (m.hostile || m.controlledByEnemy) return m;
    const self = units.find((u) => u.id === m.unitId);
    if (!self || self.hp <= 0) return m;

    if (m.kind === 'elemental' && event.magicCastThisTurn) {
      return { ...m, hostile: true };
    }

    if (m.kind === 'slime') {
      const triggered = units.some(
        (other) =>
          other.id !== self.id &&
          other.hp > 0 &&
          other.family !== 'fungoloids' &&
          manhattanDistance(self.pos, other.pos) <= 2,
      );
      if (triggered) return { ...m, hostile: true };
    }

    return m;
  });
}

/**
 * Returns true if all hostile threats on the floor are defeated.
 * Peaceful/untriggered 3rd-party Slimes and Elementals do NOT block floor-clear.
 */
export function isFloorClearedOfHostiles(
  units: readonly CombatUnit[],
  thirdPartyMeta: readonly ThirdPartyUnitMeta[],
): boolean {
  const metaById = new Map(thirdPartyMeta.map((m) => [m.unitId, m]));
  for (const u of units) {
    if (u.hp <= 0 || u.downed) continue;
    if (u.faction === 'enemy') return false;
    if (u.faction === 'unaligned') {
      const m = metaById.get(u.id);
      if (m?.hostile || m?.controlledByEnemy) return false;
    }
  }
  return true;
}

/**
 * Floor 100 Boss (The Dungeon Core): spawns a random monster from ANY family or 3rd-party type
 * every round, forcefully aligned against the heroes (`faction: 'enemy'`).
 */
export function spawnDungeonCoreRoundSummon(
  floor: number,
  difficulty: Difficulty,
  spawnPos: GridPos,
  rng: SeededRng,
  roundIndex: number,
): CombatUnit {
  const tpl = rng.pick(ALL_SUMMONABLE_MONSTERS);
  return scaleTemplateToUnit(
    tpl,
    `core-summon-r${roundIndex}-${tpl.id}`,
    spawnPos,
    floor,
    difficulty,
    25,
    'enemy', // Always aligned against heroes even if normally unaligned!
  );
}

/**
 * Checks whether the Bloated Troll Queen has taken enough non-magical damage to burst into Phase 2.
 */
export function applyTrollQueenNonMagicalDamage(
  bossMeta: BossEncounterMeta,
  nonMagicalDamage: number,
): { bossMeta: BossEncounterMeta; didBurst: boolean } {
  if (bossMeta.archetype !== 'troll_queen_burst' || bossMeta.phase === 2) {
    return { bossMeta, didBurst: false };
  }
  const total = bossMeta.nonMagicalDamageTaken + Math.max(0, nonMagicalDamage);
  const didBurst = total >= bossMeta.burstThresholdHp;
  return {
    bossMeta: {
      ...bossMeta,
      nonMagicalDamageTaken: total,
      phase: didBurst ? 2 : 1,
    },
    didBurst,
  };
}

/** Ticks the Eldritch Boss ritual countdown by 1 round. */
export function tickEldritchRitual(bossMeta: BossEncounterMeta): {
  bossMeta: BossEncounterMeta;
  megaBossTriggered: boolean;
} {
  if (bossMeta.archetype !== 'eldritch_ritual' || bossMeta.ritualRoundsRemaining === undefined) {
    return { bossMeta, megaBossTriggered: false };
  }
  const next = Math.max(0, bossMeta.ritualRoundsRemaining - 1);
  return {
    bossMeta: { ...bossMeta, ritualRoundsRemaining: next },
    megaBossTriggered: next === 0,
  };
}

/**
 * Spawns a Miasma Burst Town Raid Goblin Wolf-Rider pair:
 * Two separate enemies (Wolf mount + Goblin rider) occupying the exact same tile,
 * linked via `mountedPairId` so single-target attacks roll 75% Wolf / 25% Goblin
 * and AoE damage hits both.
 */
export function spawnGoblinWolfRiderPair(
  pairIndex: number,
  pos: GridPos,
  difficulty: Difficulty,
  ct = 14,
): [CombatUnit, CombatUnit] {
  const goblinBand = MONSTER_FAMILIES.find((b) => b.family === 'goblinoids');
  const wolfTpl = goblinBand?.units.find((u) => u.id === 'goblin_wolf_rider_wolf');
  const riderTpl = goblinBand?.units.find((u) => u.id === 'goblin_wolf_rider_goblin');
  if (!wolfTpl || !riderTpl) {
    throw new Error('Goblin Wolf-Rider templates missing from goblinoids band');
  }

  const wolfId = `raid-wolf-${pairIndex}`;
  const riderId = `raid-rider-${pairIndex}`;
  const wolf = scaleTemplateToUnit(wolfTpl, wolfId, pos, 1, difficulty, ct, 'enemy');
  const rider = scaleTemplateToUnit(riderTpl, riderId, pos, 1, difficulty, ct + 2, 'enemy');

  wolf.mountedPairId = riderId;
  wolf.mountRole = 'mount';
  rider.mountedPairId = wolfId;
  rider.mountRole = 'rider';

  return [wolf, rider];
}

/**
 * Occasional Floors 6–10 Dwarf/Elf captive spawn (LORE.md & GAME_DESIGN.md):
 * Returns a captive NPC unit waiting to be freed via Interact (or null outside Floors 6–10
 * or when no captive rolls on this floor).
 */
export function spawnFloorCaptive(
  floor: number,
  pos: GridPos,
  unlockedRaces: readonly RaceId[],
  rng: SeededRng,
): CombatUnit | null {
  if (floor < 6 || floor > 10) return null;
  // ~45% chance per floor in F6–10 to encounter a Dwarf or Elf captive
  if (rng.nextFloat() > 0.45) return null;

  const missingRaces: Array<Exclude<RaceId, 'human'>> = [];
  if (!unlockedRaces.includes('dwarf')) missingRaces.push('dwarf');
  if (!unlockedRaces.includes('elf')) missingRaces.push('elf');
  const pool: Array<Exclude<RaceId, 'human'>> =
    missingRaces.length > 0 ? missingRaces : ['dwarf', 'elf'];
  const race = pool[rng.nextInt(0, pool.length - 1)] ?? 'dwarf';
  const raceDef = LAUNCH_RACES[race];

  return {
    id: `captive-${race}-f${floor}`,
    name: race === 'dwarf' ? 'Captive Dwarf Scout' : 'Captive Elf Ranger',
    faction: 'npc',
    pos: { ...pos },
    hp: raceDef.baseMaxHp,
    maxHp: raceDef.baseMaxHp,
    ct: 20,
    apRemaining: MAX_AP_PER_TURN,
    apSpentThisTurn: 0,
    cooldowns: {},
    statuses: [],
    reaction: null,
    downed: false,
    captiveRace: race,
    captiveFreed: false,
  };
}

/**
 * Frees an adjacent Floors 6–10 captive via Interact:
 * flips them into a controllable/escorted player ally for the rest of the floor.
 */
export function freeDungeonCaptive(captive: CombatUnit): CombatUnit {
  if (!captive.captiveRace) {
    throw new Error(`Unit ${captive.id} is not a dungeon captive`);
  }
  return {
    ...captive,
    faction: 'player',
    captiveFreed: true,
  };
}
