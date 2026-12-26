import { statusNames } from './contacts.mjs';
import { VERSION } from './audit.mjs';

// Whitelist aggregate fields. Never copy presentation strings, file names,
// user-controlled object keys, native IDs or arrays of pin data by default.
export const briefSchema='probefit.brief.v1';
function counts(summary){
  const {total,dualUse,covered,unchanged,modes,status}=summary;
  const {keep,common,new:nextOnly,none}=modes;
  const known=Object.keys(statusNames).filter(k=>Number.isInteger(status[k]));
  return {total,dualUse,covered,unchanged,modes:{keep,common,new:nextOnly,none},
    status:Object.fromEntries(known.map(k=>[k,status[k]]))};
}

// Only the explicitly requested pin can add user-controlled strings.
// Include scientific data, not assembly coordinates or editor instructions.
function detail(r){
  const a=r.action,p=r.evidence?.reference;
  return {id:r.id,expectedNet:r.net,side:r.side,status:r.status,source:r.source,
    centerNets:r.nets,centerPads:r.hits,nearest:r.nearest,
    originalMarginMm:r.margin,sourceMarginMm:r.sourceMargin,
    pairToleranceCeilingMm:r.commonTolerance,candidates:r.candidates,
    reference:p?{kind:r.reference.kind,board:r.reference.board,key:p.key,
      net:p.net,side:p.side,line:p.line,overlapMm:r.reference.overlapMm}:null,
    action:a?{mode:a.mode,target:a.target,travelMm:a.distance,fixtureDeltaMm:{x:a.delta.x,y:a.delta.y},steps:a.steps??null,
      marginA:a.marginA,marginB:a.marginB}:null,
    detail:r.detail,note:r.note};
}

export function checkBrief(report,focus=null){
  const {fit,verification:v}=report;
  const result={schema:briefSchema,kind:'check',version:VERSION,unit:'mm',input:report.input,
    contention:{groups:report.shortages.length,shortfall:report.shortages.reduce((n,g)=>n+g.shortfall,0)},
    summary:counts(report.summary),verification:{ok:v.ok,code:v.code},
    cautions:{nearLimit:report.marginWatch.ids.length,allocationCapped:report.allocation.truncated,
      sameFileContent:!!report.old.sha256&&report.old.sha256===report.next.sha256,
      boardWarnings:report.old.warnings.length+report.next.warnings.length,
      maskAssumption:report.config.inheritedMaskInsetMm!==null,
      roundHolesRequired:fit.requireRoundHoles,datumNotes:fit.datumNotes.length}};
  if(report.gate)result.gate={name:report.gate.name,passed:report.gate.passed};
  if(focus){
    result.pin=detail(focus);
    if(focus.shortage){
      const g=report.shortages[focus.shortage-1];
      result.pin.contention={group:focus.shortage,pins:g.pins.length,targets:g.targets.length,shortfall:g.shortfall};
    }
  }
  return result;
}

export function studyBrief(result){
  return {schema:briefSchema,kind:'study',version:VERSION,unit:'mm',
    parameter:result.parameter,fixedRadii:result.fixedRadii,changed:result.changes.filter(r=>r.changed).length,
    samples:result.samples.map(s=>({value:s.value,verified:s.verified,allocationCapped:s.truncated,contentionDeficit:s.contentionDeficit,
      summary:counts(s.summary)}))};
}

export function errorBrief(code){
  return {schema:briefSchema,kind:'error',version:VERSION,error:{code:/^[A-Z][A-Z0-9_]{0,63}$/.test(code)?code:'INTERNAL'}};
}