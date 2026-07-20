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
      queryClient.invalidateQueries({ queryKey: ['balances', groupId] });
      queryClient.invalidateQueries({ queryKey: ['activity', groupId] });
    },
  });
}
