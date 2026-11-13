-- DRAFT — do NOT run until reviewed. Backs the per-shop daily cap in server/notifyGuard.ts.
-- Required before deploying the /api/sms + /api/email changes (cap check fails closed).
create table if not exists notification_log (
  id         uuid primary key default gen_random_uuid(),
  shop_id    text not null,
  channel    text not null check (channel in ('sms', 'email')),
  created_at timestamptz not null default now()
);
create index if not exists notification_log_shop_channel_time
  on notification_log (shop_id, channel, created_at desc);

-- Only the service role (server) touches this table.
alter table notification_log enable row level security;
revoke all on notification_log from anon, authenticated;
