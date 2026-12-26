// Independent check for the PF-Link A/E lesson ONLY. No imports from
// the app, no engine-reported transforms or envelopes. Equal clearances
// and identical hole positions are essential to this second derivation.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const read=path=>readFileSync(new URL('../../examples/'+path,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const native=JSON.parse(read('PF-Link/evidence/readback.json'));
const M=.0254,diameter=2.70,other=.10,gap=(110*M-diameter)/2,need=.20+other;
const count=8192;
const normals=Array.from({length:count},(_,i)=>{
  const t=i*2*Math.PI/count;
  return [Math.cos(t),Math.sin(t)];
});
const ids=Array.from({length:16},(_,i)=>'TP'+String(i+1).padStart(2,'0'));
const keys=['H1','H2','H3','H4'];
const point=q=>({x:q.x*M,y:q.y*M});

// Confirm units and identities from two sources: the native API and
// these two raw, standalone PCB files. This is not a general parser.
function load(name){
  const pads=native.results.find(b=>b.name===name).pads;
  const result=new Map();
  const raw=read('PF-Link/pcb/'+name+'.epcb2').split('\n')
    .filter(s=>s.startsWith('{"type":"PAD",')).map(s=>s.slice(0,-1).split('||').map(v=>JSON.parse(v)));
  for(const n of [...keys,...ids]){
    const list=pads.filter(p=>p.n===n);
    assert.equal(list.length,1);
    const q=list[0];
    const hits=raw.filter(([header])=>header.id===q.id);
    assert.equal(hits.length,1);
    const p=hits[0][1];
    assert.deepEqual([p.num,p.centerX,p.centerY,p.layerId,p.netName,p.padAngle],[n,q.x,q.y,q.layer,q.net,q.angle]);
    assert.deepEqual([p.padOffsetX,p.padOffsetY,p.specialPad],[0,0,[]]);
    if(n.startsWith('H')){
      assert.deepEqual(q.hole,['ROUND',110]);
      assert.deepEqual([p.plated,p.hole.holeType,p.hole.width,p.hole.height,p.layerId],[false,'ROUND',110,110,12]);
    }else{
      assert.equal(q.type,1);assert.ok([1,2].includes(q.layer));
      assert.equal(p.padType,'TEST');assert.equal(p.hole,null);
      assert.equal(q.layer===1?p.topSolderExpansion:p.bottomSolderExpansion,2);
      const {padType,width,height,radius}=p.defaultPad;
      assert.deepEqual(q.shape,radius===undefined?[padType,width,height]:[padType,width,height,radius]);
    }
    result.set(n,q);
  }
  return result;
}
const boards=['A_Base','E_Overlap'].map(load);
for(const k of keys)assert.deepEqual(point(boards[0].get(k)),point(boards[1].get(k)));

// The controlled fixture has simple, non-quoted fields and no commas
// in names. This archive keeps a second copy in reverse order.
function table(csv){
  const [head,...lines]=csv.replace(/^[\uFEFF]/,'').replace(/\r/g,'').trim().split('\n');
  assert.equal(head,'id,net,x_mm,y_mm,side,radius_mm,pad');assert.equal(lines.length,16);
  const pins=lines.map(line=>{
    const values=line.split(',');
    assert.equal(values.length,7);
    const [id,net,x,y,side,radius,pad]=values;
    assert.ok(ids.includes(id));assert.equal(id,pad);assert.equal(Number(radius),.2);
    assert.ok([x,y].every(v=>/^\d+(?:\.\d{1,6})?$/.test(v)));
    for(const board of boards){
      const q=board.get(id);
      assert.equal(net,q.net);assert.equal(side,q.layer===1?'top':'bottom');
    }
    return {id,x:Number(x),y:Number(y)};
  }).sort((a,b)=>a.id<b.id?-1:a.id===b.id?0:1);
  assert.deepEqual(pins.map(p=>p.id),ids);
  return pins;
}

function proveTarget(p,q,a,b){
  const L=Math.hypot(a.x-b.x,a.y-b.y);
  assert.ok(L>gap);
  const ex=(b.x-a.x)/L,ey=(b.y-a.y)/L;
  const vx=(a.y+b.y-2*p.y)/L,vy=(2*p.x-a.x-b.x)/L;
  // In the frame turned through HALF the seating angle, an image is
  // t + u*v. The opposite dowel offsets are +/- u times the baseline
  // normal. Thus tx^2+(|ty|+|u|)^2 <= gap^2 in baseline coordinates.
  // Split the diamond at each fixed tx into its four vertices.
  const maxShift=gap*Math.sqrt(1+vx*vx+vy*vy);
  const backRotation=2*Math.sin(Math.asin(gap/L)/2)*maxShift;
  const [type,w,h,c]=q.shape;
  assert.ok(['ELLIPSE','RECT','OVAL'].includes(type));
  if(type==='ELLIPSE')assert.equal(w,h);
  const rad=M*Math.min(w,h)*(type==='RECT'?c/200:.5);
  const ax=M*w/2-rad,ay=M*h/2-rad;
  const cs=Math.cos(q.angle*Math.PI/180),sn=Math.sin(q.angle*Math.PI/180);
  const dx=p.x-q.x*M,dy=p.y-q.y*M;
  let bound=Infinity;
  for(const [x,y] of normals){
    const face=ax*Math.abs(cs*x+sn*y)+ay*Math.abs(cs*y-sn*x)+rad;
    const play=gap*Math.max(1,Math.hypot(ex*x+ey*y,vx*x+vy*y));
    bound=Math.min(bound,face-dx*x-dy*y-play-need);
  }
  // Every direction is within pi/count of a tested normal. A support
  // function of a set within radius R is R-Lipschitz on the unit circle.
  const between=(Math.hypot(ax,ay)+Math.hypot(dx,dy)+maxShift)*Math.PI/count;
  return bound-backRotation-between-1e-9;
}

// Deliberately choose different numbers from the optimizer: rotate about
// the midpoint by 0.0015 rad, then translate exactly 30 um in X.
function disprove(p,q,a,b,sign){
  assert.equal(p.id,'TP01');assert.deepEqual(q.shape,['ELLIPSE',64,64]);
  const m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  const angle=sign*.0015,tx=-sign*.03,c=Math.cos(angle),s=Math.sin(angle);
  const move=r=>({x:m.x+c*(r.x-m.x)-s*(r.y-m.y)+tx,y:m.y+s*(r.x-m.x)+c*(r.y-m.y)});
  const dist=(x,y)=>Math.hypot(x.x-y.x,x.y-y.y);
  const pin=move(p);
  const slack=[a,b].map(h=>gap-dist(h,move(h)));
  const margin=32*M-need-dist(pin,point(q));
  assert.ok(slack.every(t=>t>.0017)&&margin<-.0157);
  const rounded=x=>Number(x.toFixed(9));
  return {angleRad:angle,translationXmm:tx,pointMm:[pin.x,pin.y].map(rounded),
    slackMm:slack.map(rounded),marginMm:rounded(margin)};
}

const original=read('delivery/ordered-backwards.csv');
export function proveLesson(csv=original){
  const pins=table(csv);
  assert.deepEqual(pins,table(original));
  const results=[];
  for(let i=0;i<3;i++)for(let j=i+1;j<4;j++){
    const pair=[keys[i],keys[j]],a=point(boards[0].get(pair[0])),b=point(boards[0].get(pair[1]));
    let minimum=Infinity,covered=0;
    const outside=[];
    for(const [k,board] of boards.entries())for(const p of pins){
      const q=board.get(p.id);
      const value=proveTarget(p,q,a,b);
      if(value>0){minimum=Math.min(minimum,value);covered++;}
      else{
        // An inconclusive bound by itself would prove nothing.
        assert.ok(i===0&&j===1&&p.id==='TP01');
        outside.push({board:k?'E_Overlap':'A_Base',id:p.id,...disprove(p,q,a,b,k?1:-1)});
      }
    }
    assert.equal(outside.length,i===0&&j===1?2:0);
    results.push({pair,covered,outside,lowerForCoveredMm:Math.floor(minimum*1e8)/1e8});
  }
  return {scope:'PF-Link A/E, 16 fixed contact disks, identical round holes',diameterMm:diameter,
    otherMm:other,directions:count,checks:results.length*2*pins.length,results};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const csv=process.argv[2]?readFileSync(process.argv[2],'utf8'):undefined;
  console.log(JSON.stringify(proveLesson(csv),null,2));
}
