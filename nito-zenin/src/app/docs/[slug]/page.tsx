import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {Doc} from '@/components/Doc';
import {getPage, getPages, MOVED} from '@/lib/content';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';

export function generateStaticParams() {
  return [...getPages().map((p) => ({slug: p.slug})), ...Object.keys(MOVED).map((slug) => ({slug}))];
}

export async function generateMetadata({params}: {params: Promise<{slug: string}>}): Promise<Metadata> {
  const {slug} = await params;
  if (MOVED[slug]) return {title: 'Moved: ' + (getPage(MOVED[slug])?.title ?? MOVED[slug]), robots: {index: false}};
  const page = getPage(slug);
  return page ? {title: page.title, description: page.description.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')} : {};
}

export default async function DocPage({params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  if (MOVED[slug]) {
    // An old address: point to the page that now holds this content, and refresh to it.
    const target = getPage(MOVED[slug]);
    if (!target) notFound();
    const href = `/docs/${target.slug}/`;
    return (
      <article className="post moved">
        <meta httpEquiv="refresh" content={`0; url=${BASE}${href}`} />
        <h1 className="post-title">This page has moved</h1>
        <p>Its content is now part of <Link href={href}>{target.title}</Link>.</p>
      </article>
    );
  }
  const page = getPage(slug);
  if (!page) notFound();
  const all = getPages();
  const i = all.findIndex((p) => p.slug === slug);
  const nb = (p?: {slug: string; title: string}) => (p ? {slug: p.slug, title: p.title} : null);
  return <Doc title={page.title} group={page.group} date={page.date} dateLabel={page.dateLabel} meta={page.meta} tldr={page.tldr} html={page.html} prev={nb(all[i - 1])} next={nb(all[i + 1])} />;
}
