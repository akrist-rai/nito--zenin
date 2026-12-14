import {Button} from '@astryxdesign/core/Button';
import {Heading} from '@astryxdesign/core/Heading';
import {Text} from '@astryxdesign/core/Text';
import {Link} from '@astryxdesign/core/Link';
import {GROUPS, getPages} from '@/lib/content';

const STATS = [
  {n: '1.49 mph', t: 'Test MAE at 60 minutes for the full model, against 1.87 for a GRU and 4.95 for persistence. Synthetic data.'},
  {n: '80.5%', t: 'Coverage of the central 80% Laplace interval on the held-out split.'},
  {n: '−30%', t: 'Mean travel time against static routing at heavy load. Forecasts did not add to this, and the page says so.'},
];

export default function Home() {
  const pages = getPages();
  return (
    <div className="home">
      <div className="home-hero">
        <Text type="supporting" color="secondary">Documentation</Text>
        <Heading level={1} type="display-1">Forecast traffic, then route with it</Heading>
        <div className="doc-lead">
          <Text type="large" color="secondary">
            Reshaping traffic forecasts road speeds up to an hour ahead with graph attention and Mamba, reports how sure it is, and tests in a closed-loop simulator whether those forecasts reduce travel times. These docs cover how it works, what the experiments showed, the design decisions and a 53-paper literature review.
          </Text>
        </div>
        <div className="home-actions">
          <Button variant="primary" label="Quickstart" href="/docs/quickstart" />
          <Button variant="secondary" label="Read the results" href="/docs/results" />
          <Button variant="ghost" label="Literature map" href="/docs/papers" />
        </div>
      </div>

      <div className="stat-row">
        {STATS.map((s) => (
          <div key={s.n}>
            <Heading level={2} type="display-3">{s.n}</Heading>
            <Text color="secondary">{s.t}</Text>
          </div>
        ))}
      </div>

      <Heading level={2}>What is inside</Heading>
      {GROUPS.map((g) => (
        <section key={g} style={{marginTop: 32}}>
          <Text type="label" color="secondary">{g}</Text>
          <div className="section-grid">
            {pages.filter((p) => p.group === g).map((p) => (
              <div key={p.slug}>
                <Link href={`/docs/${p.slug}`} weight="semibold">{p.title}</Link>
                <div><Text type="supporting" color="secondary">{p.description}</Text></div>
              </div>
            ))}
          </div>
        </section>
      ))}

      <div style={{marginTop: 64}}>
        <Text type="supporting" color="secondary">
          All results come from a synthetic METR-LA-like world, one seed, on CPU. Real METR-LA has not been run yet.
        </Text>
      </div>
    </div>
  );
}
