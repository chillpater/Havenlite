/**
 * Chiptune / Pixel-Fantasy Web Audio Engine (T7.2).
 * Synthesizes lightweight looping themes (village, dungeon, boss, raid) and crisp pixel SFX,
 * unlocking cleanly on first user gesture and persisting Music/SFX volume preferences.
 */

export type MusicTheme = 'none' | 'village' | 'dungeon' | 'boss' | 'raid';
export type SfxId = 'click' | 'hit' | 'crit' | 'miss' | 'spell' | 'overwatch' | 'victory';

export interface AudioSettings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
}

const SETTINGS_KEY = 'havenlite_audio_settings';

const THEME_NOTES: Readonly<Record<Exclude<MusicTheme, 'none'>, readonly number[]>> = {
  village: [261.63, 329.63, 392.0, 329.63, 293.66, 349.23, 440.0, 392.0],
  dungeon: [220.0, 246.94, 261.63, 220.0, 196.0, 220.0, 261.63, 196.0],
  boss: [146.83, 174.61, 164.81, 146.83, 220.0, 207.65, 196.0, 146.83],
  raid: [196.0, 233.08, 220.0, 196.0, 261.63, 233.08, 220.0, 174.61],
};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private settings: AudioSettings;
  private currentTheme: MusicTheme = 'none';
  private loopTimer: number | null = null;
  private stepIdx = 0;

  constructor() {
    this.settings = this.loadSettings();
  }

  private loadSettings(): AudioSettings {
    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return { musicVolume: 0.35, sfxVolume: 0.6, muted: false };
      }
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { musicVolume: 0.35, sfxVolume: 0.6, muted: false };
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        musicVolume: typeof parsed.musicVolume === 'number' ? parsed.musicVolume : 0.35,
        sfxVolume: typeof parsed.sfxVolume === 'number' ? parsed.sfxVolume : 0.6,
        muted: Boolean(parsed.muted),
      };
    } catch {
      return { musicVolume: 0.35, sfxVolume: 0.6, muted: false };
    }
  }

  private persistSettings(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
      }
    } catch {
      // Ignore storage errors in sandboxed preview iframes.
    }
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.persistSettings();
    if (this.settings.muted) {
      this.stopMusicLoop();
    } else if (this.currentTheme !== 'none' && this.loopTimer === null) {
      this.startMusicLoop();
    }
  }

  /** Must be called from a user pointer/key gesture to unlock mobile Web Audio cleanly. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setMusicTheme(theme: MusicTheme): void {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    this.stepIdx = 0;
    this.stopMusicLoop();
    if (theme !== 'none' && !this.settings.muted) {
      this.startMusicLoop();
    }
  }

  playSfx(sfx: SfxId): void {
    if (this.settings.muted || this.settings.sfxVolume <= 0) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.ctx.destination);

    const vol = this.settings.sfxVolume * 0.16;
    if (sfx === 'click') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (sfx === 'hit' || sfx === 'crit') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(sfx === 'crit' ? 280 : 180, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.14);
      gain.gain.setValueAtTime(vol * (sfx === 'crit' ? 1.4 : 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (sfx === 'spell' || sfx === 'overwatch') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.18);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(sfx === 'victory' ? 587.33 : 220, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  }

  private startMusicLoop(): void {
    if (typeof window === 'undefined' || this.currentTheme === 'none') return;
    const tempoMs = this.currentTheme === 'boss' || this.currentTheme === 'raid' ? 280 : 420;
    this.loopTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.settings.muted) return;
      if (this.currentTheme === 'none' || this.settings.musicVolume <= 0) return;

      const notes = THEME_NOTES[this.currentTheme];
      const freq = notes[this.stepIdx % notes.length] ?? 261.63;
      this.stepIdx += 1;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = this.currentTheme === 'village' ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(this.settings.musicVolume * 0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (tempoMs / 1000) * 0.85);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + (tempoMs / 1000) * 0.88);
    }, tempoMs);
  }

  private stopMusicLoop(): void {
    if (this.loopTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  destroy(): void {
    this.stopMusicLoop();
  }
}
