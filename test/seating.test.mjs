import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadBoard, loadJSON } from '../src/files.mjs';
import { parseProbes } from '../src/csv.mjs';
import { Script } from 'node:vm';
import { proveLesson } from '../tools/eda/seat-proof.mjs';
import { render } from '../tools/render.mjs';
import { checkSeating, seatChoices, seatWindow, assessSeat, globalEnvelope, seatTravel, referenceSeat } from '../src/seating.mjs';
import { execute } from '../tools/check-seating.mjs';

const board=k=>loadBoard('examples/PF-Link',k);
const A=board('A_Base'),E=board('E_Overlap'),plan=loadJSON('examples/plan.json');
const spec={keys:['H1','H2'],diametersMm:[2.7,2.7],otherMm:.1};
const examine=(options=spec,next=E,recipe=plan)=>checkSeating(A,next,recipe,null,options);
const near=(x,y,eps=1e-8)=>assert.ok(Math.abs(x-y)<eps,x+' vs '+y);
const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const circle=(x,y,r)=>({x,y,w:r*2,h:r*2,r,inset:0,angle:0});
const simple=(g1,g2,d=10)=>seatWindow([{x:0,y:0},{x:10,y:0}],
  [{x:0,y:0,gapMm:g1},{x:d,y:0,gapMm:g2}]);
const raw=readFileSync('examples/delivery/ordered-backwards.csv','utf8');

// Reconstruct the motion from the two returned seat positions alone.
// Neither the production transform nor the production clearance is used.
function verifyWitness(w,pin,r,target){
  const v=r.witness;
  assert.equal(r.state,'OUTSIDE');
  assert.ok(v);
  const [a,b]=w.dowels,[p,q]=v.seats;
  near(dist(p,q),dist(a,b));
  const rot=Math.atan2(q.y-p.y,q.x-p.x)-Math.atan2(b.y-a.y,b.x-a.x);
  const x=pin.fixture.x-a.x,y=pin.fixture.y-a.y;
  const actual={x:p.x+x*Math.cos(rot)-y*Math.sin(rot),y:p.y+x*Math.sin(rot)+y*Math.cos(rot)};
  near(actual.x,v.point.x);near(actual.y,v.point.y);
  for(const [i,seat] of v.seats.entries()){
    const h=w.holes[i];
    const left=h.diameterMm/2-w.dowels[i].diameterMm/2-dist(seat,h);
    assert.ok(left>=-1e-8);
    near(left,seat.slackMm);
  }
  assert.equal(target.w,target.h);
  near(dist(actual,target)+r.requiredMm+v.marginMm,target.w/2-target.inset);
  assert.ok(v.marginMm<0);
}

test('with a fixed, replayed 16-needle table, one rigid placement fits both holes and misses TP01',()=>{
  const r=examine(),row=r.rows.find(p=>p.id==='TP01');
  assert.equal(r.state,'OUTSIDE');
  assert.deepEqual(r.counts,{covered:15,outside:1,review:0});
  for(const p of parseProbes(raw)){
    const other=r.rows.find(e=>e.id===p.id);
    assert.deepEqual(other.fixture,{x:p.x,y:p.y});
    assert.equal(other.radiusMm,p.radius);
  }
  near(row.next.requiredMm,.3);
  near(row.next.witness.marginMm,-.009600020067);
  for(const [key,pcb] of [['old',A],['next',E]]){
    const target=pcb.pads.find(p=>p.key==='TP01');
    verifyWitness(r.windows[key],row,row[key],target);
    assert.ok(row[key].witness.seats.every(p=>p.slackMm>.003));
  }
  assert.ok(row.old.witness.relativeDeg*row.next.witness.relativeDeg<0);
});

test('the diagonal covers both boards, including a bottom-side point, without moving any needle',()=>{
  const anchored=examine(),diagonal=examine({...spec,keys:['H2','H3']});
  assert.equal(diagonal.state,'COVERED');
  assert.deepEqual(diagonal.counts,{covered:16,outside:0,review:0});
  assert.deepEqual(anchored.rows.map(p=>p.fixture),diagonal.rows.map(p=>p.fixture));
  assert.ok(diagonal.rows.some(p=>p.next.side==='bottom'));
  for(const p of diagonal.rows)for(const r of [p.old,p.next])assert.ok(r.lowerMm>.00859);
  near(diagonal.rows[0].next.lowerMm,.00859595,2e-8);
  const opposite=examine({...spec,keys:['H1','H4']});
  const side=opposite.rows[0].next;
  assert.equal(side.state,'COVERED');
  assert.equal(side.basis,'INTERVALS');
  assert.ok(side.testedIntervals>1);
  assert.ok(side.quickDisk.radiusMm>.0556&&side.lowerMm>0);
});

test('absolute angle is independent of in-plane play; rotated and renamed datums keep their identities',()=>{
  const r=examine(spec,board('B_Frame'));
  assert.equal(r.state,'COVERED');
  near(r.windows.next.baseAngleDeg,90);
  near(r.windows.next.limitDeg,r.windows.old.limitDeg);
  const other=loadBoard('examples/mount-check/B_Renamed.epcb2');
  const recipe=loadJSON('examples/mount-check/plan.json');
  const renamed=examine(spec,other,recipe);
  assert.deepEqual(renamed.spec.nextKeys,recipe.datums.slice(0,2).map(k=>k[1]));
  assert.deepEqual(seatChoices(A,other,recipe).map(e=>e.next),recipe.datums.map(k=>k[1]));
  assert.equal(renamed.state,'COVERED');
});

test('a distinct remaining radial budget is explicit and never added to the original tolerance twice',()=>{
  const snug=examine({...spec,diametersMm:[2.794,2.794]});
  assert.equal(snug.state,'COVERED');
  near(snug.windows.next.limit,0);
  near(snug.rows[0].next.lowerMm,.0556,2e-8);
  const zero=examine({...spec,otherMm:0});
  near(zero.rows[0].next.requiredMm,.2);
  assert.equal(zero.state,'COVERED');
  assert.equal(examine({...spec,diametersMm:[2.68,2.68]}).state,'OUTSIDE');
});

test('pin diameter, baseline spacing and a precision tie have separate outcomes',()=>{
  const r=examine({...spec,diametersMm:[2.8,2.7]});
  assert.equal(r.state,'NO_FIT');
  assert.equal(r.windows.old.reason,'DIAMETER');
  assert.deepEqual(r.rows,[]);
  assert.equal(simple(.02,.03,10.051).reason,'SPAN');
  assert.equal(simple(.02,.03,9.949).reason,'SPAN');
  assert.equal(simple(.0625,.0625,10.125).limit,0);
  assert.equal(simple(.01,.02,10.030000000001).fits,null);
  const touch=assessSeat(simple(0,0),{x:5,y:0},circle(5,0,.3),.3);
  assert.equal(touch.state,'REVIEW');
  assert.equal(touch.basis,'PRECISION');
  const limited=assessSeat(simple(.08,.03),{x:5,y:20},circle(5,20,.34),.3,0);
  assert.equal(limited.state,'REVIEW');
  assert.equal(limited.basis,'LIMIT');
});

test('reject unpaired, plated, malformed, duplicate and incomplete inputs without guessing a seat',()=>{
  for(const [part,code] of [[{keys:['H1','H1']},'SEAT_KEYS'],[{keys:['TP01','H1']},'SEAT_DATUM'],
    [{keys:['H9','H2']},'SEAT_DATUM'],[{diametersMm:[0,1]},'SEAT_DIAMETER'],
    [{diametersMm:[1,Infinity]},'SEAT_DIAMETER'],[{otherMm:undefined},'SEAT_OTHER'],
    [{otherMm:-.01},'SEAT_OTHER'],[{otherTolerance:0},'SEAT_SPEC']])
    assert.throws(()=>examine({...spec,...part}),{code});
  const changed={...E,pads:E.pads.map(p=>p.key==='H1'?{...p,hole:{...p.hole,plated:true}}:p)};
  assert.equal(seatChoices(A,changed,plan).some(x=>x.key==='H1'),false);
  assert.throws(()=>examine(spec,board('C_ECO')),{code:'SEAT_BASE'});
  assert.throws(()=>examine(spec,board('D_Datum')),{code:'DATUM_RESIDUAL'});
  assert.throws(()=>examine(spec,E,{...plan,toleranceMm:.16}),{code:'SEAT_BASE'});
});


test('independent rotations and a grid of translations never violate the reported lower bound',()=>{
  // Sample translations directly in hole 1. Filter by the other hole.
  // Do not use the enclosure or its branch-and-bound to generate samples.
  let checks=0,unequal=0,both=0;
  for(const [g1,g2,d] of [[.08,.08,10],[.09,.04,10.05],[.05,.03,9.98],[.07,.11,10.1]]){
    const w=simple(g1,g2,d);
    for(const [px,py] of [[7,0],[.8,13],[-7,-8],[16,2]]){
      const p={x:px,y:py};
      const ell=globalEnvelope(w,p);
      const specs=[.25,.31,.42,.5].map(r=>{
        const pad=circle(px+.042,py-.03,r);
        return {pad,res:assessSeat(w,p,pad,.2)};
      });
      const box={...circle(px+.06,py+.01,.15),w:.9,h:.78,angle:28};
      const rbox=assessSeat(w,p,box,.2);
      for(let k=-44;k<=44;k++){
        const theta=k*.0005,c=Math.cos(theta),s=Math.sin(theta);
        for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
          const tx=g1*i/8,ty=g1*j/8;
          if(i*i+j*j>64||Math.hypot(tx+10*c-d,ty+10*s)>g2)continue;
          assert.ok(Math.abs(theta)<=w.limit+1e-10);
          const q={x:c*px-s*py+tx,y:s*px+c*py+ty};
          assert.ok(dist(q,ell.center)<=ell.radiusMm+1e-8);
          for(const {res,pad} of specs){
            const actual=pad.r-.2-dist(q,pad);
            assert.ok(actual>=res.lowerMm-1e-9);
            if(res.state==='COVERED')assert.ok(actual>0);
          }
          // Independent supporting-line test of a rotated rounded rectangle.
          // The support radius is the inner box projection, plus corner radius.
          for(let n=0;n<20;n++){
            const phi=(360*n/20+box.angle)*Math.PI/180,angle=2*Math.PI*n/20;
            const side=(box.w/2-box.r)*Math.abs(Math.cos(angle))+(box.h/2-box.r)*Math.abs(Math.sin(angle))+box.r;
            const projected=(q.x-box.x)*Math.cos(phi)+(q.y-box.y)*Math.sin(phi);
            assert.ok(side-projected-.2>=rbox.lowerMm-1e-9);
          }
          checks++;if(g1!==g2)unequal++;if(tx!==0&&ty!==0&&theta!==0)both++;
        }
      }
    }
  }
  assert.ok(checks>30000&&unequal>15000&&both>10000);
});

test('a needle outside the line of centres and an offset oval can furnish explicit counterexamples',()=>{
  const w=simple(.08,.08);
  const p={x:3,y:16};
  const pad={x:3,y:16,w:.47,h:1.9,r:.235,inset:0,angle:20};
  const q=assessSeat(w,p,pad,.16);
  assert.equal(q.state,'OUTSIDE');
  const {point}=q.witness;
  const x=(point.x-3)*Math.cos(Math.PI/9)+(point.y-16)*Math.sin(Math.PI/9);
  assert.ok(Math.abs(x)+.16>.235);
  assert.ok(q.witness.seats.every(s=>s.slackMm>=-1e-8));
});

test('CLI uses explicit units and unique files, and never treats a held decision as coverage',()=>{
  const start=['examples/PF-Link','--from','A_Base','--to','E_Overlap','--plan','examples/plan.json'];
  const args=[...start,'--first','H1','--second','H2','--d1','2.70','--d2','2.70','--other-mm','.10'];
  const alt=[...args];alt[alt.indexOf('H1')]='H3';
  assert.equal(execute(args).code,3);
  assert.equal(execute(alt).code,0);
  assert.match(execute(args).output,/有越界姿态 1/);
  assert.throws(()=>execute(args.slice(0,-2)),{code:'ARGS'});
  assert.throws(()=>execute([...args,'--d1','2.69']),{code:'ARGS'});
  for(const value of ['','NaN','100 mil','-0.7','0.1e1','[]'])
    assert.throws(()=>execute([...args.slice(0,-1),value]));
  const dir=mkdtempSync(join(tmpdir(),'probefit-seat-')),out=join(dir,'test.json');
  try{
    const r=execute([...args,'--json','--out',out]);
    assert.deepEqual(JSON.parse(r.output),examine());
    assert.equal(readFileSync(out,'utf8'),r.output+'\n');
    assert.throws(()=>execute([...alt,'--out',out]),{code:'EEXIST'});
    assert.equal(readFileSync(out,'utf8'),r.output+'\n');
  }finally{unlinkSync(out);rmdirSync(dir);}
});

test('every replay step remains rigid and both pins stay seated, also for unequal spans or pure translation',()=>{
  const cases=[];
  for(const diameter of [2.70,2.68]){
    const r=examine({...spec,diametersMm:[diameter,diameter]});
    for(const k of ['old','next'])cases.push([r.windows[k],r.rows[0][k].witness]);
  }
  const w=simple(.08,.09,10.04);
  const detail=assessSeat(w,{x:5,y:25},circle(5,25,.36),.2);
  assert.equal(detail.state,'OUTSIDE');
  cases.push([w,detail.witness]);
  for(const [window,v] of cases){
    assert.throws(()=>seatTravel(window,v,-.1),{code:'SEAT_TRAVEL'});
    assert.throws(()=>seatTravel(window,v,1.01),{code:'SEAT_TRAVEL'});
    for(let i=0;i<=100;i++){
      const s=seatTravel(window,v,i/100);
      const [a,b]=s.seats;
      near(dist(a,b),window.spanMm);
      near(s.transform.c**2+s.transform.s**2,1);
      assert.ok([a,b].every((p,k)=>dist(p,window.holes[k])<=window.holes[k].gapMm+1e-9));
      if(i===100)assert.deepEqual(s.transform,v.transform);
      if(!i)near(s.relativeDeg,0);
    }
  }
});

test('each reference pose has parallel baselines and shares the mismatch within the available gaps',()=>{
  for(const w of [simple(.05,.11,9.87),simple(.05,.11,10.155),simple(.1,0,10.05),simple(0,0),
    examine(spec,board('B_Frame')).windows.next,examine({...spec,keys:['H2','H3']}).windows.next]){
    const r=referenceSeat(w),[a,b]=r.seats;
    near(dist(a,b),w.spanMm);
    assert.ok(w.coverLimit>=w.limit&&r.seats.every(p=>p.slackMm>=-1e-10));
    const [first,second]=w.holes;
    near((a.x-b.x)*(first.y-second.y),(a.y-b.y)*(first.x-second.x));
    near(first.gapMm*dist(b,second),second.gapMm*dist(a,first));
  }
  assert.throws(()=>referenceSeat(simple(.01,.01,10.1)),{code:'SEAT_FRAME'});
  assert.equal(simple(-1e-12,.04).fits,null);
});

test('all 192 assigned contacts agree with the independent half-angle support proof and separate misses',()=>{
  const proof=proveLesson();
  assert.equal(proof.checks,192);
  let comparisons=0;
  for(const result of proof.results){
    const keys=result.pair;
    const normal=examine({...spec,keys});
    const reverse=examine({...spec,keys:keys.slice().reverse()});
    assert.deepEqual(reverse.counts,normal.counts);
    const misses=new Set(result.outside.map(x=>x.board+'/'+x.id));
    let safe=0;
    for(const [board,side] of [['A_Base','old'],['E_Overlap','next']])for(const row of normal.rows){
      const miss=misses.has(board+'/'+row.id);
      assert.equal(row[side].state,miss?'OUTSIDE':'COVERED');
      if(miss)assert.ok(row[side].witness.seats.every(s=>s.slackMm>=0));
      else safe++;
      comparisons++;
    }
    assert.equal(safe,result.covered);
    assert.ok(result.lowerForCoveredMm>.002);
  }
  assert.equal(comparisons,proof.checks);
  assert.deepEqual(proof.results.map(r=>r.covered),[30,32,32,32,32,32]);
  assert.ok(proof.results[0].outside.every(p=>p.marginMm<-.0157&&Math.min(...p.slackMm)>.0017));
  for(const [old,newText] of [['UART_TX','GND'],['8.0772','8.0773'],['bottom','top'],['0.2,TP01','0.1,TP01']])
    assert.throws(()=>proveLesson(raw.replace(old,newText)));
});

test('the offline bundle checks the same fixed table and does not interpolate markup into diagrams',()=>{
  const html=render(),boot=html.match(/<script id="boot">([\s\S]*?)<\/script>/)[1];
  const core=boot.split('const $=id=>document.getElementById(id);')[0];
  const run=(a,b,plan,input)=>JSON.parse(new Script(core+'\nJSON.stringify(PF.seating.checkSeating(a,b,plan,null,input))')
    .runInNewContext({a,b,plan,input},{timeout:5000}));
  for(const input of [spec,{...spec,keys:['H2','H3']},{...spec,diametersMm:[2.8,2.7]}]){
    const result=run(A,E,plan,input);
    assert.deepEqual(result,JSON.parse(JSON.stringify(examine(input))));
  }
  for(const token of ["|delivery|mask|seating)",'openSeating(true)','试算两销装夹','seat-zoom','esc(label)','esc(row.net)','esc(note)'])assert.ok(boot.includes(token));
  assert.match(boot,/key==='seat'\)&&\(!fixture\|\|replaySource\)/);
});
