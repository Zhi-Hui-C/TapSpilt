import { describe, expect, it } from 'vitest';

import { billStatus, groupSettled, isSquare, shareState } from './bill-status';

describe('isSquare', () => {
  it('is true when owed money or exactly even', () => {
    expect(isSquare(5)).toBe(true);
    expect(isSquare(0)).toBe(true);
  });
  it('is false when in the red', () => {
    expect(isSquare(-1)).toBe(false);
    expect(isSquare(-500)).toBe(false);
  });
  it('treats a missing balance as square (owes nothing recorded)', () => {
    expect(isSquare(undefined)).toBe(true);
  });
});

describe('shareState', () => {
  const paidBy = 'alex';
  const nets = { alex: 1600, sam: -1600, lina: 0 };

  it('marks the payer as paid', () => {
    expect(shareState({ memberId: 'alex', amountCents: 1600 }, paidBy, nets)).toBe('paid');
  });

  it('marks an ower who is in the red as owing', () => {
    expect(shareState({ memberId: 'sam', amountCents: 1600 }, paidBy, nets)).toBe('owing');
  });

  it('marks an ower who is square as settled', () => {
    expect(shareState({ memberId: 'lina', amountCents: 800 }, paidBy, nets)).toBe('settled');
  });

  it('marks a zero share as settled regardless of balance', () => {
    expect(shareState({ memberId: 'sam', amountCents: 0 }, paidBy, nets)).toBe('settled');
  });
});

describe('billStatus', () => {
  const paidBy = 'alex';
  const shares = [
    { memberId: 'alex', amountCents: 1600 }, // payer
    { memberId: 'sam', amountCents: 1600 },
    { memberId: 'lina', amountCents: 1600 },
  ];

  it('counts only non-payer owers', () => {
    const s = billStatus(shares, paidBy, { alex: 3200, sam: -1600, lina: -1600 });
    expect(s.owers).toBe(2);
    expect(s.settled).toBe(0);
    expect(s.allSettled).toBe(false);
  });

  it('is partially settled when some owers are square', () => {
    const s = billStatus(shares, paidBy, { alex: 1600, sam: -1600, lina: 0 });
    expect(s.owers).toBe(2);
    expect(s.settled).toBe(1);
    expect(s.allSettled).toBe(false);
  });

  it('is allSettled when every ower is square', () => {
    const s = billStatus(shares, paidBy, { alex: 0, sam: 0, lina: 0 });
    expect(s.allSettled).toBe(true);
  });

  it('is never allSettled for a solo bill (no owers)', () => {
    const solo = billStatus([{ memberId: 'alex', amountCents: 1000 }], paidBy, { alex: 0 });
    expect(solo.owers).toBe(0);
    expect(solo.allSettled).toBe(false);
  });
});

describe('groupSettled', () => {
  it('is true when everyone is at zero', () => {
    expect(groupSettled([0, 0, 0])).toBe(true);
  });
  it('is false when anyone is off zero', () => {
    expect(groupSettled([1600, -1600, 0])).toBe(false);
  });
  it('is false for an empty group', () => {
    expect(groupSettled([])).toBe(false);
  });
});
