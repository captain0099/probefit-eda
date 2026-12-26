import { audit } from './audit.mjs';
import { csv, mm6 } from './csv.mjs';
import { packageReview } from './exports.mjs';
import { guard } from './registration.mjs';
import { modeNames, statusNames } from './contacts.mjs';

export const parameters=Object.freeze({
  toleranceMm:'位置公差',maxMoveMm:'最大移针距离',radiusMm:'默认针尖半径',minPitchMm:'同面最小针距',moveStepMm:'移针步距'
});

export function studyValues(key,input){
  guard(Object.hasOwn(parameters,key),'STUDY_KEY','请选择位置公差、最大移针距离、默认针尖半径、同面最小针距或移针步距。');
  const raw=Array.isArray(input)?input:String(input??'').split(/[,，\s]+/);
  guard(raw.length>=2&&raw.length<=32,'STUDY_COUNT','请提供 2 至 32 个以逗号分隔的毫米数。');
  const values=raw.map(v=>{
    guard((typeof v==='number'||typeof v==='string')&&/^(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(String(v).trim()),
      'STUDY_VALUE','试算值不能有空项、文字或负数。');
    const n=Number(v);
    guard(Number.isFinite(n)&&n>=0&&n<=1000&&(key!=='radiusMm'||n>0),'STUDY_VALUE','试算值需在 0 至 1000 mm 之间，针尖半径须为正。');
    return n;
  });
  guard(new Set(values).size===values.length,'STUDY_DUPLICATE','试算值重复，请删除重复项。');
  return values.sort((a,b)=>a-b);
}

export function sampleStudy(a,b,plan,probes,key,value){
  const {report}=packageReview(a,b,audit(a,b,{...plan,[key]:value},probes));
  return {value,summary:report.summary,verified:report.verification.ok,
    truncated:report.allocation.truncated,contentionDeficit:report.shortages.reduce((sum,g)=>sum+g.shortfall,0),
    rows:report.rows.map(r=>({id:r.id,net:r.net,status:r.status,mode:r.action?.mode??'none',
      candidates:r.candidates,contested:!!r.shortage,target:r.action?.target??null,
      fixedPin:r.action?.spacing?.pin??r.pitchGap?.pin??null,pitchBlocked:!!r.pitchGap,
      dx:mm6(r.action?.delta.x),dy:mm6(r.action?.delta.y),travel:r.action?.distance??null,marginA:r.action?.marginA??null,
      marginB:r.action?.marginB??null}))};
}

export function combineStudy(a,b,plan,probes,key,samples){
  const first=samples[0].rows;
  const changes=first.map((r,i)=>{
    const history=samples.map(s=>s.rows[i]);
    const changed=history.some(q=>q.status!==r.status||q.mode!==r.mode||q.target!==r.target||q.contested!==r.contested||q.candidates!==r.candidates||
      q.fixedPin!==r.fixedPin||q.pitchBlocked!==r.pitchBlocked||q.dx!==r.dx||q.dy!==r.dy);
    return {id:r.id,net:r.net,changed};
  });
  return {unit:'mm',from:a.title,to:b.title,plan,parameter:key,
    fixedRadii:probes?.filter(p=>Number.isFinite(p.radius)).length??0,
    changes,samples};
}

export function study(a,b,plan,probes,key,input){
  const values=studyValues(key,input);
  const samples=values.map(v=>sampleStudy(a,b,plan,probes,key,v));
  return combineStudy(a,b,plan,probes,key,samples);
}
export function studyCSV(result){
  const header=['parameter','value_mm','id','net','status','原位判定','mode','建议类别','target',
    'travel_mm','margin_a_mm','margin_b_mm','all_dual_verified','search_capped','candidate_count','in_contested_group','all_contention_deficit',
    'fixed_pin','fixed_pitch_blocked','delta_x_mm','delta_y_mm'];
  return csv([header,...result.samples.flatMap(s=>s.rows.map(r=>[result.parameter,s.value,r.id,r.net,r.status,
    statusNames[r.status],r.mode,modeNames[r.mode],r.target,mm6(r.travel),mm6(r.marginA),mm6(r.marginB),
    s.verified,s.truncated,r.candidates,r.contested,s.contentionDeficit,r.fixedPin,r.pitchBlocked,r.dx,r.dy]))]);
}
