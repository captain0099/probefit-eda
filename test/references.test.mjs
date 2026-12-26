import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { samples } from '../tools/render.mjs';
import { audit } from '../src/audit.mjs';
import { table } from '../src/csv.mjs';
import { packageReview, reviewCSV } from '../src/exports.mjs';
import { focusRequest, readFocus } from '../src/locate.mjs';

const {boards:[A,C],plan}=samples();
const report=(a,b)=>packageReview(a,b,audit(a,b,plan)).report;
const pad=(b,key)=>b.pads.find(p=>p.key===key);
const reference={which:'reference',pin:'TP01'};
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);

test('actual TP02 native top and bottom selections are witnesses and never a proposed landing',()=>{
  const pair=JSON.parse(readFileSync(new URL('../docs/native/tp02.json',import.meta.url),'utf8'));
  const eco=report(A,C),r=eco.rows[1];
  assert.equal(r.status,'SIDE');assert.equal(r.action,null);
  assert.deepEqual(r.evidence.hits,[]);
  assert.equal(r.reference.kind,'opposite');near(r.reference.distanceMm,0);
  assert.equal(r.evidence.reference.line,114);
  assert.deepEqual(pair.map(v=>[v.role,v.side,v.marked]),[['source','top',false],['reference','bottom',false]]);
  for(const value of pair){
    const req=focusRequest(eco,{which:value.role,pin:'TP02'});
    const reply=readFocus({status:0,stdout:JSON.stringify({ok:true,value})},req);
    assert.equal(reply.net,'UART_RX');assert.equal(reply.selected[0],req.pad.uid);
  }
  const ref={...reference,pin:'TP02'};
  assert.throws(()=>focusRequest(eco,{...ref,mark:true}),{code:'REPORT_MARK'});
  assert.throws(()=>focusRequest(eco,{...ref,which:'target'}),{code:'NO_PAD'});
  assert.throws(()=>focusRequest(eco,{...ref,which:'hit'}),{code:'NO_PAD'});
  const [ ,sheet]=table(reviewCSV(eco));
  assert.equal(sheet.ref_uid,pair[1].selected[0]);assert.equal(sheet.ref_side,'bottom');
  assert.equal(sheet.target_pad,'');assert.equal(sheet.ref_edge_mm,'');
  for(const change of [{uid:'wrong'},{side:'top'},{net:'GND'},{line:117}]){
    const copy=structuredClone(eco);
    Object.assign(copy.rows[1].evidence.reference,change);
    assert.throws(()=>focusRequest(copy,ref),{code:'REPORT_PAD'});
  }
});

test('reference means closest selected same-net pad on the other face, not a guessed rename',()=>{
  const b=structuredClone(C),other=pad(b,'TP02');
  b.pads.push({...other,key:'DIFFERENT',uid:'closest',x:other.x+.05,type:'TEST'});
  other.x+=1;
  const r=report(A,b).rows[1];
  assert.equal(r.reference.key,'DIFFERENT');
  near(r.reference.distanceMm,.05);
  assert.equal(r.nearest,null);assert.equal(r.action,null);
});

test('adjacent net intersects the uncertainty disk by 0.03 mm despite not containing the probe center',()=>{
  const bad=structuredClone(A),p=pad(bad,'TP01');
  bad.pads.push({...p,key:'Alarm',num:'Alarm',uid:'alert',line:800,net:'ALT',x:p.x+.34,w:.1,h:.1,r:.05,type:'NORMAL'},
    {...p,key:'Alien',num:'Alien',uid:'foreign',line:801,net:'OTHER',x:p.x+.32,w:.1,h:.1,r:.05,type:'NORMAL'});
  const r=report(A,bad),row=r.rows[0];
  assert.deepEqual(row.hits,['TP01']);assert.equal(row.status,'BRIDGE');
  assert.equal(row.reference.kind,'neighbor');assert.equal(row.reference.key,'Alien');
  near(row.reference.edgeMm,.27);near(row.reference.overlapMm,.03);
  const [csv]=table(reviewCSV(r));
  assert.equal(csv.ref_line,'801');assert.equal(csv.ref_overlap_mm,'0.03');
  assert.equal(focusRequest(r,reference).pad.uid,'foreign');
  const old=report(bad,C);
  assert.equal(old.rows[0].status,'REVIEW');assert.equal(old.rows[0].reference.board,'old');
  assert.equal(focusRequest(old,reference).pcb,bad.uuid);
  assert.equal(focusRequest(old,reference).pad.net,'OTHER');
});

test('VIA references preserve the via identity separately from a selected pad literally named VIA',()=>{
  const old=structuredClone(A),p=pad(old,'TP01');
  p.key='VIA';
  old.vias.push({uid:'actualVia',line:410,x:p.x+.1,y:p.y,d:.22,net:'GND'});
  const r=report(old,C),row=r.rows[0];
  assert.equal(row.status,'REVIEW');assert.equal(row.reference.kind,'via');
  assert.equal(row.reference.board,'old');
  assert.equal(row.evidence.reference.uid,'actualVia');
  assert.equal(row.evidence.source.uid,p.uid);
  assert.equal(row.evidence.reference.line,410);
  assert.throws(()=>focusRequest(r,{...reference,pin:'VIA'}),{code:'NO_PAD'});
  const [csv]=table(reviewCSV(r));
  assert.equal(csv.ref_kind,'via');assert.equal(csv.ref_uid,'actualVia');
});
