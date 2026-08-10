import { describe, expect, it } from 'vitest';

import { splitByItems } from './split-items';

// The Maki receipt from the design: 4 items, subtotal $44.50, tax $4.01, tip $8.90.
const MAKI = [
  { amountCents: 1800, memberIds: ['c'] }, // Salmon Bowl → Chris
  { amountCents: 1200, memberIds: ['a'] }, // Spicy Tuna Roll → Angela
  { amountCents: 800, memberIds: ['c', 'l'] }, // Fries → Chris + Lina
  { amountCents: 650, memberIds: ['l'] }, // Matcha Latte → Lina
];

describe('splitByItems', () => {
  it('divides each item among its people (shared items split evenly)', () => {
    const splits = splitByItems(MAKI, 0, 0);
    const by = Object.fromEntries(splits.map((s) => [s.memberId, s.amountCents]));
    expect(by).toEqual({ c: 2200, a: 1200, l: 1050 });
    expect(splits.reduce((s, x) => s + x.amountCents, 0)).toBe(4450);
  });

  it('allocates tax + tip in proportion to each person’s order (matches the mockup)', () => {
    const splits = splitByItems(MAKI, 401, 890);
    const by = Object.fromEntries(splits.map((s) => [s.memberId, s.amountCents]));
    // Design review screen: Angela $15.48, Chris $28.38, Lina $13.55.
    expect(by).toEqual({ a: 1548, c: 2838, l: 1355 });
    expect(splits.reduce((s, x) => s + x.amountCents, 0)).toBe(5741);
  });

  it('always reconciles to items + tax + tip, to the cent', () => {
    const splits = splitByItems(
      [
        { amountCents: 1000, memberIds: ['a', 'b', 'c'] },
        { amountCents: 333, memberIds: ['b'] },
      ],
      99,
      50
    );
    expect(splits.reduce((s, x) => s + x.amountCents, 0)).toBe(1000 + 333 + 99 + 50);
  });

  it('omits people who end up owing nothing', () => {
    const splits = splitByItems([{ amountCents: 500, memberIds: ['a'] }], 0, 0);
    expect(splits.map((s) => s.memberId)).toEqual(['a']);
  });

  it('throws when an item has no assignees', () => {
    expect(() => splitByItems([{ amountCents: 500, memberIds: [] }], 0, 0)).toThrow();
  });

  it('splits tax + tip evenly when there is no subtotal to weight by', () => {
    const splits = splitByItems(
      [
        { amountCents: 0, memberIds: ['a'] },
        { amountCents: 0, memberIds: ['b'] },
      ],
      100,
      0
    );
    const by = Object.fromEntries(splits.map((s) => [s.memberId, s.amountCents]));
    expect(by).toEqual({ a: 50, b: 50 });
  });
});
