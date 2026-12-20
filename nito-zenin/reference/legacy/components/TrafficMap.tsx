'use client';
import {useMemo,useState,useRef,useEffect,type PointerEvent as ReactPointer} from 'react';
import {HStack,Stack} from '@astryxdesign/core/Stack';
import {Basemap,places as laPlaces,shields as laShields} from './Basemap';
import {Selector} from '@astryxdesign/core/Selector';
import {Icon} from './Icon';
import {CommandPalette, CommandPaletteInput} from '@astryxdesign/core/CommandPalette';
import {createStaticSource} from '@astryxdesign/core/Typeahead';
import {cities,cityNames,isCity,sensorLabel,type Network,type City,type XY} from '@/lib/roads';
import {activeIncident,color,colors,level,levels,speedRanges,type Frame} from '@/lib/simulation';

const cityOptions=['India','United States'].map((title,i)=>({
  type:'section' as const,title,options:cities.filter(city=>(city==='los-angeles')===Boolean(i)).map(value=>({value,label:cityNames[value]}))
}));
function searchOptions(network:Network){
  const places=network.usa?laPlaces:network.places;
  const areas:[string,number,number,number][]=[
    ['All routes',500,283,1],
    ...places.filter(([label])=>label!==network.name).map(([label,x,y]):[string,number,number,number]=>[label,x,y,2.3]).sort((a,b)=>a[0].localeCompare(b[0]))
  ];
  const destinations=createStaticSource([
    ...network.routes.map((r,i)=>({id:'route'+i,label:r.id+' · '+r.name,auxiliaryData:{group:'Routes'}})),
    ...areas.slice(1).map(([label],i)=>({id:'area'+(i+1),label,auxiliaryData:{group:'Areas'}})),
    ...network.sections.map(({id,name},i)=>({id:String(i),label:sensorLabel(i)+' · '+id+' · '+name,auxiliaryData:{group:'Sensors'}})),
  ]);
  return {places,areas,destinations};
}
const limit=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
type View={x:number;y:number;z:number};
const home={x:500,y:283,z:1};
function bounded({x,y,z}:View):View{
  return {x:limit(x,0,1015),y:limit(y,-30,645),z:limit(z,.86,5)};
}
function streetTiles(view:View,w:number,h:number,scale:number,{originX,originY,world}:Network){
  const z=limit(Math.round(Math.log2(scale*world/256)),8,15);
  const size=world/(2**z);
  const tiles=[];
  for(let tx=Math.floor((view.x+originX-w/2)/size);tx<(view.x+originX+w/2)/size;tx++){
    for(let ty=Math.floor((view.y+originY-h/2)/size);ty<(view.y+originY+h/2)/size;ty++){
      tiles.push({x:tx*size-originX,y:ty*size-originY,size,src:'https://tile.openstreetmap.org/'+z+'/'+tx+'/'+ty+'.png'});
    }
  }
  return tiles;
}

type Props={network:Network;changeCity:(city:City)=>void;frame:Frame;incident:number;playing:boolean;selected:number;select:(i:number)=>void;setIncident:(i:number)=>void;expanded:boolean;expand:()=>void;focus:number|null;onFocusDone:()=>void};
export function TrafficMap({network,changeCity,frame,incident,playing,selected,select,setIncident,expanded,expand,focus,onFocusDone}:Props){
  const {city,sections,unit,usa}=network;
  const {areas,destinations,places}=useMemo(()=>searchOptions(network),[network]);
  const shields=usa?laShields:[];
  const [view,setView]=useState<View>(home),[area,setArea]=useState(0);
  const [size,setSize]=useState<XY>([935,532]),[stations,setStations]=useState(true);
  const [osm,setOsm]=useState(false),[failed,setFailed]=useState(false),[layers,setLayers]=useState(false);
  const [hover,setHover]=useState(-1),[finding,setFinding]=useState(false);
  const surface=useRef<SVGSVGElement>(null),panel=useRef<HTMLElement>(null);
  const drag=useRef<{x:number;y:number;v:View;id:number;moved:boolean}|null>(null);
  useEffect(()=>{
    const el=surface.current!;
    const observer=new ResizeObserver(([r])=>{if(r.contentRect.width>0)setSize([r.contentRect.width,r.contentRect.height])});
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(focus===null)return;
    const [x,y]=sections[focus].middle;
    setView(bounded({x,y,z:1.82}));setArea(0);onFocusDone();
  },[focus,onFocusDone]);
  useEffect(()=>{
    function outside(e:PointerEvent){if(!panel.current?.contains(e.target as Node))setLayers(false)}
    function key(e:KeyboardEvent){if(finding||document.querySelector('[role=dialog]')||e.defaultPrevented||e.key!=='Escape'||!surface.current?.getBoundingClientRect().width)return; if(layers)setLayers(false);else if(selected>=0)select(-1);else if(expanded)expand();}
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key)}
  },[finding,expanded,layers,selected,expand,select]);

  const [width,height]=size;
  const scale=Math.max(width/1140,height/680,Math.min(width/975,height/526))*view.z;
  const w=width/scale,h=height/scale;
  const left=limit(view.x-w/2,usa?-290:-360,(usa?1590:1360)-w);
  const top=limit(view.y-h/2,usa?-275:-245,(usa?1120:811)-h);
  function zoom(factor:number){setView(v=>bounded({...v,z:v.z*factor}));}
  function locate(i:number){setHover(-1);const [,x,y,z]=areas[i];setArea(i);setView({x,y,z});select(-1)}
  function start(e:ReactPointer<SVGSVGElement>){
    if(!e.isPrimary||e.button!==0)return;
    drag.current={x:e.clientX,y:e.clientY,v:view,moved:false,id:e.pointerId};
  }
  function move(e:ReactPointer<SVGSVGElement>){
    const d=drag.current;
    if(!e.buttons){drag.current=null;return}if(!d||d.id!==e.pointerId)return;
    const dx=d.x-e.clientX,dy=d.y-e.clientY;
    if(!d.moved&&Math.hypot(dx,dy)<5)return;
    d.moved=true;setHover(-1);
    e.currentTarget.setPointerCapture(e.pointerId);
    setView(bounded({...d.v,x:d.v.x+dx/scale,y:d.v.y+dy/scale}));
  }
  function onClick(i:number){if(!drag.current?.moved)select(i);drag.current=null}
  const street=osm&&!failed;
  const position=(i:number)=>[(sections[i].middle[0]-left)*scale,(sections[i].middle[1]-top)*scale];
  const active=selected>=0?selected:hover;
  const [xx,yy]=active>=0?position(active):[-1,-1];
  const marker=active>=0?sections[active]:null;
  const visible=xx>=0&&xx<=width&&yy>=0&&yy<=height;
  const factor=limit(scale**.38,.86,1.38)/scale;
  const sizeScale=width<580?.93:1;

  const screenX=(x:number)=>(x-left)*scale;
  const screenY=(y:number)=>(y-top)*scale;
  const hasRoom=(x:number,y:number,halfWidth:number,margin=14)=>{
    const px=screenX(x),py=screenY(y),remaining=width-px;
    if(px<halfWidth || remaining<halfWidth || py<margin+2 || height-py<margin)return false;
    if(py<65 && (px<(width<600?245:409)+halfWidth || remaining<110+halfWidth))return false;
    if(height-py<21)return false;
    if(height-py<68 && px<360+halfWidth)return false;
    if(height-py<(width<690?193:166) && remaining<60+halfWidth)return false;
    return true;
  };
  const shieldScale=factor*sizeScale;
  const visibleShields=shields.filter(([,x,y])=>hasRoom(x,y,13*shieldScale*scale,10*shieldScale*scale));
  const minLabelSize=view.z>=1.25?13:width<580?15:14;
  function showLabel(label:string,x:number,y:number,f:number){
    const halfWidth=label.length*f*sizeScale*factor*scale*.265;
    if(f<minLabelSize && !(label==='Griffith Park' && width>=580))return false;
    if(!hasRoom(x,y,halfWidth))return false;
    return !visibleShields.some(([,sx,sy])=>Math.abs(x-sx)*scale<halfWidth+11*shieldScale*scale && Math.abs(y-sy)*scale<16*shieldScale*scale);
  }

  const occupied:{x:number;y:number;half:number}[]=[];
  const labels=places.flatMap(([label,x,y,f=14])=>{
    const half=label.length*f*factor*sizeScale*scale*.28;
    // Keep text clear of sensor dots, the map controls and larger labels.
    const offset=[0,-14,17,-26,30,-39,42].find(d=>{
      const at=y+d/scale;
      if(!showLabel(label,x,at,f))return false;
      if(occupied.some(p=>Math.abs(p.y-at)*scale<23&&Math.abs(p.x-x)*scale<p.half+half+12))return false;
      return !sections.some(({middle:[mx,my]})=>Math.abs(mx-x)*scale<half+6&&(my-at)*scale>-(f+5)&&(my-at)*scale<7);
    });
    if(offset===undefined && (f<22 || !hasRoom(x,y,half)))return [];
    const ty=y+(offset??0)/scale;
    occupied.push({x,y:ty,half});
    return [{label,x,y:ty,f}];
  });
  return <section className={selected>=0&&visible?'map inspecting':'map'} aria-label={'Interactive map of '+network.name}>
    <svg viewBox={[left,top,w,h].join(' ')} ref={surface} className="map-surface" tabIndex={0} role="group"
      aria-label={'Simulated '+network.name+' traffic. Drag or use arrow keys to pan, plus and minus to zoom. Select a section for speed and incident controls.'}
      onPointerDown={start} onPointerMove={move} onPointerCancel={()=>drag.current=null} onPointerUp={()=>{if(drag.current&&!drag.current.moved)drag.current=null}}
      onPointerLeave={()=>setHover(-1)} onClick={()=>onClick(-1)} onDoubleClick={()=>zoom(1.3)}
      onKeyDown={e=>{
        if(e.key==='+'||e.key==='=')zoom(1.3);else if(e.key==='-')zoom(1/1.3);
        else if(e.key.startsWith('Arrow')){e.preventDefault();setView(v=>bounded({...v,x:v.x+(e.key==='ArrowRight'?80:e.key==='ArrowLeft'?-80:0)/scale,y:v.y+(e.key==='ArrowUp'?-80:e.key==='ArrowDown'?80:0)/scale}))}
      }}>
      <Basemap city={city}/>
      {street&&streetTiles({x:left+w/2,y:top+h/2,z:view.z},w,h,scale,network).map(tile=><image className="osm-tile" key={tile.src} x={tile.x} y={tile.y} width={tile.size+.2} height={tile.size+.2} href={tile.src} onError={()=>{setFailed(true);setOsm(false)}}/>)}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {sections.map((s,i)=><path key={i} d={s.path} stroke={selected===i?'var(--color-text-primary)':'var(--color-background-surface)'} strokeWidth={(selected===i?9.6:7.6)*factor}/>)}
        {sections.map((s,i)=><path key={i} d={s.path} stroke={color(frame.speeds[i],city)} strokeWidth={(i===active?6.8:4.65)*factor} className="traffic-road"/>)}
        {playing&&sections.map((s,i)=><path key={i} d={s.path} className="moving" stroke="var(--nito-white)" strokeWidth={2.5*factor} strokeDasharray="2 32" style={{animationDuration:Math.max(.45,36/frame.speeds[i])+'s'}}/>)}
      </g>
      {!street&&<g pointerEvents="none" className="places" textAnchor="middle">
        {labels.map(({label,x,y,f})=><text key={label} x={x} y={y}
          style={{fontSize:f*sizeScale*factor,fontWeight:f===22?750:f>14?600:500,strokeWidth:3.6*factor,letterSpacing:f===22?-.4*factor:0}}>{label}</text>)}
        {usa&&hasRoom(114,474,76*factor*scale,37*factor*scale)&&<text x="114" y="474" transform="rotate(-23 114 474)" style={{fontSize:15*factor,letterSpacing:2*factor,stroke:'none',fontStyle:'italic',opacity:.7}}>Pacific Ocean</text>}
      </g>}
      {sections.map((s,i)=>{
        const [x,y]=s.middle,speed=frame.speeds[i];
        const [xp,yp]=position(i);
        return <g key={i} role="button" aria-pressed={selected===i} tabIndex={xp>0&&xp<width&&yp>0&&yp<height?0:-1} aria-label={s.id+' '+sensorLabel(i)+', '+speed.toFixed(1)+' '+unit} className="station"
          onPointerEnter={e=>{if(e.pointerType==='mouse'&&!drag.current?.moved)setHover(i)}} onPointerLeave={()=>setHover(-1)}
          onFocus={()=>setHover(i)} onBlur={()=>setHover(-1)}
          onClick={e=>{e.stopPropagation();onClick(i)}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(i)}}}>
          <path d={s.path} stroke="transparent" strokeWidth={16*factor} fill="none"/>
          <circle cx={x} cy={y} r={11*factor} fill="transparent"/>
          {(stations||active===i)&&<circle className="node" cx={x} cy={y} r={(active===i?6.2:3.8)*factor} fill={color(speed,city)} stroke="var(--nito-white)" strokeWidth={1.9*factor}/>}
          {incident===i&&activeIncident(frame.t)&&<g transform={'translate('+x+','+y+') scale('+factor+')'}><circle r="12" fill="var(--nito-orange)" stroke="var(--nito-white)" strokeWidth="2"/><path d="M0 -6v7M0 5v.5" stroke="var(--nito-white)" strokeWidth="3" strokeLinecap="round"/></g>}
        </g>
      })}
      {!street&&<g aria-hidden="true" pointerEvents="none">{visibleShields.map(([label,x,y],i)=><g key={i} transform={'translate('+x+','+y+') scale('+factor*sizeScale+')'}>
        <path d="M-12 -8Q-6 -7 0 -9Q6 -7 12 -8L12 -1Q12 6 0 10Q-12 6-12-1Z" stroke="var(--nito-white)" strokeWidth="1.3" fill="var(--nito-shield)"/>
        <text y="3.5" textAnchor="middle" fill="var(--nito-white)" fontSize="10.5" fontWeight="700">{label}</text>
      </g>)}</g>}
    </svg>
    <Stack className="floating city-picker">
      <Selector label="City" isLabelHidden width="100%" variant="ghost"
        value={city} options={cityOptions} startIcon={<Icon name="pin" size={17}/>}
        onChange={v=>{if(isCity(v))changeCity(v)}}/>
    </Stack>
    <button type="button" className="floating area" aria-haspopup="dialog" aria-label="Search routes, areas or sensors"
      onClick={()=>{setHover(-1);setFinding(true)}}>
      <Icon name="search" size={17}/>
      <strong>{selected>=0?sections[selected].id+' · '+sensorLabel(selected):area?areas[area][0]:'Search routes'}</strong>
    </button>
    <CommandPalette isOpen={finding} onOpenChange={setFinding} searchSource={destinations}
      label={'Search '+network.name} width="min(34rem,94vw)" emptySearchText="No matching route, area or sensor"
      input={<CommandPaletteInput label="Route, area or sensor" placeholder={'Search '+network.name+' by route, area or sensor'}/>}
      onValueChange={place=>{
          setFinding(false);
          if(!place)return;
          if(place.startsWith('area')){locate(+place.slice(4));return}
          if(place.startsWith('route')){
            const route=Number(place.slice(5));
            const routeSections=sections.flatMap((s,i)=>s.route===route?[i]:[]);
            const slowest=routeSections.reduce((a,b)=>frame.speeds[a]<frame.speeds[b]?a:b);
            const [x,y]=sections[slowest].middle;
            setView(bounded({x,y,z:1.45}));setArea(0);select(slowest);return;
          }
          const i=Number(place),[x,y]=sections[i].middle;
          setView(bounded({x,y,z:1.82}));setArea(0);select(i);
        }}/>
    <HStack gap={2} className="map-actions" ref={panel}>
      <button className="floating map-key" title="Map layers" aria-label="Map layers" aria-expanded={layers} onClick={()=>setLayers(!layers)}><Icon name="layers"/></button>
      <button className="floating map-key" aria-label={expanded?'Exit expanded map':'Expand map'} title={expanded?'Exit expanded map':'Expand map'} onClick={expand}><Icon name={expanded?'collapse':'expand'}/></button>
      {layers&&<Stack className="floating layer-box" gap={3}>
        <strong>Map layers</strong>
        <label><input type="checkbox" checked={stations} onChange={()=>setStations(!stations)}/> Sensor markers</label>
        <label><input type="checkbox" checked={street} onChange={()=>{setFailed(false);setOsm(!osm)}}/> OpenStreetMap streets</label>
        <small>Roads and sensors are approximate. Street tiles require internet.</small>
      </Stack>}
    </HStack>
    {failed&&!layers&&<button className="floating fallback" onClick={()=>setFailed(false)}>Street tiles unavailable. Using the local map. <Icon name="close" size={14}/></button>}
    <Stack className="map-zoom" gap={2}>
      <Stack className="floating">
        <button className="map-key" aria-label="Zoom in" disabled={view.z>=5} onClick={()=>zoom(1.32)}><Icon name="plus" size={20}/></button>
        <button className="map-key" aria-label="Zoom out" disabled={view.z<=.86} onClick={()=>zoom(1/1.32)}><Icon name="minus" size={20}/></button>
      </Stack>
      <button className="floating map-key" title="Recenter" aria-label="Recenter" onClick={()=>locate(0)}><Icon name="center" size={19}/></button>
    </Stack>
    <HStack className="floating legend" vAlign="center">{levels.map((name,i)=><small key={i} title={speedRanges(city)[i]}><i style={{background:colors[i]}}/>{name}</small>)}</HStack>
        {(!usa||street)&&<HStack className="credit" gap={1}>
      {!street&&<><a target="_blank" rel="noreferrer" href="https://openfreemap.org/">OpenFreeMap</a><a target="_blank" rel="noreferrer" href="https://openmaptiles.org/">© OpenMapTiles</a></>}
      <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
    </HStack>}
    {marker&&visible&&<Stack className={'floating tooltip'+(selected<0?' hover':'')} gap={2} style={width<540&&selected>=0?{left:12,bottom:22,right:55,maxWidth:'none',minWidth:0}:{left:limit(xx,width<500?110:117,width-(width<500?110:117)),top:yy>172?yy-14:yy+16,transform:yy>172?'translate(-50%,-100%)':'translateX(-50%)'}}>
      <HStack hAlign="between" vAlign="center"><strong>{marker.id} · {sensorLabel(active)}</strong>{selected>=0&&<button onClick={()=>{select(-1);setHover(-1)}} aria-label="Close section details"><Icon name="close" size={16}/></button>}</HStack>
      <small><i style={{background:color(frame.speeds[active],city)}}/>{frame.speeds[active].toFixed(1)} {unit} · {levels[level(frame.speeds[active],city)]}</small>
      {selected>=0&&<><small>{marker.name}</small><button className="text-link" onClick={()=>setIncident(incident===active?-1:active)}>{incident===active?'Clear incident':'Set incident here'}</button></>}
    </Stack>}
  </section>
}
