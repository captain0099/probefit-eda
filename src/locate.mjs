import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { basename, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guard, distance, transform } from './registration.mjs';
import { clearance, EPS } from './geometry.mjs';
import { loadJSON } from './files.mjs';
import { mm6 } from './csv.mjs';

const roles=Object.freeze({source:'旧板来源',hit:'新版原位',target:'新版建议',shared:'移后回查旧板',reference:'判定参考'});
const simple=s=>typeof s==='string'&&s.length>0&&s.length<=1024&&!/[\u0000-\u001f\u007f]/.test(s);
const identifier=s=>simple(s)&&/^[\w.-]+$/.test(s);
const errorMap={
  PROJECT_NOT_READY:'当前会话的工程尚未就绪。',
  PCB_MISMATCH:'工程内没有报告指定的唯一 PCB，请检查选用的会话和版本。',
  PCB_NOT_READY:'无法激活报告中的 PCB。',
  FOCUS_CHANGED:'当前 PCB 已切换，请在定位完成前保持该会话的焦点。',
  PAD_MISSING:'找不到对应的唯一原生焊盘，请重新导出报告。',
  PAD_IDENTITY_CHANGED:'焊盘编号、网络、类型或探测面与报告不符，已停止选中。',
  PAD_GEOMETRY_CHANGED:'焊盘位置、角度、形状或钻孔与报告不符，已停止选中。',
  SELECT_FAILED:'编辑器未能选中指定的焊盘。',
  SELECT_UNCONFIRMED:'未能在编辑器中读回唯一选中的焊盘。',
  ZOOM_UNCONFIRMED:'编辑器未能确认视口覆盖焊盘中心。',
  MARK_FAILED:'编辑器未能刷新标记，请确认已使用支持画布标记的版本。',
  REQUEST_TIMEOUT:'编辑器响应超时，调用可能仍在进行，先检查会话状态。'
};

export function focusRequest(report,{pin,which,pad:key,mark=false}){
  guard(simple(pin)&&Object.hasOwn(roles,which),'ARGS','请指定 --pin 针号和 --which source|hit|target|shared|reference。');
  guard(key===undefined||which==='hit'&&simple(key),'ARGS','--pad 只用于从多个原位焊盘中指定一个。');
  guard(report?.unit==='mm'&&Array.isArray(report.rows),'REPORT','请使用 check 或离线页面导出的完整 JSON 结果。');
  const found=report.rows.filter(r=>r?.id===pin);
  guard(found.length===1,'PIN_UNKNOWN','未找到唯一的指定针号。');
  const row=found[0],ev=row.evidence;
  guard(ev&&Array.isArray(ev.hits),'REPORT','这份结果缺少焊盘标识，请用新版工具重新计算。');
  const ref=which==='reference'?row.reference:null;
  if(which==='reference'){
    guard(!mark,'REPORT_MARK','判定参考不表示落点，不能用 --mark 绘制针尖。');
    guard(ref&&['old','next'].includes(ref.board)&&['neighbor','opposite','uncertain'].includes(ref.kind)&&
      ev.reference&&!ev.reference.via,'NO_PAD','没有可定位的参考焊盘。过孔仅支持按 ID 和源文件行核对。');
  }
  const onOld=which==='source'||which==='shared'||ref?.board==='old';
  const pcb=(onOld?report.old:report.next)?.pcb;
  if(which==='shared')guard(['keep','common'].includes(row.action?.mode),'NO_COMMON','该针没有两版共用的建议坐标。');
  let pad;
  if(which==='hit'){
    const hits=key?ev.hits.filter(p=>p?.key===key):ev.hits;
    guard(hits.length<=1,'HIT_AMBIGUOUS','原针心下有多个焊盘，请再用 --pad 指定焊盘键。');
    pad=hits[0];
  }else pad=ref?ev.reference:onOld?ev.source:ev[which];
  guard(pad,'NO_PAD','该针没有可定位的'+roles[which]+'焊盘。');
  const related=ref?pad.key===ref.key&&pad.uid===ref.uid&&pad.line===ref.line&&
    (ref.kind!=='opposite'||(ref.board==='next'&&row.status==='SIDE'&&row.net===pad.net&&row.side!==pad.side))&&
    (ref.kind!=='neighbor'||(row.net!==pad.net&&row.side===pad.side)):
    which==='hit'?Array.isArray(row.hits)&&row.hits.includes(pad.key):
    (onOld?row.source:row.action?.target)===pad.key;
  const {uid,num,net,side,type,x,y,angle,shape,w,h,r,drill}=pad;
  guard(related&&simple(pad.key)&&identifier(pcb)&&identifier(uid)&&
    [num,net].every(v=>v===''||simple(v))&&['top','bottom'].includes(side)&&
    ['NORMAL','TEST','MARKER'].includes(type)&&['ELLIPSE','RECT','OVAL'].includes(shape)&&
    [x,y,w,h,r,angle].every(Number.isFinite)&&w>0&&h>0&&r>=0&&drill===0,
    'REPORT_PAD','只支持具有有效原生标识的单面规则无孔焊盘，请核对完整 JSON。');
  // Use a narrow, data-only schema. Report contents can never select a
  // command, session, script, executable or filesystem path.
  const req={role:which,pcb,pad:{uid,num,net,side,type,x,y,angle,shape,w,h,r,drill}};
  if(mark)req.mark=landingMark(report,row,which,req.pad);
  return req;
}

function landingMark(report,row,which,pad){
  const onOld=which==='source'||which==='shared',proposed=which==='target'||which==='shared';
  const before=proposed?row.action?.fixture:row;
  const after=proposed?row.action?.point:row.at;
  const pt=onOld?before:after;
  const {fit,config}=report,tip=row.radius,outer=onOld?row.needA:row.needB;
  guard([before?.x,before?.y,after?.x,after?.y,tip,outer,fit?.c,fit?.s,fit?.tx,fit?.ty,fit?.max,
    config?.toleranceMm].every(Number.isFinite)&&tip>0&&outer>=tip&&outer<=3000&&
    fit.max>=0&&config.toleranceMm>=0&&Math.abs(Math.hypot(fit.c,fit.s)-1)<=EPS&&
    distance(transform(fit,before),after)<=1e-7&&
    Math.abs(outer-tip-config.toleranceMm-(onOld?0:fit.max))<=EPS&&
    pt&&clearance(pad,pt)>=(proposed?outer:0)-EPS&&
    (!proposed||(row.side===pad.side&&row.net===pad.net)),
    'REPORT_MARK','报告中的落点、探测面或包络不一致，无法定位标记。请重新复核。');
  return {x:pt.x,y:pt.y,tip,outer};
}

export function readFocus(response,req){
  const {pcb,pad,role}=req;
  let reply;
  try { reply=JSON.parse(String(response.stdout??'').replace(/^\uFEFF/,'').trim()); } catch {}
  if(response.status!==0||reply?.ok!==true){
    const detail=JSON.stringify(reply?.error??{});
    const code=Object.keys(errorMap).find(tag=>detail.includes(tag));
    guard(false,code??'EDITOR',code?errorMap[code]:'编辑器未返回有效结果，请检查 CLI 版本、连接和会话。');
  }
  const v=reply.value,pt=v?.centerMm,b=v?.viewportMil;
  guard(v?.pcb===pcb&&v.role===role&&simple(v.board)&&Array.isArray(v.selected)&&
    v.selected.length===1&&v.selected[0]===pad.uid&&v.num===pad.num&&v.net===pad.net&&v.side===pad.side&&
    pt&&[pt.x,pt.y].every(Number.isFinite)&&Math.hypot(pt.x-pad.x,pt.y-pad.y)<=.002&&
    b&&[b.left,b.right,b.top,b.bottom].every(Number.isFinite)&&
    b.left*.0254<=pt.x&&pt.x<=b.right*.0254&&b.bottom*.0254<=pt.y&&pt.y<=b.top*.0254,
    'EDITOR_RESULT','编辑器读回的焊盘、网络、位置或视口不一致，无法确认定位。');
  if(req.mark)guard(v.marked===true&&['x','y','tip','outer'].every(k=>v.markMm?.[k]===req.mark[k]),
    'MARK_FAILED',errorMap.MARK_FAILED);
  return v;
}

export function locate(file,options){
  const {editor,session,pin,which}=options;
  guard(editor&&isAbsolute(editor)&&/^(?:lc|easy)eda-pro(?:\.exe)?$/i.test(basename(editor))&&
    statSync(editor).isFile(),'ARGS','请通过 --editor 指定已安装的官方专业版 CLI 可执行文件的绝对路径。');
  guard(typeof session==='string'&&/^(?:[1-9]\d{0,14}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i.test(session),
    'ARGS','请通过 --session 指定副本的编辑器会话 ID。');
  const req=focusRequest(loadJSON(file,96*1024*1024),options);
  const script=fileURLToPath(new URL('../tools/eda/focus-pad.js',import.meta.url));
  const response=spawnSync(editor,['invoke','--session',session,'--code-file',script,
    '--args',JSON.stringify(req),'--timeout','60000'],
    {shell:false,windowsHide:true,encoding:'utf8',timeout:75000,maxBuffer:4*1024*1024});
  if(response.error)throw response.error;
  const v=readFocus(response,req);
  return {code:0,data:{pin,...v},text:[
    '已在编辑器选中并定位  '+pin+'  ·  '+roles[which]+'  ·  '+v.board,
    '焊盘 '+v.num+'  ·  网络 '+(v.net||'未命名')+'  ·  '+v.side+'  ·  ID '+v.selected[0],
    '焊盘中心 ('+mm6(v.centerMm.x)+', '+mm6(v.centerMm.y)+') mm  ·  已核对选中项和视口',
    ...(req.mark?['针心标记 ('+mm6(req.mark.x)+', '+mm6(req.mark.y)+') mm  ·  半径 '+mm6(req.mark.tip)+' / '+mm6(req.mark.outer)+' mm']:[])
  ].join('\n')};
}
