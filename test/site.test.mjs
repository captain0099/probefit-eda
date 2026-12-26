import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { createHash } from 'node:crypto';
import { webFiles,firstPaint } from '../tools/site.mjs';
import { render } from '../tools/render.mjs';

test('the manual video page uses local artifacts, working chapters, and the standalone tool',()=>{
  for(const branch of ['prototype','main']){
    const files=webFiles(branch),html=files['index.html'];
    assert.equal(files['ProbeFit.html'],render());
    assert.equal(html.includes('@@'),false);
    assert.ok(html.includes('#嘉立创EDA AI生态热身赛'));
    assert.ok(html.includes('/tree/'+branch+'"'));
    assert.ok(html.includes('/blob/'+branch+'/docs/acceptance.md'));
    assert.ok(html.includes('/blob/'+branch+'/docs/native/README.md'));
    assert.ok(html.includes('ProbeFit.html#steps/TP01'));
    assert.ok(html.includes('ProbeFit.html#pitch/TP01'));
    assert.ok(html.includes('ProbeFit.html#bore')&&html.includes('/examples/bore-check/README.md'));
    assert.equal(html.match(/<article>/g).length,6);
    assert.ok(html.includes('href="#models"')&&html.includes('/docs/questions.md'));
    assert.ok(html.includes('5 / 7')&&html.includes('Q02、Q05')&&html.includes('/docs/models/ernie45-03.json'));
    assert.ok(html.includes('ProbeFit.html#eco/TP16')&&html.includes('/docs/contention.md'));
    assert.doesNotThrow(()=>new Script(files['player.js']));
    const times=[...html.matchAll(/data-seconds="([\d.]+)"/g)].map(m=>Number(m[1]));
    assert.deepEqual(times,[0,12,23.5,42,51,77.5,92,120.5,130]);
    assert.ok(html.includes('ProbeFit.html#eco/TP03')&&html.includes('ProbeFit.html#dual/TP01')&&html.includes('ProbeFit.html#datum'));
    assert.doesNotMatch(html,/<(?:img|script|video|source)\b[^>]+src="https?:/i);
    assert.match(files['ProbeFit.zh-CN.srt'],/00:02:28,000/);
  }
});
test('the first screen is one document and videos wait for deliberate playback',()=>{
  const files=webFiles();
  const html=firstPaint({...files,'poster-1024.webp':Buffer.from('dummy poster')});
  assert.match(html,/poster="data:image\/webp;base64,/);
  assert.match(html,/preload="none"/);
  assert.doesNotMatch(html,/src="player\.js"|href="style\.css"|src="mark\.svg"/);
  for(const tag of ['script','style']){
    const source=html.split('<'+tag+'>')[1].split('</'+tag+'>')[0];
    const hash=createHash('sha256').update(source).digest('base64');
    assert.ok(html.includes(tag+"-src 'sha256-"+hash+"'"));
  }
});

test('caption times cover the entire talk without gaps or overlaps',()=>{
  const files=webFiles();
  const time=s=>s.split(':').reduce((r,n)=>r*60+Number(n),0);
  const cues=[...files['ProbeFit.zh-CN.vtt'].matchAll(/^([\d:.]+) --> ([\d:.]+)$/gm)];
  let cursor=0;
  for(const [,a,b] of cues){
    assert.equal(time(a),cursor);assert.ok(time(b)>cursor);
    cursor=time(b);
  }
  assert.equal(cursor,148);
  assert.equal(files['index.html'].match(/<p><time>/g).length,cues.length);
});
