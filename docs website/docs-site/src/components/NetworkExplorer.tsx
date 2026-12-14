'use client';
import {useState} from 'react';
import {Stack, HStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {Heading} from '@astryxdesign/core/Heading';
import {Selector} from '@astryxdesign/core/Selector';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Button} from '@astryxdesign/core/Button';
import snapshot from '@/lib/demo-snapshot.json';

const nodes = Array.from({length:60},(_,i)=>({x:48+(i%10)*48+Math.sin(Math.floor(i/10)*1.5+i*.2)*12,y:52+Math.floor(i/10)*47+Math.cos(i*.6)*12}));
const color = (v:number) => v<35 ? 'var(--nito-speed-slow)' : v<45 ? 'var(--nito-speed-mid)' : 'var(--nito-speed-fast)';
export function NetworkExplorer({compact=false}: {compact?:boolean}) {
  const [sensor,setSensor]=useState(22);
  const [horizon,setHorizon]=useState('30');
  const h=Number(horizon)/5-1;
  const speed=snapshot.point[h][sensor];
  const chartValues=[...snapshot.history.map(row=>row[sensor]),...snapshot.point.map(row=>row[sensor])];
  const ymin=Math.floor(Math.min(...chartValues,...snapshot.lower.map(row=>row[sensor]))/5)*5-2;
  const ymax=Math.ceil(Math.max(...chartValues,...snapshot.upper.map(row=>row[sensor]))/5)*5+2;
  const y=(v:number)=>110-(v-ymin)/(ymax-ymin)*90;
  const x=(i:number)=>24+i*19;
  const line=(values:number[],start=0)=>values.map((v,i)=>`${x(i+start)},${y(v)}`).join(' ');
  return <Stack className={`network-explorer ${compact?'network-compact':''}`}>
    <HStack className="explorer-heading" hAlign="between" vAlign="center" wrap="wrap" gap={3}>
      <Stack gap={1}><Text type="label">Network explorer</Text><Text type="supporting" color="secondary">60 sensors · synthetic example</Text></Stack>
      <SegmentedControl label="Forecast horizon" value={horizon} onChange={setHorizon} size="sm">
        {['15','30','60'].map(v=><SegmentedControlItem key={v} value={v} label={`${v} min`} />)}
      </SegmentedControl>
    </HStack>
    <Stack className="network-map">
      <svg viewBox="0 0 540 340" aria-label="Interactive schematic of sixty synthetic sensors. Select a sensor to inspect its saved forecast.">
        <defs><pattern id={compact?'map-grid-compact':'map-grid'} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="var(--nito-map-grid)" strokeWidth=".45" /></pattern></defs>
        <rect width="540" height="340" fill="var(--nito-map-background)" />
        <path d="M-20 280Q120 170 180 245T360 200T570 245" fill="none" stroke="var(--nito-map-water)" strokeWidth="40" />
        <path d="M-30 40L180 0L140 130L0 170Z M360 340L540 260L590 350Z" fill="var(--nito-map-land)" />
        <rect width="540" height="340" fill={`url(#${compact?'map-grid-compact':'map-grid'})`} />
        {nodes.map((p,i)=><g key={`edge-${i}`} stroke="var(--nito-map-grid)" strokeWidth="2">
          {i%10<9&&<line x1={p.x} y1={p.y} x2={nodes[i+1].x} y2={nodes[i+1].y}/>}
          {i<50&&<line x1={p.x} y1={p.y} x2={nodes[i+10].x} y2={nodes[i+10].y}/>}
        </g>)}
        {nodes.map((p,i)=><g key={i} role="button" tabIndex={0} aria-label={`Inspect sensor ${String(i).padStart(3,'0')}`} aria-pressed={sensor===i} onClick={()=>setSensor(i)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSensor(i);}}} className="sensor-node">
          <circle cx={p.x} cy={p.y} r="14" fill="transparent" />
          {sensor===i&&<circle cx={p.x} cy={p.y} r="13" fill="none" stroke="var(--color-text-primary)" strokeWidth="1.5"/>}
          <circle cx={p.x} cy={p.y} r={sensor===i?6:4} fill={color(snapshot.point[h][i])} stroke="var(--color-background-surface)" strokeWidth="1.5" />
        </g>)}
        <text x="22" y="324" fill="var(--color-text-secondary)" fontSize="10" fontFamily="monospace">SCHEMATIC / NOT A GEOGRAPHIC MAP</text>
      </svg>
      <HStack className="map-legend" gap={4} wrap="wrap"><Text type="supporting">Speed · mph</Text><Text type="supporting">&lt;35</Text><Text type="supporting">35–45</Text><Text type="supporting">45+</Text></HStack>
    </Stack>
    <Stack className="explorer-detail" gap={3}>
      <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
        <Selector label="Sensor" value={String(sensor)} onChange={v=>setSensor(Number(v))} options={snapshot.sensor_ids.map((id,i)=>({value:String(i),label:id}))} hasSearch size="sm" width="13rem" />
        <Stack hAlign="end" gap={1}><Heading level={3}>{speed.toFixed(1)} mph</Heading><Text type="supporting" color="secondary">at +{horizon} minutes</Text></Stack>
      </HStack>
      <svg viewBox="0 0 490 145" className="forecast-chart" role="img" aria-label={`Saved forecast for sensor ${sensor}. Shaded band is an uncalibrated nominal 80 percent interval.`}>
        {[0,1,2].map(i=><line key={i} x1="24" y1={20+i*45} x2="461" y2={20+i*45} stroke="var(--color-border)" strokeDasharray="3 4"/>)}
        <polygon points={line(snapshot.upper.map(row=>row[sensor]),12)+' '+snapshot.lower.map((row,i)=>`${x(i+12)},${y(row[sensor])}`).reverse().join(' ')} fill="var(--color-accent-muted)" />
        <polyline points={line(snapshot.history.map(row=>row[sensor]))} fill="none" stroke="var(--color-text-secondary)" strokeWidth="2" />
        <polyline points={line([snapshot.history[11][sensor],...snapshot.point.map(row=>row[sensor])],11)} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" />
        <line x1={x(11)} y1="10" x2={x(11)} y2="116" stroke="var(--color-border-emphasized)" strokeDasharray="3 3" />
        <circle cx={x(h+12)} cy={y(speed)} r="4.5" fill="var(--color-accent)" />
        <text x="24" y="137" fill="var(--color-text-secondary)" fontSize="11">−55 min</text><text x={x(11)-8} y="137" fill="var(--color-text-secondary)" fontSize="11">Now</text><text x="423" y="137" fill="var(--color-text-secondary)" fontSize="11">+60 min</text>
      </svg>
      <Text type="supporting" color="secondary">Saved model output for generated inputs. Select a sensor and horizon to explore. The shaded interval is nominal, not calibrated.</Text>
      {!compact&&<Button label="Send a live API request →" variant="secondary" href="/docs/api" />}
    </Stack>
  </Stack>;
}
