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
  for(const sample of entries){
    assert.equal(sample.record.correct,8-sample.missed.length);
    assert.equal(sample.record.passed,sample.missed.length===0);
  }
  // An archived label that produced the right number must still fail.
  const prior=JSON.parse(readFileSync(new URL('../docs/models-080/ernie45-03.json',import.meta.url),'utf8'));
  assert.deepEqual(prior.results.filter(c=>!c.ok).map(c=>c.id),['Q06','Q07']);
  assert.equal(prior.passed,false);
  const q=prior.results[5];
  assert.equal(q.count,16);
  assert.equal(q.mode,'dual');
  assert.equal(q.ok,false);
});

test('the verifier rejects altered answers, labels, inputs, inflated scores and unearned stops',async()=>{
  const entry=records().find(e=>e.file==='ernie45-03.json');
  for(const change of [
    r=>{r.results[5].ok=!r.results[5].ok;},
    r=>{r.results[5].answer='修改过的选项';},
    r=>{r.results[4].checks.dual.pass=false;},
    r=>{r.results[2].pin.centerNets=['3V3'];},
    r=>{r.results[0].promptSha256='0'.repeat(64);},
    r=>{r.results[7].modelCalls=1;},
    r=>{r.inputs['cli.mjs']='1'.repeat(64);},
    r=>{r.correct+=1;r.passed=true;}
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
    assert.equal(after.promptsSha256,'5c6cdfbee9822cbff124c85821fcebc441a7f798359f134768510abfa283d645');
    assert.notEqual(after.promptsSha256,hashes.promptsSha256);
    assert.notEqual(before.promptsSha256,after.promptsSha256);
  }
});

test('seven version 0.8 baseline logs stay byte-for-byte reproducible and cannot be counted as current',async()=>{
  const folder=new URL('../docs/models-080/',import.meta.url);
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const sums=readFileSync(new URL('SHA256SUMS.txt',folder),'utf8').replace(/\r\n/g,'\n');
  assert.equal(hash(sums),'8cb56f723a44c07ab76b9cf694adc0fa7e5eb8a8ea1345ee73d280e4c956571f');
  const entries=records();
  const all=sums.trim().split('\n');
  assert.equal(all.length,7);
  for(const row of all){
    const [digest,file]=row.split('  ');
    const bytes=readFileSync(new URL(file,folder));
    assert.equal(hash(bytes),digest);
    const old=JSON.parse(bytes);
    const next=JSON.parse(readFileSync(new URL('../docs/models-090/'+file,import.meta.url)));
    assert.ok(entries.some(e=>e.file===file));
    assert.equal(old.version,'0.8.0');assert.equal(next.version,'0.9.0');
    assert.equal(old.workloadSha256,'2695b43cd43683aec8390a3ad9fd810cc2a2b4794246e93a39cd17290d051e32');
    assert.equal(next.workloadSha256,'0b458ba44893b98297f660f0e4c9295b9a4727d48a44302972666d2858dee41a');
    assert.equal(old.suiteSha256,next.suiteSha256);
    assert.deepEqual(old.runner,next.runner);assert.deepEqual(old.model,next.model);
    assert.deepEqual(old.source,next.source);
    await assert.rejects(()=>verifyTrial(old),{code:'ERR_ASSERTION'});
  }
});

test('the 0.9 reports are archived as measured; the corrected kernel needs new results',async()=>{
  const folder=new URL('../docs/models-090/',import.meta.url);
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const sums=readFileSync(new URL('SHA256SUMS.txt',folder),'utf8').replace(/\r\n/g,'\n');
  assert.equal(hash(sums),'d776c735811e828c6067acd445059ec1f948b7b346f90631a9c7949b99600951');
  const entries=records(),all=sums.trim().split('\n');
  assert.equal(all.length,8);
  for(const row of all){
    const [digest,file]=row.split('  ');
    const bytes=readFileSync(new URL(file,folder));
    assert.equal(hash(bytes),digest);
    const old=JSON.parse(bytes),next=entries.find(e=>e.file===file).record;
    assert.equal(old.version,'0.9.0');assert.equal(next.version,'0.10.0');
    assert.equal(old.workloadSha256,'0b458ba44893b98297f660f0e4c9295b9a4727d48a44302972666d2858dee41a');
    assert.equal(next.workloadSha256,'db40991da4a1229165f35735aa3f1fb19dd1869c65f8bd0ebb1898029af69065');
    assert.notEqual(old.inputs['src/eda.mjs'],next.inputs['src/eda.mjs']);
    assert.equal(old.suiteSha256,next.suiteSha256);
    assert.deepEqual(old.runner,next.runner);assert.deepEqual(old.model,next.model);
    assert.deepEqual(old.source,next.source);
    assert.ok(Date.parse(next.started)>Date.parse(old.finished));
    await assert.rejects(()=>verifyTrial(old),{code:'ERR_ASSERTION'});
  }
});
