'use client';

import {useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Heading} from '@astryxdesign/core/Heading';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Text} from '@astryxdesign/core/Text';
import data from '@/lib/decisions.json';

type D = {id: string; layer: string; name: string; weight: number; ev: string; what: string; why: string; effect: string; alt: string};
const decisions = data.decisions as D[];
const EV = data.ev as Record<string, string>;
const VARIANT: Record<string, 'success' | 'info' | 'neutral' | 'warning'> = {measured: 'success', tested: 'info', reasoned: 'neutral', forced: 'warning'};

export function Decisions() {
  const [layer, setLayer] = useState('All');
  const [sort, setSort] = useState('order');
  const rows = useMemo(() => {
    const r = decisions.filter((d) => layer === 'All' || d.layer === layer);
    return sort === 'weight' ? [...r].sort((a, b) => b.weight - a.weight) : r;
  }, [layer, sort]);

  return (
    <div>
      <div className="toolbar-row">
        <SegmentedControl label="Filter by layer" value={layer} onChange={setLayer}>
          <SegmentedControlItem value="All" label="All" />
          {data.layers.map((l) => <SegmentedControlItem key={l} value={l} label={l} />)}
        </SegmentedControl>
        <SegmentedControl label="Sort decisions" value={sort} onChange={setSort}>
          <SegmentedControlItem value="order" label="In order" />
          <SegmentedControlItem value="weight" label="By weight" />
        </SegmentedControl>
      </div>
      {rows.map((d) => (
        <section className="decision" key={d.id} id={d.id.toLowerCase()}>
          <div style={{display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center'}}>
            <Text type="supporting" color="secondary">{d.id} · {d.layer}</Text>
            <Badge label={EV[d.ev]} variant={VARIANT[d.ev]} />
            <span style={{display: 'inline-flex', alignItems: 'center', gap: 8}}>
              <span className="weight-bar" style={{width: d.weight * 10}} aria-hidden />
              <Text type="supporting">Weight {d.weight} of 10</Text>
            </span>
          </div>
          <Heading level={3}>{d.name}</Heading>
          <dl>
            <dt><Text type="supporting">Chosen</Text></dt><dd><Text>{d.what}</Text></dd>
            <dt><Text type="supporting">Why</Text></dt><dd><Text>{d.why}</Text></dd>
            <dt><Text type="supporting">Effect</Text></dt><dd><Text>{d.effect}</Text></dd>
            <dt><Text type="supporting">Instead</Text></dt><dd><Text>{d.alt}</Text></dd>
          </dl>
        </section>
      ))}
    </div>
  );
}
