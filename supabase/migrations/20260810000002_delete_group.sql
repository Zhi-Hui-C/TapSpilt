-- ============================================================================
-- delete_group: safely delete a group and everything in it.
--
-- A plain "DELETE FROM groups" cascades to members, but expenses.paid_by,
-- expense_splits.member_id, and settlements.from/to_member all reference
-- members with NO cascade — so the member deletes trip those FKs and the whole
-- delete errors out (which is why groups WITH history couldn't be deleted).
--
-- This removes the children in dependency order first, then the members, then
-- the group. SECURITY DEFINER so it can clear settlements (which have no client
-- delete policy) and isn't subject to per-table RLS. Guarded to the group's
-- creator or an admin.
-- ============================================================================
create function public.delete_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not exists (
    select 1 from public.groups g
    where g.id = p_group_id and g.created_by = v_uid
  ) and not exists (
    select 1 from public.members m
    where m.group_id = p_group_id and m.linked_user_id = v_uid and m.role = 'admin'
  ) then
    raise exception 'Only the group owner can delete this group';
  end if;

  delete from public.settlements where group_id = p_group_id;
  delete from public.expense_splits
    where expense_id in (select id from public.expenses where group_id = p_group_id);
  delete from public.expenses where group_id = p_group_id;
  delete from public.invites where group_id = p_group_id;
  delete from public.activity where group_id = p_group_id;
  delete from public.members where group_id = p_group_id;
  delete from public.groups where id = p_group_id;
end;
$$;

grant execute on function public.delete_group to authenticated;
