import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';

export function useMyProfile() {
  const { session } = useSession();
  return useQuery({
    queryKey: ['profile', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session!.user.id)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Change my display name — updates my profile AND every group seat linked to me,
 * so the new name shows everywhere.
 */
export function useUpdateDisplayName() {
  const { session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (name: string) => {
      const uid = session!.user.id;
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ display_name: name })
        .eq('id', uid);
      if (profileError) throw profileError;

      const { error: memberError } = await supabase
        .from('members')
        .update({ display_name: name })
        .eq('linked_user_id', uid);
      if (memberError) throw memberError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['group'] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
    },
  });
}

export function useUpdateMyProfile() {
  const { session } = useSession();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      display_name?: string;
      venmo_username?: string | null;
      paypal_username?: string | null;
      cashapp_cashtag?: string | null;
    }) => {
      const { error } = await supabase
        .from('profiles')
        .update(input)
        .eq('id', session!.user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      // display names / handles are embedded in group queries too
      queryClient.invalidateQueries({ queryKey: ['group'] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    },
  });
}
