import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate } from '../src/pitch.mjs';
import { distance } from '../src/registration.mjs';
const row=(id,x,y=0,side='top')=>({id,at:{x,y},side});
const offer=(r,target,x,y=0,mode='new')=>({id:r.id,target,point:{x,y},mode,distance:distance(r.at,{x,y})});

test('a second-choice pad solves a mechanical conflict on different nets',()=>{
  const a=row('a',0),b=row('b',7);
  const {selected,initial,stats}=allocate([a,b],[offer(a,'x',3),offer(a,'y',5.5),offer(b,'z',3.6)],1.27);
  assert.equal(initial.get('a').target,'x');
  assert.equal(selected.get('a').target,'y');
  assert.equal(selected.get('b').target,'z');
  assert.equal(stats.initialBlocked,2);
  assert.equal(stats.truncated,false);
});

test('an omitted pin still physically exists, and so do pins returning after a withdrawal',()=>{
  const a=row('a',0),b=row('b',4),c=row('c',8),d=row('d',12);
  const offers=[offer(a,'x',4),offer(b,'y',8),offer(c,'z',12)];
  assert.equal(allocate([a,b,c,d],offers,1).selected.size,0);
  assert.equal(allocate([a,b,c,{...d,side:'bottom'}],offers,1).selected.size,3);
});

const grade=values=>[values.length,values.filter(e=>e.mode==='common').length,
  values.reduce((s,e)=>s+Math.round(e.distance*1e4),0)];
const better=(a,b)=>(a[0]-b[0]||a[1]-b[1]||b[2]-a[2])>0;
function bruteForce(rows,offers,pitch){
  const taken=[],positions=[];
  let best=[0,0,0];
  function rec(i){
    if(i===rows.length){
      const score=grade(taken);if(better(score,best))best=score;
      return;
    }
    const r=rows[i];
    for(const e of [null,...offers.filter(o=>o.id===r.id)]){
      if(e&&taken.some(t=>t.target===e.target))continue;
      const p=e?.point??r.at;
      if(positions.some((q,j)=>r.side===rows[j].side&&distance(p,q)<pitch-1e-9))continue;
      positions.push(p);if(e)taken.push(e);
      rec(i+1);
      positions.pop();if(e)taken.pop();
    }
  }
  rec(0);return best;
}
test('pitch and target conflicts agree with independent exhaustive solutions',()=>{
  let seed=143,total=0;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
  for(let i=0;i<200;i++){
    const rows=Array.from({length:5},(_,j)=>row('p'+j,2*j,0,rand()<.3?'bottom':'top'));
    const offers=rows.flatMap(r=>Array.from({length:3},(_,j)=>offer(r,'t'+j,Math.round(6*rand()),Math.round(2*rand()),rand()<.45?'common':'new')).filter(()=>rand()<.8));
    const {selected,stats}=allocate(rows,offers,1.5);
    if(stats.nodes)total++;
    assert.equal(stats.truncated,false);
    assert.deepEqual(grade([...selected.values()]),bruteForce(rows,offers,1.5));
  }
  assert.ok(total>100);
});
test('large ambiguous repair reports a cap and keeps only safe proposals',()=>{
  const rows=Array.from({length:25},(_,j)=>row('p'+j,3*j));
  const offers=rows.map((r,i)=>offer(r,'t'+i,2,5));
  const {selected,stats}=allocate(rows,offers,1);
  assert.equal(stats.truncated,true);
  assert.equal(selected.size,0);
});
