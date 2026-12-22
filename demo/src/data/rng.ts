// Deterministic pseudo-random generator (FNV-1a + Mulberry32) so every industry seed produces identical data on repeat runs.
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Inclusive integer in [min, max]. */
  int(min: number, max: number): number;
  /** Picks one element from a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** Picks `count` distinct elements in deterministic order. */
  pickMany<T>(items: readonly T[], count: number): T[];
  /** Returns true with the given probability in [0, 1]. */
  chance(probability: number): boolean;
  /** Returns a deterministically shuffled shallow copy. */
  shuffle<T>(items: readonly T[]): T[];
}

export function hashSeed(seed: number | string): number {
  if (typeof seed === "number") return seed >>> 0 || 0x9e3779b9;
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0 || 0x9e3779b9;
}

export function createRng(seed: number | string): Rng {
  let state = hashSeed(seed);

  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error("Rng.pick called with empty array");
    return items[int(0, items.length - 1)]!;
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = int(0, i);
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy;
  };

  const pickMany = <T>(items: readonly T[], count: number): T[] => {
    if (count <= 0 || items.length === 0) return [];
    return shuffle(items).slice(0, Math.min(count, items.length));
  };

  const chance = (probability: number): boolean => next() < probability;

  return { next, int, pick, pickMany, chance, shuffle };
}
