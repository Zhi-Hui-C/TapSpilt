
-- ============================================================================
-- BillSplitter — initial schema
--
-- Design principles (see PLAN.md):
--   * Money is ALWAYS integer minor units (cents). Never floats.
--   * Splits must sum exactly to the expense total (enforced by the DB).
--   * Balances are derived via a view, never stored.
--   * A "member" is a seat in a group; it may or may not be linked to a real
--     user account (phantom members). "profiles" are real accounts.
--   * Row-Level Security (RLS) on every table: you can only touch data in
--     groups you belong to. Security lives in the database, not the app.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- profiles: one row per real user account (mirrors auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  display_name     text not null check (char_length(display_name) between 1 and 60),
  avatar_url       text,
  default_currency char(3) not null default 'USD',
  created_at       timestamptz not null default now()
);

-- Auto-create a profile whenever someone signs up.
-- security definer = runs with elevated rights, because the signing-up user
-- has no permissions yet at trigger time.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'display_name',
      split_part(new.email, '@', 1)
    )
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- groups
-- ---------------------------------------------------------------------------
create table public.groups (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(name) between 1 and 80),
  emoji            text,
  default_currency char(3) not null default 'USD',
  created_by       uuid not null references public.profiles (id),
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- members: a seat in a group. linked_user_id is NULL for "phantom" members
-- (people added by name who haven't signed up yet).
-- ---------------------------------------------------------------------------
create table public.members (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references public.groups (id) on delete cascade,
  display_name   text not null check (char_length(display_name) between 1 and 60),
  linked_user_id uuid references public.profiles (id) on delete set null,
  role           text not null default 'member' check (role in ('admin', 'member')),
  joined_at      timestamptz not null default now(),
  -- a user can hold at most one seat per group (NULLs don't collide)
  unique (group_id, linked_user_id)
);

create index members_group_idx on public.members (group_id);
create index members_user_idx on public.members (linked_user_id);

-- When a group is created, automatically seat the creator as its admin.
create function public.handle_new_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.members (group_id, display_name, linked_user_id, role)
  select new.id, p.display_name, p.id, 'admin'
  from public.profiles p
  where p.id = new.created_by;
  return new;
end;
$$;

create trigger on_group_created
  after insert on public.groups
  for each row execute function public.handle_new_group();

-- ---------------------------------------------------------------------------
-- invites: claimable links so a phantom member can become a real user's seat
-- (claim flow ships later; the table exists so nothing needs remodeling)
-- ---------------------------------------------------------------------------
create table public.invites (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  member_id  uuid references public.members (id) on delete cascade, -- seat being offered (optional)
  email      text,
  token      uuid not null unique default gen_random_uuid(),
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  invited_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days'
);

create index invites_group_idx on public.invites (group_id);

-- ---------------------------------------------------------------------------
-- expenses
-- ---------------------------------------------------------------------------
create table public.expenses (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.groups (id) on delete cascade,
  description   text not null check (char_length(description) between 1 and 200),
  amount_cents  bigint not null check (amount_cents > 0),
  currency      char(3) not null,
  -- exchange rate to the group's default currency, snapshotted at creation.
  -- 1 when the expense is already in the group currency. Never re-rated.
  fx_rate_to_group_currency numeric(18, 8) not null default 1 check (fx_rate_to_group_currency > 0),
  paid_by       uuid not null references public.members (id),
  category      text not null default 'general',
  expense_date  date not null default current_date,
  notes         text,
  receipt_path  text, -- path in Supabase Storage
  created_by    uuid not null references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz -- soft delete: history stays in the activity feed
);

create index expenses_group_idx on public.expenses (group_id, expense_date desc);

create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- expense_splits: who owes what for each expense.
-- INVARIANT: sum(amount_cents) == expenses.amount_cents, always.
-- ---------------------------------------------------------------------------
create table public.expense_splits (
  expense_id   uuid not null references public.expenses (id) on delete cascade,
  member_id    uuid not null references public.members (id),
  amount_cents bigint not null check (amount_cents >= 0),
  primary key (expense_id, member_id)
);

create index splits_member_idx on public.expense_splits (member_id);

-- Enforce the invariant with DEFERRED constraint triggers: they run at
-- transaction COMMIT, so an expense and its splits can be inserted together
-- (via the create_expense function below) and are validated as a whole.
-- A bare INSERT into expenses without matching splits will FAIL at commit —
-- this forces all writes through the atomic path. That's intentional.
create function public.check_expense_splits_balance()
returns trigger
language plpgsql
as $$
declare
  v_expense_id uuid;
  v_total      bigint;
  v_split_sum  bigint;
begin
  v_expense_id := coalesce(new.expense_id, old.expense_id);

  select amount_cents into v_total
  from public.expenses where id = v_expense_id;

  -- expense was deleted in this same transaction (cascade) — nothing to check
  if v_total is null then
    return null;
  end if;

  select coalesce(sum(amount_cents), 0) into v_split_sum
  from public.expense_splits where expense_id = v_expense_id;

  if v_split_sum <> v_total then
    raise exception 'splits for expense % sum to % cents but expense total is % cents',
      v_expense_id, v_split_sum, v_total;
  end if;

  return null;
end;
$$;

create constraint trigger expense_splits_must_balance
  after insert or update or delete on public.expense_splits
  deferrable initially deferred
  for each row execute function public.check_expense_splits_balance();

-- Same check from the expense side (covers bare inserts and amount edits).
create function public.check_expense_balance()
returns trigger
language plpgsql
as $$
declare
  v_split_sum bigint;
begin
  select coalesce(sum(amount_cents), 0) into v_split_sum
  from public.expense_splits where expense_id = new.id;

  if v_split_sum <> new.amount_cents then
    raise exception 'expense % total is % cents but splits sum to % cents',
      new.id, new.amount_cents, v_split_sum;
  end if;

  return null;
end;
$$;

create constraint trigger expense_must_balance
  after insert or update of amount_cents on public.expenses
  deferrable initially deferred
  for each row execute function public.check_expense_balance();

-- ---------------------------------------------------------------------------
-- settlements: recorded payments between members ("A paid B $20 back")
-- ---------------------------------------------------------------------------
create table public.settlements (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups (id) on delete cascade,
  from_member  uuid not null references public.members (id),
  to_member    uuid not null references public.members (id),
  amount_cents bigint not null check (amount_cents > 0),
  currency     char(3) not null,
  method       text not null default 'other' check (method in ('cash', 'bank', 'venmo', 'paypal', 'other')),
  note         text,
  created_by   uuid not null references public.profiles (id),
  created_at   timestamptz not null default now(),
  check (from_member <> to_member)
);

create index settlements_group_idx on public.settlements (group_id);

-- ---------------------------------------------------------------------------
-- activity: append-only feed of things that happened in a group
-- ---------------------------------------------------------------------------
create table public.activity (
  id         bigint generated always as identity primary key,
  group_id   uuid not null references public.groups (id) on delete cascade,
  actor      uuid references public.profiles (id),
  verb       text not null, -- e.g. 'expense.created', 'settlement.created', 'member.joined'
  payload    jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index activity_group_idx on public.activity (group_id, created_at desc);

-- ---------------------------------------------------------------------------
-- member_balances view: the single source of truth for who owes whom.
-- balance > 0 → member is owed money; balance < 0 → member owes.
-- All amounts converted to the group's default currency using the fx rate
-- snapshotted on each expense.
-- security_invoker = the view respects the querying user's RLS.
-- ---------------------------------------------------------------------------
create view public.member_balances
with (security_invoker = on) as
select
  m.id       as member_id,
  m.group_id as group_id,
  m.display_name,
  (
    -- what this member paid for others
    coalesce((
      select sum(round(e.amount_cents * e.fx_rate_to_group_currency))
      from public.expenses e
      where e.paid_by = m.id and e.deleted_at is null
    ), 0)
    -- minus this member's share of all expenses
    - coalesce((
      select sum(round(s.amount_cents * e.fx_rate_to_group_currency))
      from public.expense_splits s
      join public.expenses e on e.id = s.expense_id
      where s.member_id = m.id and e.deleted_at is null
    ), 0)
    -- plus settlements this member paid out (reduces their debt)
    + coalesce((
      select sum(st.amount_cents)
      from public.settlements st
      where st.from_member = m.id
    ), 0)
    -- minus settlements this member received
    - coalesce((
      select sum(st.amount_cents)
      from public.settlements st
      where st.to_member = m.id
    ), 0)
  )::bigint as balance_cents
from public.members m;

-- ---------------------------------------------------------------------------
-- create_expense: THE way to add an expense. Inserts the expense and all its
-- splits in one transaction so the balance triggers validate them together.
-- Runs as the calling user (security invoker) — RLS still applies.
-- ---------------------------------------------------------------------------
create function public.create_expense(
  p_group_id     uuid,
  p_description  text,
  p_amount_cents bigint,
  p_currency     char(3),
  p_paid_by      uuid,
  p_splits       jsonb, -- [{ "member_id": "...", "amount_cents": 123 }, ...]
  p_category     text default 'general',
  p_expense_date date default current_date,
  p_notes        text default null,
  p_fx_rate      numeric default 1
)
returns uuid
language plpgsql
as $$
declare
  v_expense_id uuid;
begin
  insert into public.expenses
    (group_id, description, amount_cents, currency, fx_rate_to_group_currency,
     paid_by, category, expense_date, notes, created_by)
  values
    (p_group_id, p_description, p_amount_cents, p_currency, p_fx_rate,
     p_paid_by, p_category, p_expense_date, p_notes, auth.uid())
  returning id into v_expense_id;

  insert into public.expense_splits (expense_id, member_id, amount_cents)
  select v_expense_id,
         (s ->> 'member_id')::uuid,
         (s ->> 'amount_cents')::bigint
  from jsonb_array_elements(p_splits) as s;

  insert into public.activity (group_id, actor, verb, payload)
  values (p_group_id, auth.uid(), 'expense.created',
          jsonb_build_object('expense_id', v_expense_id, 'description', p_description,
                             'amount_cents', p_amount_cents, 'currency', p_currency));

  return v_expense_id;
end;
$$;

-- ============================================================================
-- ROW-LEVEL SECURITY
-- ============================================================================

-- Helper: is the current user a (linked) member of this group?
-- security definer so it can read members without recursing into RLS.
create function public.is_group_member(gid uuid)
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
  );
$$;

-- Helper: does the current user share at least one group with this user?
create function public.shares_group_with(other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.members a
    join public.members b on a.group_id = b.group_id
    where a.linked_user_id = (select auth.uid())
      and b.linked_user_id = other_user
  );
$$;

alter table public.profiles       enable row level security;
alter table public.groups         enable row level security;
alter table public.members        enable row level security;
alter table public.invites        enable row level security;
alter table public.expenses       enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements    enable row level security;
alter table public.activity       enable row level security;

-- profiles: see yourself and people you share a group with; edit only yourself
create policy "profiles: read self or groupmates" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_group_with(id));

create policy "profiles: update self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- groups
create policy "groups: members read" on public.groups
  for select to authenticated
  using (public.is_group_member(id));

create policy "groups: authenticated create own" on public.groups
  for insert to authenticated
  with check (created_by = (select auth.uid()));

create policy "groups: members update" on public.groups
  for update to authenticated
  using (public.is_group_member(id));

create policy "groups: creator delete" on public.groups
  for delete to authenticated
  using (created_by = (select auth.uid()));

-- members: any group member can manage the group's seats
create policy "members: members read" on public.members
  for select to authenticated
  using (public.is_group_member(group_id));

create policy "members: members add" on public.members
  for insert to authenticated
  with check (public.is_group_member(group_id));

create policy "members: members update" on public.members
  for update to authenticated
  using (public.is_group_member(group_id));

create policy "members: members remove" on public.members
  for delete to authenticated
  using (public.is_group_member(group_id));

-- invites
create policy "invites: members read" on public.invites
  for select to authenticated
  using (public.is_group_member(group_id));

create policy "invites: members create" on public.invites
  for insert to authenticated
  with check (public.is_group_member(group_id) and invited_by = (select auth.uid()));

create policy "invites: members update" on public.invites
  for update to authenticated
  using (public.is_group_member(group_id));

-- expenses
create policy "expenses: members read" on public.expenses
  for select to authenticated
  using (public.is_group_member(group_id));

create policy "expenses: members create as self" on public.expenses
  for insert to authenticated
  with check (public.is_group_member(group_id) and created_by = (select auth.uid()));

create policy "expenses: members update" on public.expenses
  for update to authenticated
  using (public.is_group_member(group_id));

create policy "expenses: members delete" on public.expenses
  for delete to authenticated
  using (public.is_group_member(group_id));

-- expense_splits: access follows the parent expense's group
create policy "splits: members read" on public.expense_splits
  for select to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = expense_id and public.is_group_member(e.group_id)
  ));

create policy "splits: members write" on public.expense_splits
  for insert to authenticated
  with check (exists (
    select 1 from public.expenses e
    where e.id = expense_id and public.is_group_member(e.group_id)
  ));

create policy "splits: members update" on public.expense_splits
  for update to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = expense_id and public.is_group_member(e.group_id)
  ));

create policy "splits: members delete" on public.expense_splits
  for delete to authenticated
  using (exists (
    select 1 from public.expenses e
    where e.id = expense_id and public.is_group_member(e.group_id)
  ));

-- settlements
create policy "settlements: members read" on public.settlements
  for select to authenticated
  using (public.is_group_member(group_id));

create policy "settlements: members create as self" on public.settlements
  for insert to authenticated
  with check (public.is_group_member(group_id) and created_by = (select auth.uid()));

-- activity: readable by members; written by members as themselves
create policy "activity: members read" on public.activity
  for select to authenticated
  using (public.is_group_member(group_id));

create policy "activity: members append as self" on public.activity
  for insert to authenticated
  with check (public.is_group_member(group_id) and actor = (select auth.uid()));

-- ============================================================================
-- GRANTS
-- RLS decides WHICH ROWS a user may touch; grants decide whether the role may
-- touch the table at all. Both layers are required. anon (logged-out) gets
-- nothing — every feature of this app requires being signed in.
-- ============================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
