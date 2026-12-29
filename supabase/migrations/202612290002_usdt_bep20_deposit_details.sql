begin;

alter table public.platform_settings
  add column usdt_bep20_deposit_address text not null default '';

update public.platform_settings
set usdt_bep20_deposit_address = '0x0d6ab9d776cb83b522ecc971ffd77be95fe1bb6a',
    updated_at = now()
where id = true;

drop function public.update_platform_settings(text, text, text, numeric, numeric, numeric, numeric);
create function public.update_platform_settings(
  p_platform_name text, p_logo_url text, p_usdt_bep20_deposit_address text,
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
  if trim(coalesce(p_usdt_bep20_deposit_address, '')) <> ''
     and trim(p_usdt_bep20_deposit_address) !~ '^0x[0-9A-Fa-f]{40}$' then
    raise exception 'Enter a valid USDT BEP20 deposit address or leave it blank to disable deposits';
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
    usdt_bep20_deposit_address = trim(coalesce(p_usdt_bep20_deposit_address, '')),
    daily_return_rate = p_daily_return_rate,
    minimum_investment = p_minimum_investment,
    maximum_investment = p_maximum_investment,
    minimum_withdrawal = p_minimum_withdrawal,
    updated_at = now()
  where id = true;
  insert into public.admin_audit_logs (admin_id, action, entity_type, details)
  values (v_admin, 'platform_settings_updated', 'platform_settings',
    jsonb_build_object('platform_name', p_platform_name,
      'usdt_bep20_deposit_address', p_usdt_bep20_deposit_address,
      'daily_return_rate', p_daily_return_rate, 'minimum_investment', p_minimum_investment,
      'maximum_investment', p_maximum_investment, 'minimum_withdrawal', p_minimum_withdrawal));
end;
$$;

revoke all on function public.update_platform_settings(text, text, text, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.update_platform_settings(text, text, text, numeric, numeric, numeric, numeric) to authenticated;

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
    raise exception 'Enter a valid USDT BEP20 transaction hash';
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
    values (v_deposit.user_id, 'deposit', v_deposit.amount, 'USDT BEP20 deposit approved', v_deposit.id);
  end if;
  insert into public.admin_audit_logs (admin_id, action, entity_type, entity_id, details)
  values (v_admin, 'deposit_' || p_decision, 'deposit', v_deposit.id,
    jsonb_build_object('amount', v_deposit.amount, 'user_id', v_deposit.user_id, 'note', left(coalesce(p_note, ''), 1000)));
end;
$$;

commit;
