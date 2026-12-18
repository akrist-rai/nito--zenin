import {networkFor, isCity, defaultCity, type City} from './roads.ts';
export const scenarios = [
  {name:'Morning rush',start:6,peak:25,load:1,spread:13,icon:'sunrise'},
  {name:'Midday traffic',start:10,peak:34,load:.81,spread:18,icon:'sun'},
  {name:'Evening rush',start:15,peak:31,load:1.06,spread:16,icon:'sunset'},
  {name:'Weekend',start:9,peak:42,load:.69,spread:20,icon:'calendar'}
] as const;
export type Settings = {city:City;scenario:number; demand:number; incident:number};
export const defaults:Settings = {city:defaultCity,scenario:0,demand:100,incident:-1};
export const last=72;
export const levels=['Free flow','Moderate','Heavy','Severe'];
export const speedRanges=(city:City)=>city==='los-angeles'
 ? ['50+ mph','35 to <50 mph','20 to <35 mph','Under 20 mph']
 : ['45+ km/h','30 to <45 km/h','15 to <30 km/h','Under 15 km/h'];
export const level=(v:number,city:City)=>city==='los-angeles'?(v>=50?0:v>=35?1:v>=20?2:3):(v>=45?0:v>=30?1:v>=15?2:3);
export const colors=['var(--nito-speed-fast)','var(--nito-speed-mid)','var(--nito-speed-slow)','var(--nito-speed-severe)'];
export const color=(v:number,city:City)=>colors[level(v,city)];
export function clock(scenario:number, t:number,short=false) {
  const mins=scenarios[scenario].start*60+5*t;
  return (Math.floor(mins/60)%12||12)+(short&&mins%60===0?'':':'+String(mins%60).padStart(2,'0'))+(mins>=720?' PM':' AM');
}
const mean=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length;
export const activeIncident=(t:number)=>t>=16&&t<28;
// Five-minute deterministic queue model. A queue stores vehicles in units
// of one normal step of capacity, with a fraction leaving via local exits.
// One-step neighbor feedback propagates delay to adjoining sections.
export function simulate({city,scenario,demand,incident}:Settings){
  const {sections,usa}=networkFor(city);
  const profile=scenarios[scenario];
  let queues=sections.map(()=>0);
  return Array.from({length:last+1},(_,t)=>{
    const input=sections.map(({load,route,k},i)=>{
      const localPeak=profile.peak+3.6*Math.sin(route*1.7+k*.52);
      const pulse=Math.exp(-.5*((t-localPeak)/profile.spread)**2);
      const variation=.034*Math.cos(t*.58+route)+.018*Math.sin(t*.31+i);
      return demand/100*profile.load*load*(.45+.55*pulse+variation);
    });
    const capacity=sections.map((_,i)=>incident===i && activeIncident(t) ? 0.35 : 1);
    const backlog=input.map((arrivals,i)=>Math.max(0,queues[i]*.81+arrivals-capacity[i]));
    const speeds=sections.map(({route,k},i)=>{
      const nearby=[i-1,i+1].reduce((sum,j)=>sum+(sections[j]?.route===route?queues[j]:0),0);
      const ratio=input[i]/capacity[i];
      const free=usa?64+2*Math.sin(route*2.48+k):54+5.5*Math.sin(route*2.48+k);
      return Math.max(3,free/(1+.2*ratio**4+.60*backlog[i]+.15*nearby));
    });
    queues=backlog;
    return {t,speeds,avg:mean(speeds),congested:speeds.filter(v=>level(v,city)>=2).length,queues};
  });
}
export type Frame=ReturnType<typeof simulate>[number];
export function exportData(settings:Settings,frames:Frame[]){
  const {sections,name,usa}=networkFor(settings.city);
  const rows=['city,scenario,demand_percent,incident_section,minute,local_time,incident_active,section,route,route_name,longitude,latitude,speed_'+(usa?'mph':'kmh')+',condition'];
  for(const {t,speeds} of frames) speeds.forEach((speed,i)=>{
    const s=sections[i];
    rows.push([name,scenarios[settings.scenario].name,settings.demand,settings.incident+1||'none',t*5,clock(settings.scenario,t),
      i===settings.incident&&activeIncident(t),i+1,s.id,s.name,...s.geo.map(n=>n.toFixed(5)),speed.toFixed(3),levels[level(speed,settings.city)]].join(','));
  });
  return rows.join('\r\n')+'\r\n';
}

// Public links use one-based section numbers, as shown on the map.
export function readRun(search:string) {
  const params=new URLSearchParams(search);
  const integer=(name:string,min:number,max:number,fallback:number,step=1)=>{
    const value=params.get(name);
    if(value===null||!/^\d+$/.test(value))return fallback;
    const n=Number(value);
    return n>=min&&n<=max&&(n-min)%step===0?n:fallback;
  };
  const city=params.get('city');
  // Previously shared runs did not have a city parameter.
  const legacy=!params.has('city')&&['step','closure','scenario','section','demand'].some(k=>params.has(k));
  const selectedCity=isCity(city)?city:legacy?'los-angeles':defaultCity;
  const {sections}=networkFor(selectedCity);
  const settings:Settings={
    city:selectedCity,
    scenario:integer('scenario',0,scenarios.length-1,defaults.scenario),
    demand:integer('demand',50,150,defaults.demand,5),
    incident:integer('closure',1,sections.length,0)-1,
  };
  const t=integer('step',0,last,24);
  const selected=integer('section',1,sections.length,settings.incident+1)-1;
  return {settings,t,selected};
}
export function runPath(settings:Settings,t:number,selected=-1) {
  const params=new URLSearchParams({city:settings.city,scenario:String(settings.scenario),demand:String(settings.demand),step:String(t)});
  if(settings.incident>=0)params.set('closure',String(settings.incident+1));
  if(selected>=0)params.set('section',String(selected+1));
  return '/simulator/?'+params.toString();
}
