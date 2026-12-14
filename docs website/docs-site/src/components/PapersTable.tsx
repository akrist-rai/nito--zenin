'use client';

import {useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Link} from '@astryxdesign/core/Link';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Table} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {CLUSTERS, PAPERS, type Paper} from '@/lib/papers';

const ALL = 'All';

export function PapersTable() {
  const [cluster, setCluster] = useState(ALL);
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return PAPERS.filter((p) =>
      (cluster === ALL || p.cluster === cluster) &&
      (!needle || `${p.title} ${p.by} ${p.what}`.toLowerCase().includes(needle)));
  }, [cluster, q]);

  return (
    <div>
      <div className="toolbar-row">
        <div style={{flex: '1 1 240px', maxWidth: 360}}>
          <TextInput label="Search papers" isLabelHidden startIcon="search" placeholder="Search title, author or idea" value={q} onChange={setQ} hasClear />
        </div>
        <SegmentedControl label="Filter by cluster" value={cluster} onChange={setCluster}>
          <SegmentedControlItem value={ALL} label="All" />
          {CLUSTERS.map((c) => (
            <SegmentedControlItem key={c} value={c} label={c} />
          ))}
        </SegmentedControl>
      </div>
      <Text color="secondary" type="supporting">{rows.length} of {PAPERS.length} papers</Text>
      <Table<Paper>
        data={rows}
        idKey="n"
        hasHover
        columns={[
          {key: 'n', header: '#', width: {type: 'pixel', value: 56}},
          {key: 'title', header: 'Paper', renderCell: (p) => (
            <div>
              <Link href={`https://arxiv.org/abs/${p.arxiv}`} isExternalLink>{p.title}</Link>
              <div><Text type="supporting" color="secondary">{p.by}, {p.when}</Text></div>
            </div>
          )},
          {key: 'what', header: 'What it implemented', renderCell: (p) => <Text type="supporting">{p.what}</Text>},
          {key: 'cluster', header: 'Cluster', width: {type: 'pixel', value: 180}, renderCell: (p) => <Badge label={p.cluster} />},
        ]}
      />
    </div>
  );
}
