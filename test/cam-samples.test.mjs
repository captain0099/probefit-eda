import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { parseBoard } from '../src/eda.mjs';
const read=file=>readFileSync(new URL('../examples/'+file,import.meta.url));
const mask=file=>read('mask-check/'+file);
const {cases}=JSON.parse(mask('readback.json'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

test('native sample manifest binds every board and test-point CSV to its five raw export members',()=>{
  assert.deepEqual(Object.keys(cases),['A_Base','B_Frame','E_Overlap','E_Minus3','E_Minus5','E_Corners']);
  for(const [name,info] of Object.entries(cases)){
    assert.equal(digest(read(info.pcb)),info.pcbSha256);
    assert.equal(digest(read(info.csv)),info.csvTextSha256);
    const board=parseBoard(read(info.pcb).toString());
    assert.equal(board.uuid,info.pcbUuid);
    assert.equal(board.pads.find(p=>p.key==='TP01').mask,info.tp01ExpansionMil*.0254);
    assert.equal(info.editor,'4.1.140');
    assert.deepEqual(info.drc,{state:'passed',failed:0,count:0});
    const files=readdirSync(new URL('../examples/mask-check/'+name+'/',import.meta.url)).sort();
    assert.equal(files.length,5);
    assert.deepEqual(files,Object.keys(info.members).sort());
    for(const file of files)assert.equal(digest(mask(name+'/'+file)),info.members[file]);
  }
});

test('three boards have identical fly and test lists, changing only the top mask of TP01',()=>{
  const reference=cases.E_Overlap;
  for(const key of ['E_Minus3','E_Minus5']){
    const alt=cases[key],original=read(reference.pcb).toString();
    assert.equal(alt.csvTextSha256,reference.csvTextSha256);
    assert.equal(alt.members['FlyingProbeTesting.json'],reference.members['FlyingProbeTesting.json']);
    const next=original.split('\n').map((s,i)=>i===106?s.replace('"topSolderExpansion":2,',
      '"topSolderExpansion":'+alt.tp01ExpansionMil+','):s).join('\n');
    assert.notEqual(next,original);
    assert.equal(read(alt.pcb).toString(),next);
  }
});

// Literal assignments taken from this saved 4.1.140 output only. An
// independent fixture catches mistakes in a more general aperture reader.
test('read the active flash at each control, including an unused neighboring definition',()=>{
  const lines=mask('E_Corners/Gerber_TopLayer.GTL').toString().split('\n');
  const board=parseBoard(read(cases.E_Corners.pcb).toString());
  const lookup={14:['RoundRect',.1524],15:['RoundRect',.18898],16:['RoundRect',.635],17:['Oval',1.524],
    19:['R',0],20:['RoundRect',.67056],12:['C',1.6256]};
  assert.equal(cases.E_Corners.shapeRows.length,8);
  for(const [i,[name,kind,w,h,ratio,x,y,angle]] of cases.E_Corners.shapeRows.slice(1).entries()){
    const pad=board.pads.find(p=>p.key===name);
    assert.deepEqual([kind,w*.0254,h*.0254,angle],['RECT',pad.w,pad.h,pad.angle]);
    const index=[14,15,16,17,19,20,12][i], [type,d]=lookup[index];
    const k=lines.indexOf('G01X'+(x*2540)+'Y'+(y*2540)+'D03*');
    assert.ok(k>0);
    assert.equal(lines[k-1],'G54D'+index+'*');
    const def=lines.find(s=>s.startsWith('%ADD'+index+type+','));
    assert.ok(def);
    if(d===0)assert.equal(def,'%ADD19R,2.1844X1.27*%');
    else assert.equal(Number(def.split(',')[1].split(/[X*]/)[0]),d);
    assert.ok(Math.abs(ratio*Math.min(w,h)*.0254/100-d)<=.000005);
    assert.ok(Math.abs(2*pad.r-d)<=.000005);
  }
});
