import {Doc} from '@/components/Doc';
import {getHome} from '@/lib/content';

export default function Home() {
  const page = getHome();
  return <Doc title={page.title} date={page.date} tldr={page.tldr} html={page.html} />;
}
