/**
 * Debt simplification (min cash flow), pure and deterministic.
 *
 * Takes per-member net balances (positive = is owed, negative = owes; they
 * always sum to zero within a group) and produces a minimal set of payments:
 * repeatedly match the largest debtor with the largest creditor. Produces at
 * most n-1 transfers instead of up to n*(n-1)/2 pairwise debts.
 */

export type MemberBalance = { memberId: string; balanceCents: number };
export type Transfer = { fromMemberId: string; toMemberId: string; amountCents: number };

export function simplifyDebts(balances: MemberBalance[]): Transfer[] {
  const byAmountDescThenId = (a: { memberId: string; amount: number }, b: typeof a) =>
    b.amount - a.amount || a.memberId.localeCompare(b.memberId);

  const creditors = balances
    .filter((b) => b.balanceCents > 0)
    .map((b) => ({ memberId: b.memberId, amount: b.balanceCents }))
    .sort(byAmountDescThenId);

  const debtors = balances
    .filter((b) => b.balanceCents < 0)
    .map((b) => ({ memberId: b.memberId, amount: -b.balanceCents }))
    .sort(byAmountDescThenId);

  const owed = creditors.reduce((sum, c) => sum + c.amount, 0);
  const owing = debtors.reduce((sum, d) => sum + d.amount, 0);
  if (owed !== owing) {
    // Group balances always sum to zero; if not, the data is corrupt — say so
    // loudly rather than suggest wrong payments.
    throw new Error(`Balances are inconsistent (owed ${owed} ≠ owing ${owing})`);
  }

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount);
    transfers.push({
      fromMemberId: debtors[i].memberId,
      toMemberId: creditors[j].memberId,
      amountCents: pay,
    });
    debtors[i].amount -= pay;
    creditors[j].amount -= pay;
    if (debtors[i].amount === 0) i++;
    if (creditors[j].amount === 0) j++;
  }
  return transfers;
}
