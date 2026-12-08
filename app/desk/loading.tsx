import '@/components/desk/desk.css';

/* While the desk's first state is read, its own head goes out at once, so the first visit from the site lands on the
   desk's frame instead of the site's bare loading ground. */
export default function DeskLoading() {
  return (
    <div className="dk">
      <header className="dk-head">
        <nav className="dk-bar dk-path" aria-label="Desk">
          <span className="dk-crumb is-still">Desk</span>
        </nav>
      </header>
      <main className="dk-main" aria-busy="true"><span className="sr-only" role="status">Loading the desk</span></main>
    </div>
  );
}
