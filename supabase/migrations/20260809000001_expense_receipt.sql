-- Store the structured scanned-receipt breakdown (merchant, line items, tax,
-- tip, total) on the expense, so it can be shown on the expense details later.
--
-- Members can already update expenses in their groups (see the
-- "expenses: members update" policy in the initial schema), so the app writes
-- this column with a direct UPDATE right after create_expense — no change to
-- the create_expense RPC is needed. A receipt-only update doesn't touch
-- amount_cents, so the balance-check trigger stays quiet.
alter table public.expenses
  add column if not exists receipt jsonb;
