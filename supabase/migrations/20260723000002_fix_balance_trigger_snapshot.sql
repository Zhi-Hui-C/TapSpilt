-- Fix: check_expense_balance used NEW.amount_cents — the row snapshot from
-- when the trigger event was queued. If an expense is inserted and then
-- updated in the same transaction (e.g. future bulk edits), the queued
-- insert-time event compared the OLD total against the NEW splits and failed
-- falsely. Re-read the current row instead; deferred checks must always
-- validate final transaction state, not snapshots.
create or replace function public.check_expense_balance()
returns trigger
language plpgsql
as $$
declare
  v_total     bigint;
  v_split_sum bigint;
begin
  select amount_cents into v_total
  from public.expenses where id = new.id;

  -- row hard-deleted later in this same transaction — nothing to check
  if v_total is null then
    return null;
  end if;

  select coalesce(sum(amount_cents), 0) into v_split_sum
  from public.expense_splits where expense_id = new.id;

  if v_split_sum <> v_total then
    raise exception 'expense % total is % cents but splits sum to % cents',
      new.id, v_total, v_split_sum;
  end if;

  return null;
end;
$$;
