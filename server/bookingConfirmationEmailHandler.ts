import type { VercelRequest, VercelResponse } from '@vercel/node'
import { Resend } from 'resend'
import { reserveDailySend, resolveNotifyTarget } from './notifyGuard'
import { RECEIPTS_FROM } from './emailConstants'
import {
  buildBookingConfirmationHTML,
  buildBookingConfirmationSubject,
  buildBookingConfirmationText,
  type BookingConfirmationEmailPayload,
} from './bookingConfirmationEmailTemplate'

export async function POST_bookingConfirmationEmail(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json')

  if (!process.env.RESEND_API_KEY) {
    return res.status(500).json({ error: 'RESEND_API_KEY is not configured' })
  }

  const body = req.body as Partial<BookingConfirmationEmailPayload> & {
    shopId?: string
    bookingId?: string
    clientId?: string
  }
  if (!body.shopId?.trim() || (!body.bookingId && !body.clientId)) {
    return res.status(400).json({ error: 'shopId and bookingId or clientId required' })
  }
  const target = await resolveNotifyTarget({
    shopId: body.shopId,
    bookingId: body.bookingId,
    clientId: body.clientId,
  })
  if (!target) return res.status(404).json({ error: 'Booking or client not found' })
  if (!target.clientEmail) return res.status(400).json({ error: 'Client has no email' })
  if (!body.serviceName?.trim()) {
    return res.status(400).json({ error: 'Missing booking details' })
  }
  if (!(await reserveDailySend(target.shopId, 'email'))) {
    return res.status(429).json({ error: 'Daily email limit reached for this shop' })
  }

  const payload: BookingConfirmationEmailPayload = {
    to: target.clientEmail,
    clientName: target.clientName,
    serviceName: body.serviceName.trim(),
    durationMin: Number(body.durationMin) || 0,
    date: body.date?.trim() || '',
    time: body.time?.trim() || '',
    therapistLabel: body.therapistLabel?.trim() || 'No preference',
    shopName: target.shopName,
    shopAddress: body.shopAddress?.trim(),
    shopPhone: body.shopPhone?.trim(),
    shopEmail: body.shopEmail?.trim(),
    logoUrl: body.logoUrl?.trim(),
    bookingRef: body.bookingRef?.trim() || 'BK-PENDING',
    cancelUrl: body.cancelUrl?.trim(),
    totalPrice: body.totalPrice != null ? Number(body.totalPrice) : undefined,
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    const result = await resend.emails.send({
      from: RECEIPTS_FROM,
      to: payload.to,
      subject: buildBookingConfirmationSubject(payload.shopName),
      html: buildBookingConfirmationHTML(payload),
      text: buildBookingConfirmationText(payload),
    })

    return res.status(200).json({ success: true, id: result.data?.id })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Email send failed'
    console.error('[email booking_confirmation]', message)
    return res.status(500).json({ error: message })
  }
}
