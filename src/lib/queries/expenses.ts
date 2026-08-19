import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/lib/auth-context';
import type { Json } from '@/lib/database.types';
import { ensureQuickGroup } from '@/lib/queries/groups';
import { findMemberId, type Person } from '@/lib/quick-group';
import type { ScannedReceipt } from '@/lib/receipt';
import { type Split } from '@/lib/split';
import { supabase } from '@/lib/supabase';

/** Non-deleted expenses for a group, newest first, with their splits. */
export function useExpenses(groupId: string | undefined) {
  return useQuery({
    queryKey: ['expenses', groupId],
    enabled: !!groupId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*, expense_splits(member_id, amount_cents)')
        .eq('group_id', groupId!)
        .is('deleted_at', null)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

/** A single expense with its splits. */
export function useExpense(expenseId: string | undefined) {
  return useQuery({
    queryKey: ['expense', expenseId],
    enabled: !!expenseId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*, expense_splits(member_id, amount_cents)')
        .eq('id', expenseId!)
        .is('deleted_at', null)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

/** Derived balances per member (from the member_balances view). */
export function useBalances(groupId: string | undefined) {
  return useQuery({
    queryKey: ['balances', groupId],
    enabled: !!groupId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('member_balances')
        .select('*')
        .eq('group_id', groupId!);
      if (error) throw error;
      return data;
    },
  });
}

/** Balances across every group I belong to (for the dashboard). */
export function useAllBalances() {
  return useQuery({
    queryKey: ['balances', 'all'],
    queryFn: async () => {
      const { data, error } = await supabase.from('member_balances').select('*');
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Create an expense through the create_expense RPC — the expense and its
 * splits are inserted in ONE transaction, so the database's balance check
 * validates them together.
 */
/** Recent non-deleted expenses across all my groups (for the Home bills feed). */
export function useRecentExpenses() {
  return useQuery({
    queryKey: ['expenses', 'all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('expenses')
        .select(
          'id, group_id, description, amount_cents, currency, expense_date, created_at, group:groups(name, emoji)'
        )
        .is('deleted_at', null)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      description: string;
      amountCents: number;
      currency: string;
      paidByMemberId: string;
      splits: Split[];
      /** optional scanned-receipt breakdown to store on the expense */
      receipt?: ScannedReceipt | null;
    }) => {
      const { data, error } = await supabase.rpc('create_expense', {
        p_group_id: groupId,
        p_description: input.description,
        p_amount_cents: input.amountCents,
        p_currency: input.currency,
        p_paid_by: input.paidByMemberId,
        p_splits: input.splits.map((s) => ({
          member_id: s.memberId,
          amount_cents: s.amountCents,
        })),
      });
      if (error) throw error;

      if (input.receipt && data) {
        // Best-effort: the expense already exists, so don't fail the save if the
        // receipt column isn't there yet (migration not applied).
        const { error: receiptError } = await supabase
          .from('expenses')
          .update({ receipt: input.receipt as unknown as Json })
          .eq('id', data as string);
        if (receiptError) console.warn('Could not save receipt details:', receiptError.message);
      }

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['activity', groupId] });
    },
  });
}

/** Edit an expense via the update_expense RPC (atomic splits replacement). */
export function useUpdateExpense(groupId: string, expenseId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      description: string;
      amountCents: number;
      currency: string;
      paidByMemberId: string;
      splits: Split[];
    }) => {
      const { error } = await supabase.rpc('update_expense', {
        p_expense_id: expenseId,
        p_description: input.description,
        p_amount_cents: input.amountCents,
        p_currency: input.currency,
        p_paid_by: input.paidByMemberId,
        p_splits: input.splits.map((s) => ({
          member_id: s.memberId,
          amount_cents: s.amountCents,
        })),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expense', expenseId] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['activity', groupId] });
    },
  });
}

/** Soft-delete an expense via the delete_expense RPC. */
export function useDeleteExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (expenseId: string) => {
      const { error } = await supabase.rpc('delete_expense', { p_expense_id: expenseId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['activity', groupId] });
    },
  });
}

/**
 * "New bill" flow: create a fresh VISIBLE group and its first expense in one
 * save. The bill starts split across just you (you fronted it) — you add people
 * in the group afterward and re-split via Edit. Returns the new group + expense.
 */
export function useCreateBill() {
  const queryClient = useQueryClient();
  const { session } = useSession();

  return useMutation({
    mutationFn: async (input: {
      /** group name (usually the bill's description / merchant) */
      name: string;
      description: string;
      amountCents: number;
      currency: string;
      receipt?: ScannedReceipt | null;
    }) => {
      const myUserId = session!.user.id;

      const { data: group, error: groupError } = await supabase
        .from('groups')
        .insert({
          name: input.name.trim().slice(0, 80) || 'New bill',
          created_by: myUserId,
          default_currency: input.currency,
        })
        .select('id')
        .single();
      if (groupError) throw groupError;

      // handle_new_group seats the creator as an admin member — find that seat.
      const { data: members, error: membersError } = await supabase
        .from('members')
        .select('id, linked_user_id')
        .eq('group_id', group.id);
      if (membersError) throw membersError;
      const myMemberId = members?.find((m) => m.linked_user_id === myUserId)?.id;
      if (!myMemberId) throw new Error('Could not find your seat in the new group.');

      const { data: expenseId, error: expenseError } = await supabase.rpc('create_expense', {
        p_group_id: group.id,
        p_description: input.description,
        p_amount_cents: input.amountCents,
        p_currency: input.currency,
        p_paid_by: myMemberId,
        p_splits: [{ member_id: myMemberId, amount_cents: input.amountCents }],
      });
      if (expenseError) throw expenseError;

      if (input.receipt && expenseId) {
        const { error: receiptError } = await supabase
          .from('expenses')
          .update({ receipt: input.receipt as unknown as Json })
          .eq('id', expenseId as string);
        if (receiptError) console.warn('Could not save receipt details:', receiptError.message);
      }

      return { groupId: group.id, expenseId: expenseId as string };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
  });
}

/**
 * Seamless "quick bill": materialize the hidden group for these people AND
 * create the expense in a single save. Splits are computed over the picked
 * people, then mapped onto the seats the group ends up with.
 */
export function useCreateQuickBill() {
  const queryClient = useQueryClient();
  const { session } = useSession();

  return useMutation({
    mutationFn: async (input: {
      /** Everyone in the split except me. */
      people: Person[];
      description: string;
      amountCents: number;
      currency: string;
      /** 'me' or a person's key. */
      paidByKey: string;
      /** pre-computed splits keyed by 'me' or a person's key (from the form). */
      splits: { key: string; amountCents: number }[];
      /** optional scanned-receipt breakdown to store on the expense */
      receipt?: ScannedReceipt | null;
    }) => {
      const myUserId = session!.user.id;
      const { groupId, members } = await ensureQuickGroup(myUserId, input.people);

      const myMemberId = members.find((m) => m.linked_user_id === myUserId)?.id;
      if (!myMemberId) throw new Error('Could not find your seat in the group.');

      // Map the form's participant keys onto the seats the group ended up with.
      const seatForKey = (key: string): string | undefined => {
        if (key === 'me') return myMemberId;
        const person = input.people.find((p) => p.key === key);
        return person ? findMemberId(members, person) : undefined;
      };

      const dbSplits = input.splits
        .map((s) => ({ member_id: seatForKey(s.key), amount_cents: s.amountCents }))
        .filter(
          (s): s is { member_id: string; amount_cents: number } =>
            !!s.member_id && s.amount_cents > 0
        );

      const paidByMemberId = seatForKey(input.paidByKey) ?? myMemberId;

      const { data, error } = await supabase.rpc('create_expense', {
        p_group_id: groupId,
        p_description: input.description,
        p_amount_cents: input.amountCents,
        p_currency: input.currency,
        p_paid_by: paidByMemberId,
        p_splits: dbSplits,
      });
      if (error) throw error;

      if (input.receipt && data) {
        // Best-effort (see useCreateExpense): don't fail the save if the receipt
        // column isn't there yet.
        const { error: receiptError } = await supabase
          .from('expenses')
          .update({ receipt: input.receipt as unknown as Json })
          .eq('id', data as string);
        if (receiptError) console.warn('Could not save receipt details:', receiptError.message);
      }

      return { groupId, expenseId: data as string };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}

/**
 * Quick bill with an explicit split. Same materialize-on-save shape as the
 * plain quick bill, but the caller has already decided each person's share —
 * evenly, exact amounts, or per-item — so this hook stays split-method
 * agnostic and only maps picked people onto the seats the group ends up with.
 * Compute-only: the final per-person shares are stored as a normal expense
 * (item assignments, if any, are not persisted).
 */
export function useCreateSplitBill() {
  const queryClient = useQueryClient();
  const { session } = useSession();

  return useMutation({
    mutationFn: async (input: {
      people: Person[];
      description: string;
      currency: string;
      paidByKey: string;
      amountCents: number;
      /** final per-person shares, keyed by 'me' or person.key */
      splits: { memberKey: string; amountCents: number }[];
      /** optional scanned-receipt breakdown to store on the expense */
      receipt?: ScannedReceipt | null;
    }) => {
      const myUserId = session!.user.id;
      const { groupId, members } = await ensureQuickGroup(myUserId, input.people);

      const myMemberId = members.find((m) => m.linked_user_id === myUserId)?.id;
      if (!myMemberId) throw new Error('Could not find your seat in the group.');

      function memberIdForKey(key: string): string | undefined {
        if (key === 'me') return myMemberId;
        const person = input.people.find((p) => p.key === key);
        return person ? findMemberId(members, person) : undefined;
      }

      const splits = input.splits
        .map((s) => ({ memberId: memberIdForKey(s.memberKey), amountCents: s.amountCents }))
        .filter((s): s is { memberId: string; amountCents: number } => !!s.memberId);
      if (splits.length === 0) throw new Error('Could not match anyone to a seat in the group.');

      const amountCents = input.amountCents;
      const paidByMemberId = memberIdForKey(input.paidByKey) ?? myMemberId;

      const { data, error } = await supabase.rpc('create_expense', {
        p_group_id: groupId,
        p_description: input.description,
        p_amount_cents: amountCents,
        p_currency: input.currency,
        p_paid_by: paidByMemberId,
        p_splits: splits.map((s) => ({ member_id: s.memberId, amount_cents: s.amountCents })),
      });
      if (error) throw error;

      if (input.receipt && data) {
        // Best-effort: the expense already exists, so don't fail the save if
        // the receipt column isn't there yet (migration not applied).
        const { error: receiptError } = await supabase
          .from('expenses')
          .update({ receipt: input.receipt as unknown as Json })
          .eq('id', data as string);
        if (receiptError) console.warn('Could not save receipt details:', receiptError.message);
      }

      return { groupId, expenseId: data as string };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
      queryClient.invalidateQueries({ queryKey: ['activity'] });
    },
  });
}
