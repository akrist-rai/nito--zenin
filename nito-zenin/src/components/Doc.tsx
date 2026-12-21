import Link from 'next/link';
import {VisuallyHidden} from '@astryxdesign/core/VisuallyHidden';

export type Neighbour = {slug: string; title: string} | null;

// One article: title, date, tl;dr, then the rendered body.
export function Doc(props: {title: string; date: string; tldr: string; html: string; group?: string; dateLabel?: string; meta?: string; prev?: Neighbour; next?: Neighbour}) {
  const {title, date, tldr, html, group, dateLabel = 'Last reviewed', meta, prev, next} = props;
  return (
    <article className="post">
      {group && <p className="post-group">{group}</p>}
      <h1 className="post-title">{title}</h1>
      {meta ? <p className="post-date" dangerouslySetInnerHTML={{__html: meta}} /> : <p className="post-date">{dateLabel} {date}</p>}
      <p className="tldr"><strong>tl;dr:</strong> <span dangerouslySetInnerHTML={{__html: tldr}} /></p>
      <div dangerouslySetInnerHTML={{__html: html}} />
      {(prev || next) && (
        <nav className="post-nav" aria-label="Previous and next page">
          {prev ? <Link href={'/docs/' + prev.slug}><VisuallyHidden>Previous article </VisuallyHidden>← {prev.title}</Link> : <span />}
          {next ? <Link href={'/docs/' + next.slug}><VisuallyHidden>Next article </VisuallyHidden>{next.title} →</Link> : <span />}
        </nav>
      )}
    </article>
  );
}
