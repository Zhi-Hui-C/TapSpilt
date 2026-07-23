import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

/** Settlement history for a group, newest first. */
export function useSettlements(groupId: string | undefined) {
  return useQuery({
    queryKey: ['settlements', groupId],
    enabled: !!groupId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('settlements')
        .select('*')
        .eq('group_id', groupId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

/** Record a payment between two members via the create_settlement RPC. */
export function useCreateSettlement(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      fromMemberId: string;
      toMemberId: string;
      amountCents: number;
      currency: string;
      note?: string;
    }) => {
      const { data, error } = await supabase.rpc('create_settlement', {
        p_group_id: groupId,
        p_from_member: input.fromMemberId,
        p_to_member: input.toMemberId,
        p_amount_cents: input.amountCents,
        p_currency: input.currency,
        p_note: input.note,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settlements', groupId] });
      queryClient.invalidateQueries({ queryKey: ['balances', groupId] });
      queryClient.invalidateQueries({ queryKey: ['activity', groupId] });
    },
  });
}
