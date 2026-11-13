import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sendShopSms, type SmsPriority } from './smsGateway'
import { reserveDailySend, resolveNotifyTarget } from './notifyGuard'

type SmsKind = 'booking_confirmation' | 'receipt_thanks'

/** POST /api/sms — { shopId, bookingId | clientId, kind }. Recipient and text are built server-side. */
export async function POST_sms(req: VercelRequest, res: VercelResponse) {
  const { shopId, bookingId, clientId, kind } = (req.body ?? {}) as {
    shopId?: string
    bookingId?: string
    clientId?: string
    kind?: SmsKind
  }

  if (!shopId?.trim()) {
    return res.status(400).json({ error: 'shopId required — SMS gated per shop' })
  }
  if (!bookingId && !clientId) {
    return res.status(400).json({ error: 'bookingId or clientId required' })
  }
  if (kind !== 'booking_confirmation' && kind !== 'receipt_thanks') {
    return res.status(400).json({ error: 'Unsupported SMS kind' })
  }

  const target = await resolveNotifyTarget({ shopId, bookingId, clientId })
  if (!target) return res.status(404).json({ error: 'Booking or client not found' })
  if (!target.clientPhone) return res.json({ success: false, skipped: true, reason: 'no_phone' })

  let message: string
  let priority: SmsPriority
  if (kind === 'booking_confirmation') {
    const when = target.startTime
      ? new Date(target.startTime).toLocaleString('en-AU', {
          timeZone: 'Australia/Sydney',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: 'numeric',
          minute: '2-digit',
        })
      : ''
    message = `Hi ${target.clientName}! Your booking at ${target.shopName} is confirmed${when ? ` for ${when}` : ''}. We look forward to seeing you!`
    priority = 'critical'
  } else {
    message = `Thanks for visiting ${target.shopName}! Your receipt has been sent to your email. Hope to see you again soon!`
    priority = 'low'
  }

  if (!(await reserveDailySend(target.shopId, 'sms'))) {
    return res.status(429).json({ error: 'Daily SMS limit reached for this shop' })
  }

  const result = await sendShopSms({ shopId: target.shopId, to: target.clientPhone, message, priority })

  if (result.skipped) {
    return res.json({ success: false, skipped: true, reason: result.reason })
  }
  if (!result.sent) {
    return res.status(500).json({ error: result.reason ?? 'SMS failed' })
  }
  return res.json({ success: true, sid: result.sid })
}
