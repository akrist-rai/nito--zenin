'use client';
import Link from 'next/link';
import {useEffect,useMemo,useState} from 'react';
import {Stack,HStack} from '@astryxdesign/core/Stack';
import {Icon} from './Icon';
import {Button} from '@astryxdesign/core/Button';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Selector} from '@astryxdesign/core/Selector';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Slider} from '@astryxdesign/core/Slider';
import {Heading} from '@astryxdesign/core/Heading';
import {CopyButton} from './CopyButton';
import {TrafficMap} from './TrafficMap';
import {networkFor, sensorLabel,type City,type Network} from '@/lib/roads';
import {clock,last,simulate,defaults,scenarios,exportData,levels,level,color,activeIncident,readRun,runPath,type Frame} from '@/lib/simulation';

const scenarioOptions=scenarios.map((s,i)=>({value:String(i),label:s.name}));
function line(values:number[]){
  return values.map((a,i)=>(i===0?'M':'L')+(i/last*300).toFixed(2)+' '+(95-90*a/70).toFixed(2)).join(' ');
}
function SpeedChart({series,baseline,t,scenario,seek,unit}:{unit:string;series:Frame[];baseline:Frame[];t:number;scenario:number;seek:(v:number)=>void}){
  const [hover,setHover]=useState<number|null>(null);
  const active=hover??t;
  const points=line(series.map(f=>f.avg));
  const x=active/last*300,y=95-90*series[active].avg/70;
  const different=series.some((f,i)=>f.avg!==baseline[i].avg);
  return <Stack className="speed-chart" gap={1}>
    <HStack hAlign="between" vAlign="center"><strong>Average speed</strong>{hover!==null?<small>{clock(scenario,active)} · {series[active].avg.toFixed(1)} {unit}</small>:different?<small className="compare">Default</small>:<small>{unit}</small>}</HStack>
    <section className="graph">
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label={'Average speed across the six hours. Minimum '+Math.min(...series.map(f=>f.avg)).toFixed(1)+' '+unit+'.'}
        onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();setHover(Math.min(last,Math.max(0,Math.round(last*(e.clientX-r.left)/r.width))))}}
        onClick={e=>{const r=e.currentTarget.getBoundingClientRect();seek(Math.round(last*(e.clientX-r.left)/r.width))}} onPointerLeave={()=>setHover(null)}>
        <defs><linearGradient id="blueFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--color-accent)" stopOpacity=".24"/><stop offset="100%" stopColor="var(--color-accent)" stopOpacity=".012"/></linearGradient></defs>
        {[0,20,40,60].map(v=><line key={v} x1="0" x2="300" y1={95-90*v/70} y2={95-90*v/70} stroke="var(--color-border)" strokeDasharray={v?'4 4':''}/>)}
        <path d={points+' L300 95H0Z'} fill="url(#blueFill)"/>
        {different&&<path d={line(baseline.map(f=>f.avg))} fill="none" stroke="var(--color-text-secondary)" strokeWidth="1.6" strokeDasharray="4 4"/>}
        <path d={points} fill="none" stroke="var(--color-accent)" strokeWidth="2.6" strokeLinejoin="round"/>
        <path d={'M'+x+' '+y+'V95'} stroke="var(--color-accent)" strokeWidth="1.35" strokeDasharray="3 3"/>
        <circle cx={x} cy={y} r="5" fill="var(--color-accent)" stroke="var(--color-background-card)" strokeWidth="2"/>
      </svg>
      {[0,20,40,60].map(n=><small key={n} className="y-tick" style={{top:(95-90*n/70)+'%'}}>{n}</small>)}
    </section>
    <HStack className="x-ticks" hAlign="between">{[0,24,48,72].map(i=><small key={i}>{clock(scenario,i,true)}</small>)}</HStack>
  </Stack>
}

function Corridors({frame,baseline,jump,network}:{network:Network;frame:Frame;baseline:Frame;jump:(index:number)=>void}){
  const [filter,setFilter]=useState(''),[sort,setSort]=useState('congestion');
  const {sections,routes,unit,city}=network;
  const records=routes.map(({id,name},route)=>{
    const ids=sections.flatMap((s,i)=>s.route===route?[i]:[]);
    const avg=ids.reduce((a,i)=>a+frame.speeds[i],0)/ids.length;
    const delta=avg-ids.reduce((a,i)=>a+baseline.speeds[i],0)/ids.length;
    const slowest=ids.reduce((a,i)=>frame.speeds[i]<frame.speeds[a]?i:a);
    return {id,name,ids,avg,delta,slowest};
  }).filter(r=>(r.id+' '+r.name).toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a,b)=>sort==='congestion'?a.avg-b.avg:sort==='speed'?b.avg-a.avg:a.name.localeCompare(b.name));
  return <section className="sheet corridors">
    <header className="table-head">
      <Stack gap={1}><h2>Route breakdown</h2><p>Select a route to locate its slowest section. Changes compare with 100% demand and no incident.</p></Stack>
      <HStack gap={3} className="filter-fields">
        <TextInput label="Search routes" isLabelHidden hasClear startIcon="search" placeholder="Search routes" value={filter} onChange={setFilter} width="100%"/>
        <Selector label="Sort routes" isLabelHidden width="100%" value={sort} onChange={v=>setSort(v||'congestion')}
          options={[{value:'congestion',label:'Slowest first'},{value:'speed',label:'Fastest first'},{value:'name',label:'By name'}]}/>
      </HStack>
    </header>
    <section className="records"><table>
      <thead><tr><th>Route</th><th>Section speeds</th><th>Avg. speed</th><th>vs. default</th><th>Slowest section</th><th>Condition</th></tr></thead>
      <tbody>{records.map(r=><tr key={r.id} onClick={()=>jump(r.slowest)}>
        <td><button className="text-link" onClick={e=>{e.stopPropagation();jump(r.slowest)}}>{r.id}</button><small>{r.name}</small></td>
        <td><HStack gap={1} className="segment-bars">{r.ids.map(i=><i key={i} title={sensorLabel(i)+' · '+frame.speeds[i].toFixed(1)+' '+unit} style={{background:color(frame.speeds[i],city)}}/>)}</HStack></td>
        <td>{r.avg.toFixed(1)} {unit}</td><td>{r.delta>0?'+':''}{r.delta.toFixed(1)} {unit}</td>
        <td>{sensorLabel(r.slowest)} · {frame.speeds[r.slowest].toFixed(1)} {unit}</td><td><i style={{background:color(r.avg,city)}}/>{levels[level(r.avg,city)]}</td>
      </tr>)}</tbody>
    </table></section>
    {!records.length&&<p className="empty">No matching route. <button className="text-link" onClick={()=>setFilter('')}>Clear search</button></p>}
  </section>
}

export function TrafficLab({compact=false,visible=true,onRunChange}:{compact?:boolean;visible?:boolean;onRunChange?:(path:string)=>void}){
  const [settings,configure]=useState(defaults);
  const {scenario,demand,incident,city}=settings;
  const network=networkFor(city);
  const {sections,unit}=network;
  const incidentOptions=useMemo(()=>{
    const sensors=sections.map((s,i)=>({value:String(i),label:s.id+' · '+sensorLabel(i)+' lane closure',description:s.name}));
    return [{value:'-1',label:'No incident'},...sensors];
  },[sections]);
  const [t,setT]=useState(24), [rate,setRate]=useState(1),[playing,setPlaying]=useState(false);
  const [selected,select]=useState(-1),[focus,setFocus]=useState<number|null>(null),[expanded,setExpanded]=useState(false);
  const [revision,resetView]=useState(0);
  useEffect(()=>{
    if(compact||!window.location.search)return;
    const run=readRun(window.location.search);
    configure(run.settings);setT(run.t);select(run.selected);
    if(run.selected>=0)setFocus(run.selected);
  },[compact]);
  const series=useMemo(()=>simulate(settings),[settings]);
  const baseline=useMemo(()=>simulate({...defaults,scenario,city}),[scenario,city]);
  const frame=series[t];
  useEffect(()=>{
    if(!playing)return;
    const timer=setInterval(()=>setT(v=>Math.min(v+1,last)),850/rate);
    return ()=>clearInterval(timer);
  },[playing,rate]);
  useEffect(()=>{if(t===last||!visible)setPlaying(false)},[t,visible]);
  useEffect(()=>{if(!expanded)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=old}},[expanded]);
  function togglePlay(){if(t===last)setT(0);setPlaying(v=>!v)}
  function seek(v:number){setT(Math.max(0,Math.min(last,v)));setPlaying(false)}
  function changeCity(next:City){
    if(next===city)return;
    configure({...settings,city:next,incident:-1});
    setPlaying(false);select(-1);setFocus(null);
  }
  function reset(){configure({...defaults,city});setRate(1);seek(24);select(-1);setFocus(null);resetView(v=>v+1)}
  function exportCsv(){
    const url=URL.createObjectURL(new Blob([exportData(settings,series)],{type:'text/csv;charset=utf-8;'}));
    const a=document.createElement('a');a.href=url;a.download='nito-zenin-'+city+'-'+scenarios[scenario].name.toLowerCase().replaceAll(' ','-')+'.csv';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function setIncident(index:number){
    configure({...settings,incident:index});
    if(index>=0){seek(activeIncident(t)?t:18);select(index)}
  }
  function jump(i:number){
    select(i);setFocus(i);document.getElementById('map-board')?.scrollIntoView({block:'center'});
  }
  const scenarioPick=<Selector label="Scenario" isLabelHidden={compact} width="100%" size={compact?'sm':'md'}
    startIcon={<Icon name={scenarios[scenario].icon} size={17}/>} options={scenarioOptions} value={String(scenario)}
    onChange={value=>{const v=Number(value);configure({...settings,scenario:v});seek(scenarios[v].peak-1)}}/>;
  const path=runPath(settings,t,selected);
  useEffect(()=>onRunChange?.(path),[path,onRunChange]);
  const board=<section className={'sheet map-board'+(expanded?' expanded':'')} id="map-board">
        <TrafficMap key={city+revision} {...{network,changeCity,frame,playing,selected,select,setIncident,expanded,focus}} incident={incident} expand={()=>setExpanded(!expanded)} onFocusDone={()=>setFocus(null)}/>
        <section className="playbar">
          <HStack gap={1} vAlign="center" className="transport">
            <IconButton variant="ghost" size="sm" label="Previous five minutes" isDisabled={t===0} onClick={()=>seek(t-1)} icon={<Icon name="previous" size={16}/>}/>
            <IconButton variant="primary" label={playing?'Pause simulation':'Play simulation'} onClick={togglePlay} icon={<Icon name={playing?'pause':'play'} size={18}/>}/>
            <IconButton variant="ghost" size="sm" label="Next five minutes" isDisabled={t===last} onClick={()=>seek(t+1)} icon={<Icon name="next" size={16}/>}/>
          </HStack>
          <time>{clock(scenario,t)}</time>
          <Stack className="timeline">
            <Slider label="Simulation time" isLabelHidden min={0} max={last} value={t} formatValue={v=>clock(scenario,v)} width="100%" onChange={seek} />
            <HStack hAlign="between">{Array.from({length:7},(_,i)=><button key={i} onClick={()=>seek(i*12)}>{clock(scenario,i*12,true)}</button>)}</HStack>
          </Stack>
          <Stack className="rate"><Selector label="Playback speed" isLabelHidden width="100%" size="sm" value={String(rate)}
            options={[.5,1,2,4].map(n=>({label:n+'×',value:String(n)}))} onChange={v=>setRate(Number(v))}/></Stack>
        </section>
      </section>;
  if(compact)return <Stack className="lab compact-lab">
    {board}
    <section className="sample-options">
      <HStack className="sample-measures" vAlign="center" gap={5} wrap="wrap">
        <HStack gap={2} vAlign="center"><Icon name="speed" size={17}/>Avg. speed <strong>{frame.avg.toFixed(1)} {unit}</strong></HStack>
        <HStack gap={2} vAlign="center"><Icon name="activity" size={17}/>Congested <strong>{frame.congested} / 60</strong></HStack>
      </HStack>
      <Stack className="sample-scenario">{scenarioPick}</Stack>
      <IconButton variant="ghost" size="sm" label="Reset simulation" tooltip="Reset simulation" icon={<Icon name="reset" size={17}/>} onClick={reset}/>
    </section>
  </Stack>;
  return <Stack className="lab">
    <header className="lab-header">
      <Stack gap={2}>
        <HStack vAlign="center" gap={3} wrap="wrap"><Heading level={1} className="doc-title">Traffic simulator</Heading><small className="synthetic"><i/>Simulated</small></HStack>
        <p>Adjust demand or close a lane to see how traffic changes over six hours.</p>
      </Stack>
      <HStack gap={2} wrap="wrap" vAlign="center" className="actions">
        <Button href="/docs/simulator" size="sm" label="How it works" variant="ghost" icon={<Icon name="book" size={16}/>}/>
        <CopyButton label="Copy link" getValue={()=>window.location.origin+(process.env.NEXT_PUBLIC_BASE_PATH||'')+path}/>
        <Button label="Export CSV" size="sm" variant="primary" onClick={exportCsv} icon={<Icon name="download" size={16}/>}/>
      </HStack>
    </header>
    <section className="dashboard">
      {board}
      <aside className="side">
        <Stack as="section" className="sheet control">
          <HStack hAlign="between" vAlign="center"><h2><Icon name="settings" size={20}/>Simulation controls</h2><button className="reset" title="Reset simulation and map" onClick={reset}><Icon name="reset" size={15}/>Reset</button></HStack>
          {scenarioPick}
          <Slider label="Traffic demand" min={50} max={150} step={5} value={demand} valueDisplay="text" width="100%"
            formatValue={v=>v+'%'} onChange={(v:number)=>configure({...settings,demand:v})} marks={[{value:50,label:'50%'},{value:100,label:'100%'},{value:150,label:'150%'}]}/>
          <Selector label="Road incident" width="100%" hasSearch options={incidentOptions} startIcon={<Icon name="alert" size={16}/>}
            searchPlaceholder="Search route or section" value={String(incident)} onChange={value=>{
              const v=Number(value);setIncident(v);
              if(v>=0){setFocus(v);if(window.matchMedia('(max-width:64rem)').matches)jump(v)}
              else select(-1);
            }}/>
          {incident>=0&&<small className="incident-note">{activeIncident(t)?'Active':t<16?'Scheduled':'Cleared'} · {clock(scenario,16)} to {clock(scenario,28)} · 65% less capacity</small>}
        </Stack>
        <Stack as="section" className="sheet summary">
          <HStack vAlign="center" hAlign="between"><h2><Icon name="activity" size={21}/>Network overview</h2><Link className="bare info" href="/docs/simulator" aria-label="How metrics are calculated"><Icon name="info" size={17}/></Link></HStack>
          <section className="metrics">
            <Stack gap={1}><small>Avg. speed</small><strong>{frame.avg.toFixed(1)} <em>{unit}</em></strong></Stack>
            <Stack gap={1}><small title={'Sections moving below '+(network.usa?35:30)+' '+unit}>Congested sections</small><strong>{frame.congested} <em>/ 60</em></strong></Stack>
          </section>
          <SpeedChart {...{series,baseline,t,scenario,seek,unit}}/>
        </Stack>
      </aside>
    </section>
    <Corridors network={network} key={city} frame={frame} baseline={baseline[t]} jump={jump}/>
    <p className="footnote">Simulated speeds and sensor locations · <Link href="/docs/cities">City maps</Link> · <Link href="/docs/export">CSV field reference</Link></p>
  </Stack>
}
