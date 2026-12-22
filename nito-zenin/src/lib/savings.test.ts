// @ts-nocheck -- ported unchanged from nito-zenin/web/savings.test.js; the assertions are identical, the fixtures are deliberately loose
import {test} from 'bun:test'
import assert from 'node:assert/strict'
import {saving, describe, BASELINES} from './savings.ts'

const policies = {
  fastest:{minutes:6918}, logit:{minutes:6263}, coordinated:{minutes:6258}, zero:{minutes:0},
}

test('Saving is a percentage of the baseline and can be negative',()=>{
  assert.ok(Math.abs(saving(policies,'fastest')-9.54)<0.01)
  assert.ok(Math.abs(saving(policies,'logit')-0.0798)<0.001)
  assert.ok(saving({a:{minutes:100},coordinated:{minutes:110}},'a')<0)
})

test('A missing or empty baseline gives null, not NaN or Infinity',()=>{
  assert.equal(saving(policies,'zero'),null)
  assert.equal(saving(policies,'missing'),null)
  assert.equal(saving({},'fastest'),null)
  assert.equal(saving(undefined,'fastest'),null)
})

test('Wording never rounds a real difference to zero and never hides a loss',()=>{
  assert.equal(describe(9.54),'9.5% less travel time')
  assert.equal(describe(-2),'2.0% more travel time')
  assert.equal(describe(0.04),'Similar total time')
  assert.equal(describe(-0.04),'Similar total time')
  assert.equal(describe(0.08),'0.1% less travel time')
  assert.equal(describe(null),'No travel time to compare')
})

test('Both baselines are described so the page can name them',()=>{
  assert.deepEqual(Object.keys(BASELINES),['fastest','logit'])
  assert.match(BASELINES.logit.note,/assumed/)
})
