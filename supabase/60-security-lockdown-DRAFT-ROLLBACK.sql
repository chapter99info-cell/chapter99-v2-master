-- ============================================================================
-- DRAFT ROLLBACK for 60-security-lockdown-DRAFT.sql — DO NOT RUN unless reverting.
-- Restores the previous (insecure) anon access and the verify_pin from 34-verify-pin-crypt-only.sql.
-- ============================================================================

begin;

-- 4. verify_pin without lockout (as in 34-verify-pin-crypt-only.sql)
create or replace function verify_pin(
  p_shop_id text,
  p_pin text
) returns jsonb language plpgsql security definer as $$
declare
  v_staff_id uuid;
  v_staff_name text;
  v_staff_role text;
  v_level text;
begin
  select id, name_en, role
  into v_staff_id, v_staff_name, v_staff_role
  from staff
  where shop_id = p_shop_id
    and active = true
    and pin_hash = crypt(p_pin, pin_hash)
  limit 1;

  if v_staff_id is null then
    return jsonb_build_object('success', false, 'error', 'Invalid PIN');
  end if;

  v_level := case v_staff_role
    when 'therapist' then 'staff'
    when 'cashier' then 'cashier'
    when 'owner' then 'owner'
    when 'manager' then 'cashier'
    when 'super_admin' then 'super_admin'
    else 'staff'
  end;

  return jsonb_build_object('success', true, 'level', v_level,
    'staffId', v_staff_id, 'staffName', v_staff_name);
end;
$$;

-- Original execute privilege is unknown (the handler says anon could not call it); only
-- restore it if you know the old state. Default Postgres grants execute to PUBLIC:
-- grant execute on function verify_pin(text, text) to public;

drop table if exists pin_attempts;

-- 3. pin_sessions back to open (pre-lockdown state had no RLS)
alter table pin_sessions disable row level security;
grant all on pin_sessions to anon, authenticated;

-- 2. restore anon write policies from 002_rls_policies.sql
grant insert, update on staff to anon;
grant insert, update on shops to anon;
drop policy if exists "anon_insert_staff" on staff;
create policy "anon_insert_staff" on staff for insert to anon, authenticated with check (shop_id is not null);
drop policy if exists "anon_update_staff" on staff;
create policy "anon_update_staff" on staff for update to anon, authenticated using (true) with check (true);
drop policy if exists "anon_insert_shops" on shops;
create policy "anon_insert_shops" on shops for insert to anon, authenticated with check (true);
drop policy if exists "anon_update_shops" on shops;
create policy "anon_update_shops" on shops for update to anon, authenticated using (true) with check (true);

-- 1. staff full column SELECT for anon again
grant select on staff to anon;

commit;
