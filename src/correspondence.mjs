import { register, distance, guard, InputError } from './registration.mjs';
import { nominalRound } from './holes.mjs';

// Two endpoint errors bound any change of baseline length, regardless of
// translation and rotation. Match the acceptance epsilon in register().
// Leave extra room for subtraction at the allowed coordinate extremes.
const incompatible = (difference, limit) => difference > 2 * (limit + 1e-9) + 4e-9;

export function pairConflicts(fit){
  const {residuals:r,limit}=fit;
  const edges=[];
  for(let i=0;i<r.length;i++)for(let j=0;j<i;j++){
    const oldMm=distance(r[j].from,r[i].from),newMm=distance(r[j].to,r[i].to);
    const deltaMm=Math.abs(newMm-oldMm);
    if(incompatible(deltaMm,limit))edges.push({
      ids:[r[j].id,r[i].id],oldMm,newMm,deltaMm,lowerBoundMm:deltaMm/2
    });
  }
  edges.sort((a,b)=>b.deltaMm-a.deltaMm);
  // A common endpoint is a place to inspect, never a license to omit it.
  const shared=edges.length?edges[0].ids.filter(id=>edges.every(e=>e.ids.includes(id))):[];
  return {edges,shared};
}

function mounts(board,side){
  guard(Array.isArray(board?.pads)&&!board.missing?.length,'MOUNT_SOURCE',
    side+' 缺少焊盘数据或内嵌封装，请先补齐工程。');
  const list=[],keys=new Set();
  for(const p of board.pads){
    if(!p.hole||p.hole.plated===true)continue;
    guard(p.hole.plated===false&&nominalRound(p)&&p.hole.d>0&&Number.isFinite(p.hole.d),
      'MOUNT_SHAPE',side+' 的 '+p.key+' 孔壁状态、孔形、偏移或封装待核对。请手动指定基准。');
    guard(typeof p.key==='string'&&p.key.trim()&&!/[\u0000-\u001f\u007f]/u.test(p.key)&&!keys.has(p.key),
      'MOUNT_KEY',side+' 含空白、控制字符或重复的孔号，请先核对焊盘键。');
    keys.add(p.key);
    list.push({key:p.key,x:p.x,y:p.y,d:p.hole.d});
  }
  guard(list.length>=3&&list.length<=12,'MOUNT_COUNT',
    side+' 有 '+list.length+' 个非金属化孔。孔距试配需要每版各 3 至 12 个，请手动选点。');
  return list;
}

function datum(u,v){
  return {id:u.key===v.key?u.key:u.key+' → '+v.key,from:u,to:v};
}

// Exhaustive bijections of the complete NPTH pad sets, never just the best
// triangle. Hole numbers identify input rows only. Do not use their spelling,
// primitive IDs, nets or eventual KEEP counts to rank possible orientations.
export function pairHoles(a,b,{limit=0.05,anchor=null}={}){
  guard(Number.isFinite(limit)&&limit>=0&&limit<=1000,'DATUM_LIMIT','请把配准残差上限设为 0 至 1000 mm。');
  const from=mounts(a,'旧板 A'),to=mounts(b,'新版 B');
  const n=from.length;
  guard(n===to.length,'MOUNT_COUNT','两版非金属化孔数量不同。旧板 '+n+' 个，新版 '+to.length+' 个，不会自动略去多出的孔。');
  const diameters=rows=>rows.map(p=>p.d).sort((x,y)=>x-y);
  const db=diameters(to);
  guard(diameters(from).every((d,i)=>d===db[i]),'MOUNT_DIAMETER','两版非金属化孔的标称孔径或各规格数量不同。请先核对孔表。');
  if(anchor!==null)guard(Array.isArray(anchor)&&anchor.length===2&&
    from.some(p=>p.key===anchor[0])&&to.some(p=>p.key===anchor[1]),
    'MOUNT_ANCHOR','参照孔须是两版各一个现有的非金属化圆孔。');
  // Any order of A in a proposal is the same as the input. B can be
  // permuted; don't pre-judge the longest baseline in B when lengths tie.
  register(from.map(p=>datum(p,p)),limit);
  for(const v of to)guard(Number.isFinite(v.x)&&Math.abs(v.x)<=1e6&&Number.isFinite(v.y)&&Math.abs(v.y)<=1e6,
    'DATUM_MISSING','新版存在无效的定位孔坐标。');
  const distances=rows=>rows.map(p=>rows.map(q=>distance(p,q)));
  const da=distances(from),dz=distances(to);
  const slots=from.map(p=>to.flatMap((q,k)=>p.d===q.d&&
    (!anchor||((p.key===anchor[0])===(q.key===anchor[1])))?[k]:[]));
  const assigned=Array(n).fill(-1),taken=Array(n).fill(false),solutions=[];
  let visited=0;
  function visit(depth){
    guard(++visited<=40000&&solutions.length<=32,'MOUNT_BUDGET',
      '孔阵组合过多，未完成穷举。请核对公差、指定参照孔或手动配对。');
    if(depth===n){
      const pairs=from.map((p,i)=>datum(p,to[assigned[i]]));
      let fit;
      try{fit=register(pairs,limit);}catch(e){
        if(e instanceof InputError&&['DATUM_MIRROR','DATUM_RESIDUAL','DATUM_DEGENERATE','DATUM_DUPLICATE','DATUM_ID'].includes(e.code))return;
        throw e;
      }
      const {angle,tx,ty,max}=fit;
      guard(solutions.length<32,'MOUNT_BUDGET','超过 32 组可行配对，请指定参照孔或手动配对。');
      solutions.push({datums:pairs.map(p=>[p.from.key,p.to.key]),angle,tx,ty,max});
      return;
    }
    let index,choices;
    for(let i=0;i<n;i++){
      if(assigned[i]!==-1)continue;
      const remaining=slots[i].filter(k=>!taken[k]&&assigned.every((l,j)=>
        l===-1||!incompatible(Math.abs(da[i][j]-dz[k][l]),limit)));
      if(!remaining.length)return;
      if(!choices||remaining.length<choices.length){index=i;choices=remaining;}
    }
    for(const k of choices){
      assigned[index]=k;taken[k]=true;
      visit(depth+1);
      assigned[index]=-1;taken[k]=false;
    }
  }
  visit(0);
  const draft=anchor&&solutions.length===1?{datums:solutions[0].datums,requireRoundHoles:true,datumLimitMm:limit}:null;
  return {from,to,limit,anchor,solutions,draft};
}
