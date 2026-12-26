import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { render,samples } from '../tools/render.mjs';
import {audit} from '../src/audit.mjs';
import {packageReview} from '../src/exports.mjs';
const boot=html=>html.match(/<script id="boot">([\s\S]+?)<\/script>/)[1];
const data=html=>JSON.parse(html.match(/<script type="application\/json" id="payload">([\s\S]+?)<\/script>/)[1]);

test('offline artifact is deterministic, standalone and has a valid script hash',()=>{
  const html=render();
  assert.equal(html,render());
  const js=boot(html);
  assert.doesNotThrow(()=>new Script(js));
  assert.ok(html.includes("script-src 'sha256-"+createHash('sha256').update(js).digest('base64')+"'"));
  assert.ok(html.includes("connect-src 'none'"));
  assert.doesNotMatch(html,/<(?:script|img|iframe|link)\b[^>]*(?:src|href)=/i);
  assert.doesNotMatch(js,/\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|eval)\b/);
  const {example:{boards,plan}}=data(html);
  assert.equal(boards.length,6);
  assert.throws(()=>audit(boards[0],boards[5],plan),{code:'DATUM_HOLE'});
  assert.equal(audit(boards[0],boards[1],plan).summary.dualUse,9);
});
test('literal markup from a net or file name stays inert and the packed engine agrees with Node',()=>{
  const {boards:[a,b],plan}=samples();
  b.filename='</script><script>unexpected()</script>.epcb2';
  b.pads[0].net='3 < 4 & 5 > 4';
  const html=render({a,b,plan,measured:null});
  assert.equal((html.match(/<\/script>/g)||[]).length,2);
  assert.ok(!html.includes('<script>unexpected'));
  assert.equal(data(html).state.b.filename,b.filename);
  // Execute the packaged core before the DOM adapter, with the same public inputs.
  const core=boot(html).split('const $=id=>document.getElementById(id);')[0];
  const bundle=new Script(core+'\nJSON.stringify(PF.exports.packageReview(a,b,PF.audit.audit(a,b,plan)))');
  assert.deepEqual(JSON.parse(bundle.runInNewContext({a,b,plan},{timeout:5000})),
    JSON.parse(JSON.stringify(packageReview(a,b,audit(a,b,plan)))));
});

test('the original probe under a proposed destination wins the tap, regardless of drawing order',()=>{
  const html=render();
  const core=boot(html).split("const payload=JSON.parse($('payload').textContent);")[0];
  const resolve=new Script(core+'\nclosestProbe(markers,x,y,direct,touch)');
  const tap=(markers,x,y,direct,touch=false)=>resolve.runInNewContext({markers,x,y,direct,touch},{timeout:2000});
  const tp03={idx:2,x:122,y:388,radius:9},tp04={idx:3,x:148,y:388,radius:9};
  for(const pins of [[tp03,tp04],[tp04,tp03]]){
    assert.equal(tap(pins,148,388,'2'),3);
    assert.equal(tap(pins,122,388,'3',true),2);
    assert.equal(tap(pins,148,400,undefined,true),3);
    assert.equal(tap(pins,148,400,undefined,false),undefined);
    assert.equal(tap(pins,122,348,'2'), '2'); // text label
    assert.equal(tap(pins,175,440,undefined,true),undefined);
  }
  assert.equal(tap([tp03,{...tp03,idx:8}],122,388,'2'),8);
  assert.equal(tap([tp04],122,388,undefined,true),undefined);
});

test('compact selection summary escapes input, separates actual and expected, and resets after filtering',()=>{
  const html=render();
  const code=boot(html).split("const payload=JSON.parse($('payload').textContent);")[0];
  const run=new Script(code+'\ncompactPin(row);');
  const {boards:[a,c],plan}=samples();
  const row=audit(a,c,plan).rows[2];
  const bar={dataset:{}};
  const show=row=>run.runInNewContext({row,document:{getElementById:()=>bar}},{timeout:2000});
  show(row);
  assert.match(bar.innerHTML,/原位错网 · 仅适用新版/);
  assert.match(bar.innerHTML,/预期 3V3 · 原位 GND　建议 TP04/);
  assert.equal(bar.dataset.do,'quickDetail');
  show({...row,nets:['<img src=x>'],id:'<button>'});
  assert.doesNotMatch(bar.innerHTML,/<img|<button/);
  show(null);
  assert.equal(bar.dataset.do,'clear');
  assert.doesNotMatch(bar.innerHTML,/TP04|TP03/);
});

test('the embedded pairing illustration separates the TP09 witness from the four registration holes',()=>{
  const html=render();
  const {boards:[a],renamed:b}=data(html).example;
  const prefix=boot(html).split("const payload=JSON.parse($('payload').textContent);")[0];
  const run=new Script(prefix+'\nconst r=PF.correspondence.pairHoles(a,b);'+
    'mountMaps(a,b,r,true)+mountCandidates(r,false,a,b,true);');
  const p=b.pads.find(p=>p.key==='MH4');
  p.key='<q>'; // a literal key, never a tag
  const view=run.runInNewContext({a,b},{timeout:2500});
  assert.equal(view.match(/data-hole="/g).length,8);
  assert.match(view,/TP09 偏差 0 mm/);
  assert.match(view,/TP09 偏差 42\.832 mm/);
  assert.equal(view.match(/孔位残差最大 0 mm/g).length,2);
  assert.match(view,/&lt;q&gt;/);assert.doesNotMatch(view,/<q>/);
});

test('offline pair explorer reproduces every legal combination and exposes an infeasible pitch',()=>{
  const html=render();
  const {boards:[a],inward:b,jointPlan}=data(html).example;
  const code=boot(html).split("const payload=JSON.parse($('payload').textContent);")[0];
  const run=new Script(code+'\njointCloud(a,b,params,null,info,pair)');
  for(const [pitch,count] of [[4.2,1622],[4.24,169],[4.245,6],[4.247,0]]){
    const params={...jointPlan,minPitchMm:pitch};
    const report=audit(a,b,params);
    const pair=report.allocation.pairs[0];
    const info=pair.ids.map(id=>report.rows.find(row=>row.id===id));
    const show=pair=>run.runInNewContext({a,b,params,pair,info},{timeout:5000});
    const {dots,free,first,chosen,valid,farthest}=show(pair);
    assert.equal(valid.length,count);
    assert.equal(new Set(valid.map(c=>c.join(':'))).size,count);
    assert.equal(free[first[0]][first[1]],false);
    assert.equal(free[farthest[0]][farthest[1]],count>0);
    assert.equal(chosen===null,count===0);
    if(chosen)assert.ok(valid.some(([i,j])=>chosen[0]===i&&chosen[1]===j));
    for(const [i,j] of valid){
      const u=dots[0][i].fixture,v=dots[1][j].fixture;
      assert.ok(Math.hypot(u.x-v.x,u.y-v.y)>=pitch-1e-9);
      if(pitch===4.245)assert.ok(Math.abs(u.y-v.y)>.21);
    }
    assert.equal(show({...pair,eligible:count+1}),null);
    assert.equal(show({...pair,counts:[301,85]}),null);
  }
});

test('renamed project copies show the file stem even when the internal board title is stale',()=>{
  const {boards:[a,,e,,,bore],inward,renamed}=samples();
  const code=boot(render()).split("const payload=JSON.parse($('payload').textContent);")[0];
  const script=new Script(code+'\nboardLabel(b,other)');
  const label=(b,other=a)=>script.runInNewContext({b,other},{timeout:2000});
  assert.equal(label(inward),'E_Inward');
  assert.equal(label(bore),'B_H2_100');
  assert.equal(label(renamed),'B_Renamed');
  assert.equal(label(inward,e),'E_Inward · '+inward.sha256.slice(0,8));
  assert.equal(label({...e,filename:e.uuid+'.epcb2'}),e.title);
});

test('the embedded handoff examples recheck actual pins and escape untrusted station names and nets',()=>{
  const html=render(),{boards:[a,,b],plan,returns}=data(html).example;
  const core=boot(html).split("const payload=JSON.parse($('payload').textContent);")[0];
  const compare=new Script(core+'\nPF.delivery.compareDelivery(a,b,plan,null,text)');
  const run=text=>compare.runInNewContext({a,b,plan,text},{timeout:5000});
  assert.equal(returns.length,5);
  assert.deepEqual(returns.map(({text})=>run(text).state),['BLOCKED','BLOCKED','CHANGED','BLOCKED','MATCH']);
  const variant=returns[4].text.replace('TP01,UART_TX','TP01,<img src=x onerror=alert(1)>');
  const record=run(variant);
  assert.equal(record.ok,false);
  const show=new Script(core+'\nreturnedPin(row)');
  const describe=row=>show.runInNewContext({row,rowIndices:new Map()},{timeout:3000});
  const view=describe(record.rows[0]);
  assert.doesNotMatch(view,/<img |<script>|<iframe/);
  assert.match(view,/&lt;img src=x/);
  const unknown=run(returns[4].text.replace('TP03,3V3','<button>,3V3')).rows.at(-1);
  assert.equal(unknown.status,'EXTRA');
  assert.match(describe(unknown),/&lt;button&gt;/);
  assert.doesNotMatch(describe(unknown),/<button>/);
});

test('the offline artwork exercise runs the real layer parser and keeps hostile labels inert',()=>{
  const html=render(),{boards:[a,,b],plan,cam}=data(html).example;
  const core=boot(html).split("const payload=JSON.parse($('payload').textContent);")[0];
  const run=new Script(core+'\nPF.artwork.checkArtwork(a,b,plan,null,one,two)');
  function check(name,resolve){
    const v=cam[name];
    return run.runInNewContext({a,b:resolve?v.board:b,plan,one:cam.A_Base.files,two:v.files,TextEncoder},{timeout:5000});
  }
  assert.equal(check('E_Overlap').matched,16);
  const prior=check('E_Minus3'),adjusted=check('E_Minus3',true);
  assert.equal(prior.matched,15);assert.equal(adjusted.matched,16);
  assert.equal(adjusted.rows[0].old.point.x,8.1153);
  assert.equal(check('E_Minus5').matched,15);
  assert.throws(()=>check('E_Minus5',true),{code:'CAM_BASE'});
  const p=prior.rows[0];
  p.id=p.next.pad=p.next.net=p.next.fly.name=prior.next.file='<svg onload="hijack()">';
  const detail=new Script(core+'\nartParts(prior,p,"next",null)').runInNewContext({prior,p},{timeout:3000});
  assert.doesNotMatch(detail,/<svg onload=|<script|<img /);
  assert.match(detail,/&lt;svg onload=/);
  assert.match(detail,/GTS 第 36 行/);
  assert.match(detail,/-0\.0206 mm/);
});
