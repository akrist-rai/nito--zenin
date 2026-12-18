'use client';

import Link from 'next/link';
import {Heading} from '@astryxdesign/core/Heading';
import {Stack,HStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {Breadcrumbs,BreadcrumbItem} from '@astryxdesign/core/Breadcrumbs';
import {CopyButton} from './CopyButton';
import {Icon} from './Icon';
import {Basemap} from './Basemap';

const guides=[
  ['trip-planner','Plan your first trip','Find covered stops or pick two points on the map.'],
  ['routes','Compare routes','Compare time, distance and petrol cost across departure hours.'],
  ['explorer','Read the traffic map','Use colours and street details to find delays.'],
  ['signals','Signals and bumps','Explore a junction and its nearby bus readings.'],
  ['forecasts','Understand forecasts','See what is typical and when to expect an unusual slowdown.'],
  ['privacy','Export and privacy','Save your path and check where coordinates are shared.'],
  ['errors','Troubleshooting','Get help with missing stops, connections and old readings.'],
] as const;

const lead='Pick two stops, compare routes and see where buses slow down. Check the next hour against a typical day before you leave.';
const planner=process.env.NEXT_PUBLIC_APP_URL || (process.env.NEXT_PUBLIC_BASE_PATH ? '' : 'http://127.0.0.1:8787/');
const route='267,212 278,231 313,240 338,247 358,246 385,248 415,268 431,261 451,240 545,272 578,284 599,272 632,258 670,257 672,285';

export function DocsHome(){
  const markdown=()=>['# Nito Zenin guide',lead,
    ...guides.map(([slug,label,note])=>'['+label+']('+new URL('docs/'+slug+'/',window.location.href).href+') — '+note)].join('\n\n');
  return <article className="front">
    <Stack className="doc-header">
      <HStack className="doc-toolbar" vAlign="center" hAlign="between" gap={2}>
        <Breadcrumbs variant="supporting" separator={<Icon name="chevron" size={14}/>}>
          <BreadcrumbItem>Getting started</BreadcrumbItem>
          <BreadcrumbItem isCurrent>Overview</BreadcrumbItem>
        </Breadcrumbs>
        <CopyButton label="Copy page" getValue={markdown}/>
      </HStack>
      <Heading level={1} className="doc-title">Plan a trip with Nito Zenin</Heading>
      <Stack className="doc-lead"><Text as="p" type="large" color="secondary">{lead}</Text></Stack>
    </Stack>
    <section className="try-it" aria-label="Illustrated route in Bengaluru">
      <Stack gap={3} className="sample-code">
        <HStack vAlign="center" hAlign="between" gap={2} wrap="wrap">
          <Heading level={2}>Across Bengaluru</Heading>
          <Text color="secondary" type="supporting">Illustrated route</Text>
        </HStack>
        <svg viewBox="140 104 670 290" role="img" aria-label="Example map from Rajajinagar at A to Indiranagar at B">
          <Basemap city="bengaluru"/>
          <g strokeLinejoin="round" strokeLinecap="round" fill="none">
            <polyline points={route} stroke="var(--card)" strokeWidth="11"/>
            <polyline points={route} stroke="var(--color-text-accent)" strokeWidth="6"/>
          </g>
          {([[267,212,'A','Rajajinagar'],[672,285,'B','Indiranagar']] as const).map(([x,y,pin,label])=>
            <g key={label} transform={`translate(${x} ${y})`} textAnchor="middle" fontWeight="bold" fontSize="19">
              <circle r="17" stroke="var(--card)" strokeWidth="3" fill="var(--color-text-accent)"/>
              <text y="7" fill="var(--card)">{pin}</text>
              <rect x="-80" y="-65" rx="8" width="160" height="36" fill="var(--card)"/>
              <text y="-40" fill="currentColor">{label}</text>
            </g>)}
        </svg>
        <Text as="p" type="supporting" color="secondary">Follow the purple line from A to B. Select a segment in the planner to compare current and usual bus speeds.</Text>
        <HStack hAlign="between" vAlign="center" wrap="wrap" gap={2}>
          <small>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a></small>
          {planner ? <a href={planner}>Open trip planner ↗</a> : <Link href="/docs/trip-planner">Plan your first trip →</Link>}
        </HStack>
      </Stack>
    </section>
    <section className="guide-list">
      <Heading level={2}>Explore the guide</Heading>
      {guides.map(([slug,label,note])=><Link key={slug} href={'/docs/'+slug}>
        <strong>{label}</strong><Text color="secondary">{note}</Text>
      </Link>)}
    </section>
  </article>
}
