import type {Metadata, Viewport} from 'next';
import './globals.css';
import {Providers} from './providers';
import {Shell} from '@/components/Shell';
import {GROUPS, getPages} from '@/lib/content';

export const metadata: Metadata = {
  title: {default: 'Reshaping traffic', template: '%s · Reshaping traffic'},
  description: 'Documentation for reshaping-traffic: spatio-temporal traffic forecasting with graph attention and Mamba, plus closed-loop route control.',
};
export const viewport: Viewport = {width: 'device-width', initialScale: 1, viewportFit: 'cover'};

export default function RootLayout({children}: {children: React.ReactNode}) {
  const pages = getPages().map((p) => ({
    slug: p.slug, title: p.title, group: p.group,
    keywords: [...p.body.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1]),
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
