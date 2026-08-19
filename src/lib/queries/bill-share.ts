import { useMutation, useQuery } from '@tanstack/react-query';

import { useSession } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';

/** Where share links point. Set EXPO_PUBLIC_WEB_URL when the web app deploys. */
const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:8081';

export function billShareUrl(token: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/bill/${token}`;
  }
  return `${WEB_URL}/bill/${token}`;
}

/** One person's line on a shared bill. Names and amounts only. */
export type SharedBillShare = {
  name: string;
  amount_cents: number;
  is_payer: boolean;
};

export type SharedBill = {
  description: string;
  amount_cents: number;
  currency: string;
  expense_date: string;
  /** display name of whoever fronted the bill */
  paid_by: string;
  shares: SharedBillShare[];
};

/**
 * Mint a read-only link for one bill, reusing the live one if it already has
 * a link — sharing twice shouldn't scatter tokens you can never revoke.
 */
export function useCreateBillShare(expenseId: string) {
  const { session } = useSession();

  return useMutation({
    mutationFn: async () => {
      const { data: existing, error: readError } = await supabase
        .from('bill_shares')
        .select('token')
        .eq('expense_id', expenseId)
        .is('revoked_at', null)
        .limit(1)
        .maybeSingle();
      if (readError) throw readError;
      if (existing) return billShareUrl(existing.token);

      const { data, error } = await supabase
        .from('bill_shares')
        .insert({ expense_id: expenseId, created_by: session!.user.id })
        .select('token')
        .single();
      if (error) throw error;
      return billShareUrl(data.token);
    },
  });
}

/**
 * Read a shared bill by token. Runs through a security-definer function, so
 * this works with no session at all — that's what the link is for.
 */
export function useSharedBill(token: string | undefined) {
  return useQuery({
    queryKey: ['shared-bill', token],
    enabled: !!token,
    retry: false,
    queryFn: async (): Promise<SharedBill> => {
      const { data, error } = await supabase.rpc('get_shared_bill', { p_token: token! });
      if (error) throw error;
      if (!data) throw new Error('This link is no longer available');
      return data as unknown as SharedBill;
    },
  });
}
