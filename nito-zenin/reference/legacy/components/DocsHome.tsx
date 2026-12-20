'use client';

import Link from 'next/link';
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
  return <article className="post">
    <h1 className="post-title">Plan a trip with Nito Zenin</h1>
    <p className="post-meta">Guide</p>
    <p className="post-lead"><strong>tl;dr</strong> {lead}</p>

    <h2>Across Bengaluru</h2>
    <figure>
      <svg viewBox="140 104 670 290" role="img" aria-label="Example map from Rajajinagar at A to Indiranagar at B">
        <Basemap city="bengaluru"/>
        <g strokeLinejoin="round" strokeLinecap="round" fill="none">
          <polyline points={route} stroke="#fff" strokeWidth="11"/>
          <polyline points={route} stroke="var(--color-text-accent)" strokeWidth="6"/>
        </g>
        {([[267,212,'A','Rajajinagar'],[672,285,'B','Indiranagar']] as const).map(([x,y,pin,label])=>
          <g key={label} transform={`translate(${x} ${y})`} textAnchor="middle" fontWeight="bold" fontSize="19">
            <circle r="17" stroke="#fff" strokeWidth="3" fill="var(--color-text-accent)"/>
            <text y="7" fill="#fff">{pin}</text>
            <rect x="-80" y="-65" rx="8" width="160" height="36" fill="#fff"/>
            <text y="-40" fill="currentColor">{label}</text>
          </g>)}
      </svg>
      <figcaption>Illustrated route from A to B. © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a></figcaption>
    </figure>
    <p>Follow the line from A to B. Select a segment in the planner to compare current and usual bus speeds.{' '}
      {planner ? <a href={planner}>Open the trip planner</a> : <Link href="/docs/trip-planner">Plan your first trip</Link>}.</p>

    <h2>Explore the guide</h2>
    <ul>
      {guides.map(([slug,label,note])=><li key={slug}><Link href={'/docs/'+slug}>{label}</Link> — {note}</li>)}
    </ul>
  </article>
}
