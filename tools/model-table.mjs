// The source table and the demo page share the same measured JSON records.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { verifyTrial } from './verify-trials.mjs';

const folder=fileURLToPath(new URL('../docs/models/',import.meta.url));
const repo=/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
export function records(){
  const result=[];
  for(const file of readdirSync(folder).sort()){
    if(!file.endsWith('.json'))continue;
    assert.match(file,/^[a-z0-9-]+\.json$/);
    const record=JSON.parse(readFileSync(join(folder,file),'utf8'));
    const s=record.source;
    assert.match(s.provider,/^[\p{L}0-9 .-]+$/u);
    assert.match(s.model,/^[A-Za-z0-9 _.-]+$/);
    assert.match(s.origin,repo);
    assert.match(s.repo,repo);
    assert.match(s.revision,/^[a-f0-9]{40}$/);
    assert.match(s.file,/^[a-zA-Z0-9_.-]+\.gguf$/);
    const missed=record.results.filter(r=>!r.ok).map(r=>r.id);
    result.push({file,record,missed,provider:s.provider,model:s.model,
      description:'https://huggingface.co/'+s.origin,
      artifact:'https://huggingface.co/'+s.repo+'/blob/'+s.revision+'/'+s.file});
  }
  return result.sort((a,b)=>b.record.correct-a.record.correct);
}
export function summary(entries){
  const providers=new Set(entries.filter(e=>e.record.passed).map(e=>e.provider));
  return {tested:entries.length,full:entries.filter(e=>e.record.passed).length,providers:providers.size};
}
export function table(entries){
  return [
    '| 模型开发方 | 模型及版本 | GGUF 发布方 | 本组结果 | 未通过的题目 | 逐题记录 |',
    '| --- | --- | --- | ---: | --- | --- |',
    ...entries.map(e=>{
      const r=e.record;
      return '| '+e.provider+' | ['+e.model+']('+e.description+') | ['+r.source.repo.split('/')[0]+']('+e.artifact+
        ') | '+r.correct+'/'+r.results.length+' | '+(e.missed.join('、')||'无')+' | [JSON]('+e.file+') |';
    })].join('\n');
}

export async function validateAll(entries){
  assert.ok(entries.length>0);
  const seen=new Set(),first=entries[0].record;
  const prompts=log=>log.results.map(r=>r.promptSha256);
  for(const e of entries){
    const log=e.record;
    assert.ok(!seen.has(log.model.sha256),'Repeated model file');
    seen.add(log.model.sha256);
    assert.deepEqual(log.runner,first.runner);
    assert.deepEqual(log.settings,first.settings);
    assert.deepEqual(prompts(log),prompts(first));
    assert.equal(log.workloadSha256,first.workloadSha256);
    await verifyTrial(log);
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const files=records();
  await validateAll(files);
  console.log(table(files));
}
