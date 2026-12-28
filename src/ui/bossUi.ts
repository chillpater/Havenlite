import type { BossEncounterMeta } from '../core/encounters';
import type { CombatUnit } from '../core/types';

/**
 * Boss Encounter Banner, Phase/Burst/Ritual Indicator & Telegraph UI (T5.8).
 */
export class BossUi {
  private readonly root: HTMLElement;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'boss-banner-host';
    container.appendChild(this.root);
  }

  render(
    bossUnit: CombatUnit | null,
    meta: BossEncounterMeta | null,
    telegraphText?: string,
  ): void {
    if (!bossUnit || !meta || bossUnit.hp <= 0) {
      this.root.innerHTML = '';
      return;
    }

    const hpPct = Math.max(
      0,
      Math.min(100, Math.round((bossUnit.hp / Math.max(1, bossUnit.maxHp)) * 100)),
    );

    let badge = 'LEADER BOSS';
    let detail = '';
    if (meta.archetype === 'solo_titan') {
      badge = 'SOLO TITAN';
    } else if (meta.archetype === 'troll_queen_burst') {
      badge = `PHASE ${meta.phase}`;
      detail =
        meta.phase === 1
          ? `Non-Magic Burst: ${meta.nonMagicalDamageTaken}/${meta.burstThresholdHp}`
          : 'BURST PHASE ACTIVE!';
    } else if (meta.archetype === 'eldritch_ritual') {
      badge = 'RITUAL TIMER';
      detail = `Mega-Boss Summon in ${meta.ritualRoundsRemaining ?? 0} rounds`;
    } else if (meta.archetype === 'dungeon_core') {
      badge = 'DUNGEON CORE · FLOOR 100';
      detail = 'Spawns random hostile monster every round';
    }

    this.root.innerHTML = `
      <div class="hud-toast" style="top: 56px; min-width: 280px; text-align: center;">
        <div><strong>${bossUnit.name}</strong> · <span class="lock-pill">${badge}</span></div>
        <div style="font-size: 0.78rem; margin-top: 4px;">
          HP ${bossUnit.hp} / ${bossUnit.maxHp} (${hpPct}%)${detail ? ` · ${detail}` : ''}
        </div>
        ${telegraphText ? `<div class="burst-text" style="font-size: 0.76rem; margin-top: 2px;">⚠ ${telegraphText}</div>` : ''}
      </div>
    `;
  }

  destroy(): void {
    this.root.remove();
  }
}
