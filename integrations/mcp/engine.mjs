// A session owns exactly one snapshot. The client can only query it.
// This module is dependency-free and tested with the rest of ProbeFit.
import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadBoard, textFile } from '../../src/files.mjs';
import { guard, InputError } from '../../src/registration.mjs';
import { audit, VERSION } from '../../src/audit.mjs';
import { packageReview } from '../../src/exports.mjs';
import { parseProbes } from '../../src/csv.mjs';
import { checkBrief, studyBrief } from '../../src/brief.mjs';
import { study, parameters } from '../../src/study.mjs';
import { compareDelivery } from '../../src/delivery.mjs';
import { checkArtwork } from '../../src/artwork.mjs';
import { loadArtwork } from '../../tools/check-cam.mjs';

const examples=fileURLToPath(new URL('../../examples/',import.meta.url));
const boards={frame:'B_Frame',eco:'C_ECO',datum:'D_Datum',dual:'E_Overlap',mask:'E_Overlap'};
export const gates=['unchanged','dual','coverage'];
export const keys=Object.keys(parameters);
export const usage=[
  'node integrations/mcp/server.mjs --example eco|dual|frame|datum|mask',
  'node integrations/mcp/server.mjs --old A.epcb2 --new B.epcb2 --plan plan.json',
  '  [--csv original.csv] [--received received.csv] [--cam-a dir --cam-b dir] [--details]',
  '只读 stdio。指定本机文件时只返回汇总。--details 才允许按针号取网络和相对移针量。',
  '进程启动后不再读文件。换板、改参数文件或更换制板批次后重启进程。'
].join('\n');
const codes={
  DATUM_RESIDUAL:'定位偏差超限，检查基准后重新启动。',DATUM_MISSING:'图中缺少选定基准。',
  DATUM_HOLE:'定位孔条件不符。',DATUM_MIRROR:'两版方向不符，请检查镜像与基准配对。',
  CAM_BASE:'缺少通过回读的完整双版针表。',DELIVERY_BASE:'没有可用于交接核对的完整双版针表。',
  TOOL:'不支持这个工具或启动时没有开放这项资料。',ARGUMENT:'参数与指定工具不符。',
  NO_PIN:'当前任务找不到该针号。',PIN_TEXT:'该针含不适合发给助手的标签，请在本机界面检查。'
};
export function failure(e){
  const code=e instanceof InputError&&/^[A-Z][A-Z0-9_]{0,47}$/.test(e.code)?e.code:
    e?.code?.startsWith('ERR_PARSE_ARGS')?'ARGS':e?.syscall?'FILE':'INTERNAL';
  const tip=Object.hasOwn(codes,code)?codes[code]:code==='INTERNAL'?'内部错误，停止判定。':'请在本机用 CLI 检查输入。';
  return {code,tip};
}

function startOptions(args){
  const str={type:'string'};
  const {values:v,positionals,tokens}=parseArgs({args,allowPositionals:true,tokens:true,options:{
    example:str,old:str,new:str,plan:str,csv:str,received:str,'cam-a':str,'cam-b':str,details:{type:'boolean'}
  }});
  const names=Object.keys(v);
  guard(!positionals.length&&tokens.length===names.length&&names.every(n=>v[n]!==''),'ARGS',usage);
  if(v.example){
    guard(names.length===1&&Object.hasOwn(boards,v.example),'ARGS',usage);
    const pcb=name=>join(examples,'PF-Link/pcb/'+name+'.epcb2');
    return {example:v.example,old:pcb('A_Base'),new:pcb(boards[v.example]),plan:join(examples,'plan.json'),details:true,
      ...(v.example==='mask'?{
        'cam-a':join(examples,'mask-check/A_Base'),'cam-b':join(examples,'mask-check/E_Minus3'),
        received:join(examples,'delivery/offset.csv')
      }:{})};
  }
  guard(v.old&&v.new&&v.plan&&Boolean(v['cam-a'])===Boolean(v['cam-b']),'ARGS',usage);
  return v;
}

// Startup options come from the person who launched the server, never
// from a tool call. Accept direct local files only, not URLs or globs.
function local(file,extension){
  guard(typeof file==='string'&&!/^(?:[\\/]{2}|[a-z]+:\/\/)/i.test(file)&&
    !/[\u0000-\u001f]/.test(file)&&file.toLowerCase().endsWith(extension),'ARGS',usage);
  const st=lstatSync(file,{bigint:true});
  guard(extension?st.isFile():st.isDirectory(),'FILE',usage);
  return st;
}

function load(v){
  local(v.old,'.epcb2');local(v.new,'.epcb2');local(v.plan,'.json');
  const a=loadBoard(v.old),b=loadBoard(v.new);
  const input={},csv={},ret={};
  const planText=textFile(v.plan,4194304,input);
  let plan;
  try{plan=JSON.parse(planText);}catch{guard(false,'JSON','参数文件无效。');}
  const originalStat=v.csv?local(v.csv,'.csv'):null;
  const original=v.csv?parseProbes(textFile(v.csv,4194304,csv)):null;
  if(v.received){
    const r=local(v.received,'.csv');
    guard(!originalStat||r.ino!==originalStat.ino||r.dev!==originalStat.dev,'DELIVERY_INPUT','原始与回传须不同。');
  }
  const received=v.received?textFile(v.received,4194304,ret):null;
  function pack(dir){
    if(!dir)return null;
    local(dir,'');
    return loadArtwork(dir);
  }
  const left=pack(v['cam-a']),right=pack(v['cam-b']);
  const id=createHash('sha256').update(JSON.stringify([VERSION,a.sha256,b.sha256,input.sha256,csv.sha256,
    ret.sha256,left?.members,right?.members])).digest('hex').slice(0,24);
  return {a,b,plan,original,received,left,right,id};
}

function label(s){
  // No free-form notes, sheet text, file names, commands or prompts.
  guard(typeof s==='string'&&/^[\p{L}\p{N}_.+#~()\-]{1,96}$/u.test(s)&&!s.includes('..'),
    'PIN_TEXT',codes.PIN_TEXT);
  return s;
}
function pinFacts(report,id){
  const row=report.rows.find(p=>p.id===id);
  guard(row,'NO_PIN',codes.NO_PIN);
  const p=checkBrief(report,row).pin;
  const action=p.action?{...p.action,target:label(p.action.target)}:null;
  return {id:label(p.id),expectedNet:label(p.expectedNet),side:p.side,status:p.status,
    centerNets:p.centerNets.map(label),originalMarginMm:p.originalMarginMm,sourceMarginMm:p.sourceMarginMm,
    pairToleranceCeilingMm:p.pairToleranceCeilingMm,contention:p.contention??null,action};
}
function gateResult(report,gate){
  const {summary:s,verification}=report;
  const count={unchanged:s.modes.keep,dual:s.dualUse,coverage:s.covered}[gate];
  const passed={unchanged:s.unchanged,dual:verification.ok,coverage:s.covered===s.total}[gate];
  return {...checkBrief(report),gate:{name:gate,passed,count}};
}

function deliveryResult(r){
  return {kind:'delivery',ok:r.ok,state:r.state,expected:r.expected,received:r.received,counts:r.counts};
}
function camResult(r,id){
  const counts={};
  for(const row of r.rows)for(const face of [row.old,row.next]){
    for(const {code} of face.issues)counts[code]=(counts[code]??0)+1;
  }
  const data={kind:'artwork',scope:r.scope,ok:r.ok,matched:r.matched,total:r.total,issueCounts:counts};
  if(id!==undefined){
    const row=r.rows.find(p=>p.id===id);
    guard(row,'NO_PIN',codes.NO_PIN);
    const facts=d=>({ok:d.ok,copperMm:d.copper?.marginMm??null,openingMm:d.mask?.marginMm??null,
      issues:d.issues.map(i=>i.code)});
    data.pin={id:label(id),old:facts(row.old),next:facts(row.next)};
  }
  return data;
}

function argsOnly(obj,names){
  guard(obj&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).every(k=>names.includes(k))&&names.every(k=>Object.hasOwn(obj,k)),'ARGUMENT',codes.ARGUMENT);
}
function validId(id){
  guard(typeof id==='string'&&id.length>0&&id.length<=96,'ARGUMENT',codes.ARGUMENT);
  return label(id);
}

export function openJob(args){
  const v=startOptions(args);
  const {a,b,plan,original,received,left,right,id}=load(v);
  const context=Object.freeze({dataset:v.example?'example:'+v.example:'local',snapshot:id,
    version:VERSION,unit:'mm',scope:'design-only'});
  const names=Object.freeze(['probe_check','probe_study',...(v.details?['probe_pin']:[]),
    ...(received!==null?['probe_delivery']:[]),...(left?['probe_cam']:[])]);
  // Keep a geometry failure queryable, without offering partial counts.
  let baseline,stopped,artwork,delivery;
  try{baseline=packageReview(a,b,audit(a,b,plan,original)).report;}
  catch(e){if(!(e instanceof InputError))throw e;stopped=failure(e);}
  function returned(){
    delivery??=deliveryResult(compareDelivery(a,b,plan,original,received));
    return delivery;
  }
  function layers(pin){
    artwork??=checkArtwork(a,b,plan,original,left.files,right.files);
    return camResult(artwork,pin);
  }
  function decision(gate){
    const result=gateResult(baseline,gate);
    const attachments={};
    for(const [key,present,calc] of [['delivery',received!==null,returned],['artwork',left,()=>layers()]]){
      if(!present)continue;
      try{attachments[key]=calc();}
      catch(e){attachments[key]={ok:false,error:failure(e)};}
    }
    return {...result,attachments,allSuppliedChecksPass:result.gate.passed&&
      Object.values(attachments).every(r=>r.ok===true)};
  }
  function answer(name,params){
    guard(names.includes(name),'TOOL',codes.TOOL);
    if(stopped)return {...context,error:stopped};
    if(name==='probe_check'){
      argsOnly(params,['gate']);guard(gates.includes(params.gate),'ARGUMENT',codes.ARGUMENT);
      return {...context,result:decision(params.gate)};
    }
    if(name==='probe_pin'){
      argsOnly(params,['id']);
      return {...context,result:{kind:'pin',pin:pinFacts(baseline,validId(params.id))}};
    }
    if(name==='probe_study'){
      argsOnly(params,['parameter','values']);
      const {parameter,values}=params;
      guard(keys.includes(parameter)&&Array.isArray(values)&&values.length>=2&&values.length<=5&&
        values.every(n=>Number.isFinite(n)&&n>=0&&n<=1000),'ARGUMENT',codes.ARGUMENT);
      return {...context,result:studyBrief(study(a,b,plan,original,parameter,values))};
    }
    if(name==='probe_delivery'){
      argsOnly(params,[]);
      return {...context,result:returned()};
    }
    const specified=v.details&&params&&Object.hasOwn(params,'id');
    argsOnly(params,specified?['id']:[]);
    const pin=specified?validId(params.id):undefined;
    return {...context,result:layers(pin)};
  }
  return Object.freeze({context,names,details:!!v.details,query(name,args={}){
    try{return structuredClone(answer(name,args));}
    catch(e){return {...context,error:failure(e)};}
  }});
}
