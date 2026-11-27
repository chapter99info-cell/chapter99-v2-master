// Locked 2026-11-27 (Chapter99 audit F2). Real email/SMS will move to the V4 app with staff JWT.
import type { VercelRequest, VercelResponse } from '@vercel/node'

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  return res.status(410).json({ error: 'SMS sending is disabled on this host' })
}
