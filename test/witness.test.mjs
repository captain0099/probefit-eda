import test from 'node:test';
import assert from 'node:assert/strict';
import {samples} from '../tools/render.mjs';
import {audit} from '../src/audit.mjs';
import {checkReport} from '../tools/eda/witness.mjs';

test('independent native evidence validates 86 pad/disk contacts, rejects moved or wrong-net results',()=>{
  const {boards:[a,c,e,b],plan}=samples();
  const checked=[b,c,e].map(next=>checkReport(audit(a,next,plan)));
  assert.equal(checked.reduce((sum,r)=>sum+r.checks,0),86);
  const bad=audit(a,e,plan);
  bad.rows[0].action.point.x+=.2;bad.rows[0].action.fixture.x+=.2;
  assert.throws(()=>checkReport(bad));
  const mismatch=audit(a,c,plan);mismatch.rows[2].action.target='TP03';
  assert.throws(()=>checkReport(mismatch));
});
