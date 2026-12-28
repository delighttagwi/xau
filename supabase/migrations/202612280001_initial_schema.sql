create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  binance_id text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  is_suspended boolean not null default false,
  available_balance numeric(18, 2) not null default 0 check (available_balance >= 0),
  reserved_balance numeric(18, 2) not null default 0 check (reserved_balance >= 0),
  created_at timestamptz not null default now()
);

create table public.platform_settings (
  id boolean primary key default true check (id),
  platform_name text not null default 'Orovest',
  logo_url text not null default '/orovest-logo.png',
  bitcoin_address text not null default '',
  daily_return_rate numeric(10, 6) not null default 0 check (daily_return_rate between 0 and 0.1),
  minimum_investment numeric(18, 2) not null default 10 check (minimum_investment > 0),
  maximum_investment numeric(18, 2) not null default 100000 check (maximum_investment >= minimum_investment),
  minimum_withdrawal numeric(18, 2) not null default 10 check (minimum_withdrawal > 0),
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

create table public.investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  amount numeric(18, 2) not null check (amount > 0),
  daily_return_rate numeric(10, 6) not null check (daily_return_rate between 0 and 0.1),
  status text not null default 'active' check (status in ('active', 'closed')),
  created_at timestamptz not null default now()
);

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  amount numeric(18, 2) not null check (amount > 0),
  txid text not null,
  screenshot_path text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text not null default '',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint screenshot_belongs_to_user check (split_part(screenshot_path, '/', 1) = user_id::text)
);

create unique index deposits_txid_unique on public.deposits (lower(txid));

create table public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  amount numeric(18, 2) not null check (amount > 0),
  binance_id text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paid')),
  admin_note text not null default '',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  type text not null check (type in ('deposit', 'investment', 'withdrawal', 'earning')),
  amount numeric(18, 2) not null check (amount <> 0),
  description text not null,
  reference_id uuid not null,
  created_at timestamptz not null default now(),
  unique (type, reference_id)
);

create table public.earnings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  investment_id uuid not null references public.investments(id),
  amount numeric(18, 2) not null check (amount > 0),
  note text not null default '',
  recorded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index investments_user_created_idx on public.investments (user_id, created_at desc);
create index deposits_user_created_idx on public.deposits (user_id, created_at desc);
create index withdrawals_user_created_idx on public.withdrawals (user_id, created_at desc);
create index transactions_user_created_idx on public.transactions (user_id, created_at desc);
create index earnings_user_created_idx on public.earnings (user_id, created_at desc);
create index admin_audit_created_idx on public.admin_audit_logs (created_at desc);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and u.email_confirmed_at is not null
  );
$$;

create or replace function public.ensure_active_user()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = v_user_id and not is_suspended and role = 'user'
  ) then
    raise exception 'Active user account required';
  end if;
  return v_user_id;
end;
$$;

create or replace function public.update_my_profile(p_full_name text, p_binance_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_user_id uuid := public.ensure_active_user();
begin
  update public.profiles
  set full_name = left(trim(coalesce(p_full_name, '')), 120),
      binance_id = left(trim(coalesce(p_binance_id, '')), 120)
  where id = v_user_id;
end;
$$;

create or replace function public.create_investment(p_amount numeric)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := public.ensure_active_user();
  v_settings public.platform_settings%rowtype;
  v_profile public.profiles%rowtype;
  v_investment_id uuid;
begin
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Enter a valid investment amount';
  end if;
  select * into strict v_settings from public.platform_settings where id = true;
  if p_amount < v_settings.minimum_investment or p_amount > v_settings.maximum_investment then
    raise exception 'Investment must be between $% and $%', v_settings.minimum_investment, v_settings.maximum_investment;
  end if;
  select * into strict v_profile from public.profiles where id = v_user_id for update;
  if v_profile.available_balance < p_amount then
    raise exception 'Insufficient available balance';
  end if;
  update public.profiles set available_balance = available_balance - p_amount where id = v_user_id;
  insert into public.investments (user_id, amount, daily_return_rate)
  values (v_user_id, p_amount, v_settings.daily_return_rate)
  returning id into v_investment_id;
  insert into public.transactions (user_id, type, amount, description, reference_id)
  values (v_user_id, 'investment', -p_amount, 'Investment opened', v_investment_id);
  return v_investment_id;
end;
$$;

create or replace function public.submit_deposit(p_amount numeric, p_txid text, p_screenshot_path text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := public.ensure_active_user();
  v_deposit_id uuid;
begin
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Enter a valid deposit amount';
  end if;
  if length(trim(coalesce(p_txid, ''))) < 8 or length(trim(p_txid)) > 160 then
    raise exception 'Enter a valid Bitcoin transaction hash';
  end if;
  if p_screenshot_path is null or split_part(p_screenshot_path, '/', 1) <> v_user_id::text then
    raise exception 'Upload a payment screenshot before submitting';
  end if;
  insert into public.deposits (user_id, amount, txid, screenshot_path)
  values (v_user_id, p_amount, trim(p_txid), p_screenshot_path)
  returning id into v_deposit_id;
  return v_deposit_id;
exception
  when unique_violation then
    raise exception 'This transaction hash has already been submitted';
end;
$$;

create or replace function public.request_withdrawal(p_amount numeric, p_binance_id text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := public.ensure_active_user();
  v_settings public.platform_settings%rowtype;
  v_profile public.profiles%rowtype;
  v_withdrawal_id uuid;
begin
  if extract(dow from (now() at time zone 'UTC')) <> 0 then
    raise exception 'Withdrawal requests are accepted on Sundays (UTC) only';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Enter a valid withdrawal amount';
  end if;
  if length(trim(coalesce(p_binance_id, ''))) < 2 or length(trim(p_binance_id)) > 120 then
    raise exception 'Enter a valid Binance ID';
  end if;
  select * into strict v_settings from public.platform_settings where id = true;
  if p_amount < v_settings.minimum_withdrawal then
    raise exception 'Minimum withdrawal is $%', v_settings.minimum_withdrawal;
  end if;
  select * into strict v_profile from public.profiles where id = v_user_id for update;
  if v_profile.available_balance < p_amount then
    raise exception 'Insufficient available balance';
  end if;
  update public.profiles
  set available_balance = available_balance - p_amount,
      reserved_balance = reserved_balance + p_amount
  where id = v_user_id;
  insert into public.withdrawals (user_id, amount, binance_id)
  values (v_user_id, p_amount, trim(p_binance_id))
  returning id into v_withdrawal_id;
  return v_withdrawal_id;
end;
$$;

create or replace function public.review_deposit(
  p_deposit_id uuid, p_decision text, p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_deposit public.deposits%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_decision not in ('approved', 'rejected') then raise exception 'Invalid deposit decision'; end if;
  select * into strict v_deposit from public.deposits where id = p_deposit_id for update;
  if v_deposit.status <> 'pending' then raise exception 'This deposit was already reviewed'; end if;
  update public.deposits
  set status = p_decision, admin_note = left(coalesce(p_note, ''), 1000),
      reviewed_by = v_admin, reviewed_at = now()
  where id = p_deposit_id;
  if p_decision = 'approved' then
    update public.profiles set available_balance = available_balance + v_deposit.amount
    where id = v_deposit.user_id;
    insert into public.transactions (user_id, type, amount, description, reference_id)
    values (v_deposit.user_id, 'deposit', v_deposit.amount, 'Bitcoin deposit approved', v_deposit.id);
  end if;
  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, details)
  values (v_admin, 'deposit_' || p_decision, 'deposit', v_deposit.id,
    jsonb_build_object('amount', v_deposit.amount, 'user_id', v_deposit.user_id, 'note', left(coalesce(p_note, ''), 1000)));
end;
$$;

create or replace function public.review_withdrawal(
  p_withdrawal_id uuid, p_decision text, p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_withdrawal public.withdrawals%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_decision not in ('approved', 'rejected') then raise exception 'Invalid withdrawal decision'; end if;
  select * into strict v_withdrawal from public.withdrawals where id = p_withdrawal_id for update;
  if v_withdrawal.status <> 'pending' then raise exception 'This withdrawal was already reviewed'; end if;
  update public.withdrawals
  set status = p_decision, admin_note = left(coalesce(p_note, ''), 1000),
      reviewed_by = v_admin, reviewed_at = now()
  where id = p_withdrawal_id;
  if p_decision = 'approved' then
    update public.profiles
    set reserved_balance = reserved_balance - v_withdrawal.amount
    where id = v_withdrawal.user_id and reserved_balance >= v_withdrawal.amount;
    if not found then raise exception 'Reserved withdrawal funds are unavailable'; end if;
    insert into public.transactions (user_id, type, amount, description, reference_id)
    values (v_withdrawal.user_id, 'withdrawal', -v_withdrawal.amount, 'Withdrawal approved', v_withdrawal.id);
  else
    update public.profiles
    set reserved_balance = reserved_balance - v_withdrawal.amount,
        available_balance = available_balance + v_withdrawal.amount
    where id = v_withdrawal.user_id and reserved_balance >= v_withdrawal.amount;
    if not found then raise exception 'Reserved withdrawal funds are unavailable'; end if;
  end if;
  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, details)
  values (v_admin, 'withdrawal_' || p_decision, 'withdrawal', v_withdrawal.id,
    jsonb_build_object('amount', v_withdrawal.amount, 'user_id', v_withdrawal.user_id, 'note', left(coalesce(p_note, ''), 1000)));
end;
$$;

create or replace function public.mark_withdrawal_paid(p_withdrawal_id uuid, p_note text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_withdrawal public.withdrawals%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  select * into strict v_withdrawal from public.withdrawals where id = p_withdrawal_id for update;
  if v_withdrawal.status <> 'approved' then raise exception 'Only approved withdrawals can be marked paid'; end if;
  update public.withdrawals
  set status = 'paid', admin_note = left(coalesce(p_note, ''), 1000), paid_at = now()
  where id = p_withdrawal_id;
  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, details)
  values (v_admin, 'withdrawal_paid', 'withdrawal', v_withdrawal.id,
    jsonb_build_object('amount', v_withdrawal.amount, 'user_id', v_withdrawal.user_id, 'note', left(coalesce(p_note, ''), 1000)));
end;
$$;

create or replace function public.set_user_suspension(p_user_id uuid, p_suspended boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_admin uuid := (select auth.uid());
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_user_id = v_admin then raise exception 'You cannot suspend your own account'; end if;
  update public.profiles set is_suspended = p_suspended where id = p_user_id and role = 'user';
  if not found then raise exception 'User account not found'; end if;
  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, details)
  values (v_admin, case when p_suspended then 'user_suspended' else 'user_activated' end,
    'profile', p_user_id, jsonb_build_object('suspended', p_suspended));
end;
$$;

create or replace function public.update_platform_settings(
  p_platform_name text, p_logo_url text, p_bitcoin_address text,
  p_daily_return_rate numeric, p_minimum_investment numeric,
  p_maximum_investment numeric, p_minimum_withdrawal numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_admin uuid := (select auth.uid());
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if length(trim(coalesce(p_platform_name, ''))) not between 2 and 80 then
    raise exception 'Platform name must be between 2 and 80 characters';
  end if;
  if p_daily_return_rate is null or p_daily_return_rate < 0 or p_daily_return_rate > 0.1 then
    raise exception using message = 'Daily return rate must be between 0% and 10%';
  end if;
  if p_minimum_investment is null or p_maximum_investment < p_minimum_investment
     or p_minimum_investment <= 0 or p_minimum_withdrawal <= 0 then
    raise exception 'Check investment and withdrawal limits';
  end if;
  update public.platform_settings set
    platform_name = trim(p_platform_name),
    logo_url = left(coalesce(p_logo_url, ''), 500),
    bitcoin_address = left(trim(coalesce(p_bitcoin_address, '')), 120),
    daily_return_rate = p_daily_return_rate,
    minimum_investment = p_minimum_investment,
    maximum_investment = p_maximum_investment,
    minimum_withdrawal = p_minimum_withdrawal,
    updated_at = now()
  where id = true;
  insert into public.admin_audit_logs (admin_id, action, entity_type, details)
  values (v_admin, 'platform_settings_updated', 'platform_settings',
    jsonb_build_object('platform_name', p_platform_name, 'daily_return_rate', p_daily_return_rate,
      'minimum_investment', p_minimum_investment, 'maximum_investment', p_maximum_investment,
      'minimum_withdrawal', p_minimum_withdrawal));
end;
$$;

create or replace function public.record_earning(p_investment_id uuid, p_amount numeric, p_note text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := (select auth.uid());
  v_investment public.investments%rowtype;
  v_earning_id uuid;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'Enter a valid realized earnings amount';
  end if;
  select * into strict v_investment from public.investments where id = p_investment_id for update;
  if v_investment.status <> 'active' then raise exception 'Earnings can only be recorded for active investments'; end if;
  insert into public.earnings (user_id, investment_id, amount, note, recorded_by)
  values (v_investment.user_id, v_investment.id, p_amount, left(coalesce(p_note, ''), 1000), v_admin)
  returning id into v_earning_id;
  update public.profiles set available_balance = available_balance + p_amount where id = v_investment.user_id;
  insert into public.transactions (user_id, type, amount, description, reference_id)
  values (v_investment.user_id, 'earning', p_amount, 'Realized investment earnings', v_earning_id);
  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, details)
  values (v_admin, 'earnings_recorded', 'investment', v_investment.id,
    jsonb_build_object('amount', p_amount, 'user_id', v_investment.user_id, 'note', left(coalesce(p_note, ''), 1000)));
  return v_earning_id;
end;
$$;

alter table public.profiles enable row level security;
alter table public.platform_settings enable row level security;
alter table public.investments enable row level security;
alter table public.deposits enable row level security;
alter table public.withdrawals enable row level security;
alter table public.transactions enable row level security;
alter table public.earnings enable row level security;
alter table public.admin_audit_logs enable row level security;

create policy "Profiles are visible to their owner and admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "Public platform settings are readable"
  on public.platform_settings for select to anon, authenticated using (true);
create policy "Investments are visible to their owner and admins"
  on public.investments for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Deposits are visible to their owner and admins"
  on public.deposits for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Withdrawals are visible to their owner and admins"
  on public.withdrawals for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Transactions are visible to their owner and admins"
  on public.transactions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Earnings are visible to their owner and admins"
  on public.earnings for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Audit logs are visible only to admins"
  on public.admin_audit_logs for select to authenticated
  using ((select public.is_admin()));

revoke all on public.profiles, public.platform_settings, public.investments, public.deposits,
  public.withdrawals, public.transactions, public.earnings, public.admin_audit_logs from anon, authenticated;
grant select on public.profiles, public.platform_settings, public.investments, public.deposits,
  public.withdrawals, public.transactions, public.earnings, public.admin_audit_logs to authenticated;
grant select on public.platform_settings to anon;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.ensure_active_user() from public, anon, authenticated;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.update_my_profile(text, text) from public, anon;
grant execute on function public.update_my_profile(text, text) to authenticated;
revoke all on function public.create_investment(numeric) from public, anon;
grant execute on function public.create_investment(numeric) to authenticated;
revoke all on function public.submit_deposit(numeric, text, text) from public, anon;
grant execute on function public.submit_deposit(numeric, text, text) to authenticated;
revoke all on function public.request_withdrawal(numeric, text) from public, anon;
grant execute on function public.request_withdrawal(numeric, text) to authenticated;
revoke all on function public.review_deposit(uuid, text, text) from public, anon;
grant execute on function public.review_deposit(uuid, text, text) to authenticated;
revoke all on function public.review_withdrawal(uuid, text, text) from public, anon;
grant execute on function public.review_withdrawal(uuid, text, text) to authenticated;
revoke all on function public.mark_withdrawal_paid(uuid, text) from public, anon;
grant execute on function public.mark_withdrawal_paid(uuid, text) to authenticated;
revoke all on function public.set_user_suspension(uuid, boolean) from public, anon;
grant execute on function public.set_user_suspension(uuid, boolean) to authenticated;
revoke all on function public.update_platform_settings(text, text, text, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.update_platform_settings(text, text, text, numeric, numeric, numeric, numeric) to authenticated;
revoke all on function public.record_earning(uuid, numeric, text) from public, anon;
grant execute on function public.record_earning(uuid, numeric, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "Users upload their own payment proofs"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and not p.is_suspended and p.role = 'user')
  );
create policy "Owners and admins read payment proofs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin()))
  );
