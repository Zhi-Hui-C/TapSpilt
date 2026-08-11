import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession } from '@/lib/auth-context';
import { findQuickGroup, quickGroupName, type MemberLike, type Person } from '@/lib/quick-group';
import { supabase } from '@/lib/supabase';

/** All groups the signed-in user belongs to (RLS filters server-side). */
export function useGroups() {
  return useQuery({
    queryKey: ['groups'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('groups')
        .select('*, members(id, display_name, linked_user_id, role)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

/** One group with its members. */
export function useGroup(groupId: string | undefined) {
  return useQuery({
    queryKey: ['group', groupId],
    enabled: !!groupId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('groups')
        .select(
          '*, members(id, display_name, linked_user_id, role, joined_at, profile:profiles(venmo_username, paypal_username, cashapp_cashtag))'
        )
        .eq('id', groupId!)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateGroup() {
  const queryClient = useQueryClient();
  const { session } = useSession();

  return useMutation({
    mutationFn: async (input: { name: string; emoji?: string; defaultCurrency?: string }) => {
      const { data, error } = await supabase
        .from('groups')
        .insert({
          name: input.name,
          emoji: input.emoji || null,
          default_currency: input.defaultCurrency ?? 'USD',
          created_by: session!.user.id,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    },
  });
}

/**
 * Delete a group and everything in it — members, expenses, splits, settlements
 * all cascade. Restricted to the group's creator by RLS ("groups: creator
 * delete"), so this fails for anyone who merely joined.
 */
export function useDeleteGroup() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (groupId: string) => {
      // Goes through delete_group() (SECURITY DEFINER) because a plain cascade
      // from groups trips the member-referencing FKs on expenses/settlements.
      const { error } = await supabase.rpc('delete_group', { p_group_id: groupId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
  });
}

/**
 * Quick expenses: find the hidden group for exactly these people, or create
 * one (with phantom seats for people who have no account). Returns the group
 * id plus its materialized members, so a caller can map picked people → seats
 * and build splits in the same save.
 */
export async function ensureQuickGroup(
  myUserId: string,
  people: Person[]
): Promise<{ groupId: string; members: MemberLike[] }> {
  // fresh read: another device may have created a matching group
  const { data: groups, error } = await supabase
    .from('groups')
    .select('id, is_hidden, members(id, display_name, linked_user_id)');
  if (error) throw error;

  let groupId = findQuickGroup(groups ?? [], myUserId, people);
  if (!groupId) {
    const { data: group, error: groupError } = await supabase
      .from('groups')
      .insert({ name: quickGroupName(people), is_hidden: true, created_by: myUserId })
      .select('id')
      .single();
    if (groupError) throw groupError;
    const newGroupId = group.id;

    const { error: membersError } = await supabase
      .from('members')
      .insert(
        people.map((p) => ({ group_id: newGroupId, display_name: p.name, linked_user_id: p.userId }))
      );
    if (membersError) throw membersError;
    groupId = newGroupId;
  }

  const { data: members, error: memberError } = await supabase
    .from('members')
    .select('id, display_name, linked_user_id')
    .eq('group_id', groupId);
  if (memberError) throw memberError;

  return { groupId, members: members ?? [] };
}

/**
 * Remove a member from a group. Fails (by design) when the member is part of
 * any expense or settlement — the database's foreign keys protect history.
 */
export function useRemoveMember(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (memberId: string) => {
      const { error } = await supabase.from('members').delete().eq('id', memberId);
      if (error) {
        // 23503 = foreign key violation: the member has financial history
        if (error.code === '23503') {
          throw new Error(
            'This member is part of recorded expenses. Settle up and delete their expenses first.'
          );
        }
        throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
    },
  });
}

/** Quickly add N unnamed placeholder seats ("Guest 1", "Guest 2", …). */
export function useAddSeats(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (count: number) => {
      const { error } = await supabase.rpc('add_seats', {
        p_group_id: groupId,
        p_count: count,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    },
  });
}

/** Add a phantom member (a seat with no linked account) to a group. */
export function useAddMember(groupId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { displayName: string }) => {
      const { data, error } = await supabase
        .from('members')
        .insert({ group_id: groupId, display_name: input.displayName })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    },
  });
}
