import { describe, expect, it } from 'vitest';

import { parseAmountToCents } from './money';
import { splitByPercent, splitEqually, splitExact } from './split';

const sum = (splits: { amountCents: number }[]) =>
  splits.reduce((acc, s) => acc + s.amountCents, 0);

// Simple deterministic PRNG so failures are reproducible.
function makeRng(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

describe('splitEqually', () => {
  it('splits evenly when divisible', () => {
    expect(splitEqually(900, ['a', 'b', 'c'])).toEqual([
      { memberId: 'a', amountCents: 300 },
      { memberId: 'b', amountCents: 300 },
      { memberId: 'c', amountCents: 300 },
    ]);
  });

  it('gives leftover cents to earliest members', () => {
    expect(splitEqually(1001, ['a', 'b', 'c'])).toEqual([
      { memberId: 'a', amountCents: 334 },
      { memberId: 'b', amountCents: 334 },
      { memberId: 'c', amountCents: 333 },
    ]);
  });

  it('handles 1 cent among many people', () => {
    const splits = splitEqually(1, ['a', 'b', 'c', 'd']);
    expect(sum(splits)).toBe(1);
    expect(splits.map((s) => s.amountCents)).toEqual([1, 0, 0, 0]);
  });

  it('is deterministic', () => {
    const a = splitEqually(777, ['x', 'y', 'z']);
    const b = splitEqually(777, ['x', 'y', 'z']);
    expect(a).toEqual(b);
  });

  it('rejects invalid inputs', () => {
    expect(() => splitEqually(0, ['a'])).toThrow();
    expect(() => splitEqually(-5, ['a'])).toThrow();
    expect(() => splitEqually(10.5, ['a'])).toThrow();
    expect(() => splitEqually(100, [])).toThrow();
  });

  it('PROPERTY: always sums exactly to the total (5000 random cases)', () => {
    const rng = makeRng(42);
    for (let i = 0; i < 5000; i++) {
      const total = Math.floor(rng() * 1_000_000) + 1;
      const n = Math.floor(rng() * 20) + 1;
      const members = Array.from({ length: n }, (_, k) => `m${k}`);
      const splits = splitEqually(total, members);
      expect(sum(splits)).toBe(total);
      // no member differs from another by more than one cent
      const amounts = splits.map((s) => s.amountCents);
      expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1);
    }
  });
});

describe('splitByPercent', () => {
  it('splits by whole percents', () => {
    const splits = splitByPercent(1000, [
      { memberId: 'a', percent: 50 },
      { memberId: 'b', percent: 30 },
      { memberId: 'c', percent: 20 },
    ]);
    expect(splits).toEqual([
      { memberId: 'a', amountCents: 500 },
      { memberId: 'b', amountCents: 300 },
      { memberId: 'c', amountCents: 200 },
    ]);
  });

  it('handles awkward thirds with largest-remainder', () => {
    const splits = splitByPercent(1000, [
      { memberId: 'a', percent: 33.33 },
      { memberId: 'b', percent: 33.33 },
      { memberId: 'c', percent: 33.34 },
    ]);
    expect(sum(splits)).toBe(1000);
  });

  it('rejects percents that do not total 100', () => {
    expect(() =>
      splitByPercent(1000, [
        { memberId: 'a', percent: 50 },
        { memberId: 'b', percent: 40 },
      ])
    ).toThrow(/add up to 100/);
  });

  it('rejects negative percents', () => {
    expect(() =>
      splitByPercent(1000, [
        { memberId: 'a', percent: 150 },
        { memberId: 'b', percent: -50 },
      ])
    ).toThrow(/negative/);
  });

  it('PROPERTY: always sums exactly to the total (5000 random cases)', () => {
    const rng = makeRng(1337);
    for (let i = 0; i < 5000; i++) {
      const total = Math.floor(rng() * 1_000_000) + 1;
      const n = Math.floor(rng() * 10) + 1;
      // build random percents that sum exactly to 100
      let remaining = 100;
      const entries = Array.from({ length: n }, (_, k) => {
        const isLast = k === n - 1;
        const pct = isLast ? remaining : Math.round(rng() * remaining * 100) / 100;
        remaining = Math.round((remaining - pct) * 100) / 100;
        return { memberId: `m${k}`, percent: pct };
      });
      const splits = splitByPercent(total, entries);
      expect(sum(splits)).toBe(total);
    }
  });
});

describe('splitExact', () => {
  it('accepts amounts that add up', () => {
    const entries = [
      { memberId: 'a', amountCents: 700 },
      { memberId: 'b', amountCents: 300 },
    ];
    expect(splitExact(1000, entries)).toEqual(entries);
  });

  it('rejects amounts that do not add up', () => {
    expect(() =>
      splitExact(1000, [
        { memberId: 'a', amountCents: 700 },
        { memberId: 'b', amountCents: 299 },
      ])
    ).toThrow(/add up/);
  });

  it('rejects negative and fractional shares', () => {
    expect(() => splitExact(100, [{ memberId: 'a', amountCents: -1 }])).toThrow();
    expect(() => splitExact(100, [{ memberId: 'a', amountCents: 50.5 }])).toThrow();
  });
});

describe('parseAmountToCents', () => {
  it('parses common formats', () => {
    expect(parseAmountToCents('12.34')).toBe(1234);
    expect(parseAmountToCents('12')).toBe(1200);
    expect(parseAmountToCents('12.5')).toBe(1250);
    expect(parseAmountToCents('$1,200.50')).toBe(120050);
    expect(parseAmountToCents(' 0.01 ')).toBe(1);
  });

  it('rejects garbage', () => {
    expect(parseAmountToCents('')).toBeNull();
    expect(parseAmountToCents('abc')).toBeNull();
    expect(parseAmountToCents('12.345')).toBeNull();
    expect(parseAmountToCents('-5')).toBeNull();
    expect(parseAmountToCents('1.2.3')).toBeNull();
  });
});
