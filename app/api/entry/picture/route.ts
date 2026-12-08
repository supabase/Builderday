/* POST /api/entry/picture: a builder once took their entry's picture again here. One submit per person (owner,
   2026-12-07): the picture taken at the press stays, so this only refuses; a host can still take it again on the desk. */
import { no, offline } from '@/lib/server/http';

export async function POST() {
  const off = offline(); if (off) return off;
  return no('Your entry can’t be changed after you submit.', 409, { field: 'one' });
}
