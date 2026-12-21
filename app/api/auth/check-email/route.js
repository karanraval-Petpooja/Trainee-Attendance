// Is this email a user of the app? Used by "Forgot password" before a reset link is sent.
// Returns only yes / no (and whether the account is active) – nothing else about the person.
import { admin, errorResponse, httpError } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const { email } = await req.json().catch(() => ({}));
    const e = String(email || '').trim().toLowerCase();
    if (!e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw httpError(400, 'Enter a valid email address');
    const { data, error } = await admin().from('profiles').select('status').ilike('email', e).limit(1);
    if (error) throw httpError(500, error.message);
    const p = data?.[0];
    return Response.json({ exists: Boolean(p), active: p ? p.status === 'active' : false });
  } catch (e) {
    return errorResponse(e);
  }
}
