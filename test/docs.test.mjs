import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseProbes } from '../src/csv.mjs';
import { samples } from '../tools/render.mjs';
import { audit } from '../src/audit.mjs';
const root=new URL('../',import.meta.url);
const read=file=>readFileSync(new URL(file,root),'utf8');

test('the project guide, review checklist and lab evidence resolve without outside files',()=>{
  const guides=['README.md'];
  function collect(here){
    for(const file of readdirSync(new URL(here,root),{withFileTypes:true})){
      if(file.isDirectory())collect(here+file.name+'/');
      if(file.isFile()&&file.name.endsWith('.md'))guides.push(here+file.name);
    }
  }
  collect('docs/');collect('examples/');guides.push('integrations/mcp/README.md');
  for(const guide of guides){
    for(const match of read(guide).matchAll(/\]\(([^)\s]+)\)/g)){
      const href=match[1];
      if(href.startsWith('https://')||href.startsWith('#'))continue;
      const destination=new URL(href,new URL(guide,root));
      assert.ok(destination.href.startsWith(root.href),guide+' points outside source');
      const file=fileURLToPath(destination);
      if(statSync(file).isDirectory())assert.ok(statSync(new URL('README.md',destination)).isFile());
      if(/^#L\d+$/.test(destination.hash)){
        const lines=readFileSync(file,'utf8').split('\n');
        assert.match(lines[Number(destination.hash.slice(2))-1],/"type":"PAD"/);
      }
    }
  }
  assert.ok(read('README.md').includes('#嘉立创EDA AI生态热身赛'));
  assert.ok(read('site/index.html').includes('#嘉立创EDA AI生态热身赛'));
  assert.equal(read('docs/acceptance.md').match(/^\| A\d+ \|/gm).length,9);
});

test('the two manual CSV rows in the guide identify exactly the expected sides and pads',()=>{
  const block=read('README.md').split('\x60\x60\x60csv\n')[1].split('\x60\x60\x60')[0];
  const {boards:[a,b],plan}=samples();
  const rows=audit(a,b,plan,parseProbes(block)).rows;
  assert.deepEqual(rows.map(r=>[r.id,r.source,r.side,r.status]),
    [['P01','TP01','top','OFF'],['P13','TP13','bottom','KEEP']]);
});
