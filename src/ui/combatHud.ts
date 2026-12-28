import {
  BURST_AP_THRESHOLD,
  MAX_AP_PER_TURN,
  type CombatUnit,
  type Difficulty,
  type GameMode,
} from '../core/types';

export interface HudActionButton {
  id: string;
  label: string;
  apCost: number;
  hotkey?: string;
  disabled?: boolean;
  active?: boolean;
  cooldownRemaining?: number;
}

export interface CombatHudViewModel {
  mode: GameMode;
  difficulty: Difficulty;
  floorLabel: string;
  activeUnit: CombatUnit | null;
  actions: readonly HudActionButton[];
  statusMessage?: string;
}

export interface CombatHudCallbacks {
  onSelectAction: (actionId: string) => void;
  onHoverAction: (apCost: number | null) => void;
  onEndTurn: () => void;
  onRecenterCamera: () => void;
}

/**
 * Responsive Combat HUD & Action Dock (T2.6).
 * Pointer-events safe: container passes through clicks to the canvas while controls capture taps.
 */
export class CombatHud {
  private readonly root: HTMLElement;
  private readonly cb: CombatHudCallbacks;

  constructor(container: HTMLElement, callbacks: CombatHudCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'combat-hud';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(vm: CombatHudViewModel): void {
    const unit = vm.activeUnit;
    const apSpent = unit?.apSpentThisTurn ?? 0;
    const apLeft = unit?.apRemaining ?? 0;
    const inBurst = apSpent > BURST_AP_THRESHOLD;

    const actionsHtml = vm.actions
      .map((act) => {
        const willBurst = apSpent + act.apCost > BURST_AP_THRESHOLD;
        const burstTag = willBurst ? '<span class="burst-pill">BURST</span>' : '';
        const cdTag =
          act.cooldownRemaining && act.cooldownRemaining > 0
            ? `<span class="cd-pill">CD ${act.cooldownRemaining}</span>`
            : '';
        const keyTag = act.hotkey ? `<kbd>${act.hotkey}</kbd>` : '';
        return `
          <button
            class="hud-action-btn ${act.active ? 'is-active' : ''} ${willBurst ? 'is-burst' : ''}"
            data-action-id="${act.id}"
            data-ap-cost="${act.apCost}"
            ${act.disabled ? 'disabled' : ''}
          >
            <span class="act-top">${keyTag}<span>${act.label}</span></span>
            <span class="act-meta">${act.apCost} AP ${burstTag} ${cdTag}</span>
          </button>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="hud-top-right">
        <span class="lock-badge" title="Mode & difficulty are permanently locked for this playthrough">
          🔒 ${vm.mode.toUpperCase()} · ${vm.difficulty.toUpperCase()}
        </span>
        <span class="floor-badge">${vm.floorLabel}</span>
        <button class="hud-icon-btn" data-recenter="1" title="Recenter Camera (R)">⌖</button>
      </div>

      ${vm.statusMessage ? `<div class="hud-toast">${vm.statusMessage}</div>` : ''}

      <div class="hud-bottom-dock">
        <div class="unit-card">
          <div class="unit-name">${unit ? unit.name : 'No Active Unit'}</div>
          ${
            unit
              ? `
                <div class="unit-bars">
                  <span>HP ${unit.hp}/${unit.maxHp}</span>
                  <span class="${inBurst ? 'burst-text' : ''}">AP ${apLeft}/${MAX_AP_PER_TURN}</span>
                </div>
              `
              : ''
          }
        </div>
        <div class="action-strip">${actionsHtml}</div>
        <button
          class="hud-end-btn"
          data-end-turn="1"
          ${!unit || unit.faction !== 'player' ? 'disabled' : ''}
        >
          End Turn
        </button>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-action-id]').forEach((btn) => {
      const id = btn.dataset['actionId'];
      const cost = Number(btn.dataset['apCost'] ?? 0);
      if (!id) return;
      btn.addEventListener('click', () => this.cb.onSelectAction(id));
      btn.addEventListener('mouseenter', () => this.cb.onHoverAction(cost));
      btn.addEventListener('mouseleave', () => this.cb.onHoverAction(null));
    });

    this.root.querySelector<HTMLButtonElement>('[data-end-turn]')?.addEventListener('click', () => {
      this.cb.onEndTurn();
    });

    this.root.querySelector<HTMLButtonElement>('[data-recenter]')?.addEventListener('click', () => {
      this.cb.onRecenterCamera();
    });
  }

  destroy(): void {
    this.root.remove();
  }
}
