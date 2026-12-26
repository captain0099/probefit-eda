// Reproducible end-to-end walkthrough, asserting the public CLI contract.
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import {checkReport} from './eda/witness.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=join(root,'out');
mkdirSync(out,{recursive:true});
const dir=mkdtempSync(join(out,'demo-'));
const folder='examples/PF-Link',native=folder+'/evidence/A_Base.csv',plan='examples/plan.json';
const runs=[];
function run(id,to,gate,expected,extra=[],config=plan) {
  const output=relative(root,join(dir,id));
  const args=['cli.mjs','check',folder,'--from','A_Base','--to',to,'--plan',config,'--gate',gate,
    '--out',output,'--json',...extra];
  const proc=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});
  if(proc.error)throw proc.error;
  assert.equal(proc.status,expected,proc.stderr);
  const r=JSON.parse(proc.status===2?proc.stderr:proc.stdout);
  if(expected===2){
    assert.equal(r.error.code,'DATUM_RESIDUAL');
    writeFileSync(join(dir,id+'.json'),JSON.stringify(r,null,2)+'\n');
    console.log('✓ '+id+'  '+r.error.code+'  '+r.error.message);
  }else{
    assert.deepEqual(r,JSON.parse(readFileSync(join(root,output,'report.json'),'utf8')));
    const {keep,common,new:only,none}=r.summary.modes;
    console.log('✓ '+id+'  原位 '+keep+'  共针移位 '+common+'  仅新版 '+only+'  无建议 '+none);
  }
  runs.push({command:['node',...args],exit:proc.status,summary:r.summary??r.error.code});
  return r;
}
const same=run('01-frame','B_Frame','unchanged',0,['--csv',native]);
assert.equal(same.summary.modes.keep,16);
assert.equal(same.fit.angle,90);
const eco=run('02-eco','C_ECO','coverage',3);
assert.deepEqual(eco.summary.modes,{keep:7,common:2,new:4,none:3});
assert.equal(eco.rows.find(x=>x.id==='TP03').status,'WRONG_NET');
const dual=run('03-dual','E_Overlap','dual',0);
assert.deepEqual(dual.summary.modes,{keep:14,common:2,new:0,none:0});
assert.equal(dual.verification.revised.passed,16);
const replay=run('04-replay','E_Overlap','unchanged',0,['--csv',relative(root,join(dir,'03-dual','dual-fixture.csv'))]);
assert.equal(replay.summary.modes.keep,16);
const strict=join(dir,'strict.json');
writeFileSync(strict,JSON.stringify({...dual.config,toleranceMm:.16},null,2)+'\n');
const narrowed=run('05-tolerance','E_Overlap','dual',3,[],relative(root,strict));
assert.equal(narrowed.rows.find(x=>x.id==='TP01').action.mode,'new');
run('06-datum','D_Datum','unchanged',2);
const evidence=[same,eco,dual].map(checkReport);
writeFileSync(join(dir,'independent.json'),JSON.stringify(evidence,null,2)+'\n');
console.log('✓ 原生数据独立核对  '+evidence.reduce((n,r)=>n+r.checks,0)+' 次接触 · 每次 4096 个方向并计入采样误差');
writeFileSync(join(dir,'runs.json'),JSON.stringify(runs,null,2)+'\n');
console.log('\n6 组预期均已核对，包含两次条件未通过和一次定位拦截。');
console.log(dir);
