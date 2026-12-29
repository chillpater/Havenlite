/**
 * Persistent UI & Combat Control preferences (safe in sandboxed iframes).
 */

export interface UiSettings {
  /** When true, desktop mouse uses two-click (preview -> confirm) like mobile touch. */
  twoClickConfirm: boolean;
}

const UI_SETTINGS_KEY = 'havenlite_ui_settings';

export class UiSettingsManager {
  private settings: UiSettings;

  constructor() {
    this.settings = this.load();
  }

  private load(): UiSettings {
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return { twoClickConfirm: false };
      }
      const raw = window.localStorage.getItem(UI_SETTINGS_KEY);
      if (!raw) return { twoClickConfirm: false };
      const parsed = JSON.parse(raw) as Partial<UiSettings>;
      return {
        twoClickConfirm: Boolean(parsed.twoClickConfirm),
      };
    } catch {
      return { twoClickConfirm: false };
    }
  }

  private persist(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(this.settings));
      }
    } catch {
      // Ignore storage errors in sandboxed preview iframes.
    }
  }

  getSettings(): UiSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<UiSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.persist();
  }
}
