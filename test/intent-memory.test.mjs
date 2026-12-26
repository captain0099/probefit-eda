import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { similarWording,lexicon } from '../src/intent-memory.mjs';
import { choices } from '../src/question.mjs';
import { checkPhrasing } from '../tools/check-phrasing.mjs';
const examples=file=>JSON.parse(readFileSync(new URL('../examples/'+file+'.json',import.meta.url),'utf8')).cases;

test('retrieval uses a fixed bank without board details or questions from either test set',()=>{
  const bank=lexicon.flat();
  assert.deepEqual(lexicon.map(g=>g.length),[16,16,16,16]);
  assert.equal(new Set(bank).size,64);
  for(const line of bank)assert.doesNotMatch(line,/3V3|GND|TP[0-9]|PF-Link|A_Base|E_Overlap|\.epcb2|\.eprj3/);
  for(const {question} of [...examples('questions'),...examples('phrasing')]){
    assert.equal(bank.includes(question),false);
    const selected=similarWording(question);
    assert.deepEqual(selected,similarWording(question));
    assert.equal(new Set(selected.map(x=>x.line)).size,8);
    for(const {choice,line} of selected){
      assert.ok(lexicon['ABCD'.indexOf(choice)]?.includes(line));
    }
  }
});
test('normalization is stable, empty matches mix all four categories, results cannot alter the bank',()=>{
  const plain=lexicon[1][1],first=similarWording(plain);
  assert.equal(first.at(-1).line,plain);
  const spacing=plain.replace('，',' ＃　');
  assert.deepEqual(similarWording(spacing),first);
  assert.equal(similarWording('🪐🌒').map(e=>e.choice).sort().join(''),'AABBCCDD');
  first[0].line='overwritten';
  assert.notEqual(similarWording(plain)[0].line,'overwritten');
  assert.throws(()=>{lexicon[0][0]='changed';},TypeError);
});
test('the development set is balanced and errors or missing answers cannot masquerade as hits',()=>{
  const dev=examples('phrasing');
  const inverse=Object.fromEntries(Object.entries(choices).map(([k,v])=>[v,k]));
  const labels=dev.map(x=>inverse[x.mode]).join('');
  assert.equal([...labels].sort().join(''),'AAAAAABBBBBBCCCCCCDDDDDD');
  assert.deepEqual(checkPhrasing(labels),{correct:24,total:24,missed:[]});
  assert.deepEqual(checkPhrasing('?'+labels.slice(1)),{correct:23,total:24,missed:['L01']});
  assert.throws(()=>checkPhrasing(labels.slice(1)));
  assert.throws(()=>checkPhrasing(labels.slice(1)+'!'));
});
