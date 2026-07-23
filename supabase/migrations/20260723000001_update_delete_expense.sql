-- Editing an expense must replace the expense AND its splits in one
-- transaction so the deferred balance triggers validate them together —
-- same reasoning as create_expense. Deleting is a soft delete (deleted_at)
-- so history and the activity feed stay intact.

create function public.update_expense(
  p_expense_id   uuid,
  p_description  text,
  p_amount_cents bigint,
  p_currency     char(3),
  p_paid_by      uuid,
  p_splits       jsonb, -- [{ "member_id": "...", "amount_cents": 123 }, ...]
  p_category     text default 'general',
  p_expense_date date default null,
  p_notes        text default null,
  p_fx_rate      numeric default 1
)
returns void
language plpgsql
as $$
declare
  v_group_id uuid;
begin
  select group_id into v_group_id
  from public.expenses
  where id = p_expense_id and deleted_at is null;

  if v_group_id is null then
    raise exception 'expense not found';
  end if;

  update public.expenses
     set description               = p_description,
         amount_cents              = p_amount_cents,
         currency                  = p_currency,
         paid_by                   = p_paid_by,
         category                  = p_category,
         expense_date              = coalesce(p_expense_date, expense_date),
         notes                     = p_notes,
         fx_rate_to_group_currency = p_fx_rate
   where id = p_expense_id;

  -- replace all splits; deferred triggers re-validate the sum at commit
  delete from public.expense_splits where expense_id = p_expense_id;

  insert into public.expense_splits (expense_id, member_id, amount_cents)
  select p_expense_id,
         (s ->> 'member_id')::uuid,
         (s ->> 'amount_cents')::bigint
  from jsonb_array_elements(p_splits) as s;

  insert into public.activity (group_id, actor, verb, payload)
  values (v_group_id, auth.uid(), 'expense.updated',
          jsonb_build_object('expense_id', p_expense_id, 'description', p_description,
                             'amount_cents', p_amount_cents));
end;
$$;

create function public.delete_expense(p_expense_id uuid)
returns void
language plpgsql
as $$
declare
  v_group_id    uuid;
  v_description text;
begin
  update public.expenses
     set deleted_at = now()
   where id = p_expense_id and deleted_at is null
   returning group_id, description into v_group_id, v_description;

  if v_group_id is null then
    raise exception 'expense not found';
  end if;

  insert into public.activity (group_id, actor, verb, payload)
  values (v_group_id, auth.uid(), 'expense.deleted',
          jsonb_build_object('expense_id', p_expense_id, 'description', v_description));
end;
$$;

grant execute on function public.update_expense to authenticated;
grant execute on function public.delete_expense to authenticated;
