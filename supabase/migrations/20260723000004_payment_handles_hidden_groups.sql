-- Payment deep links: users store their own payment handles so friends can
-- pay them with a prefilled Venmo/PayPal/Cash App link. We never move money —
-- payments happen in those apps; we just record the settlement.
alter table public.profiles
  add column venmo_username  text check (venmo_username  is null or char_length(venmo_username)  between 1 and 50),
  add column paypal_username text check (paypal_username is null or char_length(paypal_username) between 1 and 50),
  add column cashapp_cashtag text check (cashapp_cashtag is null or char_length(cashapp_cashtag) between 1 and 50);

-- Hidden groups power "quick expenses" between people without visible group
-- ceremony (auto-created pairwise groups, like Splitwise non-group expenses).
alter table public.groups
  add column is_hidden boolean not null default false;
