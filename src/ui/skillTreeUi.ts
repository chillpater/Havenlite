import {
  canInvestSkillNode,
  getPointsInvestedInTree,
  isTreeUnlockedForHero,
} from '../core/progression';
import {
  RETIREMENT_TREE_UNLOCK_POINTS,
  type Hero,
  type SkillTreeId,
  type VillageState,
} from '../core/types';
import { ALL_SKILL_TREES, SKILL_TREES } from '../data/skillTrees';

export interface SkillTreeUiCallbacks {
  onInvestNode: (heroId: string, nodeId: string) => void;
  onClose: () => void;
}

/**
 * Interactive Skill Tree Viewer & Point Allocation UI (T4.7).
 * Shows always-open 6-Stat tree, 7 Item trees, and 7 Magic trees with unlock hints,
 * Training Yard / Magic Tower mastery badges, and racial option highlights.
 */
export class SkillTreeUi {
  private readonly root: HTMLElement;
  private readonly cb: SkillTreeUiCallbacks;
  private selectedTreeId: SkillTreeId = 'stats';

  constructor(container: HTMLElement, callbacks: SkillTreeUiCallbacks) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay skill-tree-overlay';
    container.appendChild(this.root);
    this.cb = callbacks;
  }

  render(hero: Hero, village: VillageState): void {
    const activeTree = SKILL_TREES[this.selectedTreeId];
    const unlocked = isTreeUnlockedForHero(hero, village, activeTree.id);

    const tabsHtml = ALL_SKILL_TREES.map((tree) => {
      const isOpen = isTreeUnlockedForHero(hero, village, tree.id);
      const pts = getPointsInvestedInTree(hero, tree.id);
      const raceTag = tree.exclusiveRace ? ` (${tree.exclusiveRace})` : '';
      return `
        <button
          class="chip-btn ${tree.id === this.selectedTreeId ? 'is-selected' : ''}"
          data-select-tree="${tree.id}"
        >
          ${isOpen ? '●' : '🔒'} ${tree.name}${raceTag}${pts > 0 ? ` [${pts}]` : ''}
        </button>
      `;
    }).join('');

    const nodesHtml = activeTree.nodes
      .map((node) => {
        const rank = hero.skillProgress.nodeRanks[node.id] ?? 0;
        const check = canInvestSkillNode(hero, village, node.id);
        const racialBadge = node.allowedRaces
          ? `<span class="lock-pill">Race: ${node.allowedRaces.join('/')}</span>`
          : '';
        return `
          <div class="slot-card">
            <div class="slot-head">
              <span>${node.name}</span>
              <span class="lock-pill">${rank} / ${node.maxRank}</span>
            </div>
            <p class="slot-meta">${node.description}</p>
            ${racialBadge}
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
        ? `<p class="subtitle">Points in ${activeTree.name}: <strong>${treePts}</strong> / ${RETIREMENT_TREE_UNLOCK_POINTS} needed for permanent ${activeTree.category === 'item' ? 'Training Yard' : 'Magic Tower'} retirement unlock.</p>`
        : '';

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="muster-header">
          <div>
            <h2>${hero.name} · Skill Trees (${hero.race.toUpperCase()} Lv.${hero.level})</h2>
            <p class="subtitle">Unspent Skill Points: <strong>${hero.unspentSkillPoints}</strong> · Investments are permanent (no respec).</p>
            ${retirementHint}
          </div>
          <button class="btn-secondary" data-close-tree="1">Close</button>
        </header>

        <div class="picker-row">${tabsHtml}</div>

        ${
          !unlocked
            ? `<div class="muster-error">Locked — ${
                activeTree.category === 'magic'
                  ? 'Requires Magic Tower and using the matching magic scroll in battle (or retiring a hero with 5+ pts to the Magic Tower).'
                  : 'Use this item type in battle or retire a hero with 5+ pts to the Training Yard.'
              }</div>`
            : ''
        }

        <div class="slot-grid">${nodesHtml}</div>
      </div>
    `;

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
