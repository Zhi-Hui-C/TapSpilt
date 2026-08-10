/**
 * Per-bill "settled" status, DERIVED from live member balances.
 *
 * The ledger records settlements net ("A paid B $20"), never against a
 * specific bill — and Settle-up pays down *simplified* debts, so a recorded
 * payment often isn't even between the two people on a given bill. That means
 * we can't honestly say "this exact bill was paid off."
 *
 * What balances CAN tell us is whether a person is *square with the group*:
 * they owe nothing net. So a non-payer's share reads "settled" once their net
 * balance is >= 0. Coarse but honest — and it flips back to "owing" if a later
 * expense puts them in the red again. (That flip is exactly why derived status
 * can't hard-lock a bill.)
 */

export type Share = { memberId: string; amountCents: number };

export type SettleState = 'paid' | 'settled' | 'owing';

/** A member owes nothing net (square, or is owed) → treated as settled. */
export function isSquare(netCents: number | undefined): boolean {
  return (netCents ?? 0) >= 0;
}

/** How one share reads on a bill, given who paid and everyone's live balance. */
export function shareState(
  share: Share,
  paidByMemberId: string,
  netByMember: Record<string, number>
): SettleState {
  if (share.memberId === paidByMemberId) return 'paid';
  if (share.amountCents <= 0) return 'settled'; // owes nothing on this bill
  return isSquare(netByMember[share.memberId]) ? 'settled' : 'owing';
}

export type BillStatus = {
  /** non-payer participants with a positive share */
  owers: number;
  /** how many of those are square */
  settled: number;
  /** every ower is square (and there's at least one ower) */
  allSettled: boolean;
};

/** Roll the per-share states up into a single status for the whole bill. */
export function billStatus(
  shares: Share[],
  paidByMemberId: string,
  netByMember: Record<string, number>
): BillStatus {
  const owers = shares.filter((s) => s.memberId !== paidByMemberId && s.amountCents > 0);
  const settled = owers.filter((s) => isSquare(netByMember[s.memberId])).length;
  return {
    owers: owers.length,
    settled,
    allSettled: owers.length > 0 && settled === owers.length,
  };
}

/**
 * The whole group is square when nobody is in the red. Balances sum to zero
 * within a group, so "nobody owes" is equivalent to "everybody is exactly 0".
 */
export function groupSettled(nets: number[]): boolean {
  return nets.length > 0 && nets.every((n) => n === 0);
}
