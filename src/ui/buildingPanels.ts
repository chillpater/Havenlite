import { getRetirementUnlockableTrees } from '../core/progression';
import type {
  BuildingId,
  ItemTreeId,
  MagicTreeId,
  RaceId,
  RetirementDestination,
  VillageState,
} from '../core/types';
import { canAffordCost } from '../core/village';
import { BUILDING_DEFINITIONS } from '../data/buildings';
import { ITEM_TEMPLATES } from '../data/items';
import { RACE_LIST } from '../data/races';

export interface BuildingPanelCallbacks {
  onCraftItem: (templateId: string) => void;
  onRecruitHero: (race: RaceId) => void;
  onRetireHero: (
    heroId: string,
    destination: RetirementDestination,
    unlockTreeId?: ItemTreeId | MagicTreeId,
  ) => void;
  onClose: () => void;
}

/**
 * Interactive Building Panels (T6.6):
 * - Smithy / Apothecary: craft gear, Waystones, and consumables
 * - Guildhall: free baseline recruits across unlocked races (Human, Dwarf, Elf)
 * - Barracks / Training Yard / Magic Tower: 3-way Hero Retirement with 5-pt eligibility display
 */
export class BuildingPanelsUi {
  private readonly root: HTMLElement;
  private readonly cb: BuildingPanelCallbacks;

  constructor(container: HTMLElement, callbacks: BuildingPanelCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay building-panel-overlay';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(buildingId: BuildingId, village: VillageState): void {
    const def = BUILDING_DEFINITIONS[buildingId];
    const lvl = village.buildingLevels[buildingId];
    let bodyHtml = `<p class="picker-desc">${def.role}</p>`;

    if (buildingId === 'smithy' || buildingId === 'apothecary') {
      const recipes = ITEM_TEMPLATES.filter((t) => {
        if (t.source !== 'crafted') return false;
        const isApoth = t.slot === 'consumable';
        return buildingId === 'apothecary' ? isApoth : !isApoth;
      });

      bodyHtml = `
        <div class="slot-grid">
          ${recipes
            .map((r) => {
              const req = r.craftBuildingLevel ?? 1;
              const gold = r.craftGoldCost ?? 25;
              const mats = r.craftMaterials ?? {};
              const unlocked = lvl >= req;
              const affordable = unlocked && canAffordCost(village, gold, mats);
              const matStr = Object.entries(mats)
                .map(([k, v]) => `${v} ${k}`)
                .join(', ');
              return `
                <div class="slot-card">
                  <div class="slot-head">
                    <span>${r.name}</span>
                    <span class="lock-pill">Lv.${req}+</span>
                  </div>
                  <p class="slot-meta">${gold}g${matStr ? ` · ${matStr}` : ''}</p>
                  <button class="btn-primary" data-craft="${r.id}" ${affordable ? '' : 'disabled'}>
                    Craft into Stash
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    } else if (
      buildingId === 'barracks' ||
      buildingId === 'training_yard' ||
      buildingId === 'magic_tower'
    ) {
      const dest: RetirementDestination = buildingId;
      const activeHeroes = village.roster.filter((h) => h.status === 'active');

      const recruitHtml =
        dest === 'barracks'
          ? `
            <p class="picker-desc">
              Baseline recruits are always <strong>free (0 gold)</strong> and start at <strong>Lv.${village.recruitStartingLevel}</strong> (Barracks Legacy). Rescue Dwarf &amp; Elf captives on Floors 6–10 to unlock them here.
            </p>
            <div class="slot-grid">
              ${RACE_LIST.map((race) => {
                const unlocked = village.unlockedRaces.includes(race.id);
                return `
                  <div class="slot-card">
                    <div class="slot-head">
                      <span>${race.name}</span>
                      <span class="lock-pill">${unlocked ? 'UNLOCKED' : race.unlockMethod}</span>
                    </div>
                    <p class="slot-meta">${race.description}</p>
                    <div class="npc-note">${race.innateTrait}</div>
                    <button class="btn-primary" data-recruit="${race.id}" ${unlocked ? '' : 'disabled'}>
                      Recruit Free ${race.name} (Lv.${village.recruitStartingLevel})
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
            <hr style="border-color:rgba(255,255,255,0.1);margin:14px 0" />
          `
          : '';

      const retirementLockedMsg =
        village.retirementUnlocked === false
          ? '<p class="picker-desc"><em>The Elder will open Hero Retirement once at least one hero returns safely from a dungeon delve.</em></p>'
          : dest === 'magic_tower' && village.magicTowerRetirementUnlocked === false
            ? '<p class="picker-desc"><em>The Elder will open Magic Tower Retirement once a hero first invests a skill point in any Magic Skill Tree.</em></p>'
            : null;

      bodyHtml = `
        ${recruitHtml}
        ${
          retirementLockedMsg ??
          `
        <p class="picker-desc">
          Retire a surviving hero permanently (returns their gear to stash). Choose wisely — each hero can only retire to one building.
        </p>
        <div class="slot-grid">
          ${activeHeroes
            .map((h) => {
              if (dest === 'barracks') {
                return `
                  <div class="slot-card">
                    <div class="slot-head"><span>${h.name}</span><span class="lock-pill">Lv.${h.level}</span></div>
                    <p class="slot-meta">Contributes +${Math.max(25, h.level * 50)} Barracks Legacy XP</p>
                    <button class="btn-primary" data-retire-barracks="${h.id}">Retire to Barracks</button>
                  </div>
                `;
              }
              const cat = dest === 'training_yard' ? 'item' : 'magic';
              const eligibleTrees = getRetirementUnlockableTrees(h, cat);
              const buildingBuilt = lvl >= 1;
              return `
                <div class="slot-card">
                  <div class="slot-head"><span>${h.name}</span><span class="lock-pill">Lv.${h.level}</span></div>
                  <p class="slot-meta">${
                    eligibleTrees.length > 0
                      ? `Eligible 5+ pt trees: ${eligibleTrees.join(', ')}`
                      : `Needs 5+ pts in any ${cat} tree`
                  }</p>
                  ${
                    buildingBuilt && eligibleTrees.length > 0
                      ? eligibleTrees
                          .map(
                            (t) =>
                              `<button class="btn-primary" data-retire-tree="${h.id}:${t}">Retire & Unlock ${t}</button>`,
                          )
                          .join('')
                      : '<button class="btn-secondary" disabled>Not Eligible</button>'
                  }
                </div>
              `;
            })
            .join('')}
        </div>
        `
        }
      `;
    }

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="muster-header">
          <div>
            <h2>${def.name} (Lv.${lvl})</h2>
            <p class="subtitle">Gold: ${village.gold}g</p>
          </div>
          <button class="btn-secondary" data-close-panel="1">Close</button>
        </header>
        ${bodyHtml}
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-craft]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset['craft'];
        if (id) this.cb.onCraftItem(id);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-recruit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const race = btn.dataset['recruit'] as RaceId | undefined;
        if (race) this.cb.onRecruitHero(race);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-retire-barracks]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const heroId = btn.dataset['retireBarracks'];
        if (heroId) this.cb.onRetireHero(heroId, 'barracks');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-retire-tree]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset['retireTree'];
        if (!raw) return;
        const [heroId, treeId] = raw.split(':');
        if (heroId && treeId && (buildingId === 'training_yard' || buildingId === 'magic_tower')) {
          this.cb.onRetireHero(heroId, buildingId, treeId as ItemTreeId | MagicTreeId);
        }
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-close-panel]')
      ?.addEventListener('click', () => {
        this.cb.onClose();
      });
  }

  destroy(): void {
    this.root.remove();
  }
}
