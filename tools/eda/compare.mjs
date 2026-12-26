import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadBoard} from '../../src/files.mjs';
import {MIL} from '../../src/eda.mjs';

const input=process.argv[2]||'examples/PF-Link/evidence/readback.json';
const env=JSON.parse(fs.readFileSync(input,'utf8').replace(/^\uFEFF/,''));
if('ok' in env)assert.equal(env.ok,true);
const {version,results}=env.value??env;
const root=process.argv[3]||'examples/PF-Link';
assert.deepEqual(results.map(r=>r.name).sort(),['A_Base','B_Frame','C_ECO','D_Datum','E_Overlap']);
const near=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-5,label+' '+a+' vs '+b);
let n=0;
for(const row of results) {
  const board=loadBoard(root,row.name);
  assert.equal(row.pads.length,board.pads.length);
  const actual=new Map(board.pads.map(p=>[p.uid,p]));
  assert.equal(row.drc.state,'passed');
  assert.equal(row.drc.failed,0);
  assert.equal(row.drc.count,0);
  let max=0;
  for(const q of row.pads) {
    const p=actual.get(q.id);
    assert.ok(p,'Missing or repeated pad '+q.id);
    assert.equal(p.num,q.n);
    assert.equal(p.net,q.net);
    assert.equal(p.side,({1:'top',2:'bottom',12:'both'})[q.layer]);
    assert.equal(p.type,['NORMAL','TEST','MARKER'][q.type]);
    near(Math.sin((p.angle-q.angle)*Math.PI/180),0,p.key+' angle');
    const d=Math.hypot(p.x-q.x*MIL,p.y-q.y*MIL);
    max=Math.max(d,max);
    assert.ok(d<.00254,p.key+' position');
    assert.equal(p.shape,q.shape[0]);
    near(p.w,q.shape[1]*MIL,p.key+' width');
    near(p.h,q.shape[2]*MIL,p.key+' height');
    near(p.drill,(q.hole?.[1]||0)*MIL,p.key+' drill');
    if(p.shape==='RECT')near(p.r,Math.min(q.shape[1],q.shape[2])*q.shape[3]*MIL/200,p.key+' corner');
    actual.delete(q.id);
    n++;
  }
  assert.equal(actual.size,0);
  const normal=s=>s.trim().replace(/\r/g,'').split('\n').sort();
  assert.deepEqual(normal(row.csv),normal(fs.readFileSync(path.join(root,'evidence',row.name+'.csv'),'utf8')));
  console.log(row.name+'  pads='+row.pads.length+'  maxCenterError_mm='+max.toFixed(7)+'  CSV=OK  DRC=0');
}
console.log('Editor '+version+'  '+n+' pads checked');
