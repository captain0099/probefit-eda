import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, validatePlan, parseSelection, selectionText } from '../src/plan.mjs';
import { audit } from '../src/audit.mjs';
import { samples } from '../tools/render.mjs';

const {plan,boards:[a]}=samples();

test('drafts can lack datum pairs, never reinterpret invalid tuples, numbers or selectors',()=>{
  assert.deepEqual(validatePlan({},{draft:true}),{...defaults,datums:[]});
  assert.throws(()=>validatePlan({datums:['H1','H2']}),{code:'DATUM_COUNT'});
  for(const [patch,code] of [
    [{datums:Array(129).fill('H1')},'DATUM_COUNT'],
    [{datums:['H1','H2',['H3','H3','H4']]},'DATUM_ID'],
    [{datums:['H1',true,'H3']},'DATUM_ID'],
    [{datums:['H1',['H2','H2\nH4'],'H3']},'DATUM_ID'],
    [{targets:'TP01'},'PLAN_SELECTION'],
    [{sources:null},'PLAN_SELECTION'],
    [{targets:['TP01','TP01']},'PLAN_SELECTION'],
    [{sources:[1]},'PLAN_SELECTION'],
    [{radiusMm:'0.2'},'PLAN_VALUE'],
    [{datumLimitMm:null},'PLAN_VALUE'],
    [{moveStepMm:0.0000001},'PLAN_STEP'],
    [{target:['TP01']},'PLAN_FIELD']
  ])for(const draft of [true,false]){
    assert.throws(()=>validatePlan({...plan,...patch},{draft}),{code});
  }
});

test('text and picker selections preserve literal TEST, brackets, spaces and empty sets',()=>{
  assert.equal(selectionText(),'TEST');
  assert.equal(selectionText(['TEST']),'["TEST"]');
  assert.equal(selectionText([]),'[]');
  for(const list of ['TEST',[],['TEST'],['TEST','A'],['[1]'],['E.1@ab-1','中文'],[' A '],['"B"','&<>']]){
    assert.deepEqual(parseSelection(selectionText(list)),list);
  }
  assert.deepEqual(parseSelection('  TP01 \r\n TP03\n\n'),['TP01','TP03']);
  for(const text of ['  ','[','[null]','["x\\ny"]','[""]','TP01\nTP01','[ "X", "X" ]'])
    assert.throws(()=>parseSelection(text),{code:'PLAN_SELECTION'});
});

test('neither an empty target list nor the key TEST grants blanket contact permission',()=>{
  const board=structuredClone(a);
  board.pads.find(p=>p.key==='TP01').key='TEST';
  const check=targets=>audit(board,board,{...plan,targets:parseSelection(selectionText(targets))});
  assert.equal(check('TEST').summary.covered,16);
  assert.equal(check([]).summary.covered,0);
  const report=check(['TEST']);
  assert.equal(report.summary.covered,1);
  assert.equal(report.rows.find(r=>r.action).action.target,'TEST');
  assert.throws(()=>audit(board,board,{...plan,sources:[]}),{code:'NO_PROBES'});
});
