'use client';

import {Stack} from '@astryxdesign/core/Stack';
import {Playground} from './Playground';
import {useMemo} from 'react';
import {NetworkExplorer} from './NetworkExplorer';
import {Link} from '@astryxdesign/core/Link';
import {HStack} from '@astryxdesign/core/Stack';
import {Heading} from '@astryxdesign/core/Heading';
import {Markdown} from '@astryxdesign/core/Markdown';
import {createMarkdownHeadingLinks} from '@astryxdesign/core/Markdown/plugins';
import {Outline, useOutlineFromMarkdown} from '@astryxdesign/core/Outline';
import {Text} from '@astryxdesign/core/Text';
import {Button} from '@astryxdesign/core/Button';
import {FIGURES} from './Figures';
import {PapersTable} from './PapersTable';
import {Decisions} from './Decisions';

type Seg =
  | {kind: 'md'; text: string}
  | {kind: 'figure' | 'component'; name: string}
  | {kind: 'note'; text: string};

function segments(body: string): Seg[] {
  const out: Seg[] = [];
  const re = /^\{\{(figure|component):(\w+)\}\}$|^:::warning\n([\s\S]*?)\n:::$/gm;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (m.index > last) out.push({kind: 'md', text: body.slice(last, m.index).trim()});
    if (m[1]) out.push({kind: m[1] as 'figure' | 'component', name: m[2]});
    else out.push({kind: 'note', text: m[3].trim()});
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({kind: 'md', text: body.slice(last).trim()});
  return out.filter((s) => s.kind !== 'md' || s.text);
}

export type Neighbour = {slug: string; title: string} | null;

export function Doc(props: {slug: string; title: string; group: string; description: string; body: string; prev: Neighbour; next: Neighbour}) {
  const {slug, title, group, description, body, prev, next} = props;
  const segs = useMemo(() => segments(body), [body]);
  const plugins = useMemo(() => [createMarkdownHeadingLinks({headingIdPrefix: slug})], [slug]);
  const mdOnly = useMemo(() => segs.filter((s) => s.kind === 'md').map((s) => (s as {text: string}).text).join('\n\n'), [segs]);
  const items = useOutlineFromMarkdown(mdOnly, {plugins}).filter((i) => i.level <= 3);

  return (
    <Stack className="doc-grid">
      <article className="doc-main">
        <Stack className="doc-header">
          <Text type="label" color="secondary">{group.toUpperCase()} / NITO ZENIN</Text>
          <Heading level={1} className="doc-title" style={{fontSize:'var(--nito-page-size)',lineHeight:1.12}}>{title}</Heading>
          <Stack className="doc-lead"><Text as="p" type="large" color="secondary">{description}</Text></Stack>
          <HStack className="doc-meta" gap={4} wrap="wrap"><Text type="supporting" color="secondary">{Math.max(1, Math.ceil(body.split(/\s+/).length / 220))} min read</Text><Link href={`https://github.com/akrist-rai/nito--zenin/blob/main/docs%20website/docs-site/content/${slug}.md`}>View source ↗</Link></HStack>
        </Stack>
        {segs.map((s, i) => {
          if (s.kind === 'md') return <Markdown key={i} id={`${slug}-${i}`} plugins={plugins} contentWidth={720} headingLevelStart={1}>{s.text}</Markdown>;
          if (s.kind === 'note') return <Stack key={i} className="doc-note"><Text as="p" color="secondary">{s.text}</Text></Stack>;
          if (s.kind === 'figure') {
            const f = FIGURES[s.name];
            return <figure className="figure" key={i}>{f.el}<figcaption><Text type="supporting" color="secondary">{f.caption}</Text></figcaption></figure>;
          }
          return s.name === 'papers' ? <PapersTable key={i} /> : s.name === 'playground' ? <Playground key={i} /> : s.name === 'network' ? <NetworkExplorer key={i} /> : <Decisions key={i} />;
        })}
        <nav className="doc-footer" aria-label="Previous and next page">
          {prev ? <Button variant="ghost" label={`← ${prev.title}`} href={`/docs/${prev.slug}`} /> : <Stack />}
          {next ? <Button variant="ghost" label={`${next.title} →`} href={`/docs/${next.slug}`} /> : <Stack />}
        </nav>
      </article>
      {items.length > 1 && <aside className="doc-outline" aria-label="On this page"><Stack className="doc-outline-label"><Text type="label" color="secondary">On this page</Text></Stack>
        <Outline items={items} density="compact" />
      </aside>}
    </Stack>
  );
}
