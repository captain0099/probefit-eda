import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { records, summary, table, validateAll } from '../tools/model-table.mjs';
import { verifyTrial } from '../tools/verify-trials.mjs';
import { preview } from '../tools/show-prompt.mjs';
import { checkPhrasing,inputHashes } from '../tools/check-phrasing.mjs';
import { createHash } from 'node:crypto';

test('every measured answer, including misses, replays against the same solver and questions',async()=>{
  const entries=records();
  await validateAll(entries);
  const md=readFileSync(new URL('../docs/models/README.md',import.meta.url),'utf8').replace(/\r\n/g,'\n');
  assert.ok(md.includes(table(entries)));
  const {tested,full,providers}=summary(entries);
  assert.ok(tested>=full&&full>=providers);
  const sample=entries.find(e=>e.file==='ernie45-03.json');
  assert.deepEqual(sample.missed,['Q06','Q07']);
  assert.equal(sample.record.passed,false);
  const q=sample.record.results[5];
  assert.equal(q.count,16);
  assert.equal(q.mode,'dual');
  assert.equal(q.ok,false);
});

test('the verifier rejects altered answers, labels, inputs, inflated scores and unearned stops',async()=>{
  const entry=records().find(e=>e.file==='ernie45-03.json');
  for(const change of [
    r=>{r.results[5].ok=true;},
    r=>{r.results[5].answer='只测新版';},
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

test('the same retrieved prompts are inspectable, without disclosing board content or a stopped question',async()=>{
  const entries=records();
  for(const first of entries[0].record.results){
    const v=await preview(first.id);
    if(v.error){
      assert.deepEqual(v,{id:'Q08',error:'DATUM_RESIDUAL',modelCalls:0});
      continue;
    }
    assert.equal(v.sha256,first.promptSha256);
    assert.equal(v.prompt.match(/^问：/gm).length,9);
    assert.doesNotMatch(v.prompt,/C_ECO|E_Overlap|TP03|TP16|3V3|GND|\.epcb2|\.eprj3/);
    for(const e of entries)assert.equal(e.record.results.find(q=>q.id===v.id).promptSha256,v.sha256);
  }
  await assert.rejects(()=>preview('../not-a-question'));
});

test('old misses are preserved byte-for-byte and the separate language check is scored independently',()=>{
  const archive={
    'ernie45-03':'dedb06a1926e8b5074f97bc40d6f90ff40b95e2fb2a4f4a94f41ee9f13966fe3',
    'minicpm4-05':'32b0f5fe5e6ba4c4eeab21a12aec3b665b6010c270041e854cf1cb68c87d45f0',
    'qwen25-05':'a6bdca89b26ad7b399c29d44ea0c38c8432e91350bf4d893fc8205188b061ecd'
  };
  const read=file=>readFileSync(new URL('../docs/'+file,import.meta.url));
  const hashes=inputHashes();
  for(const [name,expected] of Object.entries(archive)){
    const original=read('models-070/'+name+'.json');
    assert.equal(createHash('sha256').update(original).digest('hex'),expected);
    const older=JSON.parse(original),current=JSON.parse(read('models/'+name+'.json'));
    assert.equal(older.version,'0.7.0');
    assert.equal(older.suiteSha256,current.suiteSha256);
    assert.notEqual(older.workloadSha256,current.workloadSha256);
    assert.deepEqual(older.runner,current.runner);
    assert.deepEqual(older.model,current.model);
    const before=JSON.parse(read('phrasing/'+name+'-v070.json'));
    const after=JSON.parse(read('phrasing/'+name+'-v080.json'));
    for(const record of [before,after]){
      assert.equal(record.modelSha256,older.model.sha256);
      assert.equal(record.engineSha256,older.runner.sha256);
      assert.equal(record.suiteSha256,hashes.suiteSha256);
      assert.equal(record.total,24);
      assert.ok(Date.parse(record.finished)>=Date.parse(record.started));
      const {correct,total,missed}=record;
      assert.deepEqual(checkPhrasing(record.answers),{correct,total,missed});
    }
    assert.equal(before.version,older.version);
    assert.equal(after.version,'0.8.0');
    assert.equal(after.promptsSha256,hashes.promptsSha256);
    assert.notEqual(before.promptsSha256,after.promptsSha256);
  }
});
