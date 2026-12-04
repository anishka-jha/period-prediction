import test from 'node:test';
import assert from 'node:assert/strict';
import {estimate,shift} from './cycle.mjs';

test('explains an estimate from four starts and withholds unreliable or stale ranges',()=>{
  const today = '2026-11-12';
  const logs = [112,84,56,28].map(offset=>({start:true,date:shift(today,-offset)}));
  assert.equal(estimate(logs.slice(1),today).status,'insufficient');
  const result = estimate(logs,today);
  assert.equal(result.status,'ready');
  assert.deepEqual(result.intervals,[28,28,28]);
  assert.equal(result.earliest,shift(today,-7));
  assert.equal(result.latest,shift(today,7));
  assert.equal(estimate(logs,shift(today,8)).status,'stale');
  assert.equal(estimate([...logs.slice(0,3),{start:true,date:shift(today,-55)}],today).status,'irregular');
});
