import {Stack} from '@astryxdesign/core/Stack';
import {Button} from '@astryxdesign/core/Button';
import {Heading} from '@astryxdesign/core/Heading';
import {Text} from '@astryxdesign/core/Text';
import {Link} from '@astryxdesign/core/Link';
import {GROUPS, getPages} from '@/lib/content';

const STATS = [
  {n: '82 papers', t: 'Verified metadata and an evidence map, with selected-section review of pivotal sources.'},
  {n: '5–60 min', t: 'Forecast horizons for one registered sensor network. Current demo weights are synthetic-trained.'},
  {n: 'Free plans', t: 'Kaggle training, static documentation and a sleeping CPU API. No availability guarantee.'},
];

export default function Home() {
  const pages = getPages();
  return (
    <Stack className="home">
      <Stack className="home-hero">
        <Text type="supporting" color="secondary">Documentation</Text>
        <Heading level={1} type="display-1">Traffic forecasting, built on evidence</Heading>
        <Stack className="doc-lead">
          <Text type="large" color="secondary">
            A student research project with a usable forecasting contract, a synthetic demo and a reproducible path to real-data evaluation. Explore the system design, compare simple baselines on Kaggle, and serve a small model through a CPU API.
          </Text>
        </Stack>
        <Stack className="home-actions">
          <Button variant="primary" label="Quickstart" href="/docs/quickstart" />
          <Button variant="secondary" label="Try the API" href="/docs/api" />
          <Button variant="ghost" label="Literature map" href="/docs/papers" />
        </Stack>
      </Stack>

      <Stack className="stat-row">
        {STATS.map((s) => (
          <Stack key={s.n}>
            <Heading level={2} type="display-3">{s.n}</Heading>
            <Text color="secondary">{s.t}</Text>
          </Stack>
        ))}
      </Stack>

      <Heading level={2}>What is inside</Heading>
      {GROUPS.map((g) => (
        <section key={g} style={{marginTop: 'var(--spacing-8)'}}>
          <Text type="label" color="secondary">{g}</Text>
          <Stack className="section-grid">
            {pages.filter((p) => p.group === g).map((p) => (
              <Stack key={p.slug}>
                <Link href={`/docs/${p.slug}`} weight="semibold">{p.title}</Link>
                <Stack><Text type="supporting" color="secondary">{p.description}</Text></Stack>
              </Stack>
            ))}
          </Stack>
        </section>
      ))}

      <Stack style={{marginTop: 'var(--spacing-10)'}}>
        <Text type="supporting" color="secondary">
          Research demo: existing forecasting results use synthetic data. Real METR-LA evaluation and public backend deployment are pending. No live traffic or navigation claims.
        </Text>
      </Stack>
    </Stack>
  );
}
