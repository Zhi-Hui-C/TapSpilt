-- Read-only share links for a single bill.
--
-- Deliberately NOT an invite. An invite grants participation: the claimer
-- joins the group and can then add expenses. A bill share grants nothing —
-- it renders one expense's split, to whoever holds the secret token, and
-- exposes only display names and amounts. No user ids, no emails, no writes.

create table public.bill_shares (
  id         uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses (id) on delete cascade,
  token      uuid not null unique default gen_random_uuid(),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index bill_shares_expense_idx on public.bill_shares (expense_id);

alter table public.bill_shares enable row level security;

-- Only people already in the bill's group can mint or manage a link for it.
create policy "bill_shares: group members read" on public.bill_shares
  for select using (
    public.is_group_member((select e.group_id from public.expenses e where e.id = expense_id))
  );

create policy "bill_shares: group members create" on public.bill_shares
  for insert with check (
    created_by = (select auth.uid())
    and public.is_group_member((select e.group_id from public.expenses e where e.id = expense_id))
  );

-- Revoking is an update (set revoked_at); same membership requirement.
create policy "bill_shares: group members update" on public.bill_shares
  for update using (
    public.is_group_member((select e.group_id from public.expenses e where e.id = expense_id))
  );

-- ---------------------------------------------------------------------------
-- The public read. Security definer so a holder of the token needs no account
-- and no group membership — mirroring get_invite_preview, but read-only and
-- scoped to exactly one expense.
--
-- Returns null when the token is unknown, revoked, or the bill was deleted,
-- so a revoked link degrades to "not found" rather than leaking anything.
-- ---------------------------------------------------------------------------
create function public.get_shared_bill(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'description',   e.description,
    'amount_cents',  e.amount_cents,
    'currency',      e.currency,
    'expense_date',  e.expense_date,
    'paid_by',       payer.display_name,
    'shares', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name',         m.display_name,
          'amount_cents', s.amount_cents,
          'is_payer',     s.member_id = e.paid_by
        )
        order by s.amount_cents desc, m.display_name
      )
      from public.expense_splits s
      join public.members m on m.id = s.member_id
      where s.expense_id = e.id
    ), '[]'::jsonb)
  )
  from public.bill_shares sh
  join public.expenses e     on e.id = sh.expense_id
  join public.members  payer on payer.id = e.paid_by
  where sh.token = p_token
    and sh.revoked_at is null
    and e.deleted_at is null;
$$;

-- Readable without an account; that is the whole point of the link.
grant execute on function public.get_shared_bill(uuid) to anon, authenticated;
