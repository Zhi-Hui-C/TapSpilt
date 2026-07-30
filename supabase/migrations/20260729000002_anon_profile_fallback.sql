-- Guests join via Supabase anonymous auth (no email/password). Anonymous users
-- have no email, so the profile-creation trigger must still produce a valid
-- display_name. Fall back to the name they typed (raw_user_meta_data) and then
-- to 'Guest'.
create or replace function public.handle_new_user()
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
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Guest'
    )
  );
  return new;
end;
$$;
