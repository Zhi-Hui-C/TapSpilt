-- Fix: creating a group via the API failed with an RLS violation.
--
-- The app inserts a group with `return=representation` (INSERT ... RETURNING).
-- Postgres requires the returned row to pass the SELECT policy, but our
-- auto-seat trigger (which makes the creator a member) runs AFTER the
-- RETURNING check — so the creator couldn't "see" the group they just made.
--
-- Fix: creators can always read their own groups, member or not.
drop policy "groups: members read" on public.groups;

create policy "groups: members read" on public.groups
  for select to authenticated
  using (public.is_group_member(id) or created_by = (select auth.uid()));
