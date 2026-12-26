import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadBoard,loadJSON } from '../src/files.mjs';
import { parseProbes } from '../src/csv.mjs';
import { artworkFiles,readFlying,readLayer,readArtwork,flashClearance,memberLimit } from '../src/gerber.mjs';
import { checkArtwork,artResolution } from '../src/artwork.mjs';
import { execute,loadArtwork } from '../tools/check-cam.mjs';

const [cu,bc,mask,bm,fp]=artworkFiles;
const path='examples/mask-check/';
const board=n=>loadBoard((['A_Base','E_Overlap'].includes(n)?'examples/PF-Link/pcb/':path)+n+'.epcb2');
const cfg=loadJSON('examples/plan.json'),A=board('A_Base'),E=board('E_Overlap');
const pack=n=>loadArtwork(path+n).files;
const base=pack('A_Base'),normal=pack('E_Overlap');
const run=(files=normal,b=E,source=base,plan=cfg,original=null)=>checkArtwork(A,b,plan,original,source,files);
const close=(v,x,t=1e-9)=>assert.ok(Number.isFinite(v)&&Math.abs(v-x)<=t,v+' vs '+x);
const codes=r=>r.issues.map(i=>i.code);
function change(name,from,to){
  assert.ok(normal[name].includes(from),from);
  return {...normal,[name]:normal[name].replace(from,to)};
}

test('both sides, 32 native positions, 4 independent aperture families and 2 units agree',()=>{
  const r=run();
  assert.ok(r.ok);assert.equal(r.matched,16);
  assert.deepEqual(r.artwork.next.layers.map(l=>l.pads),[32,24,32,24]);
  assert.equal(r.artwork.next.flyRows,48);assert.equal(r.artwork.old.testPoints,16);
  const p=r.rows[0];
  assert.deepEqual(p.old.point,{x:8.0772,y:29.972});
  assert.equal(p.next.fly.name,'TPJLC_TP01');assert.equal(p.next.net,'UART_TX');
  close(p.old.copper.marginMm,.0556);close(p.next.copper.marginMm,.0556);
  close(p.next.mask.marginMm,.1064);
  for(const row of r.rows)for(const d of [row.old,row.next]){
    assert.ok(d.ok&&d.marginMm>0);
    assert.ok(d.copper.shapeErrorMm<=artResolution&&d.mask.shapeErrorMm<=artResolution);
    assert.equal(d.side,d.fly.side);assert.equal(d.net,d.fly.net);
    assert.equal(d.marginMm,Math.min(d.copper.marginMm,d.mask.marginMm));
  }
  assert.equal(r.rows[4].next.copper.kind,'Rect');
  assert.equal(r.rows[8].next.fly.angle,15);
  assert.equal(r.rows[9].next.copper.kind,'Oval');
  assert.equal(r.rows[12].next.copper.kind,'RoundRect');
  assert.equal(r.rows[12].next.fly.angle,330);
  assert.equal(r.rows[12].next.side,'bottom');
  close(r.rows[12].next.copper.r,.09449);
});

test('only the mask changed: same fly file, adequate copper, stale contact outside the opening',()=>{
  for(const [n,mm] of [['E_Minus3',-.0206],['E_Minus5',-.0714]]){
    const files=pack(n),r=run(files),p=r.rows[0];
    assert.equal(files[fp],normal[fp]);assert.equal(r.ok,false);
    assert.ok(p.old.ok);assert.equal(r.matched,15);assert.equal(p.id,'TP01');
    assert.deepEqual(codes(p.next),['MASK_SHAPE','MASK_OUT']);
    close(p.next.copper.marginMm,.0556);close(p.next.mask.marginMm,mm);
    close(p.next.mask.r*2,n.endsWith('3')?1.4732:1.3716);
    const lines=files[mask].split('\n');
    assert.equal(lines[p.next.mask.line-1],'G01X853440Y2997200D03*');
    assert.match(lines[p.next.mask.definition-1],/^%ADD12C/);
  }
});

test('resolving the actual source can restore all 16 contacts or stop before any incomplete audit',()=>{
  const n='E_Minus3',r=run(pack(n),board(n)),p=r.rows[0];
  assert.ok(r.ok);close(p.old.point.x,8.1153);close(p.next.point.x,8.1153);
  close(p.old.marginMm,.0175);close(p.next.marginMm,.0175);close(p.next.copper.marginMm,.0937);
  assert.throws(()=>run(pack('E_Minus5'),board('E_Minus5')),e=>
    e.code==='CAM_BASE'&&e.details.dual===15&&e.details.total===16);
  const mismatched=run(normal,board(n)).rows[0].next;
  assert.ok(mismatched.marginMm>0);assert.deepEqual(codes(mismatched),['MASK_SHAPE']);
});

test('wider openings cannot rescue deficient copper or hide a stale positive margin',()=>{
  const okButWrong=run(change(mask,'ADD12C,1.7272','ADD12C,1.8')).rows[0].next;
  assert.deepEqual(codes(okButWrong),['MASK_SHAPE']);
  close(okButWrong.marginMm,.0556);
  const tiny=run(change(cu,'ADD12C,1.6256','ADD12C,1.514399')).rows[0].next;
  assert.ok(tiny.mask.marginMm>0&&tiny.copper.marginMm<0);
  close(tiny.copper.marginMm,-.0000005);
  assert.deepEqual(codes(tiny),['COPPER_SHAPE','COPPER_OUT']);
});

test('the active aperture, including capsule and circle limits, agrees on all corner controls',()=>{
  const files=pack('E_Corners'),r=run(files,board('E_Corners'));
  assert.ok(r.ok);
  assert.deepEqual(r.rows.slice(1,8).map(p=>p.next.copper.d),['D14','D15','D16','D17','D19','D20','D12']);
  assert.equal(run(files).matched,9);
  const changed={...files,[cu]:files[cu].replace('G54D19*','G54D18*')};
  const d=run(changed,board('E_Corners')).rows[5].next;
  assert.deepEqual(codes(d),['COPPER_SHAPE']);
  assert.ok(d.marginMm>0);
});

test('independent signed distances cover inside, edge, outside, rotated vertices and end caps',()=>{
  const p=run().rows;
  function local(f,degrees,x,y){
    const t=degrees*Math.PI/180;
    return {x:f.x+x*Math.cos(t)-y*Math.sin(t),y:f.y+x*Math.sin(t)+y*Math.cos(t)};
  }
  const rect=p[4].next.copper,oval=p[9].next.copper,rounded=p[12].next.copper;
  close(flashClearance(rect,rect),.762);
  close(flashClearance(rect,local(rect,30,1.0668,.762)),0);
  close(flashClearance(rect,local(rect,30,1.3668,1.162)),-.5);
  close(flashClearance(oval,local(oval,30,1.2446,0)),0,artResolution);
  close(flashClearance(oval,local(oval,30,.1,.9)),-.1126,artResolution);
  const r=.094488;
  close(flashClearance(rounded,local(rounded,-30,1.1684,.7874)),r*(1-Math.SQRT2),artResolution);
  close(flashClearance(rounded,local(rounded,-30,0,-.6874)),.1,artResolution);
});

test('matching is one-to-one by surface, center, name, test role, shape and net',()=>{
  for(const [modify,code] of [
    [r=>{r[4]='B';},'FLY_COUNT'],[r=>{r[1]='TPJLC_TP99';},'NAME'],
    [r=>{r[2]+=.1;},'FLY_COUNT'],[r=>{r[6]='3V3';},'NET'],
    [r=>{r[5]='DIP';},'TYPE'],[r=>{r[11]=1;},'TYPE'],
    [r=>{r[9]=63;},'FLY_SHAPE'],[r=>{r[8]='O';},'FLY_SHAPE'],
    [r=>{r[13]=40;},'FLY_SHAPE'],[(r,rows)=>rows.push([1000,...r.slice(1)]),'FLY_COUNT']
  ]){
    const data=JSON.parse(normal[fp]),rows=data.pins.rows;
    modify(rows.find(r=>r[1]==='TPJLC_TP01'),rows);
    const bad=run({...normal,[fp]:JSON.stringify(data)});
    assert.equal(bad.matched,15);assert.deepEqual(codes(bad.rows[0].next),[code]);
  }
  const reversed=run(base,E,normal);
  assert.ok(!reversed.rows[0].old.ok&&!reversed.rows[0].next.ok);
  assert.equal(reversed.matched,14);
});

test('missing or adjacent extra copper cannot be used as a substitute for a matching pad',()=>{
  const line='G01X853440Y2997200D03*';
  assert.deepEqual(codes(run(change(cu,line,'')).rows[0].next),['COPPER_COUNT']);
  assert.deepEqual(codes(run(change(mask,line,'')).rows[0].next),['MASK_COUNT']);
  const beside=run(change(cu,line,line+'\nG01X807720Y2997200D03*'));
  assert.deepEqual(codes(beside.rows[0].next),['NEIGHBOR']);
  assert.throws(()=>run(change(cu,line,line+'\n'+line)),{code:'CAM_CENTER'});
  assert.throws(()=>run({...normal,[cu]:normal[bc]}),{code:'CAM_LAYER'});
  assert.throws(()=>run({...normal,[mask]:normal[bm]}),{code:'CAM_LAYER'});
});

test('unsupported profile, unit, macro, polarity, mirror, region and missing modal fields stop',()=>{
  const parser=text=>readLayer(text,mask);
  const src=normal[mask],point='G01X853440Y2997200D03*';
  for(const [a,b] of [
    ['4.1.140','4.1.141'],['Reflected: No','Reflected: Yes'],['FSLAX45Y45','FSLAX46Y46'],
    ['MOMM','MOIN'],['Copper Areas: 0','Copper Areas: 1'],['%AMOval*1,1,','%AMOval*1,0,'],
    ['ADD12C,1.7272','ADD12C,1.72X0.2'],['ADD12C,1.7272','ADD12C,-1'],
    ['ADD12C,1.7272','ADD12C,1e9'],['ADD12C,1.7272','ADD12Oval,1X2X3X4X5'],
    ['ADD12C,1.7272','ADD12RoundRect,1X1X1X-1X-1'],['ADD12C,1.7272','ADD10C,1'],
    ['G54D12*','G54D99*'],[point,'G01X853440D03*'],[point,'X853440Y2997200D03*'],
    [point,'G01X+853440Y2997200D03*'],[point,'G01X853440Y2997200D01*'],
    ['G04 Pad End*',''],['M02*',''],['M02*','M02*\nG04 comment*'],
    [point,'G36*\n'+point+'\nG37*'],[point,'%LPC*%\n'+point],
    [point,'%SRX2Y3I4J1*%\n'+point],[point,'%LMX*%\n'+point],[point,'%LR90*%\n'+point],
    [point,'G04 x*%LPC*%\n'+point],[point,'\0'+point]
  ]){
    assert.ok(src.includes(a));assert.throws(()=>parser(src.replace(a,()=>b)),e=>e.code.startsWith('CAM_'),b);
  }
  assert.equal(parser(src.replaceAll('\n','\r\n')).flashes.length,32);
  assert.throws(()=>readLayer(normal[cu].replace('D02*','D01*'),cu),{code:'CAM_COMMAND'});
  assert.throws(()=>parser(' '.repeat(memberLimit+1)),{code:'CAM_SIZE'});
  assert.throws(()=>parser(src+'\n'.repeat(51000)),{code:'CAM_LINES'});
  assert.throws(()=>readArtwork({}),{code:'CAM_FILES'});
});

test('a repeated column, shadow key, malformed number, wrong unit or duplicate ID never passes',()=>{
  const json=normal[fp];
  assert.throws(()=>readFlying('{'),{code:'CAM_JSON'});
  assert.throws(()=>readFlying(json.replace('{','{"lengthUnit":"cm",')),{code:'CAM_FIELDS'});
  assert.throws(()=>readFlying(json.replace('"mil"','"mm"')),{code:'CAM_FIELDS'});
  assert.throws(()=>readFlying(json.replace('PIN_X','PIN_Y')),{code:'CAM_FIELDS'});
  for(const change of [row=>row.pop(),row=>row[0]=1,row=>row[2]='3',row=>row[4]='top',
      row=>row[10]=0,row=>row[13]=null,row=>row[6]='N\u0000T']){
    const data=JSON.parse(json);change(data.pins.rows[32]);
    assert.throws(()=>readFlying(JSON.stringify(data)),{code:'CAM_ROW'});
  }
  assert.equal(readFlying(json.replace('UART_TX','A:\\"B')).length,48);
});

test('the serialized fixture uses original CSV needle radii and B-only registration allowance',()=>{
  const measurements=parseProbes(readFileSync('examples/PF-Link/evidence/A_Base.csv','utf8'));
  measurements[0].radius=.21;
  const b=structuredClone(E);
  b.pads.find(p=>p.key==='H2').x+=.006;
  const r=run(normal,b,base,cfg,measurements);
  assert.ok(r.fitMaxMm>0&&r.ok);
  const p=r.rows[0];
  close(p.old.needMm,.31);close(p.next.needMm,.31+r.fitMaxMm);
  assert.ok(Math.abs(p.old.point.x-p.next.point.x)>0);
  assert.equal(+p.old.point.x.toFixed(6),p.old.point.x);
  close(p.next.copper.marginMm,.8128-Math.hypot(p.next.point.x-8.5344,p.next.point.y-29.972)-p.next.needMm);
});

test('read-only CLI checks both archives, exports ten digests, and refuses to replace a file',()=>{
  const args=['examples/PF-Link','--from','A_Base','--to','E_Overlap','--plan','examples/plan.json',
    '--cam-a',path+'A_Base','--cam-b',path+'E_Overlap'];
  const tmp=mkdtempSync(join(tmpdir(),'probefit-cam-')),dest=join(tmp,'result.json');
  try{
    const ok=execute([...args,'--json','--csv','examples/PF-Link/evidence/A_Base.csv','--out',dest]);
    assert.equal(ok.code,0);const r=JSON.parse(ok.output);
    assert.deepEqual(r,JSON.parse(readFileSync(dest)));
    const manifest=loadJSON(path+'readback.json').cases;
    assert.deepEqual(r.artwork.old.members,manifest.A_Base.members);
    assert.deepEqual(r.artwork.next.members,manifest.E_Overlap.members);
    assert.equal(r.originalFile.file,'A_Base.csv');
    assert.equal(r.originalFile.sha256,manifest.A_Base.csvTextSha256);
    assert.throws(()=>execute([...args,'--out',dest]),{code:'EEXIST'});
    assert.throws(()=>execute([...args,'--out','a.csv']),{code:'ARGS'});
    assert.throws(()=>execute([...args,'--cam-b','wrong']),{code:'ARGS'});
    assert.throws(()=>execute(args.slice(0,-2)),{code:'ARGS'});
    assert.match(execute(['-h']).output,/FlyingProbe/);
    assert.doesNotMatch(ok.output,/Users\\|[a-zA-Z]:\\|\/Users\/|\/home\//);
  }finally{unlinkSync(dest);rmdirSync(tmp);}
  const fire=a=>spawnSync(process.execPath,['tools/check-cam.mjs',...a],{encoding:'utf8'});
  const mismatch=fire([...args.slice(0,-1),path+'E_Minus3']);
  assert.equal(mismatch.status,3);assert.match(mismatch.stdout,/TP01.*阻焊/);
  assert.match(mismatch.stdout,/-0\.0206 mm/);assert.match(mismatch.stdout,/GTS 第 36 行/);
  const stop=fire(['examples/PF-Link/pcb/A_Base.epcb2',path+'E_Minus5.epcb2',...args.slice(5,-1),path+'E_Minus5']);
  assert.equal(stop.status,2);assert.match(stop.stderr,/CAM_BASE.*15\/16/);
});

test('the 90 degree native export retains negative Y, the probe frame and 120 degree end caps',()=>{
  const b=loadBoard('examples/PF-Link','B_Frame');
  const r=run(pack('B_Frame'),b);
  assert.ok(r.ok);assert.equal(r.matched,16);
  for(const row of r.rows){
    const p=row.old.point,q=row.next.point;
    close(q.x,60.96-p.y);close(q.y,p.x-25.4);
    close(q.x,row.next.copper.x);close(q.y,row.next.mask.y);
  }
  close(r.rows[0].next.point.y,-17.78);
  assert.equal(r.rows[9].next.fly.angle,120);
  assert.equal(r.rows[9].next.copper.kind,'Oval');
  assert.equal(r.rows[8].next.copper.kind,'R');
  assert.equal(r.rows[12].next.fly.side,'bottom');
  assert.ok(!run(normal,b).ok);
});
