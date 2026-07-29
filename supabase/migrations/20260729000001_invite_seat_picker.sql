-- Seat picker: when joining, a person chooses which open seat is them (seeing
-- what each currently owes), instead of auto-filling the oldest. This replaces
-- the auto-fill behaviour with an explicit choice from the join screen.

-- Number guest seats by existing PLACEHOLDER count so the first is "Guest 1"
-- (the creator/named members no longer push the numbering up).
create or replace function public.add_seats(p_group_id uuid, p_count int)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_existing int;
  i int;
begin
  if p_count < 1 or p_count > 50 then
    raise exception 'You can add between 1 and 50 seats at a time';
  end if;
  select count(*) into v_existing
  from public.members where group_id = p_group_id and is_placeholder;
  for i in 1..p_count loop
    insert into public.members (group_id, display_name, is_placeholder)
    values (p_group_id, 'Guest ' || (v_existing + i), true);
  end loop;
end;
$$;

-- Expose the group's currency on the preview so the join screen can format
-- seat balances. Return type changes, so drop and recreate.
drop function if exists public.get_invite_preview(uuid);

create function public.get_invite_preview(p_token uuid)
returns table (
  group_name text,
  group_emoji text,
  group_currency char(3),
  inviter_name text,
  seat_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select g.name, g.emoji, g.default_currency, p.display_name, m.display_name
  from public.invites i
  join public.groups g on g.id = i.group_id
  join public.profiles p on p.id = i.invited_by
  left join public.members m on m.id = i.member_id
  where i.token = p_token
    and i.status = 'pending'
    and i.expires_at > now();
$$;

grant execute on function public.get_invite_preview(uuid) to anon, authenticated;

-- List the open (unclaimed) seats for an invite, with what each currently owes,
-- so the joiner can pick "which one is me". security definer + token-gated: the
-- caller isn't a group member yet, so normal RLS would hide these rows.
create function public.get_invite_seats(p_token uuid)
returns table (member_id uuid, display_name text, balance_cents bigint, is_placeholder boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_group_id uuid;
begin
  select group_id into v_group_id
  from public.invites
  where token = p_token and status = 'pending' and expires_at > now();

  if v_group_id is null then
    return;
  end if;

  return query
  select b.member_id, b.display_name, b.balance_cents, m.is_placeholder
  from public.member_balances b
  join public.members m on m.id = b.member_id
  where b.group_id = v_group_id
    and m.linked_user_id is null
  order by m.is_placeholder, m.joined_at;
end;
$$;

grant execute on function public.get_invite_seats(uuid) to anon, authenticated;

-- claim_invite gains an explicit seat choice (p_member_id). Without a choice, a
-- generic invite now creates a FRESH seat ("someone new") rather than auto-
-- filling — the picker drives seat selection. Signature changes, so drop first.
drop function if exists public.claim_invite(uuid, text);

create function public.claim_invite(
  p_token uuid,
  p_display_name text default null,
  p_member_id uuid default null
)
returns uuid -- the group id joined
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid            uuid;
  v_invite         public.invites%rowtype;
  v_name           text;
  v_claimed_member uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'You must be signed in to accept an invite';
  end if;

  select * into v_invite
  from public.invites
  where token = p_token and status = 'pending' and expires_at > now();

  if v_invite.id is null then
    raise exception 'This invite is invalid or has expired';
  end if;

  if exists (
    select 1 from public.members m
    where m.group_id = v_invite.group_id and m.linked_user_id = v_uid
  ) then
    return v_invite.group_id;
  end if;

  select coalesce(nullif(trim(p_display_name), ''), p.display_name)
    into v_name
  from public.profiles p
  where p.id = v_uid;

  -- 1) explicit seat choice from the picker (atomic: only claims if still open,
  --    so two people choosing the same seat can't both win)
  if p_member_id is not null then
    update public.members
       set linked_user_id = v_uid, display_name = v_name, is_placeholder = false
     where id = p_member_id and group_id = v_invite.group_id and linked_user_id is null
     returning id into v_claimed_member;
    if v_claimed_member is null then
      raise exception 'That seat was just taken — please pick another';
    end if;

  -- 2) seat-specific invite (no picker shown)
  elsif v_invite.member_id is not null then
    update public.members
       set linked_user_id = v_uid, display_name = v_name, is_placeholder = false
     where id = v_invite.member_id and linked_user_id is null
     returning id into v_claimed_member;
  end if;

  -- 3) no seat claimed → brand-new seat ("someone new", or an empty group)
  if v_claimed_member is null then
    insert into public.members (group_id, display_name, linked_user_id)
    values (v_invite.group_id, v_name, v_uid)
    returning id into v_claimed_member;
  end if;

  if v_invite.member_id is not null then
    update public.invites set status = 'accepted' where id = v_invite.id;
  end if;

  insert into public.activity (group_id, actor, verb, payload)
  values (v_invite.group_id, v_uid, 'member.joined',
          jsonb_build_object('invite_id', v_invite.id, 'member_id', v_claimed_member));

  return v_invite.group_id;
end;
$$;

grant execute on function public.claim_invite to authenticated;
