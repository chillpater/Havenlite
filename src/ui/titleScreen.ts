import { DIFFICULTY_PRESETS, getStoryTargetFloor } from '../core/difficulty';
import type { Difficulty, GameMode } from '../core/types';

export interface PlaythroughSlotSummary {
  slotIndex: 0 | 1 | 2;
  occupied: boolean;
  mode?: GameMode;
  difficulty?: Difficulty;
  deepestFloor?: number;
  rosterCount?: number;
  gold?: number;
  storyCompleted?: boolean;
}

export interface TitleScreenCallbacks {
  onStartNewPlaythrough: (slotIndex: 0 | 1 | 2, mode: GameMode, difficulty: Difficulty) => void;
  onContinueSlot: (slotIndex: 0 | 1 | 2) => void;
  onDeleteSlot: (slotIndex: 0 | 1 | 2) => void;
}

/**
 * Main Title Screen with 3-slot Playthrough Selector (T3.5).
 * Enforces permanent Mode (Story / Endless) and Difficulty (Easy / Normal / Hard) selection on creation.
 */
export class TitleScreen {
  private readonly root: HTMLElement;
  private readonly cb: TitleScreenCallbacks;
  private configuringSlot: (0 | 1 | 2) | null = null;
  private selectedMode: GameMode = 'story';
  private selectedDifficulty: Difficulty = 'normal';
  private slots: readonly PlaythroughSlotSummary[] = [];

  constructor(container: HTMLElement, callbacks: TitleScreenCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay title-screen';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(slots: readonly PlaythroughSlotSummary[]): void {
    this.slots = slots;

    const slotsHtml = slots
      .map((slot) => {
        if (!slot.occupied) {
          return `
            <div class="slot-card is-empty">
              <div class="slot-head">Slot ${slot.slotIndex + 1} · Empty</div>
              <p class="slot-meta">Start a new Story or Endless playthrough.</p>
              <button class="btn-primary" data-new-slot="${slot.slotIndex}">New Playthrough</button>
            </div>
          `;
        }

        const mode = slot.mode ?? 'story';
        const diff = slot.difficulty ?? 'normal';
        const target = getStoryTargetFloor(mode, diff);
        const floorText =
          target !== null
            ? `Floor ${slot.deepestFloor ?? 0} / ${target}`
            : `Floor ${slot.deepestFloor ?? 0}`;

        return `
          <div class="slot-card">
            <div class="slot-head">
              <span>Slot ${slot.slotIndex + 1}</span>
              <span class="lock-pill">🔒 ${mode.toUpperCase()} · ${diff.toUpperCase()}</span>
            </div>
            <div class="slot-stats">
              <span>${floorText}</span>
              <span>Heroes: ${slot.rosterCount ?? 0}</span>
              <span>Gold: ${slot.gold ?? 0}</span>
            </div>
            ${slot.storyCompleted ? '<div class="slot-badge">Story Complete</div>' : ''}
            <div class="slot-actions">
              <button class="btn-primary" data-continue-slot="${slot.slotIndex}">Continue</button>
              <button class="btn-danger" data-delete-slot="${slot.slotIndex}">Delete</button>
            </div>
          </div>
        `;
      })
      .join('');

    const configHtml =
      this.configuringSlot !== null
        ? `
        <div class="new-run-panel">
          <h3>Configure Slot ${this.configuringSlot + 1} (Permanently Locked)</h3>
          <div class="picker-row">
            <label>Mode:</label>
            <button class="chip-btn ${this.selectedMode === 'story' ? 'is-selected' : ''}" data-pick-mode="story">
              Story Mode
            </button>
            <button class="chip-btn ${this.selectedMode === 'endless' ? 'is-selected' : ''}" data-pick-mode="endless">
              Endless Mode
            </button>
          </div>
          <div class="picker-row">
            <label>Difficulty:</label>
            ${(['easy', 'normal', 'hard'] as const)
              .map(
                (d) => `
              <button class="chip-btn ${this.selectedDifficulty === d ? 'is-selected' : ''}" data-pick-diff="${d}">
                ${DIFFICULTY_PRESETS[d].label}
              </button>
            `,
              )
              .join('')}
          </div>
          <p class="picker-desc">${DIFFICULTY_PRESETS[this.selectedDifficulty].description}</p>
          <div class="slot-actions">
            <button class="btn-primary" data-confirm-new="1">Lock & Muster Villagers →</button>
            <button class="btn-secondary" data-cancel-new="1">Cancel</button>
          </div>
        </div>
      `
        : '';

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="title-header">
          <h1>HAVENLITE</h1>
          <p class="subtitle">Miasma Hold · Isometric Roguelite Tactics</p>
        </header>
        <div class="slot-grid">${slotsHtml}</div>
        ${configHtml}
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-new-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.configuringSlot = Number(btn.dataset['newSlot']) as 0 | 1 | 2;
        this.render(this.slots);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-continue-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onContinueSlot(Number(btn.dataset['continueSlot']) as 0 | 1 | 2);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-delete-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onDeleteSlot(Number(btn.dataset['deleteSlot']) as 0 | 1 | 2);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMode = btn.dataset['pickMode'] as GameMode;
        this.render(this.slots);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficulty = btn.dataset['pickDiff'] as Difficulty;
        this.render(this.slots);
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-cancel-new]')
      ?.addEventListener('click', () => {
        this.configuringSlot = null;
        this.render(this.slots);
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-confirm-new]')
      ?.addEventListener('click', () => {
        if (this.configuringSlot === null) return;
        const slot = this.configuringSlot;
        this.configuringSlot = null;
        this.cb.onStartNewPlaythrough(slot, this.selectedMode, this.selectedDifficulty);
      });
  }

  destroy(): void {
    this.root.remove();
  }
}
