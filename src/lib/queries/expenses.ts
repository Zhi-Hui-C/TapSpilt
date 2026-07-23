import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';
import type { Split } from '@/lib/split';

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
export function useCreateExpense(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      description: string;
      amountCents: number;
      currency: string;
      paidByMemberId: string;
      splits: Split[];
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
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses', groupId] });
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
      queryClient.invalidateQueries({ queryKey: ['expenses', groupId] });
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
      queryClient.invalidateQueries({ queryKey: ['expenses', groupId] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['activity', groupId] });
    },
  });
}
