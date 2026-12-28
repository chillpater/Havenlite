import { getStoryTargetFloor } from '../core/difficulty';
import type { Difficulty, ExpeditionState, GameMode, Hero } from '../core/types';

export interface FloorTransitionCallbacks {
  onDescend: () => void;
  onExtract: () => void;
}

/**
 * Expedition Between-Floor Transition & Supply Modal (T5.7).
 * Shows current floor progress, Granary rations remaining, Cart & personal bag fill,
 * and Descend vs. Extract risk/reward controls.
 */
export class ExpeditionTransitionUi {
  private readonly root: HTMLElement;
  private readonly cb: FloorTransitionCallbacks;

  constructor(container: HTMLElement, callbacks: FloorTransitionCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay expedition-modal';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(
    expedition: ExpeditionState,
    squadHeroes: readonly Hero[],
    mode: GameMode,
    difficulty: Difficulty,
  ): void {
    const target = getStoryTargetFloor(mode, difficulty);
    const floorStr =
      target !== null
        ? `Floor ${expedition.currentFloor} / ${target}`
        : `Floor ${expedition.currentFloor}`;

    const living = squadHeroes.filter(
      (h) =>
        !expedition.fallenHeroIds.includes(h.id) && !expedition.extractedHeroIds.includes(h.id),
    );
    const rationCost = living.length;
    const willStarve = expedition.foodRations < rationCost;

    const totalBagItems = living.reduce((s, h) => s + h.personalBag.loot.items.length, 0);
    const totalBagCap = living.reduce((s, h) => s + h.personalBag.capacity, 0);

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="muster-header">
          <div>
            <h2>${floorStr} Cleared</h2>
            <p class="subtitle">Only surviving heroes bring loot back. Push deeper or extract safely to Oakhaven.</p>
          </div>
          <span class="lock-pill">Rations: ${expedition.foodRations} / ${expedition.maxFoodRations}</span>
        </header>

        <div class="slot-stats">
          <span>Living Heroes: ${living.length}</span>
          <span>Personal Bags: ${totalBagItems} / ${totalBagCap}</span>
          <span>Workshop Cart: ${expedition.cart.loot.items.length} / ${expedition.cart.capacity} (${expedition.cart.loot.gold}g)</span>
        </div>

        ${
          willStarve
            ? `<div class="muster-error">Out of Granary rations (need ${rationCost}) — descending will inflict Starvation debuffs and skip partial HP recovery!</div>`
            : `<p class="picker-desc">Descending spends ${rationCost} rations and restores ~18% HP to each descending hero.</p>`
        }

        <div class="muster-footer">
          <button class="btn-secondary" data-extract="1">Extract to Village with Loot</button>
          <button class="btn-primary" data-descend="1">Descend to Floor ${expedition.currentFloor + 1} →</button>
        </div>
      </div>
    `;

    this.root.querySelector<HTMLButtonElement>('[data-descend]')?.addEventListener('click', () => {
      this.cb.onDescend();
    });
    this.root.querySelector<HTMLButtonElement>('[data-extract]')?.addEventListener('click', () => {
      this.cb.onExtract();
    });
  }

  destroy(): void {
    this.root.remove();
  }
}
