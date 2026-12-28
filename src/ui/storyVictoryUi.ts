import { MAX_SQUAD_SIZE, type Hero } from '../core/types';

export interface EasyClimaxSummary {
  townDefenseScore: number; // 0..100
  bonusGold: number;
  bonusMaterials: number;
  bonusStartingRations: number;
}

export interface StoryVictoryCallbacks {
  onStartNormalFromEasy: (summary: EasyClimaxSummary) => void;
  onStartEndlessWithHeroes: (selectedHeroIds: string[]) => void;
}

/**
 * Story Mode Climax & Victory Screens (T5.9):
 * 1. Easy Floor 50 Climax: massive monster wave destroys much of the town -> defense bonuses -> Normal difficulty.
 * 2. Normal/Hard Floor 100 Victory: miasma clears from village -> pick up to 4 heroes -> new Endless game in a fresh village.
 */
export class StoryVictoryUi {
  private readonly root: HTMLElement;
  private readonly cb: StoryVictoryCallbacks;
  private readonly selectedHeroIds = new Set<string>();

  constructor(container: HTMLElement, callbacks: StoryVictoryCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay story-victory-screen';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  renderEasyToNormalTransition(summary: EasyClimaxSummary): void {
    this.root.innerHTML = `
      <div class="screen-card">
        <header class="title-header">
          <h1>OAKHAVEN SHATTERED</h1>
          <p class="subtitle">Floor 50 Cleared · The Great Miasma Wave Struck the Village</p>
        </header>
        <p class="picker-desc">
          Though much of the town fell to the massive monster wave, your defenders held the breach long enough to salvage vital supplies.
          Your playthrough now continues in <strong>Normal Difficulty</strong> (Floor 100 Story Goal) with your town-defense carry-over bonuses:
        </p>
        <div class="slot-stats">
          <span>Defense Rating: ${summary.townDefenseScore}%</span>
          <span>Carry-Over Gold: +${summary.bonusGold}g</span>
          <span>Salvaged Materials: +${summary.bonusMaterials}</span>
          <span>Extra Rations: +${summary.bonusStartingRations}</span>
        </div>
        <div class="muster-footer">
          <button class="btn-primary" data-begin-normal="1">Rebuild & Begin Normal Difficulty →</button>
        </div>
      </div>
    `;

    this.root
      .querySelector<HTMLButtonElement>('[data-begin-normal]')
      ?.addEventListener('click', () => {
        this.cb.onStartNormalFromEasy(summary);
      });
  }

  renderNormalHardEndlessEpilogue(roster: readonly Hero[]): void {
    const activeHeroes = roster.filter((h) => h.status === 'active');
    if (this.selectedHeroIds.size === 0) {
      for (const h of activeHeroes.slice(0, MAX_SQUAD_SIZE)) {
        this.selectedHeroIds.add(h.id);
      }
    }

    const heroCards = activeHeroes
      .map((h) => {
        const picked = this.selectedHeroIds.has(h.id);
        const canPickMore = this.selectedHeroIds.size < MAX_SQUAD_SIZE;
        return `
          <div class="muster-card ${picked ? 'is-active' : ''}">
            <div class="muster-card-head">
              <div>
                <strong>${h.name}</strong>
                <span class="muster-role">${h.race.toUpperCase()} · Lv.${h.level} · HP ${h.maxHp}</span>
              </div>
              <button
                class="chip-btn ${picked ? 'is-selected' : ''}"
                data-toggle-carry="${h.id}"
                ${!picked && !canPickMore ? 'disabled' : ''}
              >
                ${picked ? 'Selected' : 'Select'}
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="title-header">
          <h1>THE MIASMA CLEARS</h1>
          <p class="subtitle">The Dungeon Core is Shattered · Oakhaven is Free</p>
        </header>
        <p class="picker-desc">
          With the Dungeon Core destroyed on Floor 100, sunlight breaks over Oakhaven for the first time in a generation.
          Word arrives of distant villages still choking beneath the miasma. Choose up to <strong>4 heroes</strong> to journey forth and start a new <strong>Endless Mode</strong> campaign in a fresh village.
        </p>
        <div class="muster-grid">${heroCards}</div>
        <div class="muster-footer">
          <span class="lock-pill">Selected: ${this.selectedHeroIds.size} / ${MAX_SQUAD_SIZE}</span>
          <button
            class="btn-primary"
            data-launch-endless="1"
            ${this.selectedHeroIds.size === 0 ? 'disabled' : ''}
          >
            Embark to a New Village (Endless Mode) →
          </button>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-toggle-carry]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset['toggleCarry'];
        if (!id) return;
        if (this.selectedHeroIds.has(id)) {
          this.selectedHeroIds.delete(id);
        } else if (this.selectedHeroIds.size < MAX_SQUAD_SIZE) {
          this.selectedHeroIds.add(id);
        }
        this.renderNormalHardEndlessEpilogue(roster);
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-launch-endless]')
      ?.addEventListener('click', () => {
        this.cb.onStartEndlessWithHeroes([...this.selectedHeroIds]);
      });
  }

  destroy(): void {
    this.root.remove();
  }
}
