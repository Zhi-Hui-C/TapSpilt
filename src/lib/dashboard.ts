/**
 * Global dashboard: aggregate "who owes me / whom do I owe" across all groups.
 *
 * Within each group we run simplifyDebts on the group's balances and keep the
 * transfers that involve me. Counterparties with accounts are merged across
 * groups by user id; phantom members (no account) stay per-seat since "Bob"
 * in one group may not be "Bob" in another.
 */
import { simplifyDebts } from '@/lib/simplify';

type GroupInput = {
  id: string;
  name: string;
  default_currency: string;
  members: { id: string; display_name: string; linked_user_id: string | null }[];
};

type BalanceInput = {
  member_id: string | null;
  group_id: string | null;
  balance_cents: number | null;
};

export type DashboardRow = {
  /** linked user id, or seat id for phantoms */
  key: string;
  name: string;
  /** positive = they owe me; negative = I owe them */
  netCents: number;
  groupNames: string[];
  /** ids of the groups this balance spans (for navigation) */
  groupIds: string[];
};

export type Dashboard = {
  owedToMeCents: number;
  iOweCents: number; // positive number
  currency: string;
  rows: DashboardRow[];
};

export function computeDashboard(
  myUserId: string,
  groups: GroupInput[],
  balances: BalanceInput[]
): Dashboard {
  const rowsByKey = new Map<string, DashboardRow>();

  for (const group of groups) {
    const mySeat = group.members.find((m) => m.linked_user_id === myUserId);
    if (!mySeat) continue;

    const groupBalances = balances
      .filter((b) => b.group_id === group.id && b.member_id)
      .map((b) => ({ memberId: b.member_id!, balanceCents: b.balance_cents ?? 0 }));
    if (groupBalances.length === 0) continue;

    let transfers;
    try {
      transfers = simplifyDebts(groupBalances);
    } catch {
      continue; // inconsistent group data — skip rather than mislead
    }

    for (const t of transfers) {
      let counterpartId: string;
      let direction: 1 | -1;
      if (t.fromMemberId === mySeat.id) {
        counterpartId = t.toMemberId;
        direction = -1; // I owe them
      } else if (t.toMemberId === mySeat.id) {
        counterpartId = t.fromMemberId;
        direction = 1; // they owe me
      } else {
        continue;
      }

      const seat = group.members.find((m) => m.id === counterpartId);
      if (!seat) continue;
      const key = seat.linked_user_id ?? `seat:${seat.id}`;
      const existing = rowsByKey.get(key);
      if (existing) {
        existing.netCents += direction * t.amountCents;
        if (!existing.groupNames.includes(group.name)) existing.groupNames.push(group.name);
        if (!existing.groupIds.includes(group.id)) existing.groupIds.push(group.id);
      } else {
        rowsByKey.set(key, {
          key,
          name: seat.display_name,
          netCents: direction * t.amountCents,
          groupNames: [group.name],
          groupIds: [group.id],
        });
      }
    }
  }

  const rows = [...rowsByKey.values()]
    .filter((r) => r.netCents !== 0)
    .sort((a, b) => Math.abs(b.netCents) - Math.abs(a.netCents));

  return {
    owedToMeCents: rows.filter((r) => r.netCents > 0).reduce((s, r) => s + r.netCents, 0),
    iOweCents: rows.filter((r) => r.netCents < 0).reduce((s, r) => s - r.netCents, 0),
    currency: groups[0]?.default_currency ?? 'USD',
    rows,
  };
}
