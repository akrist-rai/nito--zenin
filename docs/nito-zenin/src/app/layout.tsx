import type {Metadata, Viewport} from 'next';
import './globals.css';
import {Providers} from './providers';
import {Shell} from '@/components/Shell';
import {GROUPS, getPages} from '@/lib/content';

export const metadata: Metadata = {
  title: {default: 'Nito Zenin · Traffic forecasting documentation', template: '%s · Nito Zenin'},
  description: 'Documentation for Indian bus corridor analysis, route planning and adaptive speed forecasting.',
};
export const viewport: Viewport = {width: 'device-width', initialScale: 1, viewportFit: 'cover'};

export default function RootLayout({children}: {children: React.ReactNode}) {
  const pages = getPages().map((p) => ({
    slug: p.slug, title: p.title, group: p.group,
    keywords: [p.description, ...Array.from(p.body.matchAll(/^#{2,3} (.+)$/gm), (m) => m[1])],
  }));
  return (
    <html lang="en">
      <body>
        <Providers>
          <Shell pages={pages} groups={GROUPS}>{children}</Shell>
        </Providers>
      </body>
    </html>
  );
}
