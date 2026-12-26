import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBoard,MIL} from '../src/eda.mjs';

const record=(type,id,p,ticket=1)=>JSON.stringify({type,id,ticket})+'||'+(p===null?'':JSON.stringify(p))+'|';
const head=(docType='PCB',uuid='pcb',client='c')=>record('DOCHEAD',undefined,{docType,uuid,client});
const pad=(id,n,x=0,extra={})=>record('PAD',id,{num:id,centerX:x,centerY:0,padAngle:0,defaultPad:{padType:'ELLIPSE',width:60,height:60},padType:'TEST',netName:'N||1',layerId:1,topSolderExpansion:-2,...extra},n);
const err=code=>e=>e.code===code;

test('header, BOM, CRLF, embedded separators, mm display, no last terminator and deletions',()=>{
  const lines=[head(),record('CANVAS','CANVAS',{unit:'mm',originX:10,originY:0}),pad('X',2),record('PAD','X',null,3),
    pad('Y',1),record('PAD','Y','',4),pad('T1',9,200),pad('T1',7,800),pad('T2',10,350).slice(0,-1)];
  const b=parseBoard('\uFEFF'+lines.join('\r\n'));
  assert.equal(b.pads.length,2);
  assert.equal(b.pads[0].net,'N||1');
  assert.equal(b.pads[0].x,200*MIL);
  assert.equal(b.pads[0].inset,2*MIL);
  assert.equal(b.stats.tombstones,2);
  assert.equal(b.stats.stale,3);
  assert.equal(b.origin.x,10*MIL);
});
test('ticket ties select lower client, unresolved conflicting records fail',()=>{
  const data=[head(),pad('p',8,11),head('PCB','pcb','a'),pad('p',8,21)].join('\n');
  assert.equal(parseBoard(data).pads[0].x,21*MIL);
  assert.throws(()=>parseBoard([head(),pad('T',1),pad('T',1,1)].join('\n')),err('EDA_CONFLICT'));
});
test('footprint pads are expanded only through live components, PAD_NET is instance-specific',()=>{
  const f=[head('FOOTPRINT','f'),pad('e1',5,40,{num:'1',padAngle:15}),head('FOOTPRINT','unused'),pad('ghost',1),head()];
  for(let i=1;i<=2;i++)f.push(
    record('COMPONENT','c'+i,{layerId:1,x:100,y:i*250,angle:-90}),
    record('ATTR','a'+i,{key:'Footprint',parentId:'c'+i,value:'f'}),
    record('ATTR','n'+i,{key:'Designator',parentId:'c'+i,value:'TP'+i}),
    record('PAD_NET',JSON.stringify(['PAD_NET','c'+i,'1',i===1?'e1':'']),{padNet:'N'+i})
  );
  const {pads}=parseBoard(f.join('\n'));
  assert.deepEqual(pads.map(p=>[p.key,p.net,p.angle]),[['TP1.1','N1',-75],['TP2.1','N2',-75]]);
  assert.ok(Math.abs(pads[0].y-210*MIL)<1e-9);
  assert.equal(pads[1].netLine,f.length);
});
test('bottom instance reflects local Y before rotation, retaining physical pad side',()=>{
  const lines=[head('FOOTPRINT','f'),pad('e1',1,40,{centerY:25,num:'1',padAngle:15}),head(),
    record('COMPONENT','c',{layerId:2,x:100,y:250,angle:90}),
    record('ATTR','a',{key:'Footprint',parentId:'c',value:'f'}),
    record('PAD_NET',JSON.stringify(['PAD_NET','c','1','e1']),{padNet:'SIG'})];
  const p=parseBoard(lines.join('\n')).pads[0];
  assert.equal(p.side,'bottom');
  assert.ok(Math.abs(p.x-125*MIL)<1e-9);
  assert.ok(Math.abs(p.y-290*MIL)<1e-9);
  assert.equal(p.angle,75);assert.equal(p.net,'SIG');
});
test('round holes, custom geometry and duplicate numbers never silently become plain pads',()=>{
  const data=[head(),pad('x',1,101,{num:'1',hole:{width:24,height:24}}),
    pad('y',1,200,{num:'1',defaultPad:{padType:'POLYGON',path:[]}})].join('\n');
  const b=parseBoard(data);
  assert.ok(b.pads.every(p=>p.unknown));
  assert.deepEqual(b.pads.map(p=>p.key),['1@x','1@y']);
});
test('broken, deleted or ambiguous documents produce specific input errors',()=>{
  assert.throws(()=>parseBoard('not a board'),err('EDA_HEADER'));
  assert.throws(()=>parseBoard([head(),pad('p',1).slice(0,-3)].join('\n')),err('EDA_BODY'));
  assert.throws(()=>parseBoard([head(),head('PCB','p2')].join('\n')),err('EDA_PCB'));
  assert.throws(()=>parseBoard([head(),pad('p',1),record('DELETE_DOC','p',null)].join('\n')),err('EDA_PCB'));
  assert.throws(()=>parseBoard([head(),pad('p',1,null)].join('\n')),err('EDA_COORD'));
});

test('RECT round is per 200 of the shorter edge, including capsule and circle limits',()=>{
  function rect(width,height,radius){
    return parseBoard([head(),pad('a',1,0,{defaultPad:{padType:'RECT',width,height,radius}})].join('\n')).pads[0];
  }
  // Read off the FLASH diameters of the E_Corners copper layer, not the
  // unused definitions adjacent to them. TP03 is rounded at 5 decimals.
  for(const [w,h,c,d] of [[86,50,12,.1524],[86,62,12,.18898],[86,50,50,.635],
    [84,60,100,1.524],[86,50,0,0],[224,220,12,.67056],[64,64,100,1.6256]]){
    const result=rect(w,h,c);
    assert.equal(result.unknown,'');
    assert.ok(Math.abs(result.r*2-d)<=.000005);
    assert.equal(result.r,rect(h,w,c).r);
  }
  assert.ok(Math.abs(rect(10,20,12.5).r-.625*MIL)<1e-12);
  for(const c of [-1,100.1,150,'2',null,undefined])assert.match(rect(300,310,c).unknown,/圆角/);
});
