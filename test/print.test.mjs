import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { render,samples } from '../tools/render.mjs';
import { audit } from '../src/audit.mjs';
import { parseProbes,table } from '../src/csv.mjs';
import { packageReview,reviewCSV } from '../src/exports.mjs';

// Use the exact script shipped to an offline browser, up to DOM startup.
const bundle=render().match(/<script id="boot">([\s\S]+?)<\/script>/)[1];
const core=bundle.split("const payload=JSON.parse($('payload').textContent);")[0];
const draw=new Script(core+'\nreviewSheet(input,origin,warning)');
const sheet=(input,origin='PCB',warning='')=>draw.runInNewContext({input,origin,warning},{timeout:5000});
const {boards:[a,c,e,b],plan}=samples();
const build=(to,patch={},measured=null)=>packageReview(a,to,audit(a,to,{...plan,...patch},measured));
const printed=html=>Array.from(html.matchAll(/<tr data-review-pin="([^"]+)">([\s\S]*?)<\/tr>/g),
  ([,pin,tr])=>[pin,...Array.from(tr.matchAll(/<div>([^<>]*)<\/div>/g),m=>m[1])]);

test('paper sheets keep the actual old-frame positions and signed travel in the CSV for every pin',()=>{
  for(const [next,settings] of [[c,{}],[e,{}],[b,{}],[e,{moveStepMm:.2}],[e,{minPitchMm:4.66}]]){
    const {report}=build(next,settings);
    const html=sheet(report),rows=printed(html);
    assert.equal(rows.length,report.summary.total);
    assert.ok(html.includes(report.verification.ok?'共针表回读通过':'不可导出共针表'));
    assert.ok(html.includes(report.old.sha256));
    assert.ok(html.includes(report.next.sha256));
    assert.ok(html.includes('旧板坐标 mm'));
    assert.ok(html.includes('复核人')&&html.includes('实物验证记录编号'));
    assert.equal((html.match(/class="sheet-box"/g)??[]).length,rows.length);
    const csv=table(reviewCSV(report));
    for(const [i,r] of rows.entries()){
      const [key,id,,net,center,,target,x,y,dx,dy,ma,mb]=r,rec=csv[i];
      assert.equal(id,key);
      assert.equal(id,rec.pin_id);
      assert.equal(net,rec.expected_net);
      assert.equal(center,JSON.parse(rec.center_nets).filter(Boolean).join(' / ')||'未确认');
      assert.equal(target,rec.target_pad||'—');
      for(const [printedValue,field] of [[x,'fixture_x_mm'],[y,'fixture_y_mm'],[dx,'delta_x_mm'],[dy,'delta_y_mm'],
        [ma,'proposed_old_margin_mm'],[mb,'proposed_next_margin_mm']]){
        if(rec[field]==='')assert.equal(printedValue,'—');
        else assert.equal(Number(printedValue),Number(rec[field]),key+' '+field);
      }
    }
  }
});

test('paper sheets flag wrong networks, per-pin radius overrides, near limits and failed readbacks',()=>{
  const {report}=build(c);
  const tp03=printed(sheet(report))[2];
  assert.deepEqual(tp03.slice(3,7),['3V3','GND','仅适用新版','TP04']);
  const measured=parseProbes(build(b,{radiusMm:.200000004}).fixture);
  measured[1].radius=.17;
  const usingCsv=printed(sheet(build(b,{},measured).report,'test.csv'));
  assert.equal(usingCsv[0][2],'顶面 · 0.200000004');
  assert.equal(usingCsv[1][2],'顶面 · 0.17');
  const edge=build(e,{toleranceMm:.1556}).report;
  assert.match(sheet(edge),/接近边界/);
  assert.match(sheet(edge),/<b>临界<\/b>/);
  // Never infer successful CSV verification from the count alone.
  edge.verification={ok:false,message:'导出坐标未能回读'};
  const blocked=sheet(edge);
  assert.match(blocked,/不可导出共针表/);
  assert.match(blocked,/导出坐标未能回读/);
  assert.doesNotMatch(blocked,/共针表回读通过/);
});

test('printing escapes board, net, probe, datum and user-supplied file names and notes',()=>{
  const {report}=build(c);
  const raw='"><img src=x onerror=1>';
  report.old.file=raw;
  report.fit.residuals[0].id=raw;
  report.rows[0].net=raw;
  report.rows[0].nets=[raw];
  report.rows[0].id=raw;
  report.rows[0].action.target=raw;
  const out=sheet(report,raw,raw);
  assert.doesNotMatch(out,/<img|<script/i);
  assert.ok(out.match(/&lt;img/g).length>=8);
});
