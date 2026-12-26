// Hole fields are in the raw pad frame. Offsets are deliberately not
// converted into world XY. A radial bound is invariant to turns and flips.
const valid=n=>Number.isFinite(n)&&Math.abs(n)<39e6;
const positive=n=>valid(n)&&n>0;
const size=(v,unit)=>valid(v)?v*unit:null;

export function readHole(p,unit,flip){
  const h=p.hole;
  if(h==null||h.width===0&&h.height===0)return null;
  const type=['ROUND','SLOT','RECT','ROUND_RECT'].includes(h.holeType)?h.holeType:'UNKNOWN';
  const w=size(h.width,unit),d=size(h.height,unit);
  const validShape=positive(w)&&positive(d)&&type!=='UNKNOWN'&&
    (type!=='ROUND'||w===d)&&(type!=='SLOT'||w>=d);
  const offsetX=size(p.padOffsetX,unit),offsetY=size(p.padOffsetY,unit);
  const angle=valid(p.relativeAngle)?(flip?-p.relativeAngle:p.relativeAngle):null;
  return {type,w,d,validShape,angle,offsetX,offsetY,
    plated:typeof p.plated==='boolean'?p.plated:null};
}

function copperBound(shape,unit){
  if(!['OVAL','ELLIPSE','RECT'].includes(shape?.padType)||
    !positive(shape.width)||!positive(shape.height))return null;
  return Math.hypot(shape.width,shape.height)*unit/2;
}

// An unknown contact can't receive a probe, but can still veto another
// contact. Bound ALL layers and holes. null is an unbounded veto, also
// after a JSON or HTML round trip (JSON cannot preserve Infinity).
export function obstacleReach(p,hole,unit){
  let span=copperBound(p.defaultPad,unit);
  if(span===null||p.specialPad!=null&&!Array.isArray(p.specialPad))return null;
  for(const item of p.specialPad??[]){
    const layer=copperBound(item?.pad,unit);
    if(layer===null)return null;
    span=Math.max(span,layer);
  }
  if(hole){
    const {type,w,d,offsetX,offsetY,validShape}=hole;
    if(!validShape||offsetX===null||offsetY===null)return null;
    const radius=type==='ROUND'||type==='SLOT'?w/2:Math.hypot(w,d)/2;
    span=Math.max(span,Math.hypot(offsetX,offsetY)+radius);
  }
  return span;
}

export function concentric(h){
  return !!h?.validShape&&h.offsetX===0&&h.offsetY===0;
}

export function nominalRound(p){
  return p.side==='both'&&concentric(p.hole)&&p.hole.type==='ROUND'&&
    p.hole.plated!==null&&!p.unverifiedInstance;
}

export function compareDatum(id,a,b){
  const witness=p=>({key:p.key,uid:p.uid,line:p.line,side:p.side,hole:p.hole??null});
  let message='';
  if(!nominalRound(a)||!nominalRound(b))message='两版都须为同心圆孔，且已知金属化状态';
  else if(a.hole.d!==b.hole.d)message='标称孔径不同';
  else if(a.hole.plated!==b.hole.plated)message='孔壁金属化状态不同';
  return {id,from:witness(a),to:witness(b),message};
}

export function describeHole(h){
  if(!h)return '无孔';
  if(!h.validShape)return '孔形待确认';
  const fmt=n=>String(Number(n.toFixed(8)));
  const shape=({ROUND:'圆孔',SLOT:'槽孔',RECT:'方孔',ROUND_RECT:'圆角方孔'})[h.type];
  return shape+' '+(h.type==='ROUND'?'Ø'+fmt(h.d):fmt(h.w)+' × '+fmt(h.d))+' mm'+
    (h.plated===null?' · 孔壁未知':h.plated?' · PTH':' · NPTH')+
    (concentric(h)?'':h.offsetX===null||h.offsetY===null?' · 偏移未知':
      ' · 局部偏移 ('+fmt(h.offsetX)+', '+fmt(h.offsetY)+') mm');
}