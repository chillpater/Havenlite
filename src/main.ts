import './styles.css';
import { decideAiAction } from './core/ai';
import { resolveAttack, type SkillAttackSpec } from './core/combat';
import {
  createLockedPlaythroughConfig,
  DIFFICULTY_PRESETS,
  type LockedPlaythroughConfig,
} from './core/difficulty';
import { computeVisionRadius, recomputeFogOfWar } from './core/fog';
import { findPath, getReachableTiles, manhattanDistance, posKey } from './core/grid';
import { buildInitialVillageFromIntro, type IntroMusterChoice } from './core/introFlow';
import { hasLineOfSight } from './core/los';
import { SEND_SAFE_AP_COST, stepFleeingNpc, triggerNpcSendSafe } from './core/objectives';
import { armReactionStance, evaluateReactions, expireReactionOnTurnStart } from './core/reactions';
import { SeededRng } from './core/rng';
import { advanceTurn, previewTimelineAfterAction } from './core/timeline';
import {
  MAX_AP_PER_TURN,
  type CombatUnit,
  type Difficulty,
  type GameMode,
  type GridPos,
} from './core/types';
import { createOakhavenIntroMap, INTRO_GOBLIN_SPAWNS, INTRO_VILLAGERS } from './data/introVillage';
import { TacticalInputController } from './input/controller';
import { AssetStore } from './render/assets';
import { fitCameraToMap, renderIsoScene, type IsoCamera } from './render/isoRenderer';
import { createEmptyOverlayState, type TacticalOverlayState } from './render/overlays';
import { VfxManager } from './render/vfx';
import { CombatHud, type HudActionButton } from './ui/combatHud';
import { MusterScreen } from './ui/musterScreen';
import { TimelineBar } from './ui/timelineBar';
import { TitleScreen, type PlaythroughSlotSummary } from './ui/titleScreen';

type ActionMode = 'move' | 'strike' | 'bow' | 'send_safe';

const STRIKE_SKILL: SkillAttackSpec = {
  id: 'spear_thrust',
  apCost: 25,
  cooldown: 0,
  range: 2,
  baseDamage: 8,
  baseAccuracy: 88,
  critChance: 15,
  forcesDrop: true,
};

const BOW_SKILL: SkillAttackSpec = {
  id: 'shortbow_shot',
  apCost: 30,
  cooldown: 0,
  range: 5,
  baseDamage: 7,
  baseAccuracy: 85,
  critChance: 20,
};

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const assets = new AssetStore();
  void assets.preloadAll();

  const slots: PlaythroughSlotSummary[] = [
    { slotIndex: 0, occupied: false },
    { slotIndex: 1, occupied: false },
    { slotIndex: 2, occupied: false },
  ];

  let activeScreenCleanup: (() => void) | null = null;

  function clearScreen(): void {
    activeScreenCleanup?.();
    activeScreenCleanup = null;
    appRoot?.replaceChildren();
  }

  function showTitleScreen(): void {
    clearScreen();
    if (!appRoot) return;
    const title = new TitleScreen(appRoot, {
      onStartNewPlaythrough: (slotIndex, mode, difficulty) => {
        const config = createLockedPlaythroughConfig(mode, difficulty);
        showMusterScreen(slotIndex, config);
      },
      onContinueSlot: (slotIndex) => {
        const slot = slots[slotIndex];
        if (!slot?.occupied) return;
        const config = createLockedPlaythroughConfig(
          slot.mode ?? 'story',
          slot.difficulty ?? 'normal',
        );
        showMusterScreen(slotIndex, config);
      },
      onDeleteSlot: (slotIndex) => {
        slots[slotIndex] = { slotIndex, occupied: false };
        title.render(slots);
      },
    });
    title.render(slots);
    activeScreenCleanup = () => title.destroy();
  }

  function showMusterScreen(slotIndex: 0 | 1 | 2, config: LockedPlaythroughConfig): void {
    clearScreen();
    if (!appRoot) return;
    const muster = new MusterScreen(appRoot, config, {
      onBack: () => showTitleScreen(),
      onDeploy: (choices) => {
        slots[slotIndex] = {
          slotIndex,
          occupied: true,
          mode: config.mode,
          difficulty: config.difficulty,
          deepestFloor: 0,
          rosterCount: choices.length,
          gold: 0,
        };
        launchOakhavenIntroBattle(slotIndex, config, choices);
      },
    });
    muster.render();
    activeScreenCleanup = () => muster.destroy();
  }

  function launchOakhavenIntroBattle(
    slotIndex: 0 | 1 | 2,
    config: LockedPlaythroughConfig,
    choices: readonly IntroMusterChoice[],
  ): void {
    clearScreen();
    if (!appRoot) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'game-canvas';
    appRoot.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const vfx = new VfxManager();
    const rng = new SeededRng(Date.now() & 0xffffffff);
    const map = createOakhavenIntroMap();
    const preset = DIFFICULTY_PRESETS[config.difficulty];
    const activeIds = new Set(choices.map((c) => c.villagerId));

    let units: CombatUnit[] = [];

    // Spawn activated villagers as player units and unactivated ones as cowering NPCs
    INTRO_VILLAGERS.forEach((v, idx) => {
      const isPlayer = activeIds.has(v.id);
      units.push({
        id: isPlayer ? `hero-${v.id}` : `npc-${v.id}`,
        sourceHeroId: v.id,
        name: v.name,
        faction: isPlayer ? 'player' : 'npc',
        pos: { ...v.spawnPos },
        hp: v.maxHp,
        maxHp: v.maxHp,
        ct: isPlayer ? idx * 8 : 50 + idx * 5,
        apRemaining: MAX_AP_PER_TURN,
        apSpentThisTurn: 0,
        cooldowns: {},
        statuses: [],
        reaction: null,
        downed: false,
      });
    });

    // Spawn goblins per difficulty preset
    const roles: Array<'snatcher' | 'ranged' | 'brute'> = ['snatcher', 'ranged', 'brute'];
    for (let i = 0; i < preset.introGoblinCount; i++) {
      const spawn = INTRO_GOBLIN_SPAWNS[i % INTRO_GOBLIN_SPAWNS.length] ?? { x: 15, y: 5 };
      const role = roles[i % roles.length] ?? 'snatcher';
      const maxHp = Math.round((role === 'brute' ? 18 : 13) * preset.enemyHpMultiplier);
      units.push({
        id: `goblin-${i + 1}`,
        name: role === 'snatcher' ? 'Snatcher' : role === 'ranged' ? 'Slinger' : 'Brute',
        faction: 'enemy',
        role,
        family: 'goblinoids',
        pos: { ...spawn },
        hp: maxHp,
        maxHp,
        ct: 20 + i * 7,
        apRemaining: MAX_AP_PER_TURN,
        apSpentThisTurn: 0,
        cooldowns: {},
        statuses: [],
        reaction: null,
        downed: false,
      });
    }

    let activeUnitId: string | null =
      units.find((u) => u.faction === 'player')?.id ?? units[0]?.id ?? null;
    let actionMode: ActionMode = 'move';
    let hoveredApCost: number | null = null;
    let statusMessage = 'Defend Oakhaven! Move next to cowering NPCs to Send Safe (10 AP).';
    const overlays: TacticalOverlayState = createEmptyOverlayState();
    const rescuedNpcIds = new Set<string>();
    let rafId = 0;

    let viewport = { width: window.innerWidth, height: window.innerHeight };
    let camera: IsoCamera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);

    const timelineBar = new TimelineBar(appRoot);
    const hud = new CombatHud(appRoot, {
      onSelectAction: (id) => {
        if (id === 'overwatch') {
          const active = getActiveUnit();
          if (active && active.faction === 'player' && active.apRemaining >= 30) {
            units = units.map((u) =>
              u.id === active.id
                ? armReactionStance(
                    u,
                    {
                      id: `ow-${Date.now()}`,
                      skillId: 'bow_overwatch',
                      trigger: 'enemy_enters_range',
                      range: 5,
                      remainingTriggers: 1,
                    },
                    30,
                  )
                : u,
            );
            statusMessage = `${active.name} armed Overwatch (Range 5)`;
            actionMode = 'move';
            refreshUi();
          }
          return;
        }
        actionMode = id as ActionMode;
        refreshUi();
      },
      onHoverAction: (apCost) => {
        hoveredApCost = apCost;
        renderTimeline();
      },
      onEndTurn: () => handleEndTurn(),
      onRecenterCamera: () => {
        camera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);
      },
    });

    function getActiveUnit(): CombatUnit | null {
      return units.find((u) => u.id === activeUnitId) ?? null;
    }

    function updateFog(): void {
      const observers = units
        .filter((u) => (u.faction === 'player' || u.faction === 'npc') && u.hp > 0 && !u.downed)
        .map((u) => ({ id: u.id, pos: u.pos, visionRadius: computeVisionRadius(8) }));
      recomputeFogOfWar(map, observers);
    }

    function buildBlockedKeys(excludeId: string): Set<string> {
      const set = new Set<string>();
      for (const u of units) {
        if (u.id === excludeId) continue;
        if (u.hp > 0 && !u.downed) set.add(posKey(u.pos));
      }
      return set;
    }

    function refreshOverlays(): void {
      const active = getActiveUnit();
      overlays.apSpentThisTurn = active?.apSpentThisTurn ?? 0;
      overlays.attackRangeTiles = [];
      overlays.overwatchTiles = [];

      if (!active || active.faction !== 'player') {
        overlays.reachable = new Map();
        overlays.previewPath = [];
        return;
      }

      if (actionMode === 'move') {
        overlays.reachable = getReachableTiles(
          map,
          active.pos,
          active.apRemaining,
          buildBlockedKeys(active.id),
        );
      } else {
        overlays.reachable = new Map();
        overlays.previewPath = [];
        const range =
          actionMode === 'bow'
            ? BOW_SKILL.range
            : actionMode === 'send_safe'
              ? 1
              : STRIKE_SKILL.range;
        const tiles: GridPos[] = [];
        for (let y = 0; y < map.height; y++) {
          for (let x = 0; x < map.width; x++) {
            const p = { x, y };
            const d = manhattanDistance(active.pos, p);
            if (d > 0 && d <= range && (d <= 1 || hasLineOfSight(map, active.pos, p))) {
              tiles.push(p);
            }
          }
        }
        overlays.attackRangeTiles = tiles;
      }
    }

    function renderTimeline(): void {
      const entries = activeUnitId
        ? previewTimelineAfterAction(units, activeUnitId, hoveredApCost ?? 0)
        : [];
      timelineBar.render(entries, units, activeUnitId);
    }

    function checkBattleEnd(): boolean {
      const livingEnemies = units.filter((u) => u.faction === 'enemy' && u.hp > 0);
      if (livingEnemies.length === 0) {
        const survivingHeroIds = units
          .filter((u) => u.faction === 'player' && u.hp > 0 && !u.downed)
          .map((u) => u.sourceHeroId ?? u.id);
        const allNpcSurviving = units
          .filter((u) => u.faction === 'npc' && u.hp > 0 && !u.downed)
          .map((u) => u.sourceHeroId ?? u.id);
        const rescued = [...new Set([...rescuedNpcIds, ...allNpcSurviving])];
        const survivorSet = new Set([...survivingHeroIds, ...rescued]);
        const lostVillagerIds = INTRO_VILLAGERS.filter((v) => !survivorSet.has(v.id)).map(
          (v) => v.id,
        );

        const { village, bonus } = buildInitialVillageFromIntro(choices, {
          survivingHeroIds,
          rescuedNpcIds: rescued,
          lostVillagerIds,
        });

        slots[slotIndex] = {
          slotIndex,
          occupied: true,
          mode: config.mode,
          difficulty: config.difficulty,
          deepestFloor: 0,
          rosterCount: village.roster.length,
          gold: village.gold,
        };

        statusMessage = `Oakhaven Saved! +${bonus.bonusGold}g, +${bonus.bonusWood} wood, ${village.roster.length} Lv.1 heroes ready.`;
        return true;
      }
      return false;
    }

    function refreshUi(): void {
      updateFog();
      refreshOverlays();
      const active = getActiveUnit();
      const isPlayerTurn = active?.faction === 'player';

      const actions: HudActionButton[] = [
        {
          id: 'move',
          label: 'Move',
          apCost: 10,
          hotkey: '1',
          active: actionMode === 'move',
          disabled: !isPlayerTurn,
        },
        {
          id: 'strike',
          label: 'Strike',
          apCost: STRIKE_SKILL.apCost,
          hotkey: '2',
          active: actionMode === 'strike',
          disabled: !isPlayerTurn || (active?.apRemaining ?? 0) < STRIKE_SKILL.apCost,
        },
        {
          id: 'bow',
          label: 'Ranged',
          apCost: BOW_SKILL.apCost,
          hotkey: '3',
          active: actionMode === 'bow',
          disabled: !isPlayerTurn || (active?.apRemaining ?? 0) < BOW_SKILL.apCost,
        },
        {
          id: 'send_safe',
          label: 'Send Safe',
          apCost: SEND_SAFE_AP_COST,
          hotkey: '4',
          active: actionMode === 'send_safe',
          disabled: !isPlayerTurn || (active?.apRemaining ?? 0) < SEND_SAFE_AP_COST,
        },
        {
          id: 'overwatch',
          label: 'Overwatch',
          apCost: 30,
          hotkey: '5',
          disabled: !isPlayerTurn || (active?.apRemaining ?? 0) < 30 || Boolean(active?.reaction),
        },
      ];

      hud.render({
        mode: config.mode,
        difficulty: config.difficulty,
        floorLabel: 'Intro · Oakhaven',
        activeUnit: active,
        actions,
        statusMessage,
      });
      renderTimeline();
    }

    function handleEndTurn(): void {
      if (!activeUnitId) return;
      if (checkBattleEnd()) {
        refreshUi();
        return;
      }
      const res = advanceTurn(units, activeUnitId);
      units = res.units.map((u) =>
        u.id === res.nextActiveUnitId ? expireReactionOnTurnStart(u) : u,
      );
      activeUnitId = res.nextActiveUnitId;
      actionMode = 'move';
      hoveredApCost = null;
      overlays.previewPath = [];
      refreshUi();

      const next = getActiveUnit();
      if (next?.faction === 'npc') {
        window.setTimeout(() => runNpcTurn(), 220);
      } else if (next?.faction === 'enemy') {
        window.setTimeout(() => runEnemyStep(), 300);
      }
    }

    function runNpcTurn(): void {
      const npc = getActiveUnit();
      if (!npc || npc.faction !== 'npc') return;
      if (npc.fleeingToSafety) {
        const res = stepFleeingNpc(map, npc, buildBlockedKeys(npc.id), 4);
        if (res.reachedSafety) {
          rescuedNpcIds.add(npc.sourceHeroId ?? npc.id);
          units = units.filter((u) => u.id !== npc.id);
          statusMessage = `${npc.name} reached the village wall safely!`;
        } else {
          units = units.map((u) => (u.id === npc.id ? res.npc : u));
        }
      }
      handleEndTurn();
    }

    function runEnemyStep(): void {
      const enemy = getActiveUnit();
      if (!enemy || enemy.faction !== 'enemy') return;
      const decision = decideAiAction(map, enemy, units);
      const now = performance.now();

      if (decision.type === 'move') {
        const dest = decision.path.at(-1);
        if (dest) {
          units = units.map((u) =>
            u.id === enemy.id
              ? {
                  ...u,
                  pos: dest,
                  apRemaining: u.apRemaining - decision.apCost,
                  apSpentThisTurn: u.apSpentThisTurn + decision.apCost,
                }
              : u,
          );
          const react = evaluateReactions(map, units, 'enemy_moves', enemy.id, dest);
          units = react.units;
          if (react.events.length > 0) {
            vfx.spawnFloatingText(dest, 'OVERWATCH!', '#d8b4fe', now);
            vfx.triggerScreenShake(now, 4, 150);
          }
        }
        refreshUi();
        window.setTimeout(() => runEnemyStep(), 280);
        return;
      }

      if (decision.type === 'attack') {
        const target = units.find((u) => u.id === decision.targetId);
        if (target) {
          const outcome = resolveAttack(map, enemy, target, BOW_SKILL, rng, {
            nonLethalDowned: target.faction === 'player' || target.faction === 'npc',
          });
          units = units.map((u) => {
            if (u.id === enemy.id) return outcome.attacker;
            if (u.id === target.id) return outcome.defender;
            return u;
          });
          vfx.spawnProjectile(enemy.pos, target.pos, '#f87171', now);
          vfx.spawnFloatingText(
            target.pos,
            outcome.hit ? `-${outcome.damage}` : 'MISS',
            outcome.hit ? '#ef4444' : '#94a3b8',
            now,
          );
          if (outcome.hit) vfx.triggerHitFlash(target.id, now);
        }
        refreshUi();
        window.setTimeout(() => runEnemyStep(), 280);
        return;
      }

      handleEndTurn();
    }

    function handleConfirmTile(tile: GridPos): void {
      const active = getActiveUnit();
      if (!active || active.faction !== 'player') return;
      const now = performance.now();

      if (actionMode === 'move') {
        const pathRes = findPath(map, active.pos, tile, {
          blockedKeys: buildBlockedKeys(active.id),
          maxApCost: active.apRemaining,
        });
        if (!pathRes || pathRes.path.length === 0) return;

        units = units.map((u) =>
          u.id === active.id
            ? {
                ...u,
                pos: { ...tile },
                apRemaining: u.apRemaining - pathRes.totalApCost,
                apSpentThisTurn: u.apSpentThisTurn + pathRes.totalApCost,
              }
            : u,
        );
        statusMessage = `${active.name} moved (${pathRes.totalApCost} AP)`;
        overlays.previewPath = [];
        refreshUi();
        return;
      }

      if (actionMode === 'send_safe') {
        const npc = units.find(
          (u) => u.faction === 'npc' && u.pos.x === tile.x && u.pos.y === tile.y,
        );
        if (!npc) return;
        try {
          const sent = triggerNpcSendSafe(active, npc);
          units = units.map((u) => {
            if (u.id === active.id) return sent.hero;
            if (u.id === npc.id) return sent.npc;
            return u;
          });
          vfx.spawnFloatingText(npc.pos, 'RUN TO WALL!', '#6fe3a8', now);
          statusMessage = `${npc.name} is fleeing toward the village wall!`;
          actionMode = 'move';
          refreshUi();
        } catch {
          statusMessage = 'Move adjacent to a cowering NPC to use Send Safe.';
          refreshUi();
        }
        return;
      }

      const spec = actionMode === 'bow' ? BOW_SKILL : STRIKE_SKILL;
      const target = units.find(
        (u) => u.faction === 'enemy' && u.hp > 0 && u.pos.x === tile.x && u.pos.y === tile.y,
      );
      if (!target) return;

      try {
        const outcome = resolveAttack(map, active, target, spec, rng);
        units = units.map((u) => {
          if (u.id === active.id) return outcome.attacker;
          if (u.id === target.id) return outcome.defender;
          return u;
        });
        if (actionMode === 'bow') {
          vfx.spawnProjectile(active.pos, target.pos, '#6fe3a8', now);
        }
        vfx.spawnFloatingText(
          target.pos,
          outcome.hit ? (outcome.crit ? `CRIT -${outcome.damage}!` : `-${outcome.damage}`) : 'MISS',
          outcome.hit ? (outcome.crit ? '#fbbf24' : '#ef4444') : '#94a3b8',
          now,
        );
        if (outcome.hit) {
          vfx.triggerHitFlash(target.id, now);
          vfx.triggerScreenShake(now, outcome.crit ? 6 : 3, 140);
        }
        statusMessage = outcome.hit
          ? `${active.name} hit ${target.name} for ${outcome.damage} dmg`
          : `${active.name} missed ${target.name}`;
        actionMode = 'move';
        checkBattleEnd();
        refreshUi();
      } catch {
        statusMessage = 'Target out of range or blocked by cover/wall.';
        refreshUi();
      }
    }

    const input = new TacticalInputController(canvas, {
      getCamera: () => camera,
      setCamera: (next) => {
        camera = next;
      },
      getViewport: () => viewport,
      onHoverTile: (tile) => {
        overlays.hoveredTile = tile;
        const active = getActiveUnit();
        if (tile && active && active.faction === 'player' && actionMode === 'move') {
          const res = findPath(map, active.pos, tile, {
            blockedKeys: buildBlockedKeys(active.id),
            maxApCost: active.apRemaining,
          });
          overlays.previewPath = res ? [active.pos, ...res.path] : [];
          hoveredApCost = res ? res.totalApCost : null;
        } else {
          overlays.previewPath = [];
          hoveredApCost = null;
        }
        renderTimeline();
      },
      onPendingConfirmChange: (tile) => {
        overlays.pendingConfirmTile = tile;
      },
      onConfirmTile: handleConfirmTile,
      onHotkey: (key) => {
        if (key === '1') actionMode = 'move';
        else if (key === '2') actionMode = 'strike';
        else if (key === '3') actionMode = 'bow';
        else if (key === '4') actionMode = 'send_safe';
        else if (key === 'r' || key === 'R') {
          camera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);
        } else if (key === ' ' || key === 'Enter') {
          handleEndTurn();
          return;
        }
        refreshUi();
      },
    });

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewport = { width: window.innerWidth, height: window.innerHeight };
      canvas.width = Math.round(viewport.width * dpr);
      canvas.height = Math.round(viewport.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    window.addEventListener('resize', resize);
    resize();
    refreshUi();

    const frame = (nowMs: number): void => {
      renderIsoScene({
        ctx,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
        map,
        units,
        activeUnitId,
        camera,
        assets,
        overlays,
        vfx,
        nowMs,
      });
      rafId = window.requestAnimationFrame(frame);
    };
    rafId = window.requestAnimationFrame(frame);

    activeScreenCleanup = () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      input.destroy();
      hud.destroy();
      timelineBar.destroy();
    };
  }

  // Keep unused type imports clean for future M4–M7 screen transitions
  const _modeCheck: GameMode | Difficulty | null = null;
  void _modeCheck;

  showTitleScreen();
}

bootstrap();
