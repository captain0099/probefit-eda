// Build the offline exercise from the same HTML, boards, CSV and verifier
// as the public app. Only these named, original examples enter the archive.
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, VERSION } from '../src/audit.mjs';
import { parseProbes } from '../src/csv.mjs';
import { packageReview, reviewCSV } from '../src/exports.mjs';
import { artworkFiles } from '../src/gerber.mjs';
import { render, samples } from './render.mjs';
import { proveLesson } from './eda/seat-proof.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const raw=f=>readFileSync(join(root,f));
const read=f=>raw(f).toString('utf8').replace(/\r\n/g,'\n');

function guide(){
  const tasks=read('site/index.html').match(/<article>[\s\S]*?<\/article>/g);
  if(tasks?.length!==11)throw Error('Expected eleven exercises');
  // Omit the links to web-only appendices. The entire exercise works
  // on file://, with no HTTP references or executable guide content.
  const cards=tasks.join('\n').replace(/<a href="(?:@@docs@@[^"]+|#opening)">[^<]*<\/a>/g,'');
  const text=read('site/trial.html').replace('@@version@@',VERSION)
    .replace('@@css@@',()=>read('site/style.css')).replace('@@cards@@',()=>cards);
  if(text.includes('@@')||/<script|(?:href|src)="(?:https?:|\/\/)/i.test(text))throw Error('Offline guide is incomplete');
  return text;
}

export function trialFiles(app=render()){
  const {boards:[a,c,e],plan,inward,jointPlan,returns,cam}=samples();
  const files={'START.html':guide(),'ProbeFit.html':app,'LICENSE.txt':read('LICENSE')};
  const names=['plan.json','plan-grid.json','plan-pitch.json','bore-check/B_H2_100.epcb2',
    'mount-check/B_Renamed.epcb2','mount-check/plan.json','paired-grid/E_Inward.epcb2',
    'paired-grid/E_Inward.csv','paired-grid/plan.json','PF-Link/PF-Link.eprj3'];
  for(const n of ['A_Base','B_Frame','C_ECO','D_Datum','E_Overlap']){
    names.push('PF-Link/pcb/'+n+'.epcb2','PF-Link/evidence/'+n+'.csv');
  }
  for(const entry of returns)names.push('delivery/'+entry.file);
  for(const name of ['A_Base','B_Frame','E_Overlap','E_Minus3','E_Minus5','E_Corners']){
    for(const file of artworkFiles)names.push('mask-check/'+name+'/'+file);
  }
  names.push('mask-check/E_Minus3.epcb2','mask-check/E_Minus5.epcb2','mask-check/E_Corners.epcb2','mask-check/readback.json');
  for(const file of names)files['examples/'+file]=raw('examples/'+file);
  const pins=parseProbes(files['examples/PF-Link/evidence/A_Base.csv'].toString('utf8'));
  const eco=packageReview(a,c,audit(a,c,plan,pins));
  const dual=packageReview(a,e,audit(a,e,plan,pins));
  if(!dual.fixture||eco.fixture||eco.report.summary.covered!==13)throw Error('Unexpected trial results');
  files['expected/C-moves.csv']=reviewCSV(eco.report);
  files['expected/E-dual.csv']=dual.fixture;
  files['expected/Seat-compare.json']=JSON.stringify(proveLesson(dual.fixture),null,2)+'\n';
  const joint=packageReview(a,inward,audit(a,inward,jointPlan,pins));
  if(!joint.fixture||joint.report.allocation.pairs?.[0].eligible!==169)throw Error('Unexpected pair results');
  files['expected/Inward-dual.csv']=joint.fixture;
  const minus=cam.E_Minus3.board;
  const corrected=packageReview(a,minus,audit(a,minus,plan,pins));
  if(!corrected.fixture||parseProbes(corrected.fixture)[0].x!==8.1153)throw Error('Unexpected mask result');
  files['expected/Minus3-dual.csv']=corrected.fixture;
  files['SHA256SUMS.txt']=Object.keys(files).sort().map(k=>
    createHash('sha256').update(files[k]).digest('hex')+'  '+k+'\n').join('');
  return files;
}

// Plain ZIP32 STORE for a small fixed list (under 2 MiB). No executable
// helpers, compression-version variability, machine paths or local mtimes.
// 1980-01-01 is the earliest representable DOS date, not a build timestamp.
const table=Uint32Array.from({length:256},(_,v)=>{
  for(let k=0;k<8;k++)v=(v>>>1)^((v&1)?0xedb88320:0);
  return v;
});
function crc32(data){
  let sum=0xffffffff;
  for(const b of data)sum=(sum>>>8)^table[(sum^b)&255];
  return (sum^0xffffffff)>>>0;
}
export function trialZip(app){
  const entries=trialFiles(app),local=[],index=[];
  let offset=0;
  for(const [key,source] of Object.entries(entries)){
    if(!key.split('/').every(s=>/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s)))throw Error('Unexpected file name');
    const name=Buffer.from('ProbeFit/'+key),data=Buffer.from(source);
    const header=Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50,0);
    header.writeUInt16LE(20,4);
    header.writeUInt16LE(0x0800,6);
    header.writeUInt16LE(33,12);
    header.writeUInt32LE(crc32(data),14);
    header.writeUInt32LE(data.length,18);
    header.writeUInt32LE(data.length,22);
    header.writeUInt16LE(name.length,26);
    local.push(header,name,data);
    const record=Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50,0);
    record.writeUInt16LE(20,4);
    header.copy(record,6,4,30);
    record.writeUInt32LE(offset,42);
    index.push(record,name);
    offset+=header.length+name.length+data.length;
  }
  const directory=Buffer.concat(index),end=Buffer.alloc(22),count=Object.keys(entries).length;
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(count,8);
  end.writeUInt16LE(count,10);
  end.writeUInt32LE(directory.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,directory,end]);
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  mkdirSync(join(root,'out'),{recursive:true});
  const path=join(mkdtempSync(join(root,'out','trial-')),'ProbeFit-trial.zip');
  writeFileSync(path,trialZip(),{flag:'wx'});
  console.log(path);
}
