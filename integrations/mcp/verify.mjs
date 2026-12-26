// Real stdio, not an in-memory mock. Each connection launches only the
// bundled MCP server over the public PF-Link coupons. No LLM or API key.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { VERSION } from '../../src/audit.mjs';

const args=process.argv.slice(2);
assert.ok(!args.length||(args.length===2&&args[0]==='--out'&&/\.json$/i.test(args[1])),
  'Usage: node verify.mjs [--out new-file.json]');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=['engine.mjs','server.mjs','verify.mjs','package-lock.json'];
const inputs=Object.fromEntries(files.map(f=>[f,hash(readFileSync(new URL(f,import.meta.url)))]));
const sdk=JSON.parse(readFileSync(new URL('package.json',import.meta.url)));
const log={schema:'probefit.mcp-verification.v1',version:VERSION,node:process.version,inputs,
  sdk:{...sdk.dependencies,...sdk.devDependencies},datasets:[],checks:[],started:new Date().toISOString()};
const entry=fileURLToPath(new URL('server.mjs',import.meta.url));
const examples=fileURLToPath(new URL('../../examples/',import.meta.url));
const local=['--old',join(examples,'PF-Link/pcb/A_Base.epcb2'),'--new',join(examples,'PF-Link/pcb/E_Overlap.epcb2'),
  '--plan',join(examples,'plan.json'),'--csv',join(examples,'PF-Link/evidence/A_Base.csv'),
  '--cam-a',join(examples,'mask-check/A_Base'),'--cam-b',join(examples,'mask-check/E_Minus3')];
const versions={legacy:'2025-11-25',auto:'2026-07-28'};
const clean=x=>assert.doesNotMatch(JSON.stringify(x),/\.epcb2|\.eprj3|\.csv|\.gguf|\.GTS|\.json|[A-Za-z]:\\\\|\/Users\/|\/home\/|file:\/\//i);
const close=(v,x)=>assert.ok(Number.isFinite(v)&&Math.abs(v-x)<1e-9);

async function connect(mode,dataset,args,check){
  const client=new Client({name:'probefit-verifier',version:VERSION},{versionNegotiation:{mode}});
  const transport=new StdioClientTransport({command:process.execPath,args:[entry,...args],stderr:'pipe'});
  let errors='',snapshot;
  const replies=[],refusals=[];
  transport.stderr?.on('data',s=>{errors+=s.toString();});
  try{
    await client.connect(transport);
    const version=client.getNegotiatedProtocolVersion();
    assert.equal(version,versions[mode]);
    assert.equal(client.getServerVersion().version,VERSION);
    const {tools}=await client.listTools();
    const names=tools.map(t=>t.name).sort();
    for(const t of tools){
      assert.equal(t.annotations.readOnlyHint,true);assert.equal(t.annotations.openWorldHint,false);
      assert.equal(t.annotations.destructiveHint,false);assert.equal(t.annotations.idempotentHint,true);
      assert.equal(t.inputSchema.additionalProperties,false);
    }
    async function call(name,params={},error=false){
      const result=await client.callTool({name,arguments:params});
      assert.equal(Boolean(result.isError),error,name);
      const data=result.structuredContent;
      assert.deepEqual(data,JSON.parse(result.content[0].text));
      clean(data);replies.push({name,params,data});
      assert.equal(data.dataset,dataset);
      assert.equal(data.version,VERSION);assert.equal(data.scope,'design-only');
      assert.match(data.snapshot,/^[0-9a-f]{24}$/);
      snapshot??=data.snapshot;
      assert.equal(data.snapshot,snapshot);
      if(error){
        assert.ok(!data.result&&data.error);
        return data.error;
      }
      assert.ok(!data.error&&data.result);
      return data.result;
    }
    async function reject(name,params){
      let refused=false;
      try{refused=!!(await client.callTool({name,arguments:params})).isError;}
      catch(e){if(e.code===-32602||e.code===-32601)refused=true;else throw e;}
      assert.equal(refused,true,'unexpected tool or argument accepted');
      refusals.push({name,params});
    }
    await check(call,reject,names);
    const record={dataset,snapshot,names,replies,refusals};
    const digest=hash(JSON.stringify(record));
    if(mode==='legacy')log.datasets.push(record);
    else assert.deepEqual(record,log.datasets.find(s=>s.dataset===dataset));
    log.checks.push({version,dataset,replies:replies.length,refusals:refusals.length,digest});
    console.log([version,dataset,names.length+' tools',replies.length+' checked replies',snapshot].join('  '));
  }finally{
    await client.close();
    assert.equal(errors,'');
  }
}

for(const mode of ['legacy','auto']){
  const sample=(name,f)=>connect(mode,'example:'+name,['--example',name],f);
  await sample('eco',async (call,reject,names)=>{
    assert.deepEqual(names,['probe_check','probe_pin','probe_study']);
    const ask=gate=>call('probe_check',{gate});
    const counts=await Promise.all(['unchanged','dual','coverage'].map(ask));
    assert.deepEqual(counts.map(r=>r.gate.count),[7,9,13]);
    assert.ok(counts.every(r=>!r.gate.passed&&!r.allSuppliedChecksPass));
    const {pin:p}=await call('probe_pin',{id:'TP03'});
    assert.equal(p.expectedNet,'3V3');assert.deepEqual(p.centerNets,['GND']);
    assert.equal(p.action.target,'TP04');assert.equal(p.action.mode,'new');
    assert.equal((await call('probe_pin',{id:'TP16'})).pin.contention.shortfall,1);
    assert.equal((await call('probe_pin',{id:'TP99'},true)).code,'NO_PIN');
    await reject('probe_check',{gate:'dual',file:'unbound'});
    await reject('probe_cam',{});
    assert.deepEqual(await ask('dual'),counts[1]);
  });
  await sample('dual',async(call,reject)=>{
    const before=await call('probe_check',{gate:'dual'});
    assert.ok(before.allSuppliedChecksPass);assert.deepEqual(before.attachments,{});
    const s=await call('probe_study',{parameter:'toleranceMm',values:[.16,.1556,.1]});
    assert.deepEqual(s.samples.map(r=>r.summary.dualUse),[16,16,15]);
    assert.deepEqual(s.samples.map(r=>r.verified),[true,true,false]);
    await reject('probe_study',{parameter:'toleranceMm',values:[1,2,3,4,5,6]});
    assert.deepEqual(await call('probe_check',{gate:'dual'}),before);
  });
  await sample('frame',async call=>{
    const result=await call('probe_check',{gate:'unchanged'});
    assert.equal(result.gate.count,16);assert.ok(result.allSuppliedChecksPass);
  });
  await sample('datum',async call=>{
    assert.equal((await call('probe_check',{gate:'dual'},true)).code,'DATUM_RESIDUAL');
    assert.equal((await call('probe_pin',{id:'TP03'},true)).code,'DATUM_RESIDUAL');
  });
  await sample('mask',async(call,reject,names)=>{
    assert.deepEqual(names,['probe_cam','probe_check','probe_delivery','probe_pin','probe_study']);
    const c=await call('probe_check',{gate:'dual'});
    assert.ok(c.gate.passed&&!c.allSuppliedChecksPass);
    assert.deepEqual(c.attachments.artwork,await call('probe_cam'));
    assert.deepEqual(c.attachments.delivery,await call('probe_delivery'));
    assert.equal(c.attachments.delivery.counts.BLOCKED,1);
    assert.equal(c.attachments.artwork.matched,15);
    const {pin}=await call('probe_cam',{id:'TP01'});
    close(pin.next.copperMm,.0556);close(pin.next.openingMm,-.0206);
    assert.deepEqual(pin.next.issues,['MASK_SHAPE','MASK_OUT']);
  });
  await connect(mode,'local',local,async(call,reject,names)=>{
    assert.deepEqual(names,['probe_cam','probe_check','probe_study']);
    await reject('probe_pin',{id:'TP01'});
    await reject('probe_cam',{id:'TP01'});
    const c=await call('probe_check',{gate:'dual'});
    assert.doesNotMatch(JSON.stringify(c),/TP01|UART_TX|A_Base|E_Overlap|8\.0772/);
    assert.ok(c.gate.passed&&!c.allSuppliedChecksPass);
    assert.deepEqual(c.attachments.artwork,await call('probe_cam'));
  });
}
log.finished=new Date().toISOString();
if(args.length){
  clean(log.datasets);
  writeFileSync(args[1],JSON.stringify(log,null,2)+'\n',{flag:'wx'});
}
console.log('OK  Both MCP revisions returned the expected design, delivery, CAM and stop decisions.');
