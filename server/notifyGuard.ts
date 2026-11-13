/**
 * Guard for public /api/sms and /api/email: recipients come from the DB, never from the request,
 * and each shop has a daily send cap. Requires table notification_log (supabase/59-notification-log-DRAFT.sql).
 */
import { getServiceSupabase } from './supabaseServer'

export type Channel = 'sms' | 'email'

export interface NotifyTarget {
  shopId: string
  shopName: string
  shopEmail: string
  notificationEmail: string
  clientName: string
  clientEmail: string
  clientPhone: string
  startTime?: string
}

export interface NotifyIds {
  shopId?: string
  bookingId?: string
  clientId?: string
}

type ClientRow = { name: string | null; email: string | null; phone: string | null }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const DAILY_CAP: Record<Channel, number> = {
  sms: Number(process.env.NOTIFY_DAILY_CAP_SMS) || 100,
  email: Number(process.env.NOTIFY_DAILY_CAP_EMAIL) || 300,
}

/** Look up shop + client contact from a bookingId or clientId. Returns null if not found / wrong shop. */
export async function resolveNotifyTarget(ids: NotifyIds): Promise<NotifyTarget | null> {
  const shopId = ids.shopId?.trim()
  const bookingId = ids.bookingId?.trim()
  const clientId = ids.clientId?.trim()
  if (!shopId) return null
  if (bookingId ? !UUID.test(bookingId) : !clientId || !UUID.test(clientId)) return null

  const sb = getServiceSupabase()
  let client: ClientRow | null = null
  let startTime: string | undefined

  if (bookingId) {
    const { data } = await sb
      .from('bookings')
      .select('shop_id, start_time, client:clients(name, email, phone)')
      .eq('id', bookingId)
      .maybeSingle()
    if (!data || data.shop_id !== shopId) return null
    const c = data.client as unknown
    client = (Array.isArray(c) ? c[0] : c) as ClientRow | null
    startTime = data.start_time as string
  } else {
    const { data } = await sb
      .from('clients')
      .select('shop_id, name, email, phone')
      .eq('id', clientId!)
      .maybeSingle()
    if (!data || data.shop_id !== shopId) return null
    client = data as ClientRow
  }

  const { data: shop } = await sb
    .from('shops')
    .select('name, email, notification_email')
    .eq('id', shopId)
    .maybeSingle()
  if (!shop) return null

  return {
    shopId,
    shopName: String(shop.name ?? 'Chapter99'),
    shopEmail: String(shop.email ?? '').trim(),
    notificationEmail: String(shop.notification_email ?? '').trim(),
    clientName: client?.name?.trim() || 'Guest',
    clientEmail: client?.email?.trim() || '',
    clientPhone: client?.phone?.trim() || '',
    startTime,
  }
}

/**
 * Reserve one send for the shop in the last 24h. Fails CLOSED: any DB error => not allowed.
 * shortcut: count-then-insert is not atomic, so concurrent bursts can overshoot slightly.
 */
export async function reserveDailySend(shopId: string, channel: Channel): Promise<boolean> {
  try {
    const sb = getServiceSupabase()
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
    const { count, error } = await sb
      .from('notification_log')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', shopId)
      .eq('channel', channel)
      .gte('created_at', since)
    if (error || count == null || count >= DAILY_CAP[channel]) return false
    const { error: insErr } = await sb.from('notification_log').insert({ shop_id: shopId, channel })
    return !insErr
  } catch (e) {
    console.error('[notifyGuard] cap check failed', e)
    return false
  }
}
