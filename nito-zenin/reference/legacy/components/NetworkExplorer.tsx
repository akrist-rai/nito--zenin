'use client';
import {useState} from 'react';
import {Stack,HStack} from '@astryxdesign/core/Stack';
import snapshot from '@/lib/demo-snapshot.json';
import {Selector} from '@astryxdesign/core/Selector';

const shade=(v:number)=>'color-mix(in srgb, var(--nito-brand) '+Math.min(100,Math.max(14,(v-26)*3.86))+'%,var(--color-background-card))';
const x=(i:number)=>38+i*26;
const y=(v:number)=>188-(v-25)*5.4;
export function NetworkExplorer(){
  const [sensor,setSensor]=useState(22),[h,setH]=useState(5);
  const read=(matrix:number[][])=>matrix.map(row=>row[sensor]);
  const history=read(snapshot.history),point=read(snapshot.point),low=read(snapshot.lower),high=read(snapshot.upper);
  const line=(data:number[],start=0)=>data.map((v,i)=>x(i+start)+','+y(v)).join(' ');
  const mph=(v:number)=>v.toFixed(2)+' mph';
  const minutes=(h+1)*5;
  function pick(s:number,i:number){setSensor(s);setH(i)}
  return <Stack className="forecast">
    <HStack wrap="wrap" hAlign="between" gap={3} vAlign="center" className="forecast-select">
      <Selector label="Forecast sensor" isLabelHidden hasSearch width="min(12rem, 56%)" searchPlaceholder="Search sensor ID"
        value={String(sensor)} onChange={v=>setSensor(Number(v))} options={snapshot.sensor_ids.map((label,i)=>({label,value:String(i)}))}/>
      <Selector label="Forecast horizon" isLabelHidden width="min(9rem, 40%)" value={String(h)} onChange={v=>setH(Number(v))}
        options={point.map((_,i)=>({value:String(i),label:'+'+(i+1)*5+' min'}))}/>
    </HStack>
    <section className="forecast-stats">
      <Stack gap={1}><small>Last reading</small><strong>{mph(history[11])}</strong></Stack>
      <Stack gap={1}><small>Forecast at +{minutes} min</small><strong>{mph(point[h])}</strong></Stack>
      <Stack gap={1}><small>Nominal 80% interval</small><strong>{low[h].toFixed(2)} – {mph(high[h])}</strong></Stack>
    </section>
    <svg viewBox="0 0 665 222" className="history" role="group" aria-label="Traffic speed in mph by time, with selectable forecast steps">
      {[25,35,45,55].map(v=><g key={v}><text x="24" y={y(v)+4} textAnchor="end">{v}</text><path d={'M38 '+y(v)+'h598'} stroke="var(--color-border)" strokeDasharray="4 4"/></g>)}
      <polygon points={line(high,12)+' '+low.map((v,i)=>x(i+12)+','+y(v)).reverse().join(' ')} fill="var(--color-accent)" opacity=".16"/>
      <polyline points={line(history)} fill="none" stroke="var(--color-text-secondary)" strokeWidth="2.5"/>
      <polyline points={line([history[11],...point],11)} fill="none" stroke="var(--color-accent)" strokeWidth="2.7"/>
      <path d={'M'+x(11)+' 13V188'} stroke="var(--color-border-emphasized)" strokeDasharray="5 4"/>
      <path d={'M'+x(12+h)+' 14V188'} stroke="var(--color-accent)" strokeDasharray="4 4" opacity=".6"/>
      {point.map((p,i)=><g key={i} role="button" aria-label={'Select +'+(i+1)*5+' minutes, '+mph(p)} tabIndex={0} onClick={()=>setH(i)} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();setH(i)}}}>
        <rect x={x(12+i)-13} width="26" height="195" fill="transparent" />
        <circle cx={x(i+12)} cy={y(p)} r={i===h?6:3.2} fill="var(--color-accent)" stroke="var(--color-background-card)" strokeWidth="1.4"/>
      </g>)}
      {[[0,'−55 min'],[5,'−30'],[11,'Last input'],[14,'+15'],[17,'+30'],[20,'+45'],[23,'+60']].map(([i,label])=><text key={i} x={x(+i)} y="213" textAnchor="middle">{label}</text>)}
    </svg>
    <HStack gap={5} wrap="wrap" className="chart-key"><small>Input speed</small><small>Forecast</small><small>80% interval</small></HStack>
    <Stack gap={2} className="heat-intro"><h2>All 60 sensors</h2><p>Choose a cell to change the chart. Each row shows five more minutes into the future. A darker shade indicates faster traffic.</p></Stack>
    <section className="heat-scroll"><section className="matrix">
      <small>Min</small>{snapshot.sensor_ids.map((_,s)=><small key={s} className={s===sensor?'picked':''}>{s===sensor||((s%5===0||s===59)&&Math.abs(s-sensor)>2)?String(s).padStart(3,'0'):''}</small>)}
      {snapshot.point.map((row,i)=>[<small key={'t'+i} className={i===h?'picked':''}>+{5*(i+1)}</small>,...row.map((v,s)=><button key={s+'-'+i} title={snapshot.sensor_ids[s]+' · +'+(i+1)*5+' min · '+mph(v)} aria-label={'Sensor '+s+', '+(i+1)*5+' minutes, '+mph(v)} aria-pressed={s===sensor&&i===h}
        tabIndex={s===sensor&&i===h?0:-1} onClick={()=>pick(s,i)} style={{background:shade(v)}} onKeyDown={e=>{
          if(!e.key.startsWith('Arrow'))return;
          e.preventDefault();
          const a=Math.min(59,Math.max(0,s+(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0)));
          const b=Math.min(11,Math.max(0,i+(e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0)));
          pick(a,b); e.currentTarget.parentElement?.querySelectorAll('button')[b*60+a]?.focus();
        }}/>)])}
    </section></section>
    <HStack vAlign="center" gap={2} className="scale"><small>29 mph</small><i/><small>51 mph</small></HStack>
  </Stack>
}
