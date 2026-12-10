/**
 * Small seeded random generator for invariant ("property") tests. The same seed always
 * produces the same cases, so a failing case can be replayed exactly.
 */
export function createRandom(seed) {
  // mulberry32: a tiny, well-distributed 32-bit PRNG.
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };

  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = (items) => items[int(0, items.length - 1)];
  const objectId = () => Array.from({ length: 24 }, () => int(0, 15).toString(16)).join('');
  const shuffle = (items) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = int(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  /** `count` positive integers that add up to `total` (requires total >= count). */
  const partition = (total, count) => {
    const cuts = new Set();
    while (cuts.size < count - 1) cuts.add(int(1, total - 1));
    const sorted = [0, ...[...cuts].sort((a, b) => a - b), total];
    return sorted.slice(1).map((cut, i) => cut - sorted[i]);
  };

  return { next, int, pick, objectId, shuffle, partition };
}
