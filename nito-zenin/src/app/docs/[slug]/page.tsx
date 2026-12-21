import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {Doc} from '@/components/Doc';
import {getPage, getPages} from '@/lib/content';

export function generateStaticParams() {
  return getPages().map((p) => ({slug: p.slug}));
}

export async function generateMetadata({params}: {params: Promise<{slug: string}>}): Promise<Metadata> {
  const page = getPage((await params).slug);
  return page ? {title: page.title, description: page.description.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')} : {};
}

export default async function DocPage({params}: {params: Promise<{slug: string}>}) {
  const {slug} = await params;
  const page = getPage(slug);
  if (!page) notFound();
  const all = getPages();
  const i = all.findIndex((p) => p.slug === slug);
  const nb = (p?: {slug: string; title: string}) => (p ? {slug: p.slug, title: p.title} : null);
  return <Doc title={page.title} group={page.group} date={page.date} dateLabel={page.dateLabel} meta={page.meta} tldr={page.tldr} html={page.html} prev={nb(all[i - 1])} next={nb(all[i + 1])} />;
}
