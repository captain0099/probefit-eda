import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url)), project='examples/PF-Link';
const cmd=(...args)=>spawnSync(process.execPath,['cli.mjs',...args],{cwd:root,encoding:'utf8'});
const check=(to,...args)=>cmd('check',project,'--from','A_Base','--to',to,'--plan','examples/plan.json',...args);
function privateDir(t){
  const out=join(root,'out');mkdirSync(out,{recursive:true});
  const tmp=mkdtempSync(join(out,'test-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  return tmp;
}

test('inspect each board by project, index and direct source',t=>{
  const dst=join(privateDir(t),'库存');
  const r=cmd('inspect',project,'--out',dst,'--json');
  assert.equal(r.status,0,r.stderr);
  const boards=JSON.parse(r.stdout).boards;
  assert.equal(boards.length,5);
  assert.ok(existsSync(join(dst,'5.pads.csv')));
  for(const args of [[project+'/PF-Link.eprj3','--board','A_Base'],[project+'/pcb/A_Base.epcb2']]){
    const one=cmd('inspect',...args,'--json');
    assert.equal(one.status,0,one.stderr);
    assert.deepEqual(JSON.parse(one.stdout).boards[0].stats,boards[0].stats);
  }
});

test('gate, human explanation and refusal of stale outputs',t=>{
  const dir=join(privateDir(t),'复核 输出');
  const r=check('C_ECO','--out',dir,'--pin','TP03','--gate','coverage');
  assert.equal(r.status,3,r.stderr);
  assert.match(r.stdout,/GND/);
  assert.ok(!existsSync(join(dir,'dual-fixture.csv')));
  const file=join(dir,'report.json'), before=readFileSync(file,'utf8');
  assert.equal(JSON.parse(before).gate.passed,false);
  const retry=check('B_Frame','--out',dir,'--json');
  assert.equal(retry.status,2);
  assert.equal(JSON.parse(retry.stderr).error.code,'OUT_EXISTS');
  assert.equal(readFileSync(file,'utf8'),before);
});

test('invalid inputs stop before creating any report',t=>{
  const dir=join(privateDir(t),'no-result');
  for(const [board,code,args] of [['D_Datum','DATUM_RESIDUAL',[]],['C_ECO','PIN_UNKNOWN',['--pin','TP98']],
    ['B_Frame','ARGS',['--gate','x']],['C_ECO','ARGS',['--from','A_Base']],['B_Frame','ARGS',['--gatee','dual']]]){
    const r=check(board,'--out',dir,'--json',...args);
    assert.equal(r.status,2,r.stderr);
    assert.equal(r.stdout,'');
    assert.equal(JSON.parse(r.stderr).error.code,code);
    assert.ok(!existsSync(dir));
  }
});
test('two separate inputs and a measured native needle list',()=>{
  const r=cmd('check',project+'/pcb/A_Base.epcb2',project+'/pcb/E_Overlap.epcb2',
    '--csv',project+'/evidence/A_Base.csv','--plan','examples/plan.json','--gate','dual','--json');
  assert.equal(r.status,0,r.stderr);
  assert.equal(JSON.parse(r.stdout).verification.original.passed,16);
});
