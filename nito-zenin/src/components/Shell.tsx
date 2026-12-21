import Link from 'next/link';

// Header, reading column and footer. Everything is a plain server component.
export function Shell({children}: {children: React.ReactNode}) {
  return (
    <div className="page">
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header">
        <Link className="home" href="/">Nito Zenin</Link>
        <nav aria-label="Primary">
          <Link href="/docs/big-picture">big picture</Link>{' '}
          <Link href="/docs/scoreboard">scoreboard</Link>{' '}
          <Link href="/docs/program-map">program</Link>{' '}
          <Link href="/docs/how-we-collect-city-data">data</Link>{' '}
          <Link href="/docs/api-reference">api</Link>{' '}
          <Link href="/docs/evidence">evidence</Link>{' '}
          <Link href="/docs/why-we-built-it">why</Link>{' '}
          <Link href="/docs/route-lab">route lab</Link>
        </nav>
      </header>
      <main id="main">{children}</main>
      <footer className="site-footer">
        <span>Bus speeds from public feeds. Every number is tagged measured, simulated, assumed, unproven or not built. Street map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</span>
      </footer>
    </div>
  );
}
