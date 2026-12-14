'use client';
import {useState} from 'react';
import {Stack, HStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {TextArea} from '@astryxdesign/core/TextArea';
import {Button} from '@astryxdesign/core/Button';
import {Table} from '@astryxdesign/core/Table';

type Row = {minute: number; speed: string; lower: string; upper: string};
export function Playground() {
  const [endpoint, setEndpoint] = useState(process.env.NEXT_PUBLIC_API_BASE_URL || '');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState('Load the generated example, then send a forecast. The current model is synthetic-trained.');
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [sensor, setSensor] = useState('');
  async function run(forecast: boolean) {
    setBusy(true); setRows([]);
    setStatus('Connecting… Free hosting may take about a minute to wake.');
    try {
      const url = new URL(endpoint.trim());
      if (url.username || url.password || url.search || url.hash || !(['https:', 'http:'].includes(url.protocol))) throw new Error('Enter a plain HTTPS API base URL without credentials or query parameters.');
      if (url.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(url.hostname)) throw new Error('Use HTTPS, except for a local development server.');
      const base = url.href.replace(/\/$/, '');
      const payload = forecast ? JSON.stringify(JSON.parse(body)) : undefined;
      const response = await fetch(base + (forecast ? '/v1/forecast' : '/v1/examples/synthetic-stmamba-v1'), {
        method: forecast ? 'POST' : 'GET', headers: forecast ? {'Content-Type':'application/json'} : undefined,
        body: payload, signal: AbortSignal.timeout(120000), credentials: 'omit',
      });
      const raw = await response.text();
      let data;
      try { data = JSON.parse(raw); } catch { throw new Error(`Host returned HTTP ${response.status} without JSON. It may still be starting; retry shortly.`); }
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${data.error?.message || 'Request failed'}`);
      if (forecast) {
        if (!Array.isArray(data.point) || !Array.isArray(data.sensor_ids)) throw new Error('Response does not match the forecasting contract.');
        setRows(data.point.map((p: number[], i: number) => ({minute: (i+1)*5, speed: p[0].toFixed(2), lower: data.lower?.[i]?.[0]?.toFixed(2) ?? 'Unavailable', upper: data.upper?.[i]?.[0]?.toFixed(2) ?? 'Unavailable'})));
        setSensor(data.sensor_ids[0]);
        setStatus(`Data: ${data.data_kind}. Interval: ${data.interval_method}. ${data.warnings.join(' ')}`);
      } else {
        setBody(JSON.stringify(data, null, 2));
        setStatus('Generated example loaded. Edit the history if needed, then request a forecast. These inputs are synthetic.');
      }
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Request failed.'); }
    finally { setBusy(false); }
  }
  return <Stack gap={4} className="playground">
    <TextInput label="API base URL" value={endpoint} onChange={setEndpoint} placeholder="https://your-service.onrender.com" type="url" />
    <HStack gap={3} wrap="wrap">
      <Button label="Load generated example" onClick={() => run(false)} isDisabled={busy || !endpoint.trim()} />
      <Button label="Forecast" variant="primary" onClick={() => run(true)} isDisabled={busy || !body || !endpoint.trim()} />
    </HStack>
    <TextArea label="Request JSON" value={body} onChange={setBody} rows={10} hasSpellCheck={false} htmlMaxLength={262144} />
    <Stack as="section" aria-live="polite"><Text>{status}</Text></Stack>
    {rows.length > 0 && <Stack gap={3}>
      <Text>Forecast for sensor {sensor}, in mph. The API response includes every registered sensor.</Text>
      <Table<Row> data={rows} idKey="minute" columns={[
        {key:'minute',header:'Minutes ahead'}, {key:'speed',header:'Point forecast'},
        {key:'lower',header:'Nominal lower'}, {key:'upper',header:'Nominal upper'},
      ]} />
    </Stack>}
  </Stack>;
}
