// Development check only. Unlike tools/question-trial.mjs, no board is read
// and the results here never participate in vendor acceptance.
import { readFileSync,existsSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { version as node } from 'node:process';
import { VERSION } from '../src/audit.mjs';
import { classifyQuestion,modelFiles,choices,questionPrompt } from '../src/question.mjs';
import { digestFile } from './question-trial.mjs';

const names=Object.freeze({development:'phrasing',operator:'operator-scenarios'});
function inputs(key){
  if(!Object.hasOwn(names,key))throw Error('Expected --suite development or --suite operator');
  const suite=readFileSync(new URL('../examples/'+names[key]+'.json',import.meta.url));
  const {cases}=JSON.parse(suite);
  return {suite,cases};
}
const digest=value=>createHash('sha256').update(value).digest('hex');
export function checkPhrasing(answers,key='development'){
  const {cases}=inputs(key);
  if(typeof answers!=='string'||answers.length!==cases.length||/[^ABCD?]/.test(answers))
    throw Error('Expected one model choice or ? per example');
  const missed=cases.filter((q,i)=>choices[answers[i]]!==q.mode).map(q=>q.id);
  return {correct:cases.length-missed.length,total:cases.length,missed};
}
export function inputHashes(key='development'){
  const {cases,suite}=inputs(key);
  return {suiteSha256:digest(suite),promptsSha256:digest(JSON.stringify(cases.map(q=>questionPrompt(q.question))))};
}
async function run(){
  const {values}=parseArgs({options:{runner:{type:'string'},model:{type:'string'},out:{type:'string'},
    suite:{type:'string',default:'development'}}});
  const {cases}=inputs(values.suite);
  if(!values.out?.endsWith('.json')||existsSync(values.out))
    throw Error('node tools/check-phrasing.mjs --runner <llama-completion> --model <model.gguf> --out <new.json> [--suite operator]');
  const {bin,weights}=modelFiles(values.runner,values.model);
  const result={version:VERSION,started:new Date().toISOString(),node,...inputHashes(values.suite),
    engineSha256:await digestFile(bin),modelSha256:await digestFile(weights)};
  let answers='';
  for(const {question} of cases){
    try{answers+=(await classifyQuestion(question,bin,weights)).choice;}
    catch(e){
      if(!['MODEL_RUN','MODEL_RESPONSE'].includes(e.code))throw e;
      answers+='?';
    }
  }
  Object.assign(result,{answers,...checkPhrasing(answers,values.suite),finished:new Date().toISOString()});
  writeFileSync(values.out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  console.log(VERSION,answers,result.correct+'/'+result.total,'missed',result.missed.join(' '));
  if(answers.includes('?'))process.exitCode=3;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await run();
