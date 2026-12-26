import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { samples,render } from '../tools/render.mjs';
import { audit,VERSION } from '../src/audit.mjs';
import { packageReview } from '../src/exports.mjs';
import { checkBrief,studyBrief,briefSchema,errorBrief } from '../src/brief.mjs';
import { study } from '../src/study.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const run=(args,code)=>{
  const r=spawnSync(process.execPath,['cli.mjs',...args],{cwd:root,shell:false,encoding:'utf8'});
  assert.equal(r.status,code);
  assert.equal(code===2?r.stdout:r.stderr,'');
  const data=JSON.parse(code===2?r.stderr:r.stdout);
  assert.equal(data.schema,briefSchema);assert.equal(data.version,VERSION);
  return data;
};

test('execute the four skill exercises, including a failed dual-use condition with a valid report',()=>{
  const skill=readFileSync(new URL('../skills/probefit-eda/SKILL.md',import.meta.url),'utf8');
  const lines=skill.split(/\r?\n/).filter(l=>l.startsWith('node cli.mjs '));
  assert.equal(lines.length,4);
  const [unchanged,eco,dual,change]=lines.map((line,i)=>{
    // Only exercise this repository's CLI on the dedicated public example.
    assert.match(line,/^node cli\.mjs (check|study) examples\/PF-Link --from A_Base --to [BCE]_\w+ --plan examples\/plan\.json [-\w., ]+ --brief$/);
    assert.doesNotMatch(line,/--out|--csv|--editor|--session/);
    return run(line.split(' ').slice(2),[0,3,0,0][i]);
  });
  assert.equal(unchanged.summary.modes.keep,16);
  assert.equal(unchanged.pin,undefined);
  assert.equal(eco.summary.covered,13);
  assert.equal(eco.summary.dualUse,9);
  assert.deepEqual(eco.gate,{name:'dual',passed:false});
  assert.deepEqual(eco.pin.centerNets,['GND']);
  assert.equal(eco.pin.expectedNet,'3V3');
  assert.equal(eco.pin.action.mode,'new');
  assert.equal(eco.pin.action.target,'TP04');
  assert.equal(dual.pin.action.mode,'common');
  assert.ok(Math.abs(dual.pin.action.fixtureDeltaMm.x-.4572)<1e-8);
  assert.equal(dual.verification.ok,true);
  assert.deepEqual(change.samples.map(s=>s.summary.dualUse),[16,16,15]);
  assert.deepEqual(change.samples.map(s=>s.verified),[true,true,false]);
  assert.equal(change.changed,1);
});

test('aggregates exclude all human identifiers, paths, hashes, settings and raw diagnostic strings',()=>{
  const {plan,boards:[a,c]}=samples();
  for(const b of [a,c]){
    b.title=b.filename=b.project=b.sha256='hidden';
    b.warnings.push('hidden');
    for(const p of b.pads){p.uid='hidden-'+p.uid;if(p.net)p.net='hidden-'+p.net;}
  }
  const {report}=packageReview(a,c,audit(a,c,plan));
  report.summary.status.hidden=3;
  const brief=checkBrief(report);
  assert.equal(brief.cautions.sameFileContent,true);
  assert.ok(brief.cautions.boardWarnings>=2);
  assert.equal(brief.summary.status.WRONG_NET,2);
  const compare=studyBrief(study(a,c,plan,null,'toleranceMm','0.10,0.15'));
  for(const obj of [brief,compare]){
    assert.doesNotMatch(JSON.stringify(obj),/hidden|TP03|GND|UART|\.epcb2|datumLimitMm|radiusMm|H[1-4]/);
    assert.ok(JSON.stringify(obj).length<1500);
  }
  const one=JSON.stringify(checkBrief(report,report.rows[2]));
  assert.match(one,/hidden-GND/);
  assert.doesNotMatch(one,/TP01|TP02|TP05|UART|sha256|centerMm/);
  assert.match(render(),/ProbeFit-brief\.json/);
});

test('brief errors preserve exit 2 and omit request arguments, local paths, coordinates and old counts',()=>{
  const check=['check','examples/PF-Link','--from','A_Base','--to','D_Datum','--plan','examples/plan.json','--brief'];
  const halted=run(check,2);
  assert.deepEqual(halted,errorBrief('DATUM_RESIDUAL'));
  assert.deepEqual(run([...check,'--json'],2),errorBrief('ARGS'));
  const missing=run(['check','nonexistent-private-revision.epcb2','--plan','examples/plan.json','--brief'],2);
  assert.doesNotMatch(JSON.stringify(missing),/nonexistent|epcb2|cwd|[\\\/]|status|summary/);
});
