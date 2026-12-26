// Export our dedicated, single-client practice boards. Do not use this as a
// general project converter. The original files are read only, never edited.
import fs from 'node:fs';
import path from 'node:path';
import {parseBoard} from '../../src/eda.mjs';
import assert from 'node:assert/strict';
const [lab,resultFile,out]=process.argv.slice(2);
if(!lab||!resultFile||!out)throw Error('Expected <lab.eprj3> <CLI-result.json> <new-directory>');
const original=JSON.parse(fs.readFileSync(lab,'utf8').replace(/^\uFEFF/,''));
const result=JSON.parse(fs.readFileSync(resultFile,'utf8').replace(/^\uFEFF/,''));
assert.ok(result.ok && original.name.startsWith('PF-Link-Lab-'));
assert.ok(!fs.existsSync(out),'Choose a new, empty output path');
const expected=['A_Base','B_Frame','C_ECO','D_Datum','E_Overlap'];
assert.deepEqual(result.value.results.map(r=>r.name),expected);
const outPCB=path.join(out,'pcb'),outEvidence=path.join(out,'evidence');
fs.mkdirSync(outPCB,{recursive:true});
fs.mkdirSync(outEvidence);
const results=[];
for(const {name,nativeCSV,pads,tests,drc} of result.value.results){
  const file=name+'.epcb2';
  const raw=fs.readFileSync(path.join(path.dirname(lab),'pcb',file),'utf8');
  const before=parseBoard(raw,file);
  assert.equal(before.stats.pads,pads);
  assert.equal(before.stats.tests,tests);
  assert.equal(drc.failed,0);
  assert.equal(drc.count,0);
  assert.equal(drc.state,'passed');
  let heads=0;
  const rows=[];
  for(const row of raw.trim().split(/\r?\n/)){
    const k=row.indexOf('||');
    const h=JSON.parse(row.slice(0,k));
    if(h.type==='DOCHEAD'){
      const head=JSON.parse(row.slice(k+2).replace(/\|$/,''));
      assert.equal(head.docType,'PCB');heads++;
      // Only one source client. Preserve the actual board UUID and tickets.
      head.user={};head.client=head.uuid;
      rows.push(JSON.stringify(h)+'||'+JSON.stringify(head)+'|');
    } else if(!['PRIMITIVE','PREFERENCE'].includes(h.type)){
      rows.push(row.endsWith('|')?row:row+'|');
    }
  }
  assert.equal(heads,1);
  const sanitized=rows.join('\n')+'\n';
  const after=parseBoard(sanitized,file);
  const physical=b=>[b.pads.map(({line,netLine,...v})=>v),b.components,b.tracks,b.vias,b.outlines];
  assert.deepEqual(physical(before),physical(after));
  fs.writeFileSync(path.join(outPCB,file),sanitized,{flag:'wx'});
  fs.writeFileSync(path.join(outEvidence,name+'.csv'),nativeCSV,{flag:'wx'});
  results.push({name,pads,tests,drc,recordsIn:before.stats.records,recordsOut:after.stats.records});
}
const {boards,pcbs}=original.profile;
assert.deepEqual(Object.values(pcbs).map(x=>x.title).sort(),expected);
const index={name:'PF-Link',content:'PCB-only test coupons for revision studies',format:'folder',
  ticket:original.ticket,g_ticket:original.g_ticket,profile:{boards,pcbs,schematics:{},sheets:{},panels:{},blockSymbols:{},simSchematics:{},simulations:{}}};
for(const [file,content] of [['PF-Link.eprj3',index],['evidence/native.json',results]])
  fs.writeFileSync(path.join(out,file),JSON.stringify(content,null,2)+'\n',{flag:'wx'});
console.log(results.map(r=>r.name+' '+r.pads+' pads '+r.tests+' tests, DRC '+r.drc.state).join('\n'));
