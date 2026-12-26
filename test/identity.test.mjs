import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {samples} from '../tools/render.mjs';
import {audit, watchBandMm} from '../src/audit.mjs';
import {packageReview,reviewCSV} from '../src/exports.mjs';
import {table} from '../src/csv.mjs';
import {execute} from '../cli.mjs';

const {boards:[A,,E],plan}=samples();
const config='examples/plan.json',folder='examples/PF-Link';

test('only source bytes, not absolute paths, identify the two input PCBs',async()=>{
  const report=audit(A,E,plan);
  for(const meta of [report.old,report.next]){
    const file=new URL('../examples/PF-Link/pcb/'+meta.file,import.meta.url);
    assert.equal(meta.sha256,createHash('sha256').update(readFileSync(file)).digest('hex'));
    assert.equal(/[/:\\]/.test(meta.file),false);
  }
  assert.notEqual(report.old.sha256,report.next.sha256);
  const same=await execute(['check',folder,'--from','A_Base','--to','A_Base','--plan',config]);
  assert.equal(same.data.old.sha256,same.data.next.sha256);
  assert.match(same.text,/同版复核/);
  assert.equal(same.code,0);
});

test('a small positive, zero or small negative slack is called out without relaxing any gate',()=>{
  const old=structuredClone(A);
  for(const [value,watch,allowed] of [[.10,false,true],[.154,true,true],[.1556,true,true],[.156,false,false]]){
    const {report:r}=packageReview(old,E,audit(old,E,{...plan,toleranceMm:value}));
    assert.equal(r.verification.ok,allowed);
    if(value>.1556){
      // Losing a shared solution does not mean the new-only centered
      // placement is near its own edge.
      assert.equal(r.rows[0].action.mode,'new');
    }
    const row=r.rows[0],csv=table(reviewCSV(r))[0];
    assert.equal(r.marginWatch.bandMm,.002);
    assert.equal(r.marginWatch.ids.includes(row.id),watch);
    assert.equal(csv.within_2um_of_limit,watch?'proposedA|proposedB':'');
  }
  for(const offset of [-.0005,0,.0005]){
    const single={...plan,sources:['TP01'],targets:['TP01'],toleranceMm:.6128-offset};
    const {report:r}=packageReview(A,A,audit(A,A,single));
    assert.deepEqual(r.marginWatch.ids,['TP01']);
    assert.ok(Math.abs(r.rows[0].sourceMargin-offset)<1e-9);
    assert.equal(r.verification.ok,offset>=0);
  }
  assert.equal(watchBandMm,.002);
});
