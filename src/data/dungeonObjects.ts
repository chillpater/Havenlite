import type { DungeonObjectKind, StatusEffectId } from '../core/types';

export interface DungeonObjectSpec {
  id: string;
  kind: DungeonObjectKind;
  name: string;
  interactionApCost: number;
  visibleInFog: boolean;
  description: string;
  damage?: number;
  healAmount?: number;
  appliesStatus?: { id: StatusEffectId; turns: number; magnitude: number };
}

export const DUNGEON_OBJECT_SPECS: Readonly<Record<string, DungeonObjectSpec>> = {
  chest: {
    id: 'chest',
    kind: 'chest',
    name: 'Dungeon Chest',
    interactionApCost: 20,
    visibleInFog: false,
    description: 'Contains depth-scaled gold, materials, magic scrolls, or rare dungeon gear.',
  },
  trap_spike: {
    id: 'trap_spike',
    kind: 'trap',
    name: 'Spike Trap',
    interactionApCost: 20,
    visibleInFog: false,
    description: 'Hidden floor trap; triggers on movement for piercing damage unless disarmed.',
    damage: 10,
  },
  trap_miasma_snare: {
    id: 'trap_miasma_snare',
    kind: 'trap',
    name: 'Miasma Snare',
    interactionApCost: 20,
    visibleInFog: false,
    description: 'Releases toxic miasma burn on trigger.',
    damage: 6,
    appliesStatus: { id: 'miasma_burn', turns: 2, magnitude: 3 },
  },
  shrine_vitality: {
    id: 'shrine_vitality',
    kind: 'shrine',
    name: 'Shrine of Vitality',
    interactionApCost: 20,
    visibleInFog: false,
    description: 'Restores HP to the interacting hero.',
    healAmount: 15,
  },
  miasma_vent: {
    id: 'miasma_vent',
    kind: 'miasma_vent',
    name: 'Miasma Vent',
    interactionApCost: 25,
    visibleInFog: false,
    description: 'Emits toxic miasma onto adjacent tiles each turn until sealed.',
  },
};
