import test from 'node:test';
import assert from 'node:assert/strict';
import {assign} from '../src/matching.mjs';

const offer=(id,target,distance,mode='new')=>({id,target,distance,mode});
test('a contested pad is not stolen by a flexible pin',()=>{
  const actual=assign([offer('a','x',1),offer('a','y',2),offer('b','x',1.1)]);
  assert.equal(actual.get('b').target,'x');
  assert.equal(actual.get('a').target,'y');
});
test('preserve two-revision compatibility before minimizing travel',()=>{
  const a=assign([offer('a','x',1),offer('a','y',6,'common'),offer('b','x',2),offer('b','y',.1)]);
  assert.equal(a.get('a').target,'y');
  assert.equal(a.get('b').target,'x');
});
function score(list){
  return [-list.length,-list.filter(e=>e.mode==='common').length,list.reduce((s,e)=>s+e.distance,0)];
}
function cmp(a,b){return a[0]-b[0]||a[1]-b[1]||a[2]-b[2];}
function exhaustive(groups,chosen=[]){
  if(!groups.length)return score(chosen);
  const [first,...rest]=groups;
  let best=exhaustive(rest,chosen);
  for(const e of first){
    if(chosen.some(c=>c.target===e.target))continue;
    const next=exhaustive(rest,[...chosen,e]);
    if(cmp(next,best)<0)best=next;
  }
  return best;
}
test('100 small sparse conflicts agree with independent exhaustive enumeration',()=>{
  let k=197;
  const random=()=>((k=Math.imul(k,16807)>>>0)/2**32);
  for(let t=0;t<100;t++){
    const groups=Array.from({length:5},(_,i)=>Array.from({length:4},(_,j)=>
      offer('p'+i,'t'+j,Math.floor(random()*100),random()<.4?'common':'new')).filter(()=>random()<.57));
    const selected=[...assign(groups.flat()).values()];
    assert.equal(new Set(selected.map(e=>e.target)).size,selected.length);
    assert.deepEqual(score(selected),exhaustive(groups));
  }
});
