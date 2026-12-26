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
