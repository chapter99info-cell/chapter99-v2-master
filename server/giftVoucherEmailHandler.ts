import type { VercelRequest, VercelResponse } from '@vercel/node'
import { Resend } from 'resend'
import { getServiceSupabase } from './supabaseServer'
import { reserveDailySend } from './notifyGuard'
import { VOUCHERS_FROM } from './emailConstants'
import {
  buildGiftVoucherEmailHTML,
  buildGiftVoucherEmailSubject,
  buildGiftVoucherEmailText,
  type GiftVoucherEmailPayload,
} from './giftVoucherEmailTemplate'

export async function POST_giftVoucherEmail(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')

  if (!process.env.RESEND_API_KEY) {
    return res.status(500).json({ error: 'RESEND_API_KEY is not configured' })
  }

  const body = req.body as Partial<GiftVoucherEmailPayload> & { shopId?: string }

  if (!body.shopId?.trim() || !body.voucherCode?.trim()) {
    return res.status(400).json({ error: 'shopId and voucherCode required' })
  }

  // Recipient, amount and expiry come from the stored voucher, not the request.
  const shopId = body.shopId.trim()
  const sb = getServiceSupabase()
  const { data: voucher } = await sb
    .from('gift_vouchers')
    .select('original_amount, expiry_date, buyer_name, buyer_email, recipient_email')
    .eq('shop_id', shopId)
    .eq('code', body.voucherCode.trim())
    .maybeSingle()
  const to = String(voucher?.recipient_email || voucher?.buyer_email || '').trim()
  if (!voucher || !to) {
    return res.status(404).json({ error: 'Voucher not found or has no email' })
  }
  const { data: shop } = await sb.from('shops').select('name').eq('id', shopId).maybeSingle()
  if (!(await reserveDailySend(shopId, 'email'))) {
    return res.status(429).json({ error: 'Daily email limit reached for this shop' })
  }

  const payload: GiftVoucherEmailPayload = {
    to,
    buyerName: String(voucher.buyer_name || '').trim() || 'Guest',
    voucherCode: body.voucherCode.trim(),
    amount: Number(voucher.original_amount) || 0,
    expiryDate: String(voucher.expiry_date ?? ''),
    shopName: String(shop?.name ?? 'Chapter99'),
    shopAddress: body.shopAddress?.trim() ?? '',
    shopPhone: body.shopPhone?.trim() ?? '',
    shopEmail: body.shopEmail?.trim(),
    logoUrl: body.logoUrl?.trim(),
  }

  if (payload.amount <= 0) {
    return res.status(400).json({ error: 'Invalid voucher amount' })
  }

  const resend = new Resend(process.env.RESEND_API_KEY)

  try {
    const result = await resend.emails.send({
      from: VOUCHERS_FROM,
      to: payload.to,
      subject: buildGiftVoucherEmailSubject(payload),
      html: buildGiftVoucherEmailHTML(payload),
      text: buildGiftVoucherEmailText(payload),
    })

    return res.json({ success: true, id: result.data?.id })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to send email'
    return res.status(500).json({ error: message })
  }
}
