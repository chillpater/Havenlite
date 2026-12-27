import type { CombatUnit, TimelineEntry } from '../core/types';

/**
 * Top Othercide-style Timeline Bar with live Ghost preview markers (T2.7).
 */
export class TimelineBar {
  private readonly root: HTMLElement;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'timeline-bar';
    container.appendChild(this.root);
  }

  render(
    entries: readonly TimelineEntry[],
    units: readonly CombatUnit[],
    activeUnitId: string | null,
  ): void {
    const unitMap = new Map(units.map((u) => [u.id, u]));

    const itemsHtml = entries
      .slice(0, 12)
      .map((entry) => {
        const unit = unitMap.get(entry.unitId);
        if (!unit) return '';
        const isCurrent = !entry.isGhost && entry.unitId === activeUnitId;
        const classes = [
          'tl-chip',
          `faction-${unit.faction}`,
          isCurrent ? 'is-current' : '',
          entry.isGhost ? 'is-ghost' : '',
          entry.isBurst ? 'is-burst' : '',
        ]
          .filter(Boolean)
          .join(' ');

        const reactBadge =
          !entry.isGhost && unit.reaction
            ? '<span class="tl-react" title="Overwatch / Reaction Armed">👁</span>'
            : '';

        return `
          <div class="${classes}" title="${unit.name} (CT ${entry.ct})${entry.isBurst ? ' — BURST +35 CT' : ''}">
            <span class="tl-name">${entry.isGhost ? '↳ ' : ''}${unit.name.slice(0, 6)}</span>
            <span class="tl-ct">${entry.ct}${entry.isBurst ? '!' : ''}</span>
            ${reactBadge}
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="tl-label">TIMELINE</div>
      <div class="tl-track">${itemsHtml}</div>
    `;
  }

  destroy(): void {
    this.root.remove();
  }
}
