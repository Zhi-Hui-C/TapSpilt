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
  /** counterparties I have an OPEN balance with (net !== 0). */
  rows: DashboardRow[];
  /** everyone I share a group with, INCLUDING settled friends (net 0). */
  people: DashboardRow[];
};

export function computeDashboard(
  myUserId: string,
  groups: GroupInput[],
  balances: BalanceInput[]
): Dashboard {
  const rowsByKey = new Map<string, DashboardRow>();

  // Find or create a counterparty row, remembering which groups we share.
  function touch(
    group: GroupInput,
    member: { id: string; display_name: string; linked_user_id: string | null }
  ): DashboardRow {
    const key = member.linked_user_id ?? `seat:${member.id}`;
    let row = rowsByKey.get(key);
    if (!row) {
      row = { key, name: member.display_name, netCents: 0, groupNames: [], groupIds: [] };
      rowsByKey.set(key, row);
    }
    if (!row.groupNames.includes(group.name)) row.groupNames.push(group.name);
    if (!row.groupIds.includes(group.id)) row.groupIds.push(group.id);
    return row;
  }

  for (const group of groups) {
    const mySeat = group.members.find((m) => m.linked_user_id === myUserId);
    if (!mySeat) continue;

    // Everyone else in the group is a friend — even once we've settled up.
    for (const member of group.members) {
      if (member.id === mySeat.id) continue;
      touch(group, member);
    }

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
      touch(group, seat).netCents += direction * t.amountCents;
    }
  }

  // Open balances first (largest owed/owing), then settled friends alphabetically.
  const people = [...rowsByKey.values()].sort((a, b) => {
    const byAmount = Math.abs(b.netCents) - Math.abs(a.netCents);
    return byAmount !== 0 ? byAmount : a.name.localeCompare(b.name);
  });
  const rows = people.filter((r) => r.netCents !== 0);

  return {
    owedToMeCents: rows.filter((r) => r.netCents > 0).reduce((s, r) => s + r.netCents, 0),
    iOweCents: rows.filter((r) => r.netCents < 0).reduce((s, r) => s - r.netCents, 0),
    currency: groups[0]?.default_currency ?? 'USD',
    rows,
    people,
  };
}
