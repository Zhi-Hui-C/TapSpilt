-- Settlements go through an RPC for the same reason expenses do: the
-- settlement and its activity entry are written in one transaction, and the
-- function is the single audited write path.
create function public.create_settlement(
  p_group_id     uuid,
  p_from_member  uuid,
  p_to_member    uuid,
  p_amount_cents bigint,
  p_currency     char(3),
  p_method       text default 'other',
  p_note         text default null
)
returns uuid
language plpgsql
as $$
declare
  v_id uuid;
begin
  insert into public.settlements
    (group_id, from_member, to_member, amount_cents, currency, method, note, created_by)
  values
    (p_group_id, p_from_member, p_to_member, p_amount_cents, p_currency, p_method, p_note,
     auth.uid())
  returning id into v_id;

  insert into public.activity (group_id, actor, verb, payload)
  values (p_group_id, auth.uid(), 'settlement.created',
          jsonb_build_object('settlement_id', v_id, 'from_member', p_from_member,
                             'to_member', p_to_member, 'amount_cents', p_amount_cents));

  return v_id;
end;
$$;

grant execute on function public.create_settlement to authenticated;
