begin;

alter table public.profiles rename column binance_id to usdt_bep20_address;
alter table public.withdrawals rename column binance_id to usdt_bep20_address;

drop function public.update_my_profile(text, text);
create function public.update_my_profile(p_full_name text, p_usdt_bep20_address text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_user_id uuid := public.ensure_active_user();
begin
  update public.profiles
  set full_name = left(trim(coalesce(p_full_name, '')), 120),
      usdt_bep20_address = left(trim(coalesce(p_usdt_bep20_address, '')), 120)
  where id = v_user_id;
end;
$$;

drop function public.request_withdrawal(numeric, text);
create function public.request_withdrawal(p_amount numeric, p_usdt_bep20_address text)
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
  if length(trim(coalesce(p_usdt_bep20_address, ''))) < 2 or length(trim(p_usdt_bep20_address)) > 120 then
    raise exception 'Enter a valid USDT BEP20 address';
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
  insert into public.withdrawals (user_id, amount, usdt_bep20_address)
  values (v_user_id, p_amount, trim(p_usdt_bep20_address))
  returning id into v_withdrawal_id;
  return v_withdrawal_id;
end;
$$;

revoke all on function public.update_my_profile(text, text) from public, anon;
grant execute on function public.update_my_profile(text, text) to authenticated;
revoke all on function public.request_withdrawal(numeric, text) from public, anon;
grant execute on function public.request_withdrawal(numeric, text) to authenticated;

create or replace function public.set_user_admin(p_user_id uuid, p_is_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := (select auth.uid());
  v_target_role text;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;
  if p_user_id is null or p_is_admin is null then
    raise exception 'Choose an account and administrator role';
  end if;
  if p_user_id = v_admin_id then
    raise exception 'You cannot change your own administrator access';
  end if;

  perform pg_advisory_xact_lock(481902, 17);
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  select role into v_target_role
  from public.profiles
  where id = p_user_id
  for update;
  if not found then
    raise exception 'Account profile not found';
  end if;

  if p_is_admin and not exists (
    select 1 from auth.users
    where id = p_user_id and email_confirmed_at is not null
  ) then
    raise exception 'Confirm the account email before granting administrator access';
  end if;

  if (p_is_admin and v_target_role = 'admin')
     or (not p_is_admin and v_target_role = 'user') then
    return;
  end if;

  if not p_is_admin and v_target_role = 'admin' then
    if (
      select count(*)
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.role = 'admin' and u.email_confirmed_at is not null
    ) <= 1 then
      raise exception 'At least one confirmed administrator must remain';
    end if;
  end if;

  update public.profiles
  set role = case when p_is_admin then 'admin' else 'user' end
  where id = p_user_id;

  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, details)
  values (
    v_admin_id,
    case when p_is_admin then 'administrator_granted' else 'administrator_revoked' end,
    'profile',
    p_user_id,
    jsonb_build_object('email', (select email from public.profiles where id = p_user_id))
  );
end;
$$;

revoke all on function public.set_user_admin(uuid, boolean) from public, anon;
grant execute on function public.set_user_admin(uuid, boolean) to authenticated;

update public.profiles p
set role = 'admin'
from auth.users u
where p.id = u.id
  and lower(u.email) = 'delighttagwi@gmail.com'
  and u.email_confirmed_at is not null;

commit;
