import {Doc} from '@/components/Doc';
import {getHome, getPages} from '@/lib/content';

export default function Home() {
  const page = getHome();
  const first = getPages()[0];
  return <Doc title={page.title} date={page.date} dateLabel={page.dateLabel} meta={page.meta} tldr={page.tldr} html={page.html} next={{slug: first.slug, title: first.title}} />;
}
