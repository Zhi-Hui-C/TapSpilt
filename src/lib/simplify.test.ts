import { describe, expect, it } from 'vitest';

import { simplifyDebts, type MemberBalance, type Transfer } from './simplify';

function applyTransfers(balances: MemberBalance[], transfers: Transfer[]) {
  const net = new Map(balances.map((b) => [b.memberId, b.balanceCents]));
  for (const t of transfers) {
    // paying reduces your debt (raises your balance); receiving lowers what you're owed
    net.set(t.fromMemberId, (net.get(t.fromMemberId) ?? 0) + t.amountCents);
    net.set(t.toMemberId, (net.get(t.toMemberId) ?? 0) - t.amountCents);
  }
  return net;
}

function makeRng(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

describe('simplifyDebts', () => {
  it('handles the simple two-person case', () => {
    expect(
      simplifyDebts([
        { memberId: 'alice', balanceCents: 500 },
        { memberId: 'bob', balanceCents: -500 },
      ])
    ).toEqual([{ fromMemberId: 'bob', toMemberId: 'alice', amountCents: 500 }]);
  });

  it('collapses a chain: A owes B owes C', () => {
    // A -100, B 0 (owed 100, owes 100), C +100 → one payment A→C
    const transfers = simplifyDebts([
      { memberId: 'a', balanceCents: -100 },
      { memberId: 'b', balanceCents: 0 },
      { memberId: 'c', balanceCents: 100 },
    ]);
    expect(transfers).toEqual([{ fromMemberId: 'a', toMemberId: 'c', amountCents: 100 }]);
  });

  it('settles everyone with at most n-1 transfers', () => {
    const balances = [
      { memberId: 'a', balanceCents: 700 },
      { memberId: 'b', balanceCents: -300 },
      { memberId: 'c', balanceCents: -250 },
      { memberId: 'd', balanceCents: -150 },
    ];
    const transfers = simplifyDebts(balances);
    expect(transfers.length).toBeLessThanOrEqual(balances.length - 1);
    const net = applyTransfers(balances, transfers);
    for (const [, v] of net) expect(v).toBe(0);
  });

  it('returns no transfers when everyone is settled', () => {
    expect(
      simplifyDebts([
        { memberId: 'a', balanceCents: 0 },
        { memberId: 'b', balanceCents: 0 },
      ])
    ).toEqual([]);
  });

  it('is deterministic (ties broken by member id)', () => {
    const balances = [
      { memberId: 'z', balanceCents: -500 },
      { memberId: 'a', balanceCents: 250 },
      { memberId: 'b', balanceCents: 250 },
    ];
    expect(simplifyDebts(balances)).toEqual(simplifyDebts([...balances].reverse()));
  });

  it('rejects inconsistent balances', () => {
    expect(() =>
      simplifyDebts([
        { memberId: 'a', balanceCents: 100 },
        { memberId: 'b', balanceCents: -50 },
      ])
    ).toThrow(/inconsistent/);
  });

  it('PROPERTY: everyone nets to zero, ≤ n-1 transfers (3000 random groups)', () => {
    const rng = makeRng(2026);
    for (let iter = 0; iter < 3000; iter++) {
      const n = Math.floor(rng() * 12) + 2;
      const balances: MemberBalance[] = [];
      let running = 0;
      for (let k = 0; k < n - 1; k++) {
        const v = Math.floor(rng() * 200_001) - 100_000;
        balances.push({ memberId: `m${k}`, balanceCents: v });
        running += v;
      }
      balances.push({ memberId: `m${n - 1}`, balanceCents: -running });

      const transfers = simplifyDebts(balances);
      expect(transfers.length).toBeLessThanOrEqual(n - 1);
      for (const t of transfers) expect(t.amountCents).toBeGreaterThan(0);
      const net = applyTransfers(balances, transfers);
      for (const [, v] of net) expect(v).toBe(0);
    }
  });
});
