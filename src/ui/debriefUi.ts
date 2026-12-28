import type { MemorialRecord } from '../core/types';

export interface ExpeditionDebriefSummary {
  deepestFloorThisRun: number;
  extractedGold: number;
  extractedItemCount: number;
  survivingNames: string[];
  fallenNames: string[];
  fullWipe: boolean;
}

/**
 * Expedition Debrief & Village Hero Memorial UI (T6.7).
 */
export class DebriefUi {
  private readonly root: HTMLElement;
  private readonly onClose: () => void;

  constructor(container: HTMLElement, onClose: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay debrief-overlay';
    container.appendChild(this.root);
    this.onClose = onClose;
  }

  renderDebrief(summary: ExpeditionDebriefSummary): void {
    this.root.innerHTML = `
      <div class="screen-card">
        <header class="title-header">
          <h1>${summary.fullWipe ? 'EXPEDITION LOST' : 'EXPEDITION RETURNED'}</h1>
          <p class="subtitle">Deepest Floor Reached: Floor ${summary.deepestFloorThisRun}</p>
        </header>
        <div class="slot-stats">
          <span>Gold Extracted: +${summary.extractedGold}g</span>
          <span>Items Extracted: ${summary.extractedItemCount}</span>
          <span>Survivors: ${summary.survivingNames.join(', ') || 'None'}</span>
          <span>Fallen: ${summary.fallenNames.join(', ') || 'None'}</span>
        </div>
        ${
          summary.fullWipe
            ? '<div class="muster-error">All heroes fell — personal bags, unrecovered Waystones, and the Workshop Cart were lost. Free baseline recruits await at the Guildhall.</div>'
            : ''
        }
        <div class="muster-footer">
          <button class="btn-primary" data-close-debrief="1">Return to Village Hub</button>
        </div>
      </div>
    `;

    this.root
      .querySelector<HTMLButtonElement>('[data-close-debrief]')
      ?.addEventListener('click', () => this.onClose());
  }

  renderMemorial(records: readonly MemorialRecord[]): void {
    const rows =
      records.length === 0
        ? '<p class="subtitle">No retired veterans or fallen heroes yet.</p>'
        : `<div class="slot-grid">${records
            .map(
              (r) => `
              <div class="slot-card">
                <div class="slot-head">
                  <span>${r.name} (${r.race})</span>
                  <span class="lock-pill">${r.outcome.toUpperCase()} · Lv.${r.level}</span>
                </div>
                <p class="slot-meta">
                  ${
                    r.outcome === 'retired'
                      ? `Retired to ${r.retirementDestination ?? 'village'}${r.unlockedTreeId ? ` · Unlocked ${r.unlockedTreeId}` : ''}`
                      : `Fell on Floor ${r.floorOfDeath ?? 0}`
                  }
                </p>
              </div>
            `,
            )
            .join('')}</div>`;

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="muster-header">
          <div>
            <h2>Oakhaven Hall of Legacy</h2>
            <p class="subtitle">Honoring retired veterans and fallen defenders.</p>
          </div>
          <button class="btn-secondary" data-close-debrief="1">Close</button>
        </header>
        ${rows}
      </div>
    `;

    this.root
      .querySelector<HTMLButtonElement>('[data-close-debrief]')
      ?.addEventListener('click', () => this.onClose());
  }

  destroy(): void {
    this.root.remove();
  }
}
