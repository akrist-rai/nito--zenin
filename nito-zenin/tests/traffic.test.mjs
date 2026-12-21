import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {simulate,defaults,clock,last,scenarios,levels,level,exportData} from '../reference/legacy/lib/simulation.ts';
import {networkFor,cities} from '../reference/legacy/lib/roads.ts';
const morning=simulate(defaults);

test('All 60 illustrative sections have positions in the LA region',()=>{
  const {sections,routes}=networkFor('los-angeles');
  assert.equal(sections.length,60);
  assert.equal(routes.length,11);
  for(const section of sections){
    const [lon,lat]=section.geo;
    assert.ok(lon>-118.7&&lon<-117.9&&lat>33.8&&lat<34.25);
    assert.ok(section.miles>0&&!section.path.includes('NaN'));
  }
});
test('Scenario playback is repeatable and the clock covers exactly six hours',()=>{
  assert.deepEqual(simulate(defaults),morning);
  assert.equal(morning.length,73);
  assert.equal(clock(0,0),'6:00 AM');
  assert.equal(clock(0,last),'12:00 PM');
  assert.equal(clock(2,30),'5:30 PM');
  assert.equal(clock(2,last),'9:00 PM');
});
test('More demand cannot increase modeled speeds, even with a closure',()=>{
  for(const city of cities)for(const [scenario] of scenarios.entries()){
    const light=simulate({city,scenario,demand:50,incident:2});
    const heavy=simulate({city,scenario,demand:150,incident:2});
    heavy.forEach(({speeds,avg,congested},t)=>{
      assert.ok(speeds.every((v,i)=>v>=3&&v<=light[t].speeds[i]&&v<=66));
      assert.equal(avg,speeds.reduce((a,b)=>a+b,0)/60);
      assert.equal(congested,speeds.filter(v=>v<(city==='los-angeles'?35:30)).length);
    });
  }
});
test('The published worked examples match the model and the queue clears',()=>{
  const incident=simulate({...defaults,incident:1});
  const increased=simulate({...defaults,demand:120});
  assert.equal(morning[24].avg.toFixed(1),'33.2');
  assert.equal(morning[24].congested,21);
  assert.equal(increased[24].avg.toFixed(1),'21.9');
  assert.equal(increased[24].congested,47);
  assert.deepEqual(incident.slice(0,16),morning.slice(0,16));
  assert.deepEqual([24,28,36,43].map(t=>incident[t].speeds[1].toFixed(1)),['4.0','21.4','43.2','48.8']);
  assert.ok(incident[24].speeds[0]<morning[24].speeds[0]);
  assert.equal(incident[24].speeds[10],morning[24].speeds[10]);
  assert.deepEqual(incident[last],morning[last]);
});
test('The legend and CSV are consistent for every exported row',()=>{
  assert.deepEqual([10,20,35,50].map(v=>level(v,'los-angeles')),[3,2,1,0]);
  assert.deepEqual([10,15,30,45].map(v=>level(v,'bengaluru')),[3,2,1,0]);
  for(const city of cities){
  const settings={...defaults,city,incident:1};
  const series=simulate(settings);
  const [header,...rows]=exportData(settings,series).trim().split('\r\n');
  assert.ok(header.includes(city==='los-angeles'?'speed_mph':'speed_kmh'));
  assert.equal(rows.length,4380);
  assert.equal(rows.filter(r=>r.includes(',true,')).length,12);
  rows.forEach((r,i)=>{
    const cols=r.split(','),v=series[Math.floor(i/60)].speeds[i%60];
    assert.equal(cols.length,header.split(',').length);
    assert.equal(cols[0],networkFor(city).name);
    assert.equal(cols[9],networkFor(city).sections[i%60].name);
    assert.equal(cols[12],v.toFixed(3));
    assert.equal(cols[13],levels[level(v,city)]);
  });
  }
});
test('The saved forecast is ordered and the published example is reproducible',()=>{
  const data=JSON.parse(readFileSync('reference/legacy/lib/demo-snapshot.json','utf8'));
  assert.equal(new Set(data.sensor_ids).size,60);
  for(const key of ['lower','history','point','upper']){
    assert.equal(data[key].length,12);
    assert.ok(data[key].every(row=>row.length===60&&row.every(Number.isFinite)));
  }
  data.point.forEach((row,t)=>row.forEach((v,i)=>assert.ok(data.lower[t][i]<=v&&v<=data.upper[t][i])));
  assert.equal(data.point[5][22],37.87);
  assert.equal(data.point[0][0],43.97);
});
test('Only the listed guides, their generated inputs and public assets ship',()=>{
  const guides=['index','big-picture','scoreboard','model-ladder','herding','roadmap','findings','evidence','essays','why-not-one-model','why-the-first-number-was-too-good','catching-the-sudden-dodge','how-we-collect-city-data','route-lab','detector','forecasting-evidence','data-status','architecture','decision-log','trip-planner','routes','explorer','signals','forecasts','privacy','errors','glossary'].map(s=>s+'.md');
  // data/ and generated/ hold the inputs of the generated pages (see src/lib/generated.ts).
  assert.deepEqual(readdirSync('content').sort(),[...guides,'data','generated'].sort());
  assert.deepEqual(readdirSync('content/generated'),['decision.md']);
  assert.deepEqual(readdirSync('content/data').sort(),['charts','data-status.json','decision-themes.json','numbers.json','technical']);
  assert.ok(readdirSync('content/data/charts').every(f=>f.endsWith('.json')));
  assert.equal(existsSync('public/learning'),false);
  // The earlier rule kept all research and architecture talk out of the guide. The guide now carries the
  // evidence on purpose (see decision log), but still ships no training-infrastructure or API-reference pages.
  for(const file of [...guides.map(name=>'content/'+name),'src/app/page.tsx','src/components/Shell.tsx']){
    const src=readFileSync(file,'utf8');
    assert.doesNotMatch(src,/Kaggle|API reference|learning\//i);
    for(const [,slug] of src.matchAll(/\/docs\/([\w-]+)/g))assert.ok(guides.includes(slug+'.md'),slug);
  }
});

test('Seven Indian cities have unique street networks, artwork, units and traffic',()=>{
  const citiesInIndia=cities.filter(c=>c!=='los-angeles');
  assert.equal(citiesInIndia.length,7);
  const speeds=new Set(),paths=new Set();
  const guide=readFileSync('reference/articles/cities.md','utf8');
  for(const city of citiesInIndia){
    const {sections,routes,unit}=networkFor(city);
    assert.equal(unit,'km/h');
    assert.equal(sections.length,60);
    assert.equal(routes.length,10);
    assert.ok(guide.includes(routes[0].name));
    for(const mode of ['day','night'])assert.ok(existsSync('public/maps/'+city+'-'+mode+'.webp'));
    for(const section of sections){
      const [lon,lat]=section.geo;
      assert.ok(lon>72&&lon<89&&lat>12&&lat<29);
      assert.ok(section.miles>0&&!section.path.includes('NaN'));
    }
    speeds.add(simulate({...defaults,city})[24].avg);
    paths.add(sections[0].path);
  }
  assert.equal(paths.size,7);
  assert.equal(speeds.size,7);
});

import {readRun,runPath} from '../reference/legacy/lib/simulation.ts';
test('Reopen a simulation at the same clock time, with its closure and focused sensor',()=>{
  for(const city of cities)for(const [scenario] of scenarios.entries()){
    const settings={city,scenario,demand:115,incident:59};
    const saved=new URL(runPath(settings,0,1),'http://localhost');
    assert.deepEqual(readRun(saved.search),{settings,t:0,selected:1});
  }
  assert.equal(readRun('').settings.city,'bengaluru');
  assert.deepEqual(readRun('?closure=2&step=28'),{settings:{...defaults,city:'los-angeles',incident:1},t:28,selected:1});
  assert.deepEqual(readRun('?city=bad&scenario=4&step=999&closure=-1&demand=53&section=abc'),{settings:defaults,t:24,selected:-1});
});
