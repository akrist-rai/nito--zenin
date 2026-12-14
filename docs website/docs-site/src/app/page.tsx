import {Stack,HStack} from '@astryxdesign/core/Stack';
import {Button} from '@astryxdesign/core/Button';
import {Heading} from '@astryxdesign/core/Heading';
import {Text} from '@astryxdesign/core/Text';
import {Link} from '@astryxdesign/core/Link';
import {CodeBlock} from '@astryxdesign/core/CodeBlock';
import {NetworkExplorer} from '@/components/NetworkExplorer';

const paths=[
  {n:'01',title:'Make your first forecast',text:'Send one hour of observations. Get twelve forecasts, with the model, network and units attached.',href:'/docs/quickstart',link:'Start building'},
  {n:'02',title:'Understand the system',text:'Follow the path from sensor data and Kaggle experiments to a small, versioned inference service.',href:'/docs/system-design',link:'Read the architecture'},
  {n:'03',title:'Examine the evidence',text:'Explore 82 paper records, a shared evaluation protocol, and the limits of our current results.',href:'/docs/synthesis',link:'Explore the research'},
];
const base=process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8000';
export default function Home(){return <Stack className="home">
  <Stack className="home-hero-grid">
    <Stack className="home-hero-copy">
      <Text type="label" color="secondary">NITO ZENIN / DOCUMENTATION</Text>
      <Heading level={1} className="hero-title" style={{fontSize:'var(--nito-hero-size)',lineHeight:1.04}}>The next hour,<br/>in view.</Heading>
      <Text as="p" type="large" color="secondary">Traffic forecasts you can inspect, integrate, and reproduce. Explore the network, make your first API call, and follow the research behind the model.</Text>
      <HStack gap={3} wrap="wrap" className="home-actions">
        <Button variant="primary" label="Start building ↗" href="/docs/quickstart" />
        <Button variant="ghost" label="Explore the model →" href="/docs/explorer" />
      </HStack>
      <Stack className="release-note" gap={2}>
        <Text type="label">Research release · v1.0</Text>
        <Text type="supporting" color="secondary">The current model is trained on synthetic data. Real-traffic evaluation is the next research milestone.</Text>
      </Stack>
    </Stack>
    <NetworkExplorer compact />
  </Stack>
  <HStack className="facts-strip" wrap="wrap" hAlign="between" gap={5}>
    <Text><strong>60</strong> registered sensors</Text><Text><strong>5–60 min</strong> forecast horizons</Text><Text><strong>REST</strong> API + OpenAPI</Text><Text><strong>82</strong> paper records</Text>
  </HStack>
  <Stack className="home-section" gap={6}>
    <HStack hAlign="between" vAlign="end" gap={4} wrap="wrap"><Heading level={2}>A clear place to begin.</Heading><Text color="secondary">Build, understand, investigate.</Text></HStack>
    <Stack className="path-grid">{paths.map(p=><Stack className="path-item" key={p.n} gap={4}>
      <Text type="code" color="secondary">{p.n}</Text><Heading level={3}>{p.title}</Heading><Text as="p" color="secondary">{p.text}</Text><Link href={p.href}>{p.link} ↗</Link>
    </Stack>)}</Stack>
  </Stack>
  <Stack className="home-section api-intro-grid">
    <Stack gap={5}><Text type="label" color="secondary">BUILT FOR DEVELOPERS</Text><Heading level={2}>One request.<br/>A defined contract.</Heading><Text as="p" color="secondary">Forecasts should fit into ordinary software. The API accepts a fixed sensor history and returns point predictions, nominal intervals, and enough metadata to know exactly what ran.</Text><Link href="/docs/api">Read the API reference ↗</Link></Stack>
    <CodeBlock language="python" title="Your first forecast" code={`import requests\n\nbase = "${base}"\nexample = requests.get(\n    f"{base}/v1/examples/synthetic-stmamba-v1",\n    timeout=120,\n).json()\n\nresponse = requests.post(\n    f"{base}/v1/forecast", json=example, timeout=120\n)\nresponse.raise_for_status()\nforecast = response.json()\nprint(forecast["point"][0][0])`} width="100%" />
  </Stack>
  <Stack className="research-feature" gap={5}>
    <Text type="label" color="secondary">RESEARCH NOTE / MODEL SELECTION</Text>
    <Heading level={2}>Complexity has to earn its place.</Heading>
    <Text as="p" type="large" color="secondary">We treat graph–Mamba as a candidate, not a conclusion. Our next study compares it with persistence, linear models, an identity-aware MLP and GRU under the same data protocol. Accuracy matters alongside uncertainty, missing data and the cost of serving a forecast.</Text>
    <HStack gap={5} wrap="wrap"><Link href="/docs/experiment-plan">Read the experiment protocol ↗</Link><Link href="/docs/papers">Browse the literature ↗</Link></HStack>
  </Stack>
  <Stack className="project-boundary" gap={3}><Heading level={3}>A research service with a precise scope.</Heading><Text as="p" color="secondary">Nito Zenin forecasts speed for a registered sensor network. It does not supply live traffic, navigation, or signal timings. The network explorer shows saved synthetic outputs; the API playground sends real requests to the deployed model.</Text></Stack>
</Stack>}
