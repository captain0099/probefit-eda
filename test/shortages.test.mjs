import test from 'node:test';
import assert from 'node:assert/strict';
import { assign,shortages } from '../src/matching.mjs';
import { audit } from '../src/audit.mjs';
import { samples } from '../tools/render.mjs';
import { reviewCSV,packageReview } from '../src/exports.mjs';
import { table } from '../src/csv.mjs';
import { checkBrief } from '../src/brief.mjs';

const edge=(id,target,distance=1)=>({id,target,distance,mode:'new'});
const sorted=set=>[...set].sort();

test('a flexible pin sharing the contested pad stays outside the deficient subset',()=>{
  const offers=[edge('a','x'),edge('b','x'),edge('c','x'),edge('c','y',7),
    edge('d','y'),edge('d','z',9),edge('e','other'),edge('f','other'),edge('g','other')];
  const selected=assign(offers);
  const groups=shortages(offers,selected);
  assert.deepEqual(groups.map(g=>[g.pins,g.targets,g.shortfall]),
    [[['a','b'],['x'],1],[['e','f','g'],['other'],2]]);
  assert.deepEqual(shortages([...offers].reverse(),selected),groups);
  assert.equal(groups.flatMap(g=>g.pins).includes('c'),false);
  assert.throws(()=>shortages(offers,new Map()),/augmenting path/);
});

test('pitch conflicts and zero-choice pins are not mislabelled as target contention',()=>{
  const all=[edge('a','X'),edge('b','Y')];
  assert.deepEqual(shortages(all,assign(all),new Map()),[]);
  assert.deepEqual(shortages([],new Map()),[]);
  const shares=[edge('a','X'),edge('b','X')];
  const [g]=shortages(shares,assign(shares),new Map());
  assert.equal(g.shortfall,1);assert.deepEqual(g.assigned,[null]);
});

test('PF-Link TP15/16 share exactly one eligible target in report, sheet and aggregate',()=>{
  const {boards:[a,c],plan}=samples();
  const {report}=packageReview(a,c,audit(a,c,plan));
  const [g]=report.shortages;
  assert.equal(report.shortages.length,1);
  assert.equal(g.net,'GND_S');assert.equal(g.side,'bottom');
  assert.deepEqual(g.pins,['TP15','TP16']);assert.deepEqual(g.targets,['TP15']);
  assert.deepEqual(g.choices,[[0],[0]]);assert.deepEqual(g.assigned,['TP15']);
  const rows=table(reviewCSV(report));
  for(const r of rows.slice(-2)){
    assert.deepEqual([r.shortage_group,r.group_pins,r.group_distinct_pads,r.group_shortfall],['1','2','1','1']);
  }
  assert.equal(rows[6].shortage_group,'');
  const summary=checkBrief(report);
  assert.deepEqual(summary.contention,{groups:1,shortfall:1});
  assert.ok(!JSON.stringify(summary).includes('TP15'));
});

function exhaustiveDeficit(offers){
  const ids=sorted(new Set(offers.map(e=>e.id)));
  let worst=0;
  for(let mask=1;mask<(1<<ids.length);mask++){
    const pins=ids.filter((id,i)=>mask&(1<<i));
    const neighbors=new Set(offers.filter(e=>pins.includes(e.id)).map(e=>e.target));
    worst=Math.max(worst,pins.length-neighbors.size);
  }
  return worst;
}

test('all 4096 four-by-three candidate graphs: disjoint witnesses and exact Hall deficit by independent subset search',()=>{
  for(let mask=0;mask<4096;mask++){
    const offers=[];
    for(let i=0;i<4;i++)for(let j=0;j<3;j++)if(mask&(1<<(3*i+j)))
      offers.push(edge('N'+i,'T'+j,(i+2*j)%5));
    const matched=assign(offers);
    const groups=shortages(offers,matched);
    const proof=groups.reduce((n,g)=>n+g.shortfall,0);
    assert.equal(proof,exhaustiveDeficit(offers));
    assert.equal(proof,new Set(offers.map(e=>e.id)).size-matched.size);
    for(const key of ['pins','targets']){
      const keys=groups.flatMap(g=>g[key]);
      assert.equal(keys.length,new Set(keys).size);
    }
    for(const g of groups){
      assert.ok(g.shortfall>0);
      assert.equal(g.shortfall,g.pins.length-g.targets.length);
      const related=offers.filter(e=>g.pins.includes(e.id));
      assert.deepEqual(g.targets,sorted(new Set(related.map(e=>e.target))));
      for(const [i,id] of g.pins.entries()){
        const options=offers.filter(e=>e.id===id).map(e=>e.target).sort();
        assert.deepEqual(g.choices[i].map(j=>g.targets[j]),options);
      }
    }
  }
});

test('reach screening distinguishes no candidate at 2.02 mm from one shared target at 2.0272 mm',()=>{
  const {boards:[a,c],plan}=samples();
  const run=maxMoveMm=>audit(a,c,{...plan,maxMoveMm});
  const short=run(2.02);
  assert.equal(short.shortages.length,0);
  for(const r of short.rows.slice(-2)){
    assert.equal(r.screen.beyondTravel,1);
    assert.equal(r.candidates,0);
    assert.ok(Math.abs(r.screen.closest.travelMm-2.0272)<1e-8);
    assert.ok(Math.abs(r.screen.closest.extraMm-.0072)<1e-8);
    assert.match(r.note,/0\.0072 mm/);
  }
  const crowded=run(2.0272);
  assert.equal(crowded.shortages.length,1);
  assert.deepEqual(crowded.rows.slice(-2).map(r=>r.screen.offered),[1,1]);
  assert.equal(crowded.rows[6].screen.tooSmall,1);
  assert.match(crowded.rows[6].note,/0\.0714/);
  const step=run(2.03);
  for(const scenario of [short,crowded,step,run(6)])for(const r of scenario.rows){
    const f=r.screen;
    if(!f)continue;
    assert.equal(f.total,f.reserved+f.unknown+f.tooSmall+f.beyondTravel+f.noLanding+f.offered);
    assert.equal(f.offered,r.candidates);
  }
});
