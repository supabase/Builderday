import { BuilderLogo } from '@/components/wheel/builder-logo';

/* While a page's data is on its way, the page's own ground goes out at once (with the head: its colours, the early
   check of who is signed in). A quick page looks the same as before; only one still coming after half a second shows
   the mark, quietly. */
export default function Loading() {
  return (
    <div className="page-wait" role="status">
      <BuilderLogo className="page-wait-mark" />
      <span className="sr-only">Loading</span>
    </div>
  );
}
