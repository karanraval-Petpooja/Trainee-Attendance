// Switch between two LINKED accounts of the same person (e.g. manager ⇄ trainer login), without a password.
// Only works when both profiles point at each other (profiles.linked_profile_id) and both are active.
// Returns a one-time sign-in token for the other account; nothing is emailed.
import { errorResponse, httpError, requireUser } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const { a, me } = await requireUser(req);
    if (!me.linked_profile_id) throw httpError(403, 'No linked account to switch to');
    const { data: other } = await a.from('profiles').select('id, email, status, role, linked_profile_id').eq('id', me.linked_profile_id).single();
    if (!other || other.linked_profile_id !== me.id) throw httpError(403, 'The accounts are not linked both ways');
    if (other.status !== 'active') throw httpError(403, 'The other account is not active');
    const { data: au } = await a.auth.admin.getUserById(other.id);
    const email = au?.user?.email || other.email;
    if (!email) throw httpError(500, 'The other account has no email');
    const { data, error } = await a.auth.admin.generateLink({ type: 'magiclink', email });
    if (error) throw httpError(500, error.message);
    return Response.json({ token_hash: data.properties.hashed_token, role: other.role });
  } catch (e) {
    return errorResponse(e);
  }
}
