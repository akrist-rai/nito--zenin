'use client';

import {Stack,HStack} from '@astryxdesign/core/Stack';
import {Breadcrumbs,BreadcrumbItem} from '@astryxdesign/core/Breadcrumbs';
import {Icon} from './Icon';
import {CopyButton} from './CopyButton';
import {useMemo} from 'react';
import Link from 'next/link';

import {Heading} from '@astryxdesign/core/Heading';
import {Markdown} from '@astryxdesign/core/Markdown';
import {createMarkdownHeadingLinks} from '@astryxdesign/core/Markdown/plugins';
import {Outline, useOutlineFromMarkdown} from '@astryxdesign/core/Outline';
import {Text} from '@astryxdesign/core/Text';


export type Neighbour = {slug: string; title: string} | null;

export function Doc(props: {slug: string; title: string; group: string; description: string; body: string; prev: Neighbour; next: Neighbour}) {
  const {slug, title, group, description, body, prev, next} = props;
  const plugins = useMemo(() => [createMarkdownHeadingLinks({headingIdPrefix: slug})], [slug]);
  const items = useOutlineFromMarkdown(body, {plugins}).filter((i) => i.level <= 3);

  function markdown(){
    const text=body.replace(/\]\((\/[^)]+)\)/g,(_,url)=>']('+new URL(url,window.location.origin).href+')');
    return ['# '+title,description,text].join('\n\n');
  }
  return (
    <Stack className="doc-grid">
      <article className="doc-main">
        <Stack className="doc-header">
          <HStack className="doc-toolbar" vAlign="center" hAlign="between" gap={2} wrap="wrap">
            <Breadcrumbs variant="supporting" separator={<Icon name="chevron" size={14}/>}>
              <BreadcrumbItem href="/">Documentation</BreadcrumbItem>
              <BreadcrumbItem isCurrent>{group}</BreadcrumbItem>
            </Breadcrumbs>
            <CopyButton label="Copy page" getValue={markdown}/>
          </HStack>
          <Heading level={1} className="doc-title">{title}</Heading>
          <Stack className="doc-lead"><Text as="p" type="large" color="secondary">{description}</Text></Stack>
        </Stack>
        <Markdown id={slug} plugins={plugins} contentWidth={900} headingLevelStart={1}>{body}</Markdown>
        <nav className="doc-footer" aria-label="Previous and next page">
          {prev ? <Link href={'/docs/'+prev.slug}><small>Previous</small>{prev.title}</Link> : <Stack />}
          {next ? <Link href={'/docs/'+next.slug}><small>Next</small>{next.title}</Link> : <Stack />}
        </nav>
      </article>
      {items.length > 1 && <aside className="doc-outline" aria-label="On this page"><Stack className="doc-outline-label"><Text type="label" color="secondary">On this page</Text></Stack>
        <Outline items={items} density="compact" />
      </aside>}
    </Stack>
  );
}
