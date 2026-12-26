import { csv, mm6, parseProbes, probeCSV } from './csv.mjs';
import { guard, InputError, distance } from './registration.mjs';
import { EPS } from './geometry.mjs';
import { audit } from './audit.mjs';
import { statusNames, modeNames } from './contacts.mjs';

// The machine-readable report uses explicit coordinate frames. A center in the
// next board's datum system must never be sent straight to the old fixture.
export function reviewCSV(report) {
  const header=[
    'pin_id','expected_net','side','status','原位判定','mode','建议类别',
    'source_pad','source_line','old_x_mm','old_y_mm','radius_mm','tolerance_mm','datum_max_mm',
    'old_margin_mm','original_in_next_x_mm','original_in_next_y_mm','center_nets','center_pads',
    'checked_pad','checked_line','checked_margin_mm','pair_tolerance_ceiling_mm','candidate_count',
    'target_pad','target_line','fixture_x_mm','fixture_y_mm','delta_x_mm','delta_y_mm','move_mm',
    'landing_in_next_x_mm','landing_in_next_y_mm','proposed_old_margin_mm','proposed_next_margin_mm',
    '判定依据','分配备注','source_uid','center_uids','center_lines','target_uid','within_2um_of_limit','step_mm','delta_x_steps','delta_y_steps','datum_mode','datum_notes',
    'ref_board','ref_kind','ref_key','ref_net','ref_side','ref_uid','ref_line','ref_distance_mm','ref_edge_mm','ref_overlap_mm',
    'shortage_group','group_pins','group_distinct_pads','group_shortfall',
    'fixed_pin','min_pitch_mm','before_pitch_mm','after_pitch_mm','farthest_pitch_mm','pitch_shortfall_mm',
    'pair_check','mate_id','pair_combinations','pair_pitch_count','pair_max_mm','pair_before_mm','pair_after_mm'
  ];
  const body=report.rows.map(r=>{
    const a=r.action, mode=a?.mode??'none',g=r.shortage?report.shortages[r.shortage-1]:null;
    const pair=r.pairCheck?report.allocation.pairs[r.pairCheck-1]:null;
    return [r.id,r.net,r.side,r.status,statusNames[r.status],mode,modeNames[mode],
      r.source,r.sourceLine,mm6(r.x),mm6(r.y),mm6(r.radius),mm6(report.config.toleranceMm),mm6(report.fit.max),
      mm6(r.sourceMargin),mm6(r.at.x),mm6(r.at.y),JSON.stringify(r.nets),JSON.stringify(r.hits),
      r.nearest,r.nearestLine,mm6(r.margin),mm6(r.commonTolerance),r.candidates,
      a?.target,a?.targetLine,mm6(a?.fixture.x),mm6(a?.fixture.y),mm6(a?.delta.x),mm6(a?.delta.y),mm6(a?.distance),
      mm6(a?.point.x),mm6(a?.point.y),mm6(a?.marginA),mm6(a?.marginB),r.detail,r.note,
      r.evidence?.source?.uid,JSON.stringify(r.evidence?.hits.map(p=>p.uid)??[]),
      JSON.stringify(r.evidence?.hits.map(p=>p.line)??[]),r.evidence?.target?.uid,r.nearLimit?.join('|'),mm6(report.config.moveStepMm),
      a?.steps?.x??(report.config.moveStepMm&&mode==='keep'?0:''),
      a?.steps?.y??(report.config.moveStepMm&&mode==='keep'?0:''),
      report.config.requireRoundHoles?'round_holes':'pad_centers',report.fit.datumNotes?.join(' '),
      r.reference?.board,r.reference?.kind,r.reference?.key,r.evidence?.reference?.net,r.evidence?.reference?.side,
      r.reference?.uid,r.reference?.line,mm6(r.reference?.distanceMm),mm6(r.reference?.edgeMm),mm6(r.reference?.overlapMm),
      r.shortage,g?.pins.length,g?.targets.length,g?.shortfall,
      a?.spacing?.pin??r.pitchGap?.pin,mm6(report.config.minPitchMm),
      mm6(a?.spacing?.beforeMm),mm6(a?.spacing?.afterMm),mm6(r.pitchGap?.farthestMm),mm6(r.pitchGap?.shortMm),
      r.pairCheck,pair?.ids.find(id=>id!==r.id),pair?.combinations,pair?.eligible,
      mm6(pair?.maximumMm),mm6(pair?.beforeMm),mm6(pair?.afterMm)];
  });
  return csv([header,...body]);
}

export function padCSV(board) {
  return csv([['key','role','net','side','x_mm','y_mm','angle_deg','shape','width_mm','height_mm',
    'corner_mm','mask_expansion_mm','drill_mm','pad_line','component_line','network_line','limitations','hole_type','hole_width_mm','hole_height_mm',
    'hole_offset_x_local_mm','hole_offset_y_local_mm','plated'],
    ...board.pads.map(p=>[p.key,p.type,p.net,p.side,mm6(p.x),mm6(p.y),mm6(p.angle),p.shape,
      mm6(p.w),mm6(p.h),mm6(p.r),mm6(p.mask),mm6(p.drill),p.line,p.componentLine,p.netLine,
      p.unknown||(!p.maskExplicit?'继承阻焊，须确认内缩量':''),p.hole?.type,mm6(p.hole?.w),mm6(p.hole?.d),
      mm6(p.hole?.offsetX),mm6(p.hole?.offsetY),p.hole?.plated])]);
}

function proof(report,expected) {
  const failed=report.rows.filter(r=>r.action?.mode!=='keep'||r.action.target!==expected.get(r.id));
  return {board:report.next.title,total:report.rows.length,passed:report.rows.length-failed.length,
    failed:failed.map(r=>r.id),minimumMarginMm:failed.length?null:Math.min(...report.rows.map(r=>r.margin))};
}

// Validate the serialized CSV, including its finite coordinate precision, on
// *both* designs. A partial assignment must not masquerade as a complete bed.
export function verifyFixture(a,b,report) {
  const blocked=report.rows.filter(r=>!['keep','common'].includes(r.action?.mode));
  if(blocked.length)return {ok:false,code:'INCOMPLETE',blocked:blocked.map(r=>r.id),
    message:blocked.length+' 根针尚无双版方案，不能导出整套共针表。'};
  const next=report.rows.map(r=>({id:r.id,net:r.net,side:r.side,radius:r.radius,pad:r.source,...r.action.fixture}));
  const contents=probeCSV(next);
  try {
    const parsed=parseProbes(contents);
    guard(parsed.length===next.length&&parsed.every((p,i)=>
      p.id===next[i].id&&p.side===next[i].side&&p.net===next[i].net&&p.pad===next[i].pad&&p.radius===next[i].radius),
      'ROUNDTRIP','针号、网络、焊盘或针尖半径在 CSV 往返时发生了变化。');
    const cfg=report.config;
    guard(parsed.every((p,i)=>distance(p,report.rows[i])<=cfg.maxMoveMm+EPS),
      'ROUNDTRIP','坐标取整后移动距离超过上限，已停止导出。');
    if(cfg.moveStepMm)guard(parsed.every((p,i)=>{
      const row=report.rows[i],steps=row.action.steps??{x:0,y:0};
      return ['x','y'].every(k=>Number.isSafeInteger(steps[k])&&Math.abs(p[k]-row[k]-steps[k]*cfg.moveStepMm)<=EPS);
    }),'STEP_ROUNDTRIP','导出精度下移动量与指定步距不符，请核对原始针表精度。');
    const oldPlan={...cfg,datums:cfg.datums.map(d=>Array.isArray(d)?d[0]:d),targets:cfg.sources??'TEST'};
    const original=proof(audit(a,a,oldPlan,parsed),new Map(report.rows.map(r=>[r.id,r.source])));
    const revised=proof(audit(a,b,cfg,parsed),new Map(report.rows.map(r=>[r.id,r.action.target])));
    const ok=original.passed===next.length&&revised.passed===next.length;
    return {ok,code:ok?'VERIFIED':'ROUNDTRIP',original,revised,
      message:ok?'已用导出坐标逐针回查两版，原位均满足当前条件。':'导出精度下有针位无法复现，已停止导出。',
      ...(ok?{contents}:{})};
  } catch(e) {
    if(!(e instanceof InputError))throw e;
    return {ok:false,code:e.code,message:e.message};
  }
}

// Preserve separate witnesses for the old pad, every pad under the original
// center in the next revision, and the assigned target. Pad names and line
// numbers alone can point to a different net after an ECO.
function padWitness(p) {
  if(!p)return null;
  const {key,uid,num,net,side,type,line,netLine,componentLine,x,y,angle,shape,w,h,r,drill}=p;
  return {key,uid,num,net,side,type,line,netLine,componentLine,x,y,angle,shape,w,h,r,drill};
}

export function packageReview(a,b,report) {
  const {contents,...verification}=verifyFixture(a,b,report);
  const old=new Map(a.pads.map(p=>[p.key,p])),next=new Map(b.pads.map(p=>[p.key,p]));
  const vias=board=>new Map(board.vias.map(v=>[v.uid,v]));
  const viaByBoard={old:vias(a),next:vias(b)};
  function reference(ref){
    if(ref.kind==='via'){
      const v=viaByBoard[ref.board].get(ref.uid);
      return v?{...v,key:'VIA',via:true,side:'both'}:null;
    }
    return padWitness((ref.board==='old'?old:next).get(ref.key));
  }
  const rows=report.rows.map(row=>({...row,evidence:{
    ...(row.reference?{reference:reference(row.reference)}:{}),
    source:padWitness(old.get(row.source)),
    hits:row.hits.map(key=>padWitness(next.get(key))).filter(Boolean),
    target:padWitness(next.get(row.action?.target))
  }}));
  return {report:{...report,rows,verification},fixture:contents};
}
