import { createClient } from '@supabase/supabase-js'
import type { VercelRequest, VercelResponse } from '@vercel/node'

/**
 * Staff PIN login. The browser anon key cannot execute verify_pin.
 * Called from the existing /api/email function so production stays within
 * the serverless function limit. Never returns pin_hash.
 */
export default async function verifyPinHandler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' })

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim()
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!url || !key) {
    return res.status(500).json({ success: false, error: 'PIN server is not configured' })
  }

  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {}) as Record<string, unknown>
  const shopId = String(body.shop_id || '').trim()
  const pin = String(body.pin || '').trim()
  if (!shopId || !/^\d{4}$/.test(pin)) {
    return res.status(400).json({ success: false, error: 'shop_id and 4-digit pin required' })
  }

  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await admin.rpc('verify_pin_secure', {
    p_shop_id: shopId,
    p_pin: pin,
    p_role: null,
  })
  if (error) return res.status(500).json({ success: false, error: 'Could not verify PIN' })

  const result = (data ?? {}) as Record<string, unknown>
  if (result.success !== true) {
    const status = result.locked === true ? 429 : result.access_locked === true ? 403 : 401
    return res.status(status).json({
      success: false,
      locked: Boolean(result.locked),
      access_locked: Boolean(result.access_locked),
      billing_issue: Boolean(result.billing_issue),
      error: (result.error as string) || 'Invalid PIN',
    })
  }

  return res.status(200).json({
    success: true,
    level: result.level,
    staffId: result.staffId,
    staffName: result.staffName,
  })
}
