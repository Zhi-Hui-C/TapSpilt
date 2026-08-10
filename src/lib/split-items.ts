/**
 * Itemized split math. Pure functions, integer cents only.
 *
 * The "who had what" flow: each item's price is divided equally among the
 * people who shared it, then tax + tip are allocated in proportion to how much
 * each person's items came to (matches the "split by how much each person
 * ordered" rule in the design).
 *
 * INVARIANT (same as split.ts / the database constraint): the returned splits
 * sum EXACTLY to (sum of item prices) + tax + tip.
 */
import { splitEqually, type Split } from '@/lib/split';

export type AssignedItem = {
  /** whole item price in cents (>= 0) */
  amountCents: number;
  /** member ids who shared this item — must be non-empty */
  memberIds: string[];
};

export function splitByItems(items: AssignedItem[], taxCents: number, tipCents: number): Split[] {
  const subtotalByMember = new Map<string, number>();
  const order: string[] = []; // first-seen order → deterministic output

  for (const item of items) {
    if (item.memberIds.length === 0) {
      throw new Error('Every item must be assigned to at least one person');
    }
    for (const id of item.memberIds) {
      if (!subtotalByMember.has(id)) {
        subtotalByMember.set(id, 0);
        order.push(id);
      }
    }
    if (item.amountCents <= 0) continue; // comped/free line: nothing to divide
    for (const share of splitEqually(item.amountCents, item.memberIds)) {
      subtotalByMember.set(
        share.memberId,
        (subtotalByMember.get(share.memberId) ?? 0) + share.amountCents
      );
    }
  }

  const subtotal = [...subtotalByMember.values()].reduce((a, b) => a + b, 0);
  const extra = taxCents + tipCents;
  const extraByMember = allocateProportional(
    order.map((id) => ({ key: id, weight: subtotalByMember.get(id) ?? 0 })),
    extra,
    subtotal
  );

  return order
    .map((id) => ({
      memberId: id,
      amountCents: (subtotalByMember.get(id) ?? 0) + (extraByMember.get(id) ?? 0),
    }))
    .filter((s) => s.amountCents > 0); // people who owe nothing drop out
}

/**
 * Distribute `amount` cents across weighted buckets using the largest-remainder
 * method, so the pennies always sum back to `amount`. With no weight to go on
 * (subtotal is 0), split evenly instead.
 */
function allocateProportional(
  buckets: { key: string; weight: number }[],
  amount: number,
  totalWeight: number
): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of buckets) out.set(b.key, 0);
  if (amount <= 0 || buckets.length === 0) return out;

  if (totalWeight <= 0) {
    for (const s of splitEqually(
      amount,
      buckets.map((b) => b.key)
    )) {
      out.set(s.memberId, s.amountCents);
    }
    return out;
  }

  const parts = buckets.map((b) => {
    const exact = (amount * b.weight) / totalWeight;
    const floor = Math.floor(exact);
    return { key: b.key, floor, remainder: exact - floor };
  });
  for (const p of parts) out.set(p.key, p.floor);

  let leftover = amount - parts.reduce((a, p) => a + p.floor, 0);
  const byRemainder = [...parts].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; leftover > 0; i++, leftover--) {
    const k = byRemainder[i % byRemainder.length].key;
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}
