// Package the public demonstration. The only media read from outside this
// checkout are the enumerated, byte-checked assets from the pages branch.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from './render.mjs';
import { trialZip } from './trial.mjs';
import { records,summary } from './model-table.mjs';
import { VERSION } from '../src/audit.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=name=>readFileSync(join(root,'site',name),'utf8').replace(/\r\n/g,'\n');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const media={
  'ProbeFit-demo.mp4':'c61ee21fdc5f94fccc8114de7b5832090374bf346784fd4e7a1aa46558f96c31',
  'ProbeFit-web.mp4':'80df92b5dd58d6d198c84b33d84837475d21f31a72295887853dd1bd60f7f7a4',
  'poster-1024.webp':'59aae78dda9e268d085e9578aef447b3fd9e3fe52497ce5d01f953a0a5bbc628',
  'poster.jpg':'bfcee4da05a2931babb1e203a2341da8ba1344c7cf82f11bd1c043dbc3def1bf'
};
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const repo='https://github.com/captain0099/probefit-eda';

function measuredModels(branch){
  const entries=records(),s=summary(entries);
  const home=repo+'/blob/'+branch+'/docs/models/';
  return '<div class="model-count">'+s.tested+' 个模型　·　'+s.full+' 个全部通过</div>'+
    '<div class="measurements" role="region" aria-label="按模型查看七次分类和一次拦截" tabindex="0">'+
    '<table><thead><tr><th>开发方与模型</th><th>分类正确</th><th>异常拦截</th><th>答错的题</th><th>记录</th></tr></thead><tbody>'+
    entries.map(e=>{
      const {results}=e.record;
      const decisions=results.filter(q=>q.modelCalls===1);
      const missed=decisions.filter(q=>!q.ok).map(q=>q.id);
      const stop=results.find(q=>q.id==='Q08');
      return '<tr><th scope="row"><b>'+esc(e.provider)+'</b><small>'+esc(e.model)+'</small></th>'+
        '<td class="'+(missed.length?'partial':'complete')+'">'+(decisions.length-missed.length)+' / '+decisions.length+'</td>'+
        '<td>'+(stop.ok&&stop.modelCalls===0?'通过':'未通过')+'</td><td>'+(missed.join('、')||'无')+'</td>'+
        '<td><a aria-label="查看 '+e.model+' 的逐题记录" href="'+home+e.file+'">JSON ↗</a></td></tr>';
    }).join('')+'</tbody></table></div>';
}

export function webFiles(branch='prototype'){
  if(!['main','prototype'].includes(branch))throw Error('Unknown source branch');
  const vtt=read('demo.zh-CN.vtt');
  const body=vtt.split('\n\n').slice(1).filter(s=>s.trim());
  const transcript=body.map(s=>{
    const [,range,...lines]=s.trim().split('\n');
    if(!/^00:\d\d:\d\d\.\d{3} --> /.test(range)||!lines.length)throw Error('Invalid VTT cue');
    return '<p><time>'+range.slice(3,8)+'</time>'+esc(lines.join(' '))+'</p>';
  }).join('\n');
  const app=render(),zip=trialZip(app);
  const fields={transcript,modelTests:measuredModels(branch),trialSize:Math.ceil(zip.length/1024),version:VERSION,stage:branch==='main'?'作品演示':'原型演示',
    source:repo+'/tree/'+branch,docs:repo+'/blob/'+branch};
  const html=read('index.html').replace(/@@(\w+)@@/g,(_,key)=>{
    if(!Object.hasOwn(fields,key))throw Error('Unknown field '+key);
    return fields[key];
  });
  return { 'index.html':html,'style.css':read('style.css'),'player.js':read('player.js'),'mark.svg':read('mark.svg'),
    'ProbeFit.html':app,'ProbeFit-trial.zip':zip,'ProbeFit.zh-CN.vtt':vtt,
    'ProbeFit.zh-CN.srt':'\ufeff'+body.join('\n\n').replaceAll(/(\d\d:\d\d:\d\d)\./g,'$1,'),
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
