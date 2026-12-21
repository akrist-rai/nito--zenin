// @ts-nocheck -- ported unchanged from nito-zenin/web/signals.test.js; the assertions are identical, the fixtures are deliberately loose
import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {signalIndex} from './signals.ts'

test('Signal search preserves unobserved nodes, direction, distance and coordinate order',()=>{
  const index=signalIndex({
    controls:[[77,13,'signal',1],[77,14,'bump',2],[76,13,'signal',3]],
    rows:[
      {origin:'Start',destination:'Market',signal:[[1,8]]},
      {origin:'End',destination:'Start',signal:[[1,4]]},
      {signal:null},
    ],
  })
  assert.equal(index.size,2)
  assert.deepEqual(index.get(1).pos,[13,77])
  assert.equal(index.get(1).name,'End → Start')
  assert.match(index.get(1).search,/market/)
  assert.equal(index.get(3).links.length,0)
})
