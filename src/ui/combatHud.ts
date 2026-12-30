import {
  BURST_AP_THRESHOLD,
  MAX_AP_PER_TURN,
  type CombatUnit,
  type Difficulty,
  type GameMode,
} from '../core/types';

export type DockTabId = 'weapon' | 'magic' | 'items' | 'utility';

export interface HudActionButton {
  id: string;
  label: string;
  apCost: number;
  tab: DockTabId;
  range?: number;
  hotkey?: string;
  disabled?: boolean;
  active?: boolean;
  cooldownRemaining?: number;
  chargesRemaining?: number;
  contextual?: boolean;
}

export interface CombatHudViewModel {
  mode: GameMode;
  difficulty: Difficulty;
  floorLabel: string;
  activeUnit: CombatUnit | null;
  moveSelected: boolean;
  moveDisabled: boolean;
  activeTab: DockTabId;
  actions: readonly HudActionButton[];
  contextualAction?: HudActionButton | null;
  previewApCost?: number | null;
  pendingConfirmLabel?: string | null;
  statusMessage?: string;
  combatLog?: readonly string[];
}

export interface CombatHudCallbacks {
  onSelectMove: () => void;
  onSelectTab: (tab: DockTabId) => void;
  onSelectAction: (actionId: string) => void;
  onHoverAction: (apCost: number | null) => void;
  onConfirmPending?: () => void;
  onCancelPending?: () => void;
  onEndTurn: () => void;
  onRecenterCamera: () => void;
  onCycleZoom?: () => void;
  onOpenSettings?: () => void;
}

const TAB_LABELS: ReadonlyArray<{ id: DockTabId; label: string }> = [
  { id: 'weapon', label: 'Weapon' },
  { id: 'magic', label: 'Magic' },
  { id: 'items', label: 'Items' },
  { id: 'utility', label: 'Utility' },
];

/**
 * Minimalist Tactical Frame Combat HUD & Categorized Action Dock.
 * - Explicit Move mode + 4 always-visible tabs (Weapon, Magic, Items, Utility)
 * - Segmented 100-AP Bar with 50-AP Burst line & live hover spend preview
 * - Contextual interaction highlight, collapsible Combat Log, Zoom Cycle & Settings
 */
export class CombatHud {
  private readonly root: HTMLElement;
  private readonly cb: CombatHudCallbacks;
  private logOpen = false;
  private lastVm: CombatHudViewModel | null = null;

  constructor(container: HTMLElement, callbacks: CombatHudCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'combat-hud';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(vm: CombatHudViewModel): void {
    this.lastVm = vm;
    const unit = vm.activeUnit;
    const isPlayerTurn = Boolean(unit && (unit.faction === 'player' || unit.faction === 'summon'));
    const apSpent = unit?.apSpentThisTurn ?? 0;
    const apLeft = unit?.apRemaining ?? 0;
    const previewCost = Math.max(0, vm.previewApCost ?? 0);
    const inBurst = apSpent > BURST_AP_THRESHOLD;
    const previewEntersBurst = previewCost > 0 && apSpent + previewCost > BURST_AP_THRESHOLD;

    // Compute segmented 100-AP bar percentages (0..50 safe left half, 50..100 burst right half)
    const spentPct = Math.max(0, Math.min(100, (apSpent / MAX_AP_PER_TURN) * 100));
    const previewEndPct = Math.max(
      spentPct,
      Math.min(100, ((apSpent + previewCost) / MAX_AP_PER_TURN) * 100),
    );
    const previewWidthPct = Math.max(0, previewEndPct - spentPct);

    const hpPct = unit
      ? Math.max(0, Math.min(100, Math.round((unit.hp / Math.max(1, unit.maxHp)) * 100)))
      : 0;

    // Count actions per tab so empty tabs stay visible in their exact slot but disabled
    const tabCounts: Record<DockTabId, number> = {
      weapon: 0,
      magic: 0,
      items: 0,
      utility: 0,
    };
    for (const act of vm.actions) {
      tabCounts[act.tab] += 1;
    }

    const tabsHtml = TAB_LABELS.map((tab) => {
      const count = tabCounts[tab.id];
      const isSelected = !vm.moveSelected && vm.activeTab === tab.id;
      const isEmpty = count === 0;
      return `
        <button
          type="button"
          class="dock-tab-btn ${isSelected ? 'is-selected' : ''}"
          data-dock-tab="${tab.id}"
          ${isEmpty || !isPlayerTurn ? 'disabled' : ''}
          title="${isEmpty ? `No ${tab.label} actions available` : `${tab.label} (${count})`}"
        >
          ${tab.label}
        </button>
      `;
    }).join('');

    const visibleActions = vm.actions.filter((a) => a.tab === vm.activeTab);

    const renderActionBtn = (act: HudActionButton, isCtx = false): string => {
      const willBurst = apSpent + act.apCost > BURST_AP_THRESHOLD;
      const burstTag = willBurst ? '<span class="burst-pill">BURST</span>' : '';
      const cdTag =
        act.cooldownRemaining && act.cooldownRemaining > 0
          ? `<span class="cd-pill">CD ${act.cooldownRemaining}</span>`
          : '';
      const chargeTag =
        typeof act.chargesRemaining === 'number'
          ? `<span class="charge-pill">×${act.chargesRemaining}</span>`
          : '';
      const rangeTag = typeof act.range === 'number' ? ` · Rng ${act.range}` : '';
      const keyTag = act.hotkey ? `<kbd>${act.hotkey}</kbd>` : '';
      return `
        <button
          type="button"
          class="hud-action-btn ${act.active ? 'is-active' : ''} ${willBurst ? 'is-burst' : ''} ${isCtx ? 'is-contextual' : ''}"
          data-action-id="${act.id}"
          data-ap-cost="${act.apCost}"
          ${act.disabled || !isPlayerTurn ? 'disabled' : ''}
        >
          <span class="act-top">${keyTag}<span>${act.label}</span>${chargeTag}</span>
          <span class="act-meta">${act.apCost} AP${rangeTag} ${burstTag} ${cdTag}</span>
        </button>
      `;
    };

    const actionsHtml = visibleActions.map((act) => renderActionBtn(act, false)).join('');
    const ctxHtml = vm.contextualAction ? renderActionBtn(vm.contextualAction, true) : '';

    const logEntries = vm.combatLog ?? [];
    const logDrawerHtml = this.logOpen
      ? `
        <div class="combat-log-drawer">
          <div class="combat-log-head">
            <span>Combat Log</span>
            <button type="button" class="hud-mini-close" data-toggle-log="1">✕</button>
          </div>
          <div class="combat-log-list">
            ${
              logEntries.length === 0
                ? '<div class="combat-log-item muted">No events yet.</div>'
                : logEntries
                    .slice(-14)
                    .reverse()
                    .map((line) => `<div class="combat-log-item">${line}</div>`)
                    .join('')
            }
          </div>
        </div>
      `
      : '';

    const confirmHtml =
      vm.pendingConfirmLabel && isPlayerTurn
        ? `
          <div class="pending-confirm-group">
            <button type="button" class="hud-confirm-btn" data-confirm-pending="1">
              Confirm: ${vm.pendingConfirmLabel}
            </button>
            <button type="button" class="hud-cancel-btn" data-cancel-pending="1" title="Cancel (Esc)">
              ✕
            </button>
          </div>
        `
        : '';

    this.root.innerHTML = `
      <div class="hud-top-right">
        <span class="lock-badge" title="Mode & difficulty are permanently locked for this playthrough">
          🔒 ${vm.mode.toUpperCase()} · ${vm.difficulty.toUpperCase()}
        </span>
        <span class="floor-badge">${vm.floorLabel}</span>
        <button type="button" class="hud-icon-btn ${this.logOpen ? 'is-active' : ''}" data-toggle-log="1" title="Combat Log">📜</button>
        <button type="button" class="hud-icon-btn" data-zoom-cycle="1" title="Cycle Zoom (Z)">🔍</button>
        <button type="button" class="hud-icon-btn" data-recenter="1" title="Recenter Camera (R)">⌖</button>
        <button type="button" class="hud-icon-btn" data-open-settings="1" title="Settings">⚙</button>
      </div>

      ${logDrawerHtml}

      ${vm.statusMessage ? `<div class="hud-toast">${vm.statusMessage}</div>` : ''}

      <div class="hud-bottom-dock ${isPlayerTurn ? '' : 'is-enemy-turn'}">
        <div class="unit-card">
          <div class="unit-head-row">
            <div class="unit-name">
              ${unit ? (isPlayerTurn ? unit.name : `Enemy Turn · ${unit.name}`) : 'No Active Unit'}
            </div>
            ${unit ? `<span class="unit-hp-num">HP ${unit.hp}/${unit.maxHp}</span>` : ''}
          </div>
          ${
            unit
              ? `
                <div class="hp-meter"><div class="hp-meter-fill" style="width:${hpPct}%"></div></div>
                <div class="ap-meter-wrap" title="Spent ${apSpent}/${MAX_AP_PER_TURN} AP · Burst threshold at ${BURST_AP_THRESHOLD} AP (+35 CT)">
                  <div class="ap-meter-track">
                    <div class="ap-meter-safe-zone"></div>
                    <div class="ap-meter-burst-zone"></div>
                    <div class="ap-meter-spent ${inBurst ? 'is-burst' : ''}" style="width:${spentPct}%"></div>
                    <div
                      class="ap-meter-preview ${previewEntersBurst ? 'is-burst' : ''}"
                      data-ap-preview="1"
                      style="left:${spentPct}%;width:${previewWidthPct}%"
                    ></div>
                    <div class="ap-meter-burst-line"></div>
                  </div>
                  <div class="ap-meter-labels">
                    <span class="${inBurst || previewEntersBurst ? 'burst-text' : ''}" data-ap-label="1">
                      AP ${apLeft}/${MAX_AP_PER_TURN}${previewCost > 0 ? ` (-${previewCost})` : ''}
                    </span>
                    <span class="ap-burst-tag ${inBurst || previewEntersBurst ? 'is-hot' : ''}" data-ap-burst-tag="1">
                      50 BURST
                    </span>
                  </div>
                </div>
              `
              : ''
          }
        </div>

        <div class="dock-center">
          <div class="dock-nav-row">
            <button
              type="button"
              class="dock-move-btn ${vm.moveSelected ? 'is-active' : ''}"
              data-select-move="1"
              ${vm.moveDisabled || !isPlayerTurn ? 'disabled' : ''}
              title="Move Mode (1)"
            >
              <kbd>1</kbd> Move
            </button>
            <div class="dock-tabs" role="tablist">${tabsHtml}</div>
          </div>
          <div class="action-strip">
            ${ctxHtml}
            ${
              vm.moveSelected
                ? '<span class="dock-mode-hint">Select a highlighted tile to move (teal = safe, amber = Burst +35 CT)</span>'
                : actionsHtml || '<span class="dock-mode-hint">No actions in this tab.</span>'
            }
          </div>
        </div>

        <div class="dock-right">
          ${confirmHtml}
          <button
            type="button"
            class="hud-end-btn"
            data-end-turn="1"
            ${!isPlayerTurn ? 'disabled' : ''}
          >
            End Turn
          </button>
        </div>
      </div>
    `;

    this.root
      .querySelector<HTMLButtonElement>('[data-select-move]')
      ?.addEventListener('click', () => {
        this.cb.onSelectMove();
      });

    this.root.querySelectorAll<HTMLButtonElement>('[data-dock-tab]').forEach((btn) => {
      const tab = btn.dataset['dockTab'] as DockTabId | undefined;
      if (!tab) return;
      btn.addEventListener('click', () => this.cb.onSelectTab(tab));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-action-id]').forEach((btn) => {
      const id = btn.dataset['actionId'];
      const cost = Number(btn.dataset['apCost'] ?? 0);
      if (!id) return;
      btn.addEventListener('click', () => this.cb.onSelectAction(id));
      btn.addEventListener('mouseenter', () => this.cb.onHoverAction(cost));
      btn.addEventListener('mouseleave', () => this.cb.onHoverAction(null));
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-confirm-pending]')
      ?.addEventListener('click', () => this.cb.onConfirmPending?.());

    this.root
      .querySelector<HTMLButtonElement>('[data-cancel-pending]')
      ?.addEventListener('click', () => this.cb.onCancelPending?.());

    this.root.querySelector<HTMLButtonElement>('[data-end-turn]')?.addEventListener('click', () => {
      this.cb.onEndTurn();
    });

    this.root.querySelector<HTMLButtonElement>('[data-recenter]')?.addEventListener('click', () => {
      this.cb.onRecenterCamera();
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-zoom-cycle]')
      ?.addEventListener('click', () => this.cb.onCycleZoom?.());

    this.root
      .querySelector<HTMLButtonElement>('[data-open-settings]')
      ?.addEventListener('click', () => this.cb.onOpenSettings?.());

    this.root.querySelectorAll<HTMLButtonElement>('[data-toggle-log]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.logOpen = !this.logOpen;
        if (this.lastVm) this.render(this.lastVm);
      });
    });
  }

  /**
   * Updates the segmented 100-AP bar hover preview in-place WITHOUT rebuilding innerHTML,
   * so hovering/tapping action buttons never destroys buttons mid-click.
   */
  updateApPreview(apCost: number | null): void {
    const unit = this.lastVm?.activeUnit;
    if (!unit) return;
    const apSpent = unit.apSpentThisTurn;
    const apLeft = unit.apRemaining;
    const previewCost = Math.max(0, apCost ?? 0);
    const inBurst = apSpent > BURST_AP_THRESHOLD;
    const previewEntersBurst = previewCost > 0 && apSpent + previewCost > BURST_AP_THRESHOLD;

    const spentPct = Math.max(0, Math.min(100, (apSpent / MAX_AP_PER_TURN) * 100));
    const previewEndPct = Math.max(
      spentPct,
      Math.min(100, ((apSpent + previewCost) / MAX_AP_PER_TURN) * 100),
    );
    const previewWidthPct = Math.max(0, previewEndPct - spentPct);

    const previewEl = this.root.querySelector<HTMLElement>('[data-ap-preview]');
    if (previewEl) {
      previewEl.style.left = `${spentPct}%`;
      previewEl.style.width = `${previewWidthPct}%`;
      previewEl.classList.toggle('is-burst', previewEntersBurst);
    }

    const labelEl = this.root.querySelector<HTMLElement>('[data-ap-label]');
    if (labelEl) {
      labelEl.textContent = `AP ${apLeft}/${MAX_AP_PER_TURN}${previewCost > 0 ? ` (-${previewCost})` : ''}`;
      labelEl.classList.toggle('burst-text', inBurst || previewEntersBurst);
    }

    const burstTagEl = this.root.querySelector<HTMLElement>('[data-ap-burst-tag]');
    if (burstTagEl) {
      burstTagEl.classList.toggle('is-hot', inBurst || previewEntersBurst);
    }
  }

  destroy(): void {
    this.root.remove();
  }
}
