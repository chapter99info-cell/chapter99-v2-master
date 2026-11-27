// Locked 2026-11-27 (Chapter99 audit F2). Real email/SMS will move to the V4 app with staff JWT.
import type { VercelRequest, VercelResponse } from '@vercel/node'
import verifyPinHandler from '../server/verifyPinHandler'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = Array.isArray(req.query.action) ? req.query.action[0] : req.query.action
  if (action === 'verify-pin') return verifyPinHandler(req, res)

  return res.status(410).json({ error: 'Email sending is disabled on this host' })
}
