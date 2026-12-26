import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, writeFileSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { openJob, failure } from '../integrations/mcp/engine.mjs';
const old='examples/PF-Link/pcb/A_Base.epcb2',next='examples/PF-Link/pcb/E_Overlap.epcb2';
const args=['--old',old,'--new',next,'--plan','examples/plan.json'];
const cams=['--cam-a','examples/mask-check/A_Base','--cam-b','examples/mask-check/E_Minus3'];
const paired=['--received','examples/delivery/offset.csv',...cams];
const gate={gate:'dual'};
const example=name=>openJob(['--example',name]);
const aggregate=value=>assert.doesNotMatch(JSON.stringify(value),
  /TP0[1-9]|UART_TX|A_Base|E_Overlap|\.epcb2|\.csv|\.json|8\.0772|29\.972|7\.620/);

test('MCP query layer defaults to aggregate only, validates arguments and never accepts a tool-supplied file',()=>{
  const job=openJob([...args,...paired]);
  assert.deepEqual(job.names,['probe_check','probe_study','probe_delivery','probe_cam']);
  assert.equal(job.details,false);
  for(const [name,params,code] of [
    ['probe_check',{...gate,from:next},'ARGUMENT'],['probe_check',{gate:'all'},'ARGUMENT'],
    ['probe_pin',{id:'TP01'},'TOOL'],['probe_cam',{id:'TP01'},'ARGUMENT'],
    ['probe_delivery',{csv:old},'ARGUMENT'],['probe_study',{parameter:'toleranceMm',values:[0]},'ARGUMENT'],
    ['probe_study',{parameter:'toleranceMm',values:[.1,.1]},'STUDY_DUPLICATE'],
    ['probe_study',{parameter:'toleranceMm',values:[0,1,2,3,4,5]},'ARGUMENT'],
    ['probe_study',{parameter:'radiusMm',values:[0,.1]},'STUDY_VALUE'],
    ['probe_study',{parameter:'toString',values:[0,.1]},'ARGUMENT'],
    ['probe_cam',null,'ARGUMENT'],['__proto__',{},'TOOL'],['run',{},'TOOL']
  ]){
    const r=job.query(name,params);
    assert.equal(r.error.code,code);assert.equal(r.result,undefined);aggregate(r);
  }
  for(const r of [job.query('probe_check',gate),job.query('probe_delivery'),job.query('probe_cam'),
    job.query('probe_study',{parameter:'toleranceMm',values:[.1,.16]})]){
    aggregate(r);assert.equal(r.snapshot,job.context.snapshot);assert.ok(!r.error);
  }
  assert.equal(openJob(args).names.length,2);
});

test('a valid design gate never hides a failed handoff or an incompatible opening',()=>{
  const job=example('mask');
  const decision=job.query('probe_check',gate).result;
  assert.deepEqual(decision.gate,{name:'dual',passed:true,count:16});
  assert.equal(decision.allSuppliedChecksPass,false);
  assert.equal(decision.attachments.delivery.counts.BLOCKED,1);
  assert.equal(decision.attachments.artwork.matched,15);
  assert.equal(decision.attachments.artwork.issueCounts.MASK_OUT,1);
  const result=job.query('probe_cam',{id:'TP01'}).result;
  assert.ok(Math.abs(result.pin.next.openingMm+.0206)<1e-9);
  assert.deepEqual(result.pin.next.issues,['MASK_SHAPE','MASK_OUT']);
  assert.deepEqual(job.query('probe_delivery').result,decision.attachments.delivery);
  assert.equal(job.query('probe_cam',{id:'TP99'}).error.code,'NO_PIN');
  decision.attachments.delivery.ok=true;
  assert.equal(job.query('probe_delivery').result.ok,false);
  const wrong=openJob([...args,...cams.slice(0,-1),'examples/mask-check/B_Frame']);
  assert.equal(wrong.query('probe_check',gate).result.allSuppliedChecksPass,false);
  const bad=openJob([...args,'--received','examples/PF-Link/evidence/E_Overlap.csv']);
  const c=bad.query('probe_check',gate).result;
  assert.equal(c.allSuppliedChecksPass,false);
  assert.equal(c.attachments.delivery.error.code,'DELIVERY_COLUMNS');
  aggregate(c);
});

test('a pin can be explicitly opened without exposing absolute coordinates, free-form notes or all identifiers',()=>{
  const job=openJob([...args,'--details']);
  const p=job.query('probe_pin',{id:'TP01'}).result.pin;
  assert.equal(p.expectedNet,'UART_TX');assert.equal(p.action.mode,'common');
  assert.ok(Math.abs(p.action.fixtureDeltaMm.x-.4572)<1e-8);
  assert.doesNotMatch(JSON.stringify(p),/A_Base|8\.0772|29\.972|TP02|TP03|detail|note/);
  for(const id of ['../test','A/B','TP01\n','<img>','ab cd','TP01;run'])assert.equal(job.query('probe_pin',{id}).error.code,'PIN_TEXT');
  const c=example('eco');
  const q=c.query('probe_pin',{id:'TP03'}).result.pin;
  assert.equal(q.expectedNet,'3V3');assert.deepEqual(q.centerNets,['GND']);assert.equal(q.action.mode,'new');
  assert.equal(c.query('probe_pin',{id:'TP16'}).result.pin.contention.shortfall,1);
  for(const [gate,count] of [['dual',9],['coverage',13],['unchanged',7]]){
    assert.deepEqual(c.query('probe_check',{gate}).result.gate,{name:gate,count,passed:false});
  }
  const stop=example('datum').query('probe_check',gate);
  assert.equal(stop.error.code,'DATUM_RESIDUAL');assert.equal(stop.result,undefined);
});

test('a session keeps the original bytes after a file is replaced or removed; restart creates a new snapshot',()=>{
  const dir=mkdtempSync(join(tmpdir(),'probe-mcp-')),file=join(dir,'settings.json');
  const plan=JSON.parse(readFileSync('examples/plan.json'));
  const config=[...args.slice(0,-1),file];
  let job,other;
  try{
    writeFileSync(file,JSON.stringify(plan));
    job=openJob(config);
    writeFileSync(file,JSON.stringify({...plan,toleranceMm:.16}));
    other=openJob(config);
  }finally{unlinkSync(file);rmdirSync(dir);}
  assert.notEqual(job.context.snapshot,other.context.snapshot);
  const prior=job.query('probe_check',gate);
  assert.equal(prior.result.gate.count,16);
  assert.equal(other.query('probe_check',gate).result.gate.count,15);
  const trial=job.query('probe_study',{parameter:'toleranceMm',values:[.1,.16]});
  assert.deepEqual(trial.result.samples.map(s=>s.summary.dualUse),[16,15]);
  assert.deepEqual(job.query('probe_check',gate),prior);
});

test('binding a pair requires explicit, unambiguous inputs; failures omit file paths',()=>{
  const csv='examples/PF-Link/evidence/A_Base.csv';
  for(const bad of [[],['--example','toString'],['--example','dual','--details'],['--example','dual',...args],
    [...args,'--details','--details'],[...args,'--cam-a','examples/mask-check/A_Base'],
    [...args,'--plan','config.json'],[...args,'--csv',csv,'--received',csv],
    ['--old','https://example.com/A.epcb2',...args.slice(2)],
    ['--old','\\\\host\\share\\A.epcb2',...args.slice(2)],['--old','examples/PF-Link',...args.slice(2)]]){
    assert.throws(()=>openJob(bad));
  }
  try{openJob(['--old','private-absent.epcb2',...args.slice(2)]);assert.fail('missing input must fail');}
  catch(e){assert.equal(failure(e).code,'FILE');assert.doesNotMatch(JSON.stringify(failure(e)),/private-absent|epcb2/);}
});

test('both stdio protocol traces use the supplied adapter and replay against the current solver without the SDK',()=>{
  const read=f=>readFileSync(new URL('../integrations/mcp/'+f,import.meta.url));
  const sha=data=>createHash('sha256').update(data).digest('hex');
  const log=JSON.parse(read('verified.json'));
  const pkg=JSON.parse(read('package.json'));
  assert.deepEqual(log.sdk,{...pkg.dependencies,...pkg.devDependencies});
  assert.ok(Date.parse(log.finished)>Date.parse(log.started));
  assert.deepEqual(Object.keys(log.inputs),['engine.mjs','server.mjs','verify.mjs','package-lock.json']);
  for(const [key,value] of Object.entries(log.inputs))assert.equal(sha(read(key)),value);
  assert.equal(log.datasets.length,6);assert.equal(log.checks.length,12);
  assert.equal(log.checks.reduce((s,c)=>s+c.replies,0),38);
  assert.equal(log.checks.reduce((s,c)=>s+c.refusals,0),10);
  for(const record of log.datasets){
    const checks=log.checks.filter(r=>r.dataset===record.dataset);
    assert.deepEqual(checks.map(c=>c.version),['2025-11-25','2026-07-28']);
    for(const c of checks){
      assert.equal(c.digest,sha(JSON.stringify(record)));
      assert.equal(c.replies,record.replies.length);assert.equal(c.refusals,record.refusals.length);
    }
    const job=record.dataset==='local'?openJob([...args,'--csv','examples/PF-Link/evidence/A_Base.csv',...cams]):
      example(record.dataset.slice('example:'.length));
    assert.deepEqual([...job.names].sort(),record.names);
    for(const {name,params,data} of record.replies){
      assert.equal(data.snapshot,record.snapshot);
      assert.deepEqual(JSON.parse(JSON.stringify(job.query(name,params))),data);
    }
    for(const {name,params} of record.refusals)assert.ok(job.query(name,params).error);
  }
});
