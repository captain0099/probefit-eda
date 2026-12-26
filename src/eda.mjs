import { guard, radians } from './registration.mjs';
import { readHole, obstacleReach } from './holes.mjs';

export const MIL = 0.0254;
export const MAX_FILE = 96 * 1024 * 1024;
const wanted = new Set(['ATTR','COMPONENT','PAD','PAD_NET','META','LAYER','CANVAS','LINE','VIA','POLY','ARC','STRING','FILL']);
const mm = n => n * MIL;
const validCoord = n => Number.isFinite(n) && Math.abs(n)<39e6;

function decodeRecord(line, no) {
  // The header id itself can be a JSON array string. Only split between
  // complete objects, never on delimiters in free text (net names, attrs).
  let split = line.indexOf('||'), h;
  while (split >= 0) {
    try { h=JSON.parse(line.slice(0,split)); break; } catch { split=line.indexOf('||',split+2); }
  }
  guard(h && typeof h.type==='string' && Number.isSafeInteger(h.ticket) && h.ticket>=0,
    'EDA_HEADER','第 '+no+' 行不是有效的嘉立创 EDA 记录头或 ticket 无效。',{line:no});
  const body=line.slice(split+2).trim().replace(/\|$/,'');
  let data = null;
  if(body && body!=='""') {
    try {data=JSON.parse(body);} catch {
      guard(false,'EDA_BODY','第 '+no+' 行的数据不完整，请先在 EDA 保存工程，再复制整个目录。',{line:no});
    }
  }
  return {type:h.type, id:h.id, ticket:h.ticket, data, no};
}

function readDocuments(text) {
  guard(typeof text==='string' && text.length<=MAX_FILE,'EDA_SIZE','只支持 96 MiB 以内的 PCB 文本。');
  const docs = new Map();
  let doc, client='', count=0, tombstones=0, stale=0, no=0;
  for (const raw of text.split(/\r?\n/)) {
    no++;
    const line=raw.trim();
    if (!line) continue;
    const record=decodeRecord(line,no);
    const {type,id,data,ticket}=record;
    count++;
    if (type==='DOCHEAD' || type==='DOCTYPE') {
      guard(data?.docType && typeof data.uuid==='string','EDA_DOC','第 '+no+' 行文档头缺少类型或 UUID。');
      client=String(data.client??'');
      const key=data.docType+':'+data.uuid;
      if(!docs.has(key))docs.set(key,{type:data.docType,id:data.uuid,items:new Map(),deleted:false});
      doc=docs.get(key);
      continue;
    }
    guard(doc,'EDA_DOC','PCB 源文件必须以 DOCHEAD 开始，请选择 .epcb2 文件。',{line:no});
    if(type==='DELETE_DOC'){doc.deleted=true;continue;}
    if(!['FOOTPRINT','PCB'].includes(doc.type) || !wanted.has(type))continue;
    guard(id!==undefined && id!==null,'EDA_ID','第 '+no+' 行图元缺少 id。');
    const key=JSON.stringify([type,id]), old=doc.items.get(key);
    if(old) {
      stale++;
      if(old.ticket>ticket || (old.ticket===ticket && old.client<client))continue;
      guard(old.ticket!==ticket || old.client!==client || JSON.stringify(old.data)===JSON.stringify(data),
        'EDA_CONFLICT','同一客户端在相同 ticket 下写入了相互矛盾的图元。',{line:no,id});
    }
    doc.items.set(key,{...record,client});
  }
  const live=[...docs.values()].filter(d=>!d.deleted);
  for(const d of live){
    d.byType=new Map();
    for(const r of d.items.values()) {
      if(r.data===null){tombstones++;continue;}
      guard(typeof r.data==='object' && !Array.isArray(r.data),'EDA_ATOM','第 '+r.no+' 行不是有效图元。');
      if(!d.byType.has(r.type))d.byType.set(r.type,[]);
      d.byType.get(r.type).push(r);
    }
    d.rows=type=>d.byType.get(type)??[];
  }
  return {live,count,tombstones,stale};
}

function point(x,y,no){
  guard(validCoord(x)&&validCoord(y),'EDA_COORD','第 '+no+' 行坐标缺失或超出支持范围。',{line:no});
  return {x:mm(x),y:mm(y)};
}
function place(center,inst) {
  if(!inst)return center;
  const theta=radians(inst.angle),c=Math.cos(theta),s=Math.sin(theta);
  // The top-view native frame reflects a bottom instance's local Y
  // *before* applying its rotation. This also applies to footprint vias.
  const dx=center.x,dy=inst.layer===2?-center.y:center.y;
  return {x:inst.x+c*dx-s*dy,y:inst.y+s*dx+c*dy};
}
function viaFrom({data:d,no,id},inst=null){
  const center=place(point(d.centerX,d.centerY,no),inst);
  const outer=d.viaDiameter,bore=d.holeDiameter;
  const sized=validCoord(outer)&&outer>0&&(bore==null||validCoord(bore)&&bore>=0);
  return {...center,d:sized?mm(Math.max(outer,bore??0)):null,
    net:typeof d.netName==='string'?d.netName:'',uid:inst?inst.uid+id:String(id),
    line:no,componentLine:inst?.line??null};
}
function padFrom(record,inst,net,netLine) {
  const {data:p,id,no}=record;
  const center=point(p.centerX,p.centerY,no);
  const angle=p.padAngle;
  guard(validCoord(angle),'EDA_ANGLE','焊盘缺少有效角度。',{line:no});
  const shape=p.defaultPad??{}, kind=shape.padType, num=String(p.num??'');
  const w=mm(shape.width),h=mm(shape.height);
  const hasSize=validCoord(shape.width)&&validCoord(shape.height)&&w>0&&h>0;
  let r=0,unknown='';
  if(!hasSize)unknown='焊盘缺少规则外形或尺寸';
  else if(kind==='ELLIPSE' && Math.abs(w-h)<1e-8)r=w/2;
  else if(kind==='OVAL')r=Math.min(w,h)/2;
  // In Pro 4.1.140 this field is the round *ratio*, even though the
  // TPadDef comment labels it mil. See TPCB_PrimitivePadShape and the
  // E_Corners copper flashes. Do not apply this rule to round-rect holes.
  else if(kind==='RECT' && Number.isFinite(shape.radius) && shape.radius>=0 && shape.radius<=100)
    r=Math.min(w,h)*(shape.radius/200);
  else unknown='不支持的焊盘形状或圆角';
  const layered=p.specialPad!=null&&(!Array.isArray(p.specialPad)||p.specialPad.length>0);
  if(layered)unknown='存在分层特殊焊盘';
  const flip=inst?.layer===2;
  const hole=readHole(p,MIL,flip);
  if(hole)unknown='含钻孔或槽，需核对环宽';
  const layer=p.layerId;
  guard([1,2,12].includes(layer),'EDA_LAYER','第 '+no+' 行存在无法识别的焊盘层。',{line:no,layer});
  const side=layer===12?'both':(layer===1)!==flip?'top':'bottom';
  const mask = layer===2?p.bottomSolderExpansion:p.topSolderExpansion;
  const explicit=Number.isFinite(mask);
  const inset=explicit ? Math.max(0,-mm(mask)):0;
  if(layer===12)unknown='多层焊盘仅作定位或人工复核';
  if(inst?.remap)unknown='封装有自定义层映射';
  if(inst?.pinSwap)unknown='器件启用了引脚交换';
  if(inst?.unlocked)unknown='封装解锁，需核对局部覆盖';
  const unverifiedInstance=!!(inst?.remap||inst?.unlocked);
  const reach=inst?.unlocked?null:obstacleReach(p,hole,MIL);
  const {x,y}=place(center,inst),a=(inst?.angle??0)+(flip?-angle:angle);
  const label = inst ? inst.ref+'.'+num : num || String(id);
  return {
    uid:inst ? inst.uid+id : String(id), label,num,ref:inst?.ref??'',net:typeof net==='string'?net:'',
    x,y,angle:a,side,w:hasSize?w:0,h:hasSize?h:0,r,inset,drill:hole?.d??0,
    ...(hole?{hole}:{}),...(unverifiedInstance?{unverifiedInstance}:{}),
    ...(unknown?{reach}:{}),...(hole||layered||unverifiedInstance?{crossLayer:true}:{}),
    shape:kind??'UNKNOWN',maskExplicit:explicit,mask:explicit?mm(mask):null,
    type:p.padType||'NORMAL',unknown,line:no,componentLine:inst?.line??null,netLine:netLine??no
  };
}

function polyPath(data,no){
  const path=data.path;
  if(!Array.isArray(path))return null;
  if(path[0]==='R' && path[5]===0) {
    const [,x,y,w,h]=path;
    return [[x,y],[x+w,y],[x+w,y-h],[x,y-h],[x,y]].map(([a,b])=>point(a,b,no));
  }
  if(!Number.isFinite(path[0])||path[2]!=='L')return null;
  const result=[point(path[0],path[1],no)];
  for(let i=3;i<path.length;){
    if(path[i]==='L'){i++;continue;}
    if(typeof path[i]==='string')return null;
    result.push(point(path[i],path[i+1],no));
    i+=2;
  }
  return result;
}

// A leftover .epcb2 in pcb/ may belong to a different revision or project.
// Directly opened PCB files intentionally have no project index to check.
export function projectMembers(manifest) {
  const index=manifest?.profile?.pcbs;
  guard(manifest?.format==='folder'||index,'PROJECT_FORMAT','索引缺少文件夹工程标识。');
  if(index===undefined)return null;
  guard(index&&typeof index==='object'&&!Array.isArray(index),'PROJECT_FORMAT','工程中的 PCB 索引格式无效。');
  const members=new Set();
  for(const [key,entry] of Object.entries(index)){
    guard(key&&entry&&typeof entry==='object'&&!Array.isArray(entry)&&
      (entry.uuid===undefined||entry.uuid===key),'PROJECT_FORMAT','工程中的 PCB 标识不一致，请先在编辑器核对。');
    members.add(key);
  }
  return members;
}

export function checkMembership(board,members,project) {
  board.project=project??null;
  if(!project)return board;
  if(!members)board.warnings.push('工程没有 PCB 清单，无法核对文件归属，请人工确认板图和版本。');
  else guard(members.has(board.uuid),'PROJECT_MISMATCH',board.filename+' 的 PCB 标识不在 '+project+' 的索引内，请核对版本后再导入。',{pcb:board.uuid});
  return board;
}

export function parseBoard(text,filename='PCB.epcb2'){
  const {live,count,tombstones,stale}=readDocuments(text);
  const candidates=live.filter(d=>d.type==='PCB');
  guard(candidates.length===1,'EDA_PCB','须有且只有一个有效 PCB 文档。',{count:candidates.length});
  const pcb=candidates[0], rows=pcb.rows;
  const footprints=new Map(live.filter(d=>d.type==='FOOTPRINT').map(d=>[d.id,d]));
  const attrs=new Map(), pinNets=new Map(), warnings=new Set();
  for(const {data:a} of rows('ATTR')){
    if(!attrs.has(a.parentId))attrs.set(a.parentId,new Map());
    const fields=attrs.get(a.parentId);
    if(!['Footprint','Designator'].includes(a.key))continue;
    guard(!fields.has(a.key)||fields.get(a.key)===a.value,'EDA_ATTR','同一器件有多个 '+a.key+' 值。');
    fields.set(a.key,a.value);
  }
  for(const row of rows('PAD_NET')){
    let parts;
    try{parts=typeof row.id==='string'?JSON.parse(row.id):row.id;}catch{parts=null;}
    guard(Array.isArray(parts)&&parts[0]==='PAD_NET'&&parts.length===4,
      'EDA_PAD_NET','第 '+row.no+' 行 PAD_NET 的键无效。',{line:row.no});
    pinNets.set(JSON.stringify(parts.slice(1).map(String)),row);
  }
  const pads=rows('PAD').map(r=>padFrom(r,null,r.data.netName)), components=[], missing=[];
  const vias=rows('VIA').map(r=>viaFrom(r));
  for(const {data:d,id,no} of rows('COMPONENT')){
    const properties=attrs.get(id);
    const ref=properties?.get('Designator')||String(id);
    const fp=footprints.get(properties?.get('Footprint'));
    guard([1,2].includes(d.layerId)&&validCoord(d.angle),'EDA_COMPONENT','器件朝向无效。',{ref,line:no});
    const comp={
      uid:String(id),ref,line:no,layer:d.layerId,angle:d.angle,...point(d.x,d.y,no),
      footprint:fp?.rows('META')[0]?.data.title??'',pinSwap:!!d.pinSwap,
      remap:!!Object.keys(d.layerIdReplacements||{}).length,unlocked:d.footprintPrimitives===false
    };
    components.push(comp);
    if(!fp){missing.push(ref);continue;}
    for(const r of fp.rows('VIA'))vias.push(viaFrom(r,comp));
    for(const r of fp.rows('PAD')){
      const key=local=>JSON.stringify([String(id),String(r.data.num??''),String(local)]);
      const link=pinNets.get(key(r.id))??pinNets.get(key(''));
      pads.push(padFrom(r,comp,link?.data.padNet??'',link?.no));
    }
  }
  if(missing.length)warnings.add('缺少封装定义的器件有 '+missing.length+' 个，不能据此判定全部针位。');
  guard(pads.length>0,'EDA_EMPTY','没有可回读的焊盘，请检查 PCB 文件及内嵌封装。');
  const seen=new Set(), groups=new Map();
  for(const p of pads){
    guard(!seen.has(p.uid),'EDA_DUPLICATE','发现重复焊盘图元标识。',{uid:p.uid});
    seen.add(p.uid);
    groups.set(p.label,(groups.get(p.label)||0)+1);
  }
  for(const p of pads)p.key=groups.get(p.label)===1?p.label:p.label+'@'+p.uid;
  guard(new Set(pads.map(p=>p.key)).size===pads.length,'EDA_DUPLICATE','焊盘名称和消歧标识冲突。');
  if(pads.some(p=>p.type==='TEST'&&!p.maskExplicit))warnings.add('部分测试点继承阻焊规则，未指定开窗内缩时需人工核对。');
  const tracks=rows('LINE').map(({data:d,no})=>({
    a:point(d.startX,d.startY,no),b:point(d.endX,d.endY,no),
    width:mm(d.width),layer:d.layerId,net:d.netName??''
  }));
  if(pads.some(p=>p.reach===null)||vias.some(v=>v.d===null))
    warnings.add('有焊盘或过孔缺少可信的外形范围。涉及该面的针位须人工复核。');
  const outlines=[];
  for(const {data:d,no} of rows('POLY').filter(r=>r.data.layerId===11)){
    const path=polyPath(d,no);
    if(path)outlines.push(path);
    else warnings.add('曲线板框只显示受支持的线段，板边不参与判定。');
  }
  if(!outlines.length)warnings.add('未读到直线板框，叠图范围按图元估计。');
  const labels=rows('STRING').filter(({data:d})=>d.layerId===3&&d.origin==='CENTER_MIDDLE'&&
    !d.mirror&&!d.reverse&&typeof d.text==='string'&&d.text.length<=120&&
    validCoord(d.angle)&&validCoord(d.fontSize)&&d.fontSize>0&&validCoord(d.x)&&validCoord(d.y))
    .map(({data:d,no})=>({...point(d.x,d.y,no),text:d.text,angle:d.angle,height:mm(d.fontSize)}));
  const copperLayers=rows('LAYER').filter(({data:l})=>l.use && ['TOP','BOTTOM','SIGNAL','PLANE'].includes(l.layerType)).map(r=>r.data.layerId);
  const canvas=rows('CANVAS')[0]?.data;
  const origin=point(canvas?.originX??0,canvas?.originY??0,0);
  if(origin.x||origin.y)warnings.add('画布原点非零。所有坐标均以 PCB 数据原点为准，导入测量表前请核对。');
  const stats={records:count,tombstones,stale,components:components.length,footprints:footprints.size,
    pads:pads.length,tests:pads.filter(p=>p.type==='TEST').length,tracks:tracks.length,vias:vias.length,
    nets:new Set(pads.map(p=>p.net).filter(Boolean)).size,missing:missing.length,copperLayers};
  return {filename,title:rows('META')[0]?.data.title||filename,uuid:pcb.id,origin,stats,missing,
    warnings:[...warnings],pads,components,tracks,vias,outlines,labels};
}
