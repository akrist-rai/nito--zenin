"""One offline, searchable snapshot. No network calls or map tiles."""

import json


def dashboard(data, report):
    packed = json.dumps([report, data["rows"]], allow_nan=False).replace("<", r"\u003c")
    return HTML.replace("/*DATA*/", packed)


HTML = """<!doctype html><html lang="en"><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nito Zenin · Bus corridors</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1480px;padding:3vw;font:15px/1.55 system-ui;color:#172d35;background:#f4f5ef}
h1,h2,p{margin:0 0 10px}h1{font-size:clamp(32px,4vw,52px);letter-spacing:-.045em;line-height:1.2}
small,label{color:#47616a}header,#stats,nav{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
header{border-bottom:1px solid #a7b5b3;margin-bottom:20px;padding-bottom:12px}
#stats{margin:24px 0}#stats div{flex:1;min-width:125px;border-left:3px solid #208879;padding-left:14px}
strong{display:block;font-size:26px;font-variant-numeric:tabular-nums}
main{display:grid;grid-template-columns:1.3fr 1fr;gap:20px;margin:14px 0}section,article{background:white;border-radius:14px;overflow:hidden}
#map{background:#122c37;width:100%;height:430px;display:block;cursor:crosshair}
section p,article{padding:14px 18px}select,input,button{font:inherit;border:1px solid #bdccc8;border-radius:7px;padding:9px;background:white;color:inherit}
input{flex:1;min-width:155px}#list{height:345px;overflow:auto}button{border:0;border-bottom:1px solid #e2e6dd;width:100%;text-align:left;cursor:pointer;border-radius:0}
button:hover,button.active{background:#e1f1ef}button b{float:right;color:#b23c23}
#detail{background:#e3eee8;padding:16px;min-height:180px}#bars{display:flex;gap:3px;align-items:end;height:72px;margin:12px 0 0}
#bars span{flex:1;background:#15867e;border-radius:3px 3px 0 0}footer{margin-top:18px;color:#47616a}
a{color:#156256}code{overflow-wrap:anywhere}@media(max-width:800px){main{display:block}article{margin-top:14px}#map{height:330px}}
</style>
<header><b>NITO ZENIN &nbsp; / &nbsp; INDIA</b><span id="stamp"></span></header>
<h1 id="title"></h1><p>One hour of observed bus speeds, including stops. Select a road to inspect its evidence.</p>
<div id="stats"></div>
<p id="cycle"></p>
<nav><input id="search" type="search" placeholder="Find a stop or link ID" aria-label="Find a stop">
<select id="mode" aria-label="Show links"><option>All links</option><option>Unusually slow</option><option>Recurring slowdown</option>
<option>Mapped signals</option><option>Mapped bumps</option><option>Signal review</option><option>Bump review</option><option>Police hotspots</option></select>
<select id="sort" aria-label="Sort by"><option>Most delay</option><option>Highest congestion</option><option>Most buses</option></select><b id="count"></b></nav>
<main><section><canvas id="map"></canvas><p>Speed loss &nbsp; 🟢 below 30% &nbsp; 🟡 30–49% &nbsp; 🔴 50%+ &nbsp; · &nbsp; Grey means no reference. White marks your selection.</p>
<div id="detail"></div></section><article><h2>Corridors</h2><div id="list"></div>
<h3>Typical bus speed by hour</h3><div id="bars"></div><small>00 → 23 IST · 7-day profile in km/h · blank hours lack data</small>
<p id="prediction"></p></article></main>
<footer id="notes"></footer>
<a href="https://api.reclaim.city/docs/#traffic">Reclaim traffic feed</a> ·
<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors, ODbL</a>
<script>
const [s,rows]=/*DATA*/, $=id=>document.getElementById(id), canvas=$('map'), ctx=canvas.getContext('2d')
const add=(parent,tag,content)=>{let node=document.createElement(tag);node.textContent=content;parent.append(node);return node}
const fmt=x=>x==null?'—':x.toFixed(1), name=r=>(r.origin||'?')+' → '+(r.destination||'?')
$('stamp').textContent='Snapshot · '+s.as_of.slice(0,16).replace('T',' ')+' IST'
$('title').textContent=s.city[0].toUpperCase()+s.city.slice(1)+' bus corridors'
for(let [label,v] of [['Observed links',s.rows],['Median km/h',fmt(s.median_kmh)],['Median speed loss',fmt(s.median_congestion)+'%'],['Unusually slow',s.patterns['unusually slow']||0],['Near mapped signals',s.map_info?s.links_near_signal:'—'],['Near mapped bumps',s.map_info?s.links_near_bump:'—']]){
 let box=add($('stats'),'div','');add(box,'strong',v);add(box,'small',label)}
let panel=s.day_pattern
if(panel.links)$('cycle').textContent='Typical daytime pattern · '+panel.links+' links observed every hour from 06 to 21 IST · slowest at '+panel.slowest_ist+':00 ('+fmt(Math.min(...panel.speed_kmh))+' km/h) · fastest at '+panel.fastest_ist+':00 ('+fmt(Math.max(...panel.speed_kmh))+' km/h)'
let chosen,visible,project
function draw(){
 let w=canvas.clientWidth,h=canvas.clientHeight;canvas.width=w*2;canvas.height=h*2;ctx.scale(2,2)
 if(!visible.length)return
 let x0=180,x1=0,y0=90,y1=0
 for(let r of visible)for(let [x,y] of r.line){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 let c=Math.cos((y0+y1)*Math.PI/360), scale=Math.min((w-32)/Math.max(.001,(x1-x0)*c),(h-32)/Math.max(.001,y1-y0))
 project=([x,y])=>[w/2+(x-(x0+x1)/2)*scale*c,h/2-(y-(y0+y1)/2)*scale]
 function line(r,colour,width){ctx.beginPath();ctx.strokeStyle=colour;ctx.lineWidth=width
 r.line.forEach((p,i)=>{let xy=project(p);if(i)ctx.lineTo(...xy);else ctx.moveTo(...xy)});ctx.stroke()}
 for(let r of visible)line(r,r.congestion==null?'#84969d':r.congestion>=50?'#ff674e':r.congestion>=30?'#f5be4b':'#41bd98',1.45)
 if(chosen){line(chosen,'white',4);ctx.fillStyle='white';ctx.beginPath();ctx.arc(...project(chosen.line[0]),4,0,7);ctx.fill()}}
function select(r){
 chosen=r;draw()
 let d=$('detail');d.replaceChildren();$('bars').replaceChildren();$('prediction').textContent=''
 if(!r){add(d,'b','No matching observations');return}
 add(d,'b',name(r));add(d,'div',r.pattern+' · '+fmt(r.speed)+' km/h · typical '+fmt(r.typical)+' · reference '+fmt(r.free))
 add(d,'div',r.length_m+' m · '+r.buses+' buses · '+fmt(r.delay_s)+' seconds over reference · '+fmt(r.congestion)+'% loss')
 for(let k of ['signal','bump'])add(d,'div',k+' nodes within 25 m · '+(r[k]==null?'outside map coverage':r[k].length)+(r.review[k]?' · unconfirmed review #'+r.review[k]:''))
 if(r.hotspot)add(d,'div',r.hotspot.name+' · '+r.hotspot.jam_share_pct+'% historical jam checks this hour of week · '+r.hotspot.distance_m+' m away')
 add(d,'code',r.id)
 r.profile.forEach((v,i)=>{let bar=add($('bars'),'span','');bar.style.height=(v||0)/Math.max(1,...r.profile)*100+'%';bar.title=i+'h · '+fmt(v)+' km/h'})
 $('prediction').textContent='Next hour · '+fmt(r.next_hour_kmh)+' km/h · '+s.next_hour.policy+' estimate'
 for(let b of $('list').children)b.classList.toggle('active',b.dataset.id===r.id)
}
function refresh(){
 let q=$('search').value.toLowerCase(),m=$('mode').selectedIndex, k=['delay_s','congestion','buses'][$('sort').selectedIndex]
 visible=rows.filter(r=>(name(r)+' '+r.id).toLowerCase().includes(q)&&[true,r.pattern==='unusually slow',r.pattern==='recurring slowdown',r.signal?.length,r.bump?.length,r.review.signal,r.review.bump,r.hotspot][m])
 visible.sort((a,b)=>m===5||m===6?a.review[m===5?'signal':'bump']-b.review[m===5?'signal':'bump']:(b[k]??-1)-(a[k]??-1))
 $('count').textContent=visible.length+' links'
 if(m===5||m===6){
 let test=s.control_review[m===5?'signal':'bump']
 $('count').textContent+=test?.hourly_profile?' · mapped in highest tenth '+fmt(test.hourly_profile.top_decile_precision*100)+'% · unverified':' · insufficient evidence'}
 let list=$('list');list.replaceChildren()
 for(let r of visible){let b=add(list,'button','');b.dataset.id=r.id;add(b,'b',fmt(r.delay_s)+' s');add(b,'div',name(r));add(b,'small',r.pattern+' · '+r.buses+' buses');b.onclick=()=>select(r)}
 list.scrollTop=0;select(visible[0])}
canvas.onclick=e=>{let best=18,r;for(let link of visible)for(let p of link.line){let [x,y]=project(p),d=Math.hypot(x-e.offsetX,y-e.offsetY);if(d<best){best=d;r=link}}
 if(r){select(r);$('list').querySelector('.active').scrollIntoView({block:'nearest'})}}
$('notes').textContent='Proximity can include adjacent streets and flyovers. Multiple nodes can represent one junction. Review ranks are unverified. Bump evidence is particularly weak. No live light phases. Map date '+(s.map_info?.timestamp||'unavailable')+' · Police observations '+(s.police_period?.join(' to ')||'unavailable')+'. '+(s.possibly_capped?'Feed limit reached. ':'')+'Bus corridors only. No driving directions.'
for(let id of ['mode','search','sort'])$(id).oninput=refresh
window.onresize=draw;refresh()
</script></html>"""
