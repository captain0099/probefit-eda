// Reproduce all questions against a single LOCAL model. No fetch, server,
// paid provider, board changes or model-selected commands. Only the fixed
// public example suite is used. The record excludes local file paths.
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, existsSync, writeFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, isDeepStrictEqual } from 'node:util';
import { execute } from '../cli.mjs';
import { VERSION } from '../src/audit.mjs';
import { choices, modelFiles, inferenceArgs } from '../src/question.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFileSync(join(root,path));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const suitePath='examples/questions.json';
const examples=JSON.parse(read(suitePath));
const programFiles=['cli.mjs','src/question.mjs','src/intent-memory.mjs','src/brief.mjs','src/audit.mjs',
  'src/contacts.mjs','src/csv.mjs','src/eda.mjs','src/exports.mjs','src/files.mjs','src/geometry.mjs',
  'src/grid.mjs','src/holes.mjs','src/locate.mjs','src/matching.mjs','src/paired.mjs','src/pitch.mjs',
  'src/plan.mjs','src/registration.mjs','src/study.mjs','tools/question-trial.mjs'];

export async function digestFile(path){
  const h=createHash('sha256');
  for await(const buf of createReadStream(path))h.update(buf);
  return h.digest('hex');
}

export function evidence(){
  const files=[...programFiles,suitePath,examples.plan,
    ...[...new Set([examples.from,...examples.cases.map(q=>q.to)])].map(b=>examples.project+'/pcb/'+b+'.epcb2')];
  const manifest=files.map(p=>[p,hash(read(p))]);
  return {schema:'probefit.trial.v1',version:VERSION,workloadSha256:hash(JSON.stringify(manifest)),
    suiteSha256:hash(read(suitePath)),inputs:Object.fromEntries(manifest),
    settings:inferenceArgs('<local.gguf>','<question>')};
}

export function scoreCase(q,r){
  if(q.error)return q.error===r.error&&r.modelCalls===0&&!r.choice;
  if(!r.choice||choices[r.choice]!==q.mode||r.error||r.modelCalls!==1||r.mode!==q.mode||
     q.pass!==r.pass||q.count!==r.count||r.total!==16)return false;
  if(q.pin&&q.pin!==r.pin?.id)return false;
  if(q.status&&(q.status!==r.pin.status||q.expectedNet!==r.pin.expectedNet||
    !isDeepStrictEqual(q.centerNets,r.pin.centerNets)))return false;
  if(q.shortfall&&q.shortfall!==r.pin.contention?.shortfall)return false;
  return true;
}

function versionOf(bin){
  const v=spawnSync(bin,['--version'],{cwd:dirname(bin),windowsHide:true,timeout:12000,
    stdio:['ignore','pipe','pipe'],encoding:'utf8'});
  if(v.status!==0)throw Error('Cannot read the local runner version.');
  const raw=v.stdout+'\n'+v.stderr;
  return raw.match(/version:\s*([a-z0-9. -]+\(build \d+, commit [0-9a-f]+\))/i)?.[1]??null;
}

async function answer(q,bin,weights){
  const args=['ask',join(root,examples.project),'--from',examples.from,'--to',q.to,
    '--plan',join(root,examples.plan),'--runner',bin,'--model',weights,'--question',q.question,'--json'];
  if(q.pin)args.push('--pin',q.pin);
  const auditLog={modelCalls:0};
  const onInference=prompt=>{
    auditLog.modelCalls++;
    auditLog.promptSha256=hash(prompt);
  };
  try{
    const {data:r}=await execute(args,{onInference});
    const {choice,answer,mode,count,pass,total,checks,focus,pin}=r;
    return {...auditLog,choice,answer,mode,count,pass,total,checks,focus,...(pin?{pin:{id:pin.id,status:pin.status,
      expectedNet:pin.expectedNet,centerNets:pin.centerNets,...(pin.contention?{contention:pin.contention}:{})}}:{})};
  }catch(e){
    const code=/^[A-Z][A-Z0-9_]+$/.test(e.code)?e.code:'INTERNAL';
    return {...auditLog,error:code};
  }
}

async function main(){
  const {values}=parseArgs({options:{runner:{type:'string'},model:{type:'string'},out:{type:'string'}}});
  if(!values.runner||!values.model||!values.out||!values.out.endsWith('.json')||existsSync(values.out))
    throw Error('Provide --runner, --model and --out <new-record.json> in an existing directory.');
  const {bin,weights}=modelFiles(values.runner,values.model);
  const start=new Date().toISOString();
  const record={...evidence(),started:start,system:{node:process.version,os:process.platform,arch:process.arch},
    runner:{version:versionOf(bin),sha256:await digestFile(bin)},
    model:{bytes:statSync(weights).size,sha256:await digestFile(weights)},results:[]};
  for(const q of examples.cases){
    const r=await answer(q,bin,weights);
    const ok=scoreCase(q,r);
    record.results.push({id:q.id,...r,ok});
    console.log(q.id,ok?'OK':'FAIL',r.mode??r.error);
  }
  record.correct=record.results.filter(r=>r.ok).length;
  record.passed=record.results.length===8&&record.correct===8;
  record.finished=new Date().toISOString();
  writeFileSync(values.out,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
  console.log(record.correct+'/'+record.results.length,record.passed?'PASS':'FAIL');
  if(!record.passed)process.exitCode=3;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
