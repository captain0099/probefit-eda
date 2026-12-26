import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lexicon } from '../src/intent-memory.mjs';
import { checkPhrasing, inputHashes } from '../tools/check-phrasing.mjs';
import { comparison,comparisonTable } from '../tools/compare-phrasing.mjs';
import { choices } from '../src/question.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../examples/'+name+'.json',import.meta.url),'utf8')).cases;
test('operator scenarios, development examples and engineering questions stay separate',()=>{
  const extra=read('operator-scenarios'),other=[...read('questions'),...read('phrasing')];
  const text=extra.map(x=>x.question);
  assert.equal(new Set(text).size,32);
  assert.ok(other.every(q=>!text.includes(q.question)));
  assert.ok(lexicon.flat().every(q=>!text.includes(q)));
  const expected=extra.map(q=>Object.keys(choices).find(k=>choices[k]===q.mode)).join('');
  for(const key of 'ABCD')assert.equal([...expected].filter(x=>x===key).length,8);
  assert.deepEqual(checkPhrasing(expected,'operator'),{correct:32,total:32,missed:[]});
  assert.throws(()=>checkPhrasing(expected));
  assert.throws(()=>inputHashes('../operator'));
  assert.notEqual(inputHashes().suiteSha256,inputHashes('operator').suiteSha256);
  assert.deepEqual(checkPhrasing('??'+expected.slice(2),'operator').missed,['S01','S02']);
});

test('paired language trials have the same seven engines, weights and case IDs, including regressions',()=>{
  const docs=readFileSync(new URL('../docs/phrasing/README.md',import.meta.url),'utf8');
  assert.ok(docs.includes(comparisonTable()));
  const d=comparison('development'),s=comparison('operator');
  assert.deepEqual(d.rows.map(r=>r.id),s.rows.map(r=>r.id));
  assert.equal(new Set(s.rows.map(r=>r.id)).size,7);
  assert.deepEqual([d.total,d.before,d.after,d.improved,d.regressed],[168,154,163,12,3]);
  assert.deepEqual([s.total,s.before,s.after,s.improved,s.regressed],[224,141,181,47,7]);
  for(const trial of [d,s]){
    assert.equal(trial.both+trial.neither+trial.improved+trial.regressed,trial.total);
    assert.equal(trial.before+trial.improved-trial.regressed,trial.after);
  }
  assert.deepEqual(s.stats.filter(x=>x.neither===7).map(x=>x.id),['S06','S09']);
  assert.equal(s.stats.find(x=>x.id==='S15').regressed,4);
});
