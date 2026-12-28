import { describe, expect, it } from 'vitest';
import { buildInitialVillageFromIntro } from '../core/introFlow';
import { SAVE_SCHEMA_VERSION, type SaveFile } from '../core/types';
import { MemoryStorageBackend, SaveManager } from './saveManager';

function makeSampleSave(slotIndex: 0 | 1 | 2): SaveFile {
  const { village } = buildInitialVillageFromIntro(
    [{ villagerId: 'bram', weaponId: 'pitchfork', itemId: 'poultice' }],
    { survivingHeroIds: ['bram'], rescuedNpcIds: ['hilda'], lostVillagerIds: [] },
  );
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    slotIndex,
    mode: 'story',
    difficulty: 'normal',
    locked: true,
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
    deepestFloorReached: 14,
    introCompleted: true,
    storyCompleted: false,
    rngState: 99887766,
    village,
    activeExpedition: null,
  };
}

describe('Ironman SaveManager and JSON export/import', () => {
  it('saves, lists, loads, and deletes 3 playthrough slots with locked mode & difficulty', () => {
    const manager = new SaveManager(new MemoryStorageBackend());
    expect(manager.listSlotSummaries().every((s) => !s.occupied)).toBe(true);

    const save = makeSampleSave(1);
    manager.saveSlot(save);

    const loaded = manager.loadSlot(1);
    expect(loaded?.mode).toBe('story');
    expect(loaded?.difficulty).toBe('normal');
    expect(loaded?.deepestFloorReached).toBe(14);
    expect(loaded?.rngState).toBe(99887766);

    const summaries = manager.listSlotSummaries();
    expect(summaries[1]?.occupied).toBe(true);
    expect(summaries[1]?.deepestFloor).toBe(14);

    manager.deleteSlot(1);
    expect(manager.loadSlot(1)).toBeNull();
  });

  it('round-trips JSON export/import across slots and rejects invalid payloads', () => {
    const manager = new SaveManager(new MemoryStorageBackend());
    manager.saveSlot(makeSampleSave(0));

    const exported = manager.exportSlotJson(0);
    const imported = manager.importSlotJson(2, exported);
    expect(imported.slotIndex).toBe(2);
    expect(manager.loadSlot(2)?.rngState).toBe(99887766);

    expect(() => manager.importSlotJson(1, '{"bad": true}')).toThrow();
  });
});
