// @ts-nocheck -- ported unchanged from nito-zenin/web/trip.test.js; the assertions are identical, the fixtures are deliberately loose
import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {stopIndex, matchingStops, exportTrip, speedAt} from './trip.ts'
import {replaySettings} from './replay.ts'

const row = {id:'delhi:A|B', origin:'Market', destination:'Library', line:[[77,28],[77.1,28.1]],
  free:30, speed:10, next_hour_kmh:15, profile:[12,null], event_probability:{slow:0,fast:.4}}
const other = {...row,id:'delhi:B|C',origin:'Library',destination:'Market East'}

test('Search ranks exact matches and respects direction and coverage',()=>{
  const stops=stopIndex([row,other,{...row,free:null,id:'delhi:D|E'}])
  assert.deepEqual(stops.get('A').pos,[28,77])
  assert.equal(stops.size,3)
  assert.deepEqual(matchingStops(stops,'origin',' B ').map(s=>s.id),['B'])
  assert.deepEqual(matchingStops(stops,'destination','market').map(s=>s.id),['C'])
  assert.deepEqual(matchingStops(stops,'origin','').map(s=>s.id),['A','B'])
})

test('GeoJSON keeps order, coordinates, midnight, zero probabilities and assumptions',()=>{
  const second={...other,event_probability:null}
  const rows=new Map([row,second].map(r=>[r.id,r]))
  const plan={paths:{fuel:{links:[row.id,other.id],litres:1.25}},period:'typical',
    hour_ist:0,assumptions:{price_inr:100},as_of:'2026-12-17T15:36:48+05:30'}
  const {metadata,features}=exportTrip('delhi',rows,plan,'fuel')
  assert.equal(metadata.litres,1.25)
  assert.equal(metadata.assumptions.price_inr,100)
  assert.deepEqual(features.map(f=>f.properties.link),[row.id,other.id])
  assert.deepEqual(features[0].geometry.coordinates,row.line)
  assert.equal(features[0].properties.hour_ist,0)
  assert.equal(features[0].properties.kmh,12)
  assert.equal(features[0].properties.slow_probability,0)
  assert.equal(features[1].properties.slow_probability,null)
  assert.equal(speedAt(row,'observed'),10)
  assert.equal(speedAt(row,'forecast'),15)
  assert.equal(speedAt(row,'typical',1),null)
})

test('Only bounded replay settings can be restored',()=>{
  assert.deepEqual(replaySettings('?event=shift&demand=0&seed=0&step=35'),
    {event:'shift',demand:0,seed:0,step:35})
  assert.deepEqual(replaySettings('?event=bogus&demand=121&seed=-1&step=3.2'),replaySettings(''))
})

test('Malformed driving responses cannot displace the bus comparison',async()=>{
  const {streetRoutes}=await import('./trip.ts')
  const route={duration:100,distance:500,geometry:{coordinates:row.line},
    legs:[{steps:[{distance:500,maneuver:{location:row.line[0],type:'depart'}}]}]}
  assert.deepEqual(streetRoutes({code:'NoRoute',routes:[route]}),[])
  assert.deepEqual(streetRoutes({code:'Ok',routes:[null,{...route,legs:[]},route,
    {...route,geometry:{coordinates:[[0,0],[200,120]]}}]}),[route])
})
