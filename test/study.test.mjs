import {test} from 'node:test';
import assert from 'node:assert/strict';
import {samples} from '../tools/render.mjs';
import {study,studyCSV,studyValues} from '../src/study.mjs';
import {table} from '../src/csv.mjs';
const {boards:[a,b,e],plan}=samples();

test('tolerance scan rediscovers the double-board transition without changing the plan',()=>{
  const before=structuredClone(plan);
  const s=study(a,e,plan,null,'toleranceMm','0.16, 0.1, 0.1556');
  assert.deepEqual(s.samples.map(v=>v.value),[.1,.1556,.16]);
  assert.deepEqual(s.samples.map(v=>v.verified),[true,true,false]);
  assert.deepEqual(s.changes.filter(v=>v.changed).map(v=>v.id),['TP01']);
  assert.equal(table(studyCSV(s)).length,48);
  assert.deepEqual(plan,before);
});
test('scans repeat full allocation and report per-pin radius overrides',()=>{
  const s=study(a,b,plan,null,'maxMoveMm',[0,.42,6]);
  assert.equal(s.samples[0].summary.modes.keep,7);
  assert.equal(s.samples[0].summary.covered,7);
  assert.equal(s.samples[1].rows[0].mode,'common');
  assert.equal(s.samples[2].summary.covered,13);
  const {key:id,x,y,side,net}=a.pads.find(p=>p.key==='TP01');
  const fixed=study(a,e,plan,[{id,x,y,side,net,radius:.2}],'radiusMm',[.1,.4]);
  assert.equal(fixed.fixedRadii,1);
  assert.deepEqual(fixed.samples.map(v=>v.verified),[true,true]);
});
test('study rejects ambiguous or oversized ranges',()=>{
  for(const values of ['.1','0,0.1,.1','1e309,0','1,','1,b','0x12,3','-1,2',Array.from({length:33},(_,i)=>i)]){
    assert.throws(()=>studyValues('toleranceMm',values));
  }
  assert.throws(()=>studyValues('toString','0,1'));
  assert.throws(()=>studyValues('radiusMm','0,1'));
});

test('a losing pin switches from out-of-reach to contested even if it still has no action',()=>{
  const scan=study(a,b,plan,null,'maxMoveMm',[2.02,2.0272,2.03,6]);
  assert.deepEqual(scan.samples.map(x=>x.contentionDeficit),[0,1,1,1]);
  assert.deepEqual(scan.samples.map(x=>x.summary.covered),[10,11,11,13]);
  const loss=scan.changes.find(x=>x.id==='TP16');
  assert.equal(loss.changed,true);
  const rows=table(studyCSV(scan)).filter(r=>r.id==='TP16');
  assert.deepEqual(rows.map(r=>r.mode),Array(4).fill('none'));
  assert.deepEqual(rows.map(r=>r.candidate_count),['0','1','1','1']);
  assert.deepEqual(rows.map(r=>r.in_contested_group),['false','true','true','true']);
});
