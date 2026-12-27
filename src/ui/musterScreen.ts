import {
  DIFFICULTY_PRESETS,
  validateMusterBudget,
  VILLAGER_ACTIVATION_COST,
  type LockedPlaythroughConfig,
} from '../core/difficulty';
import type { IntroMusterChoice } from '../core/introFlow';
import { MAX_SQUAD_SIZE } from '../core/types';
import { INTRO_VILLAGERS, STARTER_ITEMS, STARTER_WEAPONS } from '../data/introVillage';

export interface MusterScreenCallbacks {
  onDeploy: (choices: IntroMusterChoice[]) => void;
  onBack: () => void;
}

/**
 * Intro Muster & Loadout Screen (T3.3).
 * Spends locked difficulty Muster Points to activate 1–4 villagers and equip starter gear.
 * Unactivated villagers spawn as cowering NPCs in Oakhaven.
 */
export class MusterScreen {
  private readonly root: HTMLElement;
  private readonly config: LockedPlaythroughConfig;
  private readonly cb: MusterScreenCallbacks;
  private readonly selected = new Map<string, IntroMusterChoice>();

  constructor(
    container: HTMLElement,
    config: LockedPlaythroughConfig,
    callbacks: MusterScreenCallbacks,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay muster-screen';
    container.appendChild(this.root);
    this.config = config;
    this.cb = callbacks;
    this.applyAutoKit();
  }

  private getWeaponCost(id: string): number {
    return STARTER_WEAPONS.find((w) => w.id === id)?.cost ?? 0;
  }

  private getItemCost(id: string): number {
    return STARTER_ITEMS.find((i) => i.id === id)?.cost ?? 0;
  }

  private applyAutoKit(): void {
    this.selected.clear();
    if (this.config.difficulty === 'hard') {
      // 3 defenders + 6pt weapons + 4pt items = 60 / 62 pts
      this.selected.set('bram', { villagerId: 'bram', weaponId: 'pitchfork', itemId: 'poultice' });
      this.selected.set('lyra', { villagerId: 'lyra', weaponId: 'shortbow', itemId: 'smoke_herb' });
      this.selected.set('torin', { villagerId: 'torin', weaponId: 'hatchet', itemId: 'poultice' });
    } else if (this.config.difficulty === 'easy') {
      // 4 defenders + upgraded gear = 92 / 100 pts
      this.selected.set('bram', { villagerId: 'bram', weaponId: 'iron_spear', itemId: 'poultice' });
      this.selected.set('lyra', {
        villagerId: 'lyra',
        weaponId: 'hunting_bow',
        itemId: 'smoke_herb',
      });
      this.selected.set('torin', { villagerId: 'torin', weaponId: 'hatchet', itemId: 'buckler' });
      this.selected.set('maren', {
        villagerId: 'maren',
        weaponId: 'shortsword',
        itemId: 'lantern_charm',
      });
    } else {
      // Normal: 4 defenders * (10 + 6 + 4) = 80 / 80 pts exact
      this.selected.set('bram', { villagerId: 'bram', weaponId: 'pitchfork', itemId: 'poultice' });
      this.selected.set('lyra', { villagerId: 'lyra', weaponId: 'shortbow', itemId: 'smoke_herb' });
      this.selected.set('torin', { villagerId: 'torin', weaponId: 'hatchet', itemId: 'poultice' });
      this.selected.set('maren', {
        villagerId: 'maren',
        weaponId: 'shortsword',
        itemId: 'poultice',
      });
    }
  }

  render(): void {
    const preset = DIFFICULTY_PRESETS[this.config.difficulty];
    const entries = [...this.selected.values()].map((c) => ({
      villagerId: c.villagerId,
      weaponCost: this.getWeaponCost(c.weaponId),
      itemCost: this.getItemCost(c.itemId),
    }));
    const check = validateMusterBudget(this.config.difficulty, entries);

    const cardsHtml = INTRO_VILLAGERS.map((v) => {
      const choice = this.selected.get(v.id);
      const isActive = Boolean(choice);
      const canActivateMore = this.selected.size < MAX_SQUAD_SIZE;

      const weaponSelect = isActive
        ? `
          <label class="gear-row">
            <span>Weapon</span>
            <select data-weapon-for="${v.id}">
              ${STARTER_WEAPONS.map(
                (w) =>
                  `<option value="${w.id}" ${choice?.weaponId === w.id ? 'selected' : ''}>${w.name} (${w.cost}p)</option>`,
              ).join('')}
            </select>
          </label>
        `
        : '';

      const itemSelect = isActive
        ? `
          <label class="gear-row">
            <span>Item</span>
            <select data-item-for="${v.id}">
              ${STARTER_ITEMS.map(
                (i) =>
                  `<option value="${i.id}" ${choice?.itemId === i.id ? 'selected' : ''}>${i.name} (${i.cost}p)</option>`,
              ).join('')}
            </select>
          </label>
        `
        : '';

      return `
        <div class="muster-card ${isActive ? 'is-active' : ''}">
          <div class="muster-card-head">
            <div>
              <strong>${v.name}</strong>
              <span class="muster-role">${v.background} · HP ${v.maxHp}</span>
            </div>
            <button
              class="chip-btn ${isActive ? 'is-selected' : ''}"
              data-toggle-villager="${v.id}"
              ${!isActive && !canActivateMore ? 'disabled' : ''}
            >
              ${isActive ? 'Active (-10p)' : `Activate (${VILLAGER_ACTIVATION_COST}p)`}
            </button>
          </div>
          ${isActive ? `${weaponSelect}${itemSelect}` : '<div class="npc-note">Spawns as cowering NPC (rescue with 10 AP)</div>'}
        </div>
      `;
    }).join('');

    this.root.innerHTML = `
      <div class="screen-card muster-shell">
        <header class="muster-header">
          <div>
            <h2>Oakhaven Muster</h2>
            <p class="subtitle">Skills come from equipment. Unactivated villagers spawn as cowering NPCs.</p>
          </div>
          <div class="muster-badges">
            <span class="lock-pill">🔒 ${this.config.mode.toUpperCase()} · ${this.config.difficulty.toUpperCase()}</span>
            <span class="budget-pill ${check.remainingPoints < 0 ? 'is-over' : ''}">
              Points: ${check.remainingPoints} / ${preset.startingMusterPoints} left
            </span>
          </div>
        </header>

        <div class="muster-grid">${cardsHtml}</div>

        ${check.error ? `<div class="muster-error">${check.error}</div>` : ''}

        <footer class="muster-footer">
          <button class="btn-secondary" data-back="1">← Title</button>
          <button class="btn-secondary" data-autokit="1">Auto-Kit</button>
          <button class="btn-primary" data-deploy="1" ${check.valid ? '' : 'disabled'}>
            Deploy to Oakhaven (${this.selected.size}/${MAX_SQUAD_SIZE})
          </button>
        </footer>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-toggle-villager]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset['toggleVillager'];
        if (!id) return;
        if (this.selected.has(id)) {
          this.selected.delete(id);
        } else if (this.selected.size < MAX_SQUAD_SIZE) {
          this.selected.set(id, { villagerId: id, weaponId: 'pitchfork', itemId: 'poultice' });
        }
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-weapon-for]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = sel.dataset['weaponFor'];
        if (!id) return;
        const curr = this.selected.get(id);
        if (curr) {
          this.selected.set(id, { ...curr, weaponId: sel.value });
          this.render();
        }
      });
    });

    this.root.querySelectorAll<HTMLSelectElement>('[data-item-for]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = sel.dataset['itemFor'];
        if (!id) return;
        const curr = this.selected.get(id);
        if (curr) {
          this.selected.set(id, { ...curr, itemId: sel.value });
          this.render();
        }
      });
    });

    this.root.querySelector<HTMLButtonElement>('[data-autokit]')?.addEventListener('click', () => {
      this.applyAutoKit();
      this.render();
    });

    this.root.querySelector<HTMLButtonElement>('[data-back]')?.addEventListener('click', () => {
      this.cb.onBack();
    });

    this.root.querySelector<HTMLButtonElement>('[data-deploy]')?.addEventListener('click', () => {
      if (!check.valid) return;
      this.cb.onDeploy([...this.selected.values()]);
    });
  }

  destroy(): void {
    this.root.remove();
  }
}
