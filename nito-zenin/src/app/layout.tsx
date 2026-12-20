import type {Metadata, Viewport} from 'next';
import '@astryxdesign/core/astryx.css';
import './globals.css';
import {Shell} from '@/components/Shell';

export const metadata: Metadata = {
  title: {default: 'Nito Zenin · Trip planner and Route lab guide', template: '%s · Nito Zenin'},
  description: 'Plan a trip on observed bus corridors, compare departure times and explore coordinated routing in the Route lab.',
};
export const viewport: Viewport = {width: 'device-width', initialScale: 1};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
