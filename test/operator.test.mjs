import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lexicon } from '../src/intent-memory.mjs';
import { checkPhrasing, inputHashes } from '../tools/check-phrasing.mjs';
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
