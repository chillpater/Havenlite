/**
 * Lightweight first-time contextual onboarding tooltips (T7.7).
 * Persists dismissed tip IDs safely (with try/catch fallback for sandboxed iframes).
 */

export type OnboardingTipId =
  'timeline_burst' | 'oakhaven_rescue' | 'village_retirement' | 'waystone_delve';

export interface OnboardingTip {
  id: OnboardingTipId;
  title: string;
  body: string;
}

export const ONBOARDING_TIPS: Readonly<Record<OnboardingTipId, OnboardingTip>> = {
  timeline_burst: {
    id: 'timeline_burst',
    title: '100-AP Timeline & Burst',
    body: 'Spending up to 50 AP delays your next turn linearly. Crossing 50 AP triggers BURST (+35 CT extra delay) — hover tiles or skills to preview your ghost marker on the top timeline.',
  },
  oakhaven_rescue: {
    id: 'oakhaven_rescue',
    title: 'Protect & Rescue Villagers',
    body: 'Goblins abduct downed villagers toward the red East edge! Move adjacent to cowering NPCs and use Send Safe (10 AP) to send them fleeing toward the West village wall. Survivors grant permanent starting village bonuses.',
  },
  village_retirement: {
    id: 'village_retirement',
    title: 'Village Hub & 3-Way Retirement',
    body: 'Upgrade all 7 buildings in Oakhaven. Rescue Dwarf and Elf captives on Floors 6–10 to unlock them at the Barracks. Surviving heroes can retire to ONE building: Barracks (raises recruit starting level), Training Yard (unlocks a 5+ pt item tree), or Magic Tower (unlocks a 5+ pt magic tree).',
  },
  waystone_delve: {
    id: 'waystone_delve',
    title: 'Waystones, Rations & Extraction',
    body: 'Descending consumes 1 Granary ration per living hero (~18% partial HP heal). Only surviving heroes bring loot home — keep your Waystone bearer alive or recover their dropped bag!',
  },
};

const STORAGE_KEY = 'havenlite_seen_tips';

export class OnboardingTooltips {
  private readonly seen = new Set<OnboardingTipId>();
  private activeBanner: HTMLElement | null = null;

  constructor() {
    this.loadSeen();
  }

  private loadSeen(): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as OnboardingTipId[];
      if (Array.isArray(parsed)) {
        for (const id of parsed) this.seen.add(id);
      }
    } catch {
      // Sandboxed iframe fallback — keep seen set in memory.
    }
  }

  private saveSeen(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.seen]));
      }
    } catch {
      // Ignore storage errors in sandboxed frames.
    }
  }

  showOnce(container: HTMLElement, tipId: OnboardingTipId): void {
    if (this.seen.has(tipId)) return;
    this.dismiss();

    const tip = ONBOARDING_TIPS[tipId];
    const el = document.createElement('div');
    el.className = 'onboarding-tip';
    el.innerHTML = `
      <div class="onboarding-tip-head">
        <strong>💡 ${tip.title}</strong>
        <button class="btn-secondary" data-dismiss-tip="1">Got it</button>
      </div>
      <p>${tip.body}</p>
    `;

    el.querySelector<HTMLButtonElement>('[data-dismiss-tip]')?.addEventListener('click', () => {
      this.seen.add(tipId);
      this.saveSeen();
      this.dismiss();
    });

    container.appendChild(el);
    this.activeBanner = el;
  }

  dismiss(): void {
    this.activeBanner?.remove();
    this.activeBanner = null;
  }
}
