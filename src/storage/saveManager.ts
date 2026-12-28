import { SAVE_SCHEMA_VERSION, SAVE_SLOT_COUNT, type SaveFile } from '../core/types';
import type { PlaythroughSlotSummary } from '../ui/titleScreen';

const STORAGE_PREFIX = 'havenlite_ironman_slot_';

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryStorageBackend implements StorageBackend {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function getDefaultBackend(): StorageBackend {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const probeKey = '__havenlite_storage_probe__';
      window.localStorage.setItem(probeKey, '1');
      window.localStorage.removeItem(probeKey);
      return window.localStorage;
    }
  } catch {
    // Sandboxed iframe / private storage mode — fall back cleanly to in-memory storage.
  }
  return new MemoryStorageBackend();
}

/**
 * Schema-versioned 3-slot Ironman Auto-Save Manager (T7.1).
 * Uses localStorage on Web (or Capacitor Filesystem bridge on Android) and supports
 * validated JSON export/import for manual backups and cross-device transfer.
 */
export class SaveManager {
  private readonly backend: StorageBackend;

  constructor(backend?: StorageBackend) {
    this.backend = backend ?? getDefaultBackend();
  }

  private slotKey(slotIndex: 0 | 1 | 2): string {
    return `${STORAGE_PREFIX}${slotIndex}`;
  }

  saveSlot(save: SaveFile): void {
    const stamped: SaveFile = {
      ...save,
      schemaVersion: SAVE_SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
    };
    this.backend.setItem(this.slotKey(save.slotIndex), JSON.stringify(stamped));
  }

  loadSlot(slotIndex: 0 | 1 | 2): SaveFile | null {
    const raw = this.backend.getItem(this.slotKey(slotIndex));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as SaveFile;
      if (!isValidSaveFile(parsed)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  deleteSlot(slotIndex: 0 | 1 | 2): void {
    this.backend.removeItem(this.slotKey(slotIndex));
  }

  listSlotSummaries(): PlaythroughSlotSummary[] {
    const summaries: PlaythroughSlotSummary[] = [];
    for (let i = 0; i < SAVE_SLOT_COUNT; i++) {
      const idx = i as 0 | 1 | 2;
      const save = this.loadSlot(idx);
      if (!save) {
        summaries.push({ slotIndex: idx, occupied: false });
      } else {
        summaries.push({
          slotIndex: idx,
          occupied: true,
          mode: save.mode,
          difficulty: save.difficulty,
          deepestFloor: save.deepestFloorReached,
          rosterCount: save.village.roster.filter((h) => h.status === 'active').length,
          gold: save.village.gold,
          storyCompleted: save.storyCompleted,
        });
      }
    }
    return summaries;
  }

  exportSlotJson(slotIndex: 0 | 1 | 2): string {
    const save = this.loadSlot(slotIndex);
    if (!save) {
      throw new Error(`Slot ${slotIndex + 1} is empty.`);
    }
    return JSON.stringify(save, null, 2);
  }

  importSlotJson(slotIndex: 0 | 1 | 2, json: string): SaveFile {
    const parsed = JSON.parse(json) as SaveFile;
    if (!isValidSaveFile(parsed)) {
      throw new Error('Invalid or incompatible Havenlite save JSON.');
    }
    const normalized: SaveFile = {
      ...parsed,
      slotIndex,
      schemaVersion: SAVE_SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
    };
    this.saveSlot(normalized);
    return normalized;
  }
}

export function isValidSaveFile(data: unknown): data is SaveFile {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<SaveFile>;
  return (
    typeof candidate.schemaVersion === 'number' &&
    candidate.schemaVersion >= 1 &&
    (candidate.mode === 'story' || candidate.mode === 'endless') &&
    (candidate.difficulty === 'easy' ||
      candidate.difficulty === 'normal' ||
      candidate.difficulty === 'hard') &&
    typeof candidate.rngState === 'number' &&
    Boolean(candidate.village && typeof candidate.village === 'object')
  );
}

export { MemoryStorageBackend };
