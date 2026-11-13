import type { VercelRequest, VercelResponse } from '@vercel/node'
import { Resend } from 'resend'
import {
  buildOwnerBookingNotificationHTML,
  buildOwnerBookingNotificationSubject,
  buildOwnerBookingNotificationText,
  type OwnerBookingNotificationPayload,
} from './bookingOwnerNotificationEmailTemplate'

import { reserveDailySend, resolveNotifyTarget } from './notifyGuard'

const FROM = 'Chapter99 Bookings <onboarding@resend.dev>'

export async function POST_ownerBookingNotificationEmail(
  req: VercelRequest,
  res: VercelResponse
) {
  res.setHeader('Content-Type', 'application/json')

  if (!process.env.RESEND_API_KEY) {
    return res.status(500).json({ error: 'RESEND_API_KEY is not configured' })
  }

  const body = req.body as Partial<OwnerBookingNotificationPayload> & { shopId?: string }
  if (!body.shopId?.trim() || !body.bookingId?.trim()) {
    return res.status(400).json({ error: 'shopId and bookingId required' })
  }
  const target = await resolveNotifyTarget({ shopId: body.shopId, bookingId: body.bookingId })
  if (!target) return res.status(404).json({ error: 'Booking not found' })
  const ownerEmail = target.notificationEmail || target.shopEmail
  if (!ownerEmail) return res.status(400).json({ error: 'Shop has no notification email' })
  if (!body.serviceName?.trim()) {
    return res.status(400).json({ error: 'Missing booking details' })
  }
  if (!(await reserveDailySend(target.shopId, 'email'))) {
    return res.status(429).json({ error: 'Daily email limit reached for this shop' })
  }

  const payload: OwnerBookingNotificationPayload = {
    to: ownerEmail,
    clientName: target.clientName,
    clientPhone: target.clientPhone || undefined,
    clientEmail: target.clientEmail || undefined,
    serviceName: body.serviceName.trim(),
    durationMin: Number(body.durationMin) || 0,
    date: body.date?.trim() || '',
    time: body.time?.trim() || '',
    therapistLabel: body.therapistLabel?.trim(),
    shopName: target.shopName,
    source: body.source?.trim(),
    bookingId: body.bookingId.trim(),
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    const result = await resend.emails.send({
      from: FROM,
      to: payload.to,
      subject: buildOwnerBookingNotificationSubject(payload.shopName, payload.clientName),
      html: buildOwnerBookingNotificationHTML(payload),
      text: buildOwnerBookingNotificationText(payload),
    })

    return res.status(200).json({ success: true, id: result.data?.id })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Email send failed'
    console.error('[email owner_booking]', message)
    return res.status(500).json({ error: message })
  }
}
