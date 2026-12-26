import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadJSON, loadBoard } from '../src/files.mjs';
import { parseProbes, probeCSV } from '../src/csv.mjs';
import { audit } from '../src/audit.mjs';
import { distance, inverse } from '../src/registration.mjs';
import { contact } from '../src/geometry.mjs';
import { datumSuggestions } from '../src/plan.mjs';

const dir=fileURLToPath(new URL('../examples/PF-Link/',import.meta.url));
const [A,B,C,D,E]=['A_Base','B_Frame','C_ECO','D_Datum','E_Overlap'].map(n=>loadBoard(dir,n));
const base=loadJSON(fileURLToPath(new URL('../examples/plan.json',import.meta.url)));
const native=parseProbes(fs.readFileSync(new URL('../examples/PF-Link/evidence/A_Base.csv',import.meta.url),'utf8'));
const pin=(r,id)=>r.rows.find(q=>q.id===id);
const pad=(b,id)=>b.pads.find(q=>q.key===id);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6, x+' differs from '+y);
// mil * 0.0254 and the corresponding decimal mm literal can differ by a
// few ulps. Compare every numeric field well below the 1 nm CSV resolution.
const normalized=rows=>JSON.parse(JSON.stringify(rows,(_,v)=>typeof v==='number'?Number(v.toFixed(9)):v));

test('native A→B, same fixture after rotating the board 90 degrees',()=>{
  const s=audit(A,B,base);
  assert.equal(s.summary.unchanged,true);
  assert.equal(s.summary.modes.keep,16);
  assert.deepEqual(s.rows,audit(A,B,base,native).rows);
  assert.deepEqual(datumSuggestions(A,B),base.datums);
  near(s.fit.angle,90);near(s.fit.max,0);
  assert.throws(()=>loadBoard(dir),{code:'PCB_CHOICE'});
  assert.throws(()=>loadBoard(dir,'../bad'),{code:'PCB_CHOICE'});
});

test('native A→C, detect swapped nets, side changes, undersize and allocation contention',()=>{
  const s=audit(A,C,base);
  assert.deepEqual(s.summary.modes,{keep:7,common:2,new:4,none:3});
  assert.equal(pin(s,'TP01').status,'OFF');
  assert.equal(pin(s,'TP02').status,'SIDE');
  assert.deepEqual(pin(s,'TP03').nets,['GND']);
  assert.equal(pin(s,'TP03').status,'WRONG_NET');
  assert.equal(pin(s,'TP03').action.target,'TP04');
  assert.equal(pin(s,'TP04').action.target,'TP03');
  assert.equal(pin(s,'TP05').status,'KEEP');
  assert.equal(pin(s,'TP06').action.mode,'new');
  near(pin(s,'TP07').margin,-.0714);
  assert.equal(pin(s,'TP07').action,null);
  assert.equal(pin(s,'TP09').status,'MARGIN');
  const last=s.rows.slice(-2);
  assert.ok(last.every(x=>x.candidates===1));
  assert.equal(last.filter(x=>x.action).length,1);
  assert.match(last.find(x=>!x.action).note,/占用/);
  assert.deepEqual(normalized(s.rows),normalized(audit(A,C,base,parseProbes(probeCSV(native))).rows));
});

test('native A→D, no fabricated reuse result if a datum moved, is missing or mirrored',()=>{
  assert.throws(()=>audit(A,D,base),e=>e.code==='DATUM_RESIDUAL'&&e.details.max>.31);
  assert.throws(()=>audit(A,B,{...base,datums:['H1','H2','missing']}),{code:'DATUM_MISSING'});
  assert.throws(()=>audit(A,B,{...base,datums:['H1',['H2','H3'],['H3','H2']]}),{code:'DATUM_MIRROR'});
  assert.throws(()=>audit(A,B,{...base,datumLmitMm:2}),{code:'PLAN_FIELD'});
  assert.throws(()=>audit(A,B,{...base,radiusMm:-1}),{code:'PLAN_VALUE'});
});

test('native A→E: threshold, common point and replay on both boards',()=>{
  const first=audit(A,E,base),r=pin(first,'TP01');
  near(r.action.distance,.4572);near(r.action.marginA,.0556);near(r.action.marginB,.0556);
  near(r.commonTolerance,.1556);
  assert.equal(pin(audit(A,E,{...base,toleranceMm:.1556}),'TP01').action.mode,'common');
  assert.equal(pin(audit(A,E,{...base,toleranceMm:.15561}),'TP01').action.mode,'new');
  assert.equal(first.summary.dualUse,16);
  const revised=first.rows.map(r=>({id:r.id,net:r.net,side:r.side,pad:r.source,...r.action.fixture}));
  assert.equal(audit(A,E,base,revised).summary.modes.keep,16);
  assert.equal(audit(A,A,base,revised).summary.modes.keep,16);
});

test('untrusted or unknown old contacts cannot be approved',()=>{
  for(const change of [{net:'X'},{side:'bottom'},{pad:'bad'},{x:500},{radius:2}]) {
    const s=audit(A,B,base,[{...native[0],...change}]);
    assert.equal(s.rows[0].status,'REVIEW');
    assert.equal(s.rows[0].action,null);
  }
  const bad=structuredClone(C);
  pad(bad,'TP05').maskExplicit=false;
  assert.equal(pin(audit(A,bad,base),'TP05').status,'REVIEW');
  assert.equal(pin(audit(A,bad,{...base,inheritedMaskInsetMm:.05}),'TP05').status,'KEEP');
  assert.throws(()=>audit(A,{...C,missing:['U9']},base),{code:'FOOTPRINT_MISSING'});
});

test('neighboring other-net copper can veto an otherwise good contact',()=>{
  const bad=structuredClone(A);
  const p=pad(bad,'TP01');
  bad.pads.push({...p,key:'Alien',net:'OTHER',x:p.x+.32,w:.1,h:.1,r:.05,type:'NORMAL'});
  const q=pin(audit(A,bad,base),'TP01');
  assert.equal(q.status,'BRIDGE');assert.equal(q.action,null);
});
test('a pad literally named VIA cannot silence a via on the original board',()=>{
  const old=structuredClone(A),p=pad(old,'TP01');
  p.key='VIA';
  old.vias.push({x:p.x,y:p.y,d:.2,net:p.net});
  const q=pin(audit(old,B,base),'VIA');
  assert.equal(q.status,'REVIEW');assert.equal(q.action,null);
  assert.throws(()=>audit(A,B,base,[{...native[0],x:1e25}]),{code:'PROBE_POINT'});
});
test('every proposal across a tolerance sweep preserves side/net, pad uniqueness and pitch',()=>{
  for(const b of [A,B,C,E])for(const toleranceMm of [0,.02,.10,.13,.16,.32,.55]){
    const s=audit(A,b,{...base,toleranceMm}),taken=new Set(),spots=[];
    for(const row of s.rows){
      const action=row.action;
      const here=action?.point||row.at;
      for(const spot of spots)if(spot.side===row.side)assert.ok(distance(spot,here)>=base.minPitchMm-1e-7);
      spots.push({...here,side:row.side});
      if(!action)continue;
      assert.ok(!taken.has(action.target));taken.add(action.target);
      const p=pad(b,action.target);
      assert.equal(p.net,row.net);assert.equal(p.side,row.side);
      assert.ok(contact(p,action.point,row.needB)>=-1e-8);
      assert.ok(action.distance<=base.maxMoveMm+1e-8);
      if(action.mode!=='new'){
        const back=inverse(s.fit,action.point);
        assert.ok(contact(pad(A,row.source),back,row.needA)>=-1e-8);
      }
    }
  }
});

test('PF-Link TP01 still serves both boards when a slide stops at 0.42 mm',()=>{
  const short=pin(audit(A,E,{...base,maxMoveMm:.42}),'TP01');
  assert.equal(short.action.mode,'common');
  assert.equal(short.action.limited,true);
  near(short.action.distance,.42);near(short.action.marginB,.0184);near(short.action.marginA,.0928);
  assert.equal(pin(audit(A,E,{...base,maxMoveMm:.4015}),'TP01').action,null);
});
