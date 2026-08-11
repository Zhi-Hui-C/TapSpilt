-- ============================================================================
-- Host vs guest permissions
--
-- The group's HOST (its admin — the creator, or whoever the app promotes) owns
-- the ledger: they edit/delete expenses, record settlements, and manage seats.
-- A GUEST (someone who claimed a seat) can still VIEW everything and ADD their
-- own expenses, but cannot rewrite the ledger — they settle up by paying the
-- real person externally, and the host records that payment once it lands.
--
-- The write RPCs (create_expense, update_expense, delete_expense,
-- create_settlement) are SECURITY INVOKER, so these table policies govern them.
-- claim_invite / get_invite_preview are SECURITY DEFINER, so tightening the
-- members policies below does NOT break a guest joining.
-- ============================================================================

-- Helper: is the current user an ADMIN (host) of this group?
create function public.is_group_admin(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.group_id = gid
      and m.linked_user_id = (select auth.uid())
      and m.role = 'admin'
  );
$$;

grant execute on function public.is_group_admin to authenticated;

-- ---------------------------------------------------------------------------
-- expenses: members may still ADD (insert policy unchanged), but only the host
-- may edit or delete. delete_expense soft-deletes via UPDATE, so the update
-- policy covers both editing and deleting.
-- ---------------------------------------------------------------------------
drop policy if exists "expenses: members update" on public.expenses;
create policy "expenses: admin update" on public.expenses
  for update to authenticated
  using (public.is_group_admin(group_id));

drop policy if exists "expenses: members delete" on public.expenses;
create policy "expenses: admin delete" on public.expenses
  for delete to authenticated
  using (public.is_group_admin(group_id));

-- expense_splits: creating splits (create_expense) still rides the members
-- insert policy; only the host may change or remove existing splits.
drop policy if exists "splits: members update" on public.expense_splits;
create policy "splits: admin update" on public.expense_splits
  for update to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = expense_id and public.is_group_admin(e.group_id)
  ));

drop policy if exists "splits: members delete" on public.expense_splits;
create policy "splits: admin delete" on public.expense_splits
  for delete to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = expense_id and public.is_group_admin(e.group_id)
  ));

-- ---------------------------------------------------------------------------
-- settlements: the host may record ANY payment; everyone else may only confirm
-- money paid TO their own seat ("mark as received"). A debtor can't mark their
-- own debt paid — they pay externally, and whoever was owed confirms receipt.
-- This keeps settle-up working when the person owed is a guest, not the host.
-- ---------------------------------------------------------------------------
drop policy if exists "settlements: members create as self" on public.settlements;
create policy "settlements: host or receiver create" on public.settlements
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      public.is_group_admin(group_id)
      or exists (
        select 1 from public.members m
        where m.id = to_member and m.linked_user_id = (select auth.uid())
      )
    )
  );

-- ---------------------------------------------------------------------------
-- members: managing seats (add / rename / remove) is host-only. Joining via an
-- invite still works — claim_invite is security definer and bypasses RLS.
-- ---------------------------------------------------------------------------
drop policy if exists "members: members add" on public.members;
create policy "members: admin add" on public.members
  for insert to authenticated
  with check (public.is_group_admin(group_id));

drop policy if exists "members: members update" on public.members;
create policy "members: admin update" on public.members
  for update to authenticated
  using (public.is_group_admin(group_id));

drop policy if exists "members: members remove" on public.members;
create policy "members: admin remove" on public.members
  for delete to authenticated
  using (public.is_group_admin(group_id));
