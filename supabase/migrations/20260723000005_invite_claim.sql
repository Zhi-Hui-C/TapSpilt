-- Invite links. The claimer is NOT yet a group member, so RLS would block
-- them from reading the invite or joining. These two functions are the
-- deliberate, narrow exception: security definer, keyed by the secret token.
--
-- Semantics:
--   * seat invite (member_id set): claims that phantom seat; single-use
--   * generic invite (member_id null): adds a new seat; multi-use until expiry

create function public.get_invite_preview(p_token uuid)
returns table (group_name text, group_emoji text, inviter_name text, seat_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.name, g.emoji, p.display_name, m.display_name
  from public.invites i
  join public.groups g on g.id = i.group_id
  join public.profiles p on p.id = i.invited_by
  left join public.members m on m.id = i.member_id
  where i.token = p_token
    and i.status = 'pending'
    and i.expires_at > now();
$$;

create function public.claim_invite(p_token uuid)
returns uuid -- the group id joined
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid;
  v_invite public.invites%rowtype;
  v_claimed_seat boolean := false;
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

  if v_invite.member_id is not null then
    -- claim the offered phantom seat (only if still unclaimed)
    update public.members
       set linked_user_id = v_uid
     where id = v_invite.member_id and linked_user_id is null;
    v_claimed_seat := found;
  end if;

  if not v_claimed_seat then
    insert into public.members (group_id, display_name, linked_user_id)
    select v_invite.group_id, p.display_name, v_uid
    from public.profiles p
    where p.id = v_uid;
  end if;

  -- seat invites are single-use; generic links stay open until expiry
  if v_invite.member_id is not null then
    update public.invites set status = 'accepted' where id = v_invite.id;
  end if;

  insert into public.activity (group_id, actor, verb, payload)
  values (v_invite.group_id, v_uid, 'member.joined',
          jsonb_build_object('invite_id', v_invite.id));

  return v_invite.group_id;
end;
$$;

grant execute on function public.get_invite_preview to anon, authenticated;
grant execute on function public.claim_invite to authenticated;
