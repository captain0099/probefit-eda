import {loadBoard,loadJSON} from '../../src/files.mjs';
import {MIL} from '../../src/eda.mjs';
import {guard} from '../../src/registration.mjs';

const [source,result]=process.argv.slice(2);
guard(source&&result,'ARGS','node tools/eda/compare-reference.mjs <.epcb2> <native.json>');
const board=loadBoard(source), data=loadJSON(result);
const native=data.value??data;
guard(data.ok!==false&&native.pads?.length,'NATIVE','CLI 未返回焊盘。');
const byID=new Map(native.pads.map(p=>[p.id,p]));
const mismatch={id:0,net:0,layer:0,number:0,angle:0,shape:0,size:0,position:0,hole:0,corner:0};
const layers={1:'top',2:'bottom',12:'both'};
let maxDistanceMm=0, compared=0, bottom=0, round=0, slots=0;
const positionLimitMm=.002;
for(const p of board.pads){
  const q=byID.get(p.uid);
  if(!q){mismatch.id++;continue;}
  byID.delete(p.uid);
  compared++;
  if(p.side==='bottom')bottom++;
  const d=Math.hypot(p.x-q.x*MIL,p.y-q.y*MIL);
  maxDistanceMm=Math.max(maxDistanceMm,d);
  if(!(d<=positionLimitMm))mismatch.position++;
  if(p.net!==q.net)mismatch.net++;
  if(p.side!==layers[q.layer])mismatch.layer++;
  if(p.num!==String(q.num))mismatch.number++;
  const diff=Math.abs((p.angle-q.angle)%180);
  if(!(Math.min(diff,180-diff)<1e-6))mismatch.angle++;
  if(p.shape!==q.pad?.[0])mismatch.shape++;
  if(p.hole?.type==='ROUND')round++;
  if(p.hole?.type==='SLOT')slots++;
  const close=(x,y)=>Math.abs(x-y*MIL)<=positionLimitMm;
  if(p.shape==='RECT'&&!close(p.r,Math.min(q.pad?.[1],q.pad?.[2])*q.pad?.[3]/200))mismatch.corner++;
  if(p.hole?(!p.hole.validShape||p.hole.type!==q.hole?.[0]||!close(p.hole.d,q.hole?.[1])||
    (p.hole.type==='SLOT'&&!close(p.hole.w,q.hole?.[2]))):q.hole!=null)mismatch.hole++;
  if(!['OVAL','RECT','ELLIPSE'].includes(p.shape)||
    !(Math.abs(p.w-q.pad?.[1]*MIL)<=positionLimitMm&&Math.abs(p.h-q.pad?.[2]*MIL)<=positionLimitMm))
    mismatch.size++;
}
mismatch.id+=byID.size;
const ok=board.stats.missing===0&&native.pads.length===compared&&board.stats.pads===compared&&
  Object.values(mismatch).every(x=>x===0);
console.log(JSON.stringify({ok,components:board.stats.components,nets:board.stats.nets,
  traces:board.stats.tracks,vias:board.stats.vias,compared,bottom,round,slots,positionLimitMm,maxDistanceMm,mismatch},null,2));
if(!ok)process.exitCode=1;
