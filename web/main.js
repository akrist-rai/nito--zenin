import '@fontsource-variable/manrope/index.css'
import 'leaflet/dist/leaflet.css'
import './style.css'
import L from 'leaflet'
import {signalIndex, label} from './signals.js'
import { createIcons,Route,Activity,MapPin,RefreshCw,ChevronDown,CircleHelp,SlidersHorizontal,ArrowDownUp,Clock3,Crosshair,Download,Car,ArrowUpRight,TrafficCone,TriangleAlert,Maximize2,Scan,Plus,Minus,X,Zap,Leaf,Milestone,Timer,MapPinned,ChartNoAxesColumn,Waypoints,ChartSpline } from 'lucide'
const icons={Route,Activity,MapPin,RefreshCw,ChevronDown,CircleHelp,SlidersHorizontal,ArrowDownUp,Clock3,Crosshair,Download,Car,ArrowUpRight,TrafficCone,TriangleAlert,Maximize2,Scan,Plus,Minus,X,Zap,Leaf,Milestone,Timer,MapPinned,ChartNoAxesColumn,Waypoints,ChartSpline}
const $=id=>document.getElementById(id)
const icon=name=>`<i data-lucide="${name}"></i>`
const paint=()=>createIcons({icons})
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const num=(x,n=1)=>x==null?'—':x.toFixed(n)
const minutes=s=>Math.max(1,Math.round(s/60))
const title=s=>s[0].toUpperCase()+s.slice(1)
const ll=([x,y])=>[y,x]
const modeLabels={profile:'Hourly profile',residual:'Residual trees',persistence:'Last observation',mlp:'Local MLP',graph_mlp:'Graph + MLP',trees:'Boosted trees',spatial_mamba:'Spatial Mamba',router:'Adaptive router'}
const options={time:['Fastest','zap'],distance:['Shortest','milestone'],fuel:['Lowest fuel','leaf']}
let signals=new Map(), signalView=false, activeSignal, visibleRows
let data, rows, stops, plan, drive, selected='time', exploring=false, endpoint=null, requestId=0, networkId=0, toastTimer
let settings={price:100,stops:1,idle:.5}, from='',to='', activeLink
let layers=new Set(['traffic'])
const map=L.map('map',{zoomControl:false,zoomAnimation:false,attributionControl:true,preferCanvas:true,minZoom:10,maxZoom:18,zoomSnap:.25}).setView([12.97,77.59],13)
map.attributionControl.setPrefix(false)
map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="https://api.reclaim.city/docs/#traffic">Reclaim</a>')
const base=L.layerGroup().addTo(map), traffic=L.layerGroup().addTo(map), paths=L.layerGroup().addTo(map), pins=L.layerGroup().addTo(map), highlight=L.layerGroup().addTo(map)
const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,updateWhenIdle:true,keepBuffer:1})
let tileOK=false
tiles.on('tileload',()=>{tileOK=true; map.getContainer().classList.add('tilesReady')})
tiles.on('tileerror',()=>{if(!tileOK)map.getContainer().classList.remove('tilesReady')})
function basemap(){
  base.clearLayers()
  const [lon,lat,k]=data.center
  const angle=Math.PI/180
  const position=([x,y])=>[Math.atan(Math.sinh(Math.asinh(Math.tan(lat*angle))-(y-283)/k*angle))/angle, lon+(x-500)/k]
  // The repository's local OSM raster remains usable when remote tiles are unavailable.
  L.imageOverlay(`/api/${data.city}/base`,[position([-360,-245]),position([1360,811])],{pane:'tilePane',zIndex:0}).addTo(base)
  for (const point of data.places){
    L.marker(position(point.slice(1)),{interactive:false,keyboard:false,icon:L.divIcon({className:'landmark',iconSize:[135,25],html:safe(point[0])})}).addTo(base)
  }
  if(!map.hasLayer(tiles))tiles.setZIndex(1).addTo(map)
}
function toast(text,ms=4000){
 clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=!text
 if(ms)toastTimer=setTimeout(()=>$('toast').hidden=true,ms)
}
function dialog(html){
 $('modal').innerHTML=html;$('dialog').showModal();paint()
}
function setStatus(message){$('status').textContent=message}
function clearInspect(){highlight.clearLayers();$('inspect').hidden=true;activeLink=null;activeSignal=null}
function periodSpeed(r){
 if(exploring||$('period').value==='observed')return r.speed
 return $('period').value==='forecast'?r.next_hour_kmh:r.profile[Number($('hour').value)]
}
function fit(){
 if(!data)return
 if(activeSignal)focusPoint(activeSignal.pos)
 else if(drive&&!exploring){map.fitBounds(drive.geometry.coordinates.map(ll),{padding:[65,80],maxZoom:15,animate:false})}
 else if(exploring&&activeLink)focusLink(activeLink)
 else if(!exploring&&plan){
  const points=plan.paths[selected].links.flatMap(k=>rows.get(k).line.map(ll))
  map.fitBounds(points,{paddingTopLeft:[52,88],paddingBottomRight:[56,65],maxZoom:15,animate:false})
 }else map.setView(ll(data.center),12,{animate:false})
}
function detailPadding(){
 const mobile=innerWidth<=800
 return {paddingTopLeft:mobile?[22,58]:[Math.min(412,map.getSize().x*.42),90],
         paddingBottomRight:mobile?[48,Math.round(map.getSize().y*.5)]:[80,90],animate:false}
}
function focusLink(row){
 map.fitBounds(row.line.map(ll),{...detailPadding(),maxZoom:15})
}
function focusPoint(pos){
 map.fitBounds([pos,pos],{...detailPadding(),maxZoom:tileOK?17:14.5})
}
const trafficLegend=document.querySelector('.legend').innerHTML
function drawTraffic(){
 traffic.clearLayers();pins.clearLayers()
 if(!data)return
 const risk=exploring&&!signalView&&riskDirection()
 const bounds=map.getBounds().pad(.2),z=map.getZoom()
 if(layers.has('traffic')){
   for(const r of (exploring&&!signalView&&visibleRows || data.rows)){
    const v=periodSpeed(r)
    if(!v||!r.free||!r.line.some(p=>bounds.contains(ll(p))))continue
    const loss=risk ? r.event_probability?.[risk] : 1-v/r.free
    const color=loss>=.5?'#e9483f':loss>=.3?'#ee9c16':'#14a77c'
    const line=L.polyline(r.line.map(ll),{color,weight:z>14?4:z>12?2.8:2,opacity:exploring?.85:loss>=.3?.72:.49,bubblingMouseEvents:false,interactive:!endpoint}).addTo(traffic)
    line.on('click',()=>inspect(r))
    line.bringToBack()
   }
 }
 for(const [x,y,type,id] of data.controls){
   if(!layers.has(type)||!bounds.contains([y,x]))continue
   if(z>=14&&type==='signal'&&!endpoint){
    L.marker([y,x],{title:'Signal '+id,icon:L.divIcon({className:'light node',iconSize:[16,34]})})
     .on('click',()=>selectSignal(signals.get(id))).addTo(pins)
    continue
   }
   const marker=L.circleMarker([y,x],{radius:z>14?7:4.5,weight:1.7,color:'#fff',fillColor:type==='signal'?'#21324e':'#dc671a',fillOpacity:1,interactive:!endpoint})
   .addTo(pins)
   if(type==='signal')marker.on('click',()=>selectSignal(signals.get(id)))
   else marker.bindPopup(`<b>Mapped ${type==='signal'?'traffic signal':'traffic calming'}</b><br><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/node/${Number(id)}">OSM node ${Number(id)}</a>`)
 }
 $('layers').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',layers.has(b.dataset.layer));b.setAttribute('aria-pressed',layers.has(b.dataset.layer))})
 const legend=document.querySelector('.legend')
 legend.innerHTML=risk?trafficLegend.replace('Speed loss',risk==='slow'?'Slower %':'Faster %'):trafficLegend
 legend.hidden=!layers.has('traffic')
}
function drawPath(){
 paths.clearLayers()
 if(drive&&!exploring){drawRoad();return}
 if(exploring||!plan)return
 const p=plan.paths[selected], lines=p.links.map(k=>rows.get(k).line.map(ll))
 for(const [key,path] of Object.entries(plan.paths)){
  if(key===selected)continue
  const other=path.links.map(k=>rows.get(k).line.map(ll))
  L.polyline(other,{weight:8,color:'#fff',opacity:.9,interactive:false}).addTo(paths)
  L.polyline(other,{weight:5,color:'#9695c8',interactive:!endpoint,bubblingMouseEvents:false})
    .on('click',()=>choose(key)).addTo(paths)
 }
 L.polyline(lines,{weight:11,color:'#fff',opacity:.96,interactive:false}).addTo(paths)
 L.polyline(lines,{weight:7,color:'#3c38ce',interactive:false}).addTo(paths)
 lines.forEach((line,i)=>L.polyline(line,{weight:12,opacity:0,interactive:!endpoint,bubblingMouseEvents:false})
  .on('click',()=>inspect(rows.get(p.links[i]))).addTo(paths))
 for(const [pos,label] of [[lines[0][0],'A'],[lines.at(-1).at(-1),'B']]){
   L.marker(pos,{interactive:false,keyboard:false,icon:L.divIcon({className:'end '+(label==='B'?'finish':''),iconSize:[34,38],iconAnchor:[17,41],html:`<b><span>${label}</span></b>`})}).addTo(paths)
 }
 const middle=lines[Math.floor(lines.length*.5)]
 L.marker(middle[Math.floor(middle.length/2)],{interactive:false,keyboard:false,icon:L.divIcon({className:'mapLabel active',iconSize:[67,32],iconAnchor:[32,44],html:`<span>${minutes(p.seconds)} min</span>`})}).addTo(paths)
}
function chart(values,unit,action){
 const peak=Math.max(...values,1)
 return `<div class="chart">${values.map((v,i)=>`<button data-hour="${i}" aria-label="${i}:00 · ${v?Math.round(v)+' '+unit:'No data'}" title="${i}:00 · ${v?Math.round(v)+' '+unit:'No data'}" style="height:${v?100*v/peak:3}%" ${v?'':'disabled'} class="${i===action?'active':''}"></button>`).join('')}</div><div class="chartlabels"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>`
}
function inspect(r){
 clearInspect();activeLink=r
 L.polyline(r.line.map(ll),{color:'#171346',weight:8,interactive:false}).addTo(highlight)
 const box=$('inspect');box.hidden=false;box.scrollTop=0
 box.innerHTML=`<button class="close icon" aria-label="Close link details">${icon('x')}</button><h2>${safe(r.origin)} → ${safe(r.destination)}</h2>
 <small>${r.buses} buses · ${safe(r.pattern)} · ${r.length_m} m</small>
 <p><b>${num(r.speed)} km/h observed</b> · ${num(r.typical)} typical<br>${num(r.congestion,0)}% loss · ${num(r.delay_s,0)} s over reference</p>
 <p>Next hour <b>${num(r.next_hour_kmh)} km/h</b> · ${r.next_hour_kmh?modeLabels[r.expert||data.next_hour?.policy||'profile']:'Unavailable'}</p>
 ${riskText(r)}
 <p>${r.signal==null?'Outside map coverage':r.signal.length+' signal nodes · '+r.bump.length+' raised features within 25 m'}</p>
 ${r.hotspot?`<p>${safe(r.hotspot.name)} · ${r.hotspot.jam_share_pct}% historical jam checks</p>`:''}
 ${Object.keys(r.review||{}).length?'<p>Unconfirmed review candidate. Field verification needed.</p>':''}
 <div class="foot"><button id="startHere">Start here</button><button id="finishHere">End here</button></div>`
 box.querySelector('.close').onclick=clearInspect
 const [a,b]=ends(r)
 $('startHere').onclick=()=>useEndpoint('origin',a)
 $('finishHere').onclick=()=>useEndpoint('destination',b)
 paint()
}
function details(){
 const p=plan.paths[selected], r=p.links.map(k=>rows.get(k))
 const day=p.profile.map(v=>v==null?null:v/60)
 const basis=$('period').value
 const h=basis==='typical'?Number($('hour').value):(Number(data.ist.slice(11,13))+Number(basis==='forecast'))%24
 const difference=p.forecast_seconds==null?null:minutes(p.forecast_seconds)-minutes(p.observed_seconds)
 const timing=difference==null?'Partial coverage':difference===0?'Similar time':Math.abs(difference)+' min '+(difference>0?'slower':'faster')
 const delays=r.map(v=>Math.max(0,3.6*v.length_m*(1/periodSpeed(v)-1/v.free)))
 const worst=delays.indexOf(Math.max(...delays))
 const source=[...new Set(r.map(v=>modeLabels[v.expert||data.next_hour?.policy||'profile']))].join(', ')
 $('details').innerHTML=`<h2>Trip insights</h2>
 <div class="summary"><div><strong>${icon('timer')}${Math.round(p.delay/60)} min</strong><small>Extra time</small></div><div><strong>${icon('waypoints')}${p.covered?p.signal:'—'}</strong><small>Signal nodes</small></div><div><strong>${icon('triangle-alert')}${p.covered?p.bump:'—'}</strong><small>Bumps</small></div></div>
 <div class="comparison"><div class="row"><b>Same path</b><strong>${timing}</strong></div>
 <small>Observed ${minutes(p.observed_seconds)} min → Next hour ${p.forecast_seconds?minutes(p.forecast_seconds)+' min':'unavailable'}</small></div>
 <div class="row"><h3>Typical travel time</h3><small id="barValue">${day[h]?Math.round(day[h])+' min at '+h+':00':'Minutes'}</small></div>
 ${chart(day,'min',h)}
 <small>${safe(data.ist.slice(0,16).replace('T',' '))} IST · ${$('period').value==='forecast'?safe(source):'Bus speed estimates'}<br>${p.covered}/${r.length} mapped links · ${num(p.litres,2)} L petrol scenario</small>
 ${delays[worst]>=1?`<button class="bottleneck" data-row="${worst}"><span><small>Largest delay · ${num(delays[worst],0)} s</small>${safe(label(r[worst]))}</span>${icon('map-pin')}</button>`:''}
 <details><summary>See ${r.length} route segments</summary><div class="steps">${r.map((v,i)=>`<button data-row="${i}">${i+1}. ${safe(v.origin)} → ${safe(v.destination)}<b>${num(periodSpeed(v))} km/h</b></button>`).join('')}</div></details>`
 $('details').querySelectorAll('[data-hour]').forEach(b=>{
    const hour=+b.dataset.hour
    b.onmouseenter=b.onfocus=()=>{$('barValue').textContent=`${Math.round(day[hour])} min at ${hour}:00`}
    b.onclick=()=>{$('period').value='typical';$('hour').hidden=false;$('hour').value=hour;calculate()}
 })
 $('details').querySelectorAll('[data-row]').forEach(b=>b.onclick=()=>{const link=r[b.dataset.row];focusLink(link);inspect(link);showMap()})
}
function showSplit(result){
 const {counts,trips,capacity,overflow_trips,fastest_minutes,coordinated_minutes}=result
 const alternatives=Object.entries(counts)
 $('split').innerHTML=`<summary>What if ${trips} trips leave together?</summary>
 <p>Simulated split across distinct routes, allowing up to 20% extra time against the fastest option at each assignment.</p>
 ${alternatives.map(([key,n])=>`<div class="row"><span>${options[key][0]}</span><b>${n} trips</b></div>`).join('')}
 <p>${alternatives.length===1?'All three choices use the same path. ':''}Total trip minutes, rounded to the nearest minute</p>
 <div class="row">All on fastest <b>${Math.round(fastest_minutes)}</b></div>
 <div class="row">Coordinated <b>${Math.round(coordinated_minutes)}</b></div>
 <p>Assumed budget of ${capacity} extra trips per link. ${overflow_trips} trips exceed at least one budget. Actual capacity is unknown.</p>
 <a href="/lab.html">Test two groups at a shared junction →</a>`
}
function choose(key){
 if(!plan)return
 selected=key;clearInspect()
 $('choices').innerHTML=Object.entries(options).map(([k,[label,image]])=>{
 const p=plan.paths[k]
 return `<button class="option ${k} ${k===selected?'active':''}" aria-pressed="${k===selected}" data-mode="${k}">
 <span class="glyph">${icon(image)}</span><span><strong>${label}</strong><small>${num(p.metres/1000,2)} km · ₹${num(p.inr,2)}</small></span><b>${minutes(p.seconds)} <small>min</small></b></button>`
 }).join('')
 $('choices').querySelectorAll('button').forEach(b=>b.onclick=()=>{choose(b.dataset.mode);fit()})
 details();paint();drawPath()
}
function ends(r){return r.id.slice(r.id.indexOf(':')+1).split('|')}
function showMap(){if(innerWidth<=800)document.querySelector('.geography').scrollIntoView({behavior:'smooth'})}
function updateInputs(){
 $('origin').value=stops?.get(from)?.name||''
 $('destination').value=stops?.get(to)?.name||''
}
async function calculate(auto=false){
 if(!data)return
 clearRoad()
 const id=++requestId
 cancelPick();clearInspect();plan=null;paths.clearLayers();$('trip').hidden=true
 if(!auto&&(!from||!to)){setStatus('Select two stops to compare routes.');return}
 setStatus('Comparing corridors…')
 drawTraffic()
 try{
  const response=await fetch(`/api/${data.city}/plan`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({origin:from,destination:to,period:$('period').value,hour:+$('hour').value,stamp:data.source_updated,...settings})})
  const result=await response.json()
  if(id!==requestId)return
  if(!response.ok)throw Error(typeof result.detail==='string'?result.detail:'Check the stop selection and fuel settings.')
  plan=result;showSplit(plan.coordination);from=result.origin;to=result.destination;updateInputs()
  $('trip').hidden=false;setStatus('');choose(selected);fit()
 }catch(e){if(id===requestId){
    setStatus(e.message)
    if(from&&to&&from!==to&&stops.has(from)&&stops.has(to)){
      const other=document.createElement('button')
      other.textContent='Check street directions ↗'
      other.className='outline'
      other.onclick=driving
      $('status').append(document.createElement('br'),other)
    }
 }}
}
function cancelPick(){endpoint=null;$('pick').classList.remove('active');map.getContainer().style.cursor='';toast('')}
function useEndpoint(which,id){
 if(which==='origin')from=id;else to=id
 $('results').hidden=true;updateInputs()
 if(exploring)tab(false)
 calculate()
}
function find(which){

 const input=$(which),q=input.value.trim().toLowerCase()
 const filtered=[...stops.values()].filter(p=>p[which]&&(p.name.toLowerCase().includes(q)||p.id.toLowerCase().includes(q))).sort((a,b)=>a.name.toLowerCase().indexOf(q)-b.name.toLowerCase().indexOf(q)).slice(0,24)
 $('results').hidden=false
 $('results').innerHTML=filtered.map((p,i)=>`<button data-index="${i}">${icon('map-pin')}<span>${safe(p.name)}<small>${safe(p.id)} · ${p.pos.map(x=>x.toFixed(3)).join(', ')}</small></span></button>`).join('')||'<p style="padding:14px">No matching covered stops</p>'
 $('results').querySelectorAll('button').forEach(button=>button.onclick=()=>useEndpoint(which,filtered[button.dataset.index].id))
 paint()
}
for(const which of ['origin','destination']){
 const input=$(which)
 input.onfocus=()=>{if(!stops)return;input.select();find(which)}
 input.oninput=()=>{if(stops)find(which)}
 input.onkeydown=e=>{
 if(e.key==='Escape'){updateInputs();$('results').hidden=true}
 if(['Enter','ArrowDown'].includes(e.key)&&!$('results').hidden){e.preventDefault();const b=$('results').querySelector('button');if(e.key==='Enter')b?.click();else b?.focus()}
 }
}
document.addEventListener('click',e=>{if(!e.target.closest('.locations')&&!$('results').hidden){$('results').hidden=true;updateInputs()}})
$('swap').onclick=()=>{[from,to]=[to,from];updateInputs();calculate()}
$('period').onchange=()=>{$('hour').hidden=$('period').value!=='typical';calculate()}
$('hour').onchange=()=>calculate()
$('pick').onclick=()=>{
 if(!data)return
 if(drive){clearRoad();drawPath()}
 if(endpoint){cancelPick();drawTraffic();drawPath();if(!to)setStatus('Choose a destination to continue.');return}
 endpoint='origin';clearInspect();$('pick').classList.add('active');map.getContainer().style.cursor='crosshair'
 toast('Click near a starting stop',0);drawTraffic();drawPath();showMap()
}
map.on('click',e=>{
 if(!endpoint)return
 let nearest,d=900
 for(const p of stops.values()){
  if(!p[endpoint])continue
  const m=map.distance(e.latlng,p.pos)
  if(m<d){nearest=p;d=m}
 }
 if(!nearest){toast('No covered stop within 900 m. Pick a closer point.',0);return}
 if(endpoint==='origin'){
  from=nearest.id;to='';updateInputs();plan=null;paths.clearLayers();$('trip').hidden=true
  L.circleMarker(nearest.pos,{radius:8,color:'#443adc',fillOpacity:1,interactive:false}).addTo(paths)
  endpoint='destination';toast('Pick a destination near a covered stop',0)
 }else useEndpoint('destination',nearest.id)
})

function selectSignal(node) {
 if(!node)return
 clearInspect()
 activeSignal=node
 if(!layers.has('signal')){layers.add('signal');drawTraffic()}
 focusPoint(node.pos)
 for(const {row} of node.links){
  L.polyline(row.line.map(ll),{color:'#473cde',weight:4,opacity:.55,interactive:false}).addTo(highlight)
 }
 L.circleMarker(node.pos,{radius:23,color:'#493bd9',weight:3,fillOpacity:.18,interactive:false}).addTo(highlight)
 const box=$('inspect')
 box.hidden=false;box.scrollTop=0
 box.innerHTML=`<button class="close icon" aria-label="Close signal details">${icon('x')}</button>
 <small class="eyebrow">MAPPED SIGNAL · ${node.id}</small>
 <h2>${safe(node.name)}</h2>
 <p>Timing unknown · <a href="https://www.openstreetmap.org/node/${Number(node.id)}" target="_blank" rel="noopener noreferrer">View on OpenStreetMap ↗</a></p>
 <p>${node.links.length?'Bus links within 25 metres':'No covered bus links within 25 metres.'}</p>
 <div class="steps">${node.links.map(({row,distance},i)=>`<button data-near="${i}"><span>${safe(label(row))}<small>${num(distance)} m from node · ${row.buses} buses</small></span><b>${num(row.speed)} km/h</b></button>`).join('')}</div>`
 box.querySelector('.close').onclick=clearInspect
 box.querySelectorAll('[data-near]').forEach(b=>b.onclick=()=>inspect(node.links[+b.dataset.near].row))
 paint()
 showMap()
}

function signalList(){
 if(!data)return
 const query=$('signalSearch').value.trim().toLowerCase()
 const nodes=[...signals.values()].filter(n=>n.search.includes(query))
 nodes.sort((a,b)=>b.links.length-a.links.length || a.id-b.id)
 $('signalNote').textContent=signals.size
  ?`OpenStreetMap · ${data.map_info?.timestamp?.slice(0,10)||'saved layer'}. Each dot is a mapped node. Several can share one junction. Signal timing is unknown.`
  :'No matching signal layer is available for this snapshot.'
 $('signalCount').textContent=`${nodes.length} signal${nodes.length===1?'':'s'} · ${nodes.filter(n=>n.links.length).length} near bus links`
 const list=$('signalList')
 list.replaceChildren()
 function page(start){
  list.insertAdjacentHTML('beforeend',nodes.slice(start,start+60).map(n=>
    `<button data-signal="${n.id}"><span class="light" aria-hidden="true"></span><span>${safe(n.name)}<small>Node ${n.id} · ${n.links.length} nearby links</small></span>${icon('arrow-up-right')}</button>`).join(''))
  if(start+60<nodes.length){
   const more=document.createElement('button')
   more.textContent='Show more signals'
   more.onclick=()=>{more.remove();page(start+60)}
   list.append(more)
  }
  paint()
 }
 list.onclick=e=>{
  const b=e.target.closest('[data-signal]')
  if(b)selectSignal(signals.get(Number(b.dataset.signal)))
 }
 page(0)
}
$('signalSearch').oninput=signalList

function riskDirection(){
 return ({slowRisk:'slow',fastRisk:'fast'})[$('filter').value]
}
function riskText(row){
 const p=row.event_probability
 if(!p)return '<small>Unusual-speed probabilities unavailable</small>'
 return `<div class="probabilities">${[['slow','Slower'],['ordinary','Usual'],['fast','Faster']].map(([key,name])=>
   `<span>${name}<strong>${num(p[key]*100,0)}%</strong></span>`).join('')}</div><small>Next hour · unusual change versus typical speed</small>`
}
function outlook(){
 const next=data.next_hour||{}
 const checked=data.realised
 $('outlook').innerHTML=`<strong>Next hour · ${safe(modeLabels[next.policy] || 'Unavailable')}</strong>
 <small>${next.coverage || 0} links with estimates · ${next.audit?.events?.active?'probabilities available':'probabilities awaiting local validation'}</small>
 ${checked?.matched?`<small>Last comparison · ${num(checked.mae_kmh)} km/h mean absolute error across ${checked.matched} links</small>`:''}`
}

function list(){
 if(!data)return
 const risk=riskDirection()
 const mode=$('filter').value,q=$('search').value.toLowerCase()
 const filtered=data.rows.filter(r=>(r.origin+' '+r.destination+' '+r.id).toLowerCase().includes(q)
 && (risk&&r.event_probability || mode==='all'||mode===r.pattern||r[mode]?.length||mode==='police'&&r.hotspot||mode==='signalReview'&&r.review?.signal||mode==='bumpReview'&&r.review?.bump))
 const kind=mode==='signalReview'?'signal':'bump'
 visibleRows=filtered
 if(exploring&&!signalView)drawTraffic()
 filtered.sort((a,b)=>risk?b.event_probability[risk]-a.event_probability[risk]:mode.endsWith('Review')?a.review[kind]-b.review[kind]:(b.delay_s||0)-(a.delay_s||0))
 $('found').textContent=filtered.length?`${filtered.length} links · ${risk?'highest probability first':mode.endsWith('Review')?'unconfirmed survey candidates':'largest delay first'}`:mode.endsWith('Review')?'No candidates passed the evidence checks.':risk&&!data.next_hour?.audit?.events?.active?'More hourly evidence is needed for probabilities.':'No matches in this snapshot.'
 const show=(start)=>{
   const page=filtered.slice(start,start+80)
   const html=page.map((r,i)=>`<button data-link="${i+start}"><span>${safe(r.origin)} → ${safe(r.destination)}<small>${r.buses} buses · ${num(r.speed)} km/h · ${safe(r.pattern)}</small></span><b>${risk?num(r.event_probability[risk]*100,0)+'%':num(r.delay_s,0)+' s'}</b></button>`).join('')
   $('links').insertAdjacentHTML('beforeend',html)
   if(start+80<filtered.length){
    const more=document.createElement('button');more.textContent='Show more links';more.onclick=()=>{more.remove();show(start+80)};$('links').append(more)
   }
 }
 $('links').replaceChildren();show(0)
 $('links').onclick=e=>{const target=e.target.closest('button[data-link]');if(target){inspect(filtered[+target.dataset.link]);fit();showMap()}}
}
const normalLayers=layers, signalLayers=new Set(['signal'])
function tab(value){
 if(drive)clearRoad()
 signalView=value==='signals'
 exploring=Boolean(value)
 layers=signalView?signalLayers:normalLayers
 if(signalView)layers.add('signal')
 $('explorer').hidden=!exploring||signalView
 $('planner').hidden=exploring
 $('junctions').hidden=!signalView
 for(const [id,on] of [['planTab',!exploring],['trafficTab',exploring&&!signalView],['signalTab',signalView]]){
  $(id).classList.toggle('active',on)
  $(id).setAttribute('aria-pressed',on)
 }
 document.querySelector('main').classList.remove('expanded')
 document.querySelector('aside').scrollTop=0
 map.invalidateSize()
 cancelPick();clearInspect();drawPath();fit()
 if(signalView)signalList()
 if(exploring&&!signalView)list()
 else drawTraffic()
}
$('search').oninput=$('filter').onchange=()=>{clearInspect();list()}
$('planTab').onclick=()=>tab(false);$('trafficTab').onclick=()=>tab(true)
$('signalTab').onclick=()=>tab('signals')
$('layers').querySelectorAll('button').forEach(b=>b.onclick=()=>{
 const name=b.dataset.layer
 if(layers.has(name))layers.delete(name);else{
 layers.add(name)
 if(name!=='traffic')toast(name==='signal'?'Mapped traffic signals · phase unknown':'Raised traffic calming · mapped locations')
 }
 drawTraffic()
})
$('plus').onclick=()=>map.zoomIn();$('minus').onclick=()=>map.zoomOut();$('fit').onclick=fit
$('full').onclick=()=>{document.querySelector('main').classList.toggle('expanded');map.invalidateSize();fit()}
map.on('moveend',drawTraffic)
$('settings').onclick=()=>{
 dialog(`<h2>Petrol assumptions</h2><p>Model a 1,200 kg petrol car moving at bus corridor speeds. Actual fuel use varies with the vehicle and road.</p>
 <form id="fuelForm"><label>Petrol price in ₹ per litre<input type="number" step=".01" min="1" max="500" required name="price" value="${settings.price}"></label>
 <label>Restarts per kilometre<input type="number" min="0" max="10" step=".1" required name="stops" value="${settings.stops}"></label>
 <label>Fraction of extra time idling<input type="number" min="0" max="1" step=".01" name="idle" required value="${settings.idle}"></label><button>Recalculate</button></form>`)
 $('fuelForm').onsubmit=e=>{e.preventDefault();for(const [k,v] of new FormData(e.target))settings[k]=Number(v);$('dialog').close();calculate()}
}
$('info').onclick=()=>{
 if(!data){$('reload').click();return}
 const model=data.next_hour
 dialog(`<h2>About this map</h2><p>${title(data.city)} · ${safe(data.ist.slice(0,16).replace('T',' '))} IST<br>${(Math.round(Date.now()/1000)-data.source_updated)>1800?'Historical snapshot · over 30 minutes old':'Recent snapshot'} · ${data.rows.length} links${data.possibly_capped?' · coverage capped':''}</p>
 <p><a target="_blank" rel="noopener" href="https://api.reclaim.city/docs/#traffic-speeds">Reclaim</a> reports median speeds of buses moving between stops during the preceding hour, including dwell. Typical values come from seven days. Speed loss compares each link with its reference speed.</p>
 <p>Forecast source · <b>${modeLabels[model?.policy||'profile']}</b>. ${model?.pairs||0} independent hourly pairs. Adaptive routing requires at least 72 and later validation. A speed at least 25% and 3 km/h above or below typical is unusual. Probabilities appear only after checks on later observations.</p>
 <p>Route times combine bus observations. Paths may include turns or streets unavailable to cars. Fuel cost is a scenario. More than one objective may choose the same path.</p>
 <p>OSM control nodes within 25 m can belong to nearby streets. Several nodes can describe one junction. Bumps include raised tables and humps. A review rank is unconfirmed.</p>
 <p>Use refresh to reload saved data or collect the latest hour of bus observations.</p>
 <a href="${safe(import.meta.env.VITE_GUIDE_URL||'http://127.0.0.1:8788/')}" target="_blank" rel="noopener">Read the product guide ↗</a>`)
}
$('download').onclick=()=>{
 const p=plan.paths[selected]
 const collection={type:'FeatureCollection',features:p.links.map(key=>{const r=rows.get(key);return {type:'Feature',geometry:{type:'LineString',coordinates:r.line},properties:{link:key,kmh:periodSpeed(r),asOf:data.ist,basis:plan.period,hour_ist:plan.period==='typical'?Number($('hour').value):null,forecast_kmh:r.next_hour_kmh,slow_probability:r.event_probability?.slow??null,fast_probability:r.event_probability?.fast??null,scope:'bus corridor scenario',source:'Reclaim'}}})}
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(collection)],{type:'application/geo+json'}));a.download=data.city+'-'+selected+'.geojson';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
async function load(){
 clearRoad()
 const city=$('city').value
 if(!city)return
 const id=++networkId
 signals.clear();visibleRows=null
 $('signalList').replaceChildren();$('signalSearch').value=''
 for(const el of ['signalCount','signalNote','outlook','asof','snapshotDate'])$(el).textContent=''
 requestId++;plan=null;data=null;stops=null;from='';to='';selected='time'
 $('origin').value='';$('destination').value='';$('results').hidden=true;$('trip').hidden=true
 $('period').value='observed';$('hour').hidden=true;$('filter').value='all';$('search').value=''
 $('metrics').textContent='Loading…';$('links').replaceChildren();$('found').textContent=''
 setStatus('Loading observations…');clearInspect();cancelPick()
 for(const group of [paths,pins,traffic,base])group.clearLayers()
 try{
  const res=await fetch(`/api/${city}/network`)
  if(id!==networkId)return
  if(res.status===404){
    $('metrics').textContent='No observations yet.'
    $('asof').textContent='Get data'
    setStatus('Use refresh to collect an hour of bus observations.')
    $('reload').click()
    return
  }
  if(!res.ok)throw Error('City collection unavailable.')
  const next=await res.json()
  if(id!==networkId)return
  data=next
  signals=signalIndex(data)
  if(signalView)signalList()
  outlook()
  const historic=Date.now()/1000-data.source_updated>1800
  $('asof').textContent=`${historic?'Saved':'Updated'} ${data.ist.slice(11,16)} IST`
  $('reload').title=`Reload local observations · ${data.ist}${historic?' · over 30 minutes old':''}`
  rows=new Map(data.rows.map(r=>[r.id,r]));stops=new Map()
  for(const r of data.rows){
    if(!r.free)continue
    const [a,b]=ends(r)
    for(const [id,name,position,side] of [[a,r.origin,r.line[0],'origin'],[b,r.destination,r.line.at(-1),'destination']]){
     const p=stops.get(id)||{id,name:name||id,pos:ll(position)}
     p[side]=true;stops.set(id,p)
    }
  }
  const median=field=>{const vals=data.rows.map(r=>r[field]).filter(v=>v!=null).sort((a,b)=>a-b);return vals[Math.floor(vals.length/2)]}
  $('metrics').innerHTML=`<div><strong>${data.rows.length}</strong><small>Links</small></div><div><strong>${num(median('speed'))}</strong><small>Median km/h</small></div><div><strong>${num(median('congestion'))}%</strong><small>Median loss</small></div>`
  $('metrics').className='summary'
  $('snapshotDate').textContent=(historic?'Saved':'Updated')+' '+data.ist.slice(0,16).replace('T',' ')+' IST'
  basemap();map.setView(ll(data.center),12,{animate:false});list()
  await calculate(true)
 }catch(e){if(id===networkId){setStatus(e.message);toast(e.message)}}
}
$('hour').innerHTML=Array.from({length:24},(_,h)=>`<option value="${h}">${String(h).padStart(2,'0')}:00</option>`).join('')
$('hour').value='18'
$('city').onchange=load
paint()
fetch('/api/cities').then(res=>res.json()).then(async cities=>{
 const firstRun=!cities.length
 if(firstRun)cities=await (await fetch('/api/cities?include_empty=true')).json()
 $('city').replaceChildren(...cities.map(c=>new Option(title(c),c)))
 if(firstRun){
  $('asof').textContent='Get data'
  $('city').onchange=()=>{if(data)load();else $('reload').click()}
  setStatus('Choose a city and use refresh to collect the first hour of bus observations.')
  $('reload').click()
 }else load()
}).catch(e=>setStatus(e.message))


// Explicitly initiated external directions. Bus-based costs and car ETAs stay separate.
let lastStreetCall=0
function clearRoad(){
 drive=null
 $('driving').hidden=true
 $('trip').hidden=!plan
 $('period').disabled=false
 $('hour').disabled=false
 $('settings').disabled=false
}
function drawRoad(){
 const points=drive.geometry.coordinates.map(ll)
 L.polyline(points,{weight:10,color:'#fff',interactive:false}).addTo(paths)
 L.polyline(points,{weight:6,color:'#473cde',interactive:false}).addTo(paths)
 for(const [pos,label] of [[points[0],'A'],[points.at(-1),'B']]){
  L.marker(pos,{interactive:false,keyboard:false,icon:L.divIcon({className:'end '+(label==='B'?'finish':''),iconSize:[34,38],iconAnchor:[17,41],html:`<b><span>${label}</span></b>`})}).addTo(paths)
 }
}
function showRoad(routes,index=0){
 drive=routes[index]
 clearInspect();cancelPick()
 $('driving').hidden=false;$('trip').hidden=true
 $('period').disabled=true;$('hour').disabled=true;$('settings').disabled=true
 setStatus('')
 const steps=drive.legs.flatMap(l=>l.steps)
 $('driving').innerHTML=`<div class="heading"><h2>Driving routes</h2><button id="backToBus" class="outline">Bus corridors</button></div>
 <div id="roads">${routes.map((r,i)=>`<button class="option ${i===index?'active':''}" data-index="${i}"><span class="glyph">${icon('car')}</span><span>${i?'Alternative '+i:'Recommended'}<small>${num(r.distance/1000,2)} km</small></span><b>${minutes(r.duration)} <small>min</small></b></button>`).join('')}</div>
 <p>Road geometry and estimated times from <a target="_blank" rel="noopener" href="https://project-osrm.org">OSRM</a> · © OpenStreetMap contributors. The coloured overlay still describes bus movement. Street times exclude live traffic.</p>
 <h3>Directions</h3><div class="steps">${steps.map((s,i)=>`<button data-step="${i}"><span>${safe(title(s.maneuver.type))} ${safe(s.maneuver.modifier)}<small>${safe(s.name||s.ref||'Unnamed street')}</small></span><b>${Math.round(s.distance)} m</b></button>`).join('')}</div>`
 $('backToBus').onclick=()=>{clearRoad();calculate()}
 $('roads').querySelectorAll('button').forEach(b=>b.onclick=()=>showRoad(routes,+b.dataset.index))
 $('driving').querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>{
    const step=steps[b.dataset.step]
    map.setView(ll(step.maneuver.location),16)
    L.popup().setLatLng(ll(step.maneuver.location)).setContent(safe(step.name||step.maneuver.type)).openOn(map)
    showMap()
 })
 drawPath();paint();fit();showMap()
}
function driving(){
 const a=stops.get(from).pos,b=stops.get(to).pos
 const link='https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route='+encodeURIComponent(a.join(',')+';'+b.join(','))
 dialog(`<h2>Driving directions</h2><p>Send the two selected stop coordinates to the external OSRM demo to calculate a street route. Its times do not use the bus forecasts.</p><button id="loadStreet">Load driving route</button><p id="roadError" role="status"></p><a href="${link}" target="_blank" rel="noopener noreferrer">Open in OpenStreetMap ↗</a>`)
 const id=requestId,btn=$('loadStreet')
 btn.onclick=async()=>{
    if(Date.now()-lastStreetCall<1100){$('roadError').textContent='Please wait a second and try again.';return}
    lastStreetCall=Date.now();btn.disabled=true;btn.textContent='Calculating…'
    try{
      const coords=[a,b].map(x=>ll(x).map(n=>n.toFixed(6)).join(',')).join(';')
      const url=`https://router.project-osrm.org/route/v1/driving/${coords}?alternatives=true&steps=true&overview=full&geometries=geojson&radiuses=150;150`
      const result=await (await fetch(url,{signal:AbortSignal.timeout(14000)})).json()
      if(id!==requestId||!btn.isConnected||!$('dialog').open)return
      if(result.code!=='Ok'||!result.routes.length)throw Error('Unavailable')
      $('dialog').close()
      showRoad(result.routes)
    }catch{
      btn.disabled=false;btn.textContent='Try again'
      if(btn.isConnected)$('roadError').textContent='No street route returned. Check the stops or try the OpenStreetMap link.'
    }
 }
}
$('road').onclick=$('showCar').onclick=driving

$('reload').onclick=()=>{
 const city=$('city').value
 if(!city)return
 dialog(`<h2>Update ${title(city)}</h2><p>Reload a snapshot saved by your watcher, or request the latest hour of bus observations from Reclaim. Updating the map resets your route.</p><button id="saved">Reload saved data</button><p><button id="fresh">Collect latest hour</button></p><p id="progress" role="status"></p>`)
 $('saved').hidden=!data
 $('saved').onclick=()=>{$('dialog').close();load()}
 const fresh=$('fresh'),progress=$('progress')
 fresh.onclick=async()=>{
    fresh.disabled=true;progress.textContent='Checking the feed and analysing observations…'
    try{
      const res=await fetch(`/api/${city}/collect`,{method:'POST',headers:{'X-Nito-Refresh':'1'}})
      const result=await res.json()
      if(!res.ok)throw Error(result.detail)
      if(!fresh.isConnected||!$('dialog').open)return
      $('dialog').close()
      await load()
      toast(result.status==='unchanged'?'The source has no newer observation.':'Updated the city snapshot.')
    }catch(e){progress.textContent=e.message;fresh.disabled=false}
 }
}
setInterval(()=>{
 if(data&&Date.now()/1000-data.source_updated>1800){
  $('asof').textContent='Saved '+data.ist.slice(11,16)+' IST'
  $('snapshotDate').textContent='Saved '+data.ist.slice(0,16).replace('T',' ')+' IST'
 }
},30000)
