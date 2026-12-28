import { getAvailableWaystoneJumpFloors } from '../core/expedition';
import type { BuildingId, Difficulty, GameMode, VillageState } from '../core/types';
import { canAffordCost, getGranaryMaxRations, getWorkshopCapacities } from '../core/village';
import { BUILDING_DEFINITIONS, BUILDING_ORDER } from '../data/buildings';

export interface VillageHubCallbacks {
  onUpgradeBuilding: (buildingId: BuildingId) => void;
  onOpenBuildingPanel: (buildingId: BuildingId) => void;
  onOpenRosterLoadout: () => void;
  onOpenMemorial: () => void;
  onLaunchExpedition: (startFloor: number) => void;
  onReturnTitle: () => void;
}

/**
 * Interactive Village Hub Screen (T6.5).
 * Displays all 8 buildings, Miasma Pressure gauge, gold/materials, Waystone delve-start floor
 * picker, and navigation to Roster/Loadout, Crafting/Recruitment/Retirement panels, and Memorial.
 */
export class VillageHubUi {
  private readonly root: HTMLElement;
  private readonly cb: VillageHubCallbacks;
  private selectedStartFloor = 1;

  constructor(container: HTMLElement, callbacks: VillageHubCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay village-hub';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(village: VillageState, mode: GameMode, difficulty: Difficulty): void {
    const activeHeroes = village.roster.filter((h) => h.status === 'active');
    const jumpFloors = getAvailableWaystoneJumpFloors(activeHeroes);
    if (!jumpFloors.includes(this.selectedStartFloor)) {
      this.selectedStartFloor = 1;
    }

    const caps = getWorkshopCapacities(village);
    const maxRations = getGranaryMaxRations(village);

    const matsHtml = Object.entries(village.materials)
      .filter(([, qty]) => qty > 0)
      .map(([k, qty]) => `<span>${k}: ${qty}</span>`)
      .join('');

    const buildingsHtml = BUILDING_ORDER.map((id) => {
      const def = BUILDING_DEFINITIONS[id];
      const lvl = village.buildingLevels[id];
      const nextTier = def.tiers.find((t) => t.level === lvl + 1);
      const effectiveGold = nextTier
        ? village.raidDebuffActive
          ? Math.ceil(nextTier.goldCost * 1.2)
          : nextTier.goldCost
        : 0;
      const affordable = nextTier
        ? canAffordCost(village, effectiveGold, nextTier.materials)
        : false;

      return `
        <div class="slot-card">
          <div class="slot-head">
            <span>${def.name}</span>
            <span class="lock-pill">Lv.${lvl} / ${def.maxLevel}</span>
          </div>
          <p class="slot-meta">${def.role}</p>
          ${
            nextTier
              ? `<div class="npc-note">Next: ${nextTier.summary} (${effectiveGold}g)</div>`
              : '<div class="npc-note">Max Level Reached</div>'
          }
          <div class="slot-actions">
            <button class="btn-secondary" data-open-building="${id}">Open</button>
            ${
              nextTier
                ? `<button class="btn-primary" data-upgrade-building="${id}" ${affordable ? '' : 'disabled'}>Upgrade</button>`
                : ''
            }
          </div>
        </div>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="muster-header">
          <div>
            <h2>Oakhaven Village Hub</h2>
            <p class="subtitle">
              Gold: <strong>${village.gold}g</strong> · ${matsHtml || 'No materials'} ·
              Rations: ${maxRations} · Bag/Cart: ${caps.personalBagCapacity}/${caps.cartCapacity}
            </p>
          </div>
          <div class="muster-badges">
            <span class="lock-pill">🔒 ${mode.toUpperCase()} · ${difficulty.toUpperCase()}</span>
            <span class="budget-pill ${village.miasmaPressure >= 75 ? 'is-over' : ''}">
              Miasma Pressure: ${village.miasmaPressure}%
            </span>
          </div>
        </header>

        ${
          village.raidDebuffActive
            ? '<div class="muster-error">Village Miasma Debuff Active (-25% rations, +20% upgrade gold) — clear a dungeon floor to lift it!</div>'
            : ''
        }

        <div class="picker-row">
          <button class="btn-secondary" data-open-roster="1">Roster & Loadout (${activeHeroes.length})</button>
          <button class="btn-secondary" data-open-memorial="1">Memorial (${village.memorial.length})</button>
          <label>Start Floor (Waystone):</label>
          <select data-start-floor="1">
            ${jumpFloors
              .map(
                (f) =>
                  `<option value="${f}" ${f === this.selectedStartFloor ? 'selected' : ''}>Floor ${f}</option>`,
              )
              .join('')}
          </select>
          <button class="btn-primary" data-launch-delve="1" ${activeHeroes.length === 0 ? 'disabled' : ''}>
            Launch Expedition →
          </button>
        </div>

        <div class="slot-grid">${buildingsHtml}</div>

        <footer class="muster-footer">
          <button class="btn-secondary" data-return-title="1">← Title Screen</button>
        </footer>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-upgrade-building]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset['upgradeBuilding'] as BuildingId | undefined;
        if (id) this.cb.onUpgradeBuilding(id);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-open-building]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset['openBuilding'] as BuildingId | undefined;
        if (id) this.cb.onOpenBuildingPanel(id);
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-open-roster]')
      ?.addEventListener('click', () => {
        this.cb.onOpenRosterLoadout();
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-open-memorial]')
      ?.addEventListener('click', () => {
        this.cb.onOpenMemorial();
      });

    this.root
      .querySelector<HTMLSelectElement>('[data-start-floor]')
      ?.addEventListener('change', (e) => {
        this.selectedStartFloor = Number((e.target as HTMLSelectElement).value) || 1;
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-launch-delve]')
      ?.addEventListener('click', () => {
        this.cb.onLaunchExpedition(this.selectedStartFloor);
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-return-title]')
      ?.addEventListener('click', () => {
        this.cb.onReturnTitle();
      });
  }

  destroy(): void {
    this.root.remove();
  }
}
