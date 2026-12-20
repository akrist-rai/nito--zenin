'use client';
import {useState} from 'react';
import {Stack, HStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {TextArea} from '@astryxdesign/core/TextArea';
import {Button} from '@astryxdesign/core/Button';
import {Table} from '@astryxdesign/core/Table';

import snapshot from '@/lib/demo-snapshot.json';
const localRequest={model_id:snapshot.model_id,network_id:snapshot.network_id,sensor_ids:snapshot.sensor_ids,
  observed_at:snapshot.observed_at,speeds:snapshot.history,units:'mph',interval_level:0.8};
type Row = {minute: number; speed: string; lower: string; upper: string};
export function Playground() {
  const [endpoint, setEndpoint] = useState(process.env.NEXT_PUBLIC_API_BASE_URL || 'https://nito-zenin-api.onrender.com');
  const [body, setBody] = useState(JSON.stringify(localRequest,null,2));
  const [status, setStatus] = useState('Preview the sample response or send the request to the selected API.');
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [sensor, setSensor] = useState('');
  function saved(){
    setBody(JSON.stringify(localRequest,null,2));
    setSensor(snapshot.sensor_ids[0]);
    setRows(snapshot.point.map((p,i)=>({minute:(i+1)*5,speed:p[0].toFixed(2),lower:snapshot.lower[i][0].toFixed(2),upper:snapshot.upper[i][0].toFixed(2)})));
    setStatus('Showing the saved response. The editor now contains the matching sample request.');
  }
  async function run(forecast: boolean) {
    setBusy(true); setRows([]);
    setStatus('Request in progress…');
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
      try { data = JSON.parse(raw); } catch { throw new Error(`Host returned HTTP ${response.status} without JSON. Check the base URL and retry.`); }
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${data.error?.message || 'Request failed'}`);
      if (forecast) {
        if (!Array.isArray(data.point) || !Array.isArray(data.sensor_ids)) throw new Error('Response does not match the forecasting contract.');
        setRows(data.point.map((p: number[], i: number) => ({minute: (i+1)*5, speed: p[0].toFixed(2), lower: data.lower?.[i]?.[0]?.toFixed(2) ?? 'Unavailable', upper: data.upper?.[i]?.[0]?.toFixed(2) ?? 'Unavailable'})));
        setSensor(data.sensor_ids[0]);
        setStatus(`Data: ${data.data_kind}. Interval: ${data.interval_method}. ${(data.warnings||[]).join(' ')}`);
      } else {
        setBody(JSON.stringify(data, null, 2));
        setStatus('Sample request loaded. Edit the speed readings or send the request as supplied.');
      }
    } catch (error) { setStatus(error instanceof SyntaxError?'Check your JSON syntax and try again.':(error instanceof Error ? error.message : 'Request failed.')+' Check the API URL and browser access, or preview the saved response.'); }
    finally { setBusy(false); }
  }
  return <Stack gap={4} className="playground">
    <TextInput label="API base URL" value={endpoint} onChange={value=>{setRows([]);setEndpoint(value)}} placeholder="https://api.example.com" type="url" />
    <HStack gap={3} wrap="wrap">
      <Button label="Preview saved response" onClick={saved} isDisabled={busy} />
      <Button label="Fetch API example" onClick={() => run(false)} isDisabled={busy || !endpoint.trim()} />
      <Button label="Send to API" variant="primary" onClick={() => run(true)} isDisabled={busy || !body || !endpoint.trim()} />
    </HStack>
    <TextArea label="Request JSON" value={body} onChange={value=>{setRows([]);setBody(value);setStatus("Request edited. Send to the API to evaluate these inputs.")}} rows={10} hasSpellCheck={false} htmlMaxLength={262144} />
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
