import { useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

/** Recent activity across all my groups (RLS filters server-side). */
export function useActivity() {
  return useQuery({
    queryKey: ['activity', 'all'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('activity')
        .select('*, group:groups(name, emoji), actor_profile:profiles(display_name)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });
}
