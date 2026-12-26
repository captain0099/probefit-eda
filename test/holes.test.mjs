import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseBoard, MIL } from '../src/eda.mjs';
import { samples } from '../tools/render.mjs';
import { audit } from '../src/audit.mjs';
import { datumSuggestions,validatePlan } from '../src/plan.mjs';
import { contactIndex } from '../src/contacts.mjs';
import { readHole,describeHole,nominalRound } from '../src/holes.mjs';
import { padCSV,reviewCSV } from '../src/exports.mjs';
import { table } from '../src/csv.mjs';

const {plan,boards:[a,,,b,,small]}=samples();
const centerOnly={...plan,requireRoundHoles:false};
const h2=board=>board.pads.find(p=>p.key==='H2');
const record=(type,id,body)=>JSON.stringify({type,id,ticket:1})+'||'+JSON.stringify(body)+'|';
const header=(type='PCB')=>record('DOCHEAD',null,{docType:type,uuid:type});
const shape=w=>({padType:'ELLIPSE',width:w,height:w});
const raw=(extra={},x=0)=>record('PAD','P',{centerX:x,centerY:0,padAngle:0,layerId:1,
  topSolderExpansion:0,defaultPad:shape(8),num:'P',netName:'n',...extra});
const from=(extra,x)=>parseBoard([header(),raw(extra,x)].join('\n'));
const at=(board,x,side='top')=>contactIndex(board)({x:x*MIL,y:0},side,.05);

test('H2 changed only in hole size. DRC and registration pass, strict datum gate blocks',()=>{
  const witness=JSON.parse(fs.readFileSync(new URL('../examples/bore-check/readback.json',import.meta.url),'utf8'));
  const p=h2(small),q=witness.h2;
  assert.equal(small.uuid,witness.pcb);assert.equal(p.uid,q.id);
  assert.deepEqual([p.x,p.y,p.hole.d,p.w,p.hole.plated,p.hole.offsetX,p.hole.offsetY],
    [q.x*MIL,q.y*MIL,q.hole[1]*MIL,q.pad[1]*MIL,q.plated,q.offsetX*MIL,q.offsetY*MIL]);
  assert.equal(q.hole[0],'ROUND');
  assert.deepEqual(witness.drc,{state:'passed',failed:0,count:0});
  assert.equal(h2(b).hole.d,110*MIL);assert.equal(p.hole.d,100*MIL);
  const copy=structuredClone(small.pads);
  Object.assign(h2({pads:copy}),{hole:h2(b).hole,drill:h2(b).drill});
  assert.deepEqual(copy,b.pads);
  assert.deepEqual(small.tracks,b.tracks);
  assert.throws(()=>audit(a,small,plan),e=>e.code==='DATUM_HOLE'&&e.details.max<1e-9&&
    e.message.includes('H2')&&e.message.includes('2.794')&&e.message.includes('2.54'));
  const report=audit(a,small,centerOnly);
  assert.equal(report.summary.modes.keep,16);
  assert.match(report.fit.datumNotes[0],/H2.*孔径/);
  assert.equal(report.fit.datumChecks[1].to.line,98);
  const [first]=table(reviewCSV(report));
  assert.equal(first.datum_mode,'pad_centers');
  assert.match(first.datum_notes,/标称孔径不同/);
  assert.deepEqual(datumSuggestions(a,small),plan.datums);
});

test('strict registration is explicit and checks identity, plating, offset and shape',()=>{
  assert.equal(validatePlan({datums:plan.datums}).requireRoundHoles,false);
  assert.throws(()=>validatePlan({...plan,requireRoundHoles:'true'}),{code:'PLAN_VALUE'});
  const base=h2(b);
  assert.equal(nominalRound(base),true);
  for(const update of [{offsetX:.001},{offsetY:null},{type:'SLOT'},{plated:null},{plated:true},{validShape:false}]){
    const changed=structuredClone(b);
    Object.assign(h2(changed).hole,update);
    assert.throws(()=>audit(a,changed,plan),{code:'DATUM_HOLE'});
    if(update.plated!==true)assert.ok(!datumSuggestions(a,changed).includes('H2'));
  }
  assert.throws(()=>audit(a,b,{...plan,datums:['TP01','TP02','TP13']}),{code:'DATUM_HOLE'});
  assert.match(describeHole(base.hole),/2.794.*NPTH/);
});

test('slot length and diameter stay distinct, zero by zero native holes mean no drill',()=>{
  const slot=from({hole:{holeType:'SLOT',width:60,height:12},padOffsetX:50,padOffsetY:-1,relativeAngle:15,plated:true});
  const p=slot.pads[0];
  assert.equal(p.drill,12*MIL);
  assert.equal(p.hole.w,60*MIL);
  assert.match(describeHole(p.hole),/槽孔.*局部偏移/);
  const [row]=table(padCSV(slot));
  const value=key=>row[key];
  assert.equal(value('hole_type'),'SLOT');assert.equal(value('hole_width_mm'),'1.524');
  assert.equal(value('drill_mm'),'0.3048');assert.equal(value('plated'),'true');
  assert.equal(readHole({hole:{width:0,height:0}},MIL,false),null);
  assert.equal(from({hole:{width:0,height:0},padOffsetX:-.006}).pads[0].unknown,'');
  // A historical single-layer pad with an offset slot can affect BOTH faces.
  for(const side of ['top','bottom']){
    assert.equal(at(slot,79,side).length,1);
    assert.equal(at(slot,84,side).length,0);
  }
});

test('large layer-specific pads and unbounded unknowns cannot disappear from the spatial index',()=>{
  const large=from({specialPad:[{startLayer:1,endLayer:2,pad:shape(260)}]});
  assert.equal(at(large,115,'bottom').length,1);
  assert.equal(at(large,250).length,0);
  for(const extra of [{defaultPad:{...shape(1),padType:'POLYGON',path:[]}},
      {hole:{holeType:'ROUND',height:20,width:12},padOffsetX:0,padOffsetY:0},
      {specialPad:[{}]}, {specialPad:{}}, {hole:{holeType:'ROUND',width:20,height:20}}]){
    const board=JSON.parse(JSON.stringify(from(extra)));
    assert.equal(board.pads[0].reach,null);
    assert.equal(at(board,900).length,1);
    assert.equal(at(board,900)[0].d,null);
    assert.ok(board.warnings.some(s=>s.includes('外形范围')));
  }
});

test('vias in a bottom footprint use the same reflected local transform and block both faces',()=>{
  const b=parseBoard([header('FOOTPRINT'),
    record('VIA','via',{centerX:10,centerY:20,viaDiameter:24,holeDiameter:12}),
    header(),raw({},900),record('COMPONENT','c1',{angle:90,x:40,y:-10,layerId:2}),
    record('ATTR','fp',{parentId:'c1',key:'Footprint',value:'FOOTPRINT'})].join('\n'));
  assert.equal(b.vias.length,1);
  const [v]=b.vias;
  assert.ok(Math.abs(v.x-60*MIL)<1e-8&&Math.abs(v.y)<1e-8);
  assert.equal(v.line,2);assert.equal(v.componentLine,5);
  for(const side of ['top','bottom'])assert.equal(at(b,60,side)[0].p.via,true);
});
