import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadBoard, loadJSON } from '../src/files.mjs';
import { probeCSV, parseProbes } from '../src/csv.mjs';
import { compareDelivery, parseDelivery } from '../src/delivery.mjs';
import { audit } from '../src/audit.mjs';
import { packageReview } from '../src/exports.mjs';
import { execute } from '../tools/check-delivery.mjs';

const board=key=>loadBoard('examples/PF-Link',key);
const a=board('A_Base'),b=board('E_Overlap'),plan=loadJSON('examples/plan.json');
const sample=name=>readFileSync('examples/delivery/'+name+'.csv','utf8');
const check=text=>compareDelivery(a,b,plan,null,text);
const base=packageReview(a,b,audit(a,b,plan)).fixture;
const close=(value,expected)=>assert.ok(Math.abs(value-expected)<1e-9,value+' vs '+expected);
const mutate=(text,fn)=>{
  const pins=parseProbes(text);
  fn(pins);
  return probeCSV(pins);
};
const partial=(p,extra)=>mutate(base,list=>Object.assign(list[p],extra));

test('a subset can pass as its own job but cannot redefine which pins were requested',()=>{
  const fewer=sample('missing');
  const wrongJob=audit(a,b,plan,parseProbes(fewer));
  assert.equal(wrongJob.summary.total,15);assert.equal(wrongJob.summary.unchanged,true);
  const correct=check(fewer);
  assert.equal(correct.ok,false);assert.equal(correct.state,'BLOCKED');
  assert.equal(correct.expected,16);assert.equal(correct.received,15);
  assert.equal(correct.rows[2].id,'TP03');assert.equal(correct.rows[2].status,'MISSING');
  assert.equal(correct.counts.MATCH,15);assert.equal(correct.counts.MISSING,1);
  const changed=check(sample('replaced'));
  assert.equal(changed.expected,changed.received);assert.equal(changed.ok,false);
  assert.equal(changed.counts.MISSING,1);assert.equal(changed.counts.EXTRA,1);
  assert.equal(changed.rows.at(-1).id,'TP30');
});

test('pin identity is exact while order, millimetre formatting and column order may differ',()=>{
  const reverse=check(sample('ordered-backwards'));
  assert.equal(reverse.ok,true);
  assert.equal(reverse.rows[0].id,'TP01');
  assert.deepEqual(reverse.counts,{MATCH:16,CHANGED:0,BLOCKED:0,MISSING:0,EXTRA:0});
  const rearranged=base.trim().split(/\r?\n/).map(line=>line.split(',').reverse().join('\t')).join('\n');
  assert.equal(check(rearranged.replace('8.0772','8.07720000 mm')).ok,true);
  for(const [key,value] of [['side','bottom'],['net','GND'],['radius',.18],['pad','TP04']]){
    const r=check(partial(0,{[key]:value}));
    assert.equal(r.ok,false);assert.equal(r.rows[0].status,'BLOCKED');
    assert.deepEqual(r.rows[0].changes,[key]);
    assert.equal(r.rows[0].old,null);assert.equal(r.rows[0].next,null);
  }
});

test('rounded but still touching, slipped off, and landed on the wrong net are different failures',()=>{
  const r=check(sample('rounded')),u=r.rows[0];
  assert.equal(r.state,'CHANGED');assert.equal(r.ok,false);
  close(u.delta.x,.0028);close(u.delta.y,0);
  assert.ok(u.old.ok&&u.next.ok);close(u.old.marginMm,.0528);close(u.next.marginMm,.0584);
  const v=check(sample('offset')).rows[0];
  assert.equal(v.status,'BLOCKED');assert.ok(!v.old.ok&&v.next.ok);
  close(v.old.marginMm,-.0072); close(v.next.marginMm,.1184);
  const swap=check(partial(2,{x:22.86}));
  assert.equal(swap.rows[2].old.status,'WRONG_NET');
  assert.equal(swap.rows[2].next.status,'WRONG_NET');
  assert.deepEqual(swap.rows[2].next.nets,['GND']);
  assert.equal(swap.rows[2].pitch.other,'TP04');
  assert.equal(swap.rows[3].pitch.other,'TP03');
  assert.equal(swap.rows[3].status,'BLOCKED');
  assert.equal(swap.rows[3].delta.mm,0);
});

test('extra needles still constrain the same side and keep their own IDs',()=>{
  for(const side of ['top','bottom']){
    const r=check(mutate(base,p=>p.push({...p[0],id:'X1',side})));
    assert.equal(r.ok,false);assert.equal(r.counts.EXTRA,1);
    assert.equal(r.rows[0].status,side==='top'?'BLOCKED':'MATCH');
    assert.equal(r.rows.at(-1).pitch?.other,side==='top'?'TP01':undefined);
  }
});

test('a new return is never optimized onto a new target or another grid point',()=>{
  const inward=loadBoard('examples/paired-grid/E_Inward.epcb2');
  const p=loadJSON('examples/paired-grid/plan.json');
  const reference=packageReview(a,inward,audit(a,inward,p)).fixture;
  assert.equal(compareDelivery(a,inward,p,null,reference).ok,true);
  const result=compareDelivery(a,inward,p,null,reference.replace('8.04,','8.05,'));
  const q=result.rows[0];
  assert.equal(q.old.ok,true);assert.equal(q.next.ok,true);
  assert.equal(q.grid.ok,false);close(q.pitch.mm,4.23);
  assert.equal(q.status,'BLOCKED');assert.equal(result.rows[1].status,'BLOCKED');
  assert.ok(q.issues.some(x=>x.code==='STEP'));
  const tooFar=check(partial(0,{x:17.78}));
  assert.ok(tooFar.rows[0].issues.some(x=>x.code==='TRAVEL'));
});

test('two coordinate frames and nonstandard probe names are preserved',()=>{
  const frame=board('B_Frame');
  const probes=parseProbes(readFileSync('examples/PF-Link/evidence/A_Base.csv','utf8'))
    .map((q,i)=>({...q,id:i?'P'+i:'=X,4',radius:.14}));
  const fixture=packageReview(a,frame,audit(a,frame,plan,probes)).fixture;
  const record=compareDelivery(a,frame,plan,probes,fixture);
  assert.equal(record.ok,true);
  const r=record.rows[0];
  assert.equal(r.id,'=X,4');assert.equal(r.expected.radius,.14);
  close(r.old.x,7.62);close(r.old.y,29.972);
  close(r.next.x,60.96-29.972);close(r.next.y,7.62-25.4);
  assert.ok(r.old.ok&&r.next.ok);
  assert.equal(compareDelivery(a,frame,plan,null,fixture).ok,false);
});

test('malformed return files, ambiguous fields and incomplete reference plans are rejected',()=>{
  const rows=base.trim().split(/\r?\n/);
  const parts=[
    [base.replace('radius_mm','r'),'DELIVERY_COLUMNS'],
    [base.replace(',0.2,',',,'),'DELIVERY_EMPTY'],
    [base.replace(',0.2,',',1100,'),'DELIVERY_RADIUS'],
    [base.replace('8.0772','8.077200001'),'DELIVERY_PRECISION'],
    [base.replace('8.0772','8 mil'),'DELIVERY_PRECISION'],
    [base.replace('TP01,UART','TP02,UART'),'CSV_ID'],
    [base.replace('TP01,UART','TP01\u0000,UART'),'DELIVERY_EMPTY'],
    [[rows[0],...Array(5001).fill(rows[1])].join('\n'),'DELIVERY_COUNT']
  ];
  for(const [text,code] of parts)assert.throws(()=>parseDelivery(text),{code});
  assert.throws(()=>compareDelivery(a,board('C_ECO'),plan,null,base),{code:'DELIVERY_BASE'});
  assert.throws(()=>compareDelivery(a,board('D_Datum'),plan,null,base),{code:'DATUM_RESIDUAL'});
});

test('the command refuses to reuse the same file and never overwrites a report',t=>{
  const input='examples/delivery/offset.csv';
  const args=['examples/PF-Link','--from','A_Base','--to','E_Overlap','--plan','examples/plan.json','--received',input];
  assert.throws(()=>execute([...args,'--csv',input]),{code:'DELIVERY_INPUT'});
  assert.throws(()=>execute([...args,'--received',input]),{code:'ARGS'});
  const dir=mkdtempSync(join(tmpdir(),'probefit-receipt-'));
  const out=join(dir,'result.json');
  const r=execute([...args,'--out',out,'--json']);
  t.after(()=>{unlinkSync(out);rmdirSync(dir);});
  assert.equal(r.code,3);
  const text=readFileSync(out,'utf8');
  assert.equal(text,r.output+'\n');
  const log=JSON.parse(text);
  assert.equal(log.receivedFile.file,'offset.csv');assert.match(log.receivedFile.sha256,/^[a-f0-9]{64}$/);
  assert.doesNotMatch(text,/C:\\|local-ops|\/home\//);
  assert.throws(()=>execute([...args,'--out',out]),{code:'EEXIST'});
  assert.equal(readFileSync(out,'utf8'),text);
  for(const [name,code] of [['ordered-backwards',0],['offset',3],['missing',3],['rounded',3],['nonexistent',2]]){
    const result=spawnSync(process.execPath,['tools/check-delivery.mjs',...args.slice(0,-1),'examples/delivery/'+name+'.csv','--json'],
      {windowsHide:true,encoding:'utf8'});
    assert.equal(result.status,code,result.stderr);
    if(code===2)assert.match(result.stderr,/ENOENT/);
    else assert.equal(JSON.parse(result.stdout).ok,code===0);
  }
});
