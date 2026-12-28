begin;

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

drop policy if exists "Profiles are visible to their owner and admins" on public.profiles;
create policy "Profiles are visible to their owner and admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "Public platform settings are readable" on public.platform_settings;
create policy "Public platform settings are readable"
  on public.platform_settings for select to anon, authenticated using (true);
drop policy if exists "Investments are visible to their owner and admins" on public.investments;
create policy "Investments are visible to their owner and admins"
  on public.investments for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "Deposits are visible to their owner and admins" on public.deposits;
create policy "Deposits are visible to their owner and admins"
  on public.deposits for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "Withdrawals are visible to their owner and admins" on public.withdrawals;
create policy "Withdrawals are visible to their owner and admins"
  on public.withdrawals for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "Transactions are visible to their owner and admins" on public.transactions;
create policy "Transactions are visible to their owner and admins"
  on public.transactions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "Earnings are visible to their owner and admins" on public.earnings;
create policy "Earnings are visible to their owner and admins"
  on public.earnings for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "Audit logs are visible only to admins" on public.admin_audit_logs;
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

drop policy if exists "Users upload their own payment proofs" on storage.objects;
create policy "Users upload their own payment proofs"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and not p.is_suspended and p.role = 'user'
    )
  );
drop policy if exists "Owners and admins read payment proofs" on storage.objects;
create policy "Owners and admins read payment proofs"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin()))
  );

insert into public.profiles (id, email, full_name)
select u.id, coalesce(u.email, ''), coalesce(u.raw_user_meta_data ->> 'full_name', '')
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

commit;
