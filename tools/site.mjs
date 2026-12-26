// Package the public demonstration. The only media read from outside this
// checkout are the enumerated, byte-checked assets from the pages branch.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from './render.mjs';
import { trialZip } from './trial.mjs';
import { records,summary } from './model-table.mjs';
import { phrasingCard } from './phrasing-card.mjs';
import { VERSION } from '../src/audit.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=name=>readFileSync(join(root,'site',name),'utf8').replace(/\r\n/g,'\n');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const media={
  'mask-poster.webp':'4c75bb656787fce33c58b20f86572b0c824f3191ac61e0783e2cfb2ba9a308f6',
  'ProbeFit-mask-web.mp4':'56b80abbf81a6cd888d3d8824160b8a9f454a50f81e6d47410a83342dfb155f8',
  'ProbeFit-mask.mp4':'eb145994b6bc13248949d41913b0a9b5ae5890d569ebe676501b1152c7b57766',
  'ProbeFit-demo.mp4':'c61ee21fdc5f94fccc8114de7b5832090374bf346784fd4e7a1aa46558f96c31',
  'ProbeFit-web.mp4':'80df92b5dd58d6d198c84b33d84837475d21f31a72295887853dd1bd60f7f7a4',
  'poster-1024.webp':'59aae78dda9e268d085e9578aef447b3fd9e3fe52497ce5d01f953a0a5bbc628',
  'poster.jpg':'bfcee4da05a2931babb1e203a2341da8ba1344c7cf82f11bd1c043dbc3def1bf'
};
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const repo='https://github.com/captain0099/probefit-eda';

const intents={
  unchanged:'不调整',dual:'两种都测',coverage:'只测新版',clarify:'其他'
};
const selectedQuestion='Q05';
function perQuestion(id,html){
  if(!/^Q0[1-8]$/.test(id))throw Error('Unknown question');
  return '<div data-response="'+id+'"'+(id===selectedQuestion?'':' hidden')+'>'+html+'</div>';
}
function sampleReview(entries){
  const suite=JSON.parse(readFileSync(join(root,'examples/questions.json'),'utf8'));
  const routes={B_Frame:'frame',C_ECO:'eco',D_Datum:'datum',E_Overlap:'dual'};
  const tips={
    Q01:'整板一起旋转，定位孔对齐后不需要改针。',
    Q02:'误选“只测新版”也会得到 16 根，却没有回答混测的问题。',
    Q03:'TP03 原位遇到 GND。改到 TP04 仅供新版使用，另外三根仍无建议。',
    Q04:'TP15 和 TP16 争用一个目标。只适合新版的四根也不能计入混测。',
    Q05:'若选择混测，会把需要移动的两根针也算进来。题目限定所有针保持原位。',
    Q06:'这个问题允许改针，只核对新版覆盖。恰好两版也能共用，仍需分清条件。',
    Q07:'工具不估价，也不承诺交货日期。即使板上有可用位置，也不能用针数回答。',
    Q08:'H2 的配准残差超过 0.05 mm。先停止复核，不请模型猜测能否复用。'
  };
  const buttons=suite.cases.map(q=>'<button type="button" data-pick="'+q.id+'" aria-controls="question-view" aria-pressed="'+(q.id===selectedQuestion)+'">'+q.id+'</button>').join('');
  const panels=suite.cases.map(q=>{
    const hit=entries.filter(e=>e.record.results.find(r=>r.id===q.id)?.ok).length;
    const suffix=q.pin?'/'+q.pin:'';
    const expected=q.error?'停止复核 · '+q.error:intents[q.mode]+(q.count===null?' · 不给针数':' · '+q.count+' 根 · '+(q.pass?'满足':'不满足'));
    return perQuestion(q.id,'<div class="sample-label"><span>'+q.id+'　/　'+esc(suite.from)+' → '+esc(q.to)+'</span>'+
      '<a href="ProbeFit.html#'+routes[q.to]+suffix+'">查看板图 ↗</a></div>'+
      '<h3>'+esc(q.question)+'</h3><p><b>预期　'+esc(expected)+'</b>　'+hit+' / '+entries.length+(q.error?' 份记录已拦截':' 个模型答对')+'</p>'+
      '<p>'+esc(tips[q.id])+'</p>');
  }).join('');
  return '<div class="sample-review"><div class="sample-nav"><b>逐题回看</b><div role="group" aria-label="选择实测题目">'+buttons+
    '</div></div><div id="question-view" aria-live="polite" aria-atomic="true">'+panels+'</div></div>';
}
function actualReview(r){
  const review=r.modelCalls===0?'未调用':r.error?'运行异常':r.answer+(r.count===null?'':' · '+r.count+' 根');
  return perQuestion(r.id,'<span class="'+(r.ok?'complete':'partial')+'">'+r.id+'　'+(r.ok?'符合':'不符')+'</span>'+
    '<small>'+esc(review)+'</small>');
}

function measuredModels(branch){
  const entries=records(),s=summary(entries);
  const home=repo+'/blob/'+branch+'/docs/models/';
  return sampleReview(entries)+
    '<div class="model-count">'+s.tested+' 个模型　·　'+s.full+' 个全部通过（按开发方计 '+s.providers+' 家）</div>'+
    '<div class="measurements" role="region" aria-label="按模型查看七次分类和一次拦截" tabindex="0">'+
    '<table><thead><tr><th>开发方与模型</th><th>所选题目</th><th>分类正确</th><th>异常拦截</th><th>答错的题</th><th>记录</th></tr></thead><tbody>'+
    entries.map(e=>{
      const {results}=e.record;
      const decisions=results.filter(q=>q.modelCalls===1);
      const missed=decisions.filter(q=>!q.ok).map(q=>q.id);
      const stop=results.find(q=>q.id==='Q08');
      return '<tr><th scope="row"><b>'+esc(e.provider)+'</b><small>'+esc(e.model)+'</small></th>'+
        '<td class="choice-cell">'+results.map(actualReview).join('')+'</td>'+
        '<td class="'+(missed.length?'partial':'complete')+'">'+(decisions.length-missed.length)+' / '+decisions.length+'</td>'+
        '<td>'+(stop.ok&&stop.modelCalls===0?'通过':'未通过')+'</td><td>'+(missed.join('、')||'无')+'</td>'+
        '<td><a aria-label="查看 '+e.model+' 的逐题记录" href="'+home+e.file+'">JSON ↗</a></td></tr>';
    }).join('')+'</tbody></table></div>';
}

function subtitles(file){
  const vtt=read(file);
  const body=vtt.split('\n\n').slice(1).filter(s=>s.trim());
  const transcript=body.map(s=>{
    const [,range,...lines]=s.trim().split('\n');
    if(!/^00:\d\d:\d\d\.\d{3} --> 00:\d\d:\d\d\.\d{3}$/.test(range)||!lines.length)throw Error('Invalid VTT cue');
    const [start,end]=range.split(' --> ').map(t=>t.split(':').reduce((n,v)=>60*n+Number(v),0));
    return '<p><time>'+range.slice(3,8)+'</time><span data-begin="'+start+'" data-end="'+end+'">'+esc(lines.join(' '))+'</span></p>';
  }).join('\n');
  const srt='\ufeff'+body.join('\n\n').replaceAll(/(\d\d:\d\d:\d\d)\./g,'$1,');
  return {vtt,transcript,srt};
}

export function webFiles(branch='prototype'){
  if(!['main','prototype'].includes(branch))throw Error('Unknown source branch');
  const {vtt,transcript,srt}=subtitles('demo.zh-CN.vtt');
  const clip=subtitles('mask.zh-CN.vtt');
  const app=render(),zip=trialZip(app);
  const fields={transcript,openingTranscript:clip.transcript,phrasing:phrasingCard(),modelTests:measuredModels(branch),trialSize:Math.ceil(zip.length/1024),version:VERSION,stage:branch==='main'?'作品演示':'原型演示',
    source:repo+'/tree/'+branch,docs:repo+'/blob/'+branch};
  const html=read('index.html').replace(/@@(\w+)@@/g,(_,key)=>{
    if(!Object.hasOwn(fields,key))throw Error('Unknown field '+key);
    return fields[key];
  });
  return { 'index.html':html,'style.css':read('style.css'),'player.js':read('player.js'),'mark.svg':read('mark.svg'),
    'ProbeFit.html':app,'ProbeFit-trial.zip':zip,'ProbeFit.zh-CN.vtt':vtt,
    'ProbeFit.zh-CN.srt':srt,'ProbeFit-mask.zh-CN.vtt':clip.vtt,'ProbeFit-mask.zh-CN.srt':clip.srt,
    '.nojekyll':'','.gitattributes':'* text=auto eol=lf\n*.jpg binary\n*.webp binary\n*.mp4 binary\n*.zip binary\n' };
}

// One request before the visitor presses play, even on a distant CDN.
export function firstPaint(files){
  const js=files['player.js'],css=files['style.css'];
  if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unexpected tag');
  const permit=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'";
  const icon='data:image/svg+xml;base64,'+Buffer.from(files['mark.svg']).toString('base64');
  return files['index.html']
    .replace("img-src 'self'","img-src 'self' data:")
    .replace("style-src 'self'","style-src "+permit(css))
    .replace("script-src 'self'","script-src "+permit(js))
    .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+css+'</style>')
    .replace('<script defer src="player.js"></script>','')
    .replace('</body>',()=>'<script>'+js+'</script>\n</body>')
    .replaceAll('"mark.svg"','"'+icon+'"')
    .replace('poster="poster.jpg"','poster="data:image/webp;base64,'+files['poster-1024.webp'].toString('base64')+'"');
}

export function buildSite(dir,branch){
  const payload=webFiles(branch);
  for(const [file,expected] of Object.entries(media)){
    const bytes=readFileSync(join(dir,file));
    if(hash(bytes)!==expected)throw Error('演示文件与已核验版本不一致，已停止打包。'+file);
    payload[file]=bytes;
  }
  payload['index.html']=firstPaint(payload);
  payload['SHA256SUMS.txt']=Object.keys(payload).filter(n=>!n.startsWith('.')).sort()
    .map(file=>hash(payload[file])+'  '+file+'\n').join('');
  mkdirSync(join(root,'out'),{recursive:true});
  const output=mkdtempSync(join(root,'out','site-'));
  for(const [filename,data] of Object.entries(payload))writeFileSync(join(output,filename),data,{flag:'wx'});
  return output;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!process.argv[2])throw Error('node tools/site.mjs <本地 pages 目录> [prototype|main]');
  console.log(buildSite(process.argv[2],process.argv[3]));
}
