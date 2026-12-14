'use client';

import {useMemo, useState} from 'react';
import {Stack} from '@astryxdesign/core/Stack';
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
    <Stack>
      <Stack className="toolbar-row">
        <Stack width="100%">
          <TextInput label="Search papers" isLabelHidden startIcon="search" placeholder="Search title, author or idea" value={q} onChange={setQ} hasClear />
        </Stack>
        <SegmentedControl label="Filter by cluster" value={cluster} onChange={setCluster}>
          <SegmentedControlItem value={ALL} label="All" />
          {CLUSTERS.map((c) => (
            <SegmentedControlItem key={c} value={c} label={c} />
          ))}
        </SegmentedControl>
      </Stack>
      <Text color="secondary" type="supporting">{rows.length} of {PAPERS.length} papers</Text>
      <Table<Paper>
        data={rows}
        idKey="n"
        hasHover
        columns={[
          {key: 'n', header: '#', width: {type: 'pixel', value: 56}},
          {key: 'title', header: 'Paper', renderCell: (p) => (
            <Stack>
              <Link href={`https://arxiv.org/abs/${p.arxiv}`} isExternalLink>{p.title}</Link>
              <Stack><Text type="supporting" color="secondary">{p.by}, {p.when}. {p.review}.</Text></Stack>
            </Stack>
          )},
          {key: 'what', header: 'Relevance to this project', renderCell: (p) => <Text type="supporting">{p.what}</Text>},
          {key: 'cluster', header: 'Cluster', width: {type: 'pixel', value: 180}, renderCell: (p) => <Text type="supporting">{p.cluster}</Text>},
        ]}
      />
    </Stack>
  );
}
