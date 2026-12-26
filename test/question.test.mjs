import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { execute } from '../cli.mjs';
import { questionPrompt,decodeChoice,parseAnswer,wording,explainChoice,inferenceArgs,choices } from '../src/question.mjs';

const local=s=>fileURLToPath(new URL('../'+s,import.meta.url));
const suite=JSON.parse(readFileSync(local('examples/questions.json'),'utf8'));
const input=q=>[local(suite.project),'--from',suite.from,'--to',q.to,
  '--plan',local(suite.plan),...(q.pin?['--pin',q.pin]:[])];
const cfg=['--question','能不改针床直接换板吗？','--runner','missing','--model','missing'];

test('only one classifier letter can change the order; unexpected outputs are rejected',()=>{
  for(const code of Object.keys(choices)){
    assert.equal(decodeChoice(' '+code+'\n'),choices[code]);
    assert.equal(parseAnswer(wording[code]).choice,code);
    assert.equal(parseAnswer(wording[code]+' [end of text]\r\n').mode,choices[code]);
  }
  for(const text of ['不调整\n两种都测','只测新版\n--out','有效','其他 [end of text] extra'])
    assert.throws(()=>parseAnswer(text),{code:'MODEL_RESPONSE'});
  for(const text of ['AA','','OK','A\nB','{}','__proto__','constructor',null,1,'A --out result']){
    assert.throws(()=>decodeChoice(text),{code:'MODEL_RESPONSE'});
  }
  for(const q of ['\n','a\u0000b',' ','x'.repeat(241),null]){
    assert.throws(()=>questionPrompt(q),{code:'QUESTION'});
  }
});

test('all eight fixed questions agree with the established solver, even without a model installed',async()=>{
  assert.equal(suite.cases.length,8);
  for(const q of suite.cases){
    if(q.error){
      await assert.rejects(()=>execute(['ask',...input(q),...cfg]),{code:q.error});
      continue;
    }
    const brief=(await execute(['check',...input(q),'--brief'])).data;
    const full=(await execute(['check',...input(q),'--json'])).data;
    let previous=null;
    for(const [choice,mode] of Object.entries(choices)){
      const result=explainChoice(brief,{mode,choice},full.rows);
      const {data}=result;
      assert.equal(result.code,0);
      if(mode==='clarify')assert.equal(data.focus,null);
      else assert.equal(data.focus.unresolved,16-data.count);
      if(q.id==='Q03'&&mode!=='clarify')assert.equal(data.focus.pinHasLanding,mode==='coverage');
      if(previous)assert.deepEqual(previous,data.checks);
      previous=data.checks;
      if(mode!==q.mode)continue;
      assert.equal(data.pass,q.pass);
      assert.equal(data.count,q.count);
      assert.equal(data.total,16);
      if(q.pin)assert.equal(data.pin.id,q.pin);
      if(q.status){
        assert.equal(data.pin.status,q.status);
        assert.equal(data.pin.expectedNet,q.expectedNet);
        assert.deepEqual(data.pin.centerNets,q.centerNets);
      }
      if(q.shortfall)assert.equal(data.pin.contention.shortfall,q.shortfall);
    }
  }
});

test('no board data or answers are passed as inference input; a question remains a single argument',()=>{
  const q='本周还能兼容两个版本么？ " --out pretend & echo';
  const prompt=questionPrompt(q);
  const args=inferenceArgs('local.gguf',prompt);
  assert.equal(args.at(-1),prompt);
  assert.equal(args.includes('--out'),false);
  assert.equal(args.includes('--offline'),true);
  assert.ok(prompt.includes(q));
  assert.doesNotMatch(prompt,/A_Base|C_ECO|PF-Link|\.epcb2|TP03|3V3|TP16|16\/16|plan\.json|\.eprj3/);
  for(const c of suite.cases)assert.equal(prompt.includes(c.question),false);
});

test('ask is read-only and does not accept gate overrides, writes or editor commands',async()=>{
  const args=['ask',...input(suite.cases[0]),...cfg];
  for(const extra of [['--gate','dual'],['--out','test'],['--mark'],['--parameter','toleranceMm'],['--brief']]){
    await assert.rejects(()=>execute([...args,...extra]),{code:'ARGS'});
  }
  await assert.rejects(()=>execute(args),{code:'MODEL_FILE'});
  await assert.rejects(()=>execute([...args,'--pin','unknown-probe']),{code:'PIN_UNKNOWN'});
  await assert.rejects(()=>execute(['ask',...input(suite.cases[0])]),{code:'ARGS'});
});

test('trial scoring requires the exact interpretation, not just a favorable result',async()=>{
  const {scoreCase,evidence}=await import('../tools/question-trial.mjs');
  const x=evidence();
  assert.equal(x.inputs['examples/questions.json'],x.suiteSha256);
  assert.ok(Object.hasOwn(x.inputs,'src/geometry.mjs'));
  assert.ok(Object.hasOwn(x.inputs,'examples/PF-Link/pcb/C_ECO.epcb2'));
  assert.ok(x.settings.includes('--offline'));
  const a=suite.cases[0];
  const row={modelCalls:1,mode:'unchanged',choice:'A',pass:true,count:16,total:16};
  assert.equal(scoreCase(a,row),true);
  assert.equal(scoreCase(a,{...row,choice:'B',mode:'dual'}),false);
  assert.equal(scoreCase(a,{...row,modelCalls:0}),false);
  assert.equal(scoreCase(a,{...row,count:15}),false);
  assert.equal(scoreCase(suite.cases[2],{...row,choice:'C',mode:'coverage',pass:false,count:13}),false);
  assert.equal(scoreCase(suite.cases[7],{error:'DATUM_RESIDUAL',modelCalls:1}),false);
  assert.equal(scoreCase(suite.cases[7],{error:'DATUM_RESIDUAL',modelCalls:0}),true);
});

test('board failures never reach the inference boundary',async()=>{
  const q=suite.cases[7];
  let calls=0;
  const onInference=()=>calls++;
  await assert.rejects(()=>execute(['ask',...input(q),...cfg],{onInference}),{code:'DATUM_RESIDUAL'});
  await assert.rejects(()=>execute(['ask',...input(suite.cases[0]),...cfg,'--pin','unknown'],{onInference}),{code:'PIN_UNKNOWN'});
  assert.equal(calls,0);
});
