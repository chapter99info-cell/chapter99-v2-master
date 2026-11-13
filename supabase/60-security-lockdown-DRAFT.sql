-- ============================================================================
-- DRAFT — DO NOT RUN. Review on a staging/branch DB first. Rollback: 60-security-lockdown-DRAFT-ROLLBACK.sql
--
-- 1. anon can no longer read staff.pin_hash
-- 2. anon can no longer INSERT/UPDATE staff or shops (writes must go through server/service role)
-- 3. pin_sessions: RLS on, no anon/authenticated access
-- 4. verify_pin: lockout after 5 failed attempts in 15 minutes (per shop)
--
-- BREAKS (needs server endpoints or SECURITY DEFINER RPCs before this is applied):
--   * StaffManager (add/edit/delete staff, set PIN) — writes staff as anon
--   * Any admin/settings UI that updates or inserts shops as anon
--   * Any client query that does select('*') on staff (pin_hash column is now denied)
-- NOTE: server/verifyPinHandler.ts calls verify_pin_secure, which is NOT defined in this repo.
--   Check the live definition: lockout must also live there, or point the handler at verify_pin.
-- ============================================================================

begin;

-- ── 1. staff.pin_hash: column-level SELECT without pin_hash ─────────────────
revoke select on staff from anon;
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position)
  into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'staff' and column_name <> 'pin_hash';
  execute format('grant select (%s) on staff to anon', cols);
end $$;

-- ── 2. staff / shops: no anon writes ────────────────────────────────────────
revoke insert, update on staff from anon;
revoke insert, update on shops from anon;
drop policy if exists "anon_insert_staff" on staff;
drop policy if exists "anon_update_staff" on staff;
drop policy if exists "anon_insert_shops" on shops;
drop policy if exists "anon_update_shops" on shops;

-- ── 3. pin_sessions: RLS on, no policies => only service role ───────────────
alter table pin_sessions enable row level security;
revoke all on pin_sessions from anon, authenticated;

-- ── 4. PIN lockout ──────────────────────────────────────────────────────────
create table if not exists pin_attempts (
  id           bigint generated always as identity primary key,
  shop_id      text not null,
  attempted_at timestamptz not null default now()
);
create index if not exists pin_attempts_shop_time on pin_attempts (shop_id, attempted_at desc);
alter table pin_attempts enable row level security;
revoke all on pin_attempts from anon, authenticated;

create extension if not exists pgcrypto;

create or replace function verify_pin(
  p_shop_id text,
  p_pin text
) returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_staff_id uuid;
  v_staff_name text;
  v_staff_role text;
  v_level text;
  v_failed int;
begin
  -- Locked: 5 failures in the last 15 minutes for this shop
  select count(*) into v_failed
  from pin_attempts
  where shop_id = p_shop_id and attempted_at > now() - interval '15 minutes';

  if v_failed >= 5 then
    return jsonb_build_object('success', false, 'locked', true,
      'error', 'Too many attempts. Try again in 15 minutes.');
  end if;

  select id, name_en, role
  into v_staff_id, v_staff_name, v_staff_role
  from staff
  where shop_id = p_shop_id
    and active = true
    and pin_hash = crypt(p_pin, pin_hash)
  limit 1;

  if v_staff_id is null then
    insert into pin_attempts (shop_id) values (p_shop_id);
    return jsonb_build_object('success', false, 'error', 'Invalid PIN');
  end if;

  delete from pin_attempts where shop_id = p_shop_id;  -- reset on success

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

revoke execute on function verify_pin(text, text) from public, anon, authenticated;

commit;
