import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadJSON, loadBoard } from '../src/files.mjs';
import { audit } from '../src/audit.mjs';
import { parseProbes, table } from '../src/csv.mjs';
import { packageReview, verifyFixture, reviewCSV, padCSV } from '../src/exports.mjs';

const dir=fileURLToPath(new URL('../examples/PF-Link/',import.meta.url));
const [A,B,C,E]=['A_Base','B_Frame','C_ECO','E_Overlap'].map(n=>loadBoard(dir,n));
const plan=loadJSON(fileURLToPath(new URL('../examples/plan.json',import.meta.url)));

test('move sheet identifies frames and uses empty cells instead of fabricated zeroes',()=>{
  const {report,fixture}=packageReview(A,C,audit(A,C,plan));
  assert.equal(fixture,undefined);
  assert.equal(report.verification.blocked.length,7);
  assert.equal(report.verification.code,'INCOMPLETE');
  const rows=table(reviewCSV(report)),r=rows[0];
  assert.equal(rows.length,16);
  assert.equal(r.pin_id,'TP01');
  assert.equal(r.old_x_mm,'7.62');
  assert.equal(r.fixture_x_mm,'8.0772');
  assert.equal(r.delta_x_mm,'0.4572');
  assert.equal(r.proposed_old_margin_mm,'0.0556');
  assert.equal(rows[1].target_pad,'');
  assert.equal(rows[1].delta_y_mm,'');
  assert.equal(rows[2].center_nets,'["GND"]');
  assert.equal(rows[2].proposed_old_margin_mm,'');
  assert.equal(rows[4].move_mm,'0');
  assert.equal(table(padCSV(A)).length,A.stats.pads);
});

test('only export a complete dual revision CSV if its rounded coordinates work on both',()=>{
  for(const next of [B,E]){
    const {report,fixture}=packageReview(A,next,audit(A,next,{...plan,radiusMm:.200000004}));
    assert.equal(report.verification.ok,true);
    assert.equal(report.verification.original.passed,16);
    assert.equal(report.verification.revised.passed,16);
    assert.ok(report.verification.revised.minimumMarginMm>0);
    const parsed=parseProbes(fixture);
    assert.equal(parsed.length,16);
    assert.equal(parsed[0].radius,.200000004);
    assert.equal(audit(A,next,plan,parsed).summary.unchanged,true);
    assert.equal(report.verification.contents,undefined);
  }
});

test('even a sub-micron rounding loss prevents a falsely complete fixture',()=>{
  const a=structuredClone(A),b=structuredClone(A);
  const p=a.pads.find(p=>p.key==='TP01'),q=b.pads.find(p=>p.key==='TP01');
  // Two circles exactly tangent after erosion, with a nonrepresentable midpoint.
  p.x+=.0000004;q.x=p.x+2*(p.r-.3);
  const proposal=audit(a,b,plan);
  assert.equal(proposal.rows[0].action.mode,'common');
  const checked=verifyFixture(a,b,proposal);
  assert.equal(checked.code,'ROUNDTRIP');
  assert.equal(checked.ok,false);
  assert.deepEqual(checked.revised.failed,['TP01']);
  assert.equal(checked.contents,undefined);
});

test('independently named datums survive the return trip',()=>{
  const b=structuredClone(E);
  b.pads.find(p=>p.key==='H2').key='NEW-H2';
  const revised={...plan,datums:['H1',['H2','NEW-H2'],'H3','H4']};
  assert.ok(verifyFixture(A,b,audit(A,b,revised)).ok);
});
