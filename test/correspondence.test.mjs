import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadBoard, loadJSON } from '../src/files.mjs';
import { audit } from '../src/audit.mjs';
import { pairHoles, pairConflicts } from '../src/correspondence.mjs';
import { register } from '../src/registration.mjs';

const root=new URL('../',import.meta.url);
const oldPath='examples/PF-Link/pcb/A_Base.epcb2',renamed='examples/mount-check/B_Renamed.epcb2';
const a=loadBoard(oldPath),b=loadBoard(renamed);
const plan=loadJSON('examples/mount-check/plan.json');
const stock=loadJSON('examples/plan.json');
const original=loadBoard('examples/PF-Link','B_Frame');
const sample=loadJSON('examples/mount-check/readback.json');
const anchor=['H1','MH4'];
function board(coords,prefix='p'){
  const ref=a.pads.find(p=>p.key==='H1');
  return {pads:coords.map(([x,y,d=2],i)=>({
    ...ref,x,y,key:prefix+i,uid:'ignored',hole:{...ref.hole,d,w:d}
  }))};
}

test('a native JLCEDA round trip changes exactly four numbers on the released board',()=>{
  const read=path=>readFileSync(new URL(path,root),'utf8').replace(/\r\n/g,'\n');
  let expected=read('examples/PF-Link/pcb/B_Frame.epcb2');
  assert.deepEqual(sample.drc,{state:'passed',failed:0,count:0});
  assert.equal(sample.pcb,b.uuid);
  assert.equal(sample.readback.length,4);
  for(const [i,h] of sample.readback.entries()){
    const p=b.pads.find(p=>p.key===h.num);
    assert.equal(p.uid,h.id);
    assert.equal(p.x,h.x*.0254);assert.equal(p.y,h.y*.0254);
    assert.equal(p.hole.d,h.hole[1]*.0254);
    assert.equal(h.layer,12);assert.equal(h.hole[0],'ROUND');assert.equal(h.plated,false);
    expected=expected.replace('"num":"H'+(i+1)+'"','"num":"'+p.key+'"');
  }
  assert.equal(expected===read(renamed),true);
});

test('two directions both fit perfectly but one touches eight wrong nets and misses eight pads',()=>{
  const r=pairHoles(a,b);
  assert.equal(r.from.length,4);assert.equal(r.to.length,4);
  assert.deepEqual(r.solutions.map(s=>s.angle).sort((x,y)=>x-y),[-90,90]);
  assert.ok(r.solutions.every(p=>p.max<1e-10));
  assert.equal(r.draft,null);
  const right=pairHoles(a,b,{anchor}).draft;
  assert.deepEqual(right.datums,plan.datums);
  assert.equal(right.requireRoundHoles,true);
  assert.equal(audit(a,b,{...stock,...right}).summary.modes.keep,16);
  const wrong=pairHoles(a,b,{anchor:['H1','MH1']}).draft;
  assert.deepEqual(audit(a,b,{...stock,...wrong}).summary.status,{OFF:8,WRONG_NET:8});
  assert.equal(pairHoles(a,b,{anchor:['H1','MH2']}).solutions.length,0);
  assert.equal(pairHoles(a,original).solutions.length,2);
  assert.equal(pairHoles(a,original).draft,null);
});

test('a scalene triangle still needs human confirmation, and a center anchor can leave ties',()=>{
  const pts=[[0,0],[5,0],[0,4]],x=board(pts),y=board(pts,'q');
  const unconfirmed=pairHoles(x,y);
  assert.equal(unconfirmed.draft,null);
  assert.equal(unconfirmed.solutions.length,1);
  assert.equal(pairHoles(x,board([[0,0],[-5,0],[0,4]])).solutions.length,0);
  const centered=board([...pts,[5,4],[2.5,2]]);
  const res=pairHoles(centered,centered,{anchor:['p4','p4']});
  assert.equal(res.solutions.length,2);assert.equal(res.draft,null);
  const square=board([[0,0],[5,0],[5,5],[0,5]]);
  assert.equal(pairHoles(square,square).solutions.length,4);
});

test('complete hole sets only, with strict NPTH checks and bounded search',()=>{
  const changed=loadBoard('examples/bore-check/B_H2_100.epcb2');
  assert.throws(()=>pairHoles(a,changed),{code:'MOUNT_DIAMETER'});
  assert.throws(()=>pairHoles(a,{...b,missing:['u']}),{code:'MOUNT_SOURCE'});
  assert.throws(()=>pairHoles(a,b,{limit:NaN}),{code:'DATUM_LIMIT'});
  assert.throws(()=>pairHoles(a,b,{anchor:['H1','MH0']}),{code:'MOUNT_ANCHOR'});
  assert.throws(()=>pairHoles(a,b,{anchor:[]}),{code:'MOUNT_ANCHOR'});
  for(const patch of [{plated:true},{plated:null},{type:'SLOT'},{validShape:false},{offsetY:.01}]){
    const t=structuredClone(b);
    Object.assign(t.pads.find(p=>p.key==='MH4').hole,patch);
    assert.throws(()=>pairHoles(a,t),{code:patch.plated?'MOUNT_COUNT':'MOUNT_SHAPE'});
  }
  assert.throws(()=>pairHoles(a,board([[0,0],[1,0]])),{code:'MOUNT_COUNT'});
  assert.throws(()=>pairHoles(a,board(Array(13).fill([1,0]))),{code:'MOUNT_COUNT'});
  const line=board([[0,0],[3,0],[5,0]]);
  assert.throws(()=>pairHoles(line,line),{code:'DATUM_DEGENERATE'});
  const many=board([[0,0],[10,1],[1,7],...Array.from({length:9},(_,i)=>[1+i*.0001,1])]);
  assert.throws(()=>pairHoles(many,many,{anchor:['p0','p0']}),{code:'MOUNT_BUDGET'});
  const dense=structuredClone(many);
  // Every permutation of the cluster would fail the mirror check.
  for(const p of dense.pads)p.x=-p.x;
  assert.throws(()=>pairHoles(many,dense),{code:'MOUNT_BUDGET'});
});

test('baseline bounds locate an inconsistent pair without dropping an outlier',()=>{
  const d=loadBoard('examples/PF-Link','D_Datum');
  assert.throws(()=>audit(a,d,stock),error=>{
    assert.equal(error.code,'DATUM_RESIDUAL');
    const r=pairConflicts(error.details);
    assert.deepEqual(r.edges.map(e=>e.ids),[['H1','H2'],['H2','H3']]);
    assert.deepEqual(r.shared,['H2']);
    assert.ok(Math.abs(r.edges[0].lowerBoundMm-.2286)<1e-10);
    assert.ok(error.details.max>=r.edges[0].lowerBoundMm);
    return true;
  });
  assert.deepEqual(pairConflicts(audit(a,original,stock).fit),{edges:[],shared:[]});
  assert.equal(pairHoles(a,d).solutions.length,0);
  const rows=[0,1,2,3].map(i=>({id:'D'+i,from:{x:i,y:0},to:{x:2*i,y:0}}));
  assert.deepEqual(pairConflicts({limit:.05,residuals:rows}).shared,[]);
  assert.deepEqual(pairConflicts({limit:.5,residuals:rows.slice(0,2)}).edges,[]);
});

function* permutations(remaining){
  if(!remaining.length){yield [];return;}
  for(const p of remaining)for(const rest of permutations(remaining.filter(q=>q!==p)))yield [p,...rest];
}
test('pairwise pruning matches exhaustive permutations with noise, symmetries and changed diameters',()=>{
  const key=arr=>JSON.stringify(arr.map(p=>p[1]));
  let seed=71,checked=0;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/2**32;
  for(let n=3;n<=6;n++)for(let trial=0;trial<8;trial++){
    const pts=Array.from({length:n},(_,i)=>{
      const t=i*Math.PI*2/n;
      return [5*Math.cos(t),5*Math.sin(t),trial%3?2:2+i%2];
    });
    const x=board(pts),y=board(pts.map(([u,v,d])=>[
      20-v+(rand()-.5)*trial*.025,30+u+(rand()-.5)*trial*.025,d
    ]).reverse(),'new');
    const expected=[];
    for(const perm of permutations(y.pads)){
      checked++;
      if(perm.some((p,i)=>p.hole.d!==x.pads[i].hole.d))continue;
      try{
        register(perm.map((p,i)=>({id:p.key,from:x.pads[i],to:p})),.05);
        expected.push(JSON.stringify(perm.map(p=>p.key)));
      }catch(e){assert.ok(['DATUM_MIRROR','DATUM_RESIDUAL','DATUM_DEGENERATE'].includes(e.code));}
    }
    assert.deepEqual(pairHoles(x,y).solutions.map(s=>key(s.datums)).sort(),expected.sort());
  }
  assert.equal(checked,6960);
});

test('read-only pair CLI distinguishes drafts, ambiguous patterns and invalid arguments',()=>{
  const run=args=>spawnSync(process.execPath,['tools/pair-holes.mjs',oldPath,renamed,...args],{cwd:root,encoding:'utf8'});
  const base=run([]),pinned=run(['--limit','0','--anchor',...anchor]);
  assert.equal(base.status,3);assert.equal(JSON.parse(base.stdout).draft,null);
  assert.equal(pinned.status,0);assert.deepEqual(JSON.parse(pinned.stdout).draft.datums,plan.datums);
  const invalid=run(['--anchor','H1']);
  assert.equal(invalid.status,2);assert.equal(JSON.parse(invalid.stderr).code,'USAGE');
});
