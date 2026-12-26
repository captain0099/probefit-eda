// Optional bare-board study of the published four-layer reference. This
// script only reads a separately supplied checkout. Keep all generated
// reports private; the upstream PCB and native dump are not distributed.
import { parseArgs } from 'node:util';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { execute } from '../../cli.mjs';
import { loadBoard,loadJSON } from '../../src/files.mjs';
import { MIL } from '../../src/eda.mjs';
import { mm6,probeCSV } from '../../src/csv.mjs';

const {positionals,values}=parseArgs({allowPositionals:true,
  options:{native:{type:'string'},flip:{type:'string'}}});
assert.equal(positionals.length,2,
  'node tools/eda/reference-trial.mjs <original PCB> <new output directory> [--native readback.json] [--flip flipped PCB]');
const [original,dest]=positionals.map(p=>resolve(p));
assert.ok(!existsSync(dest),'Choose a new output directory');
const b=loadBoard(original);
assert.equal(b.stats.pads,719);assert.equal(b.stats.components,295);
assert.equal(b.stats.tests,0);
const surfaces=b.pads.filter(p=>/^(LED\d+|C2)$/.test(p.ref));
const keys=surfaces.map(p=>p.key);
assert.equal(keys.length,514);
assert.equal(new Set(surfaces.map(p=>p.net)).size,50);
assert.ok(surfaces.every(p=>p.maskExplicit&&p.net&&p.side==='top'&&!p.unknown));
const datums=['J2.1','J2.4','J1.13@c6f8775d195ebce7e42','J1.14@c6f8775d195ebce7e45'];
const plan={datums,sources:keys,targets:keys,radiusMm:.10,toleranceMm:.05,minPitchMm:.60};
const write=(name,data)=>{
  const f=join(dest,name);
  writeFileSync(f,typeof data==='string'?data:JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  return f;
};
const config=[],samples=[];
let pins;
if(values.native){
  const raw=loadJSON(values.native);
  const {pads}=(raw.value??raw);
  assert.ok(raw.ok!==false&&pads?.length===b.stats.pads);
  const byId=new Map(pads.map(p=>[p.id,p]));
  assert.equal(byId.size,pads.length);
  pins=surfaces.map(p=>{
    const q=byId.get(p.uid);
    assert.ok(q&&q.layer===1&&q.net===p.net&&String(q.num)===p.num,'Native pad mismatch');
    assert.ok(Math.hypot(q.x*MIL-p.x,q.y*MIL-p.y)<=.002,'Check native input revision');
    return {id:p.key,net:q.net,side:'top',pad:p.key,x:q.x*MIL,y:q.y*MIL};
  });
}
if(values.flip){
  const flipped=loadBoard(values.flip);
  assert.equal(flipped.stats.pads,719);
  assert.equal(flipped.pads.filter(p=>p.side==='bottom').length,125);
}
mkdirSync(dest);
for(const toleranceMm of [.05,.075,.076]){
  config.push(write('plan-'+toleranceMm+'.json',{...plan,toleranceMm}));
}
const csv=pins?write('editor-centers.csv',probeCSV(pins)):null;
async function run(name,index,next,from,expect){
  const out=join(dest,name);
  const args=['check',original,next,'--plan',config[index],'--out',out,'--gate','dual'];
  if(from)args.push('--csv',from);
  const {data:r,code}=await execute(args);
  const {status:s,total}=r.summary;
  assert.equal(total,514);assert.equal(r.rows.length,total);
  if(expect){
    assert.deepEqual(s,expect);
    assert.equal(code,expect.KEEP===514?0:3);
    if(s.SIDE)assert.deepEqual(r.rows.filter(p=>p.status==='SIDE').map(p=>p.id).sort(),['C2.1','C2.2']);
    if(s.REVIEW)assert.ok(r.rows.filter(p=>p.status==='REVIEW').every(p=>p.id.startsWith('LED')));
  }
  assert.equal(r.verification.ok,code===0);
  const output=join(out,'dual-fixture.csv');
  assert.equal(existsSync(output),r.verification.ok);
  const item={name,toleranceMm:r.config.toleranceMm,source:from?'csv':'pcb',total,status:s,
    leastOldMarginMm:mm6(Math.min(...r.rows.map(r=>r.sourceMargin))),dualVerified:r.verification.ok,exit:code};
  samples.push(item);
  console.log(name,JSON.stringify(s),'margin',item.leastOldMarginMm,'dual',r.verification.ok);
  return output;
}
const base=await run('01-centers',0,original,null,{KEEP:514});
await run('02-replay',0,original,base,{KEEP:514});
await run('03-thin',1,original,null,{KEEP:514});
await run('04-oversize',2,original,null,{REVIEW:512,KEEP:2});
if(csv){
  await run('05-native',0,original,csv,{KEEP:514});
  // At six nanometers of nominal slack, small editor/disk differences
  // can change the result. Record the actual count without requiring it
  // to stay identical across EDA versions.
  await run('06-native-thin',1,original,csv,null);
}
if(values.flip)await run('07-flip',0,values.flip,csv,{KEEP:512,SIDE:2});
write('summary.json',{scope:'Four-layer bare-board contact geometry only',samples});
