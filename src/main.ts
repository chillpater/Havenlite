import './styles.css';
import { AudioManager } from './audio/audioManager';
import { decideAiAction } from './core/ai';
import { resolveAttack, type SkillAttackSpec } from './core/combat';
import {
  createLockedPlaythroughConfig,
  DIFFICULTY_PRESETS,
  type LockedPlaythroughConfig,
} from './core/difficulty';
import { isFloorClearedOfHostiles, spawnFloorEncounter } from './core/encounters';
import { advanceToNextFloor, finalizeExpeditionToVillage } from './core/expedition';
import { computeVisionRadius, recomputeFogOfWar } from './core/fog';
import { findPath, getReachableTiles, manhattanDistance, posKey } from './core/grid';
import { buildInitialVillageFromIntro, type IntroMusterChoice } from './core/introFlow';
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
import { investSkillPoint } from './core/progression';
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
import { fitCameraToMap, renderIsoScene, type IsoCamera } from './render/isoRenderer';
import { createEmptyOverlayState, type TacticalOverlayState } from './render/overlays';
import { VfxManager } from './render/vfx';
import { SaveManager } from './storage/saveManager';
import { BossUi } from './ui/bossUi';
import { BuildingPanelsUi } from './ui/buildingPanels';
import { CombatHud, type HudActionButton } from './ui/combatHud';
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

type ActionMode = 'move' | 'strike' | 'bow' | 'send_safe';

const STRIKE_SKILL: SkillAttackSpec = {
  id: 'spear_thrust',
  apCost: 25,
  cooldown: 0,
  range: 2,
  baseDamage: 9,
  baseAccuracy: 88,
  critChance: 15,
  forcesDrop: true,
};

const BOW_SKILL: SkillAttackSpec = {
  id: 'shortbow_shot',
  apCost: 30,
  cooldown: 0,
  range: 5,
  baseDamage: 8,
  baseAccuracy: 85,
  critChance: 20,
};

const ENEMY_MELEE_SKILL: SkillAttackSpec = {
  id: 'enemy_melee',
  apCost: 25,
  cooldown: 0,
  range: 1,
  baseDamage: 6,
  baseAccuracy: 82,
  critChance: 10,
};

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const assets = new AssetStore();
  void assets.preloadAll();
  const saves = new SaveManager();
  const audio = new AudioManager();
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
      const modal = new SettingsUi(appRoot, audio, saves, {
        onImportSuccess: (slot) => {
          modal.destroy();
          const imported = saves.loadSlot(slot);
          if (imported) showVillageHub(imported);
        },
        onClose: () => modal.destroy(),
      });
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
    const timelineBar = new TimelineBar(appRoot);
    const bossUi = new BossUi(appRoot);

    let activeUnitId: string | null = null;
    let actionMode: ActionMode = 'move';
    let hoveredApCost: number | null = null;
    let statusMessage = '';
    let thirdPartyMeta: ReturnType<typeof spawnFloorEncounter>['thirdPartyMeta'] = [];
    let bossMeta: ReturnType<typeof spawnFloorEncounter>['bossMeta'] = null;
    let viewport = { width: window.innerWidth, height: window.innerHeight };
    let camera: IsoCamera = { x: 0, y: 0, zoom: 1 };
    let rafId = 0;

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
      statusMessage = `Floor ${floorNum} · Clear hostiles or reach Stairs/Entrance.`;
      camera = fitCameraToMap(
        floorGen.map.width,
        floorGen.map.height,
        viewport.width,
        viewport.height,
      );
      refreshUi();
    }

    const hud = new CombatHud(appRoot, {
      onSelectAction: (id) => {
        if (id === 'overwatch') {
          const active = getActiveUnit();
          if (active && active.faction === 'player' && active.apRemaining >= 30) {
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
                    30,
                  )
                : u,
            );
            audio.playSfx('overwatch');
            statusMessage = `${active.name} armed Overwatch`;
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
        camera = fitCameraToMap(
          expedition.map.width,
          expedition.map.height,
          viewport.width,
          viewport.height,
        );
      },
    });

    function getActiveUnit(): CombatUnit | null {
      return expedition.combat.units.find((u) => u.id === activeUnitId) ?? null;
    }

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
        if (u.hp > 0 && !u.downed) set.add(posKey(u.pos));
      }
      return set;
    }

    function renderTimeline(): void {
      const entries = activeUnitId
        ? previewTimelineAfterAction(expedition.combat.units, activeUnitId, hoveredApCost ?? 0)
        : [];
      timelineBar.render(entries, expedition.combat.units, activeUnitId);
    }

    function refreshUi(): void {
      updateFog();
      const active = getActiveUnit();
      const isPlayer = active?.faction === 'player';

      overlays.apSpentThisTurn = active?.apSpentThisTurn ?? 0;
      overlays.attackRangeTiles = [];
      if (isPlayer && active && actionMode === 'move') {
        overlays.reachable = getReachableTiles(
          expedition.map,
          active.pos,
          active.apRemaining,
          buildBlockedKeys(active.id),
        );
      } else {
        overlays.reachable = new Map();
      }

      const actions: HudActionButton[] = [
        {
          id: 'move',
          label: 'Move',
          apCost: 10,
          hotkey: '1',
          active: actionMode === 'move',
          disabled: !isPlayer,
        },
        {
          id: 'strike',
          label: 'Strike',
          apCost: STRIKE_SKILL.apCost,
          hotkey: '2',
          active: actionMode === 'strike',
          disabled: !isPlayer || (active?.apRemaining ?? 0) < STRIKE_SKILL.apCost,
        },
        {
          id: 'bow',
          label: 'Ranged',
          apCost: BOW_SKILL.apCost,
          hotkey: '3',
          active: actionMode === 'bow',
          disabled: !isPlayer || (active?.apRemaining ?? 0) < BOW_SKILL.apCost,
        },
        {
          id: 'overwatch',
          label: 'Overwatch',
          apCost: 30,
          hotkey: '4',
          disabled: !isPlayer || (active?.apRemaining ?? 0) < 30 || Boolean(active?.reaction),
        },
      ];

      hud.render({
        mode: save.mode,
        difficulty: save.difficulty,
        floorLabel: `Floor ${expedition.currentFloor} · Rations ${expedition.foodRations}`,
        activeUnit: active,
        actions,
        statusMessage,
      });

      const bossUnit = bossMeta
        ? (expedition.combat.units.find((u) => u.id === bossMeta?.bossUnitId) ?? null)
        : null;
      bossUi.render(bossUnit, bossMeta);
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
      actionMode = 'move';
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
        const decision = decideAiAction(expedition.map, enemy, expedition.combat.units);
        const now = performance.now();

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
            }
          }
          refreshUi();
          window.setTimeout(() => runEnemyStep(epoch), 260);
          return;
        }

        if (decision.type === 'attack') {
          const target = expedition.combat.units.find((u) => u.id === decision.targetId);
          const skill =
            enemy.role === 'ranged' || enemy.role === 'caster' ? BOW_SKILL : ENEMY_MELEE_SKILL;
          if (target) {
            const outcome = resolveAttack(expedition.map, enemy, target, skill, rng);
            expedition.combat.units = expedition.combat.units.map((u) => {
              if (u.id === enemy.id) return outcome.attacker;
              if (u.id === target.id) return outcome.defender;
              return u;
            });
            audio.playSfx(outcome.hit ? 'hit' : 'miss');
            vfx.spawnFloatingText(
              target.pos,
              outcome.hit ? `-${outcome.damage}` : 'MISS',
              outcome.hit ? '#ef4444' : '#94a3b8',
              now,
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
      const now = performance.now();

      if (actionMode === 'move') {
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
        refreshUi();
        return;
      }

      const spec = actionMode === 'bow' ? BOW_SKILL : STRIKE_SKILL;
      const target = expedition.combat.units.find(
        (u) =>
          (u.faction === 'enemy' || u.faction === 'unaligned') &&
          u.hp > 0 &&
          u.pos.x === tile.x &&
          u.pos.y === tile.y,
      );
      if (!target) return;

      try {
        const outcome = resolveAttack(expedition.map, active, target, spec, rng);
        expedition.combat.units = expedition.combat.units.map((u) => {
          if (u.id === active.id) return outcome.attacker;
          if (u.id === target.id) return outcome.defender;
          return u;
        });
        audio.playSfx(outcome.hit ? (outcome.crit ? 'crit' : 'hit') : 'miss');
        vfx.spawnFloatingText(
          target.pos,
          outcome.hit ? `-${outcome.damage}` : 'MISS',
          outcome.hit ? '#ef4444' : '#94a3b8',
          now,
        );
        actionMode = 'move';
        refreshUi();
        if (isFloorClearedOfHostiles(expedition.combat.units, thirdPartyMeta)) {
          openFloorTransitionModal();
        }
      } catch {
        audio.playSfx('miss');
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
          const res = findPath(expedition.map, active.pos, tile, {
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
        const active = getActiveUnit();
        if (!active || active.faction !== 'player') return;
        if (key === '1') actionMode = 'move';
        else if (key === '2') actionMode = 'strike';
        else if (key === '3') actionMode = 'bow';
        else if (key === ' ' || key === 'Enter') {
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
      bossUi.destroy();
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
            audio.playSfx('overwatch');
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
        statusMessage = 'All defenders fell! Returning to Oakhaven Muster to retry...';
        refreshUi();
        window.setTimeout(() => showMusterScreen(slotIndex, config), 1400);
        return true;
      }
      return false;
    }

    function refreshUi(): void {
      updateFog();
      const active = getActiveUnit();
      const isPlayerTurn = active?.faction === 'player';

      overlays.apSpentThisTurn = active?.apSpentThisTurn ?? 0;
      overlays.attackRangeTiles = [];
      if (isPlayerTurn && active && actionMode === 'move') {
        overlays.reachable = getReachableTiles(
          map,
          active.pos,
          active.apRemaining,
          buildBlockedKeys(active.id),
        );
      } else if (isPlayerTurn && active) {
        overlays.reachable = new Map();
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
      if (battleEnded || !activeUnitId) return;
      if (checkBattleEnd()) return;
      turnEpoch += 1;
      aiStepsThisTurn = 0;

      const res = advanceTurn(units, activeUnitId);
      units = res.units.map((u) =>
        u.id === res.nextActiveUnitId ? expireReactionOnTurnStart(u) : u,
      );
      activeUnitId = res.nextActiveUnitId;
      actionMode = 'move';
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
      actionMode = 'move';
      hoveredApCost = null;
      overlays.previewPath = [];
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
          statusMessage = `${npc.name} reached the village wall safely!`;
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
          statusMessage = `${enemy.name} escaped with an abducted villager!`;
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
            statusMessage = `${enemy.name} picked up ${victim.name} and is fleeing!`;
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
            }
          }
          refreshUi();
          window.setTimeout(() => runEnemyStep(epoch), 280);
          return;
        }

        if (decision.type === 'attack') {
          const target = units.find((u) => u.id === decision.targetId);
          const skill =
            enemy.role === 'ranged' || enemy.role === 'caster' ? BOW_SKILL : ENEMY_MELEE_SKILL;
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
            vfx.spawnFloatingText(
              target.pos,
              outcome.hit ? `-${outcome.damage}` : 'MISS',
              outcome.hit ? '#ef4444' : '#94a3b8',
              now,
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
        audio.playSfx('click');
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
          audio.playSfx('spell');
          vfx.spawnFloatingText(npc.pos, 'RUN TO WALL!', '#6fe3a8', now);
          actionMode = 'move';
          refreshUi();
        } catch {
          audio.playSfx('miss');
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
        audio.playSfx(outcome.hit ? (outcome.crit ? 'crit' : 'hit') : 'miss');
        vfx.spawnFloatingText(
          target.pos,
          outcome.hit ? (outcome.crit ? `CRIT -${outcome.damage}!` : `-${outcome.damage}`) : 'MISS',
          outcome.hit ? (outcome.crit ? '#fbbf24' : '#ef4444') : '#94a3b8',
          now,
        );
        actionMode = 'move';
        if (!checkBattleEnd()) {
          refreshUi();
        }
      } catch {
        audio.playSfx('miss');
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
        const active = getActiveUnit();
        if (key === 'r' || key === 'R') {
          camera = fitCameraToMap(map.width, map.height, viewport.width, viewport.height);
          return;
        }
        if (!active || active.faction !== 'player') return;
        if (key === '1') actionMode = 'move';
        else if (key === '2') actionMode = 'strike';
        else if (key === '3') actionMode = 'bow';
        else if (key === '4') actionMode = 'send_safe';
        else if (key === ' ' || key === 'Enter') {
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
      window.removeEventListener('resize', resize);
      input.destroy();
      hud.destroy();
      timelineBar.destroy();
    };
  }

  showTitleScreen();
}

bootstrap();
