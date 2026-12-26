import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { trialFiles, trialZip } from '../tools/trial.mjs';
import { webFiles } from '../tools/site.mjs';
import { samples, render } from '../tools/render.mjs';
import { audit } from '../src/audit.mjs';
import { parseProbes } from '../src/csv.mjs';

test('the offline guide links to eleven cases and loads nothing from the network',()=>{
  const files=trialFiles(),guide=files['START.html'];
  assert.doesNotMatch(guide,/<script|<iframe|<object|<base|src=|@@|href="#opening"|https?:\/\//i);
  assert.equal(guide.match(/<article>/g).length,11);
  for(const match of guide.matchAll(/href="([^"]+)"/g)){
    const target=match[1].split('#')[0];
    if(target)assert.ok(Object.hasOwn(files,target),target);
    else assert.ok(guide.includes('id="'+match[1].slice(1)+'"'));
  }
  assert.equal(files['ProbeFit.html'],render());
  assert.match(guide,/ProbeFit\.html#mounts/);
  assert.ok(files['examples/mount-check/B_Renamed.epcb2'].includes('MH4'));
  const trial=samples(),configured=JSON.parse(files['examples/mount-check/plan.json']);
  assert.equal(audit(trial.boards[0],trial.renamed,configured).summary.modes.keep,16);
  assert.ok(guide.includes('ProbeFit.html#paired/TP01'));
  assert.ok(guide.includes('ProbeFit.html#delivery'));
  assert.ok(guide.includes('ProbeFit.html#mask'));
  assert.ok(guide.includes('ProbeFit.html#seating'));
  const seating=JSON.parse(files['expected/Seat-compare.json']);
  assert.equal(seating.checks,192);
  assert.deepEqual(seating.results.map(r=>r.covered),[30,32,32,32,32,32]);
  const cam=JSON.parse(files['examples/mask-check/readback.json']);
  assert.equal(Object.keys(cam.cases).length,6);
  for(const [name,info] of Object.entries(cam.cases)){
    const hash=x=>createHash('sha256').update(files['examples/'+x]).digest('hex');
    assert.equal(hash(info.pcb),info.pcbSha256);
    assert.equal(hash(info.csv),info.csvTextSha256);
    for(const [file,sha] of Object.entries(info.members))assert.equal(hash('mask-check/'+name+'/'+file),sha);
  }
  const moved=parseProbes(files['expected/Minus3-dual.csv']);
  assert.equal(moved.length,16);assert.equal(moved[0].x,8.1153);
  for(const {file,text} of trial.returns)assert.equal(files['examples/delivery/'+file].toString('utf8').replace(/\r\n/g,'\n'),text);
  const jointPlan=JSON.parse(files['examples/paired-grid/plan.json']);
  assert.equal(parseProbes(files['examples/paired-grid/E_Inward.csv'].toString('utf8')).length,16);
  const jointPins=parseProbes(files['expected/Inward-dual.csv']);
  assert.equal(audit(trial.boards[0],trial.inward,jointPlan,jointPins).summary.modes.keep,16);
  const probes=parseProbes(files['expected/E-dual.csv']);
  const {boards:[a,c,e],plan}=samples();
  assert.equal(audit(a,e,plan,probes).summary.modes.keep,16);
  assert.equal(audit(a,c,plan,probes).summary.unchanged,false);
  assert.match(files['expected/C-moves.csv'],/TP03,3V3,top,/);
  const manifest=files['SHA256SUMS.txt'].trim().split('\n');
  assert.equal(manifest.length,Object.keys(files).length-1);
  for(const line of manifest){
    const [digest,name]=line.split('  ');
    assert.equal(createHash('sha256').update(files[name]).digest('hex'),digest);
  }
});

test('the ZIP central directory names, local file bytes and lengths match the whitelist',()=>{
  const files=trialFiles(),zip=trialZip(),end=zip.length-22;
  assert.equal(zip.readUInt32LE(end),0x06054b50);
  let index=zip.readUInt32LE(end+16),offset=0;
  assert.equal(index+zip.readUInt32LE(end+12),end);
  assert.equal(zip.readUInt16LE(end+10),Object.keys(files).length);
  for(const [key,data] of Object.entries(files)){
    assert.equal(zip.readUInt32LE(index),0x02014b50);
    assert.equal(zip.readUInt32LE(index+42),offset);
    const n=zip.readUInt16LE(index+28);
    assert.equal(zip.toString('utf8',index+46,index+46+n),'ProbeFit/'+key);
    assert.equal(zip.readUInt32LE(offset),0x04034b50);
    assert.equal(zip.readUInt16LE(offset+8),0);
    assert.equal(zip.readUInt16LE(offset+26),n);
    assert.equal(zip.toString('utf8',offset+30,offset+30+n),'ProbeFit/'+key);
    const size=zip.readUInt32LE(offset+18);
    assert.equal(size,Buffer.byteLength(data));
    assert.equal(zip.readUInt32LE(index+24),size);
    assert.equal(zip.readUInt32LE(index+16),zip.readUInt32LE(offset+14));
    // Independent bit-wise check, without the writer's lookup table.
    let crc=-1;
    for(const b of Buffer.from(data)){
      crc^=b;
      for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xedb88320:0);
    }
    assert.equal(zip.readUInt32LE(index+16),(~crc)>>>0);
    offset+=30+n;
    assert.ok(zip.subarray(offset,offset+size).equals(Buffer.from(data)));
    offset+=size;
    index+=46+n;
  }
  assert.equal(index,end);
  assert.equal(offset,zip.readUInt32LE(end+16));
  const site=webFiles();
  assert.ok(site['ProbeFit-trial.zip'].equals(zip));
  assert.ok(site['index.html'].includes('href="ProbeFit-trial.zip"'));
  assert.ok(site['index.html'].includes(Math.ceil(zip.length/1024)+' KiB'));
});
