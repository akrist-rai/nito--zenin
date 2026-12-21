import Link from 'next/link';

// Header, reading column and footer. Everything is a plain server component.
export function Shell({children}: {children: React.ReactNode}) {
  return (
    <div className="page">
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-header">
        <Link className="home" href="/">Nito Zenin</Link>
        <nav aria-label="Primary">
          <Link href="/docs/findings">findings</Link>{' '}
          <Link href="/docs/evidence">evidence</Link>{' '}
          <Link href="/docs/essays">essays</Link>{' '}
          <Link href="/docs/route-lab">route lab</Link>{' '}
          <Link href="/docs/decision-log">decisions</Link>{' '}
          <Link href="/docs/trip-planner">planner</Link>
        </nav>
      </header>
      <main id="main">{children}</main>
      <footer className="site-footer">
        <span>Bus speeds from public feeds. Street map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</span>
        <a href="https://github.com/akrist-rai/nito--zenin" target="_blank" rel="noopener noreferrer">View on GitHub</a>
      </footer>
    </div>
  );
}
