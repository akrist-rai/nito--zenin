'use client';

import {useState} from 'react';
import {CodeBlock} from '@astryxdesign/core/CodeBlock';
import {TabList, Tab} from '@astryxdesign/core/TabList';
import {Stack} from '@astryxdesign/core/Stack';

const base = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/,'') || 'https://nito-zenin-api.onrender.com';
export const examples = [
  {language:'bash', label:'cURL', title:'Terminal', code: [
    'BASE='+JSON.stringify(base),
    'curl -fsS --max-time 120 "$BASE/v1/examples/synthetic-stmamba-v1" \\',
    '  -o request.json &&',
    'curl -fsS --max-time 120 "$BASE/v1/forecast" \\',
    '  -H "Content-Type: application/json" \\',
    '  --data-binary @request.json -o forecast.json',
  ].join('\n')},
  {language:'python', label:'Python', title:'forecast.py', code:`from pathlib import Path
from urllib.request import Request, urlopen

base = ${JSON.stringify(base)}
with urlopen(base + "/v1/examples/synthetic-stmamba-v1", timeout=120) as res:
    body = res.read()
request = Request(base + "/v1/forecast", data=body,
                  headers={"Content-Type": "application/json"})
with urlopen(request, timeout=120) as res:
    Path("forecast.json").write_bytes(res.read())`},
  {language:'javascript', label:'Node.js', title:'forecast.mjs', code:`import { writeFile } from "node:fs/promises";

const base = ${JSON.stringify(base)};
const example = await fetch(base + "/v1/examples/synthetic-stmamba-v1");
if (!example.ok) throw new Error("Example HTTP " + example.status);
const result = await fetch(base + "/v1/forecast", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: await example.text()
});
if (!result.ok) throw new Error("Forecast HTTP " + result.status);
await writeFile("forecast.json", await result.text());`},
];

export function ApiExamples(){
  const [selected,setSelected]=useState('bash');
  const choice=examples.find(e=>e.language===selected)!;
  return <Stack gap={3} className="api-examples">
    <TabList role="tablist" value={selected} onChange={setSelected} size="sm" overflow="scroll">
      {examples.map(e=><Tab key={e.language} value={e.language} label={e.label} panelId={'example-'+e.language}/>)}
    </TabList>
    {examples.map(e=><section key={e.language} role="tabpanel" aria-label={e.label} id={'example-'+e.language} hidden={selected!==e.language}>
      {selected===e.language&&<CodeBlock code={choice.code} title={choice.title} language={choice.language} width="100%" hasLanguageLabel={false}/>}
    </section>)}
  </Stack>
}
