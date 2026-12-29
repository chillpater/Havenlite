import type { AudioManager } from '../audio/audioManager';
import type { SaveManager } from '../storage/saveManager';
import type { UiSettingsManager } from '../storage/uiSettings';

export interface SettingsUiCallbacks {
  onImportSuccess: (slotIndex: 0 | 1 | 2) => void;
  onClose: () => void;
}

/**
 * Settings, Audio Volume, Combat Controls & Ironman Save JSON Export/Import Modal (T7.3).
 */
export class SettingsUi {
  private readonly root: HTMLElement;
  private readonly audio: AudioManager;
  private readonly saves: SaveManager;
  private readonly uiSettings: UiSettingsManager | undefined;
  private readonly cb: SettingsUiCallbacks;
  private message = '';

  constructor(
    container: HTMLElement,
    audio: AudioManager,
    saves: SaveManager,
    callbacks: SettingsUiCallbacks,
    uiSettings?: UiSettingsManager,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen-overlay settings-overlay';
    container.appendChild(this.root);
    this.audio = audio;
    this.saves = saves;
    this.uiSettings = uiSettings;
    this.cb = callbacks;
  }

  render(activeSlot: (0 | 1 | 2) | null): void {
    const cfg = this.audio.getSettings();
    const uiCfg = this.uiSettings?.getSettings() ?? { twoClickConfirm: false };

    this.root.innerHTML = `
      <div class="screen-card">
        <header class="muster-header">
          <div>
            <h2>Settings & Save Backup</h2>
            <p class="subtitle">Audio, combat controls, and Ironman JSON export/import.</p>
          </div>
          <button class="btn-secondary" data-close-settings="1">Close</button>
        </header>

        <div class="slot-card">
          <div class="slot-head"><span>Combat Controls</span></div>
          <label class="gear-row">
            <span>Two-Click Combat Confirmation (PC) — click once to preview, click again to confirm</span>
            <input type="checkbox" ${uiCfg.twoClickConfirm ? 'checked' : ''} data-two-click="1" />
          </label>
        </div>

        <div class="slot-card">
          <label class="gear-row">
            <span>Music Volume (${Math.round(cfg.musicVolume * 100)}%)</span>
            <input type="range" min="0" max="100" value="${Math.round(cfg.musicVolume * 100)}" data-music-vol="1" />
          </label>
          <label class="gear-row">
            <span>SFX Volume (${Math.round(cfg.sfxVolume * 100)}%)</span>
            <input type="range" min="0" max="100" value="${Math.round(cfg.sfxVolume * 100)}" data-sfx-vol="1" />
          </label>
          <label class="gear-row">
            <span>Mute All Audio</span>
            <input type="checkbox" ${cfg.muted ? 'checked' : ''} data-mute-all="1" />
          </label>
        </div>

        <div class="slot-card">
          <div class="slot-head"><span>Ironman Save JSON Export / Import</span></div>
          <div class="slot-actions">
            <button class="btn-secondary" data-export-json="1" ${activeSlot === null ? 'disabled' : ''}>
              Export Current Slot JSON
            </button>
          </div>
          <textarea
            rows="4"
            placeholder="Paste exported Havenlite save JSON here to import..."
            data-json-box="1"
            style="width:100%; background:#0f1622; color:#e8eef7; border:1px solid #2c384d; border-radius:6px; padding:8px; font-family:monospace; font-size:0.75rem;"
          ></textarea>
          <div class="slot-actions">
            <button class="btn-primary" data-import-json="1" ${activeSlot === null ? 'disabled' : ''}>
              Import into Current Slot
            </button>
          </div>
          ${this.message ? `<p class="picker-desc">${this.message}</p>` : ''}
        </div>
      </div>
    `;

    this.root
      .querySelector<HTMLInputElement>('[data-two-click]')
      ?.addEventListener('change', (e) => {
        this.uiSettings?.updateSettings({
          twoClickConfirm: (e.target as HTMLInputElement).checked,
        });
        this.audio.playSfx('click');
        this.render(activeSlot);
      });

    this.root
      .querySelector<HTMLInputElement>('[data-music-vol]')
      ?.addEventListener('input', (e) => {
        const val = Number((e.target as HTMLInputElement).value) / 100;
        this.audio.updateSettings({ musicVolume: val });
        this.render(activeSlot);
      });

    this.root.querySelector<HTMLInputElement>('[data-sfx-vol]')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value) / 100;
      this.audio.updateSettings({ sfxVolume: val });
      this.audio.playSfx('click');
      this.render(activeSlot);
    });

    this.root
      .querySelector<HTMLInputElement>('[data-mute-all]')
      ?.addEventListener('change', (e) => {
        this.audio.updateSettings({ muted: (e.target as HTMLInputElement).checked });
        this.render(activeSlot);
      });

    const box = this.root.querySelector<HTMLTextAreaElement>('[data-json-box]');

    this.root
      .querySelector<HTMLButtonElement>('[data-export-json]')
      ?.addEventListener('click', () => {
        if (activeSlot === null || !box) return;
        try {
          box.value = this.saves.exportSlotJson(activeSlot);
          this.message = `Exported Slot ${activeSlot + 1} JSON.`;
        } catch (err) {
          this.message = err instanceof Error ? err.message : 'Export failed.';
        }
        this.render(activeSlot);
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-import-json]')
      ?.addEventListener('click', () => {
        if (activeSlot === null || !box) return;
        try {
          this.saves.importSlotJson(activeSlot, box.value);
          this.message = `Imported into Slot ${activeSlot + 1}!`;
          this.cb.onImportSuccess(activeSlot);
        } catch (err) {
          this.message = err instanceof Error ? err.message : 'Invalid JSON.';
          this.render(activeSlot);
        }
      });

    this.root
      .querySelector<HTMLButtonElement>('[data-close-settings]')
      ?.addEventListener('click', () => this.cb.onClose());
  }

  destroy(): void {
    this.root.remove();
  }
}
