import { NextResponse } from 'next/server';
import { publicTour } from '@/lib/tour/server/supabase';

/* The tour project's browser-safe settings (its address and publishable key), for the wall's chapter slides.
   Nothing secret: the same two values the console put in every page. 404 when the tour is not set up here. */
export async function GET() {
  const t = publicTour();
  return t ? NextResponse.json(t) : NextResponse.json({ error: 'The platform tour project is not configured on this server.' }, { status: 404 });
}
