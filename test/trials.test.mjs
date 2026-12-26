import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { records, summary, table, validateAll } from '../tools/model-table.mjs';
import { verifyTrial } from '../tools/verify-trials.mjs';

test('every measured answer, including misses, replays against the same solver and questions',async()=>{
  const entries=records();
  await validateAll(entries);
  const md=readFileSync(new URL('../docs/models/README.md',import.meta.url),'utf8').replace(/\r\n/g,'\n');
  assert.ok(md.includes(table(entries)));
  const {tested,full,providers}=summary(entries);
  assert.ok(tested>=full&&full>=providers);
  const sample=entries.find(e=>e.file==='ernie45-03.json');
  assert.deepEqual(sample.missed,['Q02','Q05']);
  assert.equal(sample.record.passed,false);
  const q=sample.record.results[1];
  assert.equal(q.count,16);
  assert.equal(q.mode,'coverage');
  assert.equal(q.ok,false);
});

test('the verifier rejects altered answers, labels, inputs, inflated scores and unearned stops',async()=>{
  const entry=records().find(e=>e.file==='ernie45-03.json');
  for(const change of [
    r=>{r.results[1].ok=true;},
    r=>{r.results[1].answer='两种都测';},
    r=>{r.results[4].checks.dual.pass=false;},
    r=>{r.results[2].pin.centerNets=['3V3'];},
    r=>{r.results[0].promptSha256='0'.repeat(64);},
    r=>{r.results[7].modelCalls=1;},
    r=>{r.inputs['cli.mjs']='1'.repeat(64);},
    r=>{r.correct=8;r.passed=true;}
  ]){
    const changed=structuredClone(entry.record);
    change(changed);
    await assert.rejects(()=>verifyTrial(changed),{code:'ERR_ASSERTION'});
  }
  await assert.rejects(()=>validateAll([entry,entry]),/Repeated model file/);
});
