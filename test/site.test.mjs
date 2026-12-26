import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { createHash } from 'node:crypto';
import { webFiles,firstPaint } from '../tools/site.mjs';
import { render } from '../tools/render.mjs';
import { readFileSync } from 'node:fs';
import { comparison } from '../tools/compare-phrasing.mjs';
import { records } from '../tools/model-table.mjs';

test('the manual video page uses local artifacts, working chapters, and the standalone tool',()=>{
  for(const branch of ['prototype','main']){
    const files=webFiles(branch),html=files['index.html'];
    assert.equal(files['ProbeFit.html'],render());
    assert.equal(html.includes('@@'),false);
    assert.ok(html.includes('#嘉立创EDA AI生态热身赛'));
    assert.ok(html.includes('/tree/'+branch+'"'));
    assert.ok(html.includes('/blob/'+branch+'/docs/acceptance.md'));
    assert.ok(html.includes('/blob/'+branch+'/integrations/mcp/README.md'));
    assert.ok(html.includes('/blob/'+branch+'/docs/native/README.md'));
    assert.ok(html.includes('ProbeFit.html#steps/TP01'));
    assert.ok(html.includes('ProbeFit.html#pitch/TP01'));
    assert.ok(html.includes('ProbeFit.html#bore')&&html.includes('/examples/bore-check/README.md'));
    assert.ok(html.includes('ProbeFit.html#mounts')&&html.includes('/examples/mount-check/README.md'));
    assert.equal(html.match(/<article>/g).length,11);
    assert.ok(html.includes('ProbeFit.html#seating')&&html.includes('/examples/seating/README.md'));
    assert.ok(html.includes('ProbeFit.html#mask')&&html.includes('/examples/mask-check/README.md'));
    assert.ok(html.includes('ProbeFit.html#delivery')&&html.includes('/examples/delivery/README.md'));
    assert.ok(html.includes('ProbeFit.html#paired/TP01')&&html.includes('/examples/paired-grid/README.md'));
    assert.ok(html.includes('href="#models"')&&html.includes('/docs/questions.md'));
    assert.ok(html.includes('/docs/models/ernie45-03.json')&&html.includes('/docs/print/README.md'));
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
  assert.equal(files['index.html'].split('<details id="opening">')[0].match(/<p><time>/g).length,cues.length);
});

test('reviewing an item displays the actual selected intent and solver count for every model',()=>{
  const entries=records(),html=webFiles()['index.html'];
  const cases=JSON.parse(readFileSync(new URL('../examples/questions.json',import.meta.url),'utf8')).cases;
  const rows=[...html.matchAll(/<tr><th scope="row">([\s\S]*?)<\/tr>/g)].map(r=>r[1]);
  assert.equal(rows.length,entries.length);
  assert.match(html,/data-pick="Q05"[^>]*aria-pressed="true"/);
  for(const q of cases){
    assert.ok(html.includes('data-pick="'+q.id+'"'));
    assert.ok(html.includes(q.question));
    assert.ok(html.includes(q.error??(q.count===null?'不给针数':' · '+q.count+' 根')));
    for(const [index,e] of entries.entries()){
      const r=e.record.results.find(item=>item.id===q.id);
      const row=rows[index];
      assert.ok(row.includes('/docs/models/'+e.file));
      const key='data-response="'+q.id+'"';
      assert.equal(row.split(key).length,2);
      const recorded=row.split(key)[1].split('</div>')[0];
      assert.equal(recorded.startsWith(' hidden'),q.id!=='Q05');
      assert.ok(recorded.includes(r.ok?'符合':'不符'));
      assert.ok(recorded.includes(r.modelCalls===0?'未调用':r.error?'运行异常':r.answer));
      if(Number.isInteger(r.count))assert.ok(recorded.includes(' · '+r.count+' 根'));
      else assert.doesNotMatch(recorded,/\d+ 根/);
    }
  }
});

test('the phrasing exercise keeps all 32 questions and every before/after answer aligned',()=>{
  const html=webFiles()['index.html'];
  const {rows,stats}=comparison('operator');
  const options=[...html.matchAll(/<option value="(S\d\d)" data-mode="([ABCD])" data-clue="([^"]+)">([^<]+)<\/option>/g)];
  assert.equal(options.length,stats.length);
  for(const [i,[,id,mode,clue,label]] of options.entries()){
    assert.equal(id,stats[i].id);
    assert.equal(label,id+'　'+stats[i].question);
    assert.equal(mode,stats[i].correct);
    assert.ok(clue.length>5);
  }
  const measured=[...html.matchAll(/<tr data-before="([ABCD?]+)" data-after="([ABCD?]+)"><th scope="row">([^<]+)<\/th>/g)];
  assert.deepEqual(measured.map(m=>m.slice(1)),rows.map(r=>[r.a.answers,r.b.answers,r.model]));
  assert.ok(html.includes('47 次由错变对，7 次由对变错'));
  assert.doesNotMatch(webFiles()['player.js'],/\b(fetch|WebSocket|XMLHttpRequest|localStorage|sessionStorage)\b/);
});


test('the additional CAM walkthrough has separate captions, a direct link and no eager poster request',()=>{
  const files=webFiles(),html=files['index.html'];
  assert.match(html,/<details id="opening">/);
  assert.match(html,/href="#opening"/);
  assert.match(html,/src="ProbeFit-mask-web\.mp4"/);
  assert.match(html,/href="ProbeFit-mask\.mp4" download/);
  const video=html.match(/<video id="mask-film"[^>]+>/)[0];
  assert.match(video,/preload="none"/);
  assert.doesNotMatch(video,/\sposter=|\sautoplay/);
  assert.match(video,/data-poster="mask-poster.webp"/);
  assert.match(html,/href="ProbeFit-mask\.zh-CN\.srt" download/);
  const body=files['ProbeFit-mask.zh-CN.vtt'].trim().split('\n\n').slice(1);
  const text=html.split('<details id="opening">')[1].split('</section>')[0];
  assert.equal(body.length,18);
  assert.equal(text.match(/<p><time>/g).length,body.length);
  const seconds=t=>t.split(':').reduce((r,n)=>r*60+Number(n),0);
  let end=0;
  for(const [i,cue] of body.entries()){
    const [number,range,line]=cue.split('\n');
    const [a,b]=range.split(' --> ').map(seconds);
    assert.equal(Number(number),i+1);
    assert.ok(a>=end && a<b && b<=62);
    assert.ok(text.includes(line));
    assert.ok(files['ProbeFit-mask.zh-CN.srt'].includes(range.replaceAll('.',',')));
    end=b;
  }
  assert.ok(end>60);
});

test('mobile and clickable caption ranges match both exported VTT tracks down to the millisecond',()=>{
  const files=webFiles();
  const seconds=t=>t.split(':').reduce((s,v)=>60*s+Number(v),0);
  const times=[...files['index.html'].matchAll(/data-begin="([0-9.]+)" data-end="([0-9.]+)"/g)]
    .map(([,a,b])=>[Number(a),Number(b)]);
  const expected=['ProbeFit','ProbeFit-mask'].flatMap(prefix=>
    [...files[prefix+'.zh-CN.vtt'].matchAll(/^([0-9:.]+) --> ([0-9:.]+)$/gm)].map(([,a,b])=>[seconds(a),seconds(b)]));
  assert.deepEqual(times,expected);
  assert.match(files['player.js'],/video.currentTime=cue.start/);
  assert.match(files['style.css'],/\.mobile-caption/);
});