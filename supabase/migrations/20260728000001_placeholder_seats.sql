-- Lower-friction flow: a creator can add unnamed "placeholder" seats (Guest 1,
-- Guest 2, …) and split expenses across them without naming anyone. Each person
-- then opens the invite link, types their OWN name, and claims an empty seat —
-- inheriting that seat's share of past expenses.

-- Distinguish auto-created claimable seats from ones the creator named on purpose
-- (e.g. "Mom"). A generic invite only ever fills a placeholder seat.
alter table public.members
  add column is_placeholder boolean not null default false;

-- Quick "add N seats" — placeholder members named Guest N. security invoker, so
-- RLS still requires the caller to be a member of the group.
create function public.add_seats(p_group_id uuid, p_count int)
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
  select count(*) into v_existing from public.members where group_id = p_group_id;
  for i in 1..p_count loop
    insert into public.members (group_id, display_name, is_placeholder)
    values (p_group_id, 'Guest ' || (v_existing + i), true);
  end loop;
end;
$$;

grant execute on function public.add_seats to authenticated;

-- Rewrite claim_invite: accept the joiner's chosen name, and for generic invites
-- FILL an existing empty placeholder seat rather than always creating a new one.
-- Signature changes (new param), so drop the old overload first.
drop function if exists public.claim_invite(uuid);

create function public.claim_invite(p_token uuid, p_display_name text default null)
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

  -- already a member? nothing to do
  if exists (
    select 1 from public.members m
    where m.group_id = v_invite.group_id and m.linked_user_id = v_uid
  ) then
    return v_invite.group_id;
  end if;

  -- the joiner's typed name wins; fall back to their profile name
  select coalesce(nullif(trim(p_display_name), ''), p.display_name)
    into v_name
  from public.profiles p
  where p.id = v_uid;

  -- 1) a seat-specific invite claims exactly that seat (if still open)
  if v_invite.member_id is not null then
    update public.members
       set linked_user_id = v_uid, display_name = v_name, is_placeholder = false
     where id = v_invite.member_id and linked_user_id is null
     returning id into v_claimed_member;
  end if;

  -- 2) otherwise fill the oldest empty placeholder seat (locked so two joiners
  --    never grab the same one)
  if v_claimed_member is null then
    update public.members
       set linked_user_id = v_uid, display_name = v_name, is_placeholder = false
     where id = (
       select m.id from public.members m
       where m.group_id = v_invite.group_id
         and m.linked_user_id is null
         and m.is_placeholder
       order by m.joined_at
       limit 1
       for update skip locked
     )
     returning id into v_claimed_member;
  end if;

  -- 3) no seat to fill — create a fresh one
  if v_claimed_member is null then
    insert into public.members (group_id, display_name, linked_user_id)
    values (v_invite.group_id, v_name, v_uid)
    returning id into v_claimed_member;
  end if;

  -- seat-specific invites are single-use; generic links stay multi-use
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
