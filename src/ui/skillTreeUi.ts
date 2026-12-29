import {
  canInvestSkillNode,
  getNodeScalingMultiplier,
  getPointsInvestedInTree,
  isTreeUnlockedForHero,
} from '../core/progression';
import {
  RETIREMENT_TREE_UNLOCK_POINTS,
  type Hero,
  type SkillTreeId,
  type VillageState,
} from '../core/types';
import { getMagicSpokesForRace, getMartialSpokesForRace, SKILL_TREES } from '../data/skillTrees';

export interface SkillTreeUiCallbacks {
  onInvestNode: (heroId: string, nodeId: string) => void;
  onClose: () => void;
}

/**
 * 2-Hub 6-Spoke Constellation Skill Tree UI (T4.7 upgraded):
 * - Hub 1: Central 6-Stat Hub + 6 radiating Item spokes (Dwarf swaps Bow -> Blunderbuss)
 * - Hub 2: Direct 6-Spoke Magic Wheel around Magic Tower (Elf swaps Dark -> Animal Summoning)
 * - Displays 9 bespoke nodes per tree (5–6 Active Skills + 3–4 Carry-Over Passives) with
 *   1-rank pass-through and pure numerical scaling previews.
 */
export class SkillTreeUi {
  private readonly root: HTMLElement;
  private readonly cb: SkillTreeUiCallbacks;
  private activeHub: 'martial' | 'magic' = 'martial';
  private selectedTreeId: SkillTreeId = 'stats';

  constructor(container: HTMLElement, callbacks: SkillTreeUiCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay skill-tree-overlay';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(hero: Hero, village: VillageState): void {
    const martialSpokes = getMartialSpokesForRace(hero.race);
    const magicSpokes = getMagicSpokesForRace(hero.race);

    // Ensure selectedTreeId belongs to the hero's valid spokes for the active hub
    const validIds: SkillTreeId[] =
      this.activeHub === 'martial' ? ['stats', ...martialSpokes] : [...magicSpokes];
    if (!validIds.includes(this.selectedTreeId)) {
      this.selectedTreeId = validIds[0] ?? 'stats';
    }

    const activeTree = SKILL_TREES[this.selectedTreeId];
    const unlocked = isTreeUnlockedForHero(hero, village, activeTree.id);

    const spokes = this.activeHub === 'martial' ? martialSpokes : magicSpokes;

    // 6 hexagonal spoke vertices in percentage coordinates around center (50, 50)
    const hexCoords: ReadonlyArray<{ x: number; y: number }> = [
      { x: 50, y: 12 }, // Top
      { x: 84, y: 31 }, // Top-Right
      { x: 84, y: 69 }, // Bottom-Right
      { x: 50, y: 88 }, // Bottom
      { x: 16, y: 69 }, // Bottom-Left
      { x: 16, y: 31 }, // Top-Left
    ];

    const svgLinesHtml = spokes
      .map((treeId, i) => {
        const pt = hexCoords[i] ?? { x: 50, y: 50 };
        const isOpen = isTreeUnlockedForHero(hero, village, treeId);
        const isSelected = treeId === this.selectedTreeId;
        const stroke = isSelected
          ? '#6fe3a8'
          : isOpen
            ? 'rgba(56, 189, 248, 0.7)'
            : 'rgba(148, 163, 184, 0.25)';
        const width = isSelected ? 2.6 : isOpen ? 1.8 : 1.1;
        return `<line x1="50" y1="50" x2="${pt.x}" y2="${pt.y}" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${isOpen ? '' : '3 3'}" />`;
      })
      .join('');

    const centerNodeHtml =
      this.activeHub === 'martial'
        ? `<button type="button" class="constellation-center ${this.selectedTreeId === 'stats' ? 'is-selected' : ''}" data-select-tree="stats" title="Always-open 6-Stat Hub">
             <span class="cc-icon">★</span>
             <span class="cc-label">6-Stat Hub</span>
           </button>`
        : `<div class="constellation-center is-magic-anchor" title="Magic Tower Level ${village.buildingLevels.magic_tower}">
             <span class="cc-icon">✦</span>
             <span class="cc-label">Magic Tower Lv.${village.buildingLevels.magic_tower}</span>
           </div>`;

    const spokesHtml = spokes
      .map((treeId, i) => {
        const t = SKILL_TREES[treeId];
        const pt = hexCoords[i] ?? { x: 50, y: 50 };
        const isOpen = isTreeUnlockedForHero(hero, village, treeId);
        const pts = getPointsInvestedInTree(hero, treeId);
        const isSelected = treeId === this.selectedTreeId;
        return `
          <button
            type="button"
            class="constellation-spoke ${isSelected ? 'is-selected' : ''} ${isOpen ? 'is-open' : 'is-locked'}"
            style="left:${pt.x}%; top:${pt.y}%;"
            data-select-tree="${treeId}"
          >
            <span>${isOpen ? '●' : '🔒'} ${t.name}</span>
            ${pts > 0 ? `<span class="spoke-pts">${pts}</span>` : ''}
          </button>
        `;
      })
      .join('');

    const nodesHtml = activeTree.nodes
      .map((node) => {
        const rank = hero.skillProgress.nodeRanks[node.id] ?? 0;
        const check = canInvestSkillNode(hero, village, node.id);
        const kindBadge =
          node.nodeKind === 'active'
            ? node.activeSkill?.isReaction
              ? 'REACTION ACTIVE'
              : 'ACTIVE'
            : node.nodeKind === 'passive'
              ? 'CARRY-OVER PASSIVE'
              : 'STAT';
        const skillMeta = node.activeSkill
          ? `<div class="npc-note">${node.activeSkill.apCost} AP · Range ${node.activeSkill.range} · CD ${node.activeSkill.cooldown}</div>`
          : '';
        const scalePct = node.scalingPerRankPct ?? 0;
        const mult = rank > 0 ? Math.round((getNodeScalingMultiplier(node, rank) - 1) * 100) : 0;
        const scaleNote =
          scalePct > 0 && node.nodeKind !== 'stat'
            ? `<div class="npc-note">Scaling: +${scalePct}% / rank${rank > 1 ? ` (Current: +${mult}%)` : ''}</div>`
            : '';

        return `
          <div class="slot-card">
            <div class="slot-head">
              <span>${node.name}</span>
              <span class="lock-pill">${rank} / ${node.maxRank}</span>
            </div>
            <div class="slot-stats"><span class="lock-pill">${kindBadge}</span></div>
            <p class="slot-meta">${node.description}</p>
            ${skillMeta}
            ${scaleNote}
            <div class="slot-actions">
              <button
                class="btn-primary"
                data-invest-node="${node.id}"
                ${check.canInvest ? '' : 'disabled'}
                title="${check.reason ?? 'Invest 1 Skill Point (permanent)'}"
              >
                +1 Rank (No Respec)
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    const treePts = getPointsInvestedInTree(hero, activeTree.id);
    const retirementHint =
      activeTree.category !== 'stats'
        ? `<p class="subtitle">Points in ${activeTree.name}: <strong>${treePts}</strong> / ${RETIREMENT_TREE_UNLOCK_POINTS} for permanent ${activeTree.category === 'item' ? 'Training Yard' : 'Magic Tower'} retirement unlock · 1-Rank Pass-Through.</p>`
        : '<p class="subtitle">All 6 Core Stats are open from Level 0. Item trees radiate visually from this hub.</p>';

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="muster-header">
          <div>
            <h2>${hero.name} · ${this.activeHub === 'martial' ? 'Martial / Stat Hub' : '6-Spoke Magic Wheel'} (${hero.race.toUpperCase()} Lv.${hero.level})</h2>
            <p class="subtitle">Unspent Skill Points: <strong>${hero.unspentSkillPoints}</strong> · Weapon actives require matching weapon; passives carry over.</p>
            ${retirementHint}
          </div>
          <button class="btn-secondary" data-close-tree="1">Close</button>
        </header>

        <div class="picker-row">
          <button class="chip-btn ${this.activeHub === 'martial' ? 'is-selected' : ''}" data-switch-hub="martial">
            ⚔ Martial / Stat Hub (6 Spokes)
          </button>
          <button class="chip-btn ${this.activeHub === 'magic' ? 'is-selected' : ''}" data-switch-hub="magic">
            ✦ Magic Wheel (6 Spokes)
          </button>
        </div>

        <div class="constellation-wheel">
          <svg class="constellation-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polygon points="50,12 84,31 84,69 50,88 16,69 16,31" fill="rgba(15, 22, 34, 0.45)" stroke="rgba(148, 163, 184, 0.16)" stroke-width="0.6" />
            ${svgLinesHtml}
          </svg>
          ${centerNodeHtml}
          ${spokesHtml}
        </div>

        ${
          !unlocked
            ? `<div class="muster-error">Locked — ${
                activeTree.category === 'magic'
                  ? 'Requires Magic Tower built and using the matching magic scroll in battle (or retiring a hero with 5+ pts to the Magic Tower).'
                  : 'Use this item type in battle or retire a hero with 5+ pts to the Training Yard.'
              }</div>`
            : ''
        }

        <div class="slot-grid">${nodesHtml}</div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-switch-hub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hub = btn.dataset['switchHub'] as 'martial' | 'magic' | undefined;
        if (hub) {
          this.activeHub = hub;
          this.render(hero, village);
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-select-tree]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset['selectTree'] as SkillTreeId | undefined;
        if (id) {
          this.selectedTreeId = id;
          this.render(hero, village);
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-invest-node]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nodeId = btn.dataset['investNode'];
        if (nodeId) this.cb.onInvestNode(hero.id, nodeId);
      });
    });

    this.root
      .querySelector<HTMLButtonElement>('[data-close-tree]')
      ?.addEventListener('click', () => {
        this.cb.onClose();
      });
  }

  destroy(): void {
    this.root.remove();
  }
}
