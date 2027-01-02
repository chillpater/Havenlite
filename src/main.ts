import './styles.css';
import { AudioManager } from './audio/audioManager';
import { decideAiAction } from './core/ai';
import { computeAttackPreview, resolveAttack, type SkillAttackSpec } from './core/combat';
import {
  buildBossTimelineEvents,
  buildHeroCombatActions,
  computeAttackRangeOverlay,
  computeHeroCombatBonuses,
  DEFAULT_MELEE_SPEC,
  DEFAULT_RANGED_SPEC,
  findContextualInteraction,
  formatHitFloatingText,
  INTERACT_AP_COST,
  OVERWATCH_AP_COST,
  type ContextualInteraction,
} from './core/combatActions';
import {
  createLockedPlaythroughConfig,
  DIFFICULTY_PRESETS,
  type LockedPlaythroughConfig,
} from './core/difficulty';
import { isFloorClearedOfHostiles, spawnFloorEncounter } from './core/encounters';
import {
  advanceToNextFloor,
  finalizeExpeditionToVillage,
  stageHeroAtStairs,
} from './core/expedition';
import { computeVisionRadius, recomputeFogOfWar } from './core/fog';
import {
  feedOozeOnCorpse,
  findUnitAtTile,
  getNearestOccupiedTile,
  getUnitOccupiedTiles,
  spawnCorpseFromUnit,
} from './core/footprints';
import { findPath, getReachableTiles, manhattanDistance, posKey } from './core/grid';
import {
  buildInitialVillageFromIntro,
  createHeroFromVillager,
  type IntroMusterChoice,
} from './core/introFlow';
import { equipItemInVillage, unequipItemInVillage } from './core/inventory';
import { hasLineOfSight } from './core/los';
import { applyDelveMiasmaRelief } from './core/miasmaClock';
import {
  pickupDownedUnit,
  SEND_SAFE_AP_COST,
  stepFleeingNpc,
  syncCarriedUnitPosition,
  triggerNpcSendSafe,
} from './core/objectives';
import { generateDungeonFloor } from './core/procgen';
import { investSkillPoint, recordBattleItemUse, recordMagicScrollUse } from './core/progression';
import { armReactionStance, evaluateReactions, expireReactionOnTurnStart } from './core/reactions';
import { retireHero } from './core/retirement';
import { SeededRng } from './core/rng';
import { advanceTurn, getOrderedActiveUnits, previewTimelineAfterAction } from './core/timeline';
import {
  MAX_AP_PER_TURN,
  MAX_SQUAD_SIZE,
  SAVE_SCHEMA_VERSION,
  type CombatUnit,
  type ExpeditionState,
  type GridPos,
  type SaveFile,
} from './core/types';
import {
  craftItemInVillage,
  getGranaryMaxRations,
  getWorkshopCapacities,
  recruitBaselineHero,
  upgradeBuilding,
} from './core/village';
import { createOakhavenIntroMap, INTRO_GOBLIN_SPAWNS, INTRO_VILLAGERS } from './data/introVillage';
import { TacticalInputController } from './input/controller';
import { AssetStore } from './render/assets';
import {
  fitCameraToMap,
  panCameraToTile,
  renderIsoScene,
  type IsoCamera,
} from './render/isoRenderer';
import { createEmptyOverlayState, type TacticalOverlayState } from './render/overlays';
import { VfxManager } from './render/vfx';
import { SaveManager } from './storage/saveManager';
import { UiSettingsManager } from './storage/uiSettings';
import { BuildingPanelsUi } from './ui/buildingPanels';
import { CombatHud, type DockTabId, type HudActionButton } from './ui/combatHud';
import { DebriefUi } from './ui/debriefUi';
import { ExpeditionTransitionUi } from './ui/expeditionUi';
import { LoadoutUi } from './ui/loadoutUi';
import { MusterScreen } from './ui/musterScreen';
import { SettingsUi } from './ui/settingsUi';
import { SkillTreeUi } from './ui/skillTreeUi';
import { StoryVictoryUi } from './ui/storyVictoryUi';
import { TimelineBar } from './ui/timelineBar';
import { TitleScreen } from './ui/titleScreen';
import { OnboardingTooltips } from './ui/tooltips';
import { VillageHubUi } from './ui/villageHub';

const ENEMY_MELEE_SKILL: SkillAttackSpec = {
  id: 'enemy_melee',
  apCost: 25,
  cooldown: 0,
  range: 1,
  baseDamage: 6,
  baseAccuracy: 82,
  critChance: 10,
};

const ZOOM_PRESETS = [0.75, 1.05, 1.45] as const;

function nextZoomPreset(currentZoom: number): number {
  const next = ZOOM_PRESETS.find((z) => z > currentZoom + 0.08);
  return next ?? ZOOM_PRESETS[0];
}

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const assets = new AssetStore();
  void assets.preloadAll();
  const saves = new SaveManager();
  const audio = new AudioManager();
  const uiSettings = new UiSettingsManager();
  const tips = new OnboardingTooltips();

  let activeScreenCleanup: (() => void) | null = null;
  let itemUid = 1;

  function clearScreen(): void {
    tips.dismiss();
    activeScreenCleanup?.();
    activeScreenCleanup = null;
    appRoot?.replaceChildren();
  }

  function showTitleScreen(): void {
    clearScreen();
    audio.setMusicTheme('none');
    if (!appRoot) return;

    const title = new TitleScreen(appRoot, {
      onStartNewPlaythrough: (slotIndex, mode, difficulty) => {
        audio.unlock();
        audio.playSfx('click');
        const config = createLockedPlaythroughConfig(mode, difficulty);
        showMusterScreen(slotIndex, config);
      },
      onContinueSlot: (slotIndex) => {
        audio.unlock();
        audio.playSfx('click');
        const loaded = saves.loadSlot(slotIndex);
        if (!loaded) return;
        showVillageHub(loaded);
      },
      onDeleteSlot: (slotIndex) => {
        audio.playSfx('click');
        saves.deleteSlot(slotIndex);
        title.render(saves.listSlotSummaries());
      },
    });
    title.render(saves.listSlotSummaries());
    activeScreenCleanup = () => title.destroy();
  }

  function showMusterScreen(slotIndex: 0 | 1 | 2, config: LockedPlaythroughConfig): void {
    clearScreen();
    if (!appRoot) return;
    const muster = new MusterScreen(appRoot, config, {
      onBack: () => showTitleScreen(),
      onDeploy: (choices) => {
        audio.playSfx('click');
        launchOakhavenIntroBattle(slotIndex, config, choices);
      },
    });
    muster.render();
    activeScreenCleanup = () => muster.destroy();
  }

  function showVillageHub(initialSave: SaveFile): void {
    clearScreen();
    audio.setMusicTheme('village');
    if (!appRoot) return;

    let currentSave: SaveFile = initialSave;
    saves.saveSlot(currentSave);

    const persist = (nextSave: SaveFile): void => {
      currentSave = nextSave;
      saves.saveSlot(currentSave);
      hub.render(currentSave.village, currentSave.mode, currentSave.difficulty);
    };

    const hub = new VillageHubUi(appRoot, {
      onUpgradeBuilding: (buildingId) => {
        try {
          const nextVillage = upgradeBuilding(currentSave.village, buildingId);
          audio.playSfx('victory');
          persist({ ...currentSave, village: nextVillage });
        } catch {
          audio.playSfx('miss');
        }
      },
      onOpenBuildingPanel: (buildingId) => {
        if (!appRoot) return;
        audio.playSfx('click');
        const panel = new BuildingPanelsUi(appRoot, {
          onCraftItem: (templateId) => {
            try {
              const res = craftItemInVillage(
                currentSave.village,
                templateId,
                `craft-${Date.now()}-${itemUid++}`,
              );
              audio.playSfx('victory');
              persist({ ...currentSave, village: res.village });
              panel.render(buildingId, currentSave.village);
            } catch {
              audio.playSfx('miss');
            }
          },
          onRecruitHero: (race) => {
            const count = currentSave.village.roster.length + 1;
            const res = recruitBaselineHero(
              currentSave.village,
              race,
              `${race[0]?.toUpperCase()}${race.slice(1)} #${count}`,
              `hero-${Date.now()}-${count}`,
            );
            audio.playSfx('click');
            persist({ ...currentSave, village: res.village });
            panel.render(buildingId, currentSave.village);
          },
          onRetireHero: (heroId, dest, treeId) => {
            try {
              const res = retireHero(
                currentSave.village,
                heroId,
                dest,
                treeId ? { unlockTreeId: treeId } : undefined,
              );
              audio.playSfx('victory');
              persist({ ...currentSave, village: res.village });
              panel.render(buildingId, currentSave.village);
            } catch {
              audio.playSfx('miss');
            }
          },
          onClose: () => panel.destroy(),
        });
        panel.render(buildingId, currentSave.village);
      },
      onOpenRosterLoadout: () => {
        if (!appRoot) return;
        audio.playSfx('click');
        const loadout = new LoadoutUi(appRoot, {
          onEquipItem: (heroId, itemInstanceId) => {
            const hero = currentSave.village.roster.find((h) => h.id === heroId);
            if (!hero) return;
            try {
              const res = equipItemInVillage(hero, currentSave.village, itemInstanceId, {
                inVillage: true,
              });
              audio.playSfx('click');
              persist({ ...currentSave, village: res.village });
              loadout.render(currentSave.village);
            } catch {
              audio.playSfx('miss');
            }
          },
          onUnequipSlot: (heroId, slot) => {
            const hero = currentSave.village.roster.find((h) => h.id === heroId);
            if (!hero) return;
            const res = unequipItemInVillage(hero, currentSave.village, slot, { inVillage: true });
            audio.playSfx('click');
            persist({ ...currentSave, village: res.village });
            loadout.render(currentSave.village);
          },
          onOpenSkillTree: (heroId) => {
            if (!appRoot) return;
            const treeUi = new SkillTreeUi(appRoot, {
              onInvestNode: (hId, nodeId) => {
                const hero = currentSave.village.roster.find((h) => h.id === hId);
                if (!hero) return;
                try {
                  const updatedHero = investSkillPoint(hero, currentSave.village, nodeId);
                  audio.playSfx('victory');
                  const nextVillage = {
                    ...currentSave.village,
                    roster: currentSave.village.roster.map((h) => (h.id === hId ? updatedHero : h)),
                  };
                  persist({ ...currentSave, village: nextVillage });
                  treeUi.render(updatedHero, currentSave.village);
                  loadout.render(currentSave.village);
                } catch {
                  audio.playSfx('miss');
                }
              },
              onClose: () => treeUi.destroy(),
            });
            const hero = currentSave.village.roster.find((h) => h.id === heroId);
            if (hero) treeUi.render(hero, currentSave.village);
          },
          onClose: () => loadout.destroy(),
        });
        loadout.render(currentSave.village);
      },
      onOpenMemorial: () => {
        if (!appRoot) return;
        const mem = new DebriefUi(appRoot, () => mem.destroy());
        mem.renderMemorial(currentSave.village.memorial);
      },
      onLaunchExpedition: (startFloor) => {
        audio.playSfx('click');
        launchDungeonExpedition(currentSave, startFloor);
      },
      onReturnTitle: () => showTitleScreen(),
    });

    // Floating Settings button in top-right of Village Hub
    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'hud-icon-btn';
    settingsBtn.textContent = '⚙';
    settingsBtn.title = 'Settings & Ironman Save Export/Import';
    settingsBtn.style.position = 'fixed';
    settingsBtn.style.top = '14px';
    settingsBtn.style.right = '14px';
    settingsBtn.style.zIndex = '50';
    settingsBtn.addEventListener('click', () => {
      if (!appRoot) return;
      const modal = new SettingsUi(
        appRoot,
        audio,
        saves,
        {
          onImportSuccess: (slot) => {
            modal.destroy();
            const imported = saves.loadSlot(slot);
            if (imported) showVillageHub(imported);
          },
          onClose: () => modal.destroy(),
        },
        uiSettings,
      );
      modal.render(currentSave.slotIndex);
    });
    appRoot.appendChild(settingsBtn);

    hub.render(currentSave.village, currentSave.mode, currentSave.difficulty);
    tips.showOnce(appRoot, 'village_retirement');
    activeScreenCleanup = () => {
      hub.destroy();
      settingsBtn.remove();
    };
  }

  function launchDungeonExpedition(save: SaveFile, startFloor: number): void {
    clearScreen();
    if (!appRoot) return;

    const canvas = document.createElement('canvas');
    canvas.className = 'game-canvas';
    appRoot.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const squadHeroes = save.village.roster
      .filter((h) => h.status === 'active')
      .slice(0, MAX_SQUAD_SIZE);
    if (squadHeroes.length === 0) {
      showVillageHub(save);
      return;
    }

    const rng = SeededRng.fromState(save.rngState || 1337);
    const maxRations = getGranaryMaxRations(save.village);
    const { cartCapacity } = getWorkshopCapacities(save.village);

    let currentHeroes = squadHeroes.map((h) => ({ ...h }));
    let floorsClearedThisRun = 0;
    let expedition: ExpeditionState;

    const vfx = new VfxManager();
    const overlays: TacticalOverlayState = createEmptyOverlayState();
    const aggroedThirdPartyIds = new Set<string>();
    const combatLog: string[] = [];

    const pushLog = (msg: string): void => {
      statusMessage = msg;
      combatLog.push(msg);
      if (combatLog.length > 40) combatLog.shift();
    };

    const timelineBar = new TimelineBar(appRoot, {
      onSelectUnit: (unitId) => {
        const target = expedition?.combat.units.find((u) => u.id === unitId);
        if (!target) return;
        camera = panCameraToTile(target.pos.x, target.pos.y, camera.zoom);
        audio.playSfx('click');
      },
    });

    let activeUnitId: string | null = null;
    let moveSelected = true;
    let activeTab: DockTabId = 'weapon';
    let selectedActionId: string | null = null;
    let currentAttackSpecs = new Map<string, SkillAttackSpec>();
    let currentContextual: ContextualInteraction | null = null;
    let hoveredApCost: number | null = null;
    let pendingConfirmLabel: string | null = null;
    let statusMessage = '';
    let thirdPartyMeta: ReturnType<typeof spawnFloorEncounter>['thirdPartyMeta'] = [];
    let bossMeta: ReturnType<typeof spawnFloorEncounter>['bossMeta'] = null;
    let viewport = { width: window.innerWidth, height: window.innerHeight };
    let camera: IsoCamera = { x: 0, y: 0, zoom: 1 };
    let rafId = 0;

    function openSettingsModal(): void {
      if (!appRoot) return;
      const modal = new SettingsUi(
        appRoot,
        audio,
        saves,
        {
          onImportSuccess: (slot) => {
            modal.destroy();
            const imported = saves.loadSlot(slot);
            if (imported) showVillageHub(imported);
          },
          onClose: () => modal.destroy(),
        },
        uiSettings,
      );
      modal.render(save.slotIndex);
    }

    function loadFloor(floorNum: number): void {
      const floorGen = generateDungeonFloor(floorNum, rng);
      const enc = spawnFloorEncounter(
        floorNum,
        save.difficulty,
        save.mode,
        floorGen.enemySpawns,
        rng,
      );
      thirdPartyMeta = enc.thirdPartyMeta;
      bossMeta = enc.bossMeta;
      aggroedThirdPartyIds.clear();
      for (const tp of thirdPartyMeta) {
        if (tp.hostile) aggroedThirdPartyIds.add(tp.unitId);
      }
      audio.setMusicTheme(enc.isBossFloor ? 'boss' : 'dungeon');

      const heroUnits: CombatUnit[] = currentHeroes.map((h, i) => ({
        id: `unit-${h.id}`,
        sourceHeroId: h.id,
        name: h.name,
        faction: 'player',
        pos: { ...(floorGen.heroSpawns[i] ?? floorGen.entrancePos) },
        hp: h.currentHp,
        maxHp: h.maxHp,
        ct: i * 8,
        apRemaining: MAX_AP_PER_TURN,
        apSpentThisTurn: 0,
        cooldowns: {},
        statuses: [],
        reaction: null,
        downed: false,
      }));

      expedition = {
        currentFloor: floorNum,
        foodRations: expedition ? expedition.foodRations : maxRations,
        maxFoodRations: maxRations,
        squadHeroIds: currentHeroes.map((h) => h.id),
        stagedAtStairsHeroIds: [],
        extractedHeroIds: [],
        fallenHeroIds: expedition ? expedition.fallenHeroIds : [],
        cart: expedition
          ? expedition.cart
          : { capacity: cartCapacity, loot: { gold: 0, materials: {}, items: [] } },
        map: floorGen.map,
        combat: {
          turnNumber: 1,
          activeUnitId: heroUnits[0]?.id ?? '',
          units: [...heroUnits, ...enc.units],
          missionKind: 'dungeon_floor',
        },
      };

      activeUnitId = heroUnits[0]?.id ?? null;
      moveSelected = true;
      selectedActionId = null;
      pushLog(`Floor ${floorNum} · Clear hostiles or reach Stairs/Entrance.`);
      camera = fitCameraToMap(
        floorGen.map.width,
        floorGen.map.height,
        viewport.width,
        viewport.height,
      );
      refreshUi();
    }

    function getActiveUnit(): CombatUnit | null {
      return expedition.combat.units.find((u) => u.id === activeUnitId) ?? null;
    }

    function getActiveHero(unit: CombatUnit | null): (typeof currentHeroes)[number] | null {
      if (!unit?.sourceHeroId) return null;
      return currentHeroes.find((h) => h.id === unit.sourceHeroId) ?? null;
    }

    function executeContextualInteraction(ctxAction: ContextualInteraction): void {
      const active = getActiveUnit();
      if (!active || active.faction !== 'player') return;
      const now = performance.now();

      if (ctxAction.kind === 'stairs' && active.sourceHeroId) {
        expedition = stageHeroAtStairs(expedition, active.sourceHeroId);
        expedition.combat.units = expedition.combat.units.filter((u) => u.id !== active.id);
        pushLog(`${active.name} staged safely at the Stairs.`);
        audio.playSfx('victory');
        const remainingPlayers = expedition.combat.units.filter(
          (u) => u.faction === 'player' && u.hp > 0 && !u.downed,
        );
        if (remainingPlayers.length === 0) {
          openFloorTransitionModal();
          return;
        }
        activeUnitId = getOrderedActiveUnits(expedition.combat.units)[0]?.id ?? null;
        refreshUi();
        return;
      }

      if (ctxAction.kind === 'entrance') {
        pushLog(`${active.name} is at the Entrance — opening Extraction.`);
        openFloorTransitionModal();
        return;
      }

      if ((ctxAction.kind === 'chest' || ctxAction.kind === 'shrine') && ctxAction.targetObjectId) {
        if (active.apRemaining < INTERACT_AP_COST) return;
        const obj = expedition.map.objects.find((o) => o.id === ctxAction.targetObjectId);
        if (!obj || obj.consumed) return;
        obj.consumed = true;
        expedition.combat.units = expedition.combat.units.map((u) =>
          u.id === active.id
            ? {
                ...u,
                apRemaining: u.apRemaining - INTERACT_AP_COST,
                apSpentThisTurn: u.apSpentThisTurn + INTERACT_AP_COST,
                hp:
                  ctxAction.kind === 'shrine'
                    ? Math.min(u.maxHp, u.hp + Math.round(u.maxHp * 0.35))
                    : u.hp,
              }
            : u,
        );
        if (ctxAction.kind === 'chest') {
          const goldFound = 25 + expedition.currentFloor * 5;
          expedition.cart.loot.gold += goldFound;
          vfx.spawnFloatingText(obj.pos, `+${goldFound}g`, '#fbbf24', now);
          pushLog(`${active.name} opened a chest (+${goldFound} gold).`);
        } else {
          vfx.spawnFloatingText(active.pos, 'SHRINE HEAL!', '#6fe3a8', now);
          pushLog(`${active.name} activated a Shrine and restored HP.`);
        }
        audio.playSfx('victory');
        refreshUi();
      }
    }

    const hud = new CombatHud(appRoot, {
      onSelectMove: () => {
        moveSelected = true;
        selectedActionId = null;
        input.clearPendingConfirm();
        refreshUi();
      },
      onSelectTab: (tab) => {
        activeTab = tab;
        moveSelected = false;
        const firstEnabled = lastButtons.find((b) => b.tab === tab && !b.disabled);
        selectedActionId = tab === 'weapon' || tab === 'magic' ? (firstEnabled?.id ?? null) : null;
        input.clearPendingConfirm();
        refreshUi();
      },
      onSelectAction: (id) => {
        const active = getActiveUnit();
        if (!active || active.faction !== 'player') return;
        const hero = getActiveHero(active);
        const now = performance.now();

        if (currentContextual && id === currentContextual.id) {
          executeContextualInteraction(currentContextual);
          return;
        }

        if (id === 'overwatch') {
          if (active.apRemaining >= OVERWATCH_AP_COST) {
            expedition.combat.units = expedition.combat.units.map((u) =>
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
                    OVERWATCH_AP_COST,
                  )
                : u,
            );
            audio.playSfx('overwatch');
            pushLog(`${active.name} armed Overwatch (Range 5).`);
            moveSelected = true;
            selectedActionId = null;
            refreshUi();
          }
          return;
        }

        if (id === 'waystone_escape' && hero?.equipment.trinket?.waystone) {
          const cost = hero.equipment.trinket.waystone.escapeApCost;
          if (active.apRemaining < cost) return;
          expedition.extractedHeroIds = [...expedition.extractedHeroIds, hero.id];
          expedition.combat.units = expedition.combat.units.filter((u) => u.id !== active.id);
          audio.playSfx('spell');
          pushLog(`${active.name} channeled Waystone Escape safely back to Oakhaven!`);
          const remainingPlayers = expedition.combat.units.filter(
            (u) => u.faction === 'player' && u.hp > 0 && !u.downed,
          );
          if (remainingPlayers.length === 0) {
            openFloorTransitionModal();
            return;
          }
          activeUnitId = getOrderedActiveUnits(expedition.combat.units)[0]?.id ?? null;
          moveSelected = true;
          selectedActionId = null;
          refreshUi();
          return;
        }

        if (id === 'use_consumable' && hero?.equipment.consumable) {
          const cons = hero.equipment.consumable;
          if (!cons.magicScrollTreeId) {
            // Immediate healing potion / poultice
            const cost = 20;
            if (active.apRemaining < cost) return;
            const heal = Math.max(8, Math.round(active.maxHp * 0.4));
            expedition.combat.units = expedition.combat.units.map((u) =>
              u.id === active.id
                ? {
                    ...u,
                    hp: Math.min(u.maxHp, u.hp + heal),
                    apRemaining: u.apRemaining - cost,
                    apSpentThisTurn: u.apSpentThisTurn + cost,
                  }
                : u,
            );
            if (typeof cons.charges === 'number') {
              cons.charges = Math.max(0, cons.charges - 1);
            }
            if (cons.itemTreeId) {
              const updatedHero = recordBattleItemUse(hero, cons.itemTreeId);
              currentHeroes = currentHeroes.map((h) => (h.id === hero.id ? updatedHero : h));
            }
            audio.playSfx('spell');
            vfx.spawnFloatingText(active.pos, `+${heal} HP`, '#6fe3a8', now);
            pushLog(`${active.name} used ${cons.name} (+${heal} HP).`);
            moveSelected = true;
            selectedActionId = null;
            refreshUi();
            return;
          }
        }

        moveSelected = false;
        selectedActionId = id;
        input.clearPendingConfirm();
        refreshUi();
      },
      onHoverAction: (apCost) => {
        hoveredApCost = apCost;
        hud.updateApPreview(hoveredApCost);
        renderTimeline();
      },
      onConfirmPending: () => input.confirmPending(),
      onCancelPending: () => {
        input.clearPendingConfirm();
        pendingConfirmLabel = null;
        overlays.targetPreview = null;
        refreshUi();
      },
      onEndTurn: () => handleEndTurn(),
      onRecenterCamera: () => {
        camera = fitCameraToMap(
          expedition.map.width,
          expedition.map.height,
          viewport.width,
          viewport.height,
        );
      },
      onCycleZoom: () => {
        camera = { ...camera, zoom: nextZoomPreset(camera.zoom) };
      },
      onOpenSettings: () => openSettingsModal(),
    });

    function updateFog(): void {
      const observers = expedition.combat.units
        .filter((u) => (u.faction === 'player' || u.faction === 'summon') && u.hp > 0 && !u.downed)
        .map((u) => ({ id: u.id, pos: u.pos, visionRadius: computeVisionRadius(6) }));
      recomputeFogOfWar(expedition.map, observers);
    }

    function buildBlockedKeys(excludeId: string): Set<string> {
      const set = new Set<string>();
      for (const u of expedition.combat.units) {
        if (u.id === excludeId) continue;
        if (u.hp > 0 && !u.downed) {
          for (const occ of getUnitOccupiedTiles(u)) {
            set.add(posKey(occ));
          }
        }
      }
      return set;
    }

    function renderTimeline(): void {
      const entries = activeUnitId
        ? previewTimelineAfterAction(expedition.combat.units, activeUnitId, hoveredApCost ?? 0)
        : [];
      const bossEvents = buildBossTimelineEvents(bossMeta, expedition.combat.units);
      timelineBar.render(
        entries,
        expedition.combat.units,
        activeUnitId,
        bossEvents,
        aggroedThirdPartyIds,
      );
    }

    let lastButtons: HudActionButton[] = [];
    let lastCtxButton: HudActionButton | null = null;

    function renderHudOnly(): void {
      const active = getActiveUnit();
      const isPlayer = Boolean(active && active.faction === 'player');
      const hostileCount = expedition.combat.units.filter(
        (u) =>
          u.hp > 0 &&
          (u.faction === 'enemy' || (u.faction === 'unaligned' && aggroedThirdPartyIds.has(u.id))),
      ).length;

      hud.render({
        mode: save.mode,
        difficulty: save.difficulty,
        floorLabel: `F${expedition.currentFloor} · ${hostileCount} Hostiles · Rations ${expedition.foodRations}`,
        activeUnit: active,
        moveSelected,
        moveDisabled: !isPlayer || (active?.apRemaining ?? 0) < 10,
        activeTab,
        actions: lastButtons,
        contextualAction: lastCtxButton,
        previewApCost: hoveredApCost,
        pendingConfirmLabel,
        statusMessage,
        combatLog,
      });
    }

    function refreshUi(): void {
      updateFog();
      const active = getActiveUnit();
      const isPlayer = Boolean(active && active.faction === 'player');
      const hero = getActiveHero(active);

      overlays.apSpentThisTurn = active?.apSpentThisTurn ?? 0;
      overlays.attackRangeTiles = [];
      overlays.attackTargetTiles = [];

      if (active) {
        const built = buildHeroCombatActions(
          active,
          hero,
          save.village,
          moveSelected ? null : selectedActionId,
          false,
        );
        lastButtons = built.buttons;
        currentAttackSpecs = built.attackSpecs;
      } else {
        lastButtons = [];
        currentAttackSpecs = new Map();
      }

      currentContextual = findContextualInteraction(
        expedition.map,
        active,
        expedition.combat.units,
        false,
      );
      lastCtxButton = currentContextual
        ? {
            id: currentContextual.id,
            label: currentContextual.label,
            apCost: currentContextual.apCost,
            tab: 'utility',
            contextual: true,
            disabled: !isPlayer || (active?.apRemaining ?? 0) < currentContextual.apCost,
          }
        : null;

      if (isPlayer && active && moveSelected) {
        overlays.reachable = getReachableTiles(
          expedition.map,
          active.pos,
          active.apRemaining,
          buildBlockedKeys(active.id),
        );
      } else if (isPlayer && active && selectedActionId) {
        overlays.reachable = new Map();
        const spec = currentAttackSpecs.get(selectedActionId);
        const range = spec ? spec.range : selectedActionId === 'interact' ? 1 : 0;
        if (range > 0) {
          const ov = computeAttackRangeOverlay(
            expedition.map,
            active,
            expedition.combat.units,
            range,
            true,
          );
          overlays.attackRangeTiles = ov.rangeTiles;
          overlays.attackTargetTiles = spec ? ov.targetTiles : [];
        }
      } else {
        overlays.reachable = new Map();
      }

      renderHudOnly();
      renderTimeline();
    }

    function openFloorTransitionModal(): void {
      if (!appRoot) return;
      floorsClearedThisRun += 1;
      const modal = new ExpeditionTransitionUi(appRoot, {
        onDescend: () => {
          modal.destroy();
          const outcome = advanceToNextFloor(expedition, currentHeroes, save.mode, save.difficulty);
          if (outcome.kind === 'story_easy_climax') {
            const climaxUi = new StoryVictoryUi(appRoot, {
              onStartNormalFromEasy: (summary) => {
                climaxUi.destroy();
                showVillageHub({
                  ...save,
                  difficulty: 'normal',
                  deepestFloorReached: Math.max(save.deepestFloorReached, 50),
                  village: {
                    ...save.village,
                    gold: save.village.gold + summary.bonusGold,
                  },
                });
              },
              onStartEndlessWithHeroes: () => {},
            });
            climaxUi.renderEasyToNormalTransition({
              townDefenseScore: 80,
              bonusGold: 200,
              bonusMaterials: 25,
              bonusStartingRations: 4,
            });
            return;
          }
          if (outcome.kind === 'story_victory_endless') {
            const climaxUi = new StoryVictoryUi(appRoot, {
              onStartNormalFromEasy: () => {},
              onStartEndlessWithHeroes: (selectedIds) => {
                climaxUi.destroy();
                const carryHeroes = currentHeroes.filter((h) => selectedIds.includes(h.id));
                const fresh = buildInitialVillageFromIntro([], {
                  survivingHeroIds: [],
                  rescuedNpcIds: [],
                  lostVillagerIds: [],
                }).village;
                showVillageHub({
                  ...save,
                  mode: 'endless',
                  storyCompleted: true,
                  deepestFloorReached: 0,
                  village: { ...fresh, roster: carryHeroes },
                });
              },
            });
            climaxUi.renderNormalHardEndlessEpilogue(currentHeroes);
            return;
          }

          expedition = outcome.expedition;
          currentHeroes = outcome.heroes;
          loadFloor(expedition.currentFloor);
        },
        onExtract: () => {
          modal.destroy();
          const fin = finalizeExpeditionToVillage(expedition, currentHeroes, save.village);
          const relieved = applyDelveMiasmaRelief(fin.village, floorsClearedThisRun);
          const nextSave: SaveFile = {
            ...save,
            deepestFloorReached: Math.max(save.deepestFloorReached, expedition.currentFloor),
            rngState: rng.getState(),
            village: relieved,
            activeExpedition: null,
          };
          saves.saveSlot(nextSave);
          const debrief = new DebriefUi(appRoot, () => {
            debrief.destroy();
            showVillageHub(nextSave);
          });
          debrief.renderDebrief({
            deepestFloorThisRun: expedition.currentFloor,
            extractedGold: fin.extractedGold,
            extractedItemCount: fin.extractedItemCount,
            survivingNames: currentHeroes.map((h) => h.name),
            fallenNames: [],
            fullWipe: fin.fullWipe,
          });
        },
      });
      modal.render(expedition, currentHeroes, save.mode, save.difficulty);
    }

    let turnEpoch = 0;
    let aiStepsThisTurn = 0;
    const MAX_AI_STEPS_PER_TURN = 6;

    function handleEndTurn(): void {
      if (!activeUnitId) return;
      turnEpoch += 1;
      aiStepsThisTurn = 0;
      input.clearPendingConfirm();
      pendingConfirmLabel = null;
      overlays.targetPreview = null;

      const livingPlayers = expedition.combat.units.filter(
        (u) => (u.faction === 'player' || u.faction === 'summon') && u.hp > 0 && !u.downed,
      );
      if (livingPlayers.length === 0) {
        expedition.fallenHeroIds = [...expedition.squadHeroIds];
        const fin = finalizeExpeditionToVillage(expedition, currentHeroes, save.village);
        const nextSave: SaveFile = {
          ...save,
          rngState: rng.getState(),
          village: fin.village,
          activeExpedition: null,
        };
        saves.saveSlot(nextSave);
        if (appRoot) {
          const debrief = new DebriefUi(appRoot, () => {
            debrief.destroy();
            showVillageHub(nextSave);
          });
          debrief.renderDebrief({
            deepestFloorThisRun: expedition.currentFloor,
            extractedGold: 0,
            extractedItemCount: 0,
            survivingNames: [],
            fallenNames: currentHeroes.map((h) => h.name),
            fullWipe: true,
          });
        }
        return;
      }

      if (isFloorClearedOfHostiles(expedition.combat.units, thirdPartyMeta)) {
        openFloorTransitionModal();
        return;
      }
      const res = advanceTurn(expedition.combat.units, activeUnitId);
      expedition.combat.units = res.units.map((u) =>
        u.id === res.nextActiveUnitId ? expireReactionOnTurnStart(u) : u,
      );
      activeUnitId = res.nextActiveUnitId;
      moveSelected = true;
      selectedActionId = null;
      hoveredApCost = null;
      overlays.previewPath = [];
      refreshUi();

      const epoch = turnEpoch;
      const next = getActiveUnit();
      if (next && (next.faction === 'enemy' || next.faction === 'unaligned')) {
        window.setTimeout(() => runEnemyStep(epoch), 280);
      }
    }

    function runEnemyStep(epoch: number): void {
      if (epoch !== turnEpoch) return;
      const enemy = getActiveUnit();
      if (!enemy || (enemy.faction !== 'enemy' && enemy.faction !== 'unaligned')) return;
      if (aiStepsThisTurn >= MAX_AI_STEPS_PER_TURN) {
        handleEndTurn();
        return;
      }
      aiStepsThisTurn += 1;

      try {
        const now = performance.now();

        // Amorphous Ooze feeds on any adjacent walkable corpse (heals first, overflow grows new squares)
        if (enemy.slimeSubspecies === 'ooze' && enemy.apRemaining >= 25) {
          const adjCorpse = (expedition.map.corpses ?? []).find((c) =>
            getUnitOccupiedTiles(enemy).some((t) => manhattanDistance(t, c.pos) <= 1),
          );
          if (adjCorpse) {
            const fed = feedOozeOnCorpse(
              expedition.map,
              enemy,
              adjCorpse.id,
              buildBlockedKeys(enemy.id),
            );
            if (fed.absorbedHp > 0) {
              expedition.combat.units = expedition.combat.units.map((u) =>
                u.id === enemy.id
                  ? {
                      ...fed.ooze,
                      apRemaining: Math.max(0, u.apRemaining - 25),
                      apSpentThisTurn: u.apSpentThisTurn + 25,
                    }
                  : u,
              );
              vfx.spawnFloatingText(
                adjCorpse.pos,
                fed.squaresGrown > 0 ? `GROW +${fed.absorbedHp}` : `ABSORB +${fed.absorbedHp}`,
                '#4ade80',
                now,
              );
              pushLog(
                `${enemy.name} fed on ${adjCorpse.sourceUnitName}'s corpse (+${fed.absorbedHp} HP${fed.squaresGrown > 0 ? `, grew +${fed.squaresGrown} sq` : ''}).`,
              );
              refreshUi();
              window.setTimeout(() => runEnemyStep(epoch), 260);
              return;
            }
          }
        }

        const decision = decideAiAction(expedition.map, enemy, expedition.combat.units);

        if (decision.type === 'move') {
          const dest = decision.path.at(-1);
          if (dest) {
            expedition.combat.units = expedition.combat.units.map((u) =>
              u.id === enemy.id
                ? {
                    ...u,
                    pos: dest,
                    apRemaining: u.apRemaining - decision.apCost,
                    apSpentThisTurn: u.apSpentThisTurn + decision.apCost,
                  }
                : u,
            );
            const react = evaluateReactions(
              expedition.map,
              expedition.combat.units,
              'enemy_moves',
              enemy.id,
              dest,
            );
            expedition.combat.units = react.units;
            if (react.events.length > 0) {
              audio.playSfx('overwatch');
              vfx.spawnFloatingText(dest, 'OVERWATCH!', '#d8b4fe', now);
              pushLog(`Overwatch triggered against ${enemy.name}!`);
            }
          }
          refreshUi();
          window.setTimeout(() => runEnemyStep(epoch), 260);
          return;
        }

        if (decision.type === 'attack') {
          const target = expedition.combat.units.find((u) => u.id === decision.targetId);
          const skill =
            enemy.role === 'ranged' || enemy.role === 'caster'
              ? DEFAULT_RANGED_SPEC
              : ENEMY_MELEE_SKILL;
          if (target) {
            const outcome = resolveAttack(expedition.map, enemy, target, skill, rng);
            expedition.combat.units = expedition.combat.units.map((u) => {
              if (u.id === enemy.id) return outcome.attacker;
              if (u.id === target.id) return outcome.defender;
              return u;
            });
            audio.playSfx(outcome.hit ? 'hit' : 'miss');
            const hitFmt = formatHitFloatingText(outcome);
            vfx.spawnFloatingText(target.pos, hitFmt.text, hitFmt.color, now);
            pushLog(
              outcome.hit
                ? `${enemy.name} hit ${target.name} for ${outcome.damage}.`
                : `${enemy.name} missed ${target.name}.`,
            );
          }
          refreshUi();
          window.setTimeout(() => runEnemyStep(epoch), 260);
          return;
        }
      } catch {
        // Guard against any edge-case AI action failure so the turn loop never freezes.
      }

      handleEndTurn();
    }

    function handleConfirmTile(tile: GridPos): void {
      const active = getActiveUnit();
      if (!active || active.faction !== 'player') return;
      const hero = getActiveHero(active);
      const now = performance.now();
      pendingConfirmLabel = null;
      overlays.targetPreview = null;

      // Direct map click on adjacent interactable object (chest/shrine)
      const clickedObj = expedition.map.objects.find(
        (o) =>
          !o.consumed &&
          o.revealed &&
          (o.kind === 'chest' || o.kind === 'dropped_loot' || o.kind === 'shrine') &&
          o.pos.x === tile.x &&
          o.pos.y === tile.y &&
          manhattanDistance(active.pos, o.pos) <= 1,
      );
      if (clickedObj && (moveSelected || selectedActionId === 'interact')) {
        executeContextualInteraction({
          id: `ctx_obj_${clickedObj.id}`,
          label: clickedObj.kind === 'shrine' ? 'Use Shrine' : 'Open Chest',
          apCost: INTERACT_AP_COST,
          kind: clickedObj.kind === 'shrine' ? 'shrine' : 'chest',
          targetObjectId: clickedObj.id,
        });
        return;
      }

      if (moveSelected) {
        const pathRes = findPath(expedition.map, active.pos, tile, {
          blockedKeys: buildBlockedKeys(active.id),
          maxApCost: active.apRemaining,
        });
        if (!pathRes || pathRes.path.length === 0) return;

        expedition.combat.units = expedition.combat.units.map((u) =>
          u.id === active.id
            ? {
                ...u,
                pos: { ...tile },
                apRemaining: u.apRemaining - pathRes.totalApCost,
                apSpentThisTurn: u.apSpentThisTurn + pathRes.totalApCost,
              }
            : u,
        );
        audio.playSfx('click');
        overlays.previewPath = [];
        hoveredApCost = null;
        refreshUi();
        return;
      }

      const spec = selectedActionId ? currentAttackSpecs.get(selectedActionId) : undefined;
      if (!spec) return;

      const clicked = findUnitAtTile(expedition.combat.units, tile);
      const target =
        clicked &&
        (clicked.faction === 'enemy' || clicked.faction === 'unaligned') &&
        clicked.hp > 0
          ? clicked
          : undefined;
      if (!target) return;

      try {
        const bonuses = computeHeroCombatBonuses(hero, Boolean(spec.isMagic));
        const outcome = resolveAttack(expedition.map, active, target, spec, rng, {
          bonusDamage: bonuses.bonusDamage,
          targetTile: tile,
        });
        expedition.combat.units = expedition.combat.units.map((u) => {
          if (u.id === active.id) return outcome.attacker;
          if (u.id === target.id) return outcome.defender;
          return u;
        });

        // Spawn walkable corpse marker when a living monster is slain (for Ooze feeding & Necromancy)
        if (outcome.defenderKilled) {
          spawnCorpseFromUnit(expedition.map, outcome.defender);
        }

        // Aggro 3rd-party monsters when attacked (flips ground ring amber -> red)
        if (target.faction === 'unaligned') {
          aggroedThirdPartyIds.add(target.id);
          thirdPartyMeta = thirdPartyMeta.map((m) =>
            m.unitId === target.id ? { ...m, hostile: true } : m,
          );
        }

        // Record weapon/scroll skill tree unlocks
        if (hero) {
          if (selectedActionId === 'use_consumable' && hero.equipment.consumable) {
            const cons = hero.equipment.consumable;
            if (typeof cons.charges === 'number') {
              cons.charges = Math.max(0, cons.charges - 1);
            }
            if (cons.magicScrollTreeId) {
              const updatedHero = recordMagicScrollUse(hero, save.village, cons.magicScrollTreeId);
              currentHeroes = currentHeroes.map((h) => (h.id === hero.id ? updatedHero : h));
            }
          } else if (!spec.isMagic && hero.equipment.weapon?.itemTreeId) {
            const updatedHero = recordBattleItemUse(hero, hero.equipment.weapon.itemTreeId);
            currentHeroes = currentHeroes.map((h) => (h.id === hero.id ? updatedHero : h));
          }
        }

        audio.playSfx(
          spec.isMagic ? 'spell' : outcome.hit ? (outcome.crit ? 'crit' : 'hit') : 'miss',
        );
        const hitFmt = formatHitFloatingText(outcome);
        vfx.spawnFloatingText(tile, hitFmt.text, hitFmt.color, now);
        pushLog(
          outcome.hit
            ? `${active.name} hit ${target.name} for ${hitFmt.text}.`
            : `${active.name} missed ${target.name}.`,
        );

        moveSelected = true;
        selectedActionId = null;
        hoveredApCost = null;
        refreshUi();
        if (isFloorClearedOfHostiles(expedition.combat.units, thirdPartyMeta)) {
          openFloorTransitionModal();
        }
      } catch (err) {
        audio.playSfx('miss');
        pushLog(err instanceof Error ? err.message : 'Cannot attack that target.');
        renderHudOnly();
      }
    }

    const input = new TacticalInputController(canvas, {
      getCamera: () => camera,
      setCamera: (next) => {
        camera = next;
      },
      getViewport: () => viewport,
      getTwoClickConfirm: () => uiSettings.getSettings().twoClickConfirm,
      onHoverTile: (tile) => {
        overlays.hoveredTile = tile;
        overlays.targetPreview = null;
        const active = getActiveUnit();
        if (tile && active && active.faction === 'player' && moveSelected) {
          const res = findPath(expedition.map, active.pos, tile, {
            blockedKeys: buildBlockedKeys(active.id),
            maxApCost: active.apRemaining,
          });
          overlays.previewPath = res ? [active.pos, ...res.path] : [];
          hoveredApCost = res ? res.totalApCost : null;
        } else if (tile && active && active.faction === 'player' && selectedActionId) {
          overlays.previewPath = [];
          const spec = currentAttackSpecs.get(selectedActionId);
          const hovered = findUnitAtTile(expedition.combat.units, tile);
          const target =
            hovered &&
            (hovered.faction === 'enemy' || hovered.faction === 'unaligned') &&
            hovered.hp > 0
              ? hovered
              : undefined;
          if (spec && target) {
            const nearest = getNearestOccupiedTile(active.pos, target);
            if (
              nearest.distance <= spec.range &&
              (nearest.distance <= 1 || hasLineOfSight(expedition.map, active.pos, nearest.pos))
            ) {
              const bonuses = computeHeroCombatBonuses(
                getActiveHero(active),
                Boolean(spec.isMagic),
              );
              const prev = computeAttackPreview(expedition.map, active, target, spec, {
                bonusDamage: bonuses.bonusDamage,
              });
              overlays.targetPreview = { pos: tile, ...prev };
              hoveredApCost = spec.apCost;
            } else {
              hoveredApCost = null;
            }
          } else {
            hoveredApCost = spec ? spec.apCost : null;
          }
        } else {
          overlays.previewPath = [];
          hoveredApCost = null;
        }
        hud.updateApPreview(hoveredApCost);
        renderTimeline();
      },
      onPendingConfirmChange: (tile) => {
        overlays.pendingConfirmTile = tile;
        if (!tile) {
          pendingConfirmLabel = null;
        } else if (moveSelected) {
          pendingConfirmLabel = `Move (${tile.x},${tile.y})`;
        } else {
          const btn = lastButtons.find((b) => b.id === selectedActionId);
          pendingConfirmLabel = btn ? btn.label : 'Action';
        }
        renderHudOnly();
      },
      onConfirmTile: handleConfirmTile,
      onHotkey: (key) => {
        const active = getActiveUnit();
        if (key === 'r' || key === 'R') {
          camera = fitCameraToMap(
            expedition.map.width,
            expedition.map.height,
            viewport.width,
            viewport.height,
          );
          return;
        }
        if (key === 'z' || key === 'Z') {
          camera = { ...camera, zoom: nextZoomPreset(camera.zoom) };
          return;
        }
        if (!active || active.faction !== 'player') return;
        if (key === '1') {
          moveSelected = true;
          selectedActionId = null;
        } else if (key >= '2' && key <= '9') {
          const match = lastButtons.find((b) => b.hotkey === key && !b.disabled);
          if (match) {
            moveSelected = false;
            activeTab = match.tab;
            selectedActionId = match.id;
          }
        } else if (key === ' ' || key === 'Enter') {
          handleEndTurn();
          return;
        }
        refreshUi();
      },
    });

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(window.innerWidth, appRoot.clientWidth, 320);
      const h = Math.max(window.innerHeight, appRoot.clientHeight, 320);
      viewport = { width: w, height: h };
      canvas.width = Math.round(viewport.width * dpr);
      canvas.height = Math.round(viewport.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (expedition) {
        camera = fitCameraToMap(
          expedition.map.width,
          expedition.map.height,
          viewport.width,
          viewport.height,
        );
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
    resizeObserver?.observe(appRoot);
    window.addEventListener('resize', resize);
    resize();
    loadFloor(startFloor);
    tips.showOnce(appRoot, 'waystone_delve');

    const frame = (nowMs: number): void => {
      renderIsoScene({
        ctx,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
        map: expedition.map,
        units: expedition.combat.units,
        activeUnitId,
        camera,
        assets,
        overlays,
        vfx,
        aggroedThirdPartyIds,
        nowMs,
      });
      rafId = window.requestAnimationFrame(frame);
    };
    rafId = window.requestAnimationFrame(frame);

    activeScreenCleanup = () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resize);
      input.destroy();
      hud.destroy();
      timelineBar.destroy();
    };
  }

  function launchOakhavenIntroBattle(
    slotIndex: 0 | 1 | 2,
    config: LockedPlaythroughConfig,
    choices: readonly IntroMusterChoice[],
  ): void {
    clearScreen();
    audio.setMusicTheme('raid');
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
    const choiceById = new Map(choices.map((c) => [c.villagerId, c]));
    const introHeroesByVillagerId = new Map(
      INTRO_VILLAGERS.filter((v) => activeIds.has(v.id)).map((v) => [
        v.id,
        createHeroFromVillager(v, choiceById.get(v.id)),
      ]),
    );

    let units: CombatUnit[] = [];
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

    const roles: Array<'snatcher' | 'ranged' | 'brute'> = ['snatcher', 'ranged', 'brute'];
    for (let i = 0; i < preset.introGoblinCount; i++) {
      const spawn = INTRO_GOBLIN_SPAWNS[i % INTRO_GOBLIN_SPAWNS.length] ?? { x: 15, y: 5 };
      const role = roles[i % roles.length] ?? 'snatcher';
      const maxHp = Math.round((role === 'brute' ? 18 : 13) * preset.enemyHpMultiplier);
      units.push({
        id: `goblin-${i + 1}`,
        name: role === 'snatcher' ? 'Goblin' : role === 'ranged' ? 'Goblin Slinger' : 'Hobgoblin',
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
    let moveSelected = true;
    let activeTab: DockTabId = 'weapon';
    let selectedActionId: string | null = null;
    let currentAttackSpecs = new Map<string, SkillAttackSpec>();
    let currentContextual: ContextualInteraction | null = null;
    let hoveredApCost: number | null = null;
    let pendingConfirmLabel: string | null = null;
    let statusMessage = 'Defend Oakhaven! Move next to cowering NPCs to Rescue (10 AP).';
    const combatLog: string[] = [statusMessage];
    const overlays: TacticalOverlayState = createEmptyOverlayState();
    const rescuedNpcIds = new Set<string>();
    let rafId = 0;

    const pushLog = (msg: string): void => {
      statusMessage = msg;
      combatLog.push(msg);
      if (combatLog.length > 40) combatLog.shift();
    };

    let viewport = { width: window.innerWidth, height: window.innerHeight };
    let camera: IsoCamera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);

    const timelineBar = new TimelineBar(appRoot, {
      onSelectUnit: (unitId) => {
        const target = units.find((u) => u.id === unitId);
        if (!target) return;
        camera = panCameraToTile(target.pos.x, target.pos.y, camera.zoom);
        audio.playSfx('click');
      },
    });

    function openSettingsModal(): void {
      if (!appRoot) return;
      const modal = new SettingsUi(
        appRoot,
        audio,
        saves,
        {
          onImportSuccess: () => modal.destroy(),
          onClose: () => modal.destroy(),
        },
        uiSettings,
      );
      modal.render(null);
    }

    function executeSendSafe(npcId: string): void {
      const active = getActiveUnit();
      if (!active || active.faction !== 'player') return;
      const npc = units.find((u) => u.id === npcId && u.faction === 'npc');
      if (!npc) return;
      try {
        const sent = triggerNpcSendSafe(active, npc);
        units = units.map((u) => {
          if (u.id === active.id) return sent.hero;
          if (u.id === npc.id) return sent.npc;
          return u;
        });
        audio.playSfx('spell');
        vfx.spawnFloatingText(npc.pos, 'RUN TO WALL!', '#6fe3a8', performance.now());
        pushLog(`${active.name} urged ${npc.name} to run for the village wall!`);
        moveSelected = true;
        selectedActionId = null;
        refreshUi();
      } catch {
        audio.playSfx('miss');
      }
    }

    const hud = new CombatHud(appRoot, {
      onSelectMove: () => {
        moveSelected = true;
        selectedActionId = null;
        input.clearPendingConfirm();
        refreshUi();
      },
      onSelectTab: (tab) => {
        activeTab = tab;
        moveSelected = false;
        const firstEnabled = lastButtons.find((b) => b.tab === tab && !b.disabled);
        selectedActionId = tab === 'weapon' || tab === 'magic' ? (firstEnabled?.id ?? null) : null;
        input.clearPendingConfirm();
        refreshUi();
      },
      onSelectAction: (id) => {
        const active = getActiveUnit();
        if (!active || active.faction !== 'player') return;
        const hero = active.sourceHeroId
          ? (introHeroesByVillagerId.get(active.sourceHeroId) ?? null)
          : null;

        if (currentContextual && id === currentContextual.id && currentContextual.targetUnitId) {
          executeSendSafe(currentContextual.targetUnitId);
          return;
        }

        if (id === 'use_consumable' && hero?.equipment.consumable) {
          const cons = hero.equipment.consumable;
          const cost = 20;
          if (active.apRemaining < cost) return;
          const heal = Math.max(8, Math.round(active.maxHp * 0.4));
          units = units.map((u) =>
            u.id === active.id
              ? {
                  ...u,
                  hp: Math.min(u.maxHp, u.hp + heal),
                  apRemaining: u.apRemaining - cost,
                  apSpentThisTurn: u.apSpentThisTurn + cost,
                }
              : u,
          );
          if (typeof cons.charges === 'number') {
            cons.charges = Math.max(0, cons.charges - 1);
          }
          audio.playSfx('spell');
          vfx.spawnFloatingText(active.pos, `+${heal} HP`, '#6fe3a8', performance.now());
          pushLog(`${active.name} used ${cons.name} (+${heal} HP).`);
          moveSelected = true;
          selectedActionId = null;
          refreshUi();
          return;
        }

        if (id === 'overwatch') {
          if (active.apRemaining >= OVERWATCH_AP_COST) {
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
                    OVERWATCH_AP_COST,
                  )
                : u,
            );
            audio.playSfx('overwatch');
            pushLog(`${active.name} armed Overwatch (Range 5).`);
            moveSelected = true;
            selectedActionId = null;
            refreshUi();
          }
          return;
        }

        moveSelected = false;
        selectedActionId = id;
        input.clearPendingConfirm();
        refreshUi();
      },
      onHoverAction: (apCost) => {
        hoveredApCost = apCost;
        hud.updateApPreview(hoveredApCost);
        renderTimeline();
      },
      onConfirmPending: () => input.confirmPending(),
      onCancelPending: () => {
        input.clearPendingConfirm();
        pendingConfirmLabel = null;
        overlays.targetPreview = null;
        refreshUi();
      },
      onEndTurn: () => handleEndTurn(),
      onRecenterCamera: () => {
        camera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);
      },
      onCycleZoom: () => {
        camera = { ...camera, zoom: nextZoomPreset(camera.zoom) };
      },
      onOpenSettings: () => openSettingsModal(),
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

    function renderTimeline(): void {
      const entries = activeUnitId
        ? previewTimelineAfterAction(units, activeUnitId, hoveredApCost ?? 0)
        : [];
      timelineBar.render(entries, units, activeUnitId);
    }

    let turnEpoch = 0;
    let aiStepsThisTurn = 0;
    const MAX_AI_STEPS_PER_TURN = 6;
    let battleEnded = false;

    function finishIntroToVillage(): void {
      if (battleEnded) return;
      battleEnded = true;
      turnEpoch += 1;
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

      const { village } = buildInitialVillageFromIntro(choices, {
        survivingHeroIds,
        rescuedNpcIds: rescued,
        lostVillagerIds,
      });

      const newSave: SaveFile = {
        schemaVersion: SAVE_SCHEMA_VERSION,
        slotIndex,
        mode: config.mode,
        difficulty: config.difficulty,
        locked: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        deepestFloorReached: 0,
        introCompleted: true,
        storyCompleted: false,
        rngState: rng.getState(),
        village,
        activeExpedition: null,
      };
      saves.saveSlot(newSave);
      audio.playSfx('victory');
      showVillageHub(newSave);
    }

    function checkBattleEnd(): boolean {
      if (battleEnded) return true;
      const livingEnemies = units.filter((u) => u.faction === 'enemy' && u.hp > 0);
      if (livingEnemies.length === 0) {
        finishIntroToVillage();
        return true;
      }
      const livingPlayers = units.filter((u) => u.faction === 'player' && u.hp > 0 && !u.downed);
      if (livingPlayers.length === 0) {
        battleEnded = true;
        turnEpoch += 1;
        pushLog('All defenders fell! Returning to Oakhaven Muster to retry...');
        refreshUi();
        window.setTimeout(() => showMusterScreen(slotIndex, config), 1400);
        return true;
      }
      return false;
    }

    let lastButtons: HudActionButton[] = [];
    let lastCtxButton: HudActionButton | null = null;

    function renderHudOnly(): void {
      const active = getActiveUnit();
      const isPlayerTurn = Boolean(active && active.faction === 'player');
      const livingEnemies = units.filter((u) => u.faction === 'enemy' && u.hp > 0).length;

      hud.render({
        mode: config.mode,
        difficulty: config.difficulty,
        floorLabel: `Oakhaven · ${livingEnemies} Goblins`,
        activeUnit: active,
        moveSelected,
        moveDisabled: !isPlayerTurn || (active?.apRemaining ?? 0) < 10,
        activeTab,
        actions: lastButtons,
        contextualAction: lastCtxButton,
        previewApCost: hoveredApCost,
        pendingConfirmLabel,
        statusMessage,
        combatLog,
      });
    }

    function refreshUi(): void {
      updateFog();
      const active = getActiveUnit();
      const isPlayerTurn = Boolean(active && active.faction === 'player');

      overlays.apSpentThisTurn = active?.apSpentThisTurn ?? 0;
      overlays.attackRangeTiles = [];
      overlays.attackTargetTiles = [];

      if (active) {
        const hero = active.sourceHeroId
          ? (introHeroesByVillagerId.get(active.sourceHeroId) ?? null)
          : null;
        const built = buildHeroCombatActions(
          active,
          hero,
          null,
          moveSelected ? null : selectedActionId,
          true,
        );
        lastButtons = built.buttons;
        currentAttackSpecs = built.attackSpecs;
      } else {
        lastButtons = [];
        currentAttackSpecs = new Map();
      }

      currentContextual = findContextualInteraction(map, active, units, true);
      lastCtxButton = currentContextual
        ? {
            id: currentContextual.id,
            label: currentContextual.label,
            apCost: currentContextual.apCost,
            tab: 'utility',
            contextual: true,
            disabled: !isPlayerTurn || (active?.apRemaining ?? 0) < SEND_SAFE_AP_COST,
          }
        : null;

      if (isPlayerTurn && active && moveSelected) {
        overlays.reachable = getReachableTiles(
          map,
          active.pos,
          active.apRemaining,
          buildBlockedKeys(active.id),
        );
      } else if (isPlayerTurn && active && selectedActionId) {
        overlays.reachable = new Map();
        const spec = currentAttackSpecs.get(selectedActionId);
        const range = spec ? spec.range : selectedActionId === 'send_safe' ? 1 : 0;
        if (range > 0) {
          const ov = computeAttackRangeOverlay(map, active, units, range, false);
          overlays.attackRangeTiles = ov.rangeTiles;
          overlays.attackTargetTiles = spec ? ov.targetTiles : [];
        }
      } else {
        overlays.reachable = new Map();
      }

      renderHudOnly();
      renderTimeline();
    }

    function handleEndTurn(): void {
      if (battleEnded || !activeUnitId) return;
      if (checkBattleEnd()) return;
      turnEpoch += 1;
      aiStepsThisTurn = 0;
      input.clearPendingConfirm();
      pendingConfirmLabel = null;
      overlays.targetPreview = null;

      const res = advanceTurn(units, activeUnitId);
      units = res.units.map((u) =>
        u.id === res.nextActiveUnitId ? expireReactionOnTurnStart(u) : u,
      );
      activeUnitId = res.nextActiveUnitId;
      moveSelected = true;
      selectedActionId = null;
      hoveredApCost = null;
      overlays.previewPath = [];
      refreshUi();

      const epoch = turnEpoch;
      const next = getActiveUnit();
      if (next?.faction === 'npc') {
        window.setTimeout(() => runNpcTurn(epoch), 220);
      } else if (next?.faction === 'enemy') {
        window.setTimeout(() => runEnemyStep(epoch), 300);
      }
    }

    function selectNextUnitAfterRemoval(): void {
      if (checkBattleEnd()) return;
      turnEpoch += 1;
      aiStepsThisTurn = 0;
      const ordered = getOrderedActiveUnits(units);
      const next = ordered[0] ?? null;
      activeUnitId = next ? next.id : null;
      moveSelected = true;
      selectedActionId = null;
      hoveredApCost = null;
      overlays.previewPath = [];
      overlays.targetPreview = null;
      refreshUi();

      const epoch = turnEpoch;
      if (next?.faction === 'npc') {
        window.setTimeout(() => runNpcTurn(epoch), 220);
      } else if (next?.faction === 'enemy') {
        window.setTimeout(() => runEnemyStep(epoch), 300);
      }
    }

    function runNpcTurn(epoch: number): void {
      if (battleEnded || epoch !== turnEpoch) return;
      const npc = getActiveUnit();
      if (!npc || npc.faction !== 'npc') return;
      if (npc.fleeingToSafety) {
        const res = stepFleeingNpc(map, npc, buildBlockedKeys(npc.id), 4);
        if (res.reachedSafety) {
          rescuedNpcIds.add(npc.sourceHeroId ?? npc.id);
          units = units.filter((u) => u.id !== npc.id);
          pushLog(`${npc.name} reached the village wall safely!`);
          selectNextUnitAfterRemoval();
          return;
        }
        units = units.map((u) => (u.id === npc.id ? res.npc : u));
      }
      handleEndTurn();
    }

    function runEnemyStep(epoch: number): void {
      if (battleEnded || epoch !== turnEpoch) return;
      const enemy = getActiveUnit();
      if (!enemy || enemy.faction !== 'enemy') return;
      if (aiStepsThisTurn >= MAX_AI_STEPS_PER_TURN) {
        handleEndTurn();
        return;
      }
      aiStepsThisTurn += 1;

      try {
        const decision = decideAiAction(map, enemy, units);
        const now = performance.now();

        if (decision.type === 'escape') {
          const victimId = enemy.carryingUnitId;
          units = units.filter((u) => u.id !== enemy.id && u.id !== victimId);
          pushLog(`${enemy.name} escaped with an abducted villager!`);
          selectNextUnitAfterRemoval();
          return;
        }

        if (decision.type === 'pickup') {
          const victim = units.find((u) => u.id === decision.targetId);
          if (victim) {
            const picked = pickupDownedUnit(enemy, victim, decision.apCost);
            units = units.map((u) => {
              if (u.id === enemy.id) return picked.carrier;
              if (u.id === victim.id) return picked.target;
              return u;
            });
            vfx.spawnFloatingText(enemy.pos, 'ABDUCTED!', '#f59e0b', now);
            pushLog(`${enemy.name} picked up ${victim.name} and is fleeing!`);
          }
          refreshUi();
          window.setTimeout(() => runEnemyStep(epoch), 280);
          return;
        }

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
            units = syncCarriedUnitPosition(units, enemy.id);
            const react = evaluateReactions(map, units, 'enemy_moves', enemy.id, dest);
            units = react.units;
            if (react.events.length > 0) {
              audio.playSfx('overwatch');
              vfx.spawnFloatingText(dest, 'OVERWATCH!', '#d8b4fe', now);
              pushLog(`Overwatch triggered against ${enemy.name}!`);
            }
          }
          refreshUi();
          window.setTimeout(() => runEnemyStep(epoch), 280);
          return;
        }

        if (decision.type === 'attack') {
          const target = units.find((u) => u.id === decision.targetId);
          const skill =
            enemy.role === 'ranged' || enemy.role === 'caster'
              ? DEFAULT_RANGED_SPEC
              : ENEMY_MELEE_SKILL;
          if (target) {
            const outcome = resolveAttack(map, enemy, target, skill, rng, {
              nonLethalDowned: target.faction === 'player' || target.faction === 'npc',
            });
            units = units.map((u) => {
              if (u.id === enemy.id) return outcome.attacker;
              if (u.id === target.id) return outcome.defender;
              return u;
            });
            audio.playSfx(outcome.hit ? 'hit' : 'miss');
            if (enemy.role === 'ranged' || enemy.role === 'caster') {
              vfx.spawnProjectile(enemy.pos, target.pos, '#f87171', now);
            }
            const hitFmt = formatHitFloatingText(outcome);
            vfx.spawnFloatingText(target.pos, hitFmt.text, hitFmt.color, now);
            pushLog(
              outcome.hit
                ? `${enemy.name} hit ${target.name} for ${outcome.damage}.`
                : `${enemy.name} missed ${target.name}.`,
            );
          }
          if (checkBattleEnd()) return;
          refreshUi();
          window.setTimeout(() => runEnemyStep(epoch), 280);
          return;
        }
      } catch {
        // Guard against any edge-case AI error so the turn loop never freezes.
      }

      handleEndTurn();
    }

    function handleConfirmTile(tile: GridPos): void {
      const active = getActiveUnit();
      if (!active || active.faction !== 'player') return;
      const now = performance.now();
      pendingConfirmLabel = null;
      overlays.targetPreview = null;

      // Direct map click on adjacent cowering NPC villager triggers Send Safe
      const clickedNpc = units.find(
        (u) =>
          u.faction === 'npc' &&
          u.hp > 0 &&
          !u.downed &&
          !u.fleeingToSafety &&
          u.pos.x === tile.x &&
          u.pos.y === tile.y &&
          manhattanDistance(active.pos, u.pos) <= 1,
      );
      if (clickedNpc && (moveSelected || selectedActionId === 'send_safe')) {
        executeSendSafe(clickedNpc.id);
        return;
      }

      if (moveSelected) {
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
        audio.playSfx('click');
        overlays.previewPath = [];
        hoveredApCost = null;
        refreshUi();
        return;
      }

      if (selectedActionId === 'send_safe') {
        const npc = units.find(
          (u) => u.faction === 'npc' && u.pos.x === tile.x && u.pos.y === tile.y,
        );
        if (npc) executeSendSafe(npc.id);
        return;
      }

      const spec = selectedActionId
        ? (currentAttackSpecs.get(selectedActionId) ?? DEFAULT_MELEE_SPEC)
        : DEFAULT_MELEE_SPEC;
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
        audio.playSfx(outcome.hit ? (outcome.crit ? 'crit' : 'hit') : 'miss');
        const hitFmt = formatHitFloatingText(outcome);
        vfx.spawnFloatingText(target.pos, hitFmt.text, hitFmt.color, now);
        pushLog(
          outcome.hit
            ? `${active.name} hit ${target.name} for ${hitFmt.text}.`
            : `${active.name} missed ${target.name}.`,
        );
        moveSelected = true;
        selectedActionId = null;
        hoveredApCost = null;
        if (!checkBattleEnd()) {
          refreshUi();
        }
      } catch (err) {
        audio.playSfx('miss');
        pushLog(err instanceof Error ? err.message : 'Cannot attack that target.');
        renderHudOnly();
      }
    }

    const input = new TacticalInputController(canvas, {
      getCamera: () => camera,
      setCamera: (next) => {
        camera = next;
      },
      getViewport: () => viewport,
      getTwoClickConfirm: () => uiSettings.getSettings().twoClickConfirm,
      onHoverTile: (tile) => {
        overlays.hoveredTile = tile;
        overlays.targetPreview = null;
        const active = getActiveUnit();
        if (tile && active && active.faction === 'player' && moveSelected) {
          const res = findPath(map, active.pos, tile, {
            blockedKeys: buildBlockedKeys(active.id),
            maxApCost: active.apRemaining,
          });
          overlays.previewPath = res ? [active.pos, ...res.path] : [];
          hoveredApCost = res ? res.totalApCost : null;
        } else if (tile && active && active.faction === 'player' && selectedActionId) {
          overlays.previewPath = [];
          const spec = currentAttackSpecs.get(selectedActionId);
          const target = units.find(
            (u) => u.faction === 'enemy' && u.hp > 0 && u.pos.x === tile.x && u.pos.y === tile.y,
          );
          if (spec && target) {
            const dist = manhattanDistance(active.pos, target.pos);
            if (dist <= spec.range && (dist <= 1 || hasLineOfSight(map, active.pos, target.pos))) {
              const prev = computeAttackPreview(map, active, target, spec);
              overlays.targetPreview = { pos: target.pos, ...prev };
              hoveredApCost = spec.apCost;
            } else {
              hoveredApCost = null;
            }
          } else {
            hoveredApCost = spec ? spec.apCost : null;
          }
        } else {
          overlays.previewPath = [];
          hoveredApCost = null;
        }
        hud.updateApPreview(hoveredApCost);
        renderTimeline();
      },
      onPendingConfirmChange: (tile) => {
        overlays.pendingConfirmTile = tile;
        if (!tile) {
          pendingConfirmLabel = null;
        } else if (moveSelected) {
          pendingConfirmLabel = `Move (${tile.x},${tile.y})`;
        } else {
          const btn = lastButtons.find((b) => b.id === selectedActionId);
          pendingConfirmLabel = btn ? btn.label : 'Action';
        }
        renderHudOnly();
      },
      onConfirmTile: handleConfirmTile,
      onHotkey: (key) => {
        const active = getActiveUnit();
        if (key === 'r' || key === 'R') {
          camera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);
          return;
        }
        if (key === 'z' || key === 'Z') {
          camera = { ...camera, zoom: nextZoomPreset(camera.zoom) };
          return;
        }
        if (!active || active.faction !== 'player') return;
        if (key === '1') {
          moveSelected = true;
          selectedActionId = null;
        } else if (key >= '2' && key <= '9') {
          const match = lastButtons.find((b) => b.hotkey === key && !b.disabled);
          if (match) {
            moveSelected = false;
            activeTab = match.tab;
            selectedActionId = match.id;
          }
        } else if (key === ' ' || key === 'Enter') {
          handleEndTurn();
          return;
        }
        refreshUi();
      },
    });

    const resize = (): void => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(window.innerWidth, appRoot.clientWidth, 320);
      const h = Math.max(window.innerHeight, appRoot.clientHeight, 320);
      viewport = { width: w, height: h };
      canvas.width = Math.round(viewport.width * dpr);
      canvas.height = Math.round(viewport.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      camera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
    resizeObserver?.observe(appRoot);
    window.addEventListener('resize', resize);
    resize();
    refreshUi();
    tips.showOnce(appRoot, 'oakhaven_rescue');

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
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resize);
      input.destroy();
      hud.destroy();
      timelineBar.destroy();
    };
  }

  showTitleScreen();
}

bootstrap();
