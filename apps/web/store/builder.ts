import { create } from 'zustand';
import type { LegInput } from '@/lib/types';

export const MAX_LEGS = 4;

/**
 * Client state for the strategy builder (Zustand). Server data (chains, strategies,
 * results) lives in TanStack Query; only the legs being edited live here.
 */
interface BuilderState {
  chainId: string | null;
  strategyId: string | null;
  name: string;
  legs: LegInput[];
  /** Start editing a chain, keeping the legs if it is the same chain. */
  open: (chainId: string) => void;
  /** Load a saved strategy into the builder. */
  load: (s: { chainId: string; strategyId: string; name: string; legs: LegInput[] }) => void;
  setName: (name: string) => void;
  setLegs: (legs: LegInput[]) => void;
  addLeg: (leg: LegInput) => void;
  updateLeg: (index: number, patch: Partial<LegInput>) => void;
  removeLeg: (index: number) => void;
  clear: () => void;
}

export const useBuilder = create<BuilderState>((set) => ({
  chainId: null,
  strategyId: null,
  name: '',
  legs: [],
  open: (chainId) =>
    set((s) => (s.chainId === chainId ? s : { chainId, strategyId: null, name: '', legs: [] })),
  load: ({ chainId, strategyId, name, legs }) => set({ chainId, strategyId, name, legs }),
  setName: (name) => set({ name }),
  setLegs: (legs) => set({ legs: legs.slice(0, MAX_LEGS), strategyId: null }),
  addLeg: (leg) => set((s) => (s.legs.length >= MAX_LEGS ? s : { legs: [...s.legs, leg] })),
  updateLeg: (index, patch) =>
    set((s) => ({ legs: s.legs.map((l, i) => (i === index ? { ...l, ...patch } : l)) })),
  removeLeg: (index) => set((s) => ({ legs: s.legs.filter((_, i) => i !== index) })),
  clear: () => set({ legs: [], strategyId: null, name: '' }),
}));
