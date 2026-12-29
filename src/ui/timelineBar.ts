import type { CombatUnit, TimelineEntry } from '../core/types';

export interface TimelineEventChip {
  id: string;
  label: string;
  detail: string;
  ct: number;
  kind: 'boss_countdown' | 'boss_phase';
  targetUnitId?: string;
}

export interface TimelineBarCallbacks {
  onSelectUnit?: (unitId: string) => void;
}

/**
 * Top Othercide-style Timeline Bar with live Ghost preview markers,
 * click-to-pan unit navigation, and inline Boss / Countdown event chips (T2.7).
 */
export class TimelineBar {
  private readonly root: HTMLElement;
  private readonly cb: TimelineBarCallbacks;

  constructor(container: HTMLElement, callbacks: TimelineBarCallbacks = {}) {
    this.root = document.createElement('div');
    this.root.className = 'timeline-bar';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(
    entries: readonly TimelineEntry[],
    units: readonly CombatUnit[],
    activeUnitId: string | null,
    events: readonly TimelineEventChip[] = [],
    aggroedThirdPartyIds?: ReadonlySet<string>,
  ): void {
    const unitMap = new Map(units.map((u) => [u.id, u]));

    type MergedItem =
      | { kind: 'unit'; ct: number; entry: TimelineEntry; unit: CombatUnit }
      | { kind: 'event'; ct: number; event: TimelineEventChip };

    const merged: MergedItem[] = [];
    for (const entry of entries.slice(0, 12)) {
      const unit = unitMap.get(entry.unitId);
      if (!unit) continue;
      merged.push({ kind: 'unit', ct: entry.ct, entry, unit });
    }
    for (const event of events) {
      merged.push({ kind: 'event', ct: event.ct, event });
    }
    merged.sort((a, b) => a.ct - b.ct);

    const itemsHtml = merged
      .map((item) => {
        if (item.kind === 'event') {
          const ev = item.event;
          const unitAttr = ev.targetUnitId ? `data-tl-unit="${ev.targetUnitId}"` : '';
          return `
            <button type="button" class="tl-chip is-boss-event" ${unitAttr} title="${ev.detail}">
              <span class="tl-name">⏳ ${ev.label}</span>
              <span class="tl-ct">${ev.detail}</span>
            </button>
          `;
        }

        const { entry, unit } = item;
        const isCurrent = !entry.isGhost && entry.unitId === activeUnitId;
        const isBoss = unit.role === 'boss';
        const effectiveFaction =
          unit.faction === 'unaligned' && aggroedThirdPartyIds?.has(unit.id)
            ? 'enemy'
            : unit.faction;
        const classes = [
          'tl-chip',
          `faction-${effectiveFaction}`,
          isCurrent ? 'is-current' : '',
          entry.isGhost ? 'is-ghost' : '',
          entry.isBurst ? 'is-burst' : '',
          isBoss ? 'is-boss' : '',
        ]
          .filter(Boolean)
          .join(' ');

        const reactBadge =
          !entry.isGhost && unit.reaction
            ? '<span class="tl-react" title="Overwatch / Reaction Armed">👁</span>'
            : '';
        const bossCrown = isBoss && !entry.isGhost ? '👑 ' : '';

        return `
          <button
            type="button"
            class="${classes}"
            data-tl-unit="${unit.id}"
            title="${unit.name} (CT ${entry.ct})${entry.isBurst ? ' — BURST +35 CT' : ''} · Click to pan"
          >
            <span class="tl-name">${entry.isGhost ? '↳ ' : bossCrown}${unit.name.slice(0, 8)}</span>
            <span class="tl-ct">${entry.ct}${entry.isBurst ? '!' : ''}</span>
            ${reactBadge}
          </button>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="tl-label">TIMELINE</div>
      <div class="tl-track">${itemsHtml}</div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-tl-unit]').forEach((btn) => {
      const unitId = btn.dataset['tlUnit'];
      if (!unitId) return;
      btn.addEventListener('click', () => this.cb.onSelectUnit?.(unitId));
    });
  }

  destroy(): void {
    this.root.remove();
  }
}
