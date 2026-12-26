// Summarize the SAME seven model files across two releases. This reader does
// not run a model, open a PCB or confer an engineering acceptance result.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { checkPhrasing,inputHashes } from './check-phrasing.mjs';
import { choices } from '../src/question.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const json=name=>JSON.parse(read(name));
const snapshots={
  development:'5c6cdfbee9822cbff124c85821fcebc441a7f798359f134768510abfa283d645',
  operator:'a5f07130f8307be07dabf64ffd045c277d21105a8f7212ad858e804683ac3438'
};
const baseline=read('docs/models-080/SHA256SUMS.txt').trim().split(/\r?\n/).map(row=>{
  assert.match(row,/^[a-f0-9]{64}  [a-z0-9-]+\.json$/);
  return row.split('  ')[1].slice(0,-5);
});

export function comparison(suite){
  const {suiteSha256,promptsSha256}=inputHashes(suite);
  const key=suite==='operator'?'operator-scenarios':'phrasing';
  const {cases}=json('examples/'+key+'.json');
  const rows=baseline.map(id=>{
    const base=json('docs/models-080/'+id+'.json');
    const readLog=ver=>{
      const name=id+(suite==='operator'?'-operator':'')+'-v0'+ver+'0.json';
      const r=json('docs/phrasing/'+name);
      assert.equal(r.version,'0.'+ver+'.0');
      assert.equal(r.suiteSha256,suiteSha256);
      assert.equal(r.promptsSha256,ver===9?promptsSha256:snapshots[suite]);
      assert.equal(r.modelSha256,base.model.sha256);
      assert.equal(r.engineSha256,base.runner.sha256);
      assert.ok(Date.parse(r.finished)>=Date.parse(r.started));
      const {answers,correct,total,missed}=r;
      assert.deepEqual(checkPhrasing(answers,suite),{correct,total,missed});
      return {name,answers,correct,total,missed};
    };
    return {id,model:base.source.model,a:readLog(8),b:readLog(9)};
  });
  const stats=cases.map(({id,question,mode},i)=>{
    const correct=Object.keys(choices).find(k=>choices[k]===mode);
    assert.ok(correct);
    const counts={both:0,improved:0,regressed:0,neither:0};
    for(const {a,b} of rows){
      const before=a.answers[i]===correct,after=b.answers[i]===correct;
      counts[before?(after?'both':'regressed'):(after?'improved':'neither')]++;
    }
    return {id,question,mode,correct,...counts};
  });
  const sum=key=>stats.reduce((n,row)=>n+row[key],0);
  const before=sum('both')+sum('regressed'),after=sum('both')+sum('improved');
  return {suite,rows,stats,total:rows.length*cases.length,before,after,
    improved:sum('improved'),regressed:sum('regressed'),neither:sum('neither'),both:sum('both')};
}

export function comparisonTable(){
  const extra=comparison('operator'),dev=comparison('development');
  const detail=r=>'['+r.correct+'/'+r.total+']('+r.name+')';
  return [
    '| 同一模型文件 | 开发 0.8 | 开发 0.9 | 口语 0.8 | 口语 0.9 | 口语 0.9 的误判 |',
    '| --- | ---: | ---: | ---: | ---: | --- |',
    ...extra.rows.map(({model,a,b},i)=>{
      const d=dev.rows[i];assert.equal(model,d.model);
      return '| '+[model,detail(d.a),detail(d.b),detail(a),detail(b),b.missed.join('、')||'无'].join(' | ')+' |';
    }),
    '| 合计 | '+dev.before+'/'+dev.total+' | '+dev.after+'/'+dev.total+' | '+extra.before+'/'+extra.total+
      ' | '+extra.after+'/'+extra.total+' | 同一问法分别交给七个模型 |'
  ].join('\n');
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  console.log(comparisonTable());
  for(const key of ['development','operator']){
    const {suite,both,improved,regressed,neither,stats}=comparison(key);
    console.log(suite,{both,improved,regressed,neither});
    for(const r of stats){
      if(r.regressed||!r.both&&!r.improved)console.log(r.id,r.mode,'原对现错',r.regressed,'当前正确',r.both+r.improved,r.question);
    }
  }
}
