import { computeEffectiveHeroStats } from '../core/inventory';
import type { EquipmentSlot, Hero, VillageState } from '../core/types';

export interface LoadoutUiCallbacks {
  onEquipItem: (heroId: string, itemInstanceId: string) => void;
  onUnequipSlot: (heroId: string, slot: EquipmentSlot) => void;
  onOpenSkillTree: (heroId: string) => void;
  onClose: () => void;
}

const SLOTS: readonly EquipmentSlot[] = ['weapon', 'armor', 'trinket', 'consumable'];

/**
 * Village Hero Sheet & 4-Slot Equipment Loadout UI (T4.8).
 * Displays effective 6-stat totals, personal bag capacity, Waystone remembered floors,
 * and stash equip/unequip controls (village-only).
 */
export class LoadoutUi {
  private readonly root: HTMLElement;
  private readonly cb: LoadoutUiCallbacks;
  private selectedHeroId: string | null = null;

  constructor(container: HTMLElement, callbacks: LoadoutUiCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay loadout-overlay';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(village: VillageState): void {
    const activeRoster = village.roster.filter((h) => h.status === 'active');
    if (!this.selectedHeroId || !activeRoster.some((h) => h.id === this.selectedHeroId)) {
      this.selectedHeroId = activeRoster[0]?.id ?? null;
    }

    const hero: Hero | undefined = activeRoster.find((h) => h.id === this.selectedHeroId);

    const rosterTabs = activeRoster
      .map(
        (h) => `
        <button class="chip-btn ${h.id === hero?.id ? 'is-selected' : ''}" data-select-hero="${h.id}">
          ${h.name} (${h.race[0]?.toUpperCase()}${h.race.slice(1)} Lv.${h.level})
          ${h.unspentSkillPoints > 0 ? ` · +${h.unspentSkillPoints} SP` : ''}
        </button>
      `,
      )
      .join('');

    let detailHtml = '<p class="subtitle">No active heroes in the village roster.</p>';
    if (hero) {
      const stats = computeEffectiveHeroStats(hero);
      const slotsHtml = SLOTS.map((slot) => {
        const equipped = hero.equipment[slot];
        const stashOptions = village.stash.filter((i) => i.slot === slot);
        const waystoneNote = equipped?.waystone
          ? `<div class="npc-note">Waystone Floors: ${
              equipped.waystone.rememberedFloors.length > 0
                ? equipped.waystone.rememberedFloors.join(', ')
                : 'None yet'
            }</div>`
          : '';

        return `
          <div class="slot-card">
            <div class="slot-head">
              <span>${slot.toUpperCase()}</span>
              <span class="lock-pill">${equipped ? equipped.rarity.toUpperCase() : 'EMPTY'}</span>
            </div>
            <div><strong>${equipped ? equipped.name : 'None equipped'}</strong></div>
            ${waystoneNote}
            <div class="slot-actions">
              ${
                equipped
                  ? `<button class="btn-secondary" data-unequip="${slot}">Unequip</button>`
                  : ''
              }
              ${
                stashOptions.length > 0
                  ? `<select data-equip-slot="${slot}">
                      <option value="">Equip from Stash...</option>
                      ${stashOptions
                        .map(
                          (item) =>
                            `<option value="${item.instanceId}">${item.name} (${item.rarity})</option>`,
                        )
                        .join('')}
                    </select>`
                  : '<span class="npc-note">No matching stash gear</span>'
              }
            </div>
          </div>
        `;
      }).join('');

      detailHtml = `
        <div class="slot-stats">
          <span>HP: ${hero.currentHp}/${hero.maxHp}</span>
          <span>VIT ${stats.vitality}</span>
          <span>MGT ${stats.might}</span>
          <span>AGI ${stats.agility}</span>
          <span>INT ${stats.intellect}</span>
          <span>RES ${stats.resolve}</span>
          <span>PER ${stats.perception}</span>
          <span>Bag: ${hero.personalBag.loot.items.length}/${hero.personalBag.capacity}</span>
        </div>
        <div class="slot-actions">
          <button class="btn-primary" data-open-skills="${hero.id}">
            Open Skill Trees (${hero.unspentSkillPoints} SP)
          </button>
        </div>
        <div class="slot-grid">${slotsHtml}</div>
      `;
    }

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="muster-header">
          <div>
            <h2>Village Roster & Loadout</h2>
            <p class="subtitle">Equipment can only be changed while in the village.</p>
          </div>
          <button class="btn-secondary" data-close-loadout="1">Close</button>
        </header>
        <div class="picker-row">${rosterTabs}</div>
        ${detailHtml}
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-select-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedHeroId = btn.dataset['selectHero'] ?? null;
        this.render(village);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-unequip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = btn.dataset['unequip'] as EquipmentSlot | undefined;
        if (hero && slot) this.cb.onUnequipSlot(hero.id, slot);
      });
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-equip-slot]').forEach((sel) => {
      sel.addEventListener('change', () => {
        if (hero && sel.value) {
          this.cb.onEquipItem(hero.id, sel.value);
        }
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-open-skills]')
      ?.addEventListener('click', () => {
        if (hero) this.cb.onOpenSkillTree(hero.id);
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-close-loadout]')
      ?.addEventListener('click', () => {
        this.cb.onClose();
      });
  }

  destroy(): void {
    this.root.remove();
  }
}
