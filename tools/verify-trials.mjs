// Validate the saved public evidence against current code and the board
// solver. This does not rerun any LLM or authenticate how the record was
// made. To measure model behavior use tools/question-trial.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execute } from '../cli.mjs';
import { evidence, scoreCase } from './question-trial.mjs';
import { choices, wording, questionPrompt, focusFacts } from '../src/question.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const suite=JSON.parse(readFileSync(join(root,'examples/questions.json'),'utf8'));
const checksum=s=>createHash('sha256').update(s).digest('hex');
const digest=/^[0-9a-f]{64}$/;

export async function verifyTrial(log){
  const known=evidence();
  for(const [key,v] of Object.entries(known))assert.deepEqual(log[key],v,key);
  assert.ok(Number.isSafeInteger(log.model.bytes)&&log.model.bytes>4);
  assert.match(log.model.sha256,digest);
  assert.match(log.runner.sha256,digest);
  assert.ok(Date.parse(log.finished)>=Date.parse(log.started));
  assert.equal(log.results.length,suite.cases.length);
  let passed=0,attempts=0;
  for(const [i,q] of suite.cases.entries()){
    const r=log.results[i];
    assert.equal(r.id,q.id);
    const cmd=['check',join(root,suite.project),'--from',suite.from,'--to',q.to,
      '--plan',join(root,suite.plan),'--brief',...(q.pin?['--pin',q.pin]:[])];
    if(q.error){
      await assert.rejects(()=>execute(cmd),{code:q.error});
      assert.equal(r.error,q.error);
      assert.equal(r.modelCalls,0);
      assert.equal(r.promptSha256,undefined);
      assert.equal(r.checks,undefined);
    }else{
      const {data:b}=await execute(cmd);
      const s=b.summary;
      const checks={
        unchanged:{pass:s.unchanged,count:s.modes.keep},
        dual:{pass:b.verification.ok,count:s.dualUse},
        coverage:{pass:s.covered===s.total,count:s.covered}
      };
      const empty={pass:null,count:null};
      assert.deepEqual(checks[q.mode]??empty,{pass:q.pass,count:q.count});
      assert.equal(r.modelCalls,1);
      attempts+=r.modelCalls;
      assert.equal(r.promptSha256,checksum(questionPrompt(q.question)));
      if(r.error){
        assert.ok(['MODEL_RESPONSE','MODEL_RUN'].includes(r.error));
        assert.equal(r.choice,undefined);
      }else{
        assert.ok(Object.hasOwn(choices,r.choice));
        assert.equal(r.mode,choices[r.choice]);
        assert.equal(r.answer,wording[r.choice]);
        assert.equal(r.total,s.total);
        assert.deepEqual(r.checks,checks);
        const {data:full}=await execute(cmd.filter(s=>s!=='--brief'));
        assert.deepEqual(r.focus,focusFacts(r.mode,full.rows,b));
        assert.deepEqual({pass:r.pass,count:r.count},checks[r.mode]??empty);
        if(q.pin){
          const {id,status,expectedNet,centerNets,contention}=b.pin;
          assert.deepEqual(r.pin,{id,status,expectedNet,centerNets,...(contention?{contention}:{})});
        }else assert.equal(r.pin,undefined);
      }
    }
    const ok=scoreCase(q,r);
    assert.equal(r.ok,ok,q.id);
    if(ok)passed++;
  }
  assert.equal(log.correct,passed);
  assert.equal(log.passed,passed===suite.cases.length);
  return {correct:passed,total:suite.cases.length,attempts};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  assert.ok(process.argv.length>2,'node tools/verify-trials.mjs <record.json> ...');
  for(const file of process.argv.slice(2)){
    const log=JSON.parse(readFileSync(file,'utf8'));
    const result=await verifyTrial(log);
    console.log(log.model.sha256.slice(0,12),result.correct+'/'+result.total,
      result.attempts+' inference attempts, board evidence consistent');
  }
}
