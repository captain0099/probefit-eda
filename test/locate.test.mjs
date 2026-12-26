import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { samples } from '../tools/render.mjs';
import { audit } from '../src/audit.mjs';
import { table } from '../src/csv.mjs';
import { packageReview, reviewCSV } from '../src/exports.mjs';
import { focusRequest, readFocus } from '../src/locate.mjs';
import { execute } from '../cli.mjs';

const {boards:[A,C,E,B],plan}=samples();
const report=b=>packageReview(A,b,audit(A,b,plan)).report;
const eco=report(C),dual=report(E);
const opts=(which,pin='TP03',mark=true)=>({which,pin,mark});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y);
const api=JSON.parse(readFileSync(new URL('../examples/PF-Link/evidence/readback.json',import.meta.url)));
const recorded=(api.value??api).results;
const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
const invoke=new AsyncFunction('eda','__CLI__',readFileSync(new URL('../tools/eda/focus-pad.js',import.meta.url),'utf8'));

test('the old pad, actual same-number hit and proposed new target are distinct native objects',()=>{
  const source=focusRequest(eco,opts('source')),hit=focusRequest(eco,opts('hit')),target=focusRequest(eco,opts('target'));
  assert.deepEqual([source.pcb,hit.pcb,target.pcb],[A.uuid,C.uuid,C.uuid]);
  const links=[source,hit,target].map(r=>[r.pad.num,r.pad.net]);
  assert.deepEqual(links,[['TP03','3V3'],['TP03','GND'],['TP04','3V3']]);
  const sheet=table(reviewCSV(eco)).find(r=>r.pin_id==='TP03');
  assert.deepEqual([sheet.source_uid,...JSON.parse(sheet.center_uids),sheet.target_uid],
    [source.pad.uid,hit.pad.uid,target.pad.uid]);
  assert.deepEqual(JSON.parse(sheet.center_lines),[121]);
  near(source.mark.x,17.78);near(hit.mark.x,22.86);near(target.mark.x,27.94);
  assert.throws(()=>focusRequest(eco,opts('shared')),{code:'NO_COMMON'});
});

test('shared/target use the proposed point in each native frame, never the pad centers',()=>{
  const old=focusRequest(dual,opts('shared','TP01')),next=focusRequest(dual,opts('target','TP01'));
  near(old.pad.x,7.62);near(next.pad.x,8.5344);
  for(const r of [old,next]){near(r.mark.x,8.0772);near(r.mark.tip,.2);near(r.mark.outer,.3);}
  const turned=report(B);
  const a=focusRequest(turned,opts('shared','TP09')),b=focusRequest(turned,opts('target','TP09'));
  near(b.mark.x,60.96-a.mark.y);near(b.mark.y,a.mark.x-25.4);
  const bad=structuredClone(dual);
  bad.rows[0].action.fixture.x+=.001;
  assert.throws(()=>focusRequest(bad,opts('target','TP01')),{code:'REPORT_MARK'});
});

test('reject absent evidence, ambiguous center hits, untrusted fields and missing flags',async()=>{
  assert.throws(()=>focusRequest(eco,opts('hit','TP01')),{code:'NO_PAD'});
  assert.throws(()=>focusRequest(eco,opts('target','TP02')),{code:'NO_PAD'});
  assert.throws(()=>focusRequest(eco,opts('constructor')),{code:'ARGS'});
  assert.throws(()=>focusRequest(eco,opts('target','fake')),{code:'PIN_UNKNOWN'});
  const altered=structuredClone(eco),r=altered.rows[2];
  r.evidence.hits.push({...r.evidence.hits[0],key:'TP03-alt',uid:'other'});
  r.hits.push('TP03-alt');
  assert.throws(()=>focusRequest(altered,opts('hit')),{code:'HIT_AMBIGUOUS'});
  const args={...opts('hit'),pad:'TP03'};
  r.evidence.hits[0].code='untrusted';
  const request=focusRequest(altered,args);
  assert.equal(request.pad.code,undefined);
  r.evidence.hits[0].uid='a\nb';
  assert.throws(()=>focusRequest(altered,args),{code:'REPORT_PAD'});
  delete r.evidence;
  assert.throws(()=>focusRequest(altered,args),{code:'REPORT'});
  await assert.rejects(execute(['locate','report.json','--pin','TP03','--which','hit']),{code:'ARGS'});
  await assert.rejects(execute(['locate','report.json','--editor','./lceda-pro','--session','1']),{code:'ARGS'});
});

// Run the exact trusted CLI script body against a test double backed by
// native fixture data. These unit tests need no editor, GUI or network.
function stub(board){
  const data=structuredClone(recorded.find(b=>b.name===board.title).pads);
  const state={ids:['previous'],ops:[],markers:[],data,active:board.uuid};
  const eda={
    dmt_Project:{getCurrentProjectInfo:()=>({uuid:'lab'}),waitForReady:()=>true},
    dmt_Pcb:{getAllPcbsInfo:()=>[{uuid:board.uuid,name:board.title}],
      getCurrentPcbInfo:()=>({uuid:state.active,parentProjectUuid:'lab'})},
    dmt_EditorControl:{
      openDocument:()=>1,activateDocument:()=>true,waitForDocumentReady:()=>true,
      zoomToSelectedPrimitives:()=>({left:-5000,right:5000,bottom:-5000,top:5000}),
      removeIndicatorMarkers:()=>{state.ops.push('reset');state.markers=[];return true;},
      generateIndicatorMarkers:m=>{state.ops.push('mark');state.markers.push(...m);return true;}
    },
    pcb_PrimitivePad:{getAll:()=>data.map(p=>({
      getState_PrimitiveId:()=>p.id,getState_PadNumber:()=>p.n,getState_Net:()=>p.net,
      getState_Layer:()=>p.layer,getState_Rotation:()=>p.angle,getState_PadType:()=>p.type,
      getState_X:()=>p.x,getState_Y:()=>p.y,getState_Pad:()=>p.shape,getState_Hole:()=>p.hole
    }))},
    pcb_SelectControl:{
      getAllSelectedPrimitives_PrimitiveId:()=>state.ids,
      clearSelected:()=>{state.ops.push('clear');state.ids=[];return true;},
      doSelectPrimitives:ids=>{state.ops.push('select');state.ids.push(...ids);return true;}
    },
    sys_Environment:{getEditorCurrentVersion:()=>api.version}
  };
  return {eda,state};
}
const asReply=value=>({status:0,stdout:JSON.stringify({ok:true,value})});

test('published native selections and indicator centers still match all five reported witnesses',()=>{
  const live=JSON.parse(readFileSync(new URL('../docs/native/selected.json',import.meta.url)));
  assert.deepEqual(live.map(v=>[v.pin,v.role]),[['TP03','source'],['TP03','hit'],['TP03','target'],
    ['TP01','shared'],['TP01','target']]);
  for(const v of live){
    const req=focusRequest(v.pin==='TP03'?eco:dual,opts(v.role,v.pin));
    assert.equal(readFocus(asReply(v),req).selected[0],req.pad.uid);
  }
});

test('the editor adapter checks the exact selection and converts indicator radii to mil',async()=>{
  const {eda,state}=stub(E);
  const req=focusRequest(dual,opts('target','TP01'));
  const value=await invoke(eda,{args:req});
  assert.deepEqual(state.ops,['clear','select','reset','mark']);
  assert.deepEqual(value.selected,[req.pad.uid]);
  assert.equal(readFocus(asReply(value),req).board,'E_Overlap');
  near(state.markers[0].x,318);near(state.markers[0].y,1180);
  near(state.markers[1].r,.2/.0254);near(state.markers[2].r,.3/.0254);
  const next=focusRequest(dual,opts('target','TP13',false));
  assert.equal((await invoke(eda,{args:next})).side,'bottom');
  assert.deepEqual(state.ops.slice(4),['clear','select']);
  assert.throws(()=>readFocus(asReply({...value,marked:false}),req),{code:'MARK_FAILED'});
  assert.throws(()=>readFocus(asReply({...value,selected:['other']}),req),{code:'EDITOR_RESULT'});
  assert.throws(()=>readFocus(asReply({...value,viewportMil:{left:0,right:1,top:1,bottom:0}}),req),{code:'EDITOR_RESULT'});
  assert.throws(()=>readFocus({status:0,stdout:'{"ok":false,"error":{"message":"PAD_MISSING"}}'},req),{code:'PAD_MISSING'});
});

test('stale board, focus, network, geometry and non-unique live IDs leave the selection untouched',async()=>{
  const request=focusRequest(eco,opts('target'));
  for(const [what,code] of [['board','PCB_MISMATCH'],['focus','FOCUS_CHANGED'],['net','PAD_IDENTITY_CHANGED'],
    ['side','PAD_IDENTITY_CHANGED'],['width','PAD_GEOMETRY_CHANGED'],['center','PAD_GEOMETRY_CHANGED'],
    ['duplicate','PAD_MISSING']]){
    const {eda,state}=stub(C),args=structuredClone(request);
    const p=state.data.find(p=>p.id===args.pad.uid);
    if(what==='board')args.pcb='unrelated';
    if(what==='focus')state.active='other';
    if(what==='net')p.net='CHANGED';
    if(what==='side')p.layer=2;
    if(what==='width')p.shape[1]+=.1;
    if(what==='center')p.x+=.1;
    if(what==='duplicate')state.data.push(p);
    await assert.rejects(invoke(eda,{args}),new RegExp(code));
    assert.deepEqual(state.ids,['previous']);assert.deepEqual(state.ops,[]);
  }
});
