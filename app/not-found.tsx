import Link from 'next/link';
import { BuilderLogo } from '@/components/wheel/builder-logo';

/* An address that is not here: the site's own ground and a way back, never the framework's white page */
export default function NotFound() {
  return (
    <main className="nf">
      <Link href="/" className="nf-mark" aria-label="Builder Day home"><BuilderLogo className="nf-logo" /><span>Builder Day</span></Link>
      <div className="nf-body">
        <h1 className="nf-h">This page is not here.</h1>
        <p className="nf-p">The address may be old, or a project may have been taken down.</p>
        <Link href="/" className="nf-go">Back to Builder Day</Link>
      </div>
    </main>
  );
}
