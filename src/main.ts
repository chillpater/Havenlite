import './styles.css';
import { decideAiAction } from './core/ai';
import { resolveAttack, type SkillAttackSpec } from './core/combat';
import { computeVisionRadius, recomputeFogOfWar } from './core/fog';
import {
  createEmptyMap,
  findPath,
  getReachableTiles,
  manhattanDistance,
  posKey,
  setTile,
} from './core/grid';
import { hasLineOfSight } from './core/los';
import { armReactionStance, evaluateReactions, expireReactionOnTurnStart } from './core/reactions';
import { SeededRng } from './core/rng';
import { advanceTurn, previewTimelineAfterAction } from './core/timeline';
import { MAX_AP_PER_TURN, type CombatUnit, type GridPos } from './core/types';
import { TacticalInputController } from './input/controller';
import { AssetStore } from './render/assets';
import { fitCameraToMap, renderIsoScene, type IsoCamera } from './render/isoRenderer';
import { createEmptyOverlayState, type TacticalOverlayState } from './render/overlays';
import { VfxManager } from './render/vfx';
import { CombatHud, type HudActionButton } from './ui/combatHud';
import { TimelineBar } from './ui/timelineBar';

type ActionMode = 'move' | 'strike' | 'bow' | 'overwatch';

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

  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  appRoot.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const assets = new AssetStore();
  void assets.preloadAll();
  const vfx = new VfxManager();
  const rng = new SeededRng(424242);

  // Sample 14x10 isometric skirmish board demonstrating M1 + M2 systems
  const map = createEmptyMap(14, 10);
  for (let x = 0; x < map.width; x++) {
    setTile(map, { x, y: 0 }, { kind: 'wall' });
    setTile(map, { x, y: map.height - 1 }, { kind: 'wall' });
  }
  for (let y = 0; y < map.height; y++) {
    setTile(map, { x: 0, y }, { kind: 'wall' });
    setTile(map, { x: map.width - 1, y }, { kind: 'wall' });
  }
  setTile(map, { x: 5, y: 4 }, { kind: 'half_cover' });
  setTile(map, { x: 5, y: 5 }, { kind: 'half_cover' });
  setTile(map, { x: 8, y: 3 }, { kind: 'full_cover' });
  setTile(map, { x: 7, y: 6 }, { kind: 'miasma', miasmaIntensity: 1 });
  setTile(map, { x: 8, y: 6 }, { kind: 'miasma', miasmaIntensity: 2 });
  setTile(map, { x: 1, y: 4 }, { kind: 'entrance' });
  setTile(map, { x: 12, y: 5 }, { kind: 'stairs' });

  let units: CombatUnit[] = [
    {
      id: 'hero-bram',
      name: 'Bram',
      faction: 'player',
      pos: { x: 2, y: 4 },
      hp: 26,
      maxHp: 26,
      ct: 0,
      apRemaining: MAX_AP_PER_TURN,
      apSpentThisTurn: 0,
      cooldowns: {},
      statuses: [],
      reaction: null,
      downed: false,
    },
    {
      id: 'hero-lyra',
      name: 'Lyra',
      faction: 'player',
      pos: { x: 2, y: 6 },
      hp: 22,
      maxHp: 22,
      ct: 15,
      apRemaining: MAX_AP_PER_TURN,
      apSpentThisTurn: 0,
      cooldowns: {},
      statuses: [],
      reaction: null,
      downed: false,
    },
    {
      id: 'goblin-1',
      name: 'Snatcher',
      faction: 'enemy',
      role: 'snatcher',
      pos: { x: 9, y: 4 },
      hp: 16,
      maxHp: 16,
      ct: 25,
      apRemaining: MAX_AP_PER_TURN,
      apSpentThisTurn: 0,
      cooldowns: {},
      statuses: [],
      reaction: null,
      downed: false,
    },
    {
      id: 'goblin-2',
      name: 'Slinger',
      faction: 'enemy',
      role: 'ranged',
      pos: { x: 10, y: 6 },
      hp: 14,
      maxHp: 14,
      ct: 35,
      apRemaining: MAX_AP_PER_TURN,
      apSpentThisTurn: 0,
      cooldowns: {},
      statuses: [],
      reaction: null,
      downed: false,
    },
  ];

  let activeUnitId: string | null = 'hero-bram';
  let actionMode: ActionMode = 'move';
  let hoveredApCost: number | null = null;
  let statusMessage = 'Click or tap tiles to move, attack, or arm Overwatch';
  const overlays: TacticalOverlayState = createEmptyOverlayState();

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
      .filter((u) => (u.faction === 'player' || u.faction === 'summon') && u.hp > 0 && !u.downed)
      .map((u) => ({ id: u.id, pos: u.pos, visionRadius: computeVisionRadius(6) }));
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
      const range = actionMode === 'bow' ? BOW_SKILL.range : STRIKE_SKILL.range;
      const rangeTiles: GridPos[] = [];
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          const p = { x, y };
          const d = manhattanDistance(active.pos, p);
          if (d > 0 && d <= range && (d <= 1 || hasLineOfSight(map, active.pos, p))) {
            rangeTiles.push(p);
          }
        }
      }
      overlays.attackRangeTiles = rangeTiles;
    }
  }

  function renderTimeline(): void {
    const previewCost = hoveredApCost ?? 0;
    const entries = activeUnitId
      ? previewTimelineAfterAction(units, activeUnitId, previewCost)
      : [];
    timelineBar.render(entries, units, activeUnitId);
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
        label: 'Spear Thrust',
        apCost: STRIKE_SKILL.apCost,
        hotkey: '2',
        active: actionMode === 'strike',
        disabled: !isPlayerTurn || (active?.apRemaining ?? 0) < STRIKE_SKILL.apCost,
      },
      {
        id: 'bow',
        label: 'Shortbow',
        apCost: BOW_SKILL.apCost,
        hotkey: '3',
        active: actionMode === 'bow',
        disabled: !isPlayerTurn || (active?.apRemaining ?? 0) < BOW_SKILL.apCost,
      },
      {
        id: 'overwatch',
        label: 'Overwatch',
        apCost: 30,
        hotkey: '4',
        disabled: !isPlayerTurn || (active?.apRemaining ?? 0) < 30 || Boolean(active?.reaction),
      },
    ];

    hud.render({
      mode: 'story',
      difficulty: 'normal',
      floorLabel: 'Floor 1 / 100',
      activeUnit: active,
      actions,
      statusMessage,
    });
    renderTimeline();
  }

  function handleEndTurn(): void {
    if (!activeUnitId) return;
    const res = advanceTurn(units, activeUnitId);
    units = res.units.map((u) =>
      u.id === res.nextActiveUnitId ? expireReactionOnTurnStart(u) : u,
    );
    activeUnitId = res.nextActiveUnitId;
    actionMode = 'move';
    hoveredApCost = null;
    overlays.previewPath = [];
    refreshUi();

    // Run simple AI turn automatically if next unit is an enemy
    const next = getActiveUnit();
    if (next && next.faction === 'enemy') {
      window.setTimeout(() => runEnemyStep(), 360);
    }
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
        // Check player Overwatch reactions
        const react = evaluateReactions(map, units, 'enemy_moves', enemy.id, dest);
        units = react.units;
        if (react.events.length > 0) {
          vfx.spawnFloatingText(dest, 'OVERWATCH!', '#d8b4fe', now);
          vfx.triggerScreenShake(now, 4, 150);
        }
      }
      refreshUi();
      window.setTimeout(() => runEnemyStep(), 320);
      return;
    }

    if (decision.type === 'attack') {
      const target = units.find((u) => u.id === decision.targetId);
      if (target) {
        const outcome = resolveAttack(map, enemy, target, BOW_SKILL, rng);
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
      window.setTimeout(() => runEnemyStep(), 320);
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
      refreshUi();
    } catch {
      statusMessage = 'Target out of range or blocked by cover/wall';
      refreshUi();
    }
  }

  new TacticalInputController(canvas, {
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
      else if (key === 'r' || key === 'R') {
        camera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);
      } else if (key === ' ' || key === 'Enter') {
        handleEndTurn();
        return;
      }
      refreshUi();
    },
  });

  function resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewport = { width: window.innerWidth, height: window.innerHeight };
    canvas.width = Math.round(viewport.width * dpr);
    canvas.height = Math.round(viewport.height * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  window.addEventListener('resize', resize);
  resize();
  refreshUi();

  function frame(nowMs: number): void {
    if (ctx) {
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
    }
    window.requestAnimationFrame(frame);
  }

  window.requestAnimationFrame(frame);
}

bootstrap();
