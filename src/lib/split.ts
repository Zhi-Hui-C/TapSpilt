/**
 * Split math. Pure functions, integer cents only.
 *
 * INVARIANT (matches the database constraint): the returned splits always sum
 * EXACTLY to totalCents. Leftover cents from division are distributed
 * deterministically so the same inputs always produce the same splits.
 */

export type Split = { memberId: string; amountCents: number };

/** Equal split: leftover cents go to the earliest members in the given order. */
export function splitEqually(totalCents: number, memberIds: string[]): Split[] {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    throw new Error('Amount must be a positive whole number of cents');
  }
  if (memberIds.length === 0) {
    throw new Error('At least one person must be included in the split');
  }
  const n = memberIds.length;
  const base = Math.floor(totalCents / n);
  const remainder = totalCents - base * n;
  return memberIds.map((memberId, i) => ({
    memberId,
    amountCents: base + (i < remainder ? 1 : 0),
  }));
}

/**
 * Percent split using the largest-remainder method: floor everyone's raw
 * share, then hand out leftover cents to the largest fractional parts first
 * (ties broken by input order).
 */
export function splitByPercent(
  totalCents: number,
  entries: { memberId: string; percent: number }[]
): Split[] {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    throw new Error('Amount must be a positive whole number of cents');
  }
  if (entries.length === 0) {
    throw new Error('At least one person must be included in the split');
  }
  const totalPercent = entries.reduce((sum, e) => sum + e.percent, 0);
  if (Math.abs(totalPercent - 100) > 1e-6) {
    throw new Error(`Percentages must add up to 100 (currently ${totalPercent})`);
  }
  if (entries.some((e) => e.percent < 0)) {
    throw new Error('Percentages cannot be negative');
  }

  const raw = entries.map((e) => (totalCents * e.percent) / 100);
  const floors = raw.map(Math.floor);
  let leftover = totalCents - floors.reduce((sum, f) => sum + f, 0);

  // Rank by fractional part, largest first; stable on ties (input order).
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);

  const result = entries.map((e, i) => ({ memberId: e.memberId, amountCents: floors[i] }));
  for (const { index } of order) {
    if (leftover === 0) break;
    result[index].amountCents += 1;
    leftover -= 1;
  }
  return result;
}

/** Exact split: amounts are user-provided; this validates they add up. */
export function splitExact(totalCents: number, entries: Split[]): Split[] {
  if (entries.length === 0) {
    throw new Error('At least one person must be included in the split');
  }
  if (entries.some((e) => !Number.isInteger(e.amountCents) || e.amountCents < 0)) {
    throw new Error('Each share must be zero or a positive amount');
  }
  const sum = entries.reduce((acc, e) => acc + e.amountCents, 0);
  if (sum !== totalCents) {
    throw new Error(
      `Shares add up to ${(sum / 100).toFixed(2)} but the total is ${(totalCents / 100).toFixed(2)}`
    );
  }
  return entries;
}
