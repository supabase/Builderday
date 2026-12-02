/* POST /api/auth/confirm (form): the button on /in/confirm, from the link in the code email. With no page asked for, it
   lands on the preview page on the person's city before the day, their city after. */
import { NextResponse } from 'next/server';
import { confirmToken } from '@/lib/server/auth';
import { backendOn, emailSignIn, siteUrl } from '@/lib/server/env';
import { passOf } from '@/lib/server/people';
import { landing } from '@/lib/server/gate';
import { unbase } from '@/lib/routes';
import { STAFF_ONLY } from '@/lib/signin';
import { crossSite } from '@/lib/server/http';

export async function POST(req: Request) {
  const base = siteUrl(req);
  if (!backendOn()) return NextResponse.redirect(base + '/in?e=offline', 303);
  if (!emailSignIn()) return NextResponse.redirect(base + '/in?e=supabase', 303);
  /* only the button on our own page: another site cannot sign a visitor in as someone else */
  if (crossSite(req)) return NextResponse.redirect(base + '/in?e=failed', 303);
  const f = await req.formData().catch(() => null);
  const th = String(f?.get('th') || ''), next = unbase(String(f?.get('next') || ''));
  const r = await confirmToken(th);
  if (!r.ok) return NextResponse.redirect(base + '/in?e=' + (r.error === STAFF_ONLY ? 'staff' : /used|run out/.test(r.error) ? 'used' : 'failed'), 303);
  if (next.startsWith('/') && !next.startsWith('//') && next !== '/') return NextResponse.redirect(base + next, 303);
  const pass = await passOf(r.person.id);
  return NextResponse.redirect(base + await landing(pass?.city || null), 303);
}
