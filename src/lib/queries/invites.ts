import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';

/** Where invite links point. Set EXPO_PUBLIC_WEB_URL when the web app deploys. */
const WEB_URL = process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:8081';

export function inviteUrl(token: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/join/${token}`;
  }
  return `${WEB_URL}/join/${token}`;
}

/**
 * Create an invite. Pass memberId to offer a specific phantom seat
 * (single-use); omit for a generic multi-use group link.
 */
export function useCreateInvite(groupId: string) {
  const { session } = useSession();

  return useMutation({
    mutationFn: async (input: { memberId?: string }) => {
      const { data, error } = await supabase
        .from('invites')
        .insert({
          group_id: groupId,
          member_id: input.memberId ?? null,
          invited_by: session!.user.id,
        })
        .select('token')
        .single();
      if (error) throw error;
      return inviteUrl(data.token);
    },
  });
}

export function useInvitePreview(token: string | undefined) {
  return useQuery({
    queryKey: ['invite-preview', token],
    enabled: !!token,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_invite_preview', { p_token: token! });
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('This invite is invalid or has expired');
      return data[0];
    },
  });
}

/** Open (unclaimed) seats for an invite, with what each currently owes. */
export function useInviteSeats(token: string | undefined) {
  return useQuery({
    queryKey: ['invite-seats', token],
    enabled: !!token,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_invite_seats', { p_token: token! });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useClaimInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      token,
      displayName,
      memberId,
    }: {
      token: string;
      displayName?: string;
      memberId?: string;
    }) => {
      const { data, error } = await supabase.rpc('claim_invite', {
        p_token: token,
        p_display_name: displayName?.trim() || undefined,
        p_member_id: memberId ?? undefined,
      });
      if (error) throw error;
      return data; // group id
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
    },
  });
}
